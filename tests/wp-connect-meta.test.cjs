'use strict';
// Owner 2026-12-03: "ja bouwen" — SEO title and meta description on every page of a connected client site, the same way as
// links: proposal → owner approval (backup of the current value) → the confirmation word → the plugin writes exactly that
// value → the normal public page is checked → restore per field. Rank Math only; the WordPress page title is never touched.
// Perfect Roofing Team stays blocked for these writes until the owner lifts it (WP_CONNECT_META_BLOCKED_HOSTS).
const test=require('node:test'),assert=require('node:assert/strict');
const {execFileSync,spawnSync}=require('node:child_process');
const {createHmac}=require('node:crypto');
const fs=require('node:fs'),path=require('node:path');
const express=require('express');
const request=require('supertest');
const {registerWpConnectSites}=require('../src/wp-connect-sites.cjs');
const {createWordPressCredentialStore}=require('../src/growth-wordpress-credentials.cjs');

const php=spawnSync('php',['-v']).status===0;
const DB=process.env.PREWRITE_E2E_DATABASE_URL||process.env.GROWTH_E2E_DATABASE_URL;
const SECRET='a'.repeat(64);
const PAGE='https://client.example/services/';

// ---------- the plugin routes (PHP) ----------
function runPhp(input){
 return JSON.parse(execFileSync('php',[path.join(__dirname,'php','meta-harness.php'),JSON.stringify({
  post:{ID:41,post_type:'page',post_status:'publish',link:PAGE},secret:SECRET,signed_secret:SECRET,paired_user:3,current_user:3,
  app_password_uuid:'uuid-1',host:'client.example',seo:'rank_math',...input})],{encoding:'utf8'}));
}
const plan=(over={})=>JSON.stringify({source:PAGE,review_sha256:'c'.repeat(64),field:'title',
 expected:{state:'present',value:'Old title | Client'},proposed:'Roof repair in Lodi, NJ | Client',...over});

test('plugin: the source route gives the current Rank Math values only to the paired user',{skip:!php&&'php not installed'},()=>{
 const meta={rank_math_title:['Old title | Client'],rank_math_description:['Two','values']};
 const ok=runPhp({mode:'source',url:PAGE,meta}).results[0];
 assert.equal(ok.status,200);
 assert.deepEqual([ok.data.post_id,ok.data.link,ok.data.seo_plugin],[41,PAGE,'rank_math']);
 assert.deepEqual(ok.data.fields,{title:{state:'present',value:'Old title | Client'},description:{state:'unsupported',value:''}});
 assert.equal(runPhp({mode:'source',url:PAGE,meta,current_user:4}).results[0].status,403);
 assert.equal(runPhp({mode:'source',url:PAGE,meta,app_password_uuid:'other'}).results[0].status,403);
 assert.equal(runPhp({mode:'source',url:'https://client.example/unknown/',meta}).results[0].status,404);
 assert.equal(runPhp({mode:'source',url:PAGE,meta:{}}).results[0].data.fields.title.state,'absent');
 assert.equal(runPhp({mode:'source',url:PAGE,meta,seo:'yoast'}).results[0].data.seo_plugin,'yoast');
});

