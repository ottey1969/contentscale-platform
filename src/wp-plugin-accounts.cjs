'use strict';
// Self-service connection for the ContentScale plugin (owner 2026-12-07: "nobody waits for a code; it must be safe but
// automatic"). A site administrator clicks "Connect for free" in WordPress. Proof that the request comes from that site:
//   1. the plugin asks for a challenge for its own https address (POST /api/wp-plugin/connect/start);
//   2. the plugin keeps it for five minutes and shows it on its own site at /?contentscale_challenge=<id> (text/plain);
//   3. the plugin asks to finish (POST /api/wp-plugin/connect/finish); ContentScale reads that address on the public site
//      itself and, only when the site shows exactly the challenge, gives this site its own signing secret.
// Someone who is not in control of the site cannot make it show the challenge, so cannot get its secret. The connection is
// read-only: score, core answer, a draft to copy and positions. No WordPress password is created or sent; nothing on the
// site can be changed with it (links and SEO titles stay with the owner's pairing code in WP Connect).
const {randomBytes,createHash}=require('node:crypto');
const {fetchPublicGrowthHtml}=require('./growth-public-html-reader.cjs');
const {wordpressCredentialStore}=require('./growth-wordpress-credentials.cjs');

const CHALLENGE_TTL_MS=5*60*1000;
const sealContext=origin=>({wp_url:origin+'/',wp_user:'#plugin-account#'});
const hash=t=>createHash('sha256').update(String(t)).digest('hex');
function siteOrigin(value){
 if(typeof value!=='string'||value.length>300)return null;
 try{const u=new URL(value.trim());
  if(u.protocol!=='https:'||u.username||u.password||u.port||u.search||u.hash||!['/',''].includes(u.pathname))return null;
  if(/^(localhost|.*\.local|.*\.test|.*\.invalid|\d+\.\d+\.\d+\.\d+|\[.*\])$/i.test(u.hostname))return null;
  return u.origin}catch{return null}
}
function limiter({max,windowMs}){const hits=new Map();return key=>{const now=Date.now(),list=(hits.get(key)||[]).filter(t=>now-t<windowMs);
 if(list.length>=max){hits.set(key,list);return false}list.push(now);hits.set(key,list);
 if(hits.size>5000)for(const [k,v] of hits)if(!v.some(t=>now-t<windowMs))hits.delete(k);return true}}

async function ensure(pool){
 await pool.query(`CREATE TABLE IF NOT EXISTS wp_plugin_accounts(id BIGSERIAL PRIMARY KEY,origin TEXT NOT NULL UNIQUE,secret TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
 await pool.query(`CREATE TABLE IF NOT EXISTS wp_plugin_challenges(id TEXT PRIMARY KEY,origin TEXT NOT NULL,token_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),used_at TIMESTAMPTZ)`);
}

function registerWpPluginAccounts(app,pool,{readText=(url)=>fetchPublicGrowthHtml(url,{redirects:0,allowText:true,limit:2000,timeout:8000}),
 credentials=()=>wordpressCredentialStore(),startLimiter=limiter({max:10,windowMs:3600000}),finishLimiter=limiter({max:10,windowMs:3600000}),now=()=>Date.now()}={}){
 const ready=ensure(pool).catch(()=>{});
 const deny=(res,code,error)=>res.status(code).set('Cache-Control','no-store').json({success:false,error});
 const ipOf=req=>String(req.ip||req.socket&&req.socket.remoteAddress||'');
 app.post('/api/wp-plugin/connect/start',async(req,res)=>{await ready;
  const origin=siteOrigin((req.body||{}).site_url);
  if(!origin)return deny(res,400,'The site must have a public https address (no port, path or local name)');
  if(!startLimiter(ipOf(req))||!startLimiter('o|'+origin))return deny(res,429,'Too many attempts; try again in an hour');
  const id=randomBytes(12).toString('hex'),token=randomBytes(24).toString('hex');
  await pool.query("DELETE FROM wp_plugin_challenges WHERE created_at<NOW()-INTERVAL '1 hour'");
  await pool.query('INSERT INTO wp_plugin_challenges(id,origin,token_hash,created_at) VALUES($1,$2,$3,$4)',[id,origin,hash(token),new Date(now())]);
  res.set('Cache-Control','no-store').json({success:true,challenge_id:id,challenge:token,expires_in:CHALLENGE_TTL_MS/1000});
 });
 app.post('/api/wp-plugin/connect/finish',async(req,res)=>{await ready;
  const b=req.body||{},origin=siteOrigin(b.site_url),id=String(b.challenge_id||'');
  if(!origin||!/^[a-f0-9]{24}$/.test(id))return deny(res,400,'Invalid request');
  if(!finishLimiter(ipOf(req))||!finishLimiter('o|'+origin))return deny(res,429,'Too many attempts; try again in an hour');
  const c=(await pool.query('SELECT * FROM wp_plugin_challenges WHERE id=$1 AND origin=$2 AND used_at IS NULL',[id,origin])).rows[0];
  if(!c||now()-Date.parse(c.created_at)>CHALLENGE_TTL_MS)return deny(res,410,'This attempt expired; click Connect again');
  await pool.query('UPDATE wp_plugin_challenges SET used_at=NOW() WHERE id=$1',[id]);
  // ContentScale reads the site itself: only that site can show this challenge.
  const r=await readText(origin+'/?contentscale_challenge='+id).catch(()=>null);
  const shown=r&&r.status===200&&typeof r.html==='string'?r.html.trim():'';
  if(!shown||hash(shown)!==c.token_hash)return deny(res,403,'ContentScale could not see the confirmation on '+origin+'. Is the plugin active on this address, and is the site public (no maintenance mode, no login wall, no cache for this address)?');
  const secret=randomBytes(32).toString('hex');
  const sealed=credentials().seal(secret,sealContext(origin));
  const row=(await pool.query(`INSERT INTO wp_plugin_accounts(origin,secret) VALUES($1,$2)
   ON CONFLICT (origin) DO UPDATE SET secret=EXCLUDED.secret,verified_at=NOW() RETURNING id,status`,[origin,sealed])).rows[0];
  if(row.status!=='active')return deny(res,403,'This site cannot use the free connection');
  res.set('Cache-Control','no-store').json({success:true,account_id:Number(row.id),secret});
 });
}
// The signing secret of a free plugin account, or null.
async function accountSecret(pool,id,{credentials=()=>wordpressCredentialStore()}={}){
 const a=(await pool.query("SELECT * FROM wp_plugin_accounts WHERE id=$1 AND status='active'",[id]).catch(()=>({rows:[]}))).rows[0];
 if(!a)return null;
 try{return {origin:a.origin,secret:credentials().open(a.secret,sealContext(a.origin))}}catch{return null}
}
module.exports={registerWpPluginAccounts,accountSecret,siteOrigin,ensure,CHALLENGE_TTL_MS};
