'use strict';
// Self-service plugin connection (owner 2026-12-07: "nobody waits for a code; safe but automatic").
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),{spawnSync,execFileSync}=require('node:child_process');
const A=require('../src/wp-plugin-accounts.cjs'),W=require('../src/wp-insights.cjs');
const {createWordPressCredentialStore}=require('../src/growth-wordpress-credentials.cjs');
const php=spawnSync('php',['-v']).status===0;

test('only a public https site address can connect',()=>{
 assert.equal(A.siteOrigin('https://client.example/'),'https://client.example');
 for(const bad of ['http://client.example/','https://client.example:8443/','https://client.example/blog/','https://localhost/','https://10.0.0.5/','https://site.local/','https://u:p@client.example/','x'])
  assert.equal(A.siteOrigin(bad),null,bad);
});

test('plugin (PHP): a free site signs as "a<id>" with its own secret; the full pairing wins when both exist',{skip:!php&&'php not installed'},()=>{
 const run=i=>JSON.parse(execFileSync('php',[path.join(__dirname,'php','insights-harness.php'),JSON.stringify(i)]).toString());
 const url='https://client.example/roof/',FREE='c'.repeat(64),PAIRED='d'.repeat(64);
 const out=run({action:'page',url,site_id:0,free_account:12,free_secret:FREE,host:'client.example'});
 const h=out.sent.headers;
 assert.equal(h['X-ContentScale-Account'],'12');assert.equal(h['X-ContentScale-Site'],undefined);
 assert.ok(W.signatureOk(FREE,{timestamp:h['X-ContentScale-Timestamp'],siteId:'a12',action:'page',url,country:'',language:'',signature:h['X-ContentScale-Signature']},Math.floor(Date.now()/1000)));
 const both=run({action:'page',url,site_id:7,secret:PAIRED,free_account:12,free_secret:FREE,host:'client.example'}).sent.headers;
 assert.equal(both['X-ContentScale-Site'],'7');assert.equal(both['X-ContentScale-Account'],undefined);
 assert.equal(run({action:'page',url,site_id:0,free_account:0,host:'client.example'}).sent,null,'not connected: nothing sent');
});

test('plugin files: free-connect.php valid, loaded before insights, version raised; the challenge is only shown for its id',{skip:!php&&'php not installed'},()=>{
 const fs=require('node:fs'),dir=path.join(__dirname,'..','wordpress','contentscale-connect');
 execFileSync('php',['-l',path.join(dir,'free-connect.php')]);
 const main=fs.readFileSync(path.join(dir,'contentscale-connect.php'),'utf8');
 assert.ok(main.indexOf('/free-connect.php')>0&&main.indexOf('/free-connect.php')<main.indexOf('/insights.php'));
 assert.match(main,/Version: 0\.12\.1/);
 const src=fs.readFileSync(path.join(dir,'free-connect.php'),'utf8');
 assert.match(src,/hash_equals\(\(string\) \(\$pending\['id'\] \?\? ''\), \$id\)/,'the id must match');
 assert.match(src,/text\/plain/);assert.doesNotMatch(src,/application_password|WP_Application_Passwords/,'no WordPress password for the free connection');
});

