'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {createWordPressSeoAuditReader} = require('../src/wp-connect-audit.cjs');
const siteUrl = 'https://contentscale.site/';
const url = siteUrl + 'content-scaling/';
const config = {siteUrl, username:'editor', applicationPassword:'test-only'};
const data = {id:12,url,status:'publish',rank_math:{title:'Example',description:'',focus_keyword:'example'}};
test('reads only the expected origin and returns missing SEO fields', async()=>{
 const read=createWordPressSeoAuditReader({...config,fetchImpl:async(endpoint,options)=>{
  assert.equal(endpoint,siteUrl+'wp-json/contentscale-connect/v1/audit/12');
  assert.equal(options.method,'GET');assert.equal(options.redirect,'error');
  return {ok:true,json:async()=>data};
 }});
 assert.deepEqual(await read({postId:12,url}),{...data,missing:['description']});
});
test('rejects foreign origin and invalid IDs without sending credentials',async()=>{
 const read=createWordPressSeoAuditReader({...config,fetchImpl:async()=>{assert.fail('unexpected fetch');}});
 await assert.rejects(read({postId:12,url:'https://example.org/'}));
 await assert.rejects(read({postId:0,url}));
});
test('rejects wrong identity or malformed response',async()=>{
 for(const result of [{...data,id:13},{...data,url:siteUrl+'other/'},{...data,rank_math:{}}]){
  const read=createWordPressSeoAuditReader({...config,fetchImpl:async()=>({ok:true,json:async()=>result})});
  await assert.rejects(read({postId:12,url}));
 }
});
test('does not expose unknown response fields',async()=>{
 const read=createWordPressSeoAuditReader({...config,fetchImpl:async()=>({ok:true,json:async()=>({...data,secret:'never',rank_math:{...data.rank_math,secret:'never'}})})});
 assert.deepEqual(await read({postId:12,url}),{...data,missing:['description']});
});

test('includes explicitly stored canonical and social metadata when available', async () => {
 const social = {facebook_title:'OG',facebook_description:'',facebook_image:'',twitter_title:'X',twitter_description:'',twitter_image:'',twitter_use_facebook:'on'};
 const audit = {...data,canonical:'https://contentscale.site/content-scaling/',social};
 const read = createWordPressSeoAuditReader({...config,fetchImpl:async()=>({ok:true,json:async()=>audit})});
 assert.deepEqual(await read({postId:12,url}),{...audit,missing:['description']});
});

test('rejects nonpublic DNS results before opening a WordPress connection', async () => {
 const {fetchGrowthWordPressJson} = require('../src/growth-wordpress-https.cjs');
 await assert.rejects(fetchGrowthWordPressJson(siteUrl, {}, {
  lookup: async () => [{address:'192.168.1.1'}],
  request: () => assert.fail('unexpected HTTPS request')
 }), /WORDPRESS_PUBLIC_ADDRESS_REQUIRED/);
});

