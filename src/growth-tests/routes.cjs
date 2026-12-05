'use strict';
// Test log (owner only): /owner/tests and /api/owner/tests. See rules.cjs for the measurement rules.
const R=require('./rules.cjs');
const {checkAiOverview}=require('./aio.cjs');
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
 // Repair (owner 2026-12-05): planned slots with attempts, the four AI Overview states, the starting situation and the
 // change watched before publication and during the follow-up. The tables were created empty by the first version.
 for(const sql of [
  'ALTER TABLE growth_tests ADD COLUMN IF NOT EXISTS early_change JSONB','ALTER TABLE growth_tests ADD COLUMN IF NOT EXISTS change_reverted JSONB',
  'ALTER TABLE growth_test_pages ADD COLUMN IF NOT EXISTS baseline JSONB',
  'ALTER TABLE growth_test_checks ADD COLUMN IF NOT EXISTS slot INT','ALTER TABLE growth_test_checks ADD COLUMN IF NOT EXISTS attempt INT',
  'ALTER TABLE growth_test_checks ADD COLUMN IF NOT EXISTS aio_state TEXT','ALTER TABLE growth_test_checks ADD COLUMN IF NOT EXISTS cited_site BOOLEAN',
  'ALTER TABLE growth_test_checks ADD COLUMN IF NOT EXISTS provider JSONB','ALTER TABLE growth_test_checks ADD COLUMN IF NOT EXISTS token_status TEXT',
  'ALTER TABLE growth_test_guards ADD COLUMN IF NOT EXISTS phase TEXT','ALTER TABLE growth_test_guards ADD COLUMN IF NOT EXISTS slot INT',
  'CREATE UNIQUE INDEX IF NOT EXISTS growth_test_checks_slot ON growth_test_checks(page_id,phase,slot,attempt)',
  'CREATE UNIQUE INDEX IF NOT EXISTS growth_test_guards_slot ON growth_test_guards(page_id,phase,slot)',
  'CREATE INDEX IF NOT EXISTS growth_test_checks_test ON growth_test_checks(test_id,page_id,checked_at DESC)'])await pool.query(sql);
}

const readable=r=>r&&r.status===200&&!r.truncated&&r.html;
const LOCK=77011;
const answerOf=type=>type==='MICROSEMANTICS';

// The state of the change itself on a test page: incoming links (per linking page: true, false, or null = unreadable)
// or the agreed core answers.
async function changeState(test,page,html,read){
 if(page.role!=='TREATED')return null;
 if(test.type==='INCOMING_LINKS'){const sources={};
  for(const s of page.sources||[]){const r=await read(s);sources[s]=readable(r)?R.linksTo(r.html,s,page.url):null}
  return {sources};}
 return {core:R.coreAnswerState(html,{before:page.core_before,after:page.core_after})};
}
const changeIn=(st,page)=>{if(!st)return null;
 if(st.sources){const s=Object.entries(st.sources).find(([,v])=>v===true);return s?{url:s[0],what:'a link to '+page.url}:null}
 return st.core.after_found?{url:page.url,what:'the new core answer'}:null};
const changeGone=(st,page)=>{if(!st)return null;
 if(st.sources){const s=Object.entries(st.sources).find(([,v])=>v===false);return s?{url:s[0],what:'the link to '+page.url+' is gone'}:null}
 return !st.core.after_found?{url:page.url,what:'the new core answer is gone'}:st.core.before_found?{url:page.url,what:'the old core answer is back'}:null};
const unknownIn=st=>!!st&&!!st.sources&&Object.values(st.sources).some(v=>v===null);

