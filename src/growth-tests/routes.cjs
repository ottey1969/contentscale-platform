'use strict';
// Test log (owner only): /owner/tests and /api/owner/tests. See rules.cjs for the measurement rules.
const R=require('./rules.cjs');
const {checkAiOverview}=require('./aio.cjs');
const {linkLive}=require('../growth-free/no-rewrite.cjs');
const {fetchPublicGrowthHtml}=require('../growth-public-html-reader.cjs');
const {ownerSessionValid,adminKeyOf}=require('../owner-session.cjs');
const gsc=require('../wp-connect-gsc.cjs');

async function ensure(pool){
 await pool.query(`CREATE TABLE IF NOT EXISTS growth_tests(id BIGSERIAL PRIMARY KEY,type TEXT NOT NULL,name TEXT NOT NULL,cluster TEXT,
  country TEXT NOT NULL,language TEXT NOT NULL,device TEXT NOT NULL,gsc_property TEXT,status TEXT NOT NULL DEFAULT 'RUNNING',
  started_at TIMESTAMPTZ NOT NULL,change_published_at TIMESTAMPTZ,change_live_at TIMESTAMPTZ,guard_broken JSONB,verification JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
 await pool.query(`CREATE TABLE IF NOT EXISTS growth_test_pages(id BIGSERIAL PRIMARY KEY,test_id BIGINT NOT NULL REFERENCES growth_tests(id),
  url TEXT NOT NULL,role TEXT NOT NULL,query TEXT NOT NULL,sources JSONB NOT NULL DEFAULT '[]'::jsonb,core_before TEXT,core_after TEXT,
  fingerprint JSONB NOT NULL,gsc JSONB)`);
 await pool.query(`CREATE TABLE IF NOT EXISTS growth_test_checks(id BIGSERIAL PRIMARY KEY,test_id BIGINT NOT NULL REFERENCES growth_tests(id),
  page_id BIGINT NOT NULL REFERENCES growth_test_pages(id),phase TEXT NOT NULL,checked_at TIMESTAMPTZ NOT NULL,status TEXT NOT NULL,
  aio_present BOOLEAN,cited_exact BOOLEAN,cited_domain_other_page BOOLEAN,refs JSONB,error TEXT)`);
 await pool.query(`CREATE TABLE IF NOT EXISTS growth_test_guards(id BIGSERIAL PRIMARY KEY,test_id BIGINT NOT NULL REFERENCES growth_tests(id),
  page_id BIGINT NOT NULL REFERENCES growth_test_pages(id),checked_at TIMESTAMPTZ NOT NULL,ok BOOLEAN,changed JSONB,status TEXT NOT NULL)`);
 await pool.query('CREATE INDEX IF NOT EXISTS growth_test_checks_test ON growth_test_checks(test_id,page_id,checked_at DESC)');
}

const RETRY_FAILED_MS=6*3600000;
const readable=r=>r&&r.status===200&&!r.truncated&&r.html;

// One pass over a test: verify the change (once published), check frozen parts, and run the AI Overview checks that are
// due. Bounded per call; a check that fails is stored as FAILED, never as "no AI Overview".
async function runTest(pool,test,{now=new Date(),readHtml=fetchPublicGrowthHtml,aio=checkAiOverview,budget={left:30}}={}){
 const pages=(await pool.query('SELECT * FROM growth_test_pages WHERE test_id=$1 ORDER BY id',[test.id])).rows;
 const reads=new Map();const read=async url=>{if(!reads.has(url))reads.set(url,await readHtml(url,{redirects:0,limit:1500000}).catch(()=>null));return reads.get(url)};
 // 1. Verification of the change (the first fully successful attempt dates it).
 if(test.change_published_at&&!test.change_live_at){
  const detail=[];let ok=true;
  for(const p of pages.filter(x=>x.role==='TREATED')){
   const r=await read(p.url);if(!readable(r)){ok=false;detail.push({url:p.url,issue:'page could not be read'});continue}
   const fp=R.fingerprint(r.html,p.url);
   const changed=R.changedParts(p.fingerprint,fp,R.FROZEN[test.type].TREATED);
   if(changed.length){ok=false;detail.push({url:p.url,issue:'changed: '+changed.join(', ')})}
   if(test.type==='INCOMING_LINKS')for(const s of p.sources){
    const l=await linkLive({source:s,target:p.url,readHtml});
    if(l.live!==true){ok=false;detail.push({url:s,issue:l.live===null?'source page could not be read':'no link to '+p.url+' yet'})}
   }else{
    const c=R.coreAnswerLive(r.html,{before:p.core_before,after:p.core_after});
    if(!c.after_found){ok=false;detail.push({url:p.url,issue:'new core answer not found on the page'})}
    if(!c.before_gone){ok=false;detail.push({url:p.url,issue:'old core answer still on the page'})}
   }
  }
  const verification={attempted_at:now.toISOString(),ok,detail};
  const set=ok?',change_live_at=$3':'';
  test=(await pool.query('UPDATE growth_tests SET verification=$2'+set+' WHERE id=$1 RETURNING *',ok?[test.id,verification,now]:[test.id,verification])).rows[0];
 }
 // 2. Frozen parts, twice a week per page. The first change is kept; the outcome becomes "undecided".
 for(const p of pages){
  const last=(await pool.query('SELECT checked_at FROM growth_test_guards WHERE page_id=$1 ORDER BY checked_at DESC LIMIT 1',[p.id])).rows[0];
  if(last&&now-new Date(last.checked_at)<R.RULES.CHECK_EVERY_DAYS*R.DAY)continue;
  const r=await read(p.url);
  if(!readable(r)){await pool.query('INSERT INTO growth_test_guards(test_id,page_id,checked_at,ok,changed,status) VALUES($1,$2,$3,NULL,NULL,$4)',[test.id,p.id,now,'UNREADABLE']);continue}
  const changed=R.changedParts(p.fingerprint,R.fingerprint(r.html,p.url),R.FROZEN[test.type][p.role]);
  await pool.query('INSERT INTO growth_test_guards(test_id,page_id,checked_at,ok,changed,status) VALUES($1,$2,$3,$4,$5,$6)',[test.id,p.id,now,!changed.length,JSON.stringify(changed),'CHECKED']);
  if(changed.length&&!test.guard_broken)
   test=(await pool.query('UPDATE growth_tests SET guard_broken=$2 WHERE id=$1 RETURNING *',[test.id,{url:p.url,role:p.role,parts:changed,at:now.toISOString()}])).rows[0];
 }
 // 3. AI Overview checks that are due (only in the baseline or follow-up; nothing between them).
 const phase=R.phaseOf(now.toISOString(),test);
 if(phase!=='GAP')for(const p of pages){
  if(budget.left<=0)break;
  // Due twice a week from the last valid check; a failed check is retried after 6 hours (it stays counted as failed).
  const last=(await pool.query(`SELECT MAX(checked_at) FILTER (WHERE status='OK') AS ok,MAX(checked_at) AS any FROM growth_test_checks WHERE page_id=$1`,[p.id])).rows[0];
  if(last.ok&&now-new Date(last.ok)<R.RULES.CHECK_EVERY_DAYS*R.DAY)continue;
  if(last.any&&now-new Date(last.any)<RETRY_FAILED_MS)continue;
  budget.left--;
  const r=await aio({query:p.query,country:test.country,language:test.language,device:test.device});
  const cited=r.status==='OK'&&r.aio_present?R.citation(r.references,p.url):{cited_exact:null,cited_domain_other_page:null};
  await pool.query(`INSERT INTO growth_test_checks(test_id,page_id,phase,checked_at,status,aio_present,cited_exact,cited_domain_other_page,refs,error)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,[test.id,p.id,phase,now,r.status,r.status==='OK'?r.aio_present:null,cited.cited_exact,cited.cited_domain_other_page,
   JSON.stringify(r.references||[]),r.error||null]);
 }
 if(test.change_live_at&&now.getTime()>=Date.parse(test.change_live_at)+R.RULES.FOLLOW_UP_DAYS*R.DAY&&test.status!=='DONE')
  test=(await pool.query("UPDATE growth_tests SET status='DONE' WHERE id=$1 RETURNING *",[test.id])).rows[0];
 return test;
}

