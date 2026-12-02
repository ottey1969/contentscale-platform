'use strict';
const {wordpressCredentialStore}=require('./growth-wordpress-credentials.cjs');
const {fetchGrowthWordPressJson}=require('./growth-wordpress-https.cjs');
// Explicit super-admin-only WordPress connection. No credentials in responses,
// logs, query strings, URLs, or GitHub. Existing content_profiles is canonical.
function registerGrowthWordPressConnectionRoute({app,pool,verifyGrowthAdmin,fetchImpl=fetchGrowthWordPressJson}={}){
 if(typeof app?.post!=='function'||typeof pool?.connect!=='function'||typeof verifyGrowthAdmin!=='function'||typeof fetchImpl!=='function')
  throw Error('GROWTH_WORDPRESS_CONNECTION_DEPENDENCIES_REQUIRED');
 // Browser-facing setup form. Password never appears in URLs or browser storage.
 app.get('/growth/wordpress/connect',(req,res)=>{
  res.set('Cache-Control','no-store');
  res.set('Content-Security-Policy',"default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'");
  res.type('html').send(`<!doctype html>
<html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ContentScale · WordPress verbinden</title>
<style>body{font-family:system-ui,Arial,sans-serif;background:#f6f8fb;color:#17263d;margin:0;padding:24px}main{max-width:560px;margin:45px auto;background:white;padding:32px;border:1px solid #dae2eb;border-radius:14px;box-shadow:0 8px 32px #17263d12}h1{font-size:25px;margin:0 0 12px}p{line-height:1.55;color:#45566c}label{display:block;font-weight:650;margin:18px 0 7px}input{width:100%;box-sizing:border-box;font:inherit;padding:13px;border:1px solid #b7c5d5;border-radius:8px}button{background:#137333;border:0;color:white;padding:14px 18px;font:inherit;font-weight:700;border-radius:8px;cursor:pointer;margin-top:22px;width:100%}button:disabled{opacity:.5;cursor:wait}#result{margin-top:18px;padding:12px;border-radius:8px;display:none;overflow-wrap:anywhere}#result.error{display:block;background:#fff2f2;color:#8a1c1c}#result.ok{display:block;background:#ecf8ed;color:#155724}small{color:#54677d}</style></head>
<body><main><h1>WordPress verbinden</h1><p>Verbind je bestaande WordPress-site met ContentScale Growth. Je originele artikelen blijven ongewijzigd; er wordt niets gepubliceerd.</p>
<form id="connect-form"><label for="site">WordPress-website</label><input id="site" type="url" value="https://contentscale.site/" autocomplete="url" required><small>Kies het exacte WordPress-domein, bijvoorbeeld https://contentscale.site/. Andere sites in hetzelfde Tracker-profiel worden niet gewijzigd.</small><label for="profile">ContentScale-profiel</label><input id="profile" inputmode="numeric" type="number" min="1" value="4" required>
<label><input id="auto-profile" type="checkbox" style="width:auto"> Gebruik of maak het NL-testprofiel aan</label>
<label for="username">WordPress-gebruikersnaam</label><input id="username" autocomplete="username" required>
<label for="password">WordPress Application Password</label><input id="password" type="password" autocomplete="new-password" required>
<small>Maak een Application Password aan in WordPress onder Gebruikers → Profiel. Je normale WordPress-wachtwoord wordt hier niet gebruikt. Het wachtwoord wordt niet in de browser opgeslagen.</small>
<button id="submit" type="submit">Connect &amp; Verify</button></form><div id="result" role="status" aria-live="polite"></div>
<p><small>Na een succesvolle verbinding kun je de Growth-controles uitvoeren. Sluit dit venster na gebruik.</small></p></main>
<script>
(function(){
'use strict';
var form=document.getElementById('connect-form'),btn=document.getElementById('submit'),msg=document.getElementById('result');
function key(){
 var preferred=['super_admin_session_token','superAdminToken','super_admin_token','adminToken','admin_token','adminKey','admin_key','lc_admin_key','lcAdminKey','engineAdminKey'];
 function candidate(value){
  if(typeof value!=='string')return '';
  if(/^[a-f0-9]{64}$/i.test(value.trim()))return value.trim();
  try{var data=JSON.parse(value);if(data&&typeof data==='object'){
   for(var prop of ['session_token','sessionToken','token','admin_token','adminToken','key']){
    if(typeof data[prop]==='string'&&/^[a-f0-9]{64}$/i.test(data[prop]))return data[prop];
   }
  }}catch(e){}
  return '';
 }
 for(var store of [localStorage,sessionStorage]){
  try{
   for(var name of preferred){var token=candidate(store.getItem(name));if(token)return token;}
   for(var i=0;i<store.length;i++){
    var name=store.key(i);
    if(!/admin|super|session|auth/i.test(name||''))continue;
    var token=candidate(store.getItem(name));if(token)return token;
   }
  }catch(e){}
 }
 return '';
}
var auto=document.getElementById('auto-profile'),site=document.getElementById('site'),profileField=document.getElementById('profile');
auto.addEventListener('change',function(){
 profileField.disabled=auto.checked;
 if(auto.checked)site.value='https://nl.contentscale.site/';
});
form.addEventListener('submit',async function(event){
 event.preventDefault();btn.disabled=true;btn.textContent='Checking…';msg.className='';msg.style.display='none';
 var pass=document.getElementById('password'),token=key(),profile=auto.checked?'auto':profileField.value;
 try{
 if(!token)throw Error('Geen beheerderssessie gevonden in deze browser. Log in op het ContentScale-beheerdersdashboard in hetzelfde browserprofiel en open het formulier opnieuw.');
 var response=await fetch('/api/growth/wordpress/profile/'+encodeURIComponent(profile)+'/connect',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','x-admin-key':token},body:JSON.stringify({site_url:document.getElementById('site').value,username:document.getElementById('username').value,application_password:pass.value})});
 var result=await response.json();
 if(response.status===401||response.status===403)throw Error('ContentScale-beheerderssessie is niet geldig (HTTP '+response.status+'). Log opnieuw in bij ContentScale en open dit formulier opnieuw.');
 if(!response.ok||result.success!==true)throw Error((result.issues||[]).join(', ')||'Verbinding mislukt');
 pass.value='';msg.className='ok';msg.textContent='Verbinding gecontroleerd en opgeslagen voor '+result.site_url+'. ContentScale-profiel-ID: '+result.profile_id+'.';
 }catch(e){msg.className='error';msg.textContent=e.message||'Verbinding mislukt. Controleer de gegevens.';}
 finally{btn.disabled=false;btn.textContent='Connect & Verify';msg.style.display='block';}
});
})();
</script></body></html>`);
 });
 app.post('/api/growth/wordpress/profile/:profileId/disconnect',verifyGrowthAdmin,async(req,res)=>{
  res.set('Cache-Control','private, no-store');
  const fail=(status,issue)=>res.status(status).json({success:false,issues:[issue]});
  if(req.engineUser?.isAdmin!==true||typeof req.engineUser.adminId!=='string'||!req.engineUser.adminId.trim())
   return fail(403,'VERIFIED_ADMIN_REQUIRED');
  const profileId=Number(req.params.profileId);
  if(!Number.isSafeInteger(profileId)||profileId<=0)return fail(400,'VALID_PROFILE_REQUIRED');
  try{
   const result=await pool.query('UPDATE content_profiles SET wp_app_password=NULL WHERE id=$1',[profileId]);
   if(result.rowCount!==1)return fail(404,'PROFILE_NOT_FOUND');
   return res.json({success:true,status:'WORDPRESS_PROFILE_DISCONNECTED',profile_id:profileId});
  }catch{return fail(503,'WORDPRESS_PROFILE_DISCONNECT_FAILED');}
 });
 app.post('/api/growth/wordpress/profile/:profileId/connect',verifyGrowthAdmin,async(req,res)=>{
  const fail=(status,issue)=>res.status(status).json({success:false,status:'BLOCKED',issues:[issue]});
  if(req.engineUser?.isAdmin!==true||typeof req.engineUser.adminId!=='string'||!req.engineUser.adminId.trim())
   return fail(403,'VERIFIED_ADMIN_REQUIRED');
  const autoProfile=req.params.profileId==='auto';
  let profileId=Number(req.params.profileId);
  const username=req.body?.username,password=req.body?.application_password;
  if((!autoProfile&&(!Number.isSafeInteger(profileId)||profileId<=0))||typeof username!=='string'||!username.trim()||username.length>160||
    typeof password!=='string'||!password.trim()||password.length>512)
   return fail(400,'WORDPRESS_APPLICATION_CREDENTIALS_REQUIRED');
  const suppliedSite=req.body?.site_url;
  if(typeof suppliedSite!=='string'||!suppliedSite.trim())return fail(400,'WORDPRESS_SITE_SELECTION_REQUIRED');
  let origin;
  try{
   const selected=new URL(suppliedSite);
   if(selected.protocol!=='https:'||selected.username||selected.password||selected.search||selected.hash||selected.pathname!=='/' ||
     selected.port)return fail(400,'INVALID_WORDPRESS_SITE_SELECTION');
   origin=selected.origin;
  }catch{return fail(400,'INVALID_WORDPRESS_SITE_SELECTION');}
  const directConnection = () => origin === process.env.WP_CONNECT_STAGING_ORIGIN ||
   require('./growth-wordpress-metadata-execution.cjs').isConfiguredTestDraft(origin,Number(process.env.WP_CONNECT_TEST_DRAFT_ID));
  const staging = directConnection();
  const autoAllowed = () => require('./growth-wordpress-metadata-execution.cjs')
   .isConfiguredTestDraft(origin,Number(process.env.WP_CONNECT_TEST_DRAFT_ID));
  if(autoProfile&&!autoAllowed())return fail(409,'WORDPRESS_NL_TEST_PROFILE_UNAVAILABLE');
  const stagingProfileMatches = profile => {
   if (!profile?.domain) return false;
   try {
    const domain = String(profile.domain).trim();
    const canonical = new URL(domain.includes('://') ? domain : 'https://'+domain);
    return canonical.href === origin+'/' && (!profile.wp_url || new URL(profile.wp_url).href === origin+'/');
   }catch{return false;}
  };
  let rows;
  if(!autoProfile&&staging){
   try{
    const found = await pool.query('SELECT id,domain,wp_url FROM content_profiles WHERE id=$1',[profileId]);
    if(found.rows.length !== 1 || !stagingProfileMatches(found.rows[0])) return fail(409,'WORDPRESS_STAGING_PROFILE_REQUIRED');
   }catch{return fail(503,'CANONICAL_DOMAIN_CHECK_FAILED');}
  } else if(!autoProfile){
   try{
    const found=await pool.query("SELECT url FROM tracker_pages WHERE profile_id=$1 AND url LIKE 'https://%' ORDER BY id LIMIT 500",[profileId]);
    rows=found.rows||[];
   }catch{return fail(503,'CANONICAL_DOMAIN_CHECK_FAILED');}
   if(!rows.length||rows.length>=500)return fail(409,'EXACT_PROFILE_TRACKER_DOMAIN_REQUIRED');
   const origins=new Set();
   try{
    for(const row of rows){
     const url=new URL(row.url);
     if(url.protocol!=='https:'||url.username||url.password||url.port||url.hostname==='localhost'||url.hostname.endsWith('.localhost')||
       /^(?:127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(url.hostname))return fail(409,'INVALID_TRACKER_DOMAIN');
     origins.add(url.origin);
    }
   }catch{return fail(409,'INVALID_TRACKER_DOMAIN');}
   if(!origins.has(origin))return fail(409,'WORDPRESS_SITE_NOT_IN_TRACKER_PROFILE');
  }
  let encryptedPassword;
  try {
   encryptedPassword=wordpressCredentialStore().seal(password,{wp_url:origin+'/',wp_user:username.trim()});
  }catch{return fail(503,'WORDPRESS_CREDENTIAL_STORAGE_UNAVAILABLE');}
  // Authenticated read verifies credentials before they can become active.
  try{
   const authorization='Basic '+Buffer.from(username.trim()+':'+password).toString('base64');
   const response=await fetchImpl(origin+'/wp-json/wp/v2/users/me?context=edit',{
    method:'GET',redirect:'error',signal:AbortSignal.timeout(12000),
    headers:{Authorization:authorization,Accept:'application/json'}
   });
   if(!response.ok)return fail(409,'WORDPRESS_AUTHENTICATED_READ_FAILED');
   const me=await response.json();
   if(!Number.isSafeInteger(me?.id)||me.id<=0||!me.capabilities||
       (me.capabilities.edit_posts!==true&&me.capabilities.edit_pages!==true))
    return fail(409,'WORDPRESS_EDITOR_CAPABILITY_REQUIRED');
  }catch{return fail(409,'WORDPRESS_AUTHENTICATED_READ_FAILED');}
  let db,started=false;
  try{
   db=await pool.connect();
   await db.query('BEGIN');started=true;
   if(autoProfile){
    if(!autoAllowed())throw Error('WORDPRESS_NL_TEST_PROFILE_UNAVAILABLE');
    await db.query("SELECT pg_advisory_xact_lock(hashtext('wp-connect-nl-test-profile'))");
    const matches=await db.query(`SELECT id,domain,wp_url FROM content_profiles
     WHERE lower(trim(domain)) IN ('nl.contentscale.site','https://nl.contentscale.site','https://nl.contentscale.site/')
     ORDER BY id LIMIT 2 FOR UPDATE`);
    if(matches.rows.length>1)throw Error('WORDPRESS_NL_PROFILE_AMBIGUOUS');
    if(matches.rows.length===1){
     if(!stagingProfileMatches(matches.rows[0]))throw Error('WORDPRESS_STAGING_PROFILE_REQUIRED');
     profileId=matches.rows[0].id;
    }else{
     const created=await db.query('INSERT INTO content_profiles (name,domain) VALUES ($1,$2) RETURNING id',
      ['WP Connect NL','nl.contentscale.site']);
     profileId=created.rows[0].id;
    }
   }else{
    const found=await db.query('SELECT id,domain,wp_url FROM content_profiles WHERE id=$1 FOR UPDATE',[profileId]);
    if(found.rows?.length!==1)throw Error('PROFILE_NOT_FOUND');
    if(staging){
     if(!stagingProfileMatches(found.rows[0]) || !directConnection())
      throw Error('WORDPRESS_STAGING_PROFILE_REQUIRED');
    } else {
     const current=await db.query("SELECT url FROM tracker_pages WHERE profile_id=$1 AND url LIKE 'https://%' ORDER BY id LIMIT 500",[profileId]);
     if(current.rows.length!==rows.length||current.rows.some((row,i)=>row.url!==rows[i].url))throw Error('TRACKER_PROFILE_CHANGED');
    }
   }
   await db.query('UPDATE content_profiles SET wp_url=$2,wp_user=$3,wp_app_password=$4 WHERE id=$1',
    [profileId,origin+'/',username.trim(),encryptedPassword]);
   await db.query('COMMIT');started=false;
   return res.json({success:true,status:'WORDPRESS_PROFILE_CONNECTED',profile_id:profileId,
    site_url:origin+'/',next_action:staging?'OPEN_WORDPRESS_METADATA_PREVIEW':'REVIEW_VERIFIED_WORDPRESS_MAPPING',publication_allowed:false});
  }catch(error){
   if(started)try{await db.query('ROLLBACK');}catch{}
   return fail(409,['PROFILE_NOT_FOUND','TRACKER_PROFILE_CHANGED','WORDPRESS_STAGING_PROFILE_REQUIRED','WORDPRESS_NL_TEST_PROFILE_UNAVAILABLE','WORDPRESS_NL_PROFILE_AMBIGUOUS'].includes(error.message)?error.message:'WORDPRESS_PROFILE_SAVE_FAILED');
  }finally{if(db)db.release();}
 });
}
module.exports={registerGrowthWordPressConnectionRoute};
