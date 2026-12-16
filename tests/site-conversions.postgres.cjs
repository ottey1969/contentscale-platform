'use strict';
// CI only. Run in a rollback-only transaction with temporary tables.
const test=require('node:test');
const assert=require('node:assert/strict');
const request=require('supertest');
const {Client}=require('pg');
const {register}=require('../src/site-conversions.cjs');
const {report}=require('../src/conversion-intelligence.cjs');
test('isolated PostgreSQL pilot keeps verified evidence and site counts separate',async t=>{
  const db=new Client({connectionString:process.env.CI_CONVERSION_DATABASE_URL});
  assert.ok(process.env.CI_CONVERSION_DATABASE_URL);
  await db.connect();
  t.after(async()=>{await db.query('ROLLBACK');await db.end()});
  await db.query(`BEGIN;
    SET LOCAL search_path TO pg_temp;
    CREATE TEMP TABLE tracker_clients(id int,domain text,status text);
    CREATE TEMP TABLE tracker_pages(id int,tracker_client_id int,url text, keyword text,
      last_graaf_score int,implementation_before_graaf int,implementation_verified_at timestamptz,
      serp_spy jsonb,serp_spy_at timestamptz);
    CREATE TEMP TABLE tracker_gsc_queries(id int,tracker_client_id int,page_id int,source_page_url text,
      evidence_scope text,query text,impressions int,clicks int,imported_at timestamptz);
    INSERT INTO tracker_clients VALUES(7,'nl.contentscale.site',NULL);
    INSERT INTO tracker_pages VALUES(1,7,'https://nl.contentscale.site/a','tester',80,75,now(),'{"search_intent":"commercial"}',now());
    INSERT INTO tracker_gsc_queries VALUES
      (1,7,1,'https://nl.contentscale.site/a','page_verified','verified sample',42,0,now()),
      (2,7,1,'https://nl.contentscale.site/a','legacy_unverified','excluded sample',100,0,now()),
      (3,8,1,'https://nl.contentscale.site/a','page_verified','different customer',200,0,now());`);
  const app=require('express')();
  register(app,db,true);
  for(const site of ['nl.contentscale.site','nl.contentscale.site','es.contentscale.site']){
    await request(app).post('/api/site-conversions').set('Host','app.contentscale.site').set('Origin','https://'+site)
      .send({analytics:true,page:'home',event:'view'}).expect(204);
  }
  const profiles=require('../src/conversion-profile.cjs');
  const key='s'.repeat(32),exp=String(Date.now()+60000);
  profiles.register(app,db,key);
  require('../src/cro-assessment.cjs').register(app,db,key);
  const api='/api/owner/cro-assessments';
  const cookie='gf_admin='+exp+'.'+require('../src/owner-session.cjs').sign(key,exp);
  const experiments='/api/owner/cro-experiments';
  const page='https://nl.contentscale.site/advies';
  const sendExperiment=body=>request(app).post(experiments).set('Cookie',cookie)
    .set('Sec-Fetch-Site','same-origin').set('X-CS-Profile','1').send({page,...body});
  const items=[{criterion:1,priority:2,stage:'0',decision:'0',change:'New title'}];
  await request(app).post(experiments).send({page}).expect(404);
  await sendExperiment({op:'load',page:'https://unknown.example/'}).expect(400);
  await sendExperiment({op:'save',items:[{...items[0],secret:'x'}],version:0}).expect(400);
  await sendExperiment({op:'save',items,version:0}).expect(200,{version:1});
  await sendExperiment({op:'save',items:[],version:0}).expect(409);
  await sendExperiment({op:'load'}).expect(200,{items,version:1});
  await sendExperiment({op:'load',page:page+'/'}).expect(200,{items:[],version:0});
  await sendExperiment({op:'save',items:[],version:1}).expect(200,{version:2});
  await sendExperiment({op:'save',items,version:1}).expect(409);
  const entry={name:'Sample',profile:{primary:'Enquiry'},routes:['en','es'].map(language=>({
    name:language,website:'https://'+language+'.example.org',landing:'',destination:'',steps:Array.from({length:6},()=>({}))
  })),business:{}};
  entry.routes[0].steps[0].findings='EN only';
  const write=(data,origin='same-origin')=>request(app).post(api).set('Cookie',cookie)
    .set('Sec-Fetch-Site',origin).set('X-CS-Assessment','1').send(data);
  const draft={id:'sample',version:0,data:entry};
  await request(app).get(api).expect(404);
  await request(app).post(api).send(draft).expect(404);
  await write(draft,'cross-site').expect(403);
  await write({...draft,id:'../bad'}).expect(400);
  await write({...draft,data:{...entry,routes:[]}}).expect(400);
  entry.routes[0].closer=[{score:11}];
  await write(draft).expect(400);
  entry.routes[0].closer=Array.from({length:6},()=>({score:0,evidence:"Checked",action:"Review"}));
  await write(draft).expect(200);
  await write(draft).expect(409);
  await write({...draft,version:1}).expect(200);
  await write({...draft,version:1}).expect(409);
  const read=await request(app).get(api+'/sample').set('Cookie',cookie).expect(200);
  assert.equal(read.body.version,2);
  assert.equal(read.body.data.routes[0].closer[0].score,0);
  assert.equal(read.body.data.routes[0].steps[0].findings,'EN only');
  assert.equal(read.body.data.routes[1].steps[0].findings,undefined);
  await request(app).get(api+'/other').set('Cookie',cookie).expect(404);
  const save=(version,primary)=>request(app).post('/api/owner/conversion-profile')
    .set('Cookie','gf_admin='+exp+'.'+require('../src/owner-session.cjs').sign(key,exp))
    .set('Sec-Fetch-Site','same-origin').set('X-CS-Profile','1')
    .send({site:'nl.contentscale.site',profile:{primary,funnel:'Start\nContact'},version});
  await save(0,'Offerte').expect(200);
  await save(0,'Conflict').expect(409);
  await save(1,'Offerte <bevestigd>').expect(200);
  await save(1,'Conflict').expect(409);
  assert.equal((await profiles.read(db,'es.contentscale.site','ES')).version,0);
  assert.equal((await profiles.read(db,'nl.contentscale.site','OTHER')).version,0);
  const result=await report(db,'nl.contentscale.site',7,{CS_CI_NL_TRACKER_ID:'7'});
  assert.match(result,/verified sample/);
  assert.match(result,/Offerte &#60;bevestigd&#62;/);
  assert.match(result,/Start → Contact/);
  assert.doesNotMatch(result,/Conflict|<bevestigd>/);
  assert.match(result,/Check first/);
  assert.doesNotMatch(result,/different customer|excluded sample/);
  const counts=await require('../src/site-conversions.cjs').report(db,7,true,'nl.contentscale.site');
  assert.match(counts,/Homepage<\/th><td>2<\/td>/);
  assert.doesNotMatch(counts,/es\.contentscale/);
});
