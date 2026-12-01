'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {randomBytes} = require('node:crypto');
const {wordpressCredentialStore} = require('../src/growth-wordpress-credentials.cjs');
const {migrateWordPressCredentials} = require('../scripts/migrate-wordpress-credentials.cjs');

const database = process.env.WP_CONNECT_TEST_DATABASE_URL;
const disposable = /^postgres(?:ql)?:\/\/[^@]+@(?:127\.0\.0\.1|localhost)(?::\d+)?\//.test(database || '');

test('migration encrypts plaintext, rotates existing ciphertext and rolls back a failed batch', {
 skip: !disposable && 'Requires disposable local PostgreSQL'
},async () => {
 const {Pool} = require('pg');
 const schema = 'wp_connect_'+randomBytes(8).toString('hex');
 const admin = new Pool({connectionString:database});
 const pool = new Pool({connectionString:database,options:'-c search_path='+schema});
 const keys = JSON.stringify({old:Buffer.alloc(32,1).toString('base64'),next:Buffer.alloc(32,2).toString('base64')});
 const env = {WP_CONNECT_CREDENTIAL_KEYS:keys,WP_CONNECT_ACTIVE_KEY:'old'};
 const connection = {wp_url:'https://test.example/',wp_user:'editor'};
 const values = () => pool.query('SELECT * FROM content_profiles ORDER BY id').then(result=>result.rows);
 try {
  await admin.query('CREATE SCHEMA '+schema);
  await pool.query('CREATE TABLE content_profiles (id SERIAL PRIMARY KEY, wp_url TEXT, wp_user TEXT, wp_app_password TEXT)');
  for (const password of ['fixture-one','fixture-two',null]) {
   await pool.query('INSERT INTO content_profiles (wp_url,wp_user,wp_app_password) VALUES ($1,$2,$3)',
    [connection.wp_url,connection.wp_user,password]);
  }
  assert.equal(await migrateWordPressCredentials(pool,env),2);
  assert.equal(await migrateWordPressCredentials(pool,env),0);
  const old = await values();
  assert.match(old[0].wp_app_password,/^wpconnect:v1:old:/);
  assert.equal(old[2].wp_app_password,null);
  await pool.query("UPDATE content_profiles SET wp_app_password='wpconnect:v1:broken' WHERE id=2");
  const rotation = {...env,WP_CONNECT_ACTIVE_KEY:'next'};
  await assert.rejects(migrateWordPressCredentials(pool,rotation),/MIGRATION_FAILED_PROFILE_2/);
  assert.equal((await values())[0].wp_app_password,old[0].wp_app_password);
  await pool.query('UPDATE content_profiles SET wp_app_password=$1 WHERE id=2',[old[1].wp_app_password]);
  assert.equal(await migrateWordPressCredentials(pool,rotation),2);
  const encrypted = await values();
  const current = wordpressCredentialStore(rotation);
  assert.match(encrypted[0].wp_app_password,/^wpconnect:v1:next:/);
  assert.equal(current.open(encrypted[0].wp_app_password,connection),'fixture-one');
  assert.equal(current.open(encrypted[1].wp_app_password,connection),'fixture-two');
 } finally {
  await pool.end();
  await admin.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE');
  await admin.end();
 }
});

test('WordPress approval history is scoped to current source records and retries are idempotent', {
 skip: !disposable && 'Requires disposable local PostgreSQL'
},async () => {
 const {Pool} = require('pg');
 const {createHash} = require('node:crypto');
 const {recordImplementationReport} = require('../src/growth-free/store.cjs');
 const {recordWordPressApproval} = require('../src/free-prewrite.cjs');
 const {hasWordPressApproval,findAppliedStagingReport} = require('../src/growth-wordpress-metadata-execution.cjs');
 const pool = new Pool({connectionString:database});
 const db = await pool.connect();
 const url = 'https://fixture.example/post/';
 const key = 'fixture-access';
 const hashed = createHash('sha256').update(key).digest('hex');
 const report = {url,summary:'Approved',status:'not_published',wp_connect:{backup:'fixture'}};
 try {
  await db.query('CREATE TEMP TABLE growth_free_checks (id int,url text,access_key text,status text,published_on date,published_note text,publication_history jsonb)');
  await db.query('CREATE TEMP TABLE prewrite_briefs (id int,client_id int,public_access_hash text,status text,brief_json jsonb,implementation_reports jsonb)');
  await db.query("INSERT INTO growth_free_checks VALUES (1,$1,$2,'DONE',null,null,'[]')",[url,key]);
  await db.query("INSERT INTO prewrite_briefs VALUES (1,null,$1,'open','{}','[]')",[hashed]);
  assert.equal(await recordImplementationReport(db,1,report,{url,key:'wrong'}),null);
  assert.equal(await recordWordPressApproval(db,{id:1,key,snapshot:{changed:true},report}),null);
  for (let attempt = 0; attempt < 2; attempt++) {
   const saved = await recordImplementationReport(db,1,report,{url,key});
   assert.equal(saved.publication_history.length,1);
   assert.ok(await recordWordPressApproval(db,{id:1,key,snapshot:{},report}));
  }
  const {rows:[brief]} = await db.query('SELECT implementation_reports FROM prewrite_briefs');
  assert.equal(brief.implementation_reports.length,1);
  assert.equal(brief.implementation_reports[0].report.wp_connect.backup,'fixture');
  const appliedReport = {...report,wp_connect:{
   status:'STAGING_APPLIED',profile_id:22,approved_by:'editor',review_sha256:'a'.repeat(64)
  }};
  assert.ok(await recordImplementationReport(db,1,appliedReport,{url,key}));
  assert.ok(await recordWordPressApproval(db,{id:1,key,snapshot:{},report:appliedReport}));
  for (const kind of ['free-growth','free-prewrite']) {
   const args = {source:{kind,id:1},key,snapshot:{},report};
   assert.equal(await hasWordPressApproval(db,args),true);
   assert.equal(await hasWordPressApproval(db,{...args,report:{...report,summary:'Edited'}}),false);
   assert.equal(await hasWordPressApproval(db,{...args,key:'wrong'}),false);
   const lookup = {...args,url,profileId:22,adminId:'editor',reviewHash:'a'.repeat(64)};
   assert.deepEqual(await findAppliedStagingReport(db,lookup),appliedReport);
   assert.equal(await findAppliedStagingReport(db,{...lookup,adminId:'other'}),null);
   assert.equal(await findAppliedStagingReport(db,{...lookup,profileId:23}),null);
  }
 } finally {
  db.release();
  await pool.end();
 }
});
