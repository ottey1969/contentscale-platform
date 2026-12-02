'use strict';
const assert=require('node:assert/strict');
const {registerGrowthWordPressConnectionRoute}=require('./growth-wordpress-connection-route.cjs');
const {wordpressCredentialStore}=require('./growth-wordpress-credentials.cjs');
process.env.WP_CONNECT_CREDENTIAL_KEYS=JSON.stringify({fixture:Buffer.alloc(32,1).toString('base64')});
process.env.WP_CONNECT_ACTIVE_KEY='fixture';
const url='https://contentscale.site/craft-framework/';
async function run({admin=true,authentication=true,capability=true,domain=url,changed=false,selected='https://contentscale.site/',mixed=false}={}){
 let handler,formHandler,updated=0,committed=false,rolledBack=false,fetchCalls=0;
 const app={get:(path,fn)=>{assert.equal(path,'/growth/wordpress/connect');formHandler=fn;},post:(path,middleware,fn)=>{assert.ok(['/api/growth/wordpress/profile/:profileId/connect','/api/growth/wordpress/profile/:profileId/disconnect'].includes(path));if(path==='/api/growth/wordpress/profile/:profileId/connect')handler=fn;}};
 const rows=mixed?[{url:domain},{url:'https://es.contentscale.site/example/'}]:[{url:domain}];
 const pool={query:async()=>({rows}),connect:async()=>({
  query:async(sql,args)=>{
   if(sql==='BEGIN'||sql==='ROLLBACK'||sql==='COMMIT'){if(sql==='COMMIT')committed=true;if(sql==='ROLLBACK')rolledBack=true;return {rows:[]};}
   if(sql.includes('FROM content_profiles'))return {rows:[{id:4}]};
   if(sql.includes('FROM tracker_pages'))return {rows:changed?[{url:'https://contentscale.site/changed/'}]:rows};
   if(sql.startsWith('UPDATE content_profiles')){
    updated++;assert.equal(args[0],4);assert.equal(args[1],'https://contentscale.site/');
    assert.equal(args[2],'editor');assert.notEqual(args[3],'app-password');
    assert.equal(wordpressCredentialStore().open(args[3],{wp_url:args[1],wp_user:args[2]}),'app-password');return {rows:[]};
   }
   throw Error('Unexpected query');
  },release:()=>{}
 })};
 const fetchImpl=async(endpoint,opts)=>{
  fetchCalls++;assert.equal(endpoint,'https://contentscale.site/wp-json/wp/v2/users/me?context=edit');
  assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');
  return {ok:authentication,json:async()=>({id:17,capabilities:capability?{edit_pages:true}:{read:true}})};
 };
 registerGrowthWordPressConnectionRoute({app,pool,verifyGrowthAdmin:()=>{},fetchImpl});
 const page={headers:{},type(){return this;},set(k,v){this.headers[k]=v;return this;},send(html){this.html=html;return this;}};
 formHandler({},page);
 assert.match(page.html,/Connect &amp; Verify/);
 assert.match(page.html,/WordPress-website/);
 assert.match(page.html,/type="password"/);
 assert.doesNotMatch(page.html,/ContentScale-beheerderssessiesleutel|id="admin"/);
 assert.match(page.html,/wp-connect-preview\.js\?v=rank-math-fields/);
 const script=require('node:fs').readFileSync(require('node:path').resolve(__dirname,'../public/wp-connect-preview.js'),'utf8');
 assert.match(script,/store\.length/);
 assert.match(script,/super_admin_session_token/);
 assert.match(page.html,/fetch\('\/api\/growth\/wordpress\/profile\//);
 assert.match(page.headers['Cache-Control'],/no-store/);
 const req={params:{profileId:'4'},engineUser:{isAdmin:admin,adminId:'ADMIN-8AE3924B3136D1C8'},
  body:{username:'editor',application_password:'app-password',site_url:selected}};
 const res={statusCode:200,status(n){this.statusCode=n;return this},json(body){this.body=body;return this}};
 await handler(req,res);
 return {res,updated,committed,rolledBack,fetchCalls};
}
async function checkStagingConnection() {
 const staging = 'https://staging.fixture.test';
 const previous = process.env.WP_CONNECT_STAGING_ORIGIN;
 process.env.WP_CONNECT_STAGING_ORIGIN = staging;
 let handler, writes = 0, reads = 0;
 const profile = {id:4,domain:'staging.fixture.test',wp_url:null};
 const query = async (sql) => {
  assert.doesNotMatch(sql,/tracker_pages/);
  if (sql.startsWith('SELECT')) return {rows:[profile]};
  if (sql.startsWith('UPDATE')) writes++;
  return {rows:[]};
 };
 try {
  registerGrowthWordPressConnectionRoute({
   app:{get(){},post(path,_auth,fn){if(path.endsWith('/connect'))handler=fn;}},
   pool:{query,connect:async()=>({query,release(){}})},verifyGrowthAdmin(){},
   fetchImpl:async url=>{reads++;assert.match(url,/^https:\/\/staging\.fixture\.test\//);
    return {ok:true,json:async()=>({id:1,capabilities:{edit_pages:true}})};}
  });
  const req = {params:{profileId:'4'},engineUser:{isAdmin:true,adminId:'owner'},
   body:{site_url:staging,username:'editor',application_password:'fixture'}};
  const res = {status(code){this.statusCode=code;return this;},json(body){this.body=body;}};
  await handler(req,res);
  assert.equal(res.body.success,true);
  assert.equal(writes,1);
  profile.domain='contentscale.site';
  await handler(req,res);
  assert.equal(res.body.success,false);
  assert.equal(reads,1);
  assert.equal(writes,1);
 } finally {
  if (previous === undefined) delete process.env.WP_CONNECT_STAGING_ORIGIN;
  else process.env.WP_CONNECT_STAGING_ORIGIN = previous;
 }
}
async function checkAutomaticNlProfile() {
 process.env.WP_CONNECT_TEST_DRAFT_ID='440';
 let handler, profile, dispatched=0, inserted=0;
 const pool = {async query(){assert.fail('automatic connection must not query Tracker');},async connect(){
  return {release(){},async query(sql){
   if(sql.includes('WHERE lower(trim(domain))'))return {rows:profile?[profile]:[]};
   if(sql.startsWith('INSERT INTO content_profiles')){
    inserted++;
    profile={id:55,domain:'nl.contentscale.site'};
    return {rows:[profile]};
   }
   return {rows:[]};
  }};
 }};
 try {
  registerGrowthWordPressConnectionRoute({
   app:{get(){},post(path,_auth,fn){if(path.endsWith('/connect'))handler=fn;}},pool,verifyGrowthAdmin(){},
   fetchImpl:async()=>{dispatched++;return {ok:true,json:async()=>({id:1,capabilities:{edit_pages:true}})};}
  });
  const req={params:{profileId:'auto'},engineUser:{isAdmin:true,adminId:'owner'},
   body:{site_url:'https://nl.contentscale.site/',username:'editor',application_password:'fixture'}};
  const res={status(code){this.statusCode=code;return this;},json(body){this.body=body;}};
  await handler({...req,body:{...req.body,site_url:'https://example.test/'}},res);
  assert.equal(res.body.success,false);
  assert.equal(dispatched,0);
  await handler(req,res);
  assert.equal(res.body.profile_id,55);
  await handler(req,res);
  assert.equal(res.body.profile_id,55);
  assert.equal(inserted,1);
 } finally {delete process.env.WP_CONNECT_TEST_DRAFT_ID;}
}
(async()=>{
 await checkStagingConnection();
 await checkAutomaticNlProfile();
 let x=await run({mixed:true});assert.equal(x.res.body.status,'WORDPRESS_PROFILE_CONNECTED');
 assert.equal(x.updated,1);assert(x.committed);
 assert(!JSON.stringify(x.res.body).includes('app-password'));
 for(const o of [{admin:false},{authentication:false},{capability:false},{mixed:true,selected:'https://untracked.example/'},{mixed:true,selected:'http://contentscale.site/'},
  {domain:'https://other.test/unsafe/'},{changed:true}]){
  x=await run(o);
  if(o.domain){assert.equal(x.res.body.status,'BLOCKED');}
  else assert.equal(x.res.body.status,'BLOCKED');
  assert.equal(x.updated,0);assert.equal(x.committed,false);
 }
 console.log('PASS: verified admin WordPress profile connect, fail-closed auth and safe persistence');
})().catch(e=>{console.error(e);process.exitCode=1});
