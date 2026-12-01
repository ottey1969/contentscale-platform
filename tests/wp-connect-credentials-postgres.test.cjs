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