const DB=process.env.GROWTH_E2E_DATABASE_URL||'';
test('end to end (Postgres): challenge read on the site itself, secret only then; free limits and budget apart',{skip:!DB&&'GROWTH_E2E_DATABASE_URL not set'},async t=>{
 const express=require('express'),request=require('supertest'),{Pool}=require('pg');
 const pool=new Pool({connectionString:DB});t.after(()=>pool.end());
 for(const x of ['wp_plugin_accounts','wp_plugin_challenges','wp_insights_usage','wp_insights_scans'])await pool.query('DROP TABLE IF EXISTS '+x);
 const store=createWordPressCredentialStore({keys:{k1:Buffer.alloc(32,9).toString('base64')},active:'k1'});
 // What each site shows at /?contentscale_challenge=<id>.
 const shows=new Map();let reads=[];
 const readText=async url=>{reads.push(url);const u=new URL(url);const v=shows.get(u.origin+'|'+u.searchParams.get('contentscale_challenge'));
  return v==null?{status:404,html:''}:{status:200,html:v+'\n'}};
 const app=express();app.use(express.json());
 A.registerWpPluginAccounts(app,pool,{readText,credentials:()=>store});
 const added=[];let pages=0;
 W.registerWpInsights(app,pool,{readHtml:async u=>({status:200,truncated:false,final_url:u,html:'<html><head><title>Roof repair | Client</title></head><body><main><h1>Roof repair cost</h1><p>Roof repair cost depends on the damage, the materials and how easy the roof is to reach, and a roofer checks it first before any price is given.</p></main></body></html>'}),
  scan:async()=>({score:55,recommendations:[]}),draftWriter:null,credentials:()=>store,
  pageTracker:{addPage:async b=>{added.push(b);pages++;return {status:200,body:{success:true}}},pageByUrl:async()=>({questions:[]}),countBySource:async()=>pages}});
 const ORIGIN='https://client.example';
 const start=async(origin=ORIGIN)=>(await request(app).post('/api/wp-plugin/connect/start').send({site_url:origin+'/'})).body;
 let account,secret;
 await t.test('a site that does not show the challenge gets nothing; a used or old challenge is refused',async()=>{
  assert.match((await request(app).post('/api/wp-plugin/connect/start').send({site_url:'http://client.example/'}).expect(400)).body.error,/https/);
  const c=await start();assert.match(c.challenge_id,/^[a-f0-9]{24}$/);assert.match(c.challenge,/^[a-f0-9]{48}$/);
  // An outsider asked for a challenge for this site, but cannot make the site show it.
  const r=(await request(app).post('/api/wp-plugin/connect/finish').send({site_url:ORIGIN+'/',challenge_id:c.challenge_id}).expect(403)).body;
  assert.match(r.error,/could not see the confirmation/);assert.equal(r.secret,undefined);
  assert.deepEqual(reads,[ORIGIN+'/?contentscale_challenge='+c.challenge_id],'ContentScale reads the site itself, at the site’s own address');
  shows.set(ORIGIN+'|'+c.challenge_id,c.challenge);
  await request(app).post('/api/wp-plugin/connect/finish').send({site_url:ORIGIN+'/',challenge_id:c.challenge_id}).expect(410);
  const other=await start('https://other.example');shows.set(ORIGIN+'|'+other.challenge_id,other.challenge);
  await request(app).post('/api/wp-plugin/connect/finish').send({site_url:ORIGIN+'/',challenge_id:other.challenge_id}).expect(410);
 });
 await t.test('the site shows its challenge: it gets its own secret; reconnecting replaces it',async()=>{
  const c=await start();shows.set(ORIGIN+'|'+c.challenge_id,c.challenge);
  const r=(await request(app).post('/api/wp-plugin/connect/finish').send({site_url:ORIGIN+'/',challenge_id:c.challenge_id}).expect(200)).body;
  assert.match(r.secret,/^[a-f0-9]{64}$/);account=r.account_id;secret=r.secret;
  const stored=(await pool.query('SELECT secret FROM wp_plugin_accounts WHERE id=$1',[account])).rows[0].secret;
  assert.ok(!stored.includes(secret),'the secret is stored sealed');
  const c2=await start();shows.set(ORIGIN+'|'+c2.challenge_id,c2.challenge);
  const r2=(await request(app).post('/api/wp-plugin/connect/finish').send({site_url:ORIGIN+'/',challenge_id:c2.challenge_id}).expect(200)).body;
  assert.equal(r2.account_id,account);assert.notEqual(r2.secret,secret);
  secret=r2.secret;
 });
 const call=(action,url,{key=secret,id=account,country='',language=''}={})=>{const ts=String(Math.floor(Date.now()/1000));
  return request(app).post('/api/wp-connect/insights/'+action).set('X-ContentScale-Account',String(id)).set('X-ContentScale-Timestamp',ts)
   .set('X-ContentScale-Signature',W.sign(key,{timestamp:ts,siteId:'a'+id,action,url,country,language})).send({url,country,language})};
 await t.test('the free site uses the editor box for its own pages only, signed with its own secret',async()=>{
  const r=(await call('page',ORIGIN+'/roof/').expect(200)).body;assert.equal(r.score.score,55);
  await call('page',ORIGIN+'/roof/',{key:'e'.repeat(64)}).expect(403);
  await call('page','https://other.example/x/').expect(400);
  // Signed as a paired site with the free secret: refused.
  const ts=String(Math.floor(Date.now()/1000));
  await request(app).post('/api/wp-connect/insights/page').set('X-ContentScale-Site',String(account)).set('X-ContentScale-Timestamp',ts)
   .set('X-ContentScale-Signature',W.sign(secret,{timestamp:ts,siteId:account,action:'page',url:ORIGIN+'/roof/',country:'',language:''})).send({url:ORIGIN+'/roof/'}).expect(403);
 });
 await t.test('free limits: pages per site, per day, and for all free sites together',async()=>{
  for(let i=0;i<W.FREE.pages;i++)await call('track',ORIGIN+'/p'+i+'/',{country:'us',language:'en'}).expect(200);
  assert.deepEqual(added.map(a=>a.source),Array(W.FREE.pages).fill('plugin:'+account));
  assert.match((await call('track',ORIGIN+'/p9/').expect(409)).body.error,/at most 3 pages/);
  await pool.query("INSERT INTO wp_insights_usage(site_key,kind) SELECT 'account:'||$1,'page' FROM generate_series(1,$2)",[account,W.FREE.page]);
  assert.match((await call('page',ORIGIN+'/roof/').expect(429)).body.error,/daily limit for this site/);
  await pool.query("DELETE FROM wp_insights_usage WHERE site_key=$1",['account:'+account]);
  await pool.query("INSERT INTO wp_insights_usage(site_key,kind) SELECT 'account:999','page' FROM generate_series(1,$1)",[W.FREE.all.page]);
  assert.match((await call('page',ORIGIN+'/roof/').expect(429)).body.error,/free service is busy/);
 });
});
