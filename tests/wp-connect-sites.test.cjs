'use strict';
// Owner 2026-12-03: "doen, werk ze allemaal af". Pairing code instead of shared passwords, and approved internal links
// (incoming and outgoing) on every connected client site, with backup, confirmation, public check and restore.
// Real Express routes and real Postgres (PREWRITE_E2E_DATABASE_URL); WordPress itself is a stand-in.
const test=require('node:test'),assert=require('node:assert/strict');
const {createHmac,createHash}=require('node:crypto');
const express=require('express');
const request=require('supertest');
const {registerWpConnectSites,attemptLimiter}=require('../src/wp-connect-sites.cjs');
const {createWordPressCredentialStore}=require('../src/growth-wordpress-credentials.cjs');

const DB=process.env.PREWRITE_E2E_DATABASE_URL||process.env.GROWTH_E2E_DATABASE_URL;
const ORIGIN='https://client.example';
const SOURCE=ORIGIN+'/services/',TARGET=ORIGIN+'/internal-linking-audit/';
const PARAGRAPH='Our internal linking audit shows which pages need links.';
const RAW='<!-- wp:paragraph -->\n<p>'+PARAGRAPH+'</p>\n<!-- /wp:paragraph -->';
const APP_PASSWORD='abcd efgh ijkl mnop qrst uvwx';
const store=createWordPressCredentialStore({keys:{k1:Buffer.alloc(32,7).toString('base64')},active:'k1'});

function wordpress(){
 const wp={secret:null,content:RAW,modified:'2026-12-01T09:00:00',calls:[],applied:false};
 const ok=(json,status=200)=>({ok:true,status,json:async()=>json});
 wp.fetch=async(url,options={})=>{
  wp.calls.push({url,options});
  const auth=options.headers?.Authorization;
  const authorized=auth==='Basic '+Buffer.from('editor:'+APP_PASSWORD).toString('base64');
  const u=new URL(url);
  if(u.pathname==='/wp-json/wp/v2/users/me')return authorized?ok({id:3,username:'editor',capabilities:{edit_posts:true,edit_pages:true}}):{ok:false,status:401};
  const rendered=wp.content.replace(/<!--[^>]*-->\n?/g,'');
  if(u.pathname==='/wp-json/wp/v2/pages')return ok([
   {id:41,link:SOURCE,type:'page',status:'publish',content:{rendered}},
   {id:42,link:TARGET,type:'page',status:'publish',content:{rendered:'<p>How we audit links.</p>'}}]);
  if(u.pathname==='/wp-json/wp/v2/posts')return ok([]);
  if(u.pathname==='/wp-json/wp/v2/pages/41'){
   if(!authorized)return {ok:false,status:401};
   return ok({id:41,link:SOURCE,type:'page',status:'publish',modified_gmt:wp.modified,template:'',content:{raw:wp.content,rendered}});
  }
  const m=/^\/wp-json\/contentscale-connect\/v1\/link-(apply|rollback)\/41$/.exec(u.pathname);
  if(m){
   if(!authorized)return {ok:false,status:401};
   const ts=options.headers['X-ContentScale-Timestamp'];
   const expected=createHmac('sha256',wp.secret).update(['cs-link',ts,m[1],41,options.body].join('\n')).digest('hex');
   if(options.headers['X-ContentScale-Signature']!==expected)return {ok:false,status:403};
   const plan=JSON.parse(options.body);
   const link='<a href="'+plan.target+'">'+plan.anchor_html+'</a>';
   wp.content=m[1]==='apply'?wp.content.replace(plan.anchor_html,link):wp.content.replace(link,plan.anchor_html);
   wp.applied=m[1]==='apply';wp.modified=m[1]==='apply'?'2026-12-03T10:00:00':'2026-12-03T10:05:00';
   return ok({status:m[1]==='apply'?'APPLIED':'ROLLED_BACK',post_id:41,raw_sha256:m[1]==='apply'?plan.after_sha256:plan.before_sha256,modified_gmt:wp.modified},201);
  }
  return {ok:false,status:404};
 };
 wp.readPublication=async(url,_reader,expected)=>({status:'observed',outgoing_internal_links:[],...(expected?{expected_link_found:wp.applied}:{})});
 return wp;
}