// One pass over a test, under a per-test lock (the hourly timer and the owner's buttons never run it twice at once):
// verify the change once published, read the frozen parts and the change itself once per slot, and run the AI Overview
// checks of the current slot. A failed check is retried inside its slot (at most 3 attempts) and counted once.
async function runTest(pool,test,{now=new Date(),readHtml=fetchPublicGrowthHtml,aio=checkAiOverview,budget={left:30}}={}){
 const client=await pool.connect();let locked=false;
 try{
  locked=(await client.query('SELECT pg_try_advisory_lock($1::int,$2::int) AS ok',[LOCK,Number(test.id)])).rows[0].ok;
  if(!locked)return (await client.query('SELECT * FROM growth_tests WHERE id=$1',[test.id])).rows[0];
  test=(await client.query('SELECT * FROM growth_tests WHERE id=$1',[test.id])).rows[0];
  const pages=(await client.query('SELECT * FROM growth_test_pages WHERE test_id=$1 ORDER BY id',[test.id])).rows;
  const reads=new Map();const read=async url=>{if(!reads.has(url))reads.set(url,await readHtml(url,{redirects:0,limit:1500000}).catch(()=>null));return reads.get(url)};
  const t=now.getTime();
  // 1. Verification of the change (the first fully successful attempt dates it; it is never overwritten).
  if(test.change_published_at&&!test.change_live_at){
   const detail=[];let ok=true;
   for(const p of pages.filter(x=>x.role==='TREATED')){
    const r=await read(p.url);if(!readable(r)){ok=false;detail.push({url:p.url,issue:'page could not be read'});continue}
    const changed=R.changedParts(p.fingerprint,R.guardPrint(r.html,p,test.type),R.FROZEN[test.type].TREATED);
    if(changed.length){ok=false;detail.push({url:p.url,issue:'changed: '+changed.map(x=>R.PART_LABEL[x]).join(', ')})}
    const st=await changeState(test,p,r.html,read);
    if(st.sources)for(const [s,v] of Object.entries(st.sources)){if(v!==true){ok=false;detail.push({url:s,issue:v===null?'linking page could not be read':'no link to '+p.url+' yet'})}}
    else{if(!st.core.after_found){ok=false;detail.push({url:p.url,issue:'new core answer not found on the page'})}
     if(st.core.before_found){ok=false;detail.push({url:p.url,issue:'old core answer still on the page'})}}
   }
   const verification={attempted_at:now.toISOString(),ok,detail};
   const done=ok&&(await client.query('UPDATE growth_tests SET verification=$2,change_live_at=$3 WHERE id=$1 AND change_live_at IS NULL RETURNING id',[test.id,verification,now])).rows.length;
   if(!done)await client.query('UPDATE growth_tests SET verification=$2 WHERE id=$1 AND change_live_at IS NULL',[test.id,verification]);
   test=(await client.query('SELECT * FROM growth_tests WHERE id=$1',[test.id])).rows[0];
  }
  const pos=R.slotAt(t,test);
  // 2. Frozen parts and the change itself, once per slot (outside the two phases: once per 3.5 days from the start).
  if(pos.phase!=='DONE'){
   const gslot=pos.slot!==undefined?pos.slot:Math.floor((t-Date.parse(test.started_at))/R.STEP);
   for(const p of pages){
    if((await client.query('SELECT 1 FROM growth_test_guards WHERE page_id=$1 AND phase=$2 AND slot=$3',[p.id,pos.phase,gslot])).rows.length)continue;
    const r=await read(p.url);let status='UNREADABLE',changed=null,st=null;
    if(readable(r)){
     changed=R.changedParts(p.fingerprint,R.guardPrint(r.html,p,test.type),R.FROZEN[test.type][p.role]);
     st=await changeState(test,p,r.html,read);status=unknownIn(st)?'UNREADABLE':'CHECKED';
    }
    const ins=await client.query(`INSERT INTO growth_test_guards(test_id,page_id,phase,slot,checked_at,ok,changed,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8)
     ON CONFLICT (page_id,phase,slot) DO NOTHING RETURNING id`,[test.id,p.id,pos.phase,gslot,now,changed?!changed.length:null,JSON.stringify({parts:changed,change:st}),status]);
    if(!ins.rows.length)continue;
    if(changed&&changed.length)await client.query('UPDATE growth_tests SET guard_broken=$2 WHERE id=$1 AND guard_broken IS NULL',[test.id,{url:p.url,role:p.role,parts:changed,at:now.toISOString()}]);
    if(!test.change_published_at){const early=changeIn(st,p);
     if(early)await client.query('UPDATE growth_tests SET early_change=$2 WHERE id=$1 AND early_change IS NULL',[test.id,{...early,at:now.toISOString()}])}
    if(pos.phase==='FOLLOW_UP'){const gone=changeGone(st,p);
     if(gone)await client.query('UPDATE growth_tests SET change_reverted=$2 WHERE id=$1 AND change_reverted IS NULL',[test.id,{...gone,at:now.toISOString()}])}
   }
   test=(await client.query('SELECT * FROM growth_tests WHERE id=$1',[test.id])).rows[0];
  }
  // 3. AI Overview checks of the current slot (an early change closes the baseline: nothing is measured after it).
  const cur=R.slotAt(t,test);
  if(cur.phase==='BASELINE'||cur.phase==='FOLLOW_UP')for(const p of pages){
   if(budget.left<=0)break;
   const tries=(await client.query('SELECT attempt,status,checked_at FROM growth_test_checks WHERE page_id=$1 AND phase=$2 AND slot=$3 ORDER BY attempt',[p.id,cur.phase,cur.slot])).rows;
   if(tries.some(x=>x.status==='OK')||tries.length>=R.RULES.MAX_ATTEMPTS)continue;
   const last=tries[tries.length-1];
   if(last&&t-new Date(last.checked_at).getTime()<(last.status==='PENDING'?15*60000:R.RULES.RETRY_HOURS*3600000))continue;
   const claim=await client.query(`INSERT INTO growth_test_checks(test_id,page_id,phase,slot,attempt,checked_at,status) VALUES($1,$2,$3,$4,$5,$6,'PENDING')
    ON CONFLICT (page_id,phase,slot,attempt) DO NOTHING RETURNING id`,[test.id,p.id,cur.phase,cur.slot,(last?last.attempt:0)+1,now]);
   if(!claim.rows.length)continue;
   budget.left--;
   let r;try{r=await aio({query:p.query,country:test.country,language:test.language,device:test.device})}catch(e){r={status:'FAILED',error:'check failed'}}
   const c=r.status==='OK'&&r.aio_state==='AIO_WITH_SOURCES'?R.citation(r.references,p.url):{cited_exact:null,cited_domain_other_page:null,cited_site:null};
   await client.query(`UPDATE growth_test_checks SET status=$2,aio_present=$3,aio_state=$4,cited_exact=$5,cited_domain_other_page=$6,cited_site=$7,refs=$8,provider=$9,token_status=$10,error=$11 WHERE id=$1`,
    [claim.rows[0].id,r.status==='OK'?'OK':'FAILED',r.status==='OK'?!!r.aio_present:null,r.status==='OK'?r.aio_state:null,c.cited_exact,c.cited_domain_other_page,c.cited_site,
     JSON.stringify(r.references||[]),r.provider?JSON.stringify(r.provider):null,r.token_status||null,r.error||null]);
  }
  if(cur.phase==='DONE'&&test.status!=='DONE')test=(await client.query("UPDATE growth_tests SET status='DONE' WHERE id=$1 RETURNING *",[test.id])).rows[0];
  return test;
 }finally{
  if(locked)await client.query('SELECT pg_advisory_unlock($1::int,$2::int)',[LOCK,Number(test.id)]).catch(()=>{});
  client.release();
 }
}