async function summary(pool,test,now=new Date()){
 const pages=(await pool.query('SELECT id,url,role,query,sources,core_before,core_after,gsc FROM growth_test_pages WHERE test_id=$1 ORDER BY id',[test.id])).rows;
 const checks=(await pool.query('SELECT page_id,phase,checked_at,status,aio_present,cited_exact,cited_domain_other_page,error FROM growth_test_checks WHERE test_id=$1 ORDER BY checked_at',[test.id])).rows;
 const c=R.counts(checks,pages);
 return {test:{id:test.id,type:test.type,name:test.name,cluster:test.cluster,country:test.country,language:test.language,device:test.device,
  gsc_property:test.gsc_property,status:test.status,started_at:test.started_at,change_published_at:test.change_published_at,change_live_at:test.change_live_at,verification:test.verification},
  pages,counts:c,execution:R.execution(test),outcome:R.outcome(test,c,now),rules:R.RULES,checks};
}

const PAGE=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>ContentScale — Test log</title><style>
body{margin:0;background:#0f172a;color:#e2e8f0;font:15px/1.5 system-ui,-apple-system,Segoe UI,sans-serif}main{max-width:1100px;margin:auto;padding:28px 20px}
h1{margin:0 0 4px}a{color:#a5b4fc}.muted{color:#94a3b8;font-size:14px}.card{background:#1e293b;border:1px solid #334155;border-radius:12px;padding:16px;margin:14px 0}
table{border-collapse:collapse;width:100%;font-size:14px}th,td{border-bottom:1px solid #334155;padding:6px 8px;text-align:left;vertical-align:top}
input,select,textarea{width:100%;box-sizing:border-box;padding:8px;border-radius:8px;border:1px solid #475569;background:#0f172a;color:#fff;font:inherit}
label{display:block;margin:8px 0}button{background:#4338ca;color:#fff;border:0;padding:9px 13px;border-radius:8px;font-weight:700;cursor:pointer;margin:4px 6px 4px 0}
.row{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px}.pill{display:inline-block;border-radius:999px;padding:2px 10px;font-size:12px;font-weight:700;background:#334155}
.ok{background:#065f46}.warn{background:#92400e}.bad{background:#7f1d1d}pre{white-space:pre-wrap;font-size:13px}
</style></head><body><main><h1>Test log</h1><p class="muted">Two test types, one log. Execution and outcome are separate. AI Overviews: 14-day baseline before the change, 42-day follow-up after it was verified live, twice a week, with fixed country, language and device. An outcome is association, never proof.</p>
<div id="app" class="muted">Loading…</div></main><script src="/owner/tests.js"></script></body></html>`;

// Client (served as a file: no inline script). All page data is set with textContent.
function client(){
 var app=document.getElementById('app');
 function el(t,a,txt){var e=document.createElement(t);if(a)for(var k in a)e.setAttribute(k,a[k]);if(txt!=null)e.textContent=txt;return e}
 async function api(path,opt){var r=await fetch('/api/owner/tests'+path,Object.assign({credentials:'same-origin',headers:{'Content-Type':'application/json'}},opt||{}));var d=await r.json().catch(function(){return {}});if(!r.ok||!d.success)throw Error((d.issues||[d.error||'Failed']).join('; '));return d}
 var pct=function(a,b){return b?Math.round(a/b*100)+'%':'—'};
 function countsTable(c){var t=el('table');var h=el('tr');['Group','Phase','Checks','Failed','Valid','AI Overviews / valid','Exact page cited / AI Overviews','Other page of the site cited'].forEach(function(x){h.appendChild(el('th',null,x))});t.appendChild(h);
  [['TREATED','Test pages'],['CONTROL','Comparison pages']].forEach(function(g){[['BASELINE','Baseline'],['FOLLOW_UP','Follow-up']].forEach(function(p){var x=c[g[0]][p[0]],r=el('tr');
   [g[1],p[1],x.checks,x.failed,x.valid,x.overviews+' of '+x.valid+' ('+pct(x.overviews,x.valid)+')',x.cited_exact+' of '+x.overviews+' ('+pct(x.cited_exact,x.overviews)+')',x.cited_domain_other_page].forEach(function(v){r.appendChild(el('td',null,String(v)))});t.appendChild(r)})});return t}
 async function detail(id){
  var d=await api('/'+id),s=d,box=el('div');
  var head=el('div',{class:'card'});head.appendChild(el('h2',null,s.test.name+' · '+(s.test.type==='INCOMING_LINKS'?'Incoming links':'Microsemantics')));
  head.appendChild(el('p',{class:'muted'},'Country '+s.test.country+' · language '+s.test.language+' · '+s.test.device+(s.test.cluster?' · cluster '+s.test.cluster:'')+' · started '+String(s.test.started_at).slice(0,10)));
  var ex=s.execution,exs={BASELINE_RUNNING:['Baseline running','warn'],CHANGE_NOT_VERIFIED_YET:['Change published, not verified yet','warn'],CHANGE_VERIFIED:['Change verified live '+String(ex.at||'').slice(0,10),'ok'],FROZEN_PART_CHANGED:['A frozen part changed','bad']}[ex.state];
  var p1=el('p');p1.appendChild(el('strong',null,'Execution: '));p1.appendChild(el('span',{class:'pill '+exs[1]},exs[0]));head.appendChild(p1);
  var o=s.outcome,p2=el('p');p2.appendChild(el('strong',null,'Outcome: '));p2.appendChild(el('span',{class:'pill'},o.result.replace(/_/g,' ').toLowerCase()));p2.appendChild(el('span',{class:'muted'},' '+o.reason+(o.difference_in_citation_share!=null?' ('+Math.round(o.difference_in_citation_share*100)+' points)':'')));head.appendChild(p2);
  if(s.test.verification){head.appendChild(el('p',{class:'muted'},'Last verification '+String(s.test.verification.attempted_at).slice(0,16).replace('T',' ')+': '+(s.test.verification.ok?'everything live':s.test.verification.detail.map(function(x){return x.url+' — '+x.issue}).join(' · '))))}
  var b=el('div');[['Run due checks now','/run'],['Change is published: verify it','/published'],['Read Search Console (28 days before/after)','/gsc']].forEach(function(a){var x=el('button',{type:'button'},a[0]);x.onclick=async function(){x.disabled=true;try{await api('/'+id+a[1],{method:'POST',body:'{}'});show(id)}catch(e){alert(e.message)}finally{x.disabled=false}};b.appendChild(x)});head.appendChild(b);
  box.appendChild(head);
  var c=el('div',{class:'card'});c.appendChild(el('h3',null,'AI Overviews (two denominators)'));c.appendChild(countsTable(s.counts));box.appendChild(c);
  var pg=el('div',{class:'card'});pg.appendChild(el('h3',null,'Pages and questions'));var t=el('table');var h=el('tr');['Role','Page','Question','Search Console (page, 28 days before → after)'].forEach(function(x){h.appendChild(el('th',null,x))});t.appendChild(h);
  s.pages.forEach(function(p){var r=el('tr');r.appendChild(el('td',null,p.role==='TREATED'?'Test':'Comparison'));r.appendChild(el('td',null,p.url));r.appendChild(el('td',null,p.query));
   var g=p.gsc||{},f=function(x){return x&&x.page?x.page.clicks+' clicks · '+x.page.impressions+' impr. · pos '+(x.page.position==null?'—':x.page.position):x?'no data':'not final yet'};
   r.appendChild(el('td',null,f(g.before)+' → '+f(g.after)));t.appendChild(r)});pg.appendChild(t);box.appendChild(pg);
  return box;
 }
 async function show(id){app.textContent='Loading…';try{app.textContent='';app.appendChild(await detail(id));var back=el('a',{href:'/owner/tests'},'← All tests');app.insertBefore(back,app.firstChild)}catch(e){app.textContent=e.message}}
 async function list(){
  var d=await api('');app.textContent='';
  var c=el('div',{class:'card'});c.appendChild(el('h2',null,'Tests'));
  if(!d.tests.length)c.appendChild(el('p',{class:'muted'},'No tests yet.'));
  d.tests.forEach(function(t){var a=el('a',{href:'#'+t.id},t.name+' · '+(t.type==='INCOMING_LINKS'?'incoming links':'microsemantics')+' · '+t.status.toLowerCase());a.onclick=function(e){e.preventDefault();location.hash=t.id;show(t.id)};var p=el('p');p.appendChild(a);c.appendChild(p)});
  app.appendChild(c);
  var f=el('div',{class:'card'});f.appendChild(el('h2',null,'New test'));
  f.appendChild(el('p',{class:'muted'},'One question per page. Choose comparison pages before publishing: same search intent, page type and starting position. Pages as JSON: [{"url":…,"role":"TREATED"|"CONTROL","query":…,"sources":[…] (incoming links: the pages that will link),"core_before":…,"core_after":… (microsemantics)}]'));
  var fields=[['type','select',['INCOMING_LINKS','MICROSEMANTICS']],['name','input'],['cluster','input'],['country','input'],['language','input'],['device','select',['mobile','desktop']],['gsc_property','input'],['pages','textarea']];
  var vals={};fields.forEach(function(x){var l=el('label',null,x[0]);var i=x[1]==='select'?el('select'):el(x[1]);if(x[2])x[2].forEach(function(o){i.appendChild(el('option',{value:o},o))});if(x[0]==='pages')i.rows=8;vals[x[0]]=i;l.appendChild(i);f.appendChild(l)});
  var go=el('button',{type:'button'},'Create test (reads every page now: the starting fingerprint)'),msg=el('p',{class:'muted',role:'status'});
  go.onclick=async function(){go.disabled=true;msg.textContent='Reading pages…';try{var body={};for(var k in vals)body[k]=vals[k].value;body.pages=JSON.parse(body.pages||'[]');var r=await api('',{method:'POST',body:JSON.stringify(body)});location.hash=r.id;show(r.id)}catch(e){msg.textContent=e.message}finally{go.disabled=false}};
  f.appendChild(go);f.appendChild(msg);app.appendChild(f);
 }
 if(/^#\d+$/.test(location.hash))show(location.hash.slice(1));else list().catch(function(e){app.textContent=e.message});
}

function registerGrowthTests(app,pool,{adminKey=adminKeyOf(process.env),readHtml=fetchPublicGrowthHtml,aio=checkAiOverview,
 gscTokenProvider=()=>require('../tracker-growth-gsc-direct.cjs').gscToken(),gscReader,now=()=>new Date(),schedule=true}={}){
 const headers=res=>res.set('Cache-Control','private, no-store').set('X-Robots-Tag','noindex').set('Referrer-Policy','no-referrer').set('Content-Security-Policy',"frame-ancestors 'none'");
 const owner=(req,res,next)=>{headers(res);if(!ownerSessionValid(req,adminKey))return res.status(404).json({success:false,error:'Not found'});next()};
 const ready=ensure(pool).catch(()=>{});
 const load=async(id)=>(await pool.query('SELECT * FROM growth_tests WHERE id=$1',[id])).rows[0];
 app.get('/owner/tests',(req,res)=>{headers(res);if(!ownerSessionValid(req,adminKey))return res.redirect('/owner');res.type('html').send(PAGE)});
 app.get('/owner/tests.js',(req,res)=>{headers(res);if(!ownerSessionValid(req,adminKey))return res.status(404).end();res.type('js').send('('+client.toString()+')()')});
 app.get('/api/owner/tests',owner,async(req,res)=>{await ready;
  const rows=(await pool.query('SELECT id,type,name,status,started_at,change_live_at FROM growth_tests ORDER BY id DESC LIMIT 100')).rows;res.json({success:true,tests:rows})});
 app.post('/api/owner/tests',owner,async(req,res)=>{await ready;
  const body=req.body||{},issues=R.validateTest(body);
  if(!issues.length&&body.gsc_property&&!gsc.propertyForSite(body.gsc_property,new URL(body.pages[0].url).origin))issues.push('gsc_property: not a property of this site');
  if(issues.length)return res.status(400).json({success:false,issues});
  const prints=[];
  for(const p of body.pages){const r=await readHtml(p.url,{redirects:0,limit:1500000}).catch(()=>null);
   if(!readable(r))return res.status(422).json({success:false,issues:['page could not be read completely: '+p.url]});prints.push(R.fingerprint(r.html,p.url))}
  const t=(await pool.query(`INSERT INTO growth_tests(type,name,cluster,country,language,device,gsc_property,started_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
   [body.type,String(body.name).trim().slice(0,160),String(body.cluster||'').trim().slice(0,160)||null,body.country,body.language,body.device,body.gsc_property||null,now()])).rows[0];
  for(let i=0;i<body.pages.length;i++){const p=body.pages[i];
   await pool.query('INSERT INTO growth_test_pages(test_id,url,role,query,sources,core_before,core_after,fingerprint) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
    [t.id,p.url,p.role,String(p.query).trim().slice(0,300),JSON.stringify(p.role==='TREATED'?(p.sources||[]):[]),p.core_before||null,p.core_after||null,JSON.stringify(prints[i])])}
  res.json({success:true,id:Number(t.id)});
 });
 const byId=fn=>[owner,async(req,res)=>{await ready;const t=await load(Number(req.params.id));if(!t)return res.status(404).json({success:false,error:'Not found'});
  try{await fn(t,req,res)}catch(e){res.status(503).json({success:false,error:'Temporarily unavailable'})}}];
 app.get('/api/owner/tests/:id',...byId(async(t,req,res)=>res.json({success:true,...await summary(pool,t,now())})));
 app.post('/api/owner/tests/:id/run',...byId(async(t,req,res)=>{const x=await runTest(pool,t,{now:now(),readHtml,aio});res.json({success:true,...await summary(pool,x,now())})}));
 app.post('/api/owner/tests/:id/published',...byId(async(t,req,res)=>{
  if(!t.change_published_at)t=(await pool.query('UPDATE growth_tests SET change_published_at=$2 WHERE id=$1 RETURNING *',[t.id,now()])).rows[0];
  const x=await runTest(pool,t,{now:now(),readHtml,aio});res.json({success:true,...await summary(pool,x,now())})}));
 app.post('/api/owner/tests/:id/gsc',...byId(async(t,req,res)=>{
  if(!t.change_live_at)return res.status(409).json({success:false,error:'The change is not verified live yet'});
  if(!t.gsc_property)return res.status(409).json({success:false,error:'No Search Console property for this test'});
  const token=await gscTokenProvider().catch(()=>null);if(!token)return res.status(503).json({success:false,error:'Search Console is not configured'});
  const pages=(await pool.query('SELECT * FROM growth_test_pages WHERE test_id=$1',[t.id])).rows;
  for(const p of pages){const m=await gsc.measureLink({measurement:p.gsc,appliedAt:t.change_live_at,property:t.gsc_property,pageUrl:p.url,query:p.query,token,now:now(),reader:gscReader});
   await pool.query('UPDATE growth_test_pages SET gsc=$2 WHERE id=$1',[p.id,JSON.stringify(m)])}
  res.json({success:true,...await summary(pool,t,now())})}));
 // Twice a week per page, from the server itself (hourly pass, bounded).
 if(schedule){const tick=async()=>{try{await ready;const due=(await pool.query("SELECT * FROM growth_tests WHERE status<>'DONE' ORDER BY id")).rows;const budget={left:30};
  for(const t of due)await runTest(pool,t,{now:now(),readHtml,aio,budget})}catch{}};const iv=setInterval(tick,3600000);if(iv.unref)iv.unref()}
}
module.exports={registerGrowthTests,runTest,summary,ensure,client};
