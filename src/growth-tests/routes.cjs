'use strict';
// Test log (owner only): /owner/tests and /api/owner/tests. See rules.cjs for the measurement rules.
const R=require('./rules.cjs');
const P=require('./planner.cjs');
const GX=require('./gsc-export.cjs');
const AIO=require('./aio.cjs');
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
  // Test planner (owner 2026-12-06): the reasons behind every planned page, and the plans themselves.
  'ALTER TABLE growth_test_pages ADD COLUMN IF NOT EXISTS why JSONB','ALTER TABLE growth_tests ADD COLUMN IF NOT EXISTS plan_id BIGINT',
  `CREATE TABLE IF NOT EXISTS growth_test_plans(id BIGSERIAL PRIMARY KEY,site TEXT NOT NULL,params JSONB NOT NULL,status TEXT NOT NULL,progress JSONB,
   result JSONB,error TEXT,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
  'ALTER TABLE growth_test_checks ADD COLUMN IF NOT EXISTS slot INT','ALTER TABLE growth_test_checks ADD COLUMN IF NOT EXISTS attempt INT',
  'ALTER TABLE growth_test_checks ADD COLUMN IF NOT EXISTS aio_state TEXT','ALTER TABLE growth_test_checks ADD COLUMN IF NOT EXISTS cited_site BOOLEAN',
  'ALTER TABLE growth_test_checks ADD COLUMN IF NOT EXISTS provider JSONB','ALTER TABLE growth_test_checks ADD COLUMN IF NOT EXISTS organic_position INT','ALTER TABLE growth_test_checks ADD COLUMN IF NOT EXISTS token_status TEXT',
  'ALTER TABLE growth_test_guards ADD COLUMN IF NOT EXISTS phase TEXT','ALTER TABLE growth_test_guards ADD COLUMN IF NOT EXISTS slot INT',
  // Both devices (owner 2026-12-06): every check row carries its device; one slot has attempts per device.
  'ALTER TABLE growth_test_checks ADD COLUMN IF NOT EXISTS device TEXT',
  // DataForSEO queue (owner 2026-12-06): a check is posted (QUEUED, task_id, cost) and read in a later pass.
  'ALTER TABLE growth_test_checks ADD COLUMN IF NOT EXISTS task_id TEXT','ALTER TABLE growth_test_checks ADD COLUMN IF NOT EXISTS cost NUMERIC',
  // Core answers on autopilot (owner 2026-12-07): drafts, owner approval, publication backups, reminder e-mails.
  'ALTER TABLE growth_test_pages ADD COLUMN IF NOT EXISTS core_draft TEXT','ALTER TABLE growth_test_pages ADD COLUMN IF NOT EXISTS core_draft_issues JSONB',
  'ALTER TABLE growth_test_pages ADD COLUMN IF NOT EXISTS core_draft_at TIMESTAMPTZ','ALTER TABLE growth_test_pages ADD COLUMN IF NOT EXISTS core_draft_attempts INT NOT NULL DEFAULT 0',
  'ALTER TABLE growth_test_pages ADD COLUMN IF NOT EXISTS core_approved_at TIMESTAMPTZ',
  'ALTER TABLE growth_tests ADD COLUMN IF NOT EXISTS mail_review_at TIMESTAMPTZ','ALTER TABLE growth_tests ADD COLUMN IF NOT EXISTS mail_publish_at TIMESTAMPTZ',
  'ALTER TABLE growth_tests ADD COLUMN IF NOT EXISTS mail_done_at TIMESTAMPTZ','ALTER TABLE growth_tests ADD COLUMN IF NOT EXISTS published_by TEXT',
  `CREATE TABLE IF NOT EXISTS growth_test_backups(id BIGSERIAL PRIMARY KEY,test_id BIGINT NOT NULL,page_id BIGINT NOT NULL,wp_type TEXT NOT NULL,wp_id BIGINT NOT NULL,
   content_raw TEXT NOT NULL,modified TEXT,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),restored_at TIMESTAMPTZ)`,
  'CREATE TABLE IF NOT EXISTS growth_test_settings(key TEXT PRIMARY KEY,value JSONB NOT NULL)',
  `CREATE TABLE IF NOT EXISTS growth_test_ranks(id BIGSERIAL PRIMARY KEY,test_id BIGINT NOT NULL REFERENCES growth_tests(id),page_id BIGINT NOT NULL REFERENCES growth_test_pages(id),
   phase TEXT NOT NULL,day INT NOT NULL,checked_at TIMESTAMPTZ NOT NULL,status TEXT NOT NULL,position INT,depth INT,error TEXT)`,
  // Positions every other day over the whole test (owner 2026-12-06), for the chart per page.
  'CREATE UNIQUE INDEX IF NOT EXISTS growth_test_ranks_day ON growth_test_ranks(page_id,day)',
  'UPDATE growth_test_checks c SET device=t.device FROM growth_tests t WHERE c.test_id=t.id AND c.device IS NULL',
  'DROP INDEX IF EXISTS growth_test_checks_slot',
  'CREATE UNIQUE INDEX IF NOT EXISTS growth_test_checks_slot_device ON growth_test_checks(page_id,phase,slot,device,attempt)',
  'CREATE UNIQUE INDEX IF NOT EXISTS growth_test_guards_slot ON growth_test_guards(page_id,phase,slot)',
  'CREATE INDEX IF NOT EXISTS growth_test_checks_test ON growth_test_checks(test_id,page_id,checked_at DESC)'])await pool.query(sql);
}

const {mainText}=require('../growth-free/no-rewrite.cjs');
const DL=require('./drafts.cjs'),WP=require('./wp-publish.cjs');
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
 return st.core.after_found?{url:page.url,what:'the new core answer'}:!st.core.before_found?{url:page.url,what:'the old core answer is gone'}:null};
const changeGone=(st,page)=>{if(!st)return null;
 if(st.sources){const s=Object.entries(st.sources).find(([,v])=>v===false);return s?{url:s[0],what:'the link to '+page.url+' is gone'}:null}
 return !st.core.after_found?{url:page.url,what:'the new core answer is gone'}:st.core.before_found?{url:page.url,what:'the old core answer is back'}:null};
const unknownIn=st=>!!st&&!!st.sources&&Object.values(st.sources).some(v=>v===null);

// One pass over a test, under a per-test lock (the hourly timer and the owner's buttons never run it twice at once):
// verify the change once published, read the frozen parts and the change itself once per slot, and run the AI Overview
// checks of the current slot. A failed check is retried inside its slot (at most 3 attempts) and counted once.
// Money spent on AI Overview checks (DataForSEO) by the test log, plans included.
async function spentUsd(db){
 const a=(await db.query('SELECT COALESCE(SUM(cost),0)::float AS n FROM growth_test_checks')).rows[0].n;
 const b=(await db.query("SELECT COALESCE(SUM((result->>'cost')::numeric),0)::float AS n FROM growth_test_plans WHERE result ? 'cost'")).rows[0].n;
 return Math.round((a+b)*10000)/10000;
}
const MAX_CHECK_COST=0.0012;
async function runTest(pool,test,{now=new Date(),readHtml=fetchPublicGrowthHtml,aio=null,queue=null,rank=null,budgetUsd=Infinity,budget={left:30}}={}){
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
    // The page may show the answer with typographic quotes or dashes: store it as shown, before anything is compared.
    if(test.type==='MICROSEMANTICS'&&p.core_after&&!R.coreAnswerState(r.html,{before:p.core_before,after:p.core_after}).after_found){
     const shown=R.renderedAnswer(r.html,p.core_after);
     if(shown&&shown!==p.core_after){await client.query('UPDATE growth_test_pages SET core_after=$2 WHERE id=$1',[p.id,shown]);p.core_after=shown}}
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
  const finish=async(id,r,p)=>{
   const c=r.status==='OK'&&r.aio_state==='AIO_WITH_SOURCES'?R.citation(r.references,p.url):{cited_exact:null,cited_domain_other_page:null,cited_site:null};
   await client.query(`UPDATE growth_test_checks SET status=$2,aio_present=$3,aio_state=$4,cited_exact=$5,cited_domain_other_page=$6,cited_site=$7,refs=$8,provider=$9,token_status=$10,error=$11,organic_position=$12 WHERE id=$1`,
    [id,r.status==='OK'?'OK':'FAILED',r.status==='OK'?!!r.aio_present:null,r.status==='OK'?r.aio_state:null,c.cited_exact,c.cited_domain_other_page,c.cited_site,
     JSON.stringify(r.references||[]),r.provider?JSON.stringify(r.provider):null,r.token_status||null,r.error||null,r.status==='OK'?R.organicPosition(r.organic,p.url):null]);
  };
  // a. Checks waiting in the DataForSEO queue: read them; after 6 hours without a result they count as failed.
  if(queue){const open=(await client.query("SELECT id,page_id,task_id,checked_at FROM growth_test_checks WHERE test_id=$1 AND status='QUEUED'",[test.id])).rows;
   for(const row of open){const p=pages.find(x=>String(x.id)===String(row.page_id));const r=await queue.fetch(row.task_id);
    if(r.status==='QUEUED'){if(t-new Date(row.checked_at).getTime()>R.RULES.RETRY_HOURS*3600000)await client.query("UPDATE growth_test_checks SET status='FAILED',error=$2 WHERE id=$1",[row.id,'No result within 6 hours']);continue}
    await finish(row.id,r,p)}}
  let budgetReached=false;
  if(cur.phase==='BASELINE'||cur.phase==='FOLLOW_UP'){
   for(const device of R.devicesOf(test))for(const p of pages){
    if(budget.left<=0||budgetReached)break;
    const tries=(await client.query('SELECT attempt,status,checked_at FROM growth_test_checks WHERE page_id=$1 AND phase=$2 AND slot=$3 AND device=$4 ORDER BY attempt',[p.id,cur.phase,cur.slot,device])).rows;
    if(tries.some(x=>x.status==='OK'||x.status==='QUEUED')||tries.length>=R.RULES.MAX_ATTEMPTS)continue;
    const last=tries[tries.length-1];
    if(last&&t-new Date(last.checked_at).getTime()<(last.status==='PENDING'?15*60000:R.RULES.RETRY_HOURS*3600000))continue;
    // Budget guard: no check is posted when it could take the spending over the budget.
    if(queue&&(await spentUsd(client))+MAX_CHECK_COST>budgetUsd){budgetReached=true;break}
    const claim=await client.query(`INSERT INTO growth_test_checks(test_id,page_id,phase,slot,device,attempt,checked_at,status) VALUES($1,$2,$3,$4,$5,$6,$7,'PENDING')
     ON CONFLICT (page_id,phase,slot,device,attempt) DO NOTHING RETURNING id`,[test.id,p.id,cur.phase,cur.slot,device,(last?last.attempt:0)+1,now]);
    if(!claim.rows.length)continue;
    budget.left--;
    const q={query:p.query,country:test.country,language:test.language,device};
    if(queue){const sub=await queue.submit(q);
     if(sub.status==='QUEUED')await client.query("UPDATE growth_test_checks SET status='QUEUED',task_id=$2,cost=$3 WHERE id=$1",[claim.rows[0].id,sub.task_id,sub.cost||0]);
     else await client.query("UPDATE growth_test_checks SET status='FAILED',error=$2 WHERE id=$1",[claim.rows[0].id,sub.error||'check failed']);
    }else{let r;try{r=await aio(q)}catch(e){r={status:'FAILED',error:'check failed'}}await finish(claim.rows[0].id,r,p)}
   }
  }
  // b. Position up to 100 every other day over the whole test, also between the phases (Serper.dev, no device choice).
  // Stops when the test cannot give an outcome any more (frozen part changed, early or reverted change) and after 120 days.
  if(rank&&cur.phase!=='DONE'&&!test.guard_broken&&!test.early_change&&!test.change_reverted&&t-Date.parse(test.started_at)<120*R.DAY){const day=Math.floor((t-Date.parse(test.started_at))/R.RANK_EVERY_MS);
   for(const p of pages){
    const has=(await client.query('SELECT 1 FROM growth_test_ranks WHERE page_id=$1 AND day=$2',[p.id,day])).rows.length;if(has)continue;
    const rr=await rank({query:p.query,country:test.country,language:test.language}).catch(()=>({status:'FAILED',error:'rank check failed'}));
    await client.query(`INSERT INTO growth_test_ranks(test_id,page_id,phase,day,checked_at,status,position,depth,error) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (page_id,day) DO NOTHING`,
     [test.id,p.id,cur.phase,day,now,rr.status==='OK'?'OK':'FAILED',rr.status==='OK'?R.organicPosition(rr.organic,p.url):null,rr.status==='OK'?rr.depth:null,rr.error||null]);
   }}
  if(cur.phase==='DONE'&&test.status!=='DONE')test=(await client.query("UPDATE growth_tests SET status='DONE' WHERE id=$1 RETURNING *",[test.id])).rows[0];
  return test;
 }finally{
  if(locked)await client.query('SELECT pg_advisory_unlock($1::int,$2::int)',[LOCK,Number(test.id)]).catch(()=>{});
  client.release();
 }
}

async function summary(pool,test,now=new Date()){
 const pages=(await pool.query('SELECT id,url,role,query,sources,core_before,core_after,baseline,gsc,why FROM growth_test_pages WHERE test_id=$1 ORDER BY id',[test.id])).rows;
 const checks=(await pool.query(`SELECT page_id,phase,slot,device,attempt,checked_at,status,aio_present,aio_state,cited_exact,cited_domain_other_page,cited_site,token_status,error,organic_position
  FROM growth_test_checks WHERE test_id=$1 ORDER BY checked_at,attempt`,[test.id])).rows;
 const guards=(await pool.query('SELECT page_id,phase,slot,checked_at,ok,changed,status FROM growth_test_guards WHERE test_id=$1 ORDER BY checked_at',[test.id])).rows;
 const ranks=(await pool.query('SELECT page_id,phase,day,checked_at,status,position,depth FROM growth_test_ranks WHERE test_id=$1 ORDER BY checked_at',[test.id])).rows;
 const queued=(await pool.query("SELECT COUNT(*)::int AS n FROM growth_test_checks WHERE test_id=$1 AND status='QUEUED'",[test.id])).rows[0].n;
 const coverage=R.guardCoverage(guards,pages,test,now.getTime()),w=R.windows(test);
 // Per device: its own counts and outcome; the overall outcome needs both devices to agree.
 const by_device=R.devicesOf(test).map(device=>{const c=R.counts(checks.filter(x=>x.device===device),pages,test,now.getTime(),ranks);
  return {device,counts:c,outcome:R.outcome(test,c,coverage,now)}});
 const c=by_device[0].counts;
 return {test:{id:test.id,type:test.type,name:test.name,cluster:test.cluster,country:test.country,language:test.language,device:test.device,
  gsc_property:test.gsc_property,status:test.status,started_at:test.started_at,change_published_at:test.change_published_at,change_live_at:test.change_live_at,
  verification:test.verification,early_change:test.early_change,change_reverted:test.change_reverted,guard_broken:test.guard_broken,
  baseline_ends_at:new Date(w.baseline.planned_end).toISOString()},
  pages,counts:c,by_device,queued,ranks:ranks.map(r=>({page_id:r.page_id,at:r.checked_at,status:r.status,position:r.position,phase:r.phase})),
  actions:actionsOf(test,w,pages,now),
  milestones:{started_at:test.started_at,baseline_end:new Date(w.baseline.end).toISOString(),published_at:test.change_published_at,live_at:test.change_live_at,end:w.follow_up?new Date(w.follow_up.end).toISOString():null},guard_coverage:coverage,execution:R.execution(test,now),outcome:R.combinedOutcome(by_device),rules:R.RULES,checks};
}

const PAGE=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>ContentScale — Test log</title><style>
body{margin:0;background:#0f172a;color:#e2e8f0;font:15px/1.5 system-ui,-apple-system,Segoe UI,sans-serif}main{max-width:1100px;margin:auto;padding:28px 20px}
h1{margin:0 0 4px}a{color:#a5b4fc}.muted{color:#94a3b8;font-size:14px}.card{background:#1e293b;border:1px solid #334155;border-radius:12px;padding:16px;margin:14px 0}
table{border-collapse:collapse;width:100%;font-size:14px}th,td{border-bottom:1px solid #334155;padding:6px 8px;text-align:left;vertical-align:top}
input,select,textarea{width:100%;box-sizing:border-box;padding:8px;border-radius:8px;border:1px solid #475569;background:#0f172a;color:#fff;font:inherit}
label{display:block;margin:8px 0}button{background:#4338ca;color:#fff;border:0;padding:9px 13px;border-radius:8px;font-weight:700;cursor:pointer;margin:4px 6px 4px 0}button:disabled{background:#3a3f55;color:#9aa0b4;cursor:not-allowed}
.row{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px}.pill{display:inline-block;border-radius:999px;padding:2px 10px;font-size:12px;font-weight:700;background:#334155}
.ok{background:#065f46}.warn{background:#92400e}.bad{background:#7f1d1d}pre{white-space:pre-wrap;font-size:13px}
</style></head><body><main><h1>Test log</h1><p class="muted">Two test types, one log. Execution and outcome are separate. AI Overviews: 14-day baseline before the change, 42-day follow-up after it was verified live, twice a week, with fixed country, language and device (or both devices, each with its own outcome). An outcome is association, never proof.</p>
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
  x.cited_exact+' of '+x.known+' ('+pct(x.cited_exact,x.known)+')',x.cited_exact+' of '+(x.overviews-x.sources_unknown)+' ('+pct(x.cited_exact,x.overviews-x.sources_unknown)+')',x.cited_domain_other_page,x.cited_site,x.in_top10+' of '+x.valid]}
 var HEAD=['Planned','Done','Failed slots (failed attempts)','Missed','Valid','AI Overviews (per valid)','Sources unknown','Exact page per check (primary)','Exact page per AI Overview','Other page of the site','Site at all','Page in top 10 (organic)'];
 function countsTable(c){var t=el('table');var h=el('tr');['Group','Phase'].concat(HEAD).forEach(function(x){h.appendChild(el('th',null,x))});t.appendChild(h);
  [['TREATED','Test pages'],['CONTROL','Comparison pages']].forEach(function(g){[['BASELINE','Baseline'],['FOLLOW_UP','Follow-up']].forEach(function(p){var r=el('tr');
   [g[1],p[1]].concat(cells(c[g[0]][p[0]])).forEach(function(v){r.appendChild(el('td',null,String(v)))});t.appendChild(r)})});return t}
 function questionTable(qs,cov){var t=el('table');var h=el('tr');['Question','Role','Phase'].concat(HEAD).concat(['Frozen parts read','Google position (top 100, average)']).forEach(function(x){h.appendChild(el('th',null,x))});t.appendChild(h);
  qs.forEach(function(q){[['BASELINE','Baseline'],['FOLLOW_UP','Follow-up']].forEach(function(p){var r=el('tr'),g=cov[q.page_id]&&cov[q.page_id][p[0]];
   var rk=q[p[0]].rank;
   [q.query,q.role==='TREATED'?'Test':'Comparison',p[1]].concat(cells(q[p[0]])).concat([g?g.read+' of '+g.planned:'—',rk&&rk.read?(rk.average!=null?'#'+rk.average+' ('+rk.found+' of '+rk.read+' checks in the top 100)':'not in the top 100 ('+rk.read+' checks)'):'—']).forEach(function(v){r.appendChild(el('td',null,String(v)))});t.appendChild(r)})});return t}
 async function detail(id){
  var d=await api('/'+id),s=d,box=el('div');
  var head=el('div',{class:'card'});head.appendChild(el('h2',null,s.test.name+' · '+(s.test.type==='INCOMING_LINKS'?'Incoming links':'Microsemantics')));
  head.appendChild(el('p',{class:'muted'},'Country '+s.test.country+' · language '+s.test.language+' · '+s.test.device+(s.test.cluster?' · cluster '+s.test.cluster:'')+' · started '+day(s.test.started_at)+' · baseline ends '+day(s.test.baseline_ends_at)));
  var ex=s.execution,exs={BASELINE_RUNNING:['Baseline running until '+day(ex.baseline_ends_at)+': do not change the pages yet','warn'],
   READY_FOR_CHANGE:['Baseline complete: make the change, then report it as published','ok'],
   CHANGE_NOT_VERIFIED_YET:['Change published, not verified yet','warn'],CHANGE_VERIFIED:['Change verified live '+day(ex.at),'ok'],
   FROZEN_PART_CHANGED:['A frozen part changed','bad'],CHANGED_BEFORE_PUBLICATION:['The change was on the page before it was reported','bad'],
   CHANGE_REVERTED:['The change was removed again','bad']}[ex.state]||[ex.state,'warn'];
  if(s.queued)head.appendChild(el('p',{class:'muted'},s.queued+' AI Overview checks are waiting in the DataForSEO queue; their results come in at the next pass (within the hour).'));
  var p1=el('p');p1.appendChild(el('strong',null,'Execution: '));p1.appendChild(el('span',{class:'pill '+exs[1]},exs[0]));head.appendChild(p1);
  var o=s.outcome,p2=el('p');p2.appendChild(el('strong',null,'Outcome: '));p2.appendChild(el('span',{class:'pill'},o.result.replace(/_/g,' ').toLowerCase()));p2.appendChild(el('span',{class:'muted'},' '+o.reason+(o.difference_in_citation_share!=null?' ('+Math.round(o.difference_in_citation_share*100)+' points)':'')));head.appendChild(p2);
  var jl=el('p');var ja=el('a',{href:'#positions-'+id},'Google positions per page ↓');ja.onclick=function(e){e.preventDefault();var g=document.getElementById('positions-'+id);if(g)g.scrollIntoView()};jl.appendChild(ja);head.appendChild(jl);
  if(s.test.verification){head.appendChild(el('p',{class:'muted'},'Last verification '+String(s.test.verification.attempted_at).slice(0,16).replace('T',' ')+': '+(s.test.verification.ok?'everything live':s.test.verification.detail.map(function(x){return x.url+' — '+x.issue}).join(' · '))))}
  // What to press and when: every button says from which date it works; a button that is not needed yet is off.
  var A=s.actions||{run:{},published:{},gsc:{}},b=el('div',{class:'card'});b.appendChild(el('h3',null,'What to do and when'));
  var row=function(label,path,on,note){var r=el('p');var x=el('button',{type:'button'},label);x.disabled=!on;
   x.onclick=async function(){x.disabled=true;try{await api('/'+id+path,{method:'POST',body:'{}'});show(id)}catch(e){alert(e.message)}finally{x.disabled=!on}};
   r.appendChild(x);r.appendChild(el('span',{class:'muted'},' '+note));b.appendChild(r)};
  row('Run due checks now','/run',true,'Not needed: the checks run by themselves every hour (twice a week per question). Only to see a result sooner.');
  var P=A.published||{};
  row('Change is published: verify it','/published',!!P.available,P.done?'Done: the change was verified live on '+day(s.test.change_live_at)+'.':
   !P.available?'From '+day(P.from)+' (end of the baseline). Before that date: change nothing on these pages.'+(P.missing_core_answers?' First add the new core answer for '+P.missing_core_answers+' test page(s) below, then publish it on the page, then press.':''):
   (P.missing_core_answers?'Now: first add the new core answer for '+P.missing_core_answers+' test page(s) below, publish it on the page, then press.':'Now: publish the change on the test pages, then press. Pressing again checks again.'));
  if(s.test.type==='MICROSEMANTICS'&&!s.test.change_published_at){var rl=el('p');var ra=el('a',{href:'#review'},'Review the new core answers and publish');ra.onclick=function(e){e.preventDefault();location.hash='review';review()};rl.appendChild(ra);b.appendChild(rl)}
  var G=A.gsc||{};
  row('Read Search Console (28 days before/after)','/gsc',!!G.available,!G.property?'Not available: this test has no Search Console property.':
   !G.from?'From 28 days after the change was verified live (date follows after the verification).':G.available?'Now: reads 28 days before and after the change.':'From '+day(G.from)+'.');
  head.appendChild(b);
  box.appendChild(head);
  (s.by_device||[{device:s.test.device,counts:s.counts,outcome:s.outcome}]).forEach(function(dv){var lab=dv.device==='mobile'?'Mobile':'Desktop';
   var c=el('div',{class:'card'});c.appendChild(el('h3',null,'AI Overviews per group · '+lab));
   if(s.by_device&&s.by_device.length>1){var po=el('p');po.appendChild(el('strong',null,lab+' outcome: '));po.appendChild(el('span',{class:'pill'},dv.outcome.result.replace(/_/g,' ').toLowerCase()));po.appendChild(el('span',{class:'muted'},' '+dv.outcome.reason));c.appendChild(po)}
   c.appendChild(el('p',{class:'muted'},'One result per planned slot (a failed check is retried inside its slot). Citations are counted only where the sources of the AI Overview are known.'));c.appendChild(countsTable(dv.counts));box.appendChild(c);
   var q=el('div',{class:'card'});q.appendChild(el('h3',null,'Per question · '+lab));q.appendChild(el('p',{class:'muted'},'The outcome weighs every question equally and must not change when one question is left out.'));q.appendChild(questionTable(dv.counts.questions,s.guard_coverage||{}));box.appendChild(q)});
  var pg=el('div',{class:'card'});pg.appendChild(el('h3',null,'Search Console'));pg.appendChild(el('p',{class:'muted'},'28 days before and after the verified change, all countries and devices. Search Console also counts traffic from AI features; it does not replace the AI Overview checks. A missing question row is unknown, not zero.'));
  if(!s.test.gsc_property){var gc=el('p');var gi=el('input',{placeholder:'https://nl.contentscale.site/','aria-label':'Search Console property'}),gbt=el('button',{type:'button'},'Connect Search Console'),gmsg=el('span',{class:'muted',role:'status'});
   gbt.onclick=async function(){gbt.disabled=true;gmsg.textContent=' Checking access…';try{await api('/'+id+'/gsc-property',{method:'POST',body:JSON.stringify({property:gi.value.trim()})});show(id)}catch(e){gmsg.textContent=' '+e.message}finally{gbt.disabled=false}};
   gc.appendChild(el('span',{class:'muted'},'Not connected. Add the property; it is saved only when Google lets the server read it. '));gc.appendChild(gi);gc.appendChild(gbt);gc.appendChild(gmsg);pg.appendChild(gc)}
  var t=el('table');var h=el('tr');['Role','Page','Page: before → after','Question: before → after'].forEach(function(x){h.appendChild(el('th',null,x))});t.appendChild(h);
  s.pages.forEach(function(p){var r=el('tr');r.appendChild(el('td',null,p.role==='TREATED'?'Test':'Comparison'));r.appendChild(el('td',null,p.url));
   var g=p.gsc||{},m=function(v){return v.clicks+' clicks · '+v.impressions+' impr. · pos '+(v.position==null?'—':v.position)};
   var f=function(x,k){return !x?'not final yet':x[k]?m(x[k]):(k==='query'?'no row (unknown)':'no data')};
   r.appendChild(el('td',null,f(g.before,'page')+' → '+f(g.after,'page')));r.appendChild(el('td',null,f(g.before,'query')+' → '+f(g.after,'query')));t.appendChild(r)});pg.appendChild(t);box.appendChild(pg);
  // Position chart per page: Google position up to 100 every other day over the whole test (Serper.dev).
  if(!s.ranks||!s.ranks.length){var ch0=el('div',{class:'card',id:'positions-'+id});ch0.appendChild(el('h3',null,'Google position per page (every other day, top 100)'));ch0.appendChild(el('p',{class:'muted'},'The first position is read at the next pass (within the hour), then every other day.'));box.appendChild(ch0)}
  if(s.ranks&&s.ranks.length){var ch=el('div',{class:'card',id:'positions-'+id});ch.appendChild(el('h3',null,'Google position per page (every other day, top 100)'));
   ch.appendChild(el('p',{class:'muted'},'Higher in the chart is better. A hollow dot at the bottom: not in the top 100. Dashed line: end of the baseline; green line: change verified live.'));
   var NS='http://www.w3.org/2000/svg',W=560,H=170,L=34,B=24,T=8,Rr=10,m=s.milestones;
   var t0=Date.parse(m.started_at),t1=Math.max(Date.parse(m.end||0)||0,Date.now(),Date.parse(s.ranks[s.ranks.length-1].at));
   var X=function(t){return L+(t-t0)/Math.max(1,t1-t0)*(W-L-Rr)},Y=function(p){return T+(Math.min(p,105)-1)/104*(H-T-B)};
   var mk=function(n,a){var e=document.createElementNS(NS,n);for(var k in a)e.setAttribute(k,a[k]);return e};
   s.pages.forEach(function(p){var pts=s.ranks.filter(function(r){return String(r.page_id)===String(p.id)&&r.status==='OK'});if(!pts.length)return;
    ch.appendChild(el('p',null,(p.role==='TREATED'?'Test page: ':'Comparison page: ')+p.url+' — “'+p.query+'”'));
    var svg=mk('svg',{viewBox:'0 0 '+W+' '+H,width:'100%',role:'img','aria-label':'Google position over time for '+p.url});
    [1,10,20,50,100].forEach(function(v){svg.appendChild(mk('line',{x1:L,x2:W-Rr,y1:Y(v),y2:Y(v),stroke:'#334155','stroke-width':'1'}));var tx=mk('text',{x:L-6,y:Y(v)+4,'text-anchor':'end','font-size':'10',fill:'#94a3b8'});tx.textContent='#'+v;svg.appendChild(tx)});
    [[m.baseline_end,'#f59e0b','4 3'],[m.live_at,'#10b981','']].forEach(function(z){if(!z[0])return;var x=X(Date.parse(z[0]));svg.appendChild(mk('line',{x1:x,x2:x,y1:T,y2:H-B,stroke:z[1],'stroke-width':'1.5','stroke-dasharray':z[2]}))});
    var d='';pts.forEach(function(r){if(r.position==null)return;d+=(d?'L':'M')+X(Date.parse(r.at)).toFixed(1)+' '+Y(r.position).toFixed(1)});
    if(d)svg.appendChild(mk('path',{d:d,fill:'none',stroke:p.role==='TREATED'?'#818cf8':'#94a3b8','stroke-width':'2'}));
    pts.forEach(function(r){var miss=r.position==null;var c=mk('circle',{cx:X(Date.parse(r.at)),cy:miss?Y(105):Y(r.position),r:'3',fill:miss?'none':(p.role==='TREATED'?'#818cf8':'#94a3b8'),stroke:p.role==='TREATED'?'#818cf8':'#94a3b8'});
     var tt=mk('title',{});tt.textContent=String(r.at).slice(0,10)+': '+(miss?'not in the top 100':'#'+r.position);c.appendChild(tt);svg.appendChild(c)});
    var a=mk('text',{x:L,y:H-6,'font-size':'10',fill:'#94a3b8'});a.textContent=day(m.started_at);svg.appendChild(a);
    var z=mk('text',{x:W-Rr,y:H-6,'font-size':'10',fill:'#94a3b8','text-anchor':'end'});z.textContent=day(new Date(t1).toISOString());svg.appendChild(z);
    ch.appendChild(svg)});
   box.appendChild(ch)}
  // Why these pages (planned tests) and, for microsemantics, the new core answer per test page before publication.
  var why=el('div',{class:'card'});why.appendChild(el('h3',null,'Why these pages'));var any=false;
  s.pages.forEach(function(p){var w=p.why;var row=el('div',{style:'border-top:1px solid #334155;padding:8px 0'});
   row.appendChild(el('strong',null,(p.role==='TREATED'?'Test page':'Comparison page')+': '+p.url));
   row.appendChild(el('p',{class:'muted'},'Question: “'+p.query+'”'+(w&&w.query_source?' — '+w.query_source:'')));
   if(w){any=true;if(w.reasons)row.appendChild(el('p',null,w.reasons.join(' · ')));if(w.draw)row.appendChild(el('p',{class:'muted'},w.draw));
    (w.sources||[]).forEach(function(x){row.appendChild(el('p',{class:'muted'},'Link from '+x.url+' on “'+x.anchor+'”: '+x.why))})}
   if(s.test.type==='MICROSEMANTICS'&&p.role==='TREATED'){any=true;
    row.appendChild(el('p',{class:'muted'},'Current core answer: “'+(p.core_before||'')+'”'));
    if(p.core_after)row.appendChild(el('p',null,'New core answer: “'+p.core_after+'”'));
    else if(!s.test.change_published_at){var ta=el('textarea',{rows:'3',placeholder:'The new core answer (entity, relation, value, conditions explicit)'});var sv=el('button',{type:'button'},'Save new core answer');
     sv.onclick=async function(){sv.disabled=true;try{await api('/'+id+'/core-answer',{method:'POST',body:JSON.stringify({page_id:p.id,core_after:ta.value})});show(id)}catch(e){alert(e.message)}finally{sv.disabled=false}};
     row.appendChild(ta);row.appendChild(sv)}}
   why.appendChild(row)});
  if(any)box.insertBefore(why,box.children[1]);
  return box;
 }
 async function show(id){app.textContent='Loading…';try{app.textContent='';app.appendChild(await detail(id));var back=el('a',{href:'/owner/tests'},'← All tests');app.insertBefore(back,app.firstChild)}catch(e){app.textContent=e.message}}
 var TYPE=function(t){return t==='INCOMING_LINKS'?'Link test':'Microsemantics test'};
 async function plannerCard(){
  var f=el('div',{class:'card'});f.appendChild(el('h2',null,'Plan tests automatically'));
  try{var pv=await api('/provider');var line=pv.provider==='dataforseo'?(pv.configured?'AI Overviews: DataForSEO'+(pv.balance?' · balance $'+pv.balance.balance.toFixed(2):'')+' · spent by the test log $'+(pv.spent_usd||0).toFixed(3)+(pv.budget_usd!=null?' of the $'+pv.budget_usd.toFixed(2)+' budget':''):'AI Overviews: DataForSEO is not configured. Set DATAFORSEO_LOGIN and DATAFORSEO_PASSWORD in Railway; until then no test can start.'):'AI Overviews: direct check';
   f.appendChild(el('p',{class:'pill '+(pv.configured?'ok':'bad')},line));f.appendChild(el('p',{class:'muted'},'Positions up to 100: '+(pv.positions==='serper'?'Serper.dev (2 credits per check)':pv.positions)));
   var g=pv.gsc||{};f.appendChild(el('p',{class:'muted'},'Search Console reads as: '+(g.method==='service account'?(g.email||'a service account (e-mail unknown)')+' (service account): add this e-mail as a user of your property, Restricted is enough':g.method==='oauth'?'a Google account (OAuth): that account needs access to the property':'not configured')))}catch(e){}
  f.appendChild(el('p',{class:'muted'},'Reads every page of the site, leaves out what cannot be tested (with the reason), groups pages by topic, checks once whether Google shows an AI Overview for each question, pairs similar pages and lets a draw decide the test page. Pages already in a test are never used twice.'));
  var v={};[['site','https://nl.contentscale.site'],['country','nl'],['language','nl'],['device','mobile'],['gsc_property','optional, e.g. https://nl.contentscale.site/']].forEach(function(x){
   var l=el('label',null,x[0]);var i=x[0]==='device'?el('select'):el('input',{placeholder:x[1]});if(x[0]==='device'){['both','mobile','desktop'].forEach(function(o){i.appendChild(el('option',{value:o},o))})}else if(x[0]!=='gsc_property')i.value=x[1];v[x[0]]=i;l.appendChild(i);f.appendChild(l)});
  var fl=el('label',null,'Search Console export (optional): the “Pages” CSV');var file=el('input',{type:'file',accept:'.csv,text/csv'});fl.appendChild(file);f.appendChild(fl);
  var go=el('button',{type:'button'},'Plan tests'),msg=el('p',{class:'muted',role:'status'});
  go.onclick=async function(){go.disabled=true;msg.textContent='Starting…';try{var b={};for(var k in v)b[k]=v[k].value.trim();if(!b.gsc_property)delete b.gsc_property;
   if(file.files[0])b.gsc_csv=await file.files[0].text();var r=await api('/plans',{method:'POST',body:JSON.stringify(b)});location.hash='plan-'+r.id;showPlan(r.id)}catch(e){msg.textContent=e.message}finally{go.disabled=false}};
  f.appendChild(go);f.appendChild(msg);
  try{var pl=await api('/plans');if(pl.plans.length){f.appendChild(el('h3',null,'Earlier plans'));pl.plans.forEach(function(p){var a=el('a',{href:'#plan-'+p.id},'Plan '+p.id+' · '+p.site+' · '+p.status.toLowerCase()+' · '+String(p.created_at).slice(0,16).replace('T',' '));a.onclick=function(e){e.preventDefault();location.hash='plan-'+p.id;showPlan(p.id)};var q=el('p');q.appendChild(a);f.appendChild(q)})}}catch(e){}
  return f;
 }
 async function showPlan(id){
  var d=(await api('/plans/'+id)).plan;app.textContent='';var back=el('a',{href:'/owner/tests'},'← All tests');app.appendChild(back);
  if(d.status==='RUNNING'){var pr=d.progress||{};app.appendChild(el('p',{class:'card'},'Planning '+d.site+'… '+(pr.step==='gsc'?'adding the Search Console export':pr.step==='read'?'reading pages '+pr.done+' of '+pr.total:pr.step==='aio'?'AI Overview checks in the DataForSEO queue: '+pr.done+' of '+pr.total+' done (a few minutes)':'starting')));setTimeout(function(){if(location.hash==='#plan-'+id)showPlan(id)},2500);return}
  if(d.status==='FAILED'){app.appendChild(el('p',{class:'card'},d.error||'The plan could not be made'));return}
  var r=d.result,head=el('div',{class:'card'});head.appendChild(el('h2',null,'Plan '+d.id+' · '+d.site));
  head.appendChild(el('p',{class:'muted'},r.read+' pages found, '+r.readable+' readable'+(r.inventory_incomplete?' (page list possibly incomplete)':'')+' · '+r.clusters.length+' topic clusters · AI Overview checked for '+r.aio_checked+' questions'));
  head.appendChild(el('p',null,r.tests.length+' tests proposed with '+r.pages_in_tests+' pages · about '+r.estimated_searches+' AI Overview checks in 8 weeks, at most $'+(r.estimated_cost_usd||0).toFixed(2)+' (DataForSEO)'));
  var gx=el('div');gx.appendChild(el('p',{class:'muted'},'Search Console: '+r.gsc+'. Add the export (Performance → Export → Download CSV, the ZIP) to use real questions and impressions; the site is not read again.'));
  var gf=el('input',{type:'file',accept:'.zip,.csv'}),gb=el('button',{type:'button'},'Add Search Console export'),gm=el('p',{class:'muted',role:'status'});
  gb.onclick=async function(){if(!gf.files[0]){gm.textContent='Choose the ZIP first';return}gb.disabled=true;gm.textContent='Reading the export…';
   try{var buf=new Uint8Array(await gf.files[0].arrayBuffer()),bin='';for(var i=0;i<buf.length;i+=8192)bin+=String.fromCharCode.apply(null,buf.subarray(i,i+8192));
    await api('/plans/'+id+'/gsc-export',{method:'POST',body:JSON.stringify({file_base64:btoa(bin),name:gf.files[0].name})});showPlan(id)}catch(e){gm.textContent=e.message}finally{gb.disabled=false}};
  gx.appendChild(gf);gx.appendChild(gb);gx.appendChild(gm);head.appendChild(gx);
  if(r.aio_failed)head.appendChild(el('p',{class:'pill warn'},'AI Overview check failed for '+r.aio_failed+' of '+r.aio_checked+' questions: '+(r.aio_error||'')));
  app.appendChild(head);
  r.tests.forEach(function(t,i){var c=el('div',{class:'card'});c.appendChild(el('h3',null,TYPE(t.type)+' · cluster “'+t.cluster+'”'));
   c.appendChild(el('p',{class:'muted'},'Why this test type: '+t.type_why+' · about '+t.estimated_searches+' AI Overview checks'));
   var tb=el('table');var h=el('tr');['Role','Page','Question','Why'].forEach(function(x){h.appendChild(el('th',null,x))});tb.appendChild(h);
   t.pages.forEach(function(p){var row=el('tr');row.appendChild(el('td',null,p.role==='TREATED'?'Test':'Comparison'));row.appendChild(el('td',null,p.url));
    var qc=el('td'),qi=el('input',{value:p.query,'aria-label':'Question for '+p.url});qi.dataset.url=p.url;qc.appendChild(qi);qc.appendChild(el('div',{class:'muted'},p.query_source));if(p.previous_query)qc.appendChild(el('div',{class:'muted'},'was: '+p.previous_query));row.appendChild(qc);var w=el('td');w.appendChild(el('div',null,p.why.join(' · ')));w.appendChild(el('div',{class:'muted'},p.draw));
    (p.source_detail||[]).forEach(function(x){w.appendChild(el('div',{class:'muted'},'Link from '+x.url+' on “'+x.anchor+'”'))});
    if(p.core_before)w.appendChild(el('div',{class:'muted'},'Core answer to improve: “'+p.core_before.slice(0,200)+'”'));row.appendChild(w);tb.appendChild(row)});
   c.appendChild(tb);
   if(t.created_test_id){var a=el('a',{href:'#'+t.created_test_id},'Test created: open it');a.onclick=function(e){e.preventDefault();location.hash=t.created_test_id;show(t.created_test_id)};c.appendChild(a)}
   else{var mk=el('button',{type:'button'},'Create this test'),ot=el('button',{type:'button'},'Use a '+TYPE(t.other_type).toLowerCase()+' for this cluster'),m=el('p',{class:'muted',role:'status'});
    mk.onclick=async function(){mk.disabled=true;m.textContent='Reading pages and checking the starting situation…';try{var qs={};c.querySelectorAll('input[data-url]').forEach(function(x){qs[x.dataset.url]=x.value});var x=await api('/plans/'+id+'/create',{method:'POST',body:JSON.stringify({index:i,queries:qs})});location.hash=x.id;show(x.id)}catch(e){m.textContent=e.message}finally{mk.disabled=false}};
    ot.onclick=async function(){ot.disabled=true;try{var o=Object.assign({},d.params.overrides||{});o[t.cluster_key]=t.other_type;var b={site:d.params.site,country:d.params.country,language:d.params.language,device:d.params.device,overrides:o,from_plan:d.id};
     if(d.params.gsc_property)b.gsc_property=d.params.gsc_property;var x=await api('/plans',{method:'POST',body:JSON.stringify(b)});location.hash='plan-'+x.id;showPlan(x.id)}catch(e){m.textContent=e.message}finally{ot.disabled=false}};
    c.appendChild(mk);c.appendChild(ot);c.appendChild(m)}
   if(t.type==='MICROSEMANTICS')c.appendChild(el('p',{class:'muted'},'After the 14-day baseline, add the new core answer per test page (from Pre-Write) in the test, then publish and report it.'));
   app.appendChild(c)});
  var lists=[['Clusters without a test',r.skipped.map(function(x){return x.cluster+' — '+x.reason})],['Reserve (can go in a later round)',r.reserve.map(function(x){return x.url+' — '+x.reason})],['Left out',r.excluded.map(function(x){return x.url+' — '+x.reason})]];
  lists.forEach(function(l){if(!l[1].length)return;var dt=el('details',{class:'card'});dt.appendChild(el('summary',null,l[0]+' ('+l[1].length+')'));l[1].forEach(function(x){dt.appendChild(el('p',{class:'muted'},x))});app.appendChild(dt)});
 }
 // Review of the new core answers (owner 2026-12-07): drafts from the page's own text, approve or edit, Publish after
 // the baseline. Nothing reaches a page before Publish.
 async function reviewCard(){
  var c=el('div',{class:'card'});c.appendChild(el('h2',null,'Core answers to review'));
  try{var r=await api('/review');
   c.appendChild(el('p',{class:r.to_review?'pill warn':'pill ok'},r.to_review?r.to_review+' new core answer(s) waiting for your approval':'Nothing waiting'));
   var a=el('a',{href:'#review'},'Open the review');a.onclick=function(e){e.preventDefault();location.hash='review';review()};var q=el('p');q.appendChild(a);c.appendChild(q);
   var l=el('label',null,'Reminder e-mail (drafts ready, baseline done, outcome) — up to 5, comma separated');var i=el('input',{type:'text','aria-label':'Reminder e-mail'});i.value=(r.emails||[]).join(', ');l.appendChild(i);c.appendChild(l);
   var b=el('button',{type:'button'},'Save e-mail'),m=el('span',{class:'muted',role:'status'});
   b.onclick=async function(){b.disabled=true;try{var x=await api('/settings',{method:'POST',body:JSON.stringify({emails:i.value})});m.textContent=' Saved: '+(x.emails.join(', ')||'no e-mail')}catch(e){m.textContent=' '+e.message}finally{b.disabled=false}};
   c.appendChild(b);c.appendChild(m)}catch(e){c.appendChild(el('p',{class:'muted'},e.message))}
  return c;
 }
 async function review(){
  var r=await api('/review');app.textContent='';
  var back=el('a',{href:'#'},'← All tests');back.onclick=function(e){e.preventDefault();location.hash='';list()};app.appendChild(back);
  app.appendChild(el('h2',null,'Core answers to review'));
  app.appendChild(el('p',{class:'muted'},'The server writes a draft per test page from the page’s own text only. Check it, edit it if needed, and approve. After the baseline you get an e-mail; then press Publish: only the answer paragraph is replaced in WordPress, after a backup. Nothing is published before that.'));
  if(!r.tests.length)app.appendChild(el('p',{class:'card muted'},'No running core answer tests.'));
  r.tests.forEach(function(t){var c=el('div',{class:'card'});c.appendChild(el('h3',null,t.name));
   var st=t.live_at?'Published and verified live on '+day(t.live_at)+'.':t.published_at?'Published on '+day(t.published_at)+'; waiting for the live check'+(t.verification&&t.verification.detail&&t.verification.detail.length?': '+t.verification.detail.map(function(x){return x.url+' — '+x.issue}).join('; '):'')+'.':
    'Baseline until '+day(t.publish_from)+'. Publish from '+day(t.publish_from)+'.';
   c.appendChild(el('p',{class:'muted'},st));
   t.pages.forEach(function(p){var b=el('div',{class:'card'});
    var h=el('p');var a=el('a',{href:p.url,target:'_blank',rel:'noopener'},p.url);h.appendChild(a);
    h.appendChild(el('span',{class:'pill '+(p.approved?'ok':p.core_after||p.core_draft?'warn':''),style:'margin-left:8px'},p.approved?' approved':p.core_after?' saved, not approved':p.core_draft?' draft':p.draft_attempts>=3?' no draft: write it yourself':' draft follows within the hour'));b.appendChild(h);
    b.appendChild(el('p',{class:'muted'},'Question: '+p.query));
    b.appendChild(el('p',{class:'muted'},'Current answer: '+(p.core_before||'—')));
    var ta=el('textarea',{rows:'4','aria-label':'New core answer for '+p.url});ta.value=p.core_after||p.core_draft||'';ta.disabled=!!t.published_at;b.appendChild(ta);
    (p.approved?[]:p.draft_issues||[]).forEach(function(x){b.appendChild(el('p',{class:'pill warn'},x))});
    if(!t.published_at){var ok=el('button',{type:'button'},p.approved?'Save changes':'Approve'),m=el('span',{class:'muted',role:'status'});
     ok.onclick=async function(){ok.disabled=true;m.textContent=' Checking…';try{await api('/'+t.id+'/approve',{method:'POST',body:JSON.stringify({page_id:p.id,text:ta.value})});review()}catch(e){m.textContent=' '+e.message}finally{ok.disabled=false}};
     b.appendChild(ok);b.appendChild(m)}
    c.appendChild(b)});
   if(!t.published_at){var pb=el('button',{type:'button'},'Publish');pb.disabled=!t.can_publish;var pm=el('span',{class:'muted',role:'status'});
    pm.textContent=t.can_publish?' Replaces only the answer paragraphs in WordPress, after a backup, then checks the pages live.':
     ' '+(!t.approved?'Approve every answer first. ':'')+(Date.parse(t.publish_from)>Date.now()?'Available from '+day(t.publish_from)+'. ':'')+(!t.wordpress?'WordPress access is not set up (GROWTH_TESTS_WP_CREDENTIALS in Railway): publish yourself and press “Change is published: verify it” on the test.':'');
    pb.onclick=async function(){pb.disabled=true;pm.textContent=' Publishing…';try{await api('/'+t.id+'/publish',{method:'POST',body:'{}'});review()}catch(e){pm.textContent=' '+e.message;pb.disabled=false}};
    c.appendChild(pb);c.appendChild(pm)}
   else if(t.backups){var rb=el('button',{type:'button'},'Put the old content back'),rm=el('span',{class:'muted',role:'status'});
    rb.onclick=async function(){if(!confirm('Put the backed-up WordPress content back? The test will then report the change as reverted.'))return;rb.disabled=true;try{await api('/'+t.id+'/restore',{method:'POST',body:'{}'});rm.textContent=' Restored.'}catch(e){rm.textContent=' '+e.message;rb.disabled=false}};
    c.appendChild(rb);c.appendChild(rm)}
   app.appendChild(c)});
 }
 async function list(){
  var d=await api('');app.textContent='';
  app.appendChild(await reviewCard());
  app.appendChild(await plannerCard());
  var c=el('div',{class:'card'});c.appendChild(el('h2',null,'Tests'));
  if(!d.tests.length)c.appendChild(el('p',{class:'muted'},'No tests yet.'));
  d.tests.forEach(function(t){var a=el('a',{href:'#'+t.id},t.name+' · '+(t.type==='INCOMING_LINKS'?'incoming links':'microsemantics')+' · '+t.status.toLowerCase());a.onclick=function(e){e.preventDefault();location.hash=t.id;show(t.id)};var p=el('p');p.appendChild(a);c.appendChild(p)});
  app.appendChild(c);
  var f=el('div',{class:'card'});f.appendChild(el('h2',null,'New test'));
  f.appendChild(el('p',{class:'muted'},'One question per page. Choose comparison pages before publishing: same search intent, page type and starting position. Pages as JSON: [{"url":…,"role":"TREATED"|"CONTROL","query":…,"sources":[…] (incoming links: the pages that will link),"core_before":…,"core_after":… (microsemantics)}]'));
  var fields=[['type','select',['INCOMING_LINKS','MICROSEMANTICS']],['name','input'],['cluster','input'],['country','input'],['language','input'],['device','select',['both','mobile','desktop']],['gsc_property','input'],['pages','textarea']];
  var vals={};fields.forEach(function(x){var l=el('label',null,x[0]);var i=x[1]==='select'?el('select'):el(x[1]);if(x[2])x[2].forEach(function(o){i.appendChild(el('option',{value:o},o))});if(x[0]==='pages')i.rows=8;vals[x[0]]=i;l.appendChild(i);f.appendChild(l)});
  var go=el('button',{type:'button'},'Create test (reads every page now: the starting fingerprint)'),msg=el('p',{class:'muted',role:'status'});
  go.onclick=async function(){go.disabled=true;msg.textContent='Reading pages…';try{var body={};for(var k in vals)body[k]=vals[k].value;body.pages=JSON.parse(body.pages||'[]');var r=await api('',{method:'POST',body:JSON.stringify(body)});location.hash=r.id;show(r.id)}catch(e){msg.textContent=e.message}finally{go.disabled=false}};
  f.appendChild(go);f.appendChild(msg);app.appendChild(f);
 }
 if(location.hash==='#review')review().catch(function(e){app.textContent=e.message});
 else if(/^#plan-\d+$/.test(location.hash))showPlan(location.hash.slice(6)).catch(function(e){app.textContent=e.message});
 else if(/^#\d+$/.test(location.hash))show(location.hash.slice(1));else list().catch(function(e){app.textContent=e.message});
}

// AI Overview checks: DataForSEO in its queue (default). Tests may pass a direct check function (aio) instead.
// What the owner can press on a test, and from when. The checks run by themselves; the report of the change is
// available from the planned end of the baseline; Search Console 28 days after the change was verified live.
function actionsOf(test,w,pages,now){
 const t=now.getTime(),iso=x=>x==null?null:new Date(x).toISOString();
 const missing=test.type==='MICROSEMANTICS'&&!test.change_published_at?pages.filter(p=>p.role==='TREATED'&&!String(p.core_after||'').trim()).length:0;
 const liveAt=test.change_live_at?Date.parse(test.change_live_at):null,gscFrom=liveAt===null?null:liveAt+28*R.DAY;
 return {run:{needed:false,note:'Runs by itself every hour (twice a week per question)'},
  published:{available:t>=w.baseline.planned_end&&!test.change_live_at&&test.status!=='DONE',from:iso(w.baseline.planned_end),missing_core_answers:missing,done:!!test.change_live_at},
  gsc:{available:!!test.gsc_property&&gscFrom!==null&&t>=gscFrom,from:iso(gscFrom),property:!!test.gsc_property}};
}
// Which Google account reads Search Console for the test log: the service account (its e-mail is not a secret and is what
// the owner adds as a user of the property) or an OAuth refresh token. Never a key.
function gscAccountOf(env){
 if(env.GSC_SERVICE_ACCOUNT_JSON)return {method:'service account',email:gsc.serviceAccountEmail(env)};
 if(env.GSC_GROWTH_SERVICE_ACCOUNT_KEY_FILE){try{return {method:'service account',email:JSON.parse(require('fs').readFileSync(env.GSC_GROWTH_SERVICE_ACCOUNT_KEY_FILE,'utf8')).client_email||null}}catch{return {method:'service account',email:null}}}
 if(env.GSC_GROWTH_REFRESH_TOKEN)return {method:'oauth',email:null};
 return {method:'none',email:null};
}
// Google's refusal plus what to do about it.
const gscRefusal=(e,account)=>{const m=String(e&&e.message||'unknown').replace(/Bearer\s+\S+/gi,'').replace(/ya29\.[\w.-]+/g,'').replace(/\s+/g,' ').slice(0,200);
 if(!/403|permission/i.test(m))return m;
 return m+' — add '+(account&&account.email?account.email:'the Google account of the server')+' as a user of this property in Search Console (Settings → Users and permissions → Add user; Restricted is enough)'};

// Reminder e-mails of the test log go to the addresses the owner set on the page (Brevo, the platform's own sender).
async function brevoMail({to,subject,html}){
 const key=process.env.BREVO_API_KEY||'';if(!key)return false;
 const r=await fetch('https://api.brevo.com/v3/smtp/email',{method:'POST',signal:AbortSignal.timeout(10000),headers:{'Content-Type':'application/json','api-key':key},
  body:JSON.stringify({to:to.map(email=>({email})),sender:{email:process.env.FROM_EMAIL||'info@contentscale.site',name:'ContentScale'},subject,htmlContent:html})});
 return r.ok;
}
const escHtml=t=>String(t).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

function registerGrowthTests(app,pool,{adminKey=adminKeyOf(process.env),readHtml=fetchPublicGrowthHtml,aio=null,
 queue=aio?null:{submit:q=>AIO.submitCheck(q),fetch:id=>AIO.fetchCheck(id),configured:()=>AIO.configured(),balance:()=>AIO.balance(),
  many:(list,onProgress)=>AIO.checkMany(list,{onProgress})},
 rank=aio?null:(q=>AIO.rankCheck(q)),budgetUsd=Number(process.env.DATAFORSEO_BUDGET_USD)||1,
 inventoryReader=require('../growth-wordpress-inventory.cjs').readLiveWordPressInventory,
 gscRowsReader=(property,token)=>require('../gsc-client.js').getQueryPages(property,{days:90},token),
 gscTokenProvider=()=>require('../tracker-growth-gsc-direct.cjs').gscToken(),gscReader,gscAccount=gscAccountOf(process.env),
 draftWriter=DL.gemini(),wpFor=origin=>{const c=WP.credentials(origin);return c?WP.client({origin,user:c.user,password:c.password}):null},
 sendMail=brevoMail,appUrl=process.env.APP_URL||'https://app.contentscale.site',now=()=>new Date(),schedule=true}={}){
 const headers=res=>res.set('Cache-Control','private, no-store').set('X-Robots-Tag','noindex').set('Referrer-Policy','no-referrer').set('Content-Security-Policy',"frame-ancestors 'none'");
 const owner=(req,res,next)=>{headers(res);if(!ownerSessionValid(req,adminKey))return res.status(404).json({success:false,error:'Not found'});next()};
 const ready=ensure(pool).catch(()=>{});
 const load=async(id)=>(await pool.query('SELECT * FROM growth_tests WHERE id=$1',[id])).rows[0];
 app.get('/owner/tests',(req,res)=>{headers(res);if(!ownerSessionValid(req,adminKey))return res.redirect('/owner');res.type('html').send(PAGE)});
 app.get('/owner/tests.js',(req,res)=>{headers(res);if(!ownerSessionValid(req,adminKey))return res.status(404).end();res.type('js').send('('+client.toString()+')()')});
 app.get('/api/owner/tests',owner,async(req,res)=>{await ready;
  const rows=(await pool.query('SELECT id,type,name,status,started_at,change_live_at FROM growth_tests ORDER BY id DESC LIMIT 100')).rows;res.json({success:true,tests:rows})});

 app.get('/api/owner/tests/review',owner,async(req,res)=>{await ready;
  const ts=(await pool.query("SELECT * FROM growth_tests WHERE type='MICROSEMANTICS' AND status='RUNNING' ORDER BY id")).rows;
  const tests=[];for(const t of ts)tests.push(await reviewOf(t));
  const open=tests.reduce((n,x)=>n+(x.published_at?0:x.pages.filter(p=>!p.approved).length),0);
  res.json({success:true,tests,to_review:open,emails:(await getSetting('notify_emails'))||[]})});
 // Pages of all stored tests, for the register (no page twice in running tests, never the same test type twice).
 const registerRows=async()=>(await pool.query(`SELECT t.name,t.type,t.status,p.url,p.role,p.sources FROM growth_tests t JOIN growth_test_pages p ON p.test_id=t.id`)).rows;
 // Creates one test after checking it completely. Returns [status, body].
 async function createTest(body,{planId=null}={}){
  if(queue&&!queue.configured())return [409,{success:false,issues:['AI Overview checks are not possible: DataForSEO is not configured (DATAFORSEO_LOGIN and DATAFORSEO_PASSWORD in Railway)']}];
  const issues=R.validateTest(body);
  if(!issues.length&&body.gsc_property&&!gsc.propertyForSite(body.gsc_property,new URL(body.pages[0].url).origin))issues.push('gsc_property: not a property of this site');
  if(issues.length)return [400,{success:false,issues}];
  // A page is never in two running tests (as test, comparison or linking page) and never gets the same test type twice.
  const reg=P.buildRegister(await registerRows());
  for(const p of body.pages){
   for(const u of [p.url,...(p.role==='TREATED'?(p.sources||[]):[])]){const e=reg.get(R.pageKey(u));
    if(e&&e.running)issues.push(u+' is already in the running test “'+e.running+'”')}
   const e=reg.get(R.pageKey(p.url));if(e&&e.done.includes(body.type))issues.push(p.url+' already had this type of test')}
  if(issues.length)return [400,{success:false,issues:[...new Set(issues)]}];
  // The starting situation: every page fully readable, the change not there yet. A link that already exists or a new
  // answer that is already on the page cannot be measured as a change.
  const prints=[],baselines=[],problems=[];
  for(const p of body.pages){
   const r=await readHtml(p.url,{redirects:0,limit:1500000}).catch(()=>null);
   if(!readable(r))return [422,{success:false,issues:['page could not be read completely: '+p.url]}];
   const page={...p,sources:p.role==='TREATED'?(p.sources||[]):[]};
   let base=null;
   if(p.role==='TREATED'&&body.type==='INCOMING_LINKS'){base={sources:{}};
    for(const s of page.sources){const x=await readHtml(s,{redirects:0,limit:1500000}).catch(()=>null);
     if(!readable(x))return [422,{success:false,issues:['linking page could not be read completely: '+s]}];
     base.sources[s]=R.linksTo(x.html,s,p.url);
     if(base.sources[s])problems.push(s+' already links to '+p.url+': choose a page that does not link yet')}}
   if(p.role==='TREATED'&&body.type==='MICROSEMANTICS'){base={core:R.coreAnswerState(r.html,{before:p.core_before,after:p.core_after})};
    if(!base.core.before_found)problems.push('the current core answer was not found on '+p.url+': copy it exactly as it is on the page');
    if(base.core.after_found)problems.push('the new core answer is already on '+p.url)}
   prints.push(R.guardPrint(r.html,page,body.type));baselines.push(base&&{...base,read_at:now().toISOString()});
  }
  if(problems.length)return [400,{success:false,issues:problems}];
  const db=await pool.connect();let t;
  try{
   await db.query('BEGIN');
   t=(await db.query(`INSERT INTO growth_tests(type,name,cluster,country,language,device,gsc_property,started_at,plan_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
    [body.type,String(body.name).trim().slice(0,160),String(body.cluster||'').trim().slice(0,160)||null,body.country,body.language,body.device,body.gsc_property||null,now(),planId])).rows[0];
   for(let i=0;i<body.pages.length;i++){const p=body.pages[i];
    await db.query('INSERT INTO growth_test_pages(test_id,url,role,query,sources,core_before,core_after,fingerprint,baseline,why) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
     [t.id,p.url,p.role,String(p.query).trim().slice(0,300),JSON.stringify(p.role==='TREATED'?(p.sources||[]):[]),p.core_before||null,p.core_after||null,JSON.stringify(prints[i]),
      baselines[i]?JSON.stringify(baselines[i]):null,p.why?JSON.stringify(p.why):null])}
   await db.query('COMMIT');
  }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e}finally{db.release()}
  return [200,{success:true,id:Number(t.id)}];
 }
 app.post('/api/owner/tests',owner,async(req,res)=>{await ready;
  try{const [code,out]=await createTest(req.body||{});res.status(code).json(out)}catch(e){res.status(503).json({success:false,error:'Temporarily unavailable'})}});
 // ---- Test planner (owner 2026-12-06): plan the tests of a whole site, with the reasons. Runs in the background. ----
 // AI Overview check of the planner: all questions at once (the queue), or one by one with a direct check function.
 const aioBatch=queue?(list,onProgress)=>queue.many(list,onProgress):async list=>{const results=[];for(const q of list)results.push(await aio(q).catch(()=>({status:'FAILED',error:'check failed'})));return {results,cost:0}};
 const planReaders={inventory:inventoryReader,readHtml,aioBatch,rank,gscRows:gscRowsReader,gscTokenProvider};
 // Provider state for the owner page: DataForSEO configured, balance, spent by the test log, budget; Serper for positions.
 app.get('/api/owner/tests/provider',owner,async(req,res)=>{await ready;
  const spent=await spentUsd(pool).catch(()=>null);
  res.json({success:true,provider:queue?'dataforseo':'direct',configured:queue?queue.configured():true,balance:queue?await queue.balance().catch(()=>null):null,
   spent_usd:spent,budget_usd:Number.isFinite(budgetUsd)?budgetUsd:null,positions:rank?(AIO.serperKey()?'serper':'not configured'):'none',gsc:gscAccount,drafts:!!draftWriter,mail:sendMail===brevoMail?!!process.env.BREVO_API_KEY:!!sendMail})});
 app.get('/api/owner/tests/plans',owner,async(req,res)=>{await ready;
  const rows=(await pool.query('SELECT id,site,status,progress,error,created_at FROM growth_test_plans ORDER BY id DESC LIMIT 20')).rows;res.json({success:true,plans:rows})});
 app.post('/api/owner/tests/plans',owner,async(req,res)=>{await ready;try{
  const b=req.body||{},issues=[];let site;
  try{site=new URL(b.site);if(site.protocol!=='https:')throw 0}catch{issues.push('site: an https address')}
  if(!/^[a-z]{2}$/.test(b.country||''))issues.push('country');if(!/^[a-z]{2}$/.test(b.language||''))issues.push('language');
  if(!R.DEVICE_CHOICES.includes(b.device))issues.push('device');
  if(b.gsc_property&&site&&!gsc.propertyForSite(b.gsc_property,site.origin))issues.push('gsc_property: not a property of this site');
  if(b.gsc_csv&&String(b.gsc_csv).length>3000000)issues.push('gsc_csv: too large');
  let gscData=null;
  if(!issues.length&&b.gsc_csv){try{gscData=P.gscFromCsv(b.gsc_csv)}catch{issues.push('gsc_csv: a Search Console “Pages” export (CSV) with the columns page and impressions')}}
  if(queue&&!queue.configured())issues.push('AI Overview checks are not possible: DataForSEO is not configured (DATAFORSEO_LOGIN and DATAFORSEO_PASSWORD in Railway)');
  if(issues.length)return res.status(400).json({success:false,issues});
  if(site&&/perfectroofingteam\.com$/i.test(site.hostname))return res.status(400).json({success:false,issues:['Perfect Roofing Team is the protected baseline: it is never a test site']});
  const params={site:site.origin,country:b.country,language:b.language,device:b.device,gsc_property:b.gsc_property||null,gsc:b.gsc_csv?'uploaded':b.gsc_property?'connected':'none',
   overrides:b.overrides&&typeof b.overrides==='object'?Object.fromEntries(Object.entries(b.overrides).filter(([,v])=>R.TYPES.includes(v)).slice(0,50)):{},from_plan:Number(b.from_plan)||null};
  const plan=(await pool.query("INSERT INTO growth_test_plans(site,params,status,progress) VALUES($1,$2,'RUNNING',$3) RETURNING id",[params.site,params,{step:'start'}])).rows[0];
  setImmediate(()=>runPlan(Number(plan.id),params,gscData).catch(()=>{}));
  res.json({success:true,id:Number(plan.id)});
 }catch(e){res.status(503).json({success:false,error:'Temporarily unavailable'})}});
 async function runPlan(id,params,gscData){
  const set=(status,fields)=>pool.query('UPDATE growth_test_plans SET status=$2,progress=COALESCE($3,progress),result=COALESCE($4,result),error=$5 WHERE id=$1',
   [id,status,fields.progress||null,fields.result||null,fields.error||null]);
  try{
   let gscNote=params.gsc;
   if(!gscData&&params.gsc_property){
    // The reason is kept (live 2026-12-06 the plan only said "connection failed"): no Search Console access configured, or
    // Google's own answer (e.g. the service account is not a user of this property). Never a key or a token.
    let token=null;try{token=await planReaders.gscTokenProvider()}catch{token=null}
    if(!token)gscNote='not connected: no Search Console access is configured on the server';
    else try{gscData=P.gscFromRows(await planReaders.gscRows(params.gsc_property,token))}
    catch(e){gscNote='connection failed: '+gscRefusal(e,gscAccount);gscData=null}
   }
   const rows=await registerRows();const register=P.buildRegister(rows);
   const runningClusterUrls=new Set(rows.filter(r=>r.status!=='DONE').map(r=>R.pageKey(r.url)));
   let aioCache=new Map();
   if(params.from_plan){const prev=(await pool.query('SELECT result FROM growth_test_plans WHERE id=$1',[params.from_plan])).rows[0];
    if(prev&&prev.result&&Array.isArray(prev.result.aio_cache))aioCache=new Map(prev.result.aio_cache)}
   let last=0;
   const left=Number.isFinite(budgetUsd)?Math.max(0,budgetUsd-await spentUsd(pool)):Infinity;
   const maxChecks=Number.isFinite(left)?Math.floor(left/MAX_CHECK_COST):Infinity;
   const result=await P.planSite({maxChecks,site:params.site,country:params.country,language:params.language,device:params.device,gsc:gscData,register,runningClusterUrls,
    overrides:params.overrides,aioCache,inventory:planReaders.inventory,readHtml:planReaders.readHtml,aioBatch:planReaders.aioBatch,rank:planReaders.rank,now:now(),
    progress:pr=>{const t=Date.now();if(t-last>1500){last=t;pool.query('UPDATE growth_test_plans SET progress=$2 WHERE id=$1',[id,pr]).catch(()=>{})}}});
   result.gsc=gscNote;
   await set('DONE',{result,progress:{step:'done'}});
  }catch(e){
   const msg={PROTECTED_SITE:'Perfect Roofing Team is the protected baseline',INVENTORY_EMPTY:'No pages found: the site’s WordPress page list could not be read',
    AIO_UNAVAILABLE:'No AI Overview check succeeded'+(e&&e.detail?': '+e.detail:''),BUDGET:'The AI Overview budget is used up'}[e&&e.message]||'The plan could not be made';
   await set('FAILED',{error:msg}).catch(()=>{});
  }
 }
 app.get('/api/owner/tests/plans/:id',owner,async(req,res)=>{await ready;
  const p=(await pool.query('SELECT * FROM growth_test_plans WHERE id=$1',[Number(req.params.id)])).rows[0];
  if(!p)return res.status(404).json({success:false,error:'Not found'});
  const {aio_cache,...result}=p.result||{};
  res.json({success:true,plan:{id:Number(p.id),site:p.site,params:p.params,status:p.status,progress:p.progress,error:p.error,result:p.result?result:null}})});
 // Search Console export (ZIP or CSV from Performance → Export) added to an existing plan without reading the site again
 // (owner 2026-12-06). Questions are matched to pages by their words (the export has no page per question); a changed
 // question gets its AI Overview check (and position) again. Tests already created from the plan keep their questions.
 app.post('/api/owner/tests/plans/:id/gsc-export',owner,async(req,res)=>{await ready;try{
  const p=(await pool.query('SELECT * FROM growth_test_plans WHERE id=$1',[Number(req.params.id)])).rows[0];
  if(!p)return res.status(404).json({success:false,error:'Not found'});
  if(p.status!=='DONE'||!p.result)return res.status(409).json({success:false,error:'The plan is not ready'});
  const b=req.body||{},raw=Buffer.from(String(b.file_base64||''),'base64');
  if(!raw.length||raw.length>4e6)return res.status(400).json({success:false,error:'Upload the Search Console export: the ZIP (or one CSV), at most 4 MB'});
  let parsed;
  try{const files=raw.readUInt32LE(0)===0x04034b50?GX.readZip(raw):{[String(b.name||'export.csv')]:raw.toString('utf8')};parsed=GX.parseExport(files)}
  catch(e){return res.status(400).json({success:false,error:'This is not a Search Console export (Performance → Export → Download CSV, as ZIP)'})}
  await pool.query("UPDATE growth_test_plans SET status='RUNNING',progress=$2 WHERE id=$1",[p.id,{step:'gsc'}]);
  setImmediate(()=>applyExport(Number(p.id),parsed).catch(async()=>{await pool.query("UPDATE growth_test_plans SET status='DONE',progress=$2 WHERE id=$1",[p.id,{step:'done'}]).catch(()=>{})}));
  res.json({success:true,id:Number(p.id),pages:parsed.pages.size,queries:parsed.queries.length});
 }catch(e){res.status(503).json({success:false,error:'Temporarily unavailable'})}});
 async function applyExport(id,parsed){
  const plan=(await pool.query('SELECT * FROM growth_test_plans WHERE id=$1',[id])).rows[0];const result=plan.result;const day=now().toISOString().slice(0,10);
  const open=result.tests.filter(t=>!t.created_test_id);
  const pages=open.flatMap(t=>t.pages.map(x=>({x,words:x.query+' '+new URL(x.url).pathname.replace(/[-/]/g,' ')})));
  const matched=parsed.has.queries?GX.matchQueries(pages.map(o=>({url:o.x.url,words:o.words})),parsed.queries):new Map();
  const taken=new Set(result.tests.flatMap(t=>t.pages.map(x=>x.query.toLowerCase())));
  const changed=[];
  for(const {x} of pages){
   const g=parsed.pages.get(R.pageKey(x.url));
   x.why=x.why.filter(w=>!/\(Search Console export\)$/.test(w));
   if(g)x.why.push(g.impressions+' impressions, '+g.clicks+' clicks'+(g.position!=null?', position '+g.position:'')+' (Search Console export)');
   const q=matched.get(x.url);
   if(q&&q.query.toLowerCase()!==x.query.toLowerCase()&&!taken.has(q.query.toLowerCase())){taken.delete(x.query.toLowerCase());taken.add(q.query.toLowerCase());
    x.previous_query=x.query;x.query=q.query;x.query_source='Search Console export: '+q.impressions+' impressions; matched to this page by its words (the export has no page per question)';changed.push(x)}
  }
  // AI Overview (and position) again for the changed questions only, within the budget.
  const devices=R.devicesOf({device:result.device});
  const left=Number.isFinite(budgetUsd)?Math.max(0,budgetUsd-await spentUsd(pool)):Infinity;
  const fit=Number.isFinite(left)?Math.floor(left/MAX_CHECK_COST/devices.length):changed.length;
  const check=changed.slice(0,fit),asks=check.flatMap(x=>devices.map(d=>({query:x.query,country:result.country,language:result.language,device:d})));
  const {results,cost}=asks.length?await aioBatch(asks,pr=>pool.query('UPDATE growth_test_plans SET progress=$2 WHERE id=$1',[id,{step:'aio',...pr}]).catch(()=>{})):{results:[],cost:0};
  for(const [i,x] of check.entries()){const got=results.slice(i*devices.length,(i+1)*devices.length).filter(r=>r&&r.status==='OK');
   x.why=x.why.filter(w=>!/^AI Overview|^now #|^now not in the top/.test(w));
   x.why.unshift(!got.length?'AI Overview not checked for “'+x.query+'”':got.some(r=>r.aio_present)?'AI Overview seen for “'+x.query+'”':'No AI Overview for “'+x.query+'” on '+day+': little to measure, consider another question');
   if(rank){const rr=await rank({query:x.query,country:result.country,language:result.language}).catch(()=>null);
    if(rr&&rr.status==='OK'){const pos=R.organicPosition(rr.organic,x.url);x.why.splice(1,0,pos?'now #'+pos+' in Google for this question':'now not in the top 100 for this question')}}}
  for(const x of changed.slice(fit))x.why.unshift('AI Overview not checked for “'+x.query+'” (budget)');
  result.gsc='export: '+parsed.pages.size+' pages, '+parsed.queries.length+' questions; '+changed.length+' questions changed';
  result.cost=Math.round(((result.cost||0)+cost)*10000)/10000;
  await pool.query("UPDATE growth_test_plans SET status='DONE',progress=$2,result=$3 WHERE id=$1",[id,{step:'done'},result]);
 }
 // Creates one proposed test of a plan. Every check of a normal test runs again (register, starting situation).
 app.post('/api/owner/tests/plans/:id/create',owner,async(req,res)=>{await ready;try{
  const p=(await pool.query('SELECT * FROM growth_test_plans WHERE id=$1',[Number(req.params.id)])).rows[0];
  const i=Number((req.body||{}).index);
  if(!p||p.status!=='DONE'||!p.result||!Array.isArray(p.result.tests)||!p.result.tests[i])return res.status(404).json({success:false,error:'Not found'});
  const t=p.result.tests[i];
  // The owner may correct a question before the test starts (a question taken from an H1 is not always what people search).
  const edits=(req.body||{}).queries&&typeof (req.body||{}).queries==='object'?req.body.queries:{};
  const queryOf=x=>{const e=String(edits[x.url]||'').replace(/\s+/g,' ').trim().slice(0,300);return e&&e.toLowerCase()!==String(x.query).toLowerCase()?{query:e,query_source:'corrected by the owner (AI Overview not checked yet)'}:{query:x.query,query_source:x.query_source}};
  if(t.created_test_id)return res.status(409).json({success:false,error:'This test was already created',id:t.created_test_id});
  const body={type:t.type,name:t.name,cluster:t.cluster,country:t.country,language:t.language,device:t.device,gsc_property:p.params.gsc_property||undefined,
   pages:t.pages.map(x=>({url:x.url,role:x.role,query:queryOf(x).query,sources:x.sources,core_before:x.core_before,
    why:{reasons:x.why,draw:x.draw,query_source:queryOf(x).query_source,sources:x.source_detail||[],type_why:t.type_why,plan_id:Number(p.id)}}))};
  // Plans made before the byline fix may hold an author/date line or an intro as the core answer: read the page again.
  for(const x of body.pages)if(x.core_before&&P.notCoreAnswer(x.core_before)){
   const r=await readHtml(x.url,{redirects:0,limit:1500000}).catch(()=>null);
   x.core_before=readable(r)?P.pageFacts(x.url,r.html).answer:'';
   if(!x.core_before)return res.status(409).json({success:false,error:'No core answer found on '+x.url+': make a new plan'})}
  const [code,out]=await createTest(body,{planId:Number(p.id)});
  if(code===200)await pool.query(`UPDATE growth_test_plans SET result=jsonb_set(result,$2,$3::jsonb) WHERE id=$1`,[p.id,['tests',String(i),'created_test_id'],JSON.stringify(out.id)]);
  // The drafts of the new core answers start right away (in the background); the owner reviews them during the baseline.
  if(code===200)load(out.id).then(x=>x&&writeDrafts(x)).catch(()=>{});
  res.status(code).json(out);
 }catch(e){res.status(503).json({success:false,error:'Temporarily unavailable'})}});
 const byId=fn=>[owner,async(req,res)=>{await ready;const t=await load(Number(req.params.id));if(!t)return res.status(404).json({success:false,error:'Not found'});
  try{await fn(t,req,res)}catch(e){res.status(503).json({success:false,error:'Temporarily unavailable'})}}];
 app.get('/api/owner/tests/:id',...byId(async(t,req,res)=>res.json({success:true,...await summary(pool,t,now())})));
 app.post('/api/owner/tests/:id/run',...byId(async(t,req,res)=>{const x=await runTest(pool,t,{now:now(),readHtml,aio,queue,rank,budgetUsd});await writeDrafts(x).catch(()=>{});res.json({success:true,...await summary(pool,x,now())})}));
 app.post('/api/owner/tests/:id/published',...byId(async(t,req,res)=>{
  if(t.type==='MICROSEMANTICS'&&!t.change_published_at){
   const missing=(await pool.query("SELECT url FROM growth_test_pages WHERE test_id=$1 AND role='TREATED' AND (core_after IS NULL OR core_after='')",[t.id])).rows;
   if(missing.length)return res.status(409).json({success:false,error:'Add the new core answer first for: '+missing.map(x=>x.url).join(', ')})}
  if(!t.change_published_at&&now().getTime()<R.windows(t).baseline.planned_end){const from=new Date(R.windows(t).baseline.planned_end).toISOString().slice(0,10);
   return res.status(409).json({success:false,error:'Available from '+from+': the baseline runs until then; change the pages only after that'})}
  if(!t.change_published_at)t=(await pool.query('UPDATE growth_tests SET change_published_at=$2 WHERE id=$1 RETURNING *',[t.id,now()])).rows[0];
  const x=await runTest(pool,t,{now:now(),readHtml,aio,queue,rank,budgetUsd});res.json({success:true,...await summary(pool,x,now())})}));
 // The new core answer of a planned microsemantics test, before publication: different from the current answer and not
 // on the page yet. It is what the verification looks for later.
 app.post('/api/owner/tests/:id/core-answer',...byId(async(t,req,res)=>{
  if(t.type!=='MICROSEMANTICS')return res.status(409).json({success:false,error:'Only for microsemantics tests'});
  if(t.change_published_at)return res.status(409).json({success:false,error:'The change was already reported as published'});
  const p=(await pool.query("SELECT * FROM growth_test_pages WHERE id=$1 AND test_id=$2 AND role='TREATED'",[Number((req.body||{}).page_id),t.id])).rows[0];
  if(!p)return res.status(404).json({success:false,error:'Not found'});
  const after=DL.withLabel(p.core_before,String((req.body||{}).core_after||'').replace(/\s+/g,' ').trim().slice(0,1200));
  if(R.coreAnswerIssue(p.core_before,after))return res.status(400).json({success:false,error:'The new core answer must differ from the current one and may not contain it'});
  const r=await readHtml(p.url,{redirects:0,limit:1500000}).catch(()=>null);
  if(!readable(r))return res.status(422).json({success:false,error:'page could not be read completely: '+p.url});
  if(R.coreAnswerState(r.html,{before:p.core_before,after}).after_found)return res.status(400).json({success:false,error:'The new core answer is already on the page'});
  // The owner's own text: a link is refused (links are a frozen part); numbers are the owner's to vouch for.
  const hard=DL.issues({before:p.core_before,after,pageText:mainText(r.html)}).filter(x=>/^contains a link/.test(x));
  if(hard.length)return res.status(400).json({success:false,error:hard.join('; ')});
  await pool.query('UPDATE growth_test_pages SET core_after=$2,core_approved_at=$3 WHERE id=$1',[p.id,after,now()]);
  res.json({success:true,...await summary(pool,t,now())})}));
 // Search Console property for a running test (e.g. once access was granted): saved only when Google lets the server read it.
 app.post('/api/owner/tests/:id/gsc-property',...byId(async(t,req,res)=>{
  const prop=String((req.body||{}).property||'').trim();
  const site=(await pool.query('SELECT url FROM growth_test_pages WHERE test_id=$1 ORDER BY id LIMIT 1',[t.id])).rows[0];
  if(!prop||!site||!gsc.propertyForSite(prop,new URL(site.url).origin))return res.status(400).json({success:false,error:'not a property of this site'});
  const token=await Promise.resolve().then(()=>gscTokenProvider()).catch(()=>null);
  if(!token)return res.status(503).json({success:false,error:'No Search Console access is configured on the server'});
  try{await gscRowsReader(prop,token)}catch(e){return res.status(409).json({success:false,error:gscRefusal(e,gscAccount)})}
  t=(await pool.query('UPDATE growth_tests SET gsc_property=$2 WHERE id=$1 RETURNING *',[t.id,prop])).rows[0];
  res.json({success:true,...await summary(pool,t,now())})}));
 app.post('/api/owner/tests/:id/gsc',...byId(async(t,req,res)=>{
  if(!t.change_live_at)return res.status(409).json({success:false,error:'The change is not verified live yet'});
  if(!t.gsc_property)return res.status(409).json({success:false,error:'No Search Console property for this test'});
  const token=await gscTokenProvider().catch(()=>null);if(!token)return res.status(503).json({success:false,error:'Search Console is not configured'});
  const pages=(await pool.query('SELECT * FROM growth_test_pages WHERE test_id=$1',[t.id])).rows;
  for(const p of pages){const m=await gsc.measureLink({measurement:p.gsc,appliedAt:t.change_live_at,property:t.gsc_property,pageUrl:p.url,query:p.query,token,now:now(),reader:gscReader});
   await pool.query('UPDATE growth_test_pages SET gsc=$2 WHERE id=$1',[p.id,JSON.stringify(m)])}
  res.json({success:true,...await summary(pool,t,now())})}));
 // ---- Core answers on autopilot (owner 2026-12-07: "everything automatic, I only review"; publication: "b") ----
 const originOf=u=>{try{return new URL(u).origin}catch{return ''}};
 const getSetting=async k=>{const r=(await pool.query('SELECT value FROM growth_test_settings WHERE key=$1',[k])).rows[0];return r?r.value:null};
 // One draft per test page without an answer, from the page's own text (at most 3 attempts per page).
 async function writeDrafts(t,{limit=10}={}){
  if(!draftWriter||t.type!=='MICROSEMANTICS'||t.change_published_at||t.status!=='RUNNING')return 0;
  const todo=(await pool.query("SELECT * FROM growth_test_pages WHERE test_id=$1 AND role='TREATED' AND core_after IS NULL AND core_draft IS NULL AND core_draft_attempts<3 ORDER BY id LIMIT $2",[t.id,limit])).rows;
  let n=0;
  for(const p of todo){
   await pool.query('UPDATE growth_test_pages SET core_draft_attempts=core_draft_attempts+1 WHERE id=$1',[p.id]);
   const r=await readHtml(p.url,{redirects:0,limit:1500000}).catch(()=>null);if(!readable(r))continue;
   const d=await DL.writeDraft({question:p.query,before:p.core_before,pageText:mainText(r.html),language:t.language},{generate:draftWriter}).catch(()=>null);
   if(!d||!d.draft)continue;
   await pool.query('UPDATE growth_test_pages SET core_draft=$2,core_draft_issues=$3,core_draft_at=$4 WHERE id=$1',[p.id,d.draft,JSON.stringify(d.issues),now()]);n++}
  return n;
 }
 // Everything the owner reviews: per running microsemantics test, the test pages with the current answer, the draft,
 // the approved answer and whether the test can be published (and from when).
 async function reviewOf(t){
  const pages=(await pool.query("SELECT * FROM growth_test_pages WHERE test_id=$1 AND role='TREATED' ORDER BY id",[t.id])).rows;
  const from=R.windows(t).baseline.planned_end,approved=pages.every(p=>p.core_after&&p.core_approved_at);
  const wp=!!(pages[0]&&wpFor(originOf(pages[0].url)));
  const backups=(await pool.query('SELECT COUNT(*)::int AS n FROM growth_test_backups WHERE test_id=$1 AND restored_at IS NULL',[t.id])).rows[0].n;
  return {id:Number(t.id),name:t.name,published_at:t.change_published_at,live_at:t.change_live_at,verification:t.verification,publish_from:new Date(from).toISOString(),
   wordpress:wp,backups,
   can_publish:!t.change_published_at&&now().getTime()>=from&&approved&&wp,approved,
   pages:pages.map(p=>({id:Number(p.id),url:p.url,query:p.query,core_before:p.core_before,core_draft:p.core_draft,draft_issues:p.core_draft_issues||[],
    draft_attempts:p.core_draft_attempts,core_after:p.core_after,approved:!!(p.core_after&&p.core_approved_at)}))};
 }
 // Approve the draft or the owner's edited text: the label of the current answer is kept; links and numbers that are not
 // on the page are refused; the answer may not be on the page yet.
 app.post('/api/owner/tests/:id/approve',...byId(async(t,req,res)=>{
  if(t.type!=='MICROSEMANTICS')return res.status(409).json({success:false,error:'Only for microsemantics tests'});
  if(t.change_published_at)return res.status(409).json({success:false,error:'The change was already published'});
  const p=(await pool.query("SELECT * FROM growth_test_pages WHERE id=$1 AND test_id=$2 AND role='TREATED'",[Number((req.body||{}).page_id),t.id])).rows[0];
  if(!p)return res.status(404).json({success:false,error:'Not found'});
  const text=DL.withLabel(p.core_before,String((req.body||{}).text||p.core_after||p.core_draft||'').replace(/\s+/g,' ').trim().slice(0,1200));
  if(!text)return res.status(400).json({success:false,error:'No answer to approve yet'});
  if(R.coreAnswerIssue(p.core_before,text))return res.status(400).json({success:false,error:'The new core answer must differ from the current one and may not contain it'});
  const r=await readHtml(p.url,{redirects:0,limit:1500000}).catch(()=>null);
  if(!readable(r))return res.status(422).json({success:false,error:'page could not be read completely: '+p.url});
  // A link is always refused. Numbers that are not on the page are refused in the AI's draft; in text the owner wrote or
  // edited they are the owner's own facts.
  const asDraft=!!p.core_draft&&text===DL.withLabel(p.core_before,p.core_draft);
  const hard=DL.issues({before:p.core_before,after:text,pageText:mainText(r.html)}).filter(x=>/^contains a link/.test(x)||(asDraft&&/^numbers that are not on the page/.test(x)));
  if(hard.length)return res.status(400).json({success:false,error:hard.join('; ')});
  if(R.coreAnswerState(r.html,{before:p.core_before,after:text}).after_found)return res.status(400).json({success:false,error:'The new core answer is already on the page'});
  await pool.query('UPDATE growth_test_pages SET core_after=$2,core_approved_at=$3 WHERE id=$1',[p.id,text,now()]);
  res.json({success:true,review:await reviewOf(t)})}));
 // Publish (the owner's button, after the baseline): every approved answer is placed in WordPress or none is. The stored
 // content is backed up first; a failed save puts back what was already saved. Then the change is verified live.
 app.post('/api/owner/tests/:id/publish',...byId(async(t,req,res)=>{
  if(t.type!=='MICROSEMANTICS')return res.status(409).json({success:false,error:'Only for microsemantics tests'});
  if(t.change_published_at)return res.status(409).json({success:false,error:'Already published on '+String(t.change_published_at.toISOString?t.change_published_at.toISOString():t.change_published_at).slice(0,10)});
  const from=R.windows(t).baseline.planned_end;
  if(now().getTime()<from)return res.status(409).json({success:false,error:'Available from '+new Date(from).toISOString().slice(0,10)+': the baseline runs until then'});
  const pages=(await pool.query("SELECT * FROM growth_test_pages WHERE test_id=$1 AND role='TREATED' ORDER BY id",[t.id])).rows;
  const open=pages.filter(p=>!p.core_after||!p.core_approved_at);
  if(open.length)return res.status(409).json({success:false,error:'Approve the new core answer first for: '+open.map(p=>p.url).join(', ')});
  const wp=wpFor(originOf(pages[0].url));
  if(!wp)return res.status(409).json({success:false,error:'No WordPress access for '+originOf(pages[0].url)+': set GROWTH_TESTS_WP_CREDENTIALS in Railway (an application password)'});
  // 1. Everything prepared before anything is written.
  const plan=[];
  for(const p of pages){let w;
   try{w=await wp.find(p.url)}catch(e){return res.status(502).json({success:false,error:p.url+': '+e.message})}
   if(!w||typeof w.raw!=='string')return res.status(409).json({success:false,error:p.url+': not found in WordPress'});
   let raw;try{raw=WP.replaceAnswer(w.raw,p.core_before,p.core_after)}catch(e){
    return res.status(409).json({success:false,error:p.url+': '+(e.message==='ANSWER_FOUND_TWICE'?'the current answer is in the page more than once':'the current answer was not found in the WordPress content (was the page edited?)')})}
   plan.push({p,w,raw})}
  // 2. Backup, then save one by one; undo on failure.
  for(const x of plan)await pool.query('INSERT INTO growth_test_backups(test_id,page_id,wp_type,wp_id,content_raw,modified) VALUES($1,$2,$3,$4,$5,$6)',[t.id,x.p.id,x.w.type,x.w.id,x.w.raw,x.w.modified||null]);
  const saved=[];
  for(const x of plan){try{await wp.save(x.w.type,x.w.id,x.raw);saved.push(x)}catch(e){
   for(const y of saved)await wp.save(y.w.type,y.w.id,y.w.raw).catch(()=>{});
   await pool.query('UPDATE growth_test_backups SET restored_at=$2 WHERE test_id=$1 AND restored_at IS NULL',[t.id,now()]);
   return res.status(502).json({success:false,error:x.p.url+': '+e.message+' — nothing was changed'})}}
  t=(await pool.query("UPDATE growth_tests SET change_published_at=$2,published_by='server' WHERE id=$1 RETURNING *",[t.id,now()])).rows[0];
  const x=await runTest(pool,t,{now:now(),readHtml,aio,queue,rank,budgetUsd});
  res.json({success:true,review:await reviewOf(x),...await summary(pool,x,now())})}));
 // Put the backed-up content back (owner only). The test then reports the change as reverted.
 app.post('/api/owner/tests/:id/restore',...byId(async(t,req,res)=>{
  const rows=(await pool.query('SELECT b.*,p.url FROM growth_test_backups b JOIN growth_test_pages p ON p.id=b.page_id WHERE b.test_id=$1 AND b.restored_at IS NULL ORDER BY b.id',[t.id])).rows;
  if(!rows.length)return res.status(409).json({success:false,error:'No backup to restore'});
  const wp=wpFor(originOf(rows[0].url));if(!wp)return res.status(409).json({success:false,error:'No WordPress access'});
  for(const b of rows){try{await wp.save(b.wp_type,Number(b.wp_id),b.content_raw)}catch(e){return res.status(502).json({success:false,error:b.url+': '+e.message})}
   await pool.query('UPDATE growth_test_backups SET restored_at=$2 WHERE id=$1',[b.id,now()])}
  res.json({success:true,restored:rows.length})}));
 app.post('/api/owner/tests/settings',owner,async(req,res)=>{await ready;
  const p=require('../growth-measurement-reminders.cjs').parseEmails((req.body||{}).emails);
  if(p.invalid.length)return res.status(400).json({success:false,error:'Not an e-mail address: '+p.invalid.join(', ')});
  await pool.query('INSERT INTO growth_test_settings(key,value) VALUES($1,$2::jsonb) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value',['notify_emails',JSON.stringify(p.emails)]);
  res.json({success:true,emails:p.emails})});
 // Reminder e-mails: drafts ready to review, baseline over (publish), outcome known. Each once per test; only marked as
 // sent when the e-mail went out.
 async function remind(t){
  const to=(await getSetting('notify_emails'))||[];if(!to.length||!sendMail)return null;
  const link=appUrl+'/owner/tests#'+(t.status==='DONE'?t.id:'review');
  const send=async(col,subject,lines)=>{const ok=await sendMail({to,subject,html:'<p>'+lines.map(escHtml).join('</p><p>')+'</p><p><a href="'+escHtml(link)+'">'+escHtml(link)+'</a></p>'}).catch(()=>false);
   if(ok)await pool.query('UPDATE growth_tests SET '+col+'=$2 WHERE id=$1',[t.id,now()]);return ok?col:null};
  if(t.status==='DONE'&&!t.mail_done_at){const x=await summary(pool,t,now());
   return send('mail_done_at','Test finished: '+t.name,['The test “'+t.name+'” is finished.','Outcome: '+String(x.outcome.result).replace(/_/g,' ').toLowerCase()+' — '+x.outcome.reason,'An outcome is association, never proof.'])}
  if(t.type!=='MICROSEMANTICS'||t.change_published_at||t.status!=='RUNNING')return null;
  const rv=await reviewOf(t),open=rv.pages.filter(p=>!p.approved);
  if(now().getTime()>=R.windows(t).baseline.planned_end&&!t.mail_publish_at)
   return send('mail_publish_at','Baseline done: publish “'+t.name+'”',['The 14-day baseline of “'+t.name+'” is done.',
    open.length?open.length+' new core answer(s) still need your approval. Then press Publish.':'All new core answers are approved. Press Publish to place them on the pages.',
    rv.wordpress?'Publish replaces only the answer paragraph in WordPress, after a backup.':'WordPress access is not set up yet (GROWTH_TESTS_WP_CREDENTIALS in Railway); until then publish the answers yourself and press “Change is published: verify it”.']);
  if(!t.mail_review_at&&open.length&&rv.pages.every(p=>p.core_after||p.core_draft))
   return send('mail_review_at','To review: '+open.length+' new core answer(s) for “'+t.name+'”',['New core answers for the test “'+t.name+'” are ready for your review.',
    'Approve or edit them before '+rv.publish_from.slice(0,10)+'. Nothing is published until you press Publish after the baseline.']);
  return null;
 }
 // Twice a week per page, from the server itself (hourly pass, bounded).
 // The pass also writes the drafts and sends the reminder e-mails. Returned so the end-to-end test can run it.
 const tick=async()=>{try{await ready;const due=(await pool.query("SELECT * FROM growth_tests WHERE status<>'DONE' ORDER BY id")).rows;const budget={left:30};
  for(const t of due){const x=await runTest(pool,t,{now:now(),readHtml,aio,queue,rank,budgetUsd,budget});
   await writeDrafts(x||t).catch(()=>{});await remind((await load(t.id))||t).catch(()=>{})}
  for(const t of (await pool.query("SELECT * FROM growth_tests WHERE status='DONE' AND mail_done_at IS NULL")).rows)await remind(t).catch(()=>{})}catch{}};
 if(schedule){const iv=setInterval(tick,3600000);if(iv.unref)iv.unref()}
 return {tick};
}
module.exports={registerGrowthTests,runTest,summary,ensure,client};