test('plugin: apply and restore one value, replay refused, a changed value or another secret refused',{skip:!php&&'php not installed'},()=>{
 const meta={rank_math_title:['Old title | Client']};
 const applied=runPhp({mode:'write',route:'/contentscale-connect/v1/meta-apply/41',body:plan(),meta});
 assert.equal(applied.results[0].status,201);
 assert.equal(applied.results[0].data.status,'APPLIED');
 assert.equal(applied.results[1].status,409,'the same signed request cannot be replayed');
 assert.deepEqual(applied.meta.rank_math_title,['Roof repair in Lodi, NJ | Client']);
 assert.ok(applied.cleared.includes('litespeed_purge_post'),'the page cache of this page is cleared');
 const restored=runPhp({mode:'write',route:'/contentscale-connect/v1/meta-rollback/41',body:plan(),meta:applied.meta,options:applied.options});
 assert.equal(restored.results[0].data.status,'ROLLED_BACK');
 assert.deepEqual(restored.meta.rank_math_title,['Old title | Client']);
 // Restore needs a confirmed apply first.
 assert.equal(runPhp({mode:'write',route:'/contentscale-connect/v1/meta-rollback/41',body:plan(),meta:{rank_math_title:['Roof repair in Lodi, NJ | Client']}}).results[0].status,409);
 // Someone changed the title in WordPress after the backup: nothing is written.
 const changed=runPhp({mode:'write',route:'/contentscale-connect/v1/meta-apply/41',body:plan(),meta:{rank_math_title:['Edited by hand']}});
 assert.equal(changed.results[0].status,409);assert.deepEqual(changed.meta.rank_math_title,['Edited by hand']);
 for(const extra of [{signed_secret:'d'.repeat(64)},{current_user:4},{app_password_uuid:'other'}]){
  const out=runPhp({mode:'write',route:'/contentscale-connect/v1/meta-apply/41',body:plan(),meta,...extra});
  assert.equal(out.results[0].status,403,JSON.stringify(extra));assert.deepEqual(out.meta.rank_math_title,['Old title | Client']);
 }
});

test('plugin: an empty value is added and restored to empty; no Rank Math, HTML or another page is refused',{skip:!php&&'php not installed'},()=>{
 const body=plan({field:'description',expected:{state:'absent',value:''},proposed:'Free roof inspection in Lodi.'});
 const applied=runPhp({mode:'write',route:'/contentscale-connect/v1/meta-apply/41',body,meta:{}});
 assert.equal(applied.results[0].status,201);
 assert.deepEqual(applied.meta.rank_math_description,['Free roof inspection in Lodi.']);
 const restored=runPhp({mode:'write',route:'/contentscale-connect/v1/meta-rollback/41',body,meta:applied.meta,options:applied.options});
 assert.equal(restored.results[0].status,201);
 assert.equal(restored.meta.rank_math_description,undefined,'restored to no value, as before');
 assert.equal(runPhp({mode:'write',route:'/contentscale-connect/v1/meta-apply/41',body,meta:{},seo:'yoast'}).results[0].status,409);
 assert.equal(runPhp({mode:'write',route:'/contentscale-connect/v1/meta-apply/41',body:plan({proposed:'<script>x</script>'}),meta:{rank_math_title:['Old title | Client']}}).results[0].status,400);
 assert.equal(runPhp({mode:'write',route:'/contentscale-connect/v1/meta-apply/41',body:plan({field:'focus_keyword'}),meta:{rank_math_title:['Old title | Client']}}).results[0].status,400);
 assert.equal(runPhp({mode:'write',route:'/contentscale-connect/v1/meta-apply/41',body:plan({source:'https://client.example/other/'}),meta:{rank_math_title:['Old title | Client']}}).results[0].status,409);
});

test('the plugin file is valid PHP and is loaded by the plugin; plugin version raised',{skip:!php&&'php not installed'},()=>{
 const dir=path.join(__dirname,'..','wordpress','contentscale-connect');
 execFileSync('php',['-l',path.join(dir,'meta-write.php')]);
 const main=fs.readFileSync(path.join(dir,'contentscale-connect.php'),'utf8');
 assert.match(main,/require_once __DIR__ \. "\/meta-write\.php";/);
 assert.match(main,/Version: 0\.13\.0/);
});

