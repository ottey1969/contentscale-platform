'use strict';
// WP Connect: SEO title and meta description on a connected client site (owner 2026-12-03: "ja bouwen").
// The same safe path as the links: the owner reads the current values, approves one new value per field (the current
// value is the backup), confirms with the confirmation word, the plugin writes exactly that value only when WordPress
// still holds the backed-up one, the normal public page is checked, and every field can be restored.
// Rank Math only (rank_math_title, rank_math_description). The WordPress page title is never touched (AGENTS.md: the
// Perfect Roofing Team menu uses page titles). Perfect Roofing Team stays blocked for these writes until the owner lifts it
// with WP_CONNECT_META_BLOCKED_HOSTS=none (owner 2026-12-03: the block goes only when he says so).
const {createHash,createHmac}=require('node:crypto');
const {wordpressCredentialStore}=require('./growth-wordpress-credentials.cjs');
const {fetchGrowthWordPressJson}=require('./growth-wordpress-https.cjs');
const {fetchPublicGrowthHtml}=require('./growth-public-html-reader.cjs');
const {ensure:ensureSites}=require('./wp-connect-sites.cjs');

const FIELDS={title:{max:200},description:{max:500}};
const SHA=/^[a-f0-9]{64}$/;
const signingContext=(origin,user)=>({wp_url:origin+'/',wp_user:'#signing#'+user});
const space=v=>String(v).replace(/\s+/g,' ').trim();

