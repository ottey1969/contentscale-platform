'use strict';
// WP Connect for client sites (owner 2026-12-03: "doen, werk ze allemaal af").
// 1. Pairing code: the owner makes a code here; a site administrator pastes it into the ContentScale Connect plugin. The
//    plugin creates an Application Password and sends it to POST /api/wp-connect/pair in the request body. Nobody copies a
//    password, and credentials never go into an address, a log line or the browser. The code works once, for 15 minutes.
// 2. Internal links on any connected site, incoming (to a page) and outgoing (from a page): the owner approves a
//    proposal, the source page is backed up, the owner confirms with the confirmation word, the plugin places exactly
//    that link, the normal public page is checked, and every link can be restored per page.
const {createHash,randomBytes,randomInt}=require('node:crypto');
const {wordpressCredentialStore}=require('./growth-wordpress-credentials.cjs');
const {fetchGrowthWordPressJson}=require('./growth-wordpress-https.cjs');
const {readWordPressPublication,inspectWordPressPublication}=require('./growth-wordpress-publication.cjs');
const {readLiveWordPressInventory}=require('./growth-wordpress-inventory.cjs');
const {createGrowthWordPressEditReader}=require('./growth-wordpress-edit-reader.cjs');
const links=require('./growth-wordpress-links.cjs');
const {prepareElementorLink}=require('./growth-wordpress-elementor.cjs');
const {fingerprintWordPressRevision}=require('./growth-wordpress-revision.cjs');
const gsc=require('./wp-connect-gsc.cjs');
const {gscToken}=require('./tracker-growth-gsc-direct.cjs');

const CODE_TTL_MS=15*60*1000;
const ALPHABET='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE=/^CS-[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/;
const SHA=/^[a-f0-9]{64}$/;
const newCode=()=>{let s='';for(let i=0;i<10;i++)s+=ALPHABET[randomInt(ALPHABET.length)];return 'CS-'+s.slice(0,5)+'-'+s.slice(5)};
const codeHash=code=>createHash('sha256').update('wp-connect-pair|'+code).digest('hex');
const signingContext=(origin,user)=>({wp_url:origin+'/',wp_user:'#signing#'+user});

function siteOrigin(value){
 if(typeof value!=='string'||value.length>300)return null;
 try{
  const url=new URL(value.trim());
  if(url.protocol!=='https:'||url.username||url.password||url.port||url.search||url.hash||url.pathname!=='/')return null;
  return url.origin;
 }catch{return null}
}