async function summary(pool,test,now=new Date()){
 const pages=(await pool.query('SELECT id,url,role,query,sources,core_before,core_after,baseline,gsc FROM growth_test_pages WHERE test_id=$1 ORDER BY id',[test.id])).rows;
 const checks=(await pool.query(`SELECT page_id,phase,slot,attempt,checked_at,status,aio_present,aio_state,cited_exact,cited_domain_other_page,cited_site,token_status,error
  FROM growth_test_checks WHERE test_id=$1 ORDER BY checked_at,attempt`,[test.id])).rows;
 const guards=(await pool.query('SELECT page_id,phase,slot,checked_at,ok,changed,status FROM growth_test_guards WHERE test_id=$1 ORDER BY checked_at',[test.id])).rows;
 const c=R.counts(checks,pages,test,now.getTime()),coverage=R.guardCoverage(guards,pages,test,now.getTime()),w=R.windows(test);
 return {test:{id:test.id,type:test.type,name:test.name,cluster:test.cluster,country:test.country,language:test.language,device:test.device,
  gsc_property:test.gsc_property,status:test.status,started_at:test.started_at,change_published_at:test.change_published_at,change_live_at:test.change_live_at,
  verification:test.verification,early_change:test.early_change,change_reverted:test.change_reverted,guard_broken:test.guard_broken,
  baseline_ends_at:new Date(w.baseline.planned_end).toISOString()},
  pages,counts:c,guard_coverage:coverage,execution:R.execution(test,now),outcome:R.outcome(test,c,coverage,now),rules:R.RULES,checks};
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
 var day=function(x){return x?String(x).slice(0,10):'—'};
 // Primary measure: exact-page citations per check with known sources. Diagnosis: AI Overviews per valid check and
 // exact-page citations per AI Overview with sources. Failed, missed and unknown are shown, never hidden.
 function cells(x){return [x.planned,x.done,x.failed+' ('+x.failed_attempts+' attempts)',x.missed,x.valid,x.overviews+' ('+pct(x.overviews,x.valid)+')',x.sources_unknown,
  x.cited_exact+' of '+x.known+' ('+pct(x.cited_exact,x.known)+')',x.cited_exact+' of '+(x.overviews-x.sources_unknown)+' ('+pct(x.cited_exact,x.overviews-x.sources_unknown)+')',x.cited_domain_other_page,x.cited_site]}
 var HEAD=['Planned','Done','Failed slots (failed attempts)','Missed','Valid','AI Overviews (per valid)','Sources unknown','Exact page per check (primary)','Exact page per AI Overview','Other page of the site','Site at all'];
 function countsTable(c){var t=el('table');var h=el('tr');['Group','Phase'].concat(HEAD).forEach(function(x){h.appendChild(el('th',null,x))});t.appendChild(h);
  [['TREATED','Test pages'],['CONTROL','Comparison pages']].forEach(function(g){[['BASELINE','Baseline'],['FOLLOW_UP','Follow-up']].forEach(function(p){var r=el('tr');
   [g[1],p[1]].concat(cells(c[g[0]][p[0]])).forEach(function(v){r.appendChild(el('td',null,String(v)))});t.appendChild(r)})});return t}
 function questionTable(qs,cov){var t=el('table');var h=el('tr');['Question','Role','Phase'].concat(HEAD).concat(['Frozen parts read']).forEach(function(x){h.appendChild(el('th',null,x))});t.appendChild(h);
  qs.forEach(function(q){[['BASELINE','Baseline'],['FOLLOW_UP','Follow-up']].forEach(function(p){var r=el('tr'),g=cov[q.page_id]&&cov[q.page_id][p[0]];
   [q.query,q.role==='TREATED'?'Test':'Comparison',p[1]].concat(cells(q[p[0]])).concat([g?g.read+' of '+g.planned:'—']).forEach(function(v){r.appendChild(el('td',null,String(v)))});t.appendChild(r)})});return t}
 async function detail(id){
  var d=await api('/'+id),s=d,box=el('div');
  var head=el('div',{class:'card'});head.appendChild(el('h2',null,s.test.name+' · '+(s.test.type==='INCOMING_LINKS'?'Incoming links':'Microsemantics')));
  head.appendChild(el('p',{class:'muted'},'Country '+s.test.country+' · language '+s.test.language+' · '+s.test.device+(s.test.cluster?' · cluster '+s.test.cluster:'')+' · started '+day(s.test.started_at)+' · baseline ends '+day(s.test.baseline_ends_at)));
  var ex=s.execution,exs={BASELINE_RUNNING:['Baseline running until '+day(ex.baseline_ends_at)+': do not change the pages yet','warn'],
   READY_FOR_CHANGE:['Baseline complete: make the change, then report it as published','ok'],
   CHANGE_NOT_VERIFIED_YET:['Change published, not verified yet','warn'],CHANGE_VERIFIED:['Change verified live '+day(ex.at),'ok'],
   FROZEN_PART_CHANGED:['A frozen part changed','bad'],CHANGED_BEFORE_PUBLICATION:['The change was on the page before it was reported','bad'],
   CHANGE_REVERTED:['The change was removed again','bad']}[ex.state]||[ex.state,'warn'];
  var p1=el('p');p1.appendChild(el('strong',null,'Execution: '));p1.appendChild(el('span',{class:'pill '+exs[1]},exs[0]));head.appendChild(p1);
  var o=s.outcome,p2=el('p');p2.appendChild(el('strong',null,'Outcome: '));p2.appendChild(el('span',{class:'pill'},o.result.replace(/_/g,' ').toLowerCase()));p2.appendChild(el('span',{class:'muted'},' '+o.reason+(o.difference_in_citation_share!=null?' ('+Math.round(o.difference_in_citation_share*100)+' points)':'')));head.appendChild(p2);
  if(s.test.verification){head.appendChild(el('p',{class:'muted'},'Last verification '+String(s.test.verification.attempted_at).slice(0,16).replace('T',' ')+': '+(s.test.verification.ok?'everything live':s.test.verification.detail.map(function(x){return x.url+' — '+x.issue}).join(' · '))))}
  var b=el('div');[['Run due checks now','/run'],['Change is published: verify it','/published'],['Read Search Console (28 days before/after)','/gsc']].forEach(function(a){var x=el('button',{type:'button'},a[0]);x.onclick=async function(){
   if(a[1]==='/published'&&!s.test.change_published_at&&Date.now()<Date.parse(s.test.baseline_ends_at)&&!confirm('The baseline runs until '+day(s.test.baseline_ends_at)+'. Reporting the change now makes this test undecided. Continue?'))return;
   x.disabled=true;try{await api('/'+id+a[1],{method:'POST',body:'{}'});show(id)}catch(e){alert(e.message)}finally{x.disabled=false}};b.appendChild(x)});head.appendChild(b);
  box.appendChild(head);
  var c=el('div',{class:'card'});c.appendChild(el('h3',null,'AI Overviews per group'));c.appendChild(el('p',{class:'muted'},'One result per planned slot (a failed check is retried inside its slot). Citations are counted only where the sources of the AI Overview are known.'));c.appendChild(countsTable(s.counts));box.appendChild(c);
  var q=el('div',{class:'card'});q.appendChild(el('h3',null,'Per question'));q.appendChild(el('p',{class:'muted'},'The outcome weighs every question equally and must not change when one question is left out.'));q.appendChild(questionTable(s.counts.questions,s.guard_coverage||{}));box.appendChild(q);
  var pg=el('div',{class:'card'});pg.appendChild(el('h3',null,'Search Console'));pg.appendChild(el('p',{class:'muted'},'28 days before and after the verified change, all countries and devices. Search Console also counts traffic from AI features; it does not replace the AI Overview checks. A missing question row is unknown, not zero.'));
  var t=el('table');var h=el('tr');['Role','Page','Page: before → after','Question: before → after'].forEach(function(x){h.appendChild(el('th',null,x))});t.appendChild(h);
  s.pages.forEach(function(p){var r=el('tr');r.appendChild(el('td',null,p.role==='TREATED'?'Test':'Comparison'));r.appendChild(el('td',null,p.url));
   var g=p.gsc||{},m=function(v){return v.clicks+' clicks · '+v.impressions+' impr. · pos '+(v.position==null?'—':v.position)};
   var f=function(x,k){return !x?'not final yet':x[k]?m(x[k]):(k==='query'?'no row (unknown)':'no data')};
   r.appendChild(el('td',null,f(g.before,'page')+' → '+f(g.after,'page')));r.appendChild(el('td',null,f(g.before,'query')+' → '+f(g.after,'query')));t.appendChild(r)});pg.appendChild(t);box.appendChild(pg);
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
 app.post('/api/owner/tests',owner,async(req,res)=>{await ready;try{
  const body=req.body||{},issues=R.validateTest(body);
  if(!issues.length&&body.gsc_property&&!gsc.propertyForSite(body.gsc_property,new URL(body.pages[0].url).origin))issues.push('gsc_property: not a property of this site');
  if(issues.length)return res.status(400).json({success:false,issues});
  // The starting situation: every page fully readable, the change not there yet. A link that already exists or a new
  // answer that is already on the page cannot be measured as a change.
  const prints=[],baselines=[],problems=[];
  for(const p of body.pages){
   const r=await readHtml(p.url,{redirects:0,limit:1500000}).catch(()=>null);
   if(!readable(r))return res.status(422).json({success:false,issues:['page could not be read completely: '+p.url]});
   const page={...p,sources:p.role==='TREATED'?(p.sources||[]):[]};
   let base=null;
   if(p.role==='TREATED'&&body.type==='INCOMING_LINKS'){base={sources:{}};
    for(const s of page.sources){const x=await readHtml(s,{redirects:0,limit:1500000}).catch(()=>null);
     if(!readable(x))return res.status(422).json({success:false,issues:['linking page could not be read completely: '+s]});
     base.sources[s]=R.linksTo(x.html,s,p.url);
     if(base.sources[s])problems.push(s+' already links to '+p.url+': choose a page that does not link yet')}}
   if(p.role==='TREATED'&&body.type==='MICROSEMANTICS'){base={core:R.coreAnswerState(r.html,{before:p.core_before,after:p.core_after})};
    if(!base.core.before_found)problems.push('the current core answer was not found on '+p.url+': copy it exactly as it is on the page');
    if(base.core.after_found)problems.push('the new core answer is already on '+p.url)}
   prints.push(R.guardPrint(r.html,page,body.type));baselines.push(base&&{...base,read_at:now().toISOString()});
  }
  if(problems.length)return res.status(400).json({success:false,issues:problems});
  const db=await pool.connect();let t;
  try{
   await db.query('BEGIN');
   t=(await db.query(`INSERT INTO growth_tests(type,name,cluster,country,language,device,gsc_property,started_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
    [body.type,String(body.name).trim().slice(0,160),String(body.cluster||'').trim().slice(0,160)||null,body.country,body.language,body.device,body.gsc_property||null,now()])).rows[0];
   for(let i=0;i<body.pages.length;i++){const p=body.pages[i];
    await db.query('INSERT INTO growth_test_pages(test_id,url,role,query,sources,core_before,core_after,fingerprint,baseline) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
     [t.id,p.url,p.role,String(p.query).trim().slice(0,300),JSON.stringify(p.role==='TREATED'?(p.sources||[]):[]),p.core_before||null,p.core_after||null,JSON.stringify(prints[i]),baselines[i]?JSON.stringify(baselines[i]):null])}
   await db.query('COMMIT');
  }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e}finally{db.release()}
  res.json({success:true,id:Number(t.id)});
 }catch(e){res.status(503).json({success:false,error:'Temporarily unavailable'})}});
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