const ready=new WeakMap();
function ensure(pool){
 if(!ready.has(pool))ready.set(pool,(async()=>{
  await ensureSites(pool);
  // No foreign key: removing or rebuilding the sites table must never be blocked by this table.
  await pool.query(`CREATE TABLE IF NOT EXISTS wp_connect_meta_jobs(
   id BIGSERIAL PRIMARY KEY, site_id BIGINT NOT NULL, created_by TEXT NOT NULL,
   status TEXT NOT NULL, review_sha256 TEXT NOT NULL, field TEXT NOT NULL, proposed TEXT NOT NULL, backup JSONB NOT NULL,
   execution JSONB, public_verified BOOLEAN, public_observed JSONB, history JSONB NOT NULL DEFAULT '[]'::jsonb,
   created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  await pool.query('CREATE INDEX IF NOT EXISTS wp_connect_meta_jobs_site ON wp_connect_meta_jobs(site_id,id DESC)');
 })().catch(e=>{ready.delete(pool);throw e}));
 return ready.get(pool);
}

function blockedHost(origin,env){
 const raw=env.WP_CONNECT_META_BLOCKED_HOSTS??'perfectroofingteam.com';
 const host=new URL(origin).hostname.toLowerCase();
 return String(raw).split(',').map(h=>h.trim().toLowerCase()).filter(h=>h&&h!=='none').some(h=>host===h||host.endsWith('.'+h));
}

// A new value: plain text, no HTML, within Rank Math's practical limits. Leading and trailing spaces are dropped.
function cleanValue(field,value){
 if(!FIELDS[field]||typeof value!=='string')return null;
 const v=space(value);
 if(!v||[...v].length>FIELDS[field].max||/[<>\u0000-\u001f\u007f]/.test(v))return null;
 return v;
}
const validCurrent=c=>c&&['absent','present'].includes(c.state)&&typeof c.value==='string'&&((c.state==='absent')===(c.value===''));

function reviewHash(origin,postId,source,field,expected,proposed){
 return createHash('sha256').update(JSON.stringify(['wp-connect-meta',origin,postId,source,field,expected.state,expected.value,proposed])).digest('hex');
}

// What the normal public page shows in <head>: the <title> text and <meta name="description">.
function inspectPublicMeta(html){
 const {parse}=require('parse5');
 let title=null,description=null;
 const text=node=>node.nodeName==='#text'?node.value:(node.childNodes||[]).map(text).join('');
 const stack=[parse(html)];
 while(stack.length){
  const node=stack.pop();
  if(node.childNodes)for(let i=node.childNodes.length-1;i>=0;i--)stack.push(node.childNodes[i]);
  if(node.parentNode?.tagName!=='head')continue;
  if(node.tagName==='title'&&title===null)title=space(text(node));
  if(node.tagName==='meta'&&description===null){
   const a=Object.fromEntries(node.attrs.map(x=>[x.name.toLowerCase(),x.value]));
   if(String(a.name||'').toLowerCase()==='description'&&a.content!==undefined)description=space(a.content);
  }
 }
 return {title,description};
}
async function readPublicMeta(url,readHtml){
 try{
  const page=await readHtml(url,{redirects:0,limit:1500000});
  if(page.final_url!==url||page.status!==200||page.truncated)return {status:'unverified'};
  return {status:'observed',...inspectPublicMeta(page.html)};
 }catch{return {status:'unverified'}}
}
// true/false when the public page can prove it; null when Rank Math variables (%title% …) make an exact check impossible.
function publicMatches(observed,field,expectedValue,proposed){
 if(observed?.status!=='observed')return false;
 if(/%/.test(proposed)||(expectedValue&&/%/.test(expectedValue)))return null;
 const shown=observed[field];
 if(expectedValue===null)return shown!==space(proposed);
 return shown===space(expectedValue);
}

function registerWpConnectMeta({app,pool,verifyGrowthAdmin,fetchImpl=fetchGrowthWordPressJson,
 credentials=()=>wordpressCredentialStore(),readHtml=fetchPublicGrowthHtml,env=process.env}){
 const deny=(res,status,issue)=>res.status(status).json({success:false,issues:[issue]});
 const owner=(req,res,next)=>{
  res.set('Cache-Control','private, no-store');
  if(req.engineUser?.isAdmin!==true||!req.engineUser.adminId)return deny(res,403,'VERIFIED_ADMIN_REQUIRED');
  next();
 };
 const adminId=req=>String(req.engineUser.adminId);
 const fail=(res,error,fallback)=>{
  const issue=String(error?.message||'');
  if(/^WP_CONNECT_[A-Z_]+$/.test(issue))return deny(res,409,issue);
  return deny(res,502,fallback);
 };
 const auth=site=>'Basic '+Buffer.from(site.username+':'+site.applicationPassword).toString('base64');

 async function connectedSite(id){
  await ensure(pool);
  const site=(await pool.query("SELECT * FROM wp_connect_sites WHERE id=$1 AND status='connected'",[id])).rows[0];
  if(!site)throw Error('WP_CONNECT_SITE_NOT_FOUND');
  const store=credentials();
  return {id:Number(site.id),origin:site.origin,username:site.wp_user,
   applicationPassword:store.open(site.wp_app_password,{wp_url:site.origin+'/',wp_user:site.wp_user}),
   secret:()=>store.open(site.signing_secret,signingContext(site.origin,site.wp_user))};
 }
 const pageUrl=(origin,value)=>{
  if(typeof value!=='string'||!value.trim()||value.length>2048)throw Error('WP_CONNECT_PAGE_REQUIRED');
  let url;try{url=new URL(value.trim())}catch{throw Error('WP_CONNECT_PAGE_REQUIRED')}
  if(url.origin!==origin||url.username||url.password||url.hash)throw Error('WP_CONNECT_META_SCOPE');
  return url.href;
 };
 async function readSource(site,url){
  const response=await fetchImpl(site.origin+'/wp-json/contentscale-connect/v1/meta-source?url='+encodeURIComponent(url),{
   method:'GET',redirect:'error',headers:{Accept:'application/json',Authorization:auth(site)}});
  if(response.status===404){
   const body=await response.json?.().catch(()=>null);
   throw Error(body?.code==='contentscale_meta_not_found'?'WP_CONNECT_META_PAGE_NOT_FOUND':'WP_CONNECT_PLUGIN_UPDATE_REQUIRED');
  }
  if(!response.ok)throw Error('WP_CONNECT_META_READ_FAILED');
  const s=await response.json();
  const fieldOk=f=>f&&['absent','present','unsupported'].includes(f.state)&&typeof f.value==='string';
  if(!Number.isSafeInteger(s?.post_id)||s.post_id<=0||s.link!==url||!['page','post'].includes(s.type)||
     !['rank_math','yoast','both','none'].includes(s.seo_plugin)||!fieldOk(s.fields?.title)||!fieldOk(s.fields?.description))
   throw Error('WP_CONNECT_META_READ_FAILED');
  return s;
 }
 const blockReason=(site,source)=>blockedHost(site.origin,env)?'WP_CONNECT_META_SITE_BLOCKED':
  source.seo_plugin!=='rank_math'?'WP_CONNECT_META_RANK_MATH_REQUIRED':null;

 // ---- read the current values of one page ----
 app.get('/api/wp-connect/sites/:id/meta',verifyGrowthAdmin,owner,async(req,res)=>{
  try{
   const site=await connectedSite(Number(req.params.id));
   const url=pageUrl(site.origin,req.query.url);
   const source=await readSource(site,url);
   const reason=blockReason(site,source);
   res.json({success:true,page:{url,post_id:source.post_id,type:source.type,seo_plugin:source.seo_plugin,fields:source.fields,
    public:await readPublicMeta(url,readHtml),writable:!reason,blocked_reason:reason,limits:{title:60,description:160}}});
  }catch(error){fail(res,error,'WP_CONNECT_META_READ_FAILED')}
 });

 // ---- approve one field: re-read, compare with what the owner saw, keep the current value as the backup ----
 app.post('/api/wp-connect/sites/:id/meta-jobs',verifyGrowthAdmin,owner,async(req,res)=>{
  const {url,post_id,field,current,proposed}=req.body||{};
  const value=cleanValue(field,proposed);
  if(!value||!Number.isSafeInteger(post_id)||post_id<=0||!validCurrent(current)||value===current.value)
   return deny(res,400,'WP_CONNECT_META_PROPOSAL_INVALID');
  try{
   const site=await connectedSite(Number(req.params.id));
   const source_url=pageUrl(site.origin,url);
   const source=await readSource(site,source_url);
   const reason=blockReason(site,source);
   if(reason)throw Error(reason);
   const stored=source.fields[field];
   if(source.post_id!==post_id||stored.state==='unsupported'||stored.state!==current.state||stored.value!==current.value)
    throw Error('WP_CONNECT_META_CHANGED');
   const expected={state:stored.state,value:stored.value};
   const review=reviewHash(site.origin,post_id,source_url,field,expected,value);
   const backup={post_id,source:source_url,type:source.type,field,expected,at:new Date().toISOString()};
   const event={status:'PREPARED',at:new Date().toISOString(),by:adminId(req)};
   const row=(await pool.query(`INSERT INTO wp_connect_meta_jobs(site_id,created_by,status,review_sha256,field,proposed,backup,history)
    VALUES($1,$2,'PREPARED',$3,$4,$5,$6,$7) RETURNING *`,[site.id,adminId(req),review,field,value,JSON.stringify(backup),JSON.stringify([event])])).rows[0];
   res.json({success:true,job:publicJob(row)});
  }catch(error){fail(res,error,'WP_CONNECT_META_READ_FAILED')}
 });

 const publicJob=row=>({id:Number(row.id),site_id:Number(row.site_id),status:row.status,field:row.field,source:row.backup.source,
  proposed:row.proposed,before:row.backup.expected.state==='present'?row.backup.expected.value:null,
  public_verified:row.public_verified,public_observed:row.public_observed||null,history:row.history,
  created_at:row.created_at,updated_at:row.updated_at});

 app.get('/api/wp-connect/meta-jobs',verifyGrowthAdmin,owner,async(req,res)=>{
  const siteId=Number(req.query.site_id);
  if(!Number.isSafeInteger(siteId)||siteId<=0)return deny(res,400,'WP_CONNECT_SITE_REQUIRED');
  try{
   await ensure(pool);
   const {rows}=await pool.query('SELECT * FROM wp_connect_meta_jobs WHERE site_id=$1 ORDER BY id DESC LIMIT 100',[siteId]);
   res.json({success:true,jobs:rows.map(publicJob)});
  }catch{deny(res,503,'WP_CONNECT_SITES_UNAVAILABLE')}
 });

 async function dispatch(site,job,operation){
  const body=JSON.stringify({source:job.backup.source,review_sha256:job.review_sha256,field:job.field,
   expected:job.backup.expected,proposed:job.proposed});
  const id=job.backup.post_id;
  const timestamp=String(Math.floor(Date.now()/1000));
  const signature=createHmac('sha256',site.secret()).update(['cs-meta',timestamp,operation,id,body].join('\n')).digest('hex');
  const response=await fetchImpl(site.origin+'/wp-json/contentscale-connect/v1/meta-'+operation+'/'+id,{method:'POST',body,headers:{
   'Content-Type':'application/json',Accept:'application/json',Authorization:auth(site),
   'X-ContentScale-Timestamp':timestamp,'X-ContentScale-Signature':signature}});
  if(response.status===409)throw Error('WP_CONNECT_META_CHANGED');
  if(response.status!==201)throw Error('WP_CONNECT_META_WRITE_UNVERIFIED');
  const result=await response.json();
  const status=operation==='apply'?'APPLIED':'ROLLED_BACK';
  if(result?.status!==status||result.post_id!==id||result.field!==job.field)throw Error('WP_CONNECT_META_WRITE_UNVERIFIED');
  return {status,post_id:id,field:job.field,at:new Date().toISOString()};
 }
 const expectedPublic=(job,applied)=>applied?job.proposed:(job.backup.expected.state==='present'?job.backup.expected.value:null);

 // ---- place or restore, after the typed confirmation ----
 for(const operation of ['apply','rollback']){
  app.post('/api/wp-connect/meta-jobs/:id/'+operation,verifyGrowthAdmin,owner,async(req,res)=>{
   if(req.body?.confirmation!=='publiceer')return deny(res,400,'WORDPRESS_LINK_WRITE_CONFIRMATION_REQUIRED');
   const id=Number(req.params.id);
   if(!Number.isSafeInteger(id)||id<=0)return deny(res,400,'WP_CONNECT_JOB_REQUIRED');
   const from=operation==='apply'?'PREPARED':'APPLIED',busy=operation==='apply'?'APPLY_REQUESTED':'ROLLBACK_REQUESTED';
   let job,site;
   try{
    await ensure(pool);
    const found=(await pool.query('SELECT site_id FROM wp_connect_meta_jobs WHERE id=$1',[id])).rows[0];
    if(found){
     site=await connectedSite(Number(found.site_id)).catch(()=>null);
     // Placing on a blocked site is refused before anything moves; restoring stays possible.
     if(site&&operation==='apply'&&blockedHost(site.origin,env))return deny(res,409,'WP_CONNECT_META_SITE_BLOCKED');
    }
    job=(await pool.query(`UPDATE wp_connect_meta_jobs SET status=$2,updated_at=NOW(),
     history=history||jsonb_build_array(jsonb_build_object('status',$2::text,'at',NOW(),'by',$3::text))
     WHERE id=$1 AND status=$4 RETURNING *`,[id,busy,adminId(req),from])).rows[0];
   }catch{return deny(res,503,'WP_CONNECT_SITES_UNAVAILABLE')}
   if(!job)return deny(res,409,'WORDPRESS_LINK_WRITE_STATE_INVALID');
   const finish=async(status,extra={})=>pool.query(`UPDATE wp_connect_meta_jobs SET status=$2,updated_at=NOW(),
     execution=COALESCE($3::jsonb,execution),public_verified=$4,public_observed=COALESCE($5::jsonb,public_observed),
     history=history||jsonb_build_array(jsonb_build_object('status',$2::text,'at',NOW(),'public_verified',$4::boolean))
     WHERE id=$1 RETURNING *`,[id,status,extra.execution?JSON.stringify(extra.execution):null,extra.public_verified??null,
      extra.observed?JSON.stringify(extra.observed):null]).then(r=>r.rows[0]);
   let execution;
   try{
    if(!site)throw Error('WP_CONNECT_SITE_NOT_FOUND');
    execution=await dispatch(site,job,operation);
   }catch(error){
    // A value changed by hand (or a missing site): nothing was written, the job goes back to where it was.
    if(['WP_CONNECT_META_CHANGED','WP_CONNECT_SITE_NOT_FOUND'].includes(error.message)){await finish(from).catch(()=>{});return deny(res,409,error.message)}
    await finish('WRITE_UNVERIFIED').catch(()=>{});
    return deny(res,502,'WP_CONNECT_META_WRITE_UNVERIFIED');
   }
   const observed=await readPublicMeta(job.backup.source,readHtml);
   const verified=publicMatches(observed,job.field,expectedPublic(job,operation==='apply'),job.proposed);
   const saved=await finish(operation==='apply'?'APPLIED':'ROLLED_BACK',{execution,public_verified:verified,
    observed:observed.status==='observed'?{title:observed.title,description:observed.description}:null}).catch(()=>null);
   res.json({success:true,job:saved?publicJob(saved):{id,status:operation==='apply'?'APPLIED':'ROLLED_BACK'},public_verified:verified});
  });
 }

 app.post('/api/wp-connect/meta-jobs/:id/verify',verifyGrowthAdmin,owner,async(req,res)=>{
  const id=Number(req.params.id);
  try{
   await ensure(pool);
   const job=(await pool.query("SELECT * FROM wp_connect_meta_jobs WHERE id=$1 AND status IN ('APPLIED','ROLLED_BACK')",[id])).rows[0];
   if(!job)return deny(res,409,'WORDPRESS_LINK_WRITE_STATE_INVALID');
   const observed=await readPublicMeta(job.backup.source,readHtml);
   if(observed.status!=='observed')return deny(res,502,'WORDPRESS_LINK_PUBLIC_READ_UNAVAILABLE');
   const verified=publicMatches(observed,job.field,expectedPublic(job,job.status==='APPLIED'),job.proposed);
   const saved=(await pool.query(`UPDATE wp_connect_meta_jobs SET public_verified=$2,public_observed=$3,updated_at=NOW(),
    history=history||jsonb_build_array(jsonb_build_object('status','CHECKED','at',NOW(),'public_verified',$2::boolean))
    WHERE id=$1 RETURNING *`,[id,verified,JSON.stringify({title:observed.title,description:observed.description})])).rows[0];
   res.json({success:true,public_verified:verified,job:publicJob(saved)});
  }catch{deny(res,502,'WORDPRESS_LINK_PUBLIC_READ_UNAVAILABLE')}
 });
}

module.exports={registerWpConnectMeta,inspectPublicMeta,cleanValue,blockedHost,publicMatches};