const ready=new WeakMap();
function ensure(pool){
 if(!ready.has(pool))ready.set(pool,(async()=>{
  await pool.query(`CREATE TABLE IF NOT EXISTS wp_connect_pairings(
   id BIGSERIAL PRIMARY KEY, code_hash TEXT NOT NULL UNIQUE, created_by TEXT NOT NULL, label TEXT,
   created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), expires_at TIMESTAMPTZ NOT NULL, used_at TIMESTAMPTZ, site_id BIGINT)`);
  await pool.query(`CREATE TABLE IF NOT EXISTS wp_connect_sites(
   id BIGSERIAL PRIMARY KEY, origin TEXT NOT NULL, label TEXT, wp_user TEXT NOT NULL, wp_app_password TEXT NOT NULL,
   signing_secret TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'connected', paired_by TEXT NOT NULL,
   created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), disconnected_at TIMESTAMPTZ)`);
  await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS wp_connect_sites_one_active ON wp_connect_sites(origin) WHERE status='connected'`);
  await pool.query(`CREATE TABLE IF NOT EXISTS wp_connect_link_jobs(
   id BIGSERIAL PRIMARY KEY, site_id BIGINT NOT NULL REFERENCES wp_connect_sites(id), created_by TEXT NOT NULL,
   direction TEXT NOT NULL, status TEXT NOT NULL, review_sha256 TEXT NOT NULL, proposal JSONB NOT NULL,
   backup JSONB NOT NULL, updated_sha256 TEXT NOT NULL, execution JSONB, public_verified BOOLEAN,
   history JSONB NOT NULL DEFAULT '[]'::jsonb, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  await pool.query('CREATE INDEX IF NOT EXISTS wp_connect_link_jobs_site ON wp_connect_link_jobs(site_id,id DESC)');
  // Search Console (owner 2026-12-03): the site's property, and per link the query it targets and its before/after proof.
  await pool.query('ALTER TABLE wp_connect_sites ADD COLUMN IF NOT EXISTS gsc_property TEXT');
  await pool.query('ALTER TABLE wp_connect_link_jobs ADD COLUMN IF NOT EXISTS gsc_query TEXT');
  await pool.query('ALTER TABLE wp_connect_link_jobs ADD COLUMN IF NOT EXISTS applied_at TIMESTAMPTZ');
  await pool.query('ALTER TABLE wp_connect_link_jobs ADD COLUMN IF NOT EXISTS measurement JSONB');
 })().catch(e=>{ready.delete(pool);throw e}));
 return ready.get(pool);
}

// Small in-memory limit for the public pairing endpoint: a code has ~50 bits and lives 15 minutes, this keeps guessing out.
function attemptLimiter({max=10,windowMs=15*60*1000}={}){
 const hits=new Map();
 return key=>{
  const now=Date.now(),list=(hits.get(key)||[]).filter(t=>now-t<windowMs);
  if(list.length>=max){hits.set(key,list);return false}
  list.push(now);hits.set(key,list);
  if(hits.size>5000)for(const [k,v] of hits)if(!v.some(t=>now-t<windowMs))hits.delete(k);
  return true;
 };
}

async function verifyEditor({origin,user,password,fetchImpl}){
 const response=await fetchImpl(origin+'/wp-json/wp/v2/users/me?context=edit',{method:'GET',redirect:'error',
  headers:{Authorization:'Basic '+Buffer.from(user+':'+password).toString('base64'),Accept:'application/json'}});
 if(!response.ok)throw Error('WP_CONNECT_CREDENTIALS_REJECTED');
 const me=await response.json();
 if(!Number.isSafeInteger(me?.id)||me.id<=0||!me.capabilities||(me.capabilities.edit_posts!==true&&me.capabilities.edit_pages!==true))
  throw Error('WP_CONNECT_EDITOR_REQUIRED');
 if(typeof me.username==='string'&&me.username!==user)throw Error('WP_CONNECT_CREDENTIALS_REJECTED');
}

function registerWpConnectSites({app,pool,verifyGrowthAdmin,fetchImpl=fetchGrowthWordPressJson,
 readPublication=readWordPressPublication,credentials=()=>wordpressCredentialStore(),pairLimiter=attemptLimiter(),
 gscTokenProvider=()=>gscToken(),gscFetch=(...args)=>fetch(...args),gscReaders={},env=process.env,now=()=>new Date()}){
 const deny=(res,status,issue)=>res.status(status).json({success:false,issues:[issue]});
 const owner=(req,res,next)=>{
  res.set('Cache-Control','private, no-store');
  if(req.engineUser?.isAdmin!==true||!req.engineUser.adminId)return deny(res,403,'VERIFIED_ADMIN_REQUIRED');
  next();
 };
 const adminId=req=>String(req.engineUser.adminId);
 const fail=(res,error,fallback)=>{
  const issue=String(error?.message||'');
  if(/^(?:WORDPRESS_LINK|WP_CONNECT)_[A-Z_]+$/.test(issue))return deny(res,409,issue);
  return deny(res,502,fallback);
 };

 // ---- pairing ----
 app.post('/api/wp-connect/pairing-codes',verifyGrowthAdmin,owner,async(req,res)=>{
  const label=typeof req.body?.label==='string'?req.body.label.trim().slice(0,120):'';
  try{
   await ensure(pool);
   const code=newCode(),expires=new Date(Date.now()+CODE_TTL_MS);
   await pool.query('INSERT INTO wp_connect_pairings(code_hash,created_by,label,expires_at) VALUES($1,$2,$3,$4)',
    [codeHash(code),adminId(req),label||null,expires]);
   res.json({success:true,code,expires_at:expires.toISOString(),plugin:'/wp-connect/contentscale-connect.zip'});
  }catch{deny(res,503,'WP_CONNECT_PAIRING_UNAVAILABLE')}
 });

 // Called by the plugin on the client's WordPress site, server to server. Never logs or echoes the password.
 app.post('/api/wp-connect/pair',async(req,res)=>{
  res.set('Cache-Control','no-store');
  if(!pairLimiter(String(req.ip||req.socket?.remoteAddress||'')))return deny(res,429,'WP_CONNECT_PAIRING_RATE_LIMITED');
  const b=req.body||{};
  const code=typeof b.code==='string'?b.code.trim().toUpperCase():'';
  const origin=siteOrigin(b.site_url);
  const user=typeof b.user_login==='string'?b.user_login.trim():'';
  const password=b.application_password;
  if(!CODE.test(code)||!origin||!user||user.length>60||typeof password!=='string'||!password.trim()||password.length>200)
   return deny(res,400,'WP_CONNECT_PAIRING_INPUT_INVALID');
  let pairing;
  try{
   await ensure(pool);
   // Single use: the code is spent before anything else happens, also when the check below fails.
   pairing=(await pool.query(`UPDATE wp_connect_pairings SET used_at=NOW() WHERE code_hash=$1 AND used_at IS NULL AND expires_at>NOW()
    RETURNING id,created_by,label`,[codeHash(code)])).rows[0];
  }catch{return deny(res,503,'WP_CONNECT_PAIRING_UNAVAILABLE')}
  if(!pairing)return deny(res,409,'WP_CONNECT_PAIRING_CODE_INVALID');
  try{await verifyEditor({origin,user,password,fetchImpl})}
  catch(error){return deny(res,409,/^WP_CONNECT_/.test(error.message)?error.message:'WP_CONNECT_CREDENTIALS_REJECTED')}
  const secret=randomBytes(32).toString('hex');
  let sealedPassword,sealedSecret;
  try{
   const store=credentials();
   sealedPassword=store.seal(password,{wp_url:origin+'/',wp_user:user});
   sealedSecret=store.seal(secret,signingContext(origin,user));
  }catch{return deny(res,503,'WORDPRESS_CREDENTIAL_STORAGE_UNAVAILABLE')}
  let db,open=false;
  try{
   db=await pool.connect();await db.query('BEGIN');open=true;
   await db.query("UPDATE wp_connect_sites SET status='replaced',disconnected_at=NOW() WHERE origin=$1 AND status='connected'",[origin]);
   const site=(await db.query(`INSERT INTO wp_connect_sites(origin,label,wp_user,wp_app_password,signing_secret,paired_by)
    VALUES($1,$2,$3,$4,$5,$6) RETURNING id`,[origin,pairing.label,user,sealedPassword,sealedSecret,pairing.created_by])).rows[0];
   await db.query('UPDATE wp_connect_pairings SET site_id=$2 WHERE id=$1',[pairing.id,site.id]);
   await db.query('COMMIT');open=false;
   res.status(201).json({success:true,site_id:Number(site.id),signing_secret:secret});
  }catch{
   if(open)await db.query('ROLLBACK').catch(()=>{});
   deny(res,503,'WP_CONNECT_PAIRING_UNAVAILABLE');
  }finally{db?.release()}
 });

 app.get('/api/wp-connect/sites',verifyGrowthAdmin,owner,async(req,res)=>{
  try{
   await ensure(pool);
   const {rows}=await pool.query(`SELECT s.id,s.origin,s.label,s.wp_user,s.created_at,s.gsc_property,
    (SELECT COUNT(*)::int FROM wp_connect_link_jobs j WHERE j.site_id=s.id AND j.status='APPLIED') AS links_live
    FROM wp_connect_sites s WHERE s.status='connected' ORDER BY s.origin`);
   res.json({success:true,sites:rows.map(r=>({id:Number(r.id),origin:r.origin,label:r.label,wp_user:r.wp_user,
    connected_at:r.created_at,links_live:r.links_live,gsc_property:r.gsc_property||null}))});
  }catch{deny(res,503,'WP_CONNECT_SITES_UNAVAILABLE')}
 });

 app.post('/api/wp-connect/sites/:id/disconnect',verifyGrowthAdmin,owner,async(req,res)=>{
  const id=Number(req.params.id);
  if(!Number.isSafeInteger(id)||id<=0)return deny(res,400,'WP_CONNECT_SITE_REQUIRED');
  try{
   await ensure(pool);
   // The stored credentials are wiped; the site administrator can also remove the password in the plugin.
   const done=await pool.query(`UPDATE wp_connect_sites SET status='disconnected',disconnected_at=NOW(),wp_app_password='',signing_secret=''
    WHERE id=$1 AND status='connected'`,[id]);
   if(!done.rowCount)return deny(res,404,'WP_CONNECT_SITE_NOT_FOUND');
   res.json({success:true,status:'DISCONNECTED'});
  }catch{deny(res,503,'WP_CONNECT_SITES_UNAVAILABLE')}
 });

 async function connectedSite(id){
  await ensure(pool);
  const site=(await pool.query("SELECT * FROM wp_connect_sites WHERE id=$1 AND status='connected'",[id])).rows[0];
  if(!site)throw Error('WP_CONNECT_SITE_NOT_FOUND');
  const store=credentials();
  return {id:Number(site.id),origin:site.origin,gscProperty:site.gsc_property||null,
   connection:{siteUrl:site.origin+'/',username:site.wp_user,applicationPassword:store.open(site.wp_app_password,{wp_url:site.origin+'/',wp_user:site.wp_user}),fetchImpl},
   secret:()=>store.open(site.signing_secret,signingContext(site.origin,site.wp_user))};
 }
 // The plugin tells which builder a page uses; an older plugin (404) means the classic editor path.
 async function readLinkSource(site,postId){
  const response=await fetchImpl(site.origin+'/wp-json/contentscale-connect/v1/link-source/'+postId,{method:'GET',redirect:'error',
   limit:4*1024*1024,headers:{Accept:'application/json',
    Authorization:'Basic '+Buffer.from(site.connection.username+':'+site.connection.applicationPassword).toString('base64')}});
  if(response.status===404)return null;
  if(!response.ok)throw Error('WORDPRESS_LINK_SOURCE_READ_FAILED');
  const source=await response.json();
  if(source?.post_id!==postId||!['elementor','classic'].includes(source.builder))throw Error('WORDPRESS_LINK_SOURCE_READ_FAILED');
  if(source.builder==='elementor'&&(typeof source.elementor_data!=='string'||
     createHash('sha256').update(source.elementor_data).digest('hex')!==source.data_sha256))throw Error('WORDPRESS_LINK_SOURCE_READ_FAILED');
  return source;
 }
 const pageUrl=(origin,value)=>{
  if(typeof value!=='string'||value.length>2048)throw Error('WP_CONNECT_PAGE_REQUIRED');
  const url=new URL(value.trim());
  if(url.origin!==origin||url.username||url.password||url.hash)throw Error('WORDPRESS_LINK_SCOPE');
  return url.href;
 };

 // ---- proposals: incoming (to a page) or outgoing (from a page) ----
 app.post('/api/wp-connect/sites/:id/link-suggestions',verifyGrowthAdmin,owner,async(req,res)=>{
  const {direction,url,query}=req.body||{};
  if(!['incoming','outgoing'].includes(direction))return deny(res,400,'WP_CONNECT_DIRECTION_REQUIRED');
  try{
   const site=await connectedSite(Number(req.params.id));
   const page=pageUrl(site.origin,url);
   const items=[];
   for(const kind of ['pages','posts']){
    try{items.push(...(await readLiveWordPressInventory({siteUrl:site.origin,kind,page:1,includeContent:true,fetchImpl})).items.map(i=>({...i,kind})))}
    catch{/* a site without posts or pages in the REST API */}
   }
   if(!items.length)throw Error('WORDPRESS_INVENTORY_READ_FAILED');
   const withReview=proposal=>{
    const item=items.find(i=>i.url===proposal.source);
    return {...proposal,kind:item.kind,source_post_id:item.id,review_sha256:links.fingerprintLinkReview(item.kind,item.id,proposal,item.rendered)};
   };
   const linksOf=item=>inspectWordPressPublication(item.rendered,item.url).outgoing_internal_links;
   if(direction==='incoming'){
    const incoming=items.filter(i=>i.url!==page&&linksOf(i).includes(page)).map(i=>i.url);
    const sources=items.filter(i=>i.url!==page&&!incoming.includes(i.url));
    const suggestions=links.automaticSuggestions(sources,page,typeof query==='string'?query.slice(0,200):'',5,{client:true}).map(withReview);
    return res.json({success:true,direction,page,checked:items.length,existing:incoming,suggestions});
   }
   const source=items.find(i=>i.url===page);
   if(!source)throw Error('WP_CONNECT_PAGE_NOT_IN_SITE');
   const suggestions=links.outgoingSuggestions(source,items.filter(i=>i.url!==page),5,{client:true}).map(withReview);
   res.json({success:true,direction,page,checked:items.length,existing:linksOf(source).filter(u=>u.startsWith(site.origin+'/')),suggestions});
  }catch(error){fail(res,error,'WP_CONNECT_READ_FAILED')}
 });

 // ---- approve: re-read the source with the site's credentials, back it up, store the job ----
 app.post('/api/wp-connect/sites/:id/link-jobs',verifyGrowthAdmin,owner,async(req,res)=>{
  const {source,target,anchor,source_post_id,review_sha256,direction,query}=req.body||{};
  const gscQuery=typeof query==='string'&&query.trim()?query.trim().slice(0,200):null;
  if(!Number.isSafeInteger(source_post_id)||source_post_id<=0||typeof anchor!=='string'||!anchor.trim()||anchor.length>160||
     typeof review_sha256!=='string'||!SHA.test(review_sha256)||!['incoming','outgoing'].includes(direction))
   return deny(res,400,'WORDPRESS_LINK_PROPOSAL_INVALID');
  try{
   const site=await connectedSite(Number(req.params.id));
   const from=pageUrl(site.origin,source),to=pageUrl(site.origin,target);
   if(from===to)throw Error('WORDPRESS_LINK_PROPOSAL_INVALID');
   const read=createGrowthWordPressEditReader({siteUrl:site.origin+'/',username:site.connection.username,
    applicationPassword:site.connection.applicationPassword,fetchImpl});
   const post=await read({postId:source_post_id,url:from});
   if(typeof post.content.rendered!=='string')throw Error('WORDPRESS_LINK_REVIEW_CHANGED');
   const proposal={source:from,target:to,anchor:anchor.trim(),...links.placement(links.paragraphs(post.content.rendered),anchor.trim())};
   const kind=post.type==='page'?'pages':'posts';
   if(links.fingerprintLinkReview(kind,post.id,proposal,post.content.rendered)!==review_sha256)throw Error('WORDPRESS_LINK_REVIEW_CHANGED');
   const destination=await readPublication(to);
   if(destination?.status!=='observed')throw Error('WORDPRESS_LINK_TARGET_UNVERIFIED');
   // Elementor pages (plugin 0.9.0+): the page lives in `_elementor_data`, read through the plugin's own route.
   const linkSource=await readLinkSource(site,post.id);
   const plan=linkSource?.builder==='elementor'
    ?prepareElementorLink({id:post.id,link:post.link,type:post.type,status:post.status,modified_gmt:linkSource.modified_gmt,
      elementor_data:linkSource.elementor_data},proposal,site.origin,{fingerprint:fingerprintWordPressRevision})
    :links.prepareWordPressLink(post,proposal,site.origin);
   const updated=createHash('sha256').update(plan.updated_raw).digest('hex');
   const event={status:'PREPARED',at:new Date().toISOString(),by:adminId(req)};
   const job=(await pool.query(`INSERT INTO wp_connect_link_jobs(site_id,created_by,direction,status,review_sha256,proposal,backup,updated_sha256,history,gsc_query)
    VALUES($1,$2,$3,'PREPARED',$4,$5,$6,$7,$8,$9) RETURNING id`,
    [site.id,adminId(req),direction,review_sha256,JSON.stringify(proposal),JSON.stringify(plan.backup),updated,JSON.stringify([event]),gscQuery])).rows[0];
   res.json({success:true,job:{id:Number(job.id),status:'PREPARED',builder:plan.backup.builder||'classic'}});
  }catch(error){fail(res,error,'WP_CONNECT_READ_FAILED')}
 });

 const publicJob=row=>({id:Number(row.id),site_id:Number(row.site_id),direction:row.direction,status:row.status,
  source:row.proposal.source,target:row.proposal.target,anchor:row.proposal.anchor,paragraph:row.proposal.paragraph,
  builder:row.backup?.builder||'classic',
  public_verified:row.public_verified,history:row.history,created_at:row.created_at,updated_at:row.updated_at,
  gsc_query:row.gsc_query||null,applied_at:row.applied_at||null,measurement:row.measurement||null,
  measure_due:Boolean(row.applied_at)&&gsc.measurementPlan(row.applied_at,now()).final.some(p=>!row.measurement?.[p])});

 app.get('/api/wp-connect/link-jobs',verifyGrowthAdmin,owner,async(req,res)=>{
  const siteId=Number(req.query.site_id);
  if(!Number.isSafeInteger(siteId)||siteId<=0)return deny(res,400,'WP_CONNECT_SITE_REQUIRED');
  try{
   await ensure(pool);
   const {rows}=await pool.query('SELECT * FROM wp_connect_link_jobs WHERE site_id=$1 ORDER BY id DESC LIMIT 100',[siteId]);
   res.json({success:true,jobs:rows.map(publicJob)});
  }catch{deny(res,503,'WP_CONNECT_SITES_UNAVAILABLE')}
 });

 // ---- place or restore, after the typed confirmation ----
 for(const operation of ['apply','rollback']){
  app.post('/api/wp-connect/link-jobs/:id/'+operation,verifyGrowthAdmin,owner,async(req,res)=>{
   if(req.body?.confirmation!=='publiceer')return deny(res,400,'WORDPRESS_LINK_WRITE_CONFIRMATION_REQUIRED');
   const id=Number(req.params.id);
   if(!Number.isSafeInteger(id)||id<=0)return deny(res,400,'WP_CONNECT_JOB_REQUIRED');
   const from=operation==='apply'?'PREPARED':'APPLIED',busy=operation==='apply'?'APPLY_REQUESTED':'ROLLBACK_REQUESTED';
   let job;
   try{
    await ensure(pool);
    // Only one request can move a job forward: the status is claimed before anything is sent to WordPress.
    job=(await pool.query(`UPDATE wp_connect_link_jobs SET status=$2,updated_at=NOW(),
     history=history||jsonb_build_array(jsonb_build_object('status',$2::text,'at',NOW(),'by',$3::text))
     WHERE id=$1 AND status=$4 RETURNING *`,[id,busy,adminId(req),from])).rows[0];
   }catch{return deny(res,503,'WP_CONNECT_SITES_UNAVAILABLE')}
   if(!job)return deny(res,409,'WORDPRESS_LINK_WRITE_STATE_INVALID');
   const finish=async(status,extra={})=>pool.query(`UPDATE wp_connect_link_jobs SET status=$2,updated_at=NOW(),
     execution=COALESCE($3::jsonb,execution),public_verified=COALESCE($4,public_verified),
     applied_at=CASE WHEN $2='APPLIED' AND applied_at IS NULL THEN NOW() ELSE applied_at END,
     history=history||jsonb_build_array(jsonb_build_object('status',$2::text,'at',NOW(),'public_verified',$4::boolean))
     WHERE id=$1 RETURNING *`,[id,status,extra.execution?JSON.stringify(extra.execution):null,extra.public_verified??null]).then(r=>r.rows[0]);
   let execution;
   try{
    const site=await connectedSite(Number(job.site_id));
    execution=await links.dispatchSiteWordPressLink({origin:site.origin,secret:site.secret(),connection:site.connection,
     proof:{proposal:job.proposal,review_sha256:job.review_sha256,backup:job.backup,updated_sha256:job.updated_sha256},
     operation,modifiedGmt:operation==='apply'?job.backup.revision.modified_gmt:job.execution.modified_gmt});
   }catch(error){
    // A changed page: nothing was written, the job goes back to where it was.
    if(error.message==='WORDPRESS_LINK_REVISION_CONFLICT'){await finish(from).catch(()=>{});return deny(res,409,error.message)}
    await finish('WRITE_UNVERIFIED').catch(()=>{});
    return deny(res,502,'WORDPRESS_LINK_WRITE_UNVERIFIED');
   }
   const observed=await readPublication(job.proposal.source,undefined,job.proposal).catch(()=>null);
   const publicVerified=observed?.status==='observed'&&observed.expected_link_found===(operation==='apply');
   const saved=await finish(operation==='apply'?'APPLIED':'ROLLED_BACK',{execution,public_verified:publicVerified}).catch(()=>null);
   res.json({success:true,job:saved?publicJob(saved):{id,status:operation==='apply'?'APPLIED':'ROLLED_BACK'},public_verified:publicVerified});
  });
 }

 // ---- Search Console: property per site, opportunities, and before/after proof per link ----
 app.get('/api/wp-connect/gsc-account',verifyGrowthAdmin,owner,async(req,res)=>{
  res.json({success:true,service_account_email:gsc.serviceAccountEmail(env)});
 });

 app.post('/api/wp-connect/sites/:id/gsc',verifyGrowthAdmin,owner,async(req,res)=>{
  try{
   const site=await connectedSite(Number(req.params.id));
   const raw=typeof req.body?.property==='string'?req.body.property.trim():'';
   if(!raw){
    await pool.query('UPDATE wp_connect_sites SET gsc_property=NULL WHERE id=$1',[site.id]);
    return res.json({success:true,gsc_property:null});
   }
   const property=gsc.propertyForSite(raw,site.origin);
   if(!property)return deny(res,400,'WP_CONNECT_GSC_PROPERTY_INVALID');
   const token=await gscTokenProvider().catch(()=>null);
   if(!token)return deny(res,503,'WP_CONNECT_GSC_NOT_CONFIGURED');
   // Prove access before saving: one small query on the last final period.
   try{await gsc.readOpportunities({property,origin:site.origin,token,fetchImpl:gscFetch,now:now(),reader:gscReaders.queryPages})}
   catch{return res.status(409).json({success:false,issues:['WP_CONNECT_GSC_NO_ACCESS'],service_account_email:gsc.serviceAccountEmail(env)})}
   await pool.query('UPDATE wp_connect_sites SET gsc_property=$2 WHERE id=$1',[site.id,property]);
   res.json({success:true,gsc_property:property});
  }catch(error){fail(res,error,'WP_CONNECT_SITES_UNAVAILABLE')}
 });

 app.get('/api/wp-connect/sites/:id/opportunities',verifyGrowthAdmin,owner,async(req,res)=>{
  try{
   const site=await connectedSite(Number(req.params.id));
   if(!site.gscProperty)return deny(res,409,'WP_CONNECT_GSC_PROPERTY_REQUIRED');
   const token=await gscTokenProvider().catch(()=>null);
   if(!token)return deny(res,503,'WP_CONNECT_GSC_NOT_CONFIGURED');
   const result=await gsc.readOpportunities({property:site.gscProperty,origin:site.origin,token,fetchImpl:gscFetch,now:now(),reader:gscReaders.queryPages});
   res.json({success:true,property:site.gscProperty,start_date:result.startDate,end_date:result.endDate,
    min_position:gsc.MIN_POSITION,max_position:gsc.MAX_POSITION,min_impressions:gsc.MIN_IMPRESSIONS,opportunities:result.opportunities});
  }catch(error){
   if(/^WP_CONNECT_|^WORDPRESS_/.test(String(error?.message)))return fail(res,error,'WP_CONNECT_GSC_READ_FAILED');
   deny(res,502,'WP_CONNECT_GSC_READ_FAILED');
  }
 });

 app.post('/api/wp-connect/link-jobs/:id/measure',verifyGrowthAdmin,owner,async(req,res)=>{
  const id=Number(req.params.id);
  if(!Number.isSafeInteger(id)||id<=0)return deny(res,400,'WP_CONNECT_JOB_REQUIRED');
  try{
   await ensure(pool);
   const job=(await pool.query('SELECT * FROM wp_connect_link_jobs WHERE id=$1',[id])).rows[0];
   if(!job||!job.applied_at)return deny(res,409,'WP_CONNECT_LINK_NOT_LIVE');
   const site=(await pool.query('SELECT origin,gsc_property FROM wp_connect_sites WHERE id=$1',[job.site_id])).rows[0];
   if(!site?.gsc_property)return deny(res,409,'WP_CONNECT_GSC_PROPERTY_REQUIRED');
   const plan=gsc.measurementPlan(job.applied_at,now());
   if(!plan.final.some(p=>!job.measurement?.[p]))return res.json({success:true,job:publicJob(job)});
   const token=await gscTokenProvider().catch(()=>null);
   if(!token)return deny(res,503,'WP_CONNECT_GSC_NOT_CONFIGURED');
   let measurement;
   try{
    measurement=await gsc.measureLink({measurement:job.measurement,appliedAt:job.applied_at,property:site.gsc_property,
     pageUrl:job.proposal.target,query:job.gsc_query,token,fetchImpl:gscFetch,now:now(),reader:gscReaders.pageMetrics});
   }catch{return deny(res,502,'WP_CONNECT_GSC_READ_FAILED')}
   // A link restored before the "after" period ended is not a clean measurement; say so instead of hiding it.
   const rolledBack=(job.history||[]).find(h=>h.status==='ROLLED_BACK');
   if(rolledBack&&Date.parse(rolledBack.at)<Date.parse(plan.windows.after.end+'T23:59:59Z'))measurement.restored_during_after_period=true;
   const saved=(await pool.query('UPDATE wp_connect_link_jobs SET measurement=$2,updated_at=NOW() WHERE id=$1 RETURNING *',[id,JSON.stringify(measurement)])).rows[0];
   res.json({success:true,job:publicJob(saved)});
  }catch{deny(res,503,'WP_CONNECT_SITES_UNAVAILABLE')}
 });

 app.post('/api/wp-connect/link-jobs/:id/verify',verifyGrowthAdmin,owner,async(req,res)=>{
  const id=Number(req.params.id);
  try{
   await ensure(pool);
   const job=(await pool.query("SELECT * FROM wp_connect_link_jobs WHERE id=$1 AND status IN ('APPLIED','ROLLED_BACK')",[id])).rows[0];
   if(!job)return deny(res,409,'WORDPRESS_LINK_WRITE_STATE_INVALID');
   const observed=await readPublication(job.proposal.source,undefined,job.proposal);
   if(observed?.status!=='observed')return deny(res,502,'WORDPRESS_LINK_PUBLIC_READ_UNAVAILABLE');
   const verified=observed.expected_link_found===(job.status==='APPLIED');
   const saved=(await pool.query(`UPDATE wp_connect_link_jobs SET public_verified=$2,updated_at=NOW(),
    history=history||jsonb_build_array(jsonb_build_object('status','CHECKED','at',NOW(),'public_verified',$2::boolean))
    WHERE id=$1 RETURNING *`,[id,verified])).rows[0];
   res.json({success:true,public_verified:verified,job:publicJob(saved)});
  }catch{deny(res,502,'WORDPRESS_LINK_PUBLIC_READ_UNAVAILABLE')}
 });
}

module.exports={registerWpConnectSites,attemptLimiter,newCode,codeHash,siteOrigin,CODE,ensure};
