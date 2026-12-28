'use strict';
// Page tracker (owner only, first version): /owner/pages and /api/owner/pages. Paste a link: the server finds the
// questions of that page, reads its Google position up to 30 every other day (Serper.dev) and shows a chart per page.
// Owner 2026-12-07: "a link in, and you see where it is"; Serper.dev only, no DataForSEO yet.
const E=require('./engine.cjs');
const R=require('../growth-tests/rules.cjs');
const {fetchPublicGrowthHtml}=require('../growth-public-html-reader.cjs');
const {ownerSessionValid,adminKeyOf}=require('../owner-session.cjs');
const {validatePublicUrl}=require('../growth-free/engine.cjs');
const gsc=require('../wp-connect-gsc.cjs');
const GX=require('../growth-tests/gsc-export.cjs');

async function ensure(pool){
 for(const sql of [
  `CREATE TABLE IF NOT EXISTS page_tracker_pages(id BIGSERIAL PRIMARY KEY,url TEXT NOT NULL UNIQUE,country TEXT NOT NULL,language TEXT NOT NULL,
   gsc_property TEXT,title TEXT,paused BOOLEAN NOT NULL DEFAULT FALSE,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
  `CREATE TABLE IF NOT EXISTS page_tracker_questions(id BIGSERIAL PRIMARY KEY,page_id BIGINT NOT NULL REFERENCES page_tracker_pages(id) ON DELETE CASCADE,
   query TEXT NOT NULL,source TEXT,active BOOLEAN NOT NULL DEFAULT TRUE,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),UNIQUE(page_id,query))`,
  `CREATE TABLE IF NOT EXISTS page_tracker_results(id BIGSERIAL PRIMARY KEY,question_id BIGINT NOT NULL REFERENCES page_tracker_questions(id) ON DELETE CASCADE,
   checked_at TIMESTAMPTZ NOT NULL,day DATE NOT NULL,status TEXT NOT NULL,position INT,site_position INT,site_url TEXT,error TEXT,UNIQUE(question_id,day))`,
  'CREATE TABLE IF NOT EXISTS page_tracker_settings(key TEXT PRIMARY KEY,value JSONB NOT NULL)',
  'ALTER TABLE page_tracker_pages ADD COLUMN IF NOT EXISTS gsc_export JSONB',
  // How many organic results Google returned for the check: "not in the top 30" is only said when 30 were read.
  'ALTER TABLE page_tracker_results ADD COLUMN IF NOT EXISTS results INT',
  // Share link (owner 2026-12-07): a read-only view of one page for others; the owner can stop it.
  'ALTER TABLE page_tracker_pages ADD COLUMN IF NOT EXISTS share_token TEXT UNIQUE',
  // Who added the page: NULL the owner, "paired:<site>" a site paired by the owner, "plugin:<account>" a free plugin site.
  'ALTER TABLE page_tracker_pages ADD COLUMN IF NOT EXISTS source TEXT'])await pool.query(sql);
}
const readable=r=>r&&r.status===200&&!r.truncated&&r.html;
// An uploaded Search Console export (the ZIP from Performance → Export, or one of its CSV files), as base64.
function readExport(b64,name){
 const raw=Buffer.from(String(b64||''),'base64');if(!raw.length)return null;
 if(raw.length>3*1024*1024)throw Error('The export is larger than 3 MB');
 const files=raw.length>4&&raw.readUInt32LE(0)===0x04034b50?GX.readZip(raw):{[String(name||'export.csv')]:raw.toString('utf8')};
 return GX.parseExport(files);
}
const EXPORT_LABEL='Search Console export (matched by the page’s words)',EXACT_LABEL='Search Console export of this page';
const esc=t=>String(t).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
// The notable-changes e-mail (owner 2026-12-26: "een tabel werkt overzichtelijk"): one table, drops first.
// Columns: page, search, country, before, now, change. Not in the top 30 is said in words, never as a number.
function changesMail(changes,appUrl,at){
 const worse=c=>(c.to==null?101:c.to)>(c.from==null?101:c.from);
 const rows=changes.slice().sort((a,b)=>(worse(b)-worse(a))||String(a.url).localeCompare(String(b.url)));
 const down=rows.filter(worse).length,up=rows.length-down;
 // Not found: "Not in top 30" only when Google returned 30 results; otherwise the honest depth that was read.
 const pos=(x,n)=>x!=null?'#'+x:(n!=null&&n<E.LIMITS.DEPTH?'Not in first '+n:'Not in top '+E.LIMITS.DEPTH);
 const th='style="text-align:left;padding:8px 10px;border-bottom:2px solid #d4d4d8;font-size:13px;color:#3f3f46"';
 const td='style="padding:8px 10px;border-bottom:1px solid #e4e4e7;font-size:14px;color:#18181b;vertical-align:top"';
 const short=u=>String(u).replace(/^https?:\/\//,'');
 const body=rows.map(c=>{const bad=worse(c),col=bad?'#b91c1c':'#15803d';
  return '<tr><td '+td+'><a href="'+esc(c.url)+'" style="color:#4338ca;text-decoration:none">'+esc(short(c.url))+'</a></td><td '+td+'>'+esc(c.query)+'</td><td '+td+'>'+esc(String(c.country||'').toUpperCase())+'</td><td '+td+'>'+esc(pos(c.from,c.from_results))+'</td><td '+td+'>'+esc(pos(c.to,c.to_results))+'</td><td style="padding:8px 10px;border-bottom:1px solid #e4e4e7;font-size:14px;font-weight:700;color:'+col+'">'+(bad?'▼ ':'▲ ')+esc(c.what)+'</td></tr>'}).join('');
 const date=new Date(at).toISOString().slice(0,10),link=appUrl+'/owner/pages';
 const html='<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;max-width:760px">'
  +'<h2 style="font-size:18px;margin:0 0 6px;color:#18181b">Google positions: '+rows.length+' notable change'+(rows.length===1?'':'s')+'</h2>'
  +'<p style="margin:0 0 14px;font-size:14px;color:#52525b">Measured on '+esc(date)+'. '+up+' up, '+down+' down. A position is the organic Google result for the country and language of the page; Google is read to position '+E.LIMITS.DEPTH+' when it returns that many. Notable means 10 places or more, or into or out of the top 10.</p>'
  +'<table cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%"><thead><tr><th '+th+'>Page</th><th '+th+'>Search</th><th '+th+'>Country</th><th '+th+'>Before</th><th '+th+'>Now</th><th '+th+'>Change</th></tr></thead><tbody>'+body+'</tbody></table>'
  +'<p style="margin:16px 0 0;font-size:14px"><a href="'+esc(link)+'" style="color:#4338ca">Open the page tracker</a></p></div>';
 const text=rows.map(c=>short(c.url)+' | '+c.query+' | '+String(c.country||'').toUpperCase()+' | '+pos(c.from,c.from_results)+' → '+pos(c.to,c.to_results)+' | '+c.what).join('\n')+'\n\n'+link;
 return {subject:'Page tracker: '+up+' up, '+down+' down',html,text};
}
async function brevoMail({to,subject,html}){
 const key=process.env.BREVO_API_KEY||'';if(!key)return false;
 const r=await fetch('https://api.brevo.com/v3/smtp/email',{method:'POST',signal:AbortSignal.timeout(10000),headers:{'Content-Type':'application/json','api-key':key},
  body:JSON.stringify({to:to.map(email=>({email})),sender:{email:process.env.FROM_EMAIL||'info@contentscale.site',name:'ContentScale'},subject,htmlContent:html})});
 return r.ok;
}

function registerPageTracker(app,pool,{adminKey=adminKeyOf(process.env),readHtml=fetchPublicGrowthHtml,search=E.serper(),
 gscRowsReader=(property,token)=>require('../gsc-client.js').getQueryPages(property,{days:90},token),
 gscTokenProvider=()=>require('../tracker-growth-gsc-direct.cjs').gscToken(),
 monthlyCredits=Number(process.env.PAGE_TRACKER_MONTHLY_CREDITS)||3000,sendMail=brevoMail,appUrl=process.env.APP_URL||'https://app.contentscale.site',
 now=()=>new Date(),schedule=true}={}){
 const headers=res=>res.set('Cache-Control','private, no-store').set('X-Robots-Tag','noindex').set('Referrer-Policy','no-referrer').set('Content-Security-Policy',"frame-ancestors 'none'");
 const owner=(req,res,next)=>{headers(res);if(!ownerSessionValid(req,adminKey))return res.status(404).json({success:false,error:'Not found'});next()};
 const ready=ensure(pool).catch(()=>{});
 // Credits used this calendar month (2 per check, failed calls included: Serper charges them too).
 // Free plugin sites have their own monthly ceiling, so they can never use the owner's budget (owner 2026-12-07).
 const isFree=src=>/^plugin:/.test(String(src||''));
 const usedCredits=async(free=false)=>(await pool.query(`SELECT COUNT(*)::int AS n FROM page_tracker_results r JOIN page_tracker_questions q ON q.id=r.question_id
  JOIN page_tracker_pages p ON p.id=q.page_id WHERE r.checked_at>=date_trunc('month',$1::timestamptz) AND (COALESCE(p.source,'') LIKE 'plugin:%')=$2`,[now(),free])).rows[0].n*E.LIMITS.CREDITS_PER_CHECK;
 const freeBudget=Number(process.env.PAGE_TRACKER_FREE_MONTHLY_CREDITS)||2000;
 async function countBySource(src){await ready;return (await pool.query('SELECT COUNT(*)::int AS n FROM page_tracker_pages WHERE source=$1',[src])).rows[0].n}
 const day=d=>new Date(d).toISOString().slice(0,10);
 // The page tracker's own monthly budget: set by the owner on the page (owner 2026-12-07: "3000 is wrong" — the Serper
 // balance is 49,646). It is a ceiling for this tool only; the Serper balance itself is shared with other tools.
 const budget=async()=>{const r=(await pool.query("SELECT value FROM page_tracker_settings WHERE key='monthly_credits'")).rows[0];const n=r&&Number(r.value);return Number.isFinite(n)&&n>=0?n:monthlyCredits};
 async function save(q,page,r){
  const p=r.status==='OK'?E.positions(r.organic,page.url):{position:null,site_position:null,site_url:null};
  await pool.query(`INSERT INTO page_tracker_results(question_id,checked_at,day,status,position,site_position,site_url,error,results) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)
   ON CONFLICT (question_id,day) DO UPDATE SET checked_at=EXCLUDED.checked_at,status=EXCLUDED.status,position=EXCLUDED.position,site_position=EXCLUDED.site_position,site_url=EXCLUDED.site_url,error=EXCLUDED.error,results=EXCLUDED.results`,
   [q.id,now(),day(now()),r.status==='OK'?'OK':'FAILED',p.position,p.site_position,p.site_url,r.status==='OK'?null:String(r.error||'failed').slice(0,200),r.status==='OK'?(r.organic||[]).length:null]);
  return Object.assign({results:r.status==='OK'?(r.organic||[]).length:null},p);
 }
 async function overview(only=null){
  const pages=(await pool.query('SELECT * FROM page_tracker_pages WHERE ($1::bigint IS NULL OR id=$1) ORDER BY id DESC',[only])).rows;
  const qs=(await pool.query('SELECT * FROM page_tracker_questions WHERE active ORDER BY id')).rows;
  const rs=(await pool.query("SELECT r.* FROM page_tracker_results r JOIN page_tracker_questions q ON q.id=r.question_id WHERE q.active ORDER BY r.day")).rows;
  return pages.map(p=>({id:Number(p.id),url:p.url,title:p.title,country:p.country,language:p.language,gsc_property:p.gsc_property,gsc_export:p.gsc_export,created_at:p.created_at,
   share_url:p.share_token?appUrl+'/share/page/'+p.share_token:null,source:p.source||null,
   questions:qs.filter(q=>String(q.page_id)===String(p.id)).map(q=>{const series=rs.filter(r=>String(r.question_id)===String(q.id)).map(r=>({day:day(r.day),status:r.status,position:r.position,site_position:r.site_position,site_url:r.site_url,results:r.results}));
    const ok=series.filter(x=>x.status==='OK');return {id:Number(q.id),query:q.query,source:q.source,series,now:ok.length?ok[ok.length-1]:null,before:ok.length>1?ok[ok.length-2]:null}})}));
 }
 const PAGE=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>ContentScale — Page tracker</title><style>
body{margin:0;background:#0f172a;color:#e2e8f0;font:15px/1.5 system-ui,-apple-system,Segoe UI,sans-serif}main{max-width:1100px;margin:auto;padding:28px 20px}
h1{margin:0 0 4px}a{color:#a5b4fc}.muted{color:#94a3b8;font-size:14px}.card{background:#1e293b;border:1px solid #334155;border-radius:12px;padding:16px;margin:14px 0}
table{border-collapse:collapse;width:100%;font-size:14px}th,td{border-bottom:1px solid #334155;padding:6px 8px;text-align:left;vertical-align:top}
input,select{width:100%;box-sizing:border-box;padding:8px;border-radius:8px;border:1px solid #475569;background:#0f172a;color:#fff;font:inherit}
label{display:block;margin:8px 0}button{background:#4338ca;color:#fff;border:0;padding:9px 13px;border-radius:8px;font-weight:700;cursor:pointer;margin:4px 6px 4px 0}button:disabled{background:#3a3f55;color:#9aa0b4;cursor:not-allowed}
.row{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px}.pill{display:inline-block;border-radius:999px;padding:2px 10px;font-size:12px;font-weight:700;background:#334155}
.up{color:#34d399}.down{color:#f87171}
.tabs{display:flex;flex-wrap:wrap;gap:6px;margin:18px 0 4px;border-bottom:1px solid #334155}.tab{background:#1e293b;color:#cbd5e1;border:1px solid #334155;border-bottom:0;border-radius:10px 10px 0 0;margin:0}.tab.on{background:#4338ca;color:#fff}
</style></head><body><main><h1>Page tracker</h1><p class="muted">Paste a link: the server finds the searches of that page and reads its Google position (top 30) every other day. A position is Google's organic result for the country and language at that moment, not the Search Console average.</p>
<div id="app" class="muted">Loading…</div></main><script src="/owner/pages.js"></script></body></html>`;
 app.get('/owner/pages',(req,res)=>{headers(res);if(!ownerSessionValid(req,adminKey))return res.redirect('/owner');res.type('html').send(PAGE)});
 app.get('/owner/pages.js',(req,res)=>{headers(res);if(!ownerSessionValid(req,adminKey))return res.status(404).end();res.type('js').send(groupPages.toString()+'\n('+client.toString()+')()')});
 // Read-only view of one page for anyone with the link: positions, questions, chart. No budget, e-mail addresses,
 // Search Console property or controls; noindex.
 const SHARE=PAGE.replace('<title>ContentScale — Page tracker</title>','<title>Google positions — ContentScale</title>').replace('/owner/pages.js','/page-share.js').replace('<h1>Page tracker</h1>','<h1>Google positions</h1>')
  .replace(/<p class="muted">Paste a link:[^<]*<\/p>/,'<p class="muted">Google positions of one page (top 30), measured every other day for the country and language below. A position is Google’s organic result at that moment, not the Search Console average.</p>');
 const okToken=t=>/^[A-Za-z0-9_-]{20,40}$/.test(String(t||''));
 app.get('/share/page/:token',(req,res)=>{headers(res);res.type('html').send(SHARE)});
 app.get('/page-share.js',(req,res)=>{headers(res);res.type('js').send(groupPages.toString()+'\n('+client.toString()+')("share")')});
 app.get('/api/share/page/:token',async(req,res)=>{headers(res);await ready;
  if(!okToken(req.params.token))return res.status(404).json({success:false,error:'Not found'});
  const row=(await pool.query('SELECT id FROM page_tracker_pages WHERE share_token=$1',[req.params.token])).rows[0];
  if(!row)return res.status(404).json({success:false,error:'This link is not shared (any more)'});
  const p=(await overview(row.id))[0];
  res.json({success:true,page:{url:p.url,title:p.title,country:p.country,language:p.language,created_at:p.created_at,gsc_export:p.gsc_export&&p.gsc_export.page?{uploaded_at:p.gsc_export.uploaded_at,page:p.gsc_export.page}:null,
   questions:p.questions.map(q=>({query:q.query,source:q.source,series:q.series.map(x=>({day:x.day,status:x.status,position:x.position,site_position:x.site_position,site_url:x.site_url})),now:q.now,before:q.before}))}})});
 app.get('/api/owner/pages',owner,async(req,res)=>{await ready;
  const emails=((await pool.query("SELECT value FROM page_tracker_settings WHERE key='notify_emails'")).rows[0]||{}).value||[];
  res.json({success:true,pages:await overview(),credits:{used:await usedCredits(),limit:await budget(),per_check:E.LIMITS.CREDITS_PER_CHECK},serper:!!search,emails,max_pages:E.LIMITS.MAX_PAGES})});
 // Add a page: read it, find its questions, measure the main question right away.
 // Adding a page: the owner's form and the WordPress plugin (a paired site, its own pages) use the same steps.
 const addHandler=async(req,res)=>{await ready;
  try{const b=req.body||{};
   if(!search)return res.status(409).json({success:false,error:'Serper.dev is not configured (SERPER_API_KEY in Railway)'});
   const v=validatePublicUrl(String(b.url||'').trim());if(v.error)return res.status(400).json({success:false,error:v.error});
   const country=String(b.country||'nl').toLowerCase(),language=String(b.language||'nl').toLowerCase();
   if(!/^[a-z]{2}$/.test(country)||!/^[a-z]{2}$/.test(language))return res.status(400).json({success:false,error:'Country and language: two letters, e.g. nl'});
   const free=isFree(b.source);
   if(!free&&(await pool.query("SELECT COUNT(*)::int AS n FROM page_tracker_pages WHERE COALESCE(source,'') NOT LIKE 'plugin:%'")).rows[0].n>=E.LIMITS.MAX_PAGES)return res.status(409).json({success:false,error:'At most '+E.LIMITS.MAX_PAGES+' pages'});
   if(free&&(await pool.query("SELECT COUNT(*)::int AS n FROM page_tracker_pages WHERE source LIKE 'plugin:%'")).rows[0].n>=300)return res.status(409).json({success:false,error:'The free service follows no more pages right now'});
   if(await usedCredits(free)+E.LIMITS.CREDITS_PER_CHECK>(free?freeBudget:await budget()))return res.status(409).json({success:false,error:'The monthly Serper budget of the page tracker is used up'});
   // A link without its trailing slash (or http, or www) is redirected by most sites: follow it within the same site and
   // track the final address (owner 2026-12-07: a pasted link gave 422).
   let r=await readHtml(v.url,{redirects:3,limit:1500000}).catch(e=>({error:String(e&&(e.code||e.message)||'unreachable')}));
   const host=u=>{try{return new URL(u).hostname.replace(/^www\./,'')}catch{return ''}};
   if(r&&r.final_url&&host(r.final_url)!==host(v.url))return res.status(422).json({success:false,error:'The link redirects to another site: '+r.final_url});
   if(!readable(r))return res.status(422).json({success:false,error:'The page could not be read'+(r&&r.status&&r.status!==200?' (HTTP '+r.status+')':r&&r.truncated?' completely (it is too large)':r&&r.error?' ('+r.error+')':'')});
   if(r.final_url)v.url=new URL(r.final_url).href.replace(/#.*$/,'');
   let gscRows=[],gscNote=null;const prop=String(b.gsc_property||'').trim();
   if(prop){if(!gsc.propertyForSite(prop,new URL(v.url).origin))return res.status(400).json({success:false,error:'Search Console: not a property of this site'});
    try{const token=await gscTokenProvider();const rows=await gscRowsReader(prop,token);const k=R.pageKey(v.url);gscRows=rows.filter(x=>R.pageKey(x.url)===k)}
    catch(e){gscNote='Search Console could not be read: '+String(e.message||e).replace(/Bearer\s+\S+/gi,'').slice(0,160)}}
   let ex=null;try{ex=readExport(b.gsc_export_base64,b.gsc_export_name)}catch(e){return res.status(400).json({success:false,error:/3 MB/.test(e.message)?e.message:'This is not a Search Console export (Performance → Export → Download CSV, the ZIP)'})}
   let exportTotals=null,label='Search Console';
   if(ex){const m=E.fromExport({url:v.url,html:r.html,export:ex});
    if(m.other_page)return res.status(400).json({success:false,error:'This export is filtered on another page: '+m.other_page});
    exportTotals=m.page;if(!gscRows.length){gscRows=m.rows;label=m.exact?EXACT_LABEL:EXPORT_LABEL}}
   const found=await E.discover({url:v.url,html:r.html,country,language,gscRows,gscLabel:label,search});
   if(!found.questions.length)return res.status(422).json({success:false,error:'No question found for this page (no usable H1 or title, and no Search Console data)'});
   const page=(await pool.query(`INSERT INTO page_tracker_pages(url,country,language,gsc_property,title,source) VALUES($1,$2,$3,$4,$5,$6)
    ON CONFLICT (url) DO UPDATE SET country=EXCLUDED.country,language=EXCLUDED.language,gsc_property=EXCLUDED.gsc_property,title=EXCLUDED.title,paused=FALSE RETURNING *`,
    [v.url,country,language,prop||null,found.title||found.h1||null,b.source?String(b.source).slice(0,60):null])).rows[0];
   if(ex)await pool.query('UPDATE page_tracker_pages SET gsc_export=$2 WHERE id=$1',[page.id,JSON.stringify({uploaded_at:now().toISOString(),page:exportTotals,queries:ex.queries.length})]);
   for(const q of found.questions){const row=(await pool.query('INSERT INTO page_tracker_questions(page_id,query,source) VALUES($1,$2,$3) ON CONFLICT (page_id,query) DO UPDATE SET active=TRUE,source=EXCLUDED.source RETURNING *',[page.id,q.query,q.source])).rows[0];
    if(found.first&&found.first.query===q.query)await pool.query(`INSERT INTO page_tracker_results(question_id,checked_at,day,status,position,site_position,site_url) VALUES($1,$2,$3,'OK',$4,$5,$6)
     ON CONFLICT (question_id,day) DO NOTHING`,[row.id,now(),day(now()),found.first.position,found.first.site_position,found.first.site_url])}
   // Owner 2026-12-07: the first positions right away, not in the next hourly pass ("people want to see action"); then
   // every other day. The main question was measured by the same search that found the suggestions.
   await pass({pageId:page.id,force:true}).catch(()=>{});
   res.json({success:true,id:Number(page.id),questions:found.questions,gsc_note:gscNote,pages:await overview()});
  }catch(e){res.status(503).json({success:false,error:'Temporarily unavailable'})}};
 app.post('/api/owner/pages',owner,addHandler);
 async function addPage(b){const out={status:200,body:null};await addHandler({body:b},{status(c){out.status=c;return this},json(x){out.body=x;return this}});return out}
 // One tracked page by its address (for the plugin), or null.
 async function pageByUrl(url){await ready;const r=(await pool.query('SELECT id FROM page_tracker_pages WHERE url=$1',[url])).rows[0];return r?(await overview(r.id))[0]:null}
 const byId=fn=>[owner,async(req,res)=>{await ready;const p=(await pool.query('SELECT * FROM page_tracker_pages WHERE id=$1',[Number(req.params.id)])).rows[0];
  if(!p)return res.status(404).json({success:false,error:'Not found'});try{await fn(p,req,res)}catch(e){res.status(503).json({success:false,error:'Temporarily unavailable'})}}];
 app.post('/api/owner/pages/:id/questions',...byId(async(p,req,res)=>{
  const q=String((req.body||{}).query||'').replace(/\s+/g,' ').trim().toLowerCase();
  if(q.split(' ').length<2||q.length>120||/https?:|www\./.test(q))return res.status(400).json({success:false,error:'A question of at least two words'});
  if((await pool.query('SELECT COUNT(*)::int AS n FROM page_tracker_questions WHERE page_id=$1 AND active',[p.id])).rows[0].n>=E.LIMITS.QUESTIONS)return res.status(409).json({success:false,error:'At most '+E.LIMITS.QUESTIONS+' questions per page: remove one first'});
  await pool.query("INSERT INTO page_tracker_questions(page_id,query,source) VALUES($1,$2,'added by the owner') ON CONFLICT (page_id,query) DO UPDATE SET active=TRUE",[p.id,q]);
  await pass({pageId:p.id,force:true}).catch(()=>{});
  res.json({success:true,pages:await overview()})}));
 // A Search Console export added to a tracked page: its questions join (up to the limit), its totals are shown.
 app.post('/api/owner/pages/:id/gsc-export',...byId(async(p,req,res)=>{
  let ex;try{ex=readExport((req.body||{}).file_base64,(req.body||{}).name)}catch(e){return res.status(400).json({success:false,error:/3 MB/.test(e.message)?e.message:'This is not a Search Console export (Performance → Export → Download CSV, the ZIP)'})}
  if(!ex)return res.status(400).json({success:false,error:'Choose the export file'});
  const r=await readHtml(p.url,{redirects:0,limit:1500000}).catch(()=>null);
  if(!readable(r))return res.status(422).json({success:false,error:'The page could not be read completely'});
  const m=E.fromExport({url:p.url,html:r.html,export:ex});
  if(m.other_page)return res.status(400).json({success:false,error:'This export is filtered on another page: '+m.other_page});
  const have=(await pool.query('SELECT query FROM page_tracker_questions WHERE page_id=$1 AND active',[p.id])).rows.map(x=>x.query);
  const added=[];
  for(const q of m.rows){if(have.length+added.length>=E.LIMITS.QUESTIONS)break;if([...have,...added].some(h=>E.similar(h,q.query)))continue;
   await pool.query('INSERT INTO page_tracker_questions(page_id,query,source) VALUES($1,$2,$3) ON CONFLICT (page_id,query) DO UPDATE SET active=TRUE,source=EXCLUDED.source',[p.id,q.query,(m.exact?EXACT_LABEL:EXPORT_LABEL)+': '+E.impressions(q.impressions)]);added.push(q.query)}
  await pool.query('UPDATE page_tracker_pages SET gsc_export=$2 WHERE id=$1',[p.id,JSON.stringify({uploaded_at:now().toISOString(),page:m.page,queries:ex.queries.length})]);
  if(added.length)await pass({pageId:p.id,force:true}).catch(()=>{});
  res.json({success:true,added,matched:m.rows.length,exact:m.exact,page_totals:m.page,pages:await overview()})}));
 app.post('/api/owner/pages/:id/share',...byId(async(p,req,res)=>{
  let token=p.share_token;
  if(!token||(req.body||{}).renew){token=require('crypto').randomBytes(18).toString('base64url');await pool.query('UPDATE page_tracker_pages SET share_token=$2 WHERE id=$1',[p.id,token])}
  res.json({success:true,share_url:appUrl+'/share/page/'+token,pages:await overview()})}));
 app.post('/api/owner/pages/:id/unshare',...byId(async(p,req,res)=>{
  await pool.query('UPDATE page_tracker_pages SET share_token=NULL WHERE id=$1',[p.id]);res.json({success:true,pages:await overview()})}));
 app.post('/api/owner/pages/:id/questions/:qid/remove',...byId(async(p,req,res)=>{
  await pool.query('UPDATE page_tracker_questions SET active=FALSE WHERE id=$1 AND page_id=$2',[Number(req.params.qid),p.id]);res.json({success:true,pages:await overview()})}));
 app.post('/api/owner/pages/:id/delete',...byId(async(p,req,res)=>{
  await pool.query('DELETE FROM page_tracker_pages WHERE id=$1',[p.id]);res.json({success:true,pages:await overview()})}));
 // Measure now what is due (at most one result per question per day).
 app.post('/api/owner/pages/:id/run',...byId(async(p,req,res)=>{await pass({pageId:p.id,force:true});res.json({success:true,pages:await overview()})}));
 app.post('/api/owner/pages/budget',owner,async(req,res)=>{await ready;
  const n=Math.floor(Number((req.body||{}).monthly_credits));
  if(!Number.isFinite(n)||n<0||n>1000000)return res.status(400).json({success:false,error:'A number of credits per month (0 – 1,000,000)'});
  await pool.query("INSERT INTO page_tracker_settings(key,value) VALUES('monthly_credits',$1::jsonb) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value",[JSON.stringify(n)]);
  res.json({success:true,credits:{used:await usedCredits(),limit:n,per_check:E.LIMITS.CREDITS_PER_CHECK}})});
 app.post('/api/owner/pages/settings',owner,async(req,res)=>{await ready;
  const x=require('../growth-measurement-reminders.cjs').parseEmails((req.body||{}).emails);
  if(x.invalid.length)return res.status(400).json({success:false,error:'Not an e-mail address: '+x.invalid.join(', ')});
  await pool.query("INSERT INTO page_tracker_settings(key,value) VALUES('notify_emails',$1::jsonb) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value",[JSON.stringify(x.emails)]);
  res.json({success:true,emails:x.emails})});
 // The automatic pass: every question once every other day, within the monthly budget; one e-mail with notable changes.
 async function pass({pageId=null,force=false}={}){
  if(!search)return {checked:0};
  const due=(await pool.query(`SELECT q.*,p.url,p.country,p.language,(SELECT MAX(checked_at) FROM page_tracker_results r WHERE r.question_id=q.id) AS last,
   (SELECT position FROM page_tracker_results r WHERE r.question_id=q.id AND r.status='OK' ORDER BY day DESC LIMIT 1) AS prev,
   (SELECT results FROM page_tracker_results r WHERE r.question_id=q.id AND r.status='OK' ORDER BY day DESC LIMIT 1) AS prev_results
   ,p.source FROM page_tracker_questions q JOIN page_tracker_pages p ON p.id=q.page_id WHERE q.active AND NOT p.paused AND ($1::bigint IS NULL OR p.id=$1) ORDER BY q.id`,[pageId])).rows;
  const t=now().getTime(),changes=[];let checked=0;
  for(const q of due){
   const last=q.last?Date.parse(q.last):0;
   if(last&&day(last)===day(t))continue;
   if(!force&&last&&t-last<E.LIMITS.EVERY_MS-3600000)continue;
   if(await usedCredits(isFree(q.source))+E.LIMITS.CREDITS_PER_CHECK>(isFree(q.source)?freeBudget:await budget()))continue;
   const r=await search({query:q.query,country:q.country,language:q.language});checked++;
   const p=await save(q,{url:q.url},r);
   if(r.status==='OK'&&q.last){const n=E.notable(q.prev,p.position);if(n)changes.push({url:q.url,query:q.query,country:q.country,from:q.prev,to:p.position,from_results:q.prev_results,to_results:p.results,what:n})}
  }
  if(changes.length&&sendMail){const to=((await pool.query("SELECT value FROM page_tracker_settings WHERE key='notify_emails'")).rows[0]||{}).value||[];
   if(to.length)await sendMail(Object.assign({to},changesMail(changes,appUrl,now()))).catch(()=>false)}
  return {checked,changes};
 }
 if(schedule){const iv=setInterval(()=>{ready.then(()=>pass()).catch(()=>{})},3600000);if(iv.unref)iv.unref()}
 return {pass,addPage,pageByUrl,countBySource};
}

// Pages per domain, one tab each (owner 2026-12-08: "anders wordt het een bende"): domains alphabetical, "www." is the
// same site, and the pages of a domain alphabetical by slug (the homepage first). Also shipped to the browser.
function groupPages(pages){
 var by={};
 (pages||[]).forEach(function(p){var u;try{u=new URL(p.url)}catch(e){u={hostname:'',pathname:String(p.url||'')}}
  var host=u.hostname.toLowerCase().replace(/^www\./,'');(by[host]=by[host]||[]).push({p:p,slug:decodeURIComponent(u.pathname).toLowerCase()})});
 return Object.keys(by).sort(function(a,b){return a.localeCompare(b)}).map(function(h){
  return {host:h,pages:by[h].sort(function(a,b){return a.slug.localeCompare(b.slug)||a.p.id-b.p.id}).map(function(x){return x.p})}});
}

// Client (served as a file: no inline script). All page data is set with textContent.
function client(mode){
 var app=document.getElementById('app'),share=mode==='share';
 function el(t,a,txt){var e=document.createElement(t);if(a)for(var k in a)e.setAttribute(k,a[k]);if(txt!=null)e.textContent=txt;return e}
 async function api(path,opt){var r=await fetch('/api/owner/pages'+path,Object.assign({credentials:'same-origin',headers:{'Content-Type':'application/json'}},opt||{}));var d=await r.json().catch(function(){return {}});if(!r.ok||!d.success)throw Error(d.error||'Failed');return d}
 var COL=['#818cf8','#34d399','#fbbf24','#f472b6','#38bdf8'];
 async function b64(f){var u=new Uint8Array(await f.arrayBuffer()),s='';for(var i=0;i<u.length;i+=32768)s+=String.fromCharCode.apply(null,u.subarray(i,i+32768));return btoa(s)}
 var DEPTH=30;// = E.LIMITS.DEPTH (the client is served as a file; a test keeps them equal)
 var pos=function(x){return x==null?'not in top '+DEPTH:'#'+x};
 // Labels stored before 2026-12-28 read the way they read now.
 var label=function(s){return String(s||'').replace(/^from the page: the main part of its H1$/,'your H1 phrase: no searches known').replace(/(^|\D)1 impressions\b/,'$11 impression')};
 function chart(p){
  var NS='http://www.w3.org/2000/svg',W=640,H=180,L=36,B=24,T=8,Rr=10;
  var days=[];p.questions.forEach(function(q){q.series.forEach(function(s){days.push(Date.parse(s.day))})});if(!days.length)return null;
  var t0=Math.min.apply(null,days),t1=Math.max(Date.now(),Math.max.apply(null,days)),X=function(t){return L+(t-t0)/Math.max(86400000,t1-t0)*(W-L-Rr)},Y=function(v){return T+(Math.min(v,DEPTH+3)-1)/(DEPTH+2)*(H-T-B)};
  var mk=function(n,a){var e=document.createElementNS(NS,n);for(var k in a)e.setAttribute(k,a[k]);return e};
  var svg=mk('svg',{viewBox:'0 0 '+W+' '+H,width:'100%',role:'img','aria-label':'Google position over time for '+p.url});
  [1,10,20,30].forEach(function(v){svg.appendChild(mk('line',{x1:L,x2:W-Rr,y1:Y(v),y2:Y(v),stroke:'#334155'}));var tx=mk('text',{x:L-6,y:Y(v)+4,'text-anchor':'end','font-size':'10',fill:'#94a3b8'});tx.textContent='#'+v;svg.appendChild(tx)});
  p.questions.forEach(function(q,i){var c=COL[i%COL.length],d='';var ok=q.series.filter(function(s){return s.status==='OK'});
   ok.forEach(function(s){if(s.position==null)return;d+=(d?'L':'M')+X(Date.parse(s.day)).toFixed(1)+' '+Y(s.position).toFixed(1)});
   if(d)svg.appendChild(mk('path',{d:d,fill:'none',stroke:c,'stroke-width':'2'}));
   ok.forEach(function(s){var miss=s.position==null,ci=mk('circle',{cx:X(Date.parse(s.day)),cy:miss?Y(DEPTH+3):Y(s.position),r:'3',fill:miss?'none':c,stroke:c});var tt=mk('title',{});tt.textContent=s.day+' · '+q.query+': '+pos(s.position);ci.appendChild(tt);svg.appendChild(ci)})});
  var a=mk('text',{x:L,y:H-6,'font-size':'10',fill:'#94a3b8'});a.textContent=new Date(t0).toISOString().slice(0,10);svg.appendChild(a);
  var z=mk('text',{x:W-Rr,y:H-6,'font-size':'10',fill:'#94a3b8','text-anchor':'end'});z.textContent=new Date(t1).toISOString().slice(0,10);svg.appendChild(z);
  return svg;
 }
 var tab=null;
 function render(d){
  app.textContent='';
  var f=el('div',{class:'card'});f.appendChild(el('h2',null,'Add a page'));
  f.appendChild(el('p',{class:d.serper?'muted':'pill'},d.serper?'Page tracker: '+d.credits.used+' of its own budget of '+d.credits.limit+' Serper credits used this month ('+d.credits.per_check+' per check, every question every other day; about '+(d.credits.per_check*15)+' per question per month). Your Serper balance itself is on serper.dev and is shared with the other tools.':'Serper.dev is not configured (SERPER_API_KEY in Railway).'));
  var bl=el('label',null,'Monthly budget of the page tracker (Serper credits)');var bi=el('input',{type:'number',min:'0',step:'100','aria-label':'Monthly budget in Serper credits'});bi.value=d.credits.limit;bl.appendChild(bi);f.appendChild(bl);
  var bb=el('button',{type:'button'},'Save budget'),bm=el('span',{class:'muted',role:'status'});bb.onclick=async function(){try{var x=await api('/budget',{method:'POST',body:JSON.stringify({monthly_credits:bi.value})});d.credits=x.credits;bm.textContent=' Saved: '+x.credits.limit+' credits per month'}catch(e){bm.textContent=' '+e.message}};f.appendChild(bb);f.appendChild(bm);
  var v={};[['url','https://nl.contentscale.site/rank-tracker/'],['country','nl'],['language','nl'],['gsc_property','optional, e.g. https://nl.contentscale.site/']].forEach(function(x){var l=el('label',null,x[0]==='gsc_property'?'Search Console property (optional: the real searches of the page)':x[0]);var i=el('input',{placeholder:x[1]});if(x[0]==='country'||x[0]==='language')i.value=x[1];v[x[0]]=i;l.appendChild(i);f.appendChild(l)});
  var fl=el('label',null,'Or the Search Console export (optional, ZIP): best filtered on this page — Performance → + New → Page → Exact URL → Export → Download CSV');var file=el('input',{type:'file',accept:'.zip,.csv'});fl.appendChild(file);f.appendChild(fl);
  var go=el('button',{type:'button'},'Track this page'),m=el('p',{class:'muted',role:'status'});
  go.onclick=async function(){go.disabled=true;m.textContent='Reading the page and asking Google…';try{var b={};for(var k in v)b[k]=v[k].value.trim();if(file.files[0]){b.gsc_export_base64=await b64(file.files[0]);b.gsc_export_name=file.files[0].name}var x=await api('',{method:'POST',body:JSON.stringify(b)});render(Object.assign(d,{pages:x.pages,focus:b.url}));if(x.gsc_note)alert(x.gsc_note)}catch(e){m.textContent=e.message}finally{go.disabled=false}};
  f.appendChild(go);f.appendChild(m);
  var el2=el('label',null,'E-mail for notable changes (10 places or more, or into/out of the top 10)');var ei=el('input',{'aria-label':'E-mail for notable changes'});ei.value=(d.emails||[]).join(', ');el2.appendChild(ei);f.appendChild(el2);
  var eb=el('button',{type:'button'},'Save e-mail'),em=el('span',{class:'muted',role:'status'});eb.onclick=async function(){try{var x=await api('/settings',{method:'POST',body:JSON.stringify({emails:ei.value})});em.textContent=' Saved: '+(x.emails.join(', ')||'no e-mail')}catch(e){em.textContent=' '+e.message}};f.appendChild(eb);f.appendChild(em);
  app.appendChild(f);
  if(!d.pages.length){app.appendChild(el('p',{class:'card muted'},'No pages yet.'));return}
  // One tab per domain; the chosen tab is kept for this browser.
  var groups=groupPages(d.pages),hosts=groups.map(function(g){return g.host});
  if(d.focus){try{var fh=new URL(d.focus).hostname.toLowerCase().replace(/^www\./,'');if(hosts.indexOf(fh)>=0)tab=fh}catch(e){}d.focus=null}
  if(hosts.indexOf(tab)<0){try{tab=localStorage.getItem('cs-page-tracker-tab')}catch(e){}}
  if(hosts.indexOf(tab)<0)tab=hosts[0];
  var bar=el('div',{role:'tablist','aria-label':'Domains',class:'tabs'}),panel=el('div',{role:'tabpanel'});
  groups.forEach(function(g){
   var b=el('button',{type:'button',role:'tab','aria-selected':String(g.host===tab),class:g.host===tab?'tab on':'tab'},g.host+' ('+g.pages.length+')');
   b.onclick=function(){tab=g.host;try{localStorage.setItem('cs-page-tracker-tab',tab)}catch(e){}render(d)};bar.appendChild(b)});
  app.appendChild(bar);
  groups.filter(function(g){return g.host===tab})[0].pages.forEach(function(p){panel.appendChild(card(p,d))});
  app.appendChild(panel);
 }
 function card(p,d){var c=el('div',{class:'card'});
   var h=el('h3');var a=el('a',{href:p.url,target:'_blank',rel:'noopener'},p.title||p.url);h.appendChild(a);c.appendChild(h);
   c.appendChild(el('p',{class:'muted'},p.url+' · '+p.country+' · '+p.language+(p.gsc_property?' · Search Console '+p.gsc_property:'')+' · since '+String(p.created_at).slice(0,10)+(!share&&p.source?(/^plugin:/.test(p.source)?' · added by a free plugin site':' · added from a connected WordPress site'):'')));
   if(p.gsc_export&&p.gsc_export.page){var gx=p.gsc_export.page;c.appendChild(el('p',{class:'muted'},'Search Console export ('+String(p.gsc_export.uploaded_at).slice(0,10)+'): '+gx.impressions+' impressions, '+gx.clicks+' clicks, average position '+(gx.position==null?'—':gx.position)+' (all searches of the page, the period of the export).'))}
   var t=el('table'),hr=el('tr');(share?['','Search','Where it comes from','Now','Change','Higher page of your site']:['','Search','Where it comes from','Now','Change','Higher page of your site','']).forEach(function(x){hr.appendChild(el('th',null,x))});t.appendChild(hr);
   p.questions.forEach(function(q,i){var r=el('tr');var sw=el('td');sw.appendChild(el('span',{style:'display:inline-block;width:10px;height:10px;border-radius:50%;background:'+COL[i%COL.length]}));r.appendChild(sw);
    r.appendChild(el('td',null,q.query));r.appendChild(el('td',{class:'muted'},label(q.source)));
    r.appendChild(el('td',null,q.now?(q.now.position==null&&q.now.results!=null&&q.now.results<DEPTH?'not in first '+q.now.results:pos(q.now.position)):'first check follows'));
    var ch='—',cls='';if(q.now&&q.before){var a1=q.before.position==null?101:q.before.position,b1=q.now.position==null?101:q.now.position;if(a1!==b1){ch=(b1<a1?'▲ ':'▼ ')+Math.abs(a1-b1);cls=b1<a1?'up':'down'}else ch='='}
    r.appendChild(el('td',{class:cls},ch));
    r.appendChild(el('td',{class:'muted'},q.now&&q.now.site_url?'another page of the site ranks higher: #'+q.now.site_position+' '+q.now.site_url:''));
    if(!share){var td=el('td'),rm=el('button',{type:'button','aria-label':'Stop tracking '+q.query},'×');rm.onclick=async function(){try{var x=await api('/'+p.id+'/questions/'+q.id+'/remove',{method:'POST',body:'{}'});render(Object.assign(d,{pages:x.pages}))}catch(e){alert(e.message)}};td.appendChild(rm);r.appendChild(td)}
    t.appendChild(r)});
   c.appendChild(t);
   var g=chart(p);if(g){c.appendChild(el('p',{class:'muted'},'Higher in the chart is better; a hollow dot at the bottom: not in the top '+DEPTH+'.'));c.appendChild(g)}
   if(share)return c;
   var row=el('div',{class:'row'});var ai=el('input',{placeholder:'add a question','aria-label':'Add a question for '+p.url});var ab=el('button',{type:'button'},'Add question');
   ab.onclick=async function(){try{var x=await api('/'+p.id+'/questions',{method:'POST',body:JSON.stringify({query:ai.value})});render(Object.assign(d,{pages:x.pages}))}catch(e){alert(e.message)}};
   var rn=el('button',{type:'button'},'Check now');rn.onclick=async function(){rn.disabled=true;try{var x=await api('/'+p.id+'/run',{method:'POST',body:'{}'});render(Object.assign(d,{pages:x.pages}))}catch(e){alert(e.message);rn.disabled=false}};
   var del=el('button',{type:'button'},'Stop tracking this page');del.onclick=async function(){if(!confirm('Stop tracking '+p.url+' and delete its positions?'))return;try{var x=await api('/'+p.id+'/delete',{method:'POST',body:'{}'});render(Object.assign(d,{pages:x.pages}))}catch(e){alert(e.message)}};
   row.appendChild(ai);row.appendChild(ab);row.appendChild(rn);row.appendChild(del);c.appendChild(row);
   var gr=el('div',{class:'row'}),gf=el('input',{type:'file',accept:'.zip,.csv','aria-label':'Search Console export for '+p.url}),gb=el('button',{type:'button'},'Add Search Console export'),gm=el('span',{class:'muted',role:'status'});
   gb.onclick=async function(){if(!gf.files[0]){gm.textContent='Choose the export (ZIP) first';return}gb.disabled=true;gm.textContent='Reading the export…';
    try{var x=await api('/'+p.id+'/gsc-export',{method:'POST',body:JSON.stringify({file_base64:await b64(gf.files[0]),name:gf.files[0].name})});render(Object.assign(d,{pages:x.pages}));
     alert(x.added.length?'Added: '+x.added.join(', '):(x.matched?'The matching questions are already tracked (or the limit of 5 is reached).':'No question in the export matches the words of this page.'))}catch(e){gm.textContent=e.message;gb.disabled=false}};
   gr.appendChild(gf);gr.appendChild(gb);gr.appendChild(gm);c.appendChild(gr);
   // Share link: a read-only view of this page for others.
   var sr=el('div',{class:'row'});
   if(p.share_url){var si=el('input',{readonly:'readonly','aria-label':'Share link for '+p.url});si.value=p.share_url;sr.appendChild(si);
    var cp=el('button',{type:'button'},'Copy link');cp.onclick=function(){si.select();try{navigator.clipboard.writeText(si.value)}catch(e){document.execCommand('copy')}cp.textContent='Copied'};sr.appendChild(cp);
    var us=el('button',{type:'button'},'Stop sharing');us.onclick=async function(){try{var x=await api('/'+p.id+'/unshare',{method:'POST',body:'{}'});render(Object.assign(d,{pages:x.pages}))}catch(e){alert(e.message)}};sr.appendChild(us)}
   else{var sh=el('button',{type:'button'},'Share this page (read-only link)');sh.onclick=async function(){try{var x=await api('/'+p.id+'/share',{method:'POST',body:'{}'});render(Object.assign(d,{pages:x.pages}))}catch(e){alert(e.message)}};sr.appendChild(sh)}
   c.appendChild(sr);
   return c;
 }
 if(share){
  var tk=location.pathname.split('/').pop();
  fetch('/api/share/page/'+encodeURIComponent(tk)).then(function(r){return r.json()}).then(function(x){app.textContent='';if(!x.success){app.appendChild(el('p',{class:'card'},x.error||'Not found'));return}
   app.appendChild(card(x.page,null))}).catch(function(){app.textContent='Could not load this page.'});
 }else api('').then(render).catch(function(e){app.textContent=e.message});
}
module.exports={registerPageTracker,ensure,client,groupPages,changesMail};