async function setup(t,{limiter,gscOptions={}}={}){
 const {Pool}=require('pg');
 const pool=new Pool({connectionString:DB});
 t.after(()=>pool.end());
 await pool.query('DROP TABLE IF EXISTS wp_connect_link_jobs, wp_connect_sites, wp_connect_pairings');
 const wp=wordpress();
 const app=express();app.use(express.json());
 const verifyGrowthAdmin=(req,res,next)=>{if(req.headers['x-admin-key']==='owner')req.engineUser={isAdmin:true,adminId:'owner-1'};next()};
 registerWpConnectSites({app,pool,verifyGrowthAdmin,fetchImpl:(...args)=>wp.fetch(...args),readPublication:wp.readPublication,credentials:()=>store,
  ...(limiter?{pairLimiter:limiter}:{}),...gscOptions});
 return {app,pool,wp};
}
const owner=r=>r.set('X-Admin-Key','owner');
const pairBody=code=>({code,site_url:ORIGIN+'/',user_login:'editor',application_password:APP_PASSWORD});

test('pairing code: owner only, works once, expires, checks the editor rights, stores the password encrypted',{skip:!DB&&'no Postgres'},async t=>{
 const {app,pool,wp}=await setup(t);
 await request(app).post('/api/wp-connect/pairing-codes').send({}).expect(403);
 const made=(await owner(request(app).post('/api/wp-connect/pairing-codes')).send({label:'Client A'}).expect(200)).body;
 assert.match(made.code,/^CS-[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/);
 assert.ok(new Date(made.expires_at)-Date.now()<=15*60*1000+1000);
 assert.equal((await pool.query('SELECT COUNT(*)::int n FROM wp_connect_pairings WHERE code_hash=$1',[made.code])).rows[0].n,0,'only a hash is stored');
 await request(app).post('/api/wp-connect/pair').send(pairBody('CS-AAAAA-BBBBB')).expect(409);
 await request(app).post('/api/wp-connect/pair').send({...pairBody(made.code),site_url:'http://client.example/'}).expect(400);
 const paired=(await request(app).post('/api/wp-connect/pair').send(pairBody(made.code)).expect(201)).body;
 assert.match(paired.signing_secret,/^[a-f0-9]{64}$/);
 assert.ok(!JSON.stringify(paired).includes(APP_PASSWORD));
 wp.secret=paired.signing_secret;
 const again=await request(app).post('/api/wp-connect/pair').send(pairBody(made.code)).expect(409);
 assert.deepEqual(again.body.issues,['WP_CONNECT_PAIRING_CODE_INVALID']);
 const row=(await pool.query('SELECT * FROM wp_connect_sites')).rows[0];
 assert.match(row.wp_app_password,/^wpconnect:v1:/);assert.match(row.signing_secret,/^wpconnect:v1:/);
 assert.ok(!JSON.stringify(row).includes(APP_PASSWORD)&&!JSON.stringify(row).includes(paired.signing_secret));
 for(const call of wp.calls)assert.ok(!call.url.includes('abcd')&&!call.url.includes('editor'),'no credential in '+call.url);
 const sites=(await owner(request(app).get('/api/wp-connect/sites')).expect(200)).body.sites;
 assert.deepEqual(sites.map(s=>[s.origin,s.label,s.wp_user]),[[ORIGIN,'Client A','editor']]);
 assert.ok(!JSON.stringify(sites).includes('wpconnect:v1:'));
 // An expired code, and a code with wrong credentials (spent all the same).
 const old=(await owner(request(app).post('/api/wp-connect/pairing-codes')).send({}).expect(200)).body.code;
 await pool.query("UPDATE wp_connect_pairings SET expires_at=NOW()-INTERVAL '1 minute' WHERE used_at IS NULL");
 await request(app).post('/api/wp-connect/pair').send(pairBody(old)).expect(409);
 const wrong=(await owner(request(app).post('/api/wp-connect/pairing-codes')).send({}).expect(200)).body.code;
 const rejected=await request(app).post('/api/wp-connect/pair').send({...pairBody(wrong),application_password:'nope nope'}).expect(409);
 assert.deepEqual(rejected.body.issues,['WP_CONNECT_CREDENTIALS_REJECTED']);
 await request(app).post('/api/wp-connect/pair').send(pairBody(wrong)).expect(409);
 // Pairing the same site again replaces the old connection.
 const fresh=(await owner(request(app).post('/api/wp-connect/pairing-codes')).send({}).expect(200)).body.code;
 await request(app).post('/api/wp-connect/pair').send(pairBody(fresh)).expect(201);
 assert.deepEqual((await pool.query('SELECT status FROM wp_connect_sites ORDER BY id')).rows.map(r=>r.status),['replaced','connected']);
});

test('pairing attempts are limited per address',{skip:!DB&&'no Postgres'},async t=>{
 const {app}=await setup(t,{limiter:attemptLimiter({max:2})});
 await request(app).post('/api/wp-connect/pair').send(pairBody('CS-AAAAA-BBBBB')).expect(409);
 await request(app).post('/api/wp-connect/pair').send(pairBody('CS-AAAAA-BBBBC')).expect(409);
 await request(app).post('/api/wp-connect/pair').send(pairBody('CS-AAAAA-BBBBD')).expect(429);
});

test('incoming and outgoing proposals, approve with backup, place after confirmation, check, restore, disconnect',{skip:!DB&&'no Postgres'},async t=>{
 const {app,pool,wp}=await setup(t);
 const code=(await owner(request(app).post('/api/wp-connect/pairing-codes')).send({}).expect(200)).body.code;
 wp.secret=(await request(app).post('/api/wp-connect/pair').send(pairBody(code)).expect(201)).body.signing_secret;
 const siteId=(await owner(request(app).get('/api/wp-connect/sites')).expect(200)).body.sites[0].id;
 await request(app).post('/api/wp-connect/sites/'+siteId+'/link-suggestions').send({direction:'incoming',url:TARGET}).expect(403);
 const incoming=(await owner(request(app).post('/api/wp-connect/sites/'+siteId+'/link-suggestions')).send({direction:'incoming',url:TARGET}).expect(200)).body;
 assert.deepEqual(incoming.suggestions.map(s=>[s.source,s.anchor]),[[SOURCE,'internal linking audit']]);
 const outgoing=(await owner(request(app).post('/api/wp-connect/sites/'+siteId+'/link-suggestions')).send({direction:'outgoing',url:SOURCE}).expect(200)).body;
 assert.deepEqual(outgoing.suggestions.map(s=>[s.target,s.anchor]),[[TARGET,'internal linking audit']]);
 await owner(request(app).post('/api/wp-connect/sites/'+siteId+'/link-suggestions')).send({direction:'incoming',url:'https://other.example/x/'}).expect(409);

 const s=outgoing.suggestions[0];
 const job=(await owner(request(app).post('/api/wp-connect/sites/'+siteId+'/link-jobs')).send({...s,direction:'outgoing'}).expect(200)).body.job;
 assert.equal(job.status,'PREPARED');
 const stored=(await pool.query('SELECT backup FROM wp_connect_link_jobs WHERE id=$1',[job.id])).rows[0];
 assert.equal(stored.backup.raw,RAW,'the source page is backed up before anything changes');
 assert.equal(wp.content,RAW);
 await owner(request(app).post('/api/wp-connect/link-jobs/'+job.id+'/apply')).send({}).expect(400);
 const applied=(await owner(request(app).post('/api/wp-connect/link-jobs/'+job.id+'/apply')).send({confirmation:'publiceer'}).expect(200)).body;
 assert.equal(applied.job.status,'APPLIED');assert.equal(applied.public_verified,true);
 assert.match(wp.content,/<a href="https:\/\/client\.example\/internal-linking-audit\/">internal linking audit<\/a>/);
 await owner(request(app).post('/api/wp-connect/link-jobs/'+job.id+'/apply')).send({confirmation:'publiceer'}).expect(409);
 const checked=(await owner(request(app).post('/api/wp-connect/link-jobs/'+job.id+'/verify')).send({}).expect(200)).body;
 assert.equal(checked.public_verified,true);
 const restored=(await owner(request(app).post('/api/wp-connect/link-jobs/'+job.id+'/rollback')).send({confirmation:'publiceer'}).expect(200)).body;
 assert.equal(restored.job.status,'ROLLED_BACK');assert.equal(restored.public_verified,true);
 assert.equal(wp.content,RAW);
 const list=(await owner(request(app).get('/api/wp-connect/link-jobs?site_id='+siteId)).expect(200)).body.jobs;
 assert.deepEqual(list[0].history.map(h=>h.status),['PREPARED','APPLY_REQUESTED','APPLIED','CHECKED','ROLLBACK_REQUESTED','ROLLED_BACK']);
 assert.ok(!JSON.stringify(list).includes('"raw"'),'the backup content stays on the server');
 // A changed page is refused at approval.
 const again=(await owner(request(app).post('/api/wp-connect/sites/'+siteId+'/link-suggestions')).send({direction:'outgoing',url:SOURCE}).expect(200)).body.suggestions[0];
 wp.content=wp.content.replace('shows','lists');
 await owner(request(app).post('/api/wp-connect/sites/'+siteId+'/link-jobs')).send({...again,direction:'outgoing'}).expect(409);
 // Disconnecting wipes the stored credentials; the site can no longer be used.
 await owner(request(app).post('/api/wp-connect/sites/'+siteId+'/disconnect')).send({}).expect(200);
 const row=(await pool.query('SELECT status,wp_app_password,signing_secret FROM wp_connect_sites WHERE id=$1',[siteId])).rows[0];
 assert.deepEqual(row,{status:'disconnected',wp_app_password:'',signing_secret:''});
 await owner(request(app).post('/api/wp-connect/sites/'+siteId+'/link-suggestions')).send({direction:'incoming',url:TARGET}).expect(409);
});

// Owner 2026-12-03: "ja" to 1. links where they move rankings and 2. proof per link. Search Console is a stand-in here.
test('Search Console: property check, opportunities, the query stays with the link, before/after proof without invented zeros',{skip:!DB&&'no Postgres'},async t=>{
 let clock=new Date('2026-11-01T08:00:00Z'),token='gsc-token';
 const metricCalls=[];
 const gscOptions={
  now:()=>clock,gscTokenProvider:async()=>token,env:{GSC_SERVICE_ACCOUNT_JSON:JSON.stringify({client_email:'reader@project.iam.gserviceaccount.com'})},
  gscReaders:{
   queryPages:async(property)=>{
    if(property==='sc-domain:client.example')throw Error('GSC 403');
    return [{query:'internal linking audit',url:TARGET,clicks:4,impressions:420,position:8.3},{query:'top',url:SOURCE,clicks:50,impressions:900,position:1.4}];
   },
   pageMetrics:async(property,page,opts)=>{
    metricCalls.push([page,opts.startDate,opts.endDate]);
    return opts.startDate<'2026-11-01'?{clicks:3,impressions:200,position:11.2,topQueries:[{query:'internal linking audit',clicks:1,impressions:80,position:9.1}]}
     :{clicks:null,impressions:null,position:null,topQueries:[]};
   }
  }
 };
 const {app,pool,wp}=await setup(t,{gscOptions});
 const code=(await owner(request(app).post('/api/wp-connect/pairing-codes')).send({}).expect(200)).body.code;
 wp.secret=(await request(app).post('/api/wp-connect/pair').send(pairBody(code)).expect(201)).body.signing_secret;
 const siteId=(await owner(request(app).get('/api/wp-connect/sites')).expect(200)).body.sites[0].id;
 assert.equal((await owner(request(app).get('/api/wp-connect/gsc-account')).expect(200)).body.service_account_email,'reader@project.iam.gserviceaccount.com');
 await owner(request(app).get('/api/wp-connect/sites/'+siteId+'/opportunities')).expect(409);
 await owner(request(app).post('/api/wp-connect/sites/'+siteId+'/gsc')).send({property:'sc-domain:other.example'}).expect(400);
 const noAccess=(await owner(request(app).post('/api/wp-connect/sites/'+siteId+'/gsc')).send({property:'sc-domain:client.example'}).expect(409)).body;
 assert.deepEqual([noAccess.issues,noAccess.service_account_email],[['WP_CONNECT_GSC_NO_ACCESS'],'reader@project.iam.gserviceaccount.com']);
 token=null;
 await owner(request(app).post('/api/wp-connect/sites/'+siteId+'/gsc')).send({property:'https://client.example/'}).expect(503);
 token='gsc-token';
 assert.equal((await owner(request(app).post('/api/wp-connect/sites/'+siteId+'/gsc')).send({property:'https://client.example'}).expect(200)).body.gsc_property,'https://client.example/');
 const opp=(await owner(request(app).get('/api/wp-connect/sites/'+siteId+'/opportunities')).expect(200)).body;
 assert.deepEqual(opp.opportunities.map(o=>[o.url,o.query,o.position,o.query_impressions]),[[TARGET,'internal linking audit',8.3,420]]);
 assert.deepEqual([opp.start_date,opp.end_date],['2026-10-02','2026-10-29']);
 // The opportunity's query goes into the proposal search and stays with the approved link.
 const s=(await owner(request(app).post('/api/wp-connect/sites/'+siteId+'/link-suggestions')).send({direction:'incoming',url:TARGET,query:'internal linking audit'}).expect(200)).body.suggestions[0];
 const job=(await owner(request(app).post('/api/wp-connect/sites/'+siteId+'/link-jobs')).send({...s,direction:'incoming',query:'internal linking audit'}).expect(200)).body.job;
 await owner(request(app).post('/api/wp-connect/link-jobs/'+job.id+'/measure')).send({}).expect(409);
 await owner(request(app).post('/api/wp-connect/link-jobs/'+job.id+'/apply')).send({confirmation:'publiceer'}).expect(200);
 const applied=(await pool.query('SELECT applied_at,gsc_query FROM wp_connect_link_jobs WHERE id=$1',[job.id])).rows[0];
 assert.ok(applied.applied_at);assert.equal(applied.gsc_query,'internal linking audit');
 // Pretend the link went live on 1 November, then let time pass.
 await pool.query("UPDATE wp_connect_link_jobs SET applied_at='2026-11-01T09:00:00Z' WHERE id=$1",[job.id]);
 clock=new Date('2026-11-02T00:00:00Z');
 let listed=(await owner(request(app).get('/api/wp-connect/link-jobs?site_id='+siteId)).expect(200)).body.jobs[0];
 assert.equal(listed.measure_due,false,'nothing is final yet');
 clock=new Date('2026-11-05T00:00:00Z');
 listed=(await owner(request(app).get('/api/wp-connect/link-jobs?site_id='+siteId)).expect(200)).body.jobs[0];
 assert.equal(listed.measure_due,true);
 let m=(await owner(request(app).post('/api/wp-connect/link-jobs/'+job.id+'/measure')).send({}).expect(200)).body.job.measurement;
 assert.deepEqual([m.before.page,m.before.query.position,m.after],[{clicks:3,impressions:200,position:11.2},9.1,undefined]);
 clock=new Date('2026-12-03T00:00:00Z');
 m=(await owner(request(app).post('/api/wp-connect/link-jobs/'+job.id+'/measure')).send({}).expect(200)).body.job.measurement;
 assert.deepEqual([m.after.page,m.after.query],[null,null],'no Search Console row is reported as no data, never as zero');
 assert.equal(metricCalls.length,2);
 const again=(await owner(request(app).post('/api/wp-connect/link-jobs/'+job.id+'/measure')).send({}).expect(200)).body.job;
 assert.equal(metricCalls.length,2,'a measured period is not read again');assert.equal(again.measure_due,false);
});

// Owner 2026-12-03: links on Elementor pages. The plugin's link-source route says "elementor"; the job backs up the exact
// `_elementor_data` JSON and the write goes to the Elementor route, signed as such.
test('Elementor page: backup of the stored JSON, signed Elementor write, restore',{skip:!DB&&'no Postgres'},async t=>{
 const {phpJsonEscape}=require('../src/growth-wordpress-elementor.cjs');
 const {app,pool,wp}=await setup(t);
 const tree=[{id:'s1',elType:'section',settings:{},elements:[{id:'w1',elType:'widget',widgetType:'text-editor',settings:{editor:'<p>'+PARAGRAPH+'</p>'},elements:[]}]}];
 let data=JSON.stringify(tree).replaceAll('/','\\/');
 const original=data;
 const inner=wp.fetch;
 const writes=[];
 wp.fetch=async(url,options={})=>{
  const u=new URL(url);
  if(u.pathname==='/wp-json/contentscale-connect/v1/link-source/41')
   return {ok:true,status:200,json:async()=>({post_id:41,link:SOURCE,type:'page',status:'publish',modified_gmt:wp.modified,builder:'elementor',
    elementor_data:data,data_sha256:createHash('sha256').update(data).digest('hex')})};
  const m=/^\/wp-json\/contentscale-connect\/v1\/link-elementor-(apply|rollback)\/41$/.exec(u.pathname);
  if(m){
   const ts=options.headers['X-ContentScale-Timestamp'];
   const expected=createHmac('sha256',wp.secret).update(['cs-elementor',ts,m[1],41,options.body].join('\n')).digest('hex');
   if(options.headers['X-ContentScale-Signature']!==expected)return {ok:false,status:403};
   const plan=JSON.parse(options.body);writes.push(m[1]);
   const plain=phpJsonEscape(plan.anchor_html),link=phpJsonEscape('<a href="'+plan.target+'">'+plan.anchor_html+'</a>');
   data=m[1]==='apply'?data.replace(plain,link):data.replace(link,plain);
   wp.applied=m[1]==='apply';wp.modified=m[1]==='apply'?'2026-12-03T10:00:00':'2026-12-03T10:05:00';
   return {ok:true,status:201,json:async()=>({status:m[1]==='apply'?'APPLIED':'ROLLED_BACK',post_id:41,raw_sha256:createHash('sha256').update(data).digest('hex'),modified_gmt:wp.modified})};
  }
  return inner(url,options);
 };
 const code=(await owner(request(app).post('/api/wp-connect/pairing-codes')).send({}).expect(200)).body.code;
 wp.secret=(await request(app).post('/api/wp-connect/pair').send(pairBody(code)).expect(201)).body.signing_secret;
 const siteId=(await owner(request(app).get('/api/wp-connect/sites')).expect(200)).body.sites[0].id;
 const s=(await owner(request(app).post('/api/wp-connect/sites/'+siteId+'/link-suggestions')).send({direction:'incoming',url:TARGET}).expect(200)).body.suggestions[0];
 const job=(await owner(request(app).post('/api/wp-connect/sites/'+siteId+'/link-jobs')).send({...s,direction:'incoming'}).expect(200)).body.job;
 assert.equal(job.builder,'elementor');
 const stored=(await pool.query('SELECT backup FROM wp_connect_link_jobs WHERE id=$1',[job.id])).rows[0].backup;
 assert.deepEqual([stored.builder,stored.raw===original,stored.widget_id],['elementor',true,'w1']);
 await owner(request(app).post('/api/wp-connect/link-jobs/'+job.id+'/apply')).send({confirmation:'publiceer'}).expect(200);
 assert.match(JSON.parse(data)[0].elements[0].settings.editor,/<a href="https:\/\/client\.example\/internal-linking-audit\/">internal linking audit<\/a>/);
 const list=(await owner(request(app).get('/api/wp-connect/link-jobs?site_id='+siteId)).expect(200)).body.jobs;
 assert.equal(list[0].builder,'elementor');
 await owner(request(app).post('/api/wp-connect/link-jobs/'+job.id+'/rollback')).send({confirmation:'publiceer'}).expect(200);
 assert.equal(data,original);assert.deepEqual(writes,['apply','rollback']);
 assert.equal(wp.content,RAW,'the classic post_content was not touched');
});