// ---------- the ContentScale routes (real Express + Postgres; WordPress is a stand-in) ----------
const APP_PASSWORD='abcd efgh ijkl mnop qrst uvwx';
const store=createWordPressCredentialStore({keys:{k1:Buffer.alloc(32,7).toString('base64')},active:'k1'});
function wordpress(origin){
 const wp={secret:null,meta:{rank_math_title:['Old title | Client']},seo:'rank_math',calls:[],claims:new Set(),title:null,description:null};
 const ok=(json,status=200)=>({ok:true,status,json:async()=>json});
 wp.fetch=async(url,options={})=>{
  wp.calls.push({url,options});
  const authorized=options.headers?.Authorization==='Basic '+Buffer.from('editor:'+APP_PASSWORD).toString('base64');
  const u=new URL(url);
  if(u.pathname==='/wp-json/wp/v2/users/me')return authorized?ok({id:3,username:'editor',capabilities:{edit_posts:true,edit_pages:true}}):{ok:false,status:401};
  if(!authorized)return {ok:false,status:401};
  if(u.pathname==='/wp-json/contentscale-connect/v1/meta-source'){
   if(u.searchParams.get('url')!==origin+'/services/')return {ok:false,status:404,json:async()=>({code:'contentscale_meta_not_found'})};
   const field=k=>{const v=wp.meta[k]||[];return v.length===0?{state:'absent',value:''}:v.length===1?{state:'present',value:v[0]}:{state:'unsupported',value:''}};
   return ok({post_id:41,link:origin+'/services/',type:'page',status:'publish',seo_plugin:wp.seo,
    fields:{title:field('rank_math_title'),description:field('rank_math_description')}});
  }
  const m=/^\/wp-json\/contentscale-connect\/v1\/meta-(apply|rollback)\/41$/.exec(u.pathname);
  if(m){
   const ts=options.headers['X-ContentScale-Timestamp'];
   const sig=createHmac('sha256',wp.secret).update(['cs-meta',ts,m[1],41,options.body].join('\n')).digest('hex');
   if(options.headers['X-ContentScale-Signature']!==sig)return {ok:false,status:403};
   const p=JSON.parse(options.body),key='rank_math_'+p.field;
   const before=p.expected.state==='absent'?[]:[p.expected.value];
   const expected=m[1]==='apply'?before:[p.proposed],next=m[1]==='apply'?[p.proposed]:before;
   if(JSON.stringify(wp.meta[key]||[])!==JSON.stringify(expected)||wp.claims.has(m[1]+p.review_sha256))return {ok:false,status:409};
   wp.claims.add(m[1]+p.review_sha256);
   if(next.length)wp.meta[key]=next;else delete wp.meta[key];
   return ok({status:m[1]==='apply'?'APPLIED':'ROLLED_BACK',post_id:41,field:p.field},201);
  }
  return {ok:false,status:404,json:async()=>({code:'rest_no_route'})};
 };
 // The public page shows what Rank Math stores (or the template when nothing is stored).
 wp.readHtml=async url=>({final_url:url,status:200,truncated:false,html:'<html><head><title>'+(wp.meta.rank_math_title?.[0]||'Services - Client')+
  '</title>'+(wp.meta.rank_math_description?'<meta name="description" content="'+wp.meta.rank_math_description[0].replace(/"/g,'&quot;')+'">':'')+'</head><body></body></html>'});
 return wp;
}
async function setup(t,{origin='https://client.example',env={}}={}){
 const {Pool}=require('pg');
 // An own schema: the other WP Connect test files use the same database at the same time.
 const admin=new Pool({connectionString:DB});
 await admin.query('CREATE SCHEMA IF NOT EXISTS wp_connect_meta_test');await admin.end();
 const pool=new Pool({connectionString:DB,options:'-c search_path=wp_connect_meta_test'});
 t.after(()=>pool.end());
 await pool.query('DROP TABLE IF EXISTS wp_connect_meta_jobs, wp_connect_link_jobs, wp_connect_sites, wp_connect_pairings');
 const wp=wordpress(origin);
 const app=express();app.use(express.json());
 const verifyGrowthAdmin=(req,res,next)=>{if(req.headers['x-admin-key']==='owner')req.engineUser={isAdmin:true,adminId:'owner-1'};next()};
 const fetchImpl=(...a)=>wp.fetch(...a);
 registerWpConnectSites({app,pool,verifyGrowthAdmin,fetchImpl,credentials:()=>store});
 require('../src/wp-connect-meta.cjs').registerWpConnectMeta({app,pool,verifyGrowthAdmin,fetchImpl,credentials:()=>store,readHtml:wp.readHtml,env});
 const owner=r=>r.set('X-Admin-Key','owner');
 const code=(await owner(request(app).post('/api/wp-connect/pairing-codes')).send({}).expect(200)).body.code;
 wp.secret=(await request(app).post('/api/wp-connect/pair').send({code,site_url:origin+'/',user_login:'editor',application_password:APP_PASSWORD}).expect(201)).body.signing_secret;
 const siteId=(await owner(request(app).get('/api/wp-connect/sites')).expect(200)).body.sites[0].id;
 return {app,pool,wp,owner,siteId,page:origin+'/services/'};
}

test('read, approve with backup, place after the confirmation word, public check, restore',{skip:!DB&&'no Postgres'},async t=>{
 const {app,pool,wp,owner,siteId}=await setup(t);
 await request(app).get('/api/wp-connect/sites/'+siteId+'/meta?url='+encodeURIComponent(PAGE)).expect(403);
 const read=(await owner(request(app).get('/api/wp-connect/sites/'+siteId+'/meta?url='+encodeURIComponent(PAGE))).expect(200)).body.page;
 assert.deepEqual([read.post_id,read.seo_plugin,read.writable],[41,'rank_math',true]);
 assert.deepEqual(read.fields.title,{state:'present',value:'Old title | Client'});
 assert.deepEqual(read.public,{status:'observed',title:'Old title | Client',description:null});
 await owner(request(app).get('/api/wp-connect/sites/'+siteId+'/meta?url='+encodeURIComponent('https://other.example/x/'))).expect(409);

 const proposal={url:PAGE,post_id:41,field:'title',current:read.fields.title,proposed:'  Roof repair in Lodi, NJ | Client  '};
 await owner(request(app).post('/api/wp-connect/sites/'+siteId+'/meta-jobs')).send({...proposal,proposed:'<b>x</b>'}).expect(400);
 await owner(request(app).post('/api/wp-connect/sites/'+siteId+'/meta-jobs')).send({...proposal,proposed:'Old title | Client'}).expect(400);
 const job=(await owner(request(app).post('/api/wp-connect/sites/'+siteId+'/meta-jobs')).send(proposal).expect(200)).body.job;
 assert.deepEqual([job.status,job.field,job.proposed,job.before],['PREPARED','title','Roof repair in Lodi, NJ | Client','Old title | Client']);
 const stored=(await pool.query('SELECT backup FROM wp_connect_meta_jobs WHERE id=$1',[job.id])).rows[0].backup;
 assert.deepEqual(stored.expected,{state:'present',value:'Old title | Client'},'the current value is backed up');
 assert.deepEqual(wp.meta.rank_math_title,['Old title | Client'],'nothing changes at approval');

 await owner(request(app).post('/api/wp-connect/meta-jobs/'+job.id+'/apply')).send({}).expect(400);
 const applied=(await owner(request(app).post('/api/wp-connect/meta-jobs/'+job.id+'/apply')).send({confirmation:'publiceer'}).expect(200)).body;
 assert.deepEqual([applied.job.status,applied.public_verified],['APPLIED',true]);
 assert.deepEqual(wp.meta.rank_math_title,['Roof repair in Lodi, NJ | Client']);
 await owner(request(app).post('/api/wp-connect/meta-jobs/'+job.id+'/apply')).send({confirmation:'publiceer'}).expect(409);
 const checked=(await owner(request(app).post('/api/wp-connect/meta-jobs/'+job.id+'/verify')).send({}).expect(200)).body;
 assert.equal(checked.public_verified,true);
 const restored=(await owner(request(app).post('/api/wp-connect/meta-jobs/'+job.id+'/rollback')).send({confirmation:'publiceer'}).expect(200)).body;
 assert.deepEqual([restored.job.status,restored.public_verified],['ROLLED_BACK',true]);
 assert.deepEqual(wp.meta.rank_math_title,['Old title | Client']);
 const list=(await owner(request(app).get('/api/wp-connect/meta-jobs?site_id='+siteId)).expect(200)).body.jobs;
 assert.deepEqual(list[0].history.map(h=>h.status),['PREPARED','APPLY_REQUESTED','APPLIED','CHECKED','ROLLBACK_REQUESTED','ROLLED_BACK']);
 // Only the Rank Math route is ever called to write: never the WordPress page itself (its title stays as it is).
 assert.ok(!wp.calls.some(c=>c.options.method==='POST'&&/\/wp\/v2\//.test(c.url)));
});

test('an empty description gets a value and is restored to empty; a value changed by hand is refused',{skip:!DB&&'no Postgres'},async t=>{
 const {app,wp,owner,siteId}=await setup(t);
 const read=(await owner(request(app).get('/api/wp-connect/sites/'+siteId+'/meta?url='+encodeURIComponent(PAGE))).expect(200)).body.page;
 assert.deepEqual(read.fields.description,{state:'absent',value:''});
 const job=(await owner(request(app).post('/api/wp-connect/sites/'+siteId+'/meta-jobs')).send({url:PAGE,post_id:41,field:'description',
  current:read.fields.description,proposed:'Free roof inspection in Lodi, NJ. Written estimate the same week.'}).expect(200)).body.job;
 const applied=(await owner(request(app).post('/api/wp-connect/meta-jobs/'+job.id+'/apply')).send({confirmation:'publiceer'}).expect(200)).body;
 assert.equal(applied.public_verified,true);
 await owner(request(app).post('/api/wp-connect/meta-jobs/'+job.id+'/rollback')).send({confirmation:'publiceer'}).expect(200);
 assert.equal(wp.meta.rank_math_description,undefined);
 // What the owner saw is no longer what WordPress has: refused at approval, and at placing.
 await owner(request(app).post('/api/wp-connect/sites/'+siteId+'/meta-jobs')).send({url:PAGE,post_id:41,field:'title',
  current:{state:'present',value:'Something else'},proposed:'New'}).expect(409);
 const second=(await owner(request(app).post('/api/wp-connect/sites/'+siteId+'/meta-jobs')).send({url:PAGE,post_id:41,field:'title',
  current:{state:'present',value:'Old title | Client'},proposed:'New title'}).expect(200)).body.job;
 wp.meta.rank_math_title=['Edited by hand'];
 const conflict=(await owner(request(app).post('/api/wp-connect/meta-jobs/'+second.id+'/apply')).send({confirmation:'publiceer'}).expect(409)).body;
 assert.deepEqual(conflict.issues,['WP_CONNECT_META_CHANGED']);
 assert.deepEqual(wp.meta.rank_math_title,['Edited by hand']);
});

test('only Rank Math; Perfect Roofing Team blocked until the owner lifts it',{skip:!DB&&'no Postgres'},async t=>{
 {
  const {app,wp,owner,siteId}=await setup(t);
  wp.seo='yoast';
  const read=(await owner(request(app).get('/api/wp-connect/sites/'+siteId+'/meta?url='+encodeURIComponent(PAGE))).expect(200)).body.page;
  assert.deepEqual([read.writable,read.blocked_reason],[false,'WP_CONNECT_META_RANK_MATH_REQUIRED']);
  const r=(await owner(request(app).post('/api/wp-connect/sites/'+siteId+'/meta-jobs')).send({url:PAGE,post_id:41,field:'title',current:read.fields.title,proposed:'New'}).expect(409)).body;
  assert.deepEqual(r.issues,['WP_CONNECT_META_RANK_MATH_REQUIRED']);
 }
 {
  const origin='https://www.perfectroofingteam.com';
  const {app,owner,siteId,page}=await setup(t,{origin});
  const read=(await owner(request(app).get('/api/wp-connect/sites/'+siteId+'/meta?url='+encodeURIComponent(page))).expect(200)).body.page;
  assert.deepEqual([read.writable,read.blocked_reason],[false,'WP_CONNECT_META_SITE_BLOCKED'],'reading stays possible');
  const r=(await owner(request(app).post('/api/wp-connect/sites/'+siteId+'/meta-jobs')).send({url:page,post_id:41,field:'title',current:read.fields.title,proposed:'New'}).expect(409)).body;
  assert.deepEqual(r.issues,['WP_CONNECT_META_SITE_BLOCKED']);
 }
 {
  const origin='https://www.perfectroofingteam.com';
  const {app,owner,siteId,page}=await setup(t,{origin,env:{WP_CONNECT_META_BLOCKED_HOSTS:'none'}});
  const read=(await owner(request(app).get('/api/wp-connect/sites/'+siteId+'/meta?url='+encodeURIComponent(page))).expect(200)).body.page;
  assert.equal(read.writable,true,'the owner can lift the block on the server');
 }
});

// ---------- the screen ----------
test('the SEO tab has a connected-site section; every Dutch text has English and Spanish',()=>{
 const pageSrc=fs.readFileSync(path.join(__dirname,'..','src','wp-connect-page.cjs'),'utf8');
 assert.match(pageSrc,/<script src="\/wp-connect-meta-sites\.js\?v=1" defer><\/script>/);
 for(const id of ['meta-site','meta-site-url','meta-site-load','meta-site-jobs','meta-site-confirm'])assert.ok(pageSrc.includes('id="'+id+'"'),id);
 const src=fs.readFileSync(path.join(__dirname,'..','public','wp-connect-meta-sites.js'),'utf8');
 const texts=[...src.matchAll(/L\('((?:[^'\\]|\\.)*)'\)/g),...src.slice(src.indexOf('const ISSUES'),src.indexOf('// end texts')).matchAll(/: '((?:[^'\\]|\\.)*)'/g)];
 assert.ok(texts.length>20);
 const vm=require('node:vm');const dict=fs.readFileSync(path.join(__dirname,'..','public','wp-connect-i18n.js'),'utf8');
 for(const lang of ['en','es']){
  const w={document:{documentElement:{lang}}};w.window=w;vm.runInNewContext(dict,w);
  for(const m of texts){const text=vm.runInNewContext("'"+m[1]+"'");assert.notEqual(w.WPConnectT(text),text,lang+' missing: '+text)}
 }
});

let chromium=null;try{({chromium}=require('playwright'))}catch{}
test('browser: read the values, approve a title, place it only after the confirmation word, restore',{skip:!chromium&&'Playwright not installed',timeout:60000},async()=>{
 const {sign}=require('../src/owner-session.cjs');
 const {registerWpConnectPage}=require('../src/wp-connect-page.cjs');
 const KEY='w'.repeat(40),prev=process.env.GROWTH_FREE_ADMIN_KEY;process.env.GROWTH_FREE_ADMIN_KEY=KEY;
 const a=express();a.use(express.static(path.join(__dirname,'..','public')));registerWpConnectPage(a);
 const srv=a.listen(0),base='http://127.0.0.1:'+srv.address().port;
 const browser=await chromium.launch();
 try{
  const ctx=await browser.newContext();const exp=String(Date.now()+60000);
  await ctx.addCookies([{name:'gf_admin',value:exp+'.'+sign(KEY,exp),url:base}]);
  await ctx.addInitScript(()=>localStorage.setItem('adminKey','f'.repeat(64)));
  const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const calls=[];let status=null;
  const job=()=>({id:9,site_id:3,status,field:'title',source:PAGE,proposed:'Roof repair in Lodi, NJ',before:'Old title',public_verified:status==='PREPARED'?null:true,history:[]});
  await page.route('**/api/wp-connect/**',async route=>{
   const req=route.request(),url=new URL(req.url()),body=req.postData()?JSON.parse(req.postData()):null;
   calls.push([req.method(),url.pathname,body]);
   const json=data=>route.fulfill({contentType:'application/json',body:JSON.stringify({success:true,...data})});
   if(url.pathname==='/api/wp-connect/sites')return json({sites:[{id:3,origin:'https://client.example',label:'Client A',wp_user:'editor',links_live:0}]});
   if(url.pathname==='/api/wp-connect/gsc-account')return json({service_account_email:null});
   if(url.pathname==='/api/wp-connect/sites/3/meta')return json({page:{url:url.searchParams.get('url'),post_id:41,type:'page',seo_plugin:'rank_math',
    fields:{title:{state:'present',value:'Old title'},description:{state:'absent',value:''}},public:{status:'observed',title:'Old title',description:null},
    writable:true,blocked_reason:null,limits:{title:60,description:160}}});
   if(url.pathname==='/api/wp-connect/sites/3/meta-jobs'){status='PREPARED';return json({job:job()})}
   if(url.pathname==='/api/wp-connect/meta-jobs')return json({jobs:status?[job()]:[]});
   if(url.pathname==='/api/wp-connect/meta-jobs/9/apply'){status='APPLIED';return json({job:job(),public_verified:true})}
   if(url.pathname==='/api/wp-connect/meta-jobs/9/rollback'){status='ROLLED_BACK';return json({job:job(),public_verified:true})}
   return route.fulfill({status:404,contentType:'application/json',body:'{"success":false}'});
  });
  await page.goto(base+'/wp-connect?lang=nl#metadata');
  await page.locator('#meta-site option[value="3"]').waitFor({state:'attached'});
  await page.selectOption('#meta-site','3');
  await page.fill('#meta-site-url',PAGE);
  await page.click('#meta-site-load');
  await page.locator('#meta-site-current .meta-field').nth(1).waitFor();
  const shown=await page.locator('#meta-site-current').innerText();
  assert.match(shown,/Nu in Rank Math[\s\S]*Old title/);assert.match(shown,/leeg: Rank Math gebruikt de standaardinstelling/);
  await page.fill('#meta-site-new-title','Roof repair in Lodi, NJ');
  assert.match(await page.locator('#meta-site-current .count').first().innerText(),/23 \/ 60/);
  await page.click('#meta-site-current .meta-field >> nth=0 >> button');
  await page.locator('#meta-site-jobs tr').filter({hasText:'Goedgekeurd, back-up gemaakt'}).waitFor();
  assert.deepEqual(calls.find(c=>c[1]==='/api/wp-connect/sites/3/meta-jobs')[2],
   {url:PAGE,post_id:41,field:'title',current:{state:'present',value:'Old title'},proposed:'Roof repair in Lodi, NJ'});
  await page.click('#meta-site-jobs button:has-text("Plaatsen")');
  assert.match(await page.locator('#meta-site-jobs-status').innerText(),/Typ publiceer/);
  assert.ok(!calls.some(c=>c[1].endsWith('/apply')),'nothing is placed without the confirmation word');
  await page.fill('#meta-site-confirm','publiceer');
  await page.click('#meta-site-jobs button:has-text("Plaatsen")');
  await page.locator('#meta-site-jobs tr').filter({hasText:'Geplaatst'}).waitFor();
  assert.match(await page.locator('#meta-site-jobs-status').innerText(),/gecontroleerd en klopt/);
  await page.fill('#meta-site-confirm','publiceer');
  await page.click('#meta-site-jobs button:has-text("Herstellen")');
  await page.locator('#meta-site-jobs tr').filter({hasText:'Hersteld'}).waitFor();
  // English: English texts and the English confirmation word.
  await page.goto(base+'/wp-connect?lang=en#metadata');
  assert.equal(await page.locator('#meta-confirm-word').innerText(),'publish');
  assert.match(await page.locator('#tab-metadata').innerText(),/On a connected site/);
  assert.deepEqual(errors,[]);
 }finally{await browser.close();srv.close();if(prev===undefined)delete process.env.GROWTH_FREE_ADMIN_KEY;else process.env.GROWTH_FREE_ADMIN_KEY=prev}
});