test('Growth audit only uses a reviewed mapping for the requested client and page', async t => {
 const {createWordPressCredentialStore} = require('../src/growth-wordpress-credentials.cjs');
 const keys = {fixture:Buffer.alloc(32,1).toString('base64')};
 process.env.WP_CONNECT_CREDENTIAL_KEYS = JSON.stringify(keys);
 const store = createWordPressCredentialStore({keys,active:'fixture'});
 const {createHash} = require('node:crypto');
 const {registerGrowthWordPressAuditRoute} = require('../src/growth-wordpress-audit-route.cjs');
 const record = {
  url, profile_id:22, wordpress_url:url, wordpress_post_id:12, wp_url:siteUrl, wp_user:'editor',
  wp_app_password:store.seal('credential',{wp_url:siteUrl,wp_user:'editor'}), html_content:'snapshot', locked:false, duplicate:false,
  source_sha256:createHash('sha256').update('snapshot').digest('hex')
 };
 let route, inventoryRoute, contentRoute, previewRoute, approveRoute, executionCheckRoute, requests = 0;
 let approvalStored = false;
 let applyRoute, rollbackRoute, appliedReport;
 let draft = false;
 let storedTitle = data.rank_math.title;
 const events = [];
 const verifyGrowthAdmin = () => {};
 registerGrowthWordPressAuditRoute({
  app:{get(path, middleware, handler) { if (path === '/growth/wordpress/link-audit') return; assert.equal(middleware,verifyGrowthAdmin); if (path.includes('/audit/')) route=handler; else if (path.includes('/inventory/')) inventoryRoute=handler; else if (path.includes('/content/')) contentRoute=handler; }, post(path,middleware,handler) {
   assert.equal(middleware,verifyGrowthAdmin);
   if(path.includes('/metadata-preview/')) previewRoute=handler;
   if(path.includes('/metadata-approve/')) approveRoute=handler;
   if(path.includes('/metadata-execution-check/')) executionCheckRoute=handler;
   if(path.includes('/metadata-staging-apply/')) applyRoute=handler;
   if(path.includes('/metadata-staging-rollback/')) rollbackRoute=handler;
  }},
  pool:{async query(sql, params) {
   if (sql.includes("->>'status'='STAGING_APPLIED'")) return {rows:appliedReport ? [{report:appliedReport}] : []};
   if (sql.includes("entry->'report'->'wp_connect'")) {
    assert.equal(params[0],42);
    return {rows:approvalStored ? [{approved:true}] : []};
   }
   if (sql.startsWith('UPDATE growth_free_checks SET publication_history=')) {
    assert.equal(params[0],42);
    const report=JSON.parse(params[1]);
    assert.equal(report.status,'not_published');
    assert.equal(report.wp_connect.approved_by,'admin');
    assert.equal(report.wp_connect.backup.rank_math.title,data.rank_math.title);
    events.push(report.wp_connect.status);
    if (report.wp_connect.status === 'STAGING_APPLIED') appliedReport = report;
    approvalStored = true;
    return {rows:[{publication_history:[]}]};
   }
   if (sql.includes('FROM prewrite_briefs')) {
    assert.deepEqual(params,[createHash('sha256').update('a'.repeat(64)).digest('hex')]);
    return {rows:[{id:41,status:'open',public_site:siteUrl,brief_json:{
     content_decision:{recommended_treatment:'EXPAND_EXISTING_PAGE',closest_existing_url:url},
     meta_package:{seo_title:'Brief SEO title'}
    }}]};
   }
   if (sql.includes('FROM growth_free_checks')) {
    assert.deepEqual(params,['c'.repeat(12)]);
    return {rows:[{id:42,url,status:'DONE',access_key:'b'.repeat(24)}]};
   }
   if (sql.includes('starts_with')) {
    assert.deepEqual(params,[7,22,siteUrl,26]);
    assert.match(sql,/p.profile_id = \$2/);
    assert.match(sql,/tracker_case_studies/);
    return {rows:[{...record,eligible:true}]};
   }
   if (sql.includes('FROM content_profiles cp') && !sql.includes('growth_wordpress_page_mapping')) {
    assert.deepEqual(params,[22]);
    return {rows:[record]};
   }
   assert.deepEqual(params,[7,12]);
   assert.match(sql,/m.tracker_client_id = p.tracker_client_id/);
   return {rows:[record]};
  }},
  verifyGrowthAdmin,
  readPublication:async () => ({status:'observed'}),
  fetchImpl:async (endpoint,options) => {
   requests++;
   if (options.method === 'POST') {
    const rollback = endpoint.includes('staging-rollback');
    assert.ok(options.headers['X-ContentScale-Signature']);
    assert.equal(events.at(-1),rollback ? 'STAGING_ROLLBACK_REQUESTED' : 'STAGING_DISPATCH_REQUESTED');
    storedTitle = rollback ? data.rank_math.title : 'Growth SEO title';
    return {ok:true,status:201,json:async()=>({status:rollback?'ROLLED_BACK':'APPLIED',post_id:12,field:'title'})};
   }
   assert.equal(options.method,'GET');
   const payload = endpoint.includes('/wp/v2/') ?
    {id:12,link:url,status:draft?'draft':'publish',modified_gmt:'2026-12-01T05:00:00',type:'post',content:{raw:'<p>Source</p>'},unrelated:'secret'} :
    {...data,status:draft?'draft':data.status,rank_math:{...data.rank_math,title:storedTitle},rank_math_storage:{title:'present',description:'absent',focus_keyword:'present'}};
   return {ok:true,json:async()=>payload};
  }
 });
 let status, result;
 const res = {set(){},status(code){status=code;return this;},json(body){result=body;}};
 const req = {params:{clientId:'7',pageId:'12'},engineUser:{isAdmin:true,adminId:'admin'}};
 await route({...req,engineUser:{isAdmin:false}},res);
 assert.equal(status,403);
 record.locked=true;
 await route(req,res);
 assert.equal(status,409);
 record.locked=false;
 record.wordpress_url=siteUrl+'other/';
 await route(req,res);
 assert.equal(status,409);
 assert.equal(requests,0);
 record.wordpress_url=url;
 await route(req,res);
 assert.equal(requests,1);
 assert.equal(result.audit.id,12);
 assert.equal(result.publication_allowed,false);
 assert.doesNotMatch(JSON.stringify(result),/fixture/);
 await inventoryRoute(req,res);
 assert.deepEqual(result.inventory.pages,[{url,post_id:12}]);
 assert.equal(result.inventory.links_source,'saved_tracker_snapshots');
 assert.doesNotMatch(JSON.stringify(result),/fixture|snapshot"/);
 await contentRoute(req,res);
 assert.equal(result.content.raw,'<p>Source</p>');
 assert.equal(result.content.type,'post');
 assert.match(result.content.revision.raw_sha256,/^[a-f0-9]{64}$/);
 assert.doesNotMatch(JSON.stringify(result),/secret|fixture/);
 const preview = {...req,params:{profileId:'22',postId:'12'},body:{url,title:'New SEO title'}};
 await previewRoute(preview,res);
 assert.equal(result.preview.changes.title.after,'New SEO title');
 assert.equal(result.preview.changes.title.before,data.rank_math.title);
 assert.equal(result.publication_allowed,false);
 await previewRoute({...preview,headers:{authorization:'Bearer '+'a'.repeat(64)},
  body:{url,source:{kind:'free-prewrite'}}},res);
 assert.deepEqual(result.preview.source,{kind:'free-prewrite',id:41});
 assert.equal(result.preview.changes.title.after,'Brief SEO title');
 await previewRoute({...preview,headers:{authorization:'Bearer '+'b'.repeat(24)},
  body:{url,source:{kind:'free-growth',public_id:'c'.repeat(12)},title:'Growth SEO title'}},res);
 assert.deepEqual(result.preview.source,{kind:'free-growth',id:42});
 assert.equal(result.preview.changes.title.after,'Growth SEO title');
 assert.doesNotMatch(JSON.stringify(result),new RegExp('b{24}'));
 const digest = result.preview.review_sha256;
 const approvedRequest = {...preview,headers:{authorization:'Bearer '+'b'.repeat(24)},
  body:{url,source:{kind:'free-growth',public_id:'c'.repeat(12)},title:'Growth SEO title',review_sha256:digest}};
 await approveRoute({...approvedRequest,body:{...approvedRequest.body,title:'Edited since preview'}},res);
 assert.equal(status,409);
 assert.deepEqual(result.issues,['WORDPRESS_PREVIEW_CHANGED']);
 await executionCheckRoute(approvedRequest,res);
 assert.equal(status,409);
 assert.deepEqual(result.issues,['WORDPRESS_APPROVAL_NOT_FOUND']);
 await approveRoute(approvedRequest,res);
 assert.equal(result.approval.status,'APPROVED');
 await executionCheckRoute(approvedRequest,res);
 assert.equal(result.execution.status,'READY_FOR_STAGING_REVIEW');
 assert.deepEqual(result.execution.fields.title,{expected:{state:'present',value:data.rank_math.title},proposed:'Growth SEO title'});
 await executionCheckRoute({...approvedRequest,body:{...approvedRequest.body,title:'Drifted title'}},res);
 assert.equal(status,409);
 assert.equal(result.publication_allowed,false);
 const sourceRequests = requests;
 await previewRoute({...preview,headers:{authorization:'Bearer '+'x'.repeat(24)},
  body:{url,source:{kind:'free-growth',public_id:'c'.repeat(12)},title:'Growth SEO title'}},res);
 assert.equal(status,404);
 await previewRoute({...preview,headers:{authorization:'Bearer '+'a'.repeat(64)},
  body:{url:siteUrl+'different/',source:{kind:'free-prewrite'}}},res);
 assert.equal(status,404);
 assert.equal(requests,sourceRequests);
 assert.match(digest,/^[a-f0-9]{64}$/);
 await previewRoute({...preview,body:{url,title:'Different SEO title'}},res);
 assert.notEqual(result.preview.review_sha256,digest);
 const beforeDenied = requests;
 await previewRoute({...preview,body:{post_title:'Forbidden'}},res);
 assert.equal(status,400);
 await previewRoute({...preview,body:{url:'https://other.example/page/',title:'New title'}},res);
 assert.equal(status,409);
 assert.deepEqual(result.issues,['WORDPRESS_PROFILE_DOMAIN_MISMATCH']);
 assert.equal(requests,beforeDenied);
 record.locked=false;
 // Owner 2026-12-07 ("beide, ik wil vrij schrijven"): Perfect Roofing Team is no longer locked; it gets the same checks as
 // any site — here the connection belongs to another site, so the normal domain check refuses it.
 record.url=record.wordpress_url='https://www.perfectroofingteam.com/service/';
 await previewRoute({...preview,body:{...preview.body,url:record.url}},res);
 assert.equal(status,409);
 assert.deepEqual(result.issues,['WORDPRESS_PROFILE_DOMAIN_MISMATCH'],'no WORDPRESS_BASELINE_LOCK any more');
 assert.equal(requests,beforeDenied);

 record.url=record.wordpress_url=url;
 draft=true;
 for (const [name,value] of Object.entries({WP_CONNECT_STAGING_ORIGIN:new URL(siteUrl).origin,WP_CONNECT_STAGING_METADATA_SECRET:'s'.repeat(32)})) {
  const previous = process.env[name];
  process.env[name]=value;
  t.after(()=>{if(previous===undefined) delete process.env[name]; else process.env[name]=previous;});
 }
 const {review_sha256,...stagingBody} = approvedRequest.body;
 await previewRoute({...approvedRequest,body:stagingBody},res);
 const stagingRequest = {...approvedRequest,body:{...stagingBody,review_sha256:result.preview.review_sha256}};
 await approveRoute(stagingRequest,res);
 await applyRoute(stagingRequest,res);
 assert.equal(result.execution.status,'APPLIED');
 assert.equal(result.history_recorded,true);
 storedTitle='An editor changed it';
 await rollbackRoute(stagingRequest,res);
 assert.deepEqual(result.issues,['WORDPRESS_STAGING_ROLLBACK_CONFLICT']);
 storedTitle='Growth SEO title';
 await rollbackRoute(stagingRequest,res);
 assert.equal(result.execution.status,'ROLLED_BACK');
 assert.equal(storedTitle,data.rank_math.title);
 assert.deepEqual(events.slice(-4),['STAGING_DISPATCH_REQUESTED','STAGING_APPLIED','STAGING_ROLLBACK_REQUESTED','STAGING_ROLLED_BACK']);
});

test('rendered audit reports canonical conflicts, alternates and exact same-origin links', () => {
 const {inspectWordPressPublication} = require('../src/growth-wordpress-publication.cjs');
 const html = `<html><head><link rel="canonical" href="${url}">
 <link rel="canonical" href="/other/"><link rel="alternate" hreflang="es" href="https://es.contentscale.site/guia/">
 <meta property="og:title" content="OG"><meta name="twitter:title" content="X"></head>
 <body><a href="/guide/#intro">Guide</a><a href="/guide/">Duplicate</a><a href="https://foreign.test/">Out</a></body></html>`;
 const observed = inspectWordPressPublication(html, url);
 assert.equal(observed.canonical_matches, false);
 assert.deepEqual(observed.hreflang, [{language:'es',url:'https://es.contentscale.site/guia/'}]);
 assert.deepEqual(observed.outgoing_internal_links, [siteUrl+'guide/']);
 assert.deepEqual(observed.social, {'og:title':['OG'],'twitter:title':['X']});
});

test('legacy profile API redacts Application Passwords and restricts update to the verified owner', async () => {
 const fs = require('node:fs');
 const source = fs.readFileSync(require.resolve('../src/index.js'),'utf8');
 const start = source.indexOf("app.get('/api/content/profiles',");
 const end = source.indexOf("app.patch('/api/content/profiles/:id/template'",start);
 const handlers = {};
 const app = Object.fromEntries(['get','post','put'].map(method => [
  method, (_path,...middleware) => { handlers[method] = middleware.at(-1); }
 ]));
 const row = {id:12,wp_user:'editor',wp_app_password:'fixture-secret'};
 const pool = {async query(sql, params) {
  if (sql.startsWith('SELECT id FROM engine_access_codes')) return {rows:[]};
  if (sql.includes('UPDATE content_profiles SET name=')) {
   assert.match(sql,/owner_code_id = \$27 OR \$28::boolean/);
   assert.deepEqual(params.slice(-3),['12',7,false]);
  }
  return {rows:[row]};
 }};
 new Function('app','pool','verifyEngineAccess','verifyAdmin',source.slice(start,end))(app,pool,()=>{},()=>{});
 const req = {headers:{},params:{id:'12'},body:{},engineUser:{codeId:7,isAdmin:false}};
 const payloads = [];
 const res = {set(){},status(){return this;},json(body){payloads.push(body);}};
 for (const method of ['get','post','put']) await handlers[method](req,res);
 assert.equal(payloads.length,3);
 for (const [i,payload] of payloads.entries()) {
  assert.equal(payload.success,true);
  const profile = i ? payload.profile : payload.profiles[0];
  assert.equal(profile.has_wp_app_password,true);
  assert.equal(Object.hasOwn(profile,'wp_app_password'),false);
 }
});

test('WordPress HTTPS uses the validated address and preserves a 404 for page discovery', async () => {
 const {EventEmitter} = require('node:events');
 const {PassThrough} = require('node:stream');
 const {fetchGrowthWordPressJson} = require('../src/growth-wordpress-https.cjs');
 const response = await fetchGrowthWordPressJson(siteUrl, {}, {
  lookup:async()=>[{address:'10.0.0.5'},{address:'93.184.216.34'}],
  request(target, options, onResponse) {
   assert.equal(target.hostname,'contentscale.site');
   assert.equal(options.rejectUnauthorized,true);
   options.lookup(target.hostname,{},(error,address,family)=>{
    assert.equal(error,null);
    assert.equal(address,'93.184.216.34');
    assert.equal(family,4);
   });
   const request = new EventEmitter();
   request.end = () => onResponse(Object.assign(new PassThrough(),{statusCode:404,headers:{}}));
   return request;
  }
 });
 assert.deepEqual(response,{ok:false,status:404});
});

test('inventory and incoming links use only eligible reviewed snapshots on the selected origin', () => {
 const {summarizeWordPressInventory} = require('../src/growth-wordpress-inventory.cjs');
 const guide = siteUrl+'guide/';
 const rows = [
  {url,wordpress_url:url,wordpress_post_id:12,eligible:true,html_content:''},
  {url:guide,wordpress_url:guide,wordpress_post_id:14,eligible:true,html_content:'<a href="/content-scaling/#intro">Read</a>'},
  {url:siteUrl+'locked/',wordpress_url:siteUrl+'locked/',wordpress_post_id:15,eligible:false,html_content:'<a href="/content-scaling/">Read</a>'},
  {url:'https://nl.contentscale.site/guide/',wordpress_url:'https://nl.contentscale.site/guide/',wordpress_post_id:16,eligible:true,html_content:'<a href="https://contentscale.site/content-scaling/">Read</a>'}
 ];
 const result = summarizeWordPressInventory(rows,url);
 assert.deepEqual(result.pages,[{url,post_id:12},{url:guide,post_id:14}]);
 assert.deepEqual(result.incoming_internal_links,[guide]);
});

test('WordPress credentials are authenticated, bound to their connection and rotatable', () => {
 const {createWordPressCredentialStore} = require('../src/growth-wordpress-credentials.cjs');
 const keys = {old:Buffer.alloc(32,1).toString('base64'),next:Buffer.alloc(32,2).toString('base64')};
 const connection = {wp_url:siteUrl,wp_user:'editor'};
 const old = createWordPressCredentialStore({keys,active:'old'});
 const next = createWordPressCredentialStore({keys,active:'next'});
 const encrypted = old.seal('test-only',connection);
 assert.doesNotMatch(encrypted,/test-only/);
 assert.notEqual(old.seal('test-only',connection),encrypted);
 assert.equal(next.open(encrypted,connection),'test-only');
 assert.throws(()=>next.open(encrypted,{...connection,wp_user:'other'}));
 assert.throws(()=>next.open(encrypted.replace(':old:',':next:'),connection));
 assert.throws(()=>next.open('test-only',connection));
 assert.equal(next.open(next.seal(next.open(encrypted,connection),connection),connection),'test-only');
 assert.throws(()=>createWordPressCredentialStore({keys,active:'unknown'}).seal('test-only',connection));
});

test('only a verified Growth admin may disconnect a WordPress profile', async () => {
 const {registerGrowthWordPressConnectionRoute} = require('../src/growth-wordpress-connection-route.cjs');
 let route, writes = 0;
 registerGrowthWordPressConnectionRoute({
  app:{get(){},post(path,_auth,handler){if(path.endsWith('/disconnect'))route=handler;}},
  pool:{connect(){assert.fail('unexpected transaction');},async query(sql,values){
   assert.match(sql,/SET wp_app_password=NULL/);
   assert.deepEqual(values,[4]);
   writes++;
   return {rowCount:1};
  }},
  verifyGrowthAdmin(){}
 });
 let status = 200, response;
 const res = {set(){},status(value){status=value;return this;},json(value){response=value;return this;}};
 const req = {params:{profileId:'4'}};
 await route(req,res);
 assert.equal(status,403);
 assert.equal(writes,0);
 await route({...req,engineUser:{isAdmin:true,adminId:'admin'}},res);
 assert.equal(writes,1);
 assert.deepEqual(response,{success:true,status:'WORDPRESS_PROFILE_DISCONNECTED',profile_id:4});
});

test('WordPress JSON transport supports draft creation with pinned TLS and accepts a 201 JSON response', async () => {
 const {EventEmitter} = require('node:events');
 const {PassThrough} = require('node:stream');
 const {fetchGrowthWordPressJson} = require('../src/growth-wordpress-https.cjs');
 const body = JSON.stringify({status:'draft',title:'Fixture'});
 const response = await fetchGrowthWordPressJson(siteUrl,{method:'POST',body}, {
  lookup:async()=>[{address:'93.184.216.34'}],
  request(_target, options, onResponse) {
   assert.equal(options.method,'POST');
   assert.equal(options.rejectUnauthorized,true);
   const request = new EventEmitter();
   request.end = data => {
    assert.equal(data,body);
    const stream = Object.assign(new PassThrough(),{statusCode:201,headers:{'content-type':'application/json'}});
    onResponse(stream);
    stream.end('{"status":"draft","id":3}');
   };
   return request;
  }
 });
 assert.equal(response.status,201);
 assert.deepEqual(await response.json(),{status:'draft',id:3});
});

test('legacy article and rewrite draft endpoints refuse a foreign profile before WordPress access', async () => {
 const fs = require('node:fs');
 const source = fs.readFileSync(require.resolve('../src/index.js'),'utf8');
 const first = source.indexOf("app.post('/api/content/articles/:id/publish-wp'");
 const second = source.indexOf("app.post('/api/content/rewrites/:id/publish-wp'",first);
 const end = source.indexOf('\n});',second)+4;
 const handlers = [];
 const app = {post(_path,_auth,handler){handlers.push(handler);}};
 const pool = {async query(sql,params){
  assert.match(sql,/AND \(cp.owner_code_id=\$2 OR \$3::boolean\)/);
  assert.deepEqual(params,['90',7,false]);
  return {rows:[]};
 }};
 new Function('app','pool','verifyEngineAccess','require',source.slice(first,end))(app,pool,()=>{},()=>assert.fail('unexpected WordPress access'));
 assert.equal(handlers.length,2);
 for (const handler of handlers) {
  const req = {params:{id:'90'},engineUser:{codeId:7,isAdmin:false}};
  const res = {status(code){assert.equal(code,404);return this;},json(result){assert.equal(result.success,false);}};
  await handler(req,res);
 }
});

test('live WordPress inventory uses the selected native collection and rejects foreign links', async () => {
 const {readLiveWordPressInventory} = require('../src/growth-wordpress-inventory.cjs');
 const entry = {id:12,link:url,type:'post',status:'publish',private:'never'};
 const response = payload => ({ok:true,json:async()=>payload});
 const fetchImpl = async (endpoint,options) => {
  assert.equal(endpoint,siteUrl+'wp-json/wp/v2/posts?status=publish&per_page=25&page=2&orderby=id&order=asc&_fields=id%2Clink%2Ctype%2Cstatus');
  assert.equal(options.headers.Authorization,undefined);
  return response([entry]);
 };
 const result = await readLiveWordPressInventory({siteUrl,kind:'posts',page:2,fetchImpl});
 assert.deepEqual(result.items,[{id:12,url,type:'post',status:'publish'}]);
 await assert.rejects(readLiveWordPressInventory({siteUrl,kind:'posts',page:1,
  fetchImpl:async()=>response([{...entry,link:'https://foreign.test/'}])}));
 await assert.rejects(readLiveWordPressInventory({siteUrl,kind:'users',page:1,fetchImpl}));
});

test('public Proof and History entries omit WordPress approval evidence', () => {
 const {publicProofEntry} = require('../src/implementation-report.cjs');
 const entry = {recorded_at:'2026-12-01',report:{status:'not_published',wp_connect:{approved_by:'admin',backup:{rank_math:{title:'private'}}}}};
 assert.deepEqual(publicProofEntry(entry),{recorded_at:'2026-12-01',report:{status:'not_published'}});
 assert.equal(entry.report.wp_connect.approved_by,'admin');
});

test('metadata previews bind empty versus absent Rank Math values to different hashes', () => {
 const {buildMetadataPreview} = require('../src/growth-wordpress-metadata-preview.cjs');
 const input = {proposal:{description:'New description'},revision:{post_id:12},profileId:3};
 const rank_math = {title:'Example',description:'',focus_keyword:''};
 const original = {title:'present',description:'absent',focus_keyword:'absent'};
 const absent = buildMetadataPreview({...input,audit:{rank_math,rank_math_storage:original}});
 const empty = buildMetadataPreview({...input,audit:{rank_math,rank_math_storage:{...original,description:'present'}}});
 assert.notEqual(absent.review_sha256,empty.review_sha256);
});

test('staging dispatch requires the configured exact origin and signs an eligible single-field plan', async () => {
 const {createHmac} = require('node:crypto');
 const {createStagingDispatch} = require('../src/growth-wordpress-metadata-execution.cjs');
 const configuration = {WP_CONNECT_STAGING_ORIGIN:'https://stage.example',WP_CONNECT_STAGING_METADATA_SECRET:'s'.repeat(32)};
 const plan = {
  revision:{post_id:12,status:'draft'},review_sha256:'a'.repeat(64),
  fields:{title:{expected:{state:'present',value:'Before'},proposed:'After'}}
 };
 const connection = {siteUrl:'https://stage.example/',username:'editor',applicationPassword:'fixture',
  fetchImpl:async (target,options)=>{
   assert.equal(target,'https://stage.example/wp-json/contentscale-connect/v1/staging-apply/12');
   assert.equal(options.method,'POST');
   const signature = createHmac('sha256',configuration.WP_CONNECT_STAGING_METADATA_SECRET)
    .update(options.headers['X-ContentScale-Timestamp']+'\napply\n12\n'+options.body).digest('hex');
   assert.equal(options.headers['X-ContentScale-Signature'],signature);
   return {ok:true,status:201,json:async()=>({status:'APPLIED',post_id:12,field:'title',unrelated:'private'})};
  }};
 assert.throws(()=>createStagingDispatch({...connection,siteUrl:'https://production.example/'},plan,configuration),/STAGING_DISABLED/);
 assert.throws(()=>createStagingDispatch(connection,{...plan,revision:{...plan.revision,status:'private'}},configuration),/FIELD_UNSUPPORTED/);
 assert.equal(typeof createStagingDispatch(connection,{...plan,revision:{...plan.revision,status:'publish'}},configuration),'function');
 assert.deepEqual(await createStagingDispatch(connection,plan,configuration)(),{status:'APPLIED',post_id:12,field:'title'});
});

test('live NL test mode allows only the configured draft and rejects published metadata edits', () => {
 const {createStagingDispatch} = require('../src/growth-wordpress-metadata-execution.cjs');
 const origin='https://nl.contentscale.site';
 const connection={siteUrl:origin+'/',username:'editor',applicationPassword:'fixture'};
 const env={WP_CONNECT_TEST_DRAFT_ID:'12',WP_CONNECT_STAGING_METADATA_SECRET:'s'.repeat(32)};
 const plan={revision:{post_id:12,status:'draft',url:origin+'/?page_id=12'},review_sha256:'a'.repeat(64),
  fields:{title:{expected:{state:'present',value:'Before'},proposed:'After'}}};
 assert.equal(typeof createStagingDispatch(connection,plan,env),'function');
 assert.throws(()=>createStagingDispatch(connection,{...plan,revision:{...plan.revision,post_id:13}},env),/STAGING_DISABLED/);
 assert.throws(()=>createStagingDispatch(connection,{...plan,revision:{...plan.revision,status:'publish'}},{...env,WP_CONNECT_STAGING_ORIGIN:origin}),/STAGING_DISABLED/);
});

test('NL link batches show inbound links and verify a unique, unlinked anchor before proposal', async () => {
 const {readNlWordPressLinks} = require('../src/growth-wordpress-links.cjs');
 const target = 'https://nl.contentscale.site/doel/';
 const source = 'https://nl.contentscale.site/bron/';
 const options = {target,kind:'pages',page:1,
  readPublication:async () => ({status:'observed',outgoing_internal_links:[source]}),
  fetchImpl:async () => ({ok:true,json:async()=>[
   {id:1,link:source,type:'page',status:'publish',content:{rendered:'<h2>Werkwijze</h2><p>Gebruik een concrete aanpak voor groei.</p>'}},
   {id:2,link:target+'bron/',type:'page',status:'publish',content:{rendered:'<a href="/doel/#intro">Lees meer</a>'}}
  ]})};
 const result = await readNlWordPressLinks({...options,source,anchor:'concrete aanpak'});
 assert.deepEqual(result.outgoing,[source]);
 assert.deepEqual(result.incoming,[target+'bron/']);
 assert.deepEqual(result.proposal,{source,target,anchor:'concrete aanpak',heading:'Werkwijze',paragraph:'Gebruik een concrete aanpak voor groei.'});
 assert.match(result.review_sha256,/^[a-f0-9]{64}$/);
 const changed = await readNlWordPressLinks({...options,source,anchor:'concrete aanpak',
  fetchImpl:async()=>{
   const original = await options.fetchImpl();
   const rows = await original.json();
   rows[0].content.rendered += '<p>Nieuwe inhoud elders op de bronpagina.</p>';
   return {ok:true,json:async()=>rows};
  }
 });
 assert.deepEqual(changed.proposal,result.proposal);
 assert.notEqual(changed.review_sha256,result.review_sha256);
 await assert.rejects(readNlWordPressLinks({...options,source:target+'bron/',anchor:'Lees meer'}),/ALREADY_LINKED/);
 await assert.rejects(readNlWordPressLinks({...options,source,anchor:'niet aanwezig'}),/ANCHOR_NOT_UNIQUE/);
 await assert.rejects(readNlWordPressLinks({...options,target:'https://es.contentscale.site/doel/'}),/LINK_SCOPE/);
});

test('NL internal links reject requests without a verified admin or matching report key', async () => {
 const {registerGrowthWordPressAuditRoute} = require('../src/growth-wordpress-audit-route.cjs');
 let handler;
 registerGrowthWordPressAuditRoute({
  app:{get(){},post(path,middleware,fn){if(path.includes('/internal-links/')) handler=fn;}},
  pool:{async query(){return {rows:[]};}},verifyGrowthAdmin(){},
  fetchImpl:async()=>assert.fail('WordPress called without an authorized report')
 });
 const req = {params:{publicId:'x'.repeat(12)},headers:{authorization:'Bearer '+'y'.repeat(24)},body:{kind:'pages',page:1}};
 let status;
 const res = {set(){},status(code){status=code;return this;},json(){}};
 await handler(req,res);
 assert.equal(status,403);
 await handler({...req,engineUser:{isAdmin:true,adminId:1}},res);
 assert.equal(status,404);
});

test('automatic NL proposals rank actual anchor phrases and exclude existing links and unrelated pages', async () => {
 const {readNlWordPressLinks} = require('../src/growth-wordpress-links.cjs');
 const origin = 'https://nl.contentscale.site';
 const target = origin+'/seo-check/';
 const rows = [
  ['relevant','<h2>Onderhoud</h2><p>Doe regelmatig een technische SEO check voor je website.</p>'],
  ['linked','<p>Een technische SEO check helpt. <a href="/seo-check/#start">Lees verder</a></p>'],
  ['generic','<p>SEO helpt bij het bereiken van klanten.</p>'],
  ['ambiguous','<p>SEO check helpt.</p><p>Een SEO check hoort erbij.</p>'],
  ['unrelated','<p>Verbeter je website met een nieuwe huisstijl.</p>']
 ];
 const links = await readNlWordPressLinks({target,query:'technische SEO check',kind:'pages',page:1,
  readPublication:async()=>({status:'observed',outgoing_internal_links:[]}),
  fetchImpl:async()=>({ok:true,json:async()=>rows.map(([slug,rendered],i)=>({
   id:i+1,link:origin+'/'+slug+'/',type:'page',status:'publish',content:{rendered}
  }))})
 });
 assert.deepEqual(links.suggestions,[{source:origin+'/relevant/',target,anchor:'technische SEO check',
  heading:'Onderhoud',paragraph:'Doe regelmatig een technische SEO check voor je website.'}]);
});

test('NL link approval records the reviewed placement and rejects source changes without storing them', async t => {
 const {registerGrowthWordPressAuditRoute} = require('../src/growth-wordpress-audit-route.cjs');
 const url = 'https://nl.contentscale.site/doel/';
 const source = 'https://nl.contentscale.site/bron/';
 const token = 'y'.repeat(24);
 const names = ['WP_CONNECT_ALLOW_PLAINTEXT','WP_CONNECT_ENABLE_NL_LINK_WRITES','WP_CONNECT_STAGING_METADATA_SECRET'];
 const originalEnv = Object.fromEntries(names.map(name=>[name,process.env[name]]));
 process.env.WP_CONNECT_ALLOW_PLAINTEXT = 'true';
 t.after(()=>{
  for (const [name,value] of Object.entries(originalEnv)) {
   if (value === undefined) delete process.env[name];
   else process.env[name] = value;
  }
 });
 const saves = [];
 let rendered = '<p>Een concrete aanpak werkt.</p>';
 let handler,writeHandler,verifyHandler;
 let publicVisible = false;
 const dispatches = [];
 let duplicateProfile = false;
 registerGrowthWordPressAuditRoute({
  app:{get(){},post(path,middleware,fn){if(path.includes('/internal-links/')) handler=fn;
   if(path.includes('/internal-links-write/')) writeHandler=fn;
   if(path.includes('/internal-links-verify/')) verifyHandler=fn;}},
  pool:{async query(sql,params){
   if (sql.includes('UPDATE growth_free_checks')) {
    saves.push(params);
    return {rows:[{}]};
   }
   if (sql.includes('FROM content_profiles')) {
    const profile = {id:3,wp_url:'https://nl.contentscale.site/',wp_user:'editor',wp_app_password:'fixture'};
    if (sql.includes('LIMIT 2')) {
     assert.deepEqual(params,['https://nl.contentscale.site/']);
     return {rows:duplicateProfile ? [profile,{...profile,id:4}] : [profile]};
    }
    return {rows:[profile]};
   }
   return {rows:[{id:12,url,access_key:token,status:'DONE',
    publication_history:saves.map(([,record])=>({report:JSON.parse(record)}))}]};
  }},
  verifyGrowthAdmin(){},
  readPublication:async()=>({status:'observed',outgoing_internal_links:[],
   expected_link_found:publicVisible && dispatches.at(-1) === 'apply'}),
  fetchImpl:async(endpoint,options)=>{
   if (options.method === 'POST') {
    const operation = endpoint.includes('rollback') ? 'rollback' : 'apply';
    dispatches.push(operation);
    const body = JSON.parse(options.body);
    return {ok:true,status:201,json:async()=>({post_id:2,modified_gmt:'2026-12-02T12:00:00',
     ...(operation === 'apply' ? {status:'APPLIED',raw_sha256:body.after_sha256} :
      {status:'ROLLED_BACK',raw_sha256:body.before_sha256})})};
   }
   if (endpoint.includes('context=edit')) {
    assert.equal(options.method,'GET');
    if (endpoint.includes('/posts/')) return {ok:false,status:404};
    return {ok:true,json:async()=>({id:2,link:source,type:'page',status:'publish',
     modified_gmt:'2026-12-01T12:00:00',content:{raw:rendered,rendered}})};
   }
   return {ok:true,json:async()=>[{id:2,link:source,type:'page',status:'publish',content:{rendered}}]};
  }
 });
 const req = {params:{publicId:'x'.repeat(12)},headers:{authorization:'Bearer '+token},
  engineUser:{isAdmin:true,adminId:3},body:{kind:'pages',page:1,source,anchor:'concrete aanpak'}};
 let result,status;
 const res = {set(){},status(code){status=code;return this;},json(data){result=data;}};
 await handler(req,res);
 req.body.review_sha256 = result.links.review_sha256;
 await handler(req,res);
 assert.equal(result.approval.status,'LINK_APPROVED');
 assert.equal(saves.length,1);
 const report = JSON.parse(saves[0][1]);
 assert.equal(report.wp_connect.proposal.paragraph,'Een concrete aanpak werkt.');
 assert.deepEqual(saves[0].slice(2),[url,token]);
 const autoPrepare = {...req,body:{...req.body,profile_id:'auto'}};
 duplicateProfile = true;
 await handler(autoPrepare,res);
 assert.deepEqual(result.issues,['WORDPRESS_LINK_PROFILE_REQUIRED']);
 assert.equal(saves.length,1);
 duplicateProfile = false;
 await handler(autoPrepare,res);
 assert.equal(result.approval.profile_id,3);
 assert.equal(result.approval.status,'LINK_PREPARED');
 assert.equal(saves.length,2);
 const backup = JSON.parse(saves[1][1]);
 assert.equal(backup.wp_connect.backup.raw,rendered);
 assert.equal(backup.wp_connect.backup.revision.post_id,2);
 assert.doesNotMatch(JSON.stringify(result),/concrete aanpak/);
 const {publicProofEntry} = require('../src/implementation-report.cjs');
 assert.equal(publicProofEntry({report:backup}).report.wp_connect,undefined);
 rendered += '<p>Andere inhoud.</p>';
 await handler(req,res);
 assert.equal(status,409);
 assert.deepEqual(result.issues,['WORDPRESS_LINK_REVIEW_CHANGED']);
 assert.equal(saves.length,2);
 process.env.WP_CONNECT_ENABLE_NL_LINK_WRITES = 'true';
 process.env.WP_CONNECT_STAGING_METADATA_SECRET = 'fixture'.repeat(6);
 const writeReq = {...req,body:{operation:'apply',profile_id:3,review_sha256:req.body.review_sha256}};
 await writeHandler(writeReq,res);
 assert.deepEqual(result.issues,['WORDPRESS_LINK_WRITE_CONFIRMATION_REQUIRED']);
 assert.deepEqual(dispatches,[]);
 writeReq.body.confirmation = 'publiceer';
 await writeHandler(writeReq,res);
 assert.deepEqual(result,{success:true,execution:{status:'APPLIED'},public_verified:false,history_recorded:true});
 const verification = {...req,body:{profile_id:3,review_sha256:req.body.review_sha256}};
 const beforeRecheck = saves.length;
 await verifyHandler(verification,res);
 assert.deepEqual(result,{success:true,public_verified:false});
 assert.equal(saves.length,beforeRecheck);
 publicVisible = true;
 await verifyHandler({...verification,engineUser:{isAdmin:true,adminId:999}},res);
 assert.deepEqual(result.issues,['WORDPRESS_LINK_WRITE_STATE_INVALID']);
 process.env.WP_CONNECT_ENABLE_NL_LINK_WRITES = 'false';
 await verifyHandler(verification,res);
 assert.deepEqual(result,{success:true,public_verified:true,history_recorded:true});
 const verificationEntry = JSON.parse(saves.at(-1)[1]).wp_connect;
 assert.equal(verificationEntry.status,'LINK_PUBLIC_VERIFIED');
 assert.equal(verificationEntry.backup,undefined);
 assert.deepEqual(dispatches,['apply']);
 process.env.WP_CONNECT_ENABLE_NL_LINK_WRITES = 'true';
 await writeHandler({...writeReq,body:{...writeReq.body,operation:'rollback'}},res);
 assert.deepEqual(result,{success:true,execution:{status:'ROLLED_BACK'},public_verified:true,history_recorded:true});
 await verifyHandler(verification,res);
 assert.deepEqual(result.issues,['WORDPRESS_LINK_WRITE_STATE_INVALID']);
 await writeHandler(writeReq,res);
 assert.deepEqual(result.issues,['WORDPRESS_LINK_WRITE_STATE_INVALID']);
 assert.deepEqual(dispatches,['apply','rollback']);
});

test('NL link write preparation preserves raw WordPress bytes and rejects ambiguous or formatted placements', () => {
 const {prepareNlWordPressLink} = require('../src/growth-wordpress-links.cjs');
 const source = 'https://nl.contentscale.site/bron/';
 const target = 'https://nl.contentscale.site/doel/?a=1&b=2';
 const raw = '<!-- wp:paragraph -->\n<p>Een concrete &amp; veilige aanpak.</p>\n<!-- /wp:paragraph -->';
 const post = {id:1,type:'page',link:source,status:'publish',modified_gmt:'2026-12-01T12:00:00',content:{raw}};
 const proposal = {source,target,anchor:'concrete & veilige aanpak',paragraph:'Een concrete & veilige aanpak.'};
 const plan = prepareNlWordPressLink(post,proposal);
 assert.equal(plan.backup.raw,raw);
 assert.equal(plan.updated_raw,raw.replace('concrete &amp; veilige aanpak',
  '<a href="https://nl.contentscale.site/doel/?a=1&amp;b=2">concrete &amp; veilige aanpak</a>'));
 assert.throws(()=>prepareNlWordPressLink({...post,content:{raw:raw+raw}},proposal),/LINK_RAW_PLACEMENT/);
 assert.throws(()=>prepareNlWordPressLink({...post,content:{raw:raw.replace('veilige','<strong>veilige</strong>')}},proposal),/LINK_RAW_PLACEMENT/);
 assert.throws(()=>prepareNlWordPressLink({...post,template:'elementor_canvas'},proposal),/LINK_RAW_UNSUPPORTED/);
});

test('NL link dispatcher signs only the backed-up splice and verifies WordPress apply and rollback receipts', async () => {
 const {createHash,createHmac} = require('node:crypto');
 const {prepareNlWordPressLink,dispatchNlWordPressLink} = require('../src/growth-wordpress-links.cjs');
 const source = 'https://nl.contentscale.site/bron/';
 const proposal = {source,target:'https://nl.contentscale.site/doel/',anchor:'concrete aanpak',paragraph:'Één concrete aanpak.'};
 const modifiedGmt = '2026-12-02T12:00:00';
 const post = {id:2,type:'page',link:source,status:'publish',modified_gmt:modifiedGmt,content:{raw:'<p>Één concrete aanpak.</p>'}};
 const plan = prepareNlWordPressLink(post,proposal);
 const updated_sha256 = createHash('sha256').update(plan.updated_raw).digest('hex');
 const proof = {proposal,backup:plan.backup,updated_sha256,review_sha256:'a'.repeat(64)};
 const secret = 'fixture'.repeat(6);
 const env = {WP_CONNECT_ENABLE_NL_LINK_WRITES:'true',WP_CONNECT_STAGING_METADATA_SECRET:secret};
 let signedCalls = 0;
 const connection = {siteUrl:'https://nl.contentscale.site/',username:'editor',applicationPassword:'fixture',
  fetchImpl:async (endpoint,request)=>{
   signedCalls++;
   const operation = endpoint.includes('rollback') ? 'rollback' : 'apply';
   const data = JSON.parse(request.body);
   const timestamp = request.headers['X-ContentScale-Timestamp'];
   assert.equal(request.headers['X-ContentScale-Signature'],createHmac('sha256',secret)
    .update(['nl-link',timestamp,operation,2,request.body].join('\n')).digest('hex'));
   assert.equal(data.offset,Buffer.byteLength('<p>Één '));
   assert.equal(data.anchor_html,'concrete aanpak');
   assert.equal(data.modified_gmt,modifiedGmt);
   return {ok:true,status:201,json:async()=>({post_id:2,modified_gmt:modifiedGmt,
    status:operation === 'apply' ? 'APPLIED' : 'ROLLED_BACK',
    raw_sha256:operation === 'apply' ? updated_sha256 : proof.backup.revision.raw_sha256})};
  }};
 const dispatch = operation=>dispatchNlWordPressLink({connection,proof,operation,modifiedGmt},env);
 assert.equal((await dispatch('apply')).status,'APPLIED');
 assert.equal((await dispatch('rollback')).status,'ROLLED_BACK');
 await assert.rejects(dispatchNlWordPressLink({connection,proof,operation:'apply',modifiedGmt},{}),/WRITE_DISABLED/);
 assert.equal(signedCalls,2);
});

test('public link verification requires the approved anchor and paragraph, even when navigation already links to the target', () => {
 const {inspectWordPressPublication} = require('../src/growth-wordpress-publication.cjs');
 const source = 'https://nl.contentscale.site/bron/';
 const target = 'https://nl.contentscale.site/doel/';
 const proposal = {target,anchor:'concrete aanpak',paragraph:'Een concrete aanpak helpt.'};
 const menu = '<nav><a href="/doel/">concrete aanpak</a></nav>';
 assert.equal(inspectWordPressPublication(menu,source,proposal).expected_link_found,false);
 const html = menu+'<p>Een <a href="/doel/">concrete aanpak</a> helpt.</p>';
 assert.equal(inspectWordPressPublication(html,source,proposal).expected_link_found,true);
});

test('NL link preparation preserves a styled paragraph nested in a Custom HTML block', () => {
 const {prepareNlWordPressLink} = require('../src/growth-wordpress-links.cjs');
 const source = 'https://nl.contentscale.site/bron/';
 const target = 'https://nl.contentscale.site/doel/';
 const paragraph = 'Google AI Overview is de volgende stap.';
 const raw = '<!-- wp:html -->\n<section><div><p style="color:var(--ink-2)">'+paragraph+'</p></div></section>\n<!-- /wp:html -->';
 const post = {id:80,type:'page',link:source,status:'publish',modified_gmt:'2026-12-02T12:00:00',content:{raw}};
 const proposal = {source,target,anchor:'AI Overview',paragraph};
 const plan = prepareNlWordPressLink(post,proposal);
 assert.equal(plan.updated_raw,raw.replace('AI Overview','<a href="'+target+'">AI Overview</a>'));
 assert.equal(plan.backup.raw,raw);
 assert.throws(()=>prepareNlWordPressLink({...post,content:{raw:raw.replaceAll('wp:html','wp:shortcode')}},proposal),/LINK_RAW_PLACEMENT/);
});

test('NL AI Overview proposals accept the Dutch anchor AI-overzicht without extending it to unrelated reports', async () => {
 const {readNlWordPressLinks} = require('../src/growth-wordpress-links.cjs');
 const origin = 'https://nl.contentscale.site';
 const source = origin+'/ai-zichtbaarheid/';
 const options = {
  kind:'pages',page:1,readPublication:async()=>({status:'observed',outgoing_internal_links:[]}),
  fetchImpl:async()=>({ok:true,json:async()=>[{
   id:1,link:source,type:'page',status:'publish',content:{rendered:'<p>AI-overzichten vatten de antwoorden samen.</p>'}
  }]})
 };
 const result = await readNlWordPressLinks({...options,target:origin+'/wat-is-een-ai-overview/',query:'wat is een AI Overview'});
 assert.equal(result.suggestions[0]?.anchor,'AI-overzichten');
 const unrelated = await readNlWordPressLinks({...options,target:origin+'/diensten/',query:'technische SEO diensten'});
 assert.deepEqual(unrelated.suggestions,[]);
});

test('NL link preparation preserves the raw apostrophe when WordPress renders smart punctuation', () => {
 const {prepareNlWordPressLink} = require('../src/growth-wordpress-links.cjs');
 const source = 'https://nl.contentscale.site/ai-zichtbaarheid/';
 const target = 'https://nl.contentscale.site/wat-is-een-ai-overview/';
 const raw = '<div><p>Afbeeldingen en video\'s vergroten je kans op visuele AI-overzichten.</p></div>';
 const post = {id:74,type:'page',link:source,status:'publish',modified_gmt:'2026-12-02T12:00:00',content:{raw}};
 const proposal = {source,target,anchor:'AI-overzichten',paragraph:'Afbeeldingen en video’s vergroten je kans op visuele AI-overzichten.'};
 const plan = prepareNlWordPressLink(post,proposal);
 assert.equal(plan.updated_raw,raw.replace('AI-overzichten','<a href="'+target+'">AI-overzichten</a>'));
 assert.equal(plan.backup.raw,raw);
 assert.throws(()=>prepareNlWordPressLink(post,{...proposal,paragraph:proposal.paragraph.replace('video’s','foto’s')}),/LINK_RAW_PLACEMENT/);
});

test('customer link audit honors package caps and keeps public link sources on the client site', async()=>{
 const {auditCustomerLinks} = require('../src/growth-wordpress-client-link-audit.cjs');
 const origin = 'https://customer.example.org';
 const target = origin+'/solar-panel-installation/';
 const body = '<!doctype html><main><p>Read about solar panel installation before you choose an installer.</p></main>';
 const reads = [];
 const audit = await auditCustomerLinks({site:origin,priority:[target],tier:'basic',
  inventory:async()=>({items:Array.from({length:12},(_,i)=>({url:origin+'/article-'+i+'/'})),may_have_next_page:false}),
  readHtml:async url=>{
   reads.push(url);
   return {status:200,final_url:url,html:body,truncated:false};
  }});
 assert.equal(reads.length,5);
 assert.equal(audit.pages.length,5);
 assert.equal(audit.proposals.length,4);
 assert.equal(audit.proposals[0].anchor,'solar panel installation');
 assert.equal(audit.proposals[0].target,target);
 await assert.rejects(auditCustomerLinks({site:origin,priority:['https://other.example.org/'],tier:'basic'}),/AUDIT_SCOPE/);
});

test('the customer WordPress link audit requires a verified administrator before reading a site', async()=>{
 const {registerGrowthWordPressAuditRoute} = require('../src/growth-wordpress-audit-route.cjs');
 let handler;
 registerGrowthWordPressAuditRoute({
  app:{get(){},post(path,middleware,callback){if(path.endsWith('/client-link-audit')) handler=callback;}},
  pool:{query:async()=>assert.fail('unexpected database access')},verifyGrowthAdmin(){},
  fetchImpl:async()=>assert.fail('unexpected WordPress request')
 });
 let status,body;
 const res={set(){},status(code){status=code;return this;},json(data){body=data;}};
 await handler({body:{site:'https://example.org/',tier:'basic'}},res);
 assert.equal(status,403);
 assert.deepEqual(body.issues,['VERIFIED_ADMIN_REQUIRED']);
});

test('customer audit reports the Standard and Premium page and proposal ceilings', async()=>{
 const {auditCustomerLinks} = require('../src/growth-wordpress-client-link-audit.cjs');
 const site = 'https://customer.example.org';
 for (const [tier,pageLimit,linkLimit] of [['standard',15,12],['premium',30,25]]) {
  const result = await auditCustomerLinks({site,priority:[site+'/solar-panel-installation/'],tier,
   inventory:async({kind})=>({items:Array.from({length:25},(_,i)=>({url:site+'/'+kind+'-'+i+'/'})),may_have_next_page:false}),
   readHtml:async url=>({status:200,final_url:url,truncated:false,html:'<main><p>Read about solar panel installation first.</p></main>'})});
  assert.equal(result.pages.length,pageLimit);
  assert.equal(result.proposals.length,linkLimit);
 }
});

// Owner 2026-12-03: "bij plaatsen van links internal inkomende en uitgaande". The audit also proposes links from each
// priority page to other audited pages, within the same package ceiling, never to a page it already links to.
test('customer audit also proposes outgoing links from the priority pages', async()=>{
 const {auditCustomerLinks} = require('../src/growth-wordpress-client-link-audit.cjs');
 const site = 'https://customer.example.org';
 const priority = site+'/solar-panel-installation/';
 const html = {
  [priority]:'<main><p>Ask for a roof inspection and compare solar panel costs before you sign.</p><p>See our <a href="'+site+'/warranty/">warranty</a>.</p></main>',
  [site+'/roof-inspection/']:'<main><p>We inspect roofs.</p></main>',
  [site+'/solar-panel-costs/']:'<main><p>Prices explained.</p></main>',
  [site+'/warranty/']:'<main><p>Warranty terms.</p></main>'
 };
 const result = await auditCustomerLinks({site,priority:[priority],tier:'basic',
  inventory:async({kind})=>({items:kind==='pages'?Object.keys(html).slice(1).map(url=>({url})):[],may_have_next_page:false}),
  readHtml:async url=>({status:200,final_url:url,truncated:false,html:html[url]})});
 assert.deepEqual(result.outgoing_proposals.map(p=>[p.source,p.target,p.anchor]),[
  [priority,site+'/roof-inspection/','roof inspection'],[priority,site+'/solar-panel-costs/','solar panel costs']]);
 assert.ok(result.outgoing_proposals.length<=result.limits.links);
});
