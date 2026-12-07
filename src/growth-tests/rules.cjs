'use strict';
// Test log rules (owner 2026-12-05): two test types in one log, each with its own measurement rules.
// - INCOMING_LINKS: links from other pages of the site to the test page; the test page itself stays the same.
// - MICROSEMANTICS: one agreed core answer on each test page is rewritten (entity, relation, value, conditions explicit);
//   everything outside that answer, title, H1 and links stay the same; comparison pages stay the same.
// AI Overviews are checked for a fixed question per page (country, language, device fixed beforehand) in planned slots,
// twice a week: a 14-day baseline before the change and a 42-day follow-up after the change was verified live.
// Repair (owner 2026-12-05, after the Codex review):
// - The starting situation is checked when the test is created (the link is not there yet; the old answer is there and
//   the new one is not) and watched during the baseline: a change seen early closes the baseline.
// - The change is checked again during the follow-up: a removed link or answer is "reverted" (outcome undecided).
// - Checks are planned slots: a failed check is retried inside its slot and never counted twice.
// - "No AI Overview", "AI Overview with sources", "AI Overview with unknown sources" and "failed" are separate states;
//   citations are only counted where the sources are known.
// - The outcome compares exact-page citations per valid check, question by question with equal weight, and must not
//   depend on a single question. It is association, never proof.
const {createHash}=require('node:crypto');
const {parse}=require('parse5');
const {contentHtml}=require('../growth-wordpress-client-link-audit.cjs');
const {mainText}=require('../growth-free/no-rewrite.cjs');
// One page, one key: host without www, no trailing slash, no fragment, no tracking parameters (other parameters stay).
const TRACKING=/^(utm_[a-z]+|gclid|fbclid|msclkid|srsltid|_ga)$/i;
function pageKey(raw,base){
 try{const u=new URL(raw,base);if(!/^https?:$/.test(u.protocol))return null;u.hash='';
  for(const k of [...u.searchParams.keys()])if(TRACKING.test(k))u.searchParams.delete(k);
  return u.protocol+'//'+u.host.toLowerCase().replace(/^www\./,'')+(u.pathname.replace(/\/+$/,'')||'')+(u.searchParams.toString()?'?'+u.searchParams.toString():'')}catch{return null}
}
const hostOf=url=>{try{return new URL(url).hostname.toLowerCase().replace(/^www\./,'')}catch{return ''}};

const DAY=86400000;
const RULES=Object.freeze({BASELINE_DAYS:14,FOLLOW_UP_DAYS:42,CHECK_EVERY_DAYS:3.5,MAX_QUERIES:10,RETRY_HOURS:6,MAX_ATTEMPTS:3,
 // A question counts when at least 75% of its planned slots gave a usable answer in each phase.
 MIN_SLOT_COVERAGE:0.75,
 // The frozen parts of every page must have been read in at least 75% of the planned slots of each phase.
 MIN_GUARD_COVERAGE:0.75,
 // Practical importance chosen beforehand (difference in exact-page citations per valid check), not significance.
 ASSOCIATION_POINTS:0.15});
const STEP=RULES.CHECK_EVERY_DAYS*DAY;
// Positions (Serper.dev) every other day over the whole test, for the chart per page (owner 2026-12-06).
const RANK_EVERY_MS=2*DAY;
// Device (owner 2026-12-06): one device, or both. With both, every check runs on mobile and on desktop and the outcome is
// worked out per device; the overall result only stands when both devices agree.
const DEVICE_CHOICES=['mobile','desktop','both'];
const devicesOf=exp=>exp.device==='both'?['mobile','desktop']:[exp.device];
function combinedOutcome(byDevice){
 if(byDevice.length===1)return byDevice[0].outcome;
 const res=byDevice.map(d=>d.outcome.result);
 if(res.every(r=>r===res[0])){const o={...byDevice[0].outcome};if(res[0]!=='UNDECIDED'&&res[0]!=='RUNNING')o.reason='Same result on mobile and desktop: '+o.reason;else o.reason=byDevice.map(d=>d.device+': '+d.outcome.reason).join(' · ');return o}
 if(res.includes('RUNNING'))return {result:'RUNNING',reason:byDevice.map(d=>d.device+': '+d.outcome.reason).join(' · ')};
 return {result:'UNDECIDED',reason:'Mobile and desktop differ: '+byDevice.map(d=>d.device+' '+d.outcome.result.replace(/_/g,' ').toLowerCase()).join(', ')};
}
const TYPES=['INCOMING_LINKS','MICROSEMANTICS'];
// What must stay the same, per type and role ("links" = internal links in the main content: destination, anchor and
// order; "text" = main text; "outside" = main text outside the agreed core answer).
const FROZEN={INCOMING_LINKS:{TREATED:['title','h1','links','text'],CONTROL:['title','h1','links','text']},
 MICROSEMANTICS:{TREATED:['title','h1','links','outside'],CONTROL:['title','h1','links','text']}};
const PART_LABEL={title:'title',h1:'H1',links:'links',text:'text',outside:'text outside the core answer'};

const norm=t=>String(t||'').replace(/\s+/g,' ').trim();
const low=t=>norm(t).toLowerCase();
const sha=t=>createHash('sha256').update(t).digest('hex');
function walk(node,fn){fn(node);for(const c of node.childNodes||[])walk(c,fn)}
const textOf=n=>n.nodeName==='#text'?n.value:(n.childNodes||[]).map(textOf).join(' ');
const attr=(n,name)=>((n.attrs||[]).find(a=>a.name===name)||{}).value;

// Internal links in the main content, in page order, as destination + anchor text.
function contentLinks(html,url){
 const host=hostOf(url),out=[];
 try{walk(parse(contentHtml(String(html||''))),n=>{
  if(n.tagName!=='a')return;const href=attr(n,'href');if(!href)return;
  const key=pageKey(href,url);if(!key||hostOf(key)!==host)return;
  out.push(key+' | '+low(textOf(n)));
 })}catch{}
 return out;
}
const linksTo=(html,sourceUrl,target)=>{const goal=pageKey(target);return contentLinks(html,sourceUrl).some(l=>l.split(' | ')[0]===goal)};
// Main text, normalised, with the agreed core answer cut out (so the rest of the page can be compared).
const outsideOf=(text,answer)=>{const a=low(answer);return a?text.split(a).join(' '):text};

// Visible content only (no attributes), so changing class names or tracking parameters gives no false alarm.
function fingerprint(html,url,{answer}={}){
 const raw=String(html||''),doc=parse(raw);let title='';const h1=[];
 walk(doc,n=>{if(!title&&n.tagName==='title')title=norm(textOf(n));if(n.tagName==='h1')h1.push(norm(textOf(n)))});
 const links=contentLinks(raw,url),text=low(mainText(raw));
 const out={title,h1:h1.join(' | '),links:{count:links.length,sha256:sha(links.join('\n'))},text:{chars:text.length,sha256:sha(text)}};
 if(answer!==undefined)out.outside={sha256:sha(norm(outsideOf(text,answer)))};
 return out;
}
function changedParts(before,after,parts){
 const same={title:(a,b)=>a.title===b.title,h1:(a,b)=>a.h1===b.h1,links:(a,b)=>a.links.sha256===b.links.sha256,
  text:(a,b)=>a.text.sha256===b.text.sha256,outside:(a,b)=>!!a.outside&&!!b.outside&&a.outside.sha256===b.outside.sha256};
 return parts.filter(p=>!same[p](before,after));
}
// The agreed core answers on a page (compared as visible text, whitespace and case ignored).
function coreAnswerState(html,{before,after}){
 const text=low(mainText(html)),a=low(after),b=low(before);
 return {after_found:!!a&&text.includes(a),before_found:!!b&&text.includes(b)};
}
// The answer as the page shows it: WordPress may print ’ for ' and – for -. When a paragraph equals the agreed answer
// apart from such characters, its exact text is what the page shows (and what the guard must cut out).
const typo=t=>low(t).replace(/[’‘‚′`]/g,"'").replace(/[“”„″]/g,'"').replace(/[–—]/g,'-').replace(/\s+([,.:;!?)])/g,'$1').replace(/\(\s+/g,'(');
function renderedAnswer(html,text){
 if(!text)return null;let hit=null;const want=typo(text);
 walk(parse(String(html||'')),n=>{if(!hit&&n.tagName==='p'){const t=norm(textOf(n));if(typo(t)===want)hit=t}});
 return hit;
}
// For the guard: the page's frozen-part fingerprint, cutting out whichever agreed answer is on the page now.
function guardPrint(html,page,type){
 if(type!=='MICROSEMANTICS'||page.role!=='TREATED')return fingerprint(html,page.url);
 const s=coreAnswerState(html,{before:page.core_before,after:page.core_after});
 return fingerprint(html,page.url,{answer:s.after_found?page.core_after:page.core_before});
}

// Citation of a check: the exact test page, another page of the same site, and the site at all are separate facts.
function citation(references,pageUrl){
 const key=pageKey(pageUrl),host=hostOf(pageUrl);
 let exact=false,other=false;
 for(const r of references||[]){const k=pageKey(r);if(!k)continue;
  if(k===key)exact=true;else if(hostOf(k)===host)other=true}
 return {cited_exact:exact,cited_domain_other_page:other,cited_site:exact||other};
}

// Organic position of the page in the results of the same check (null: not among the returned results, about the top 10).
function organicPosition(organic,pageUrl){const key=pageKey(pageUrl);const i=(organic||[]).findIndex(u=>pageKey(u)===key);return i<0?null:i+1}

// Phase windows of a test. The baseline closes at the earliest known change: the planned end (14 days), the moment the
// change was published, or a change seen before that. The follow-up starts when the change was verified live.
function windows(exp){
 const s=Date.parse(exp.started_at),planned=s+RULES.BASELINE_DAYS*DAY;
 const marks=[planned];
 if(exp.change_published_at)marks.push(Date.parse(exp.change_published_at));
 if(exp.early_change&&exp.early_change.at)marks.push(Date.parse(exp.early_change.at));
 const bEnd=Math.max(s,Math.min(...marks));
 const live=exp.change_live_at?Date.parse(exp.change_live_at):null;
 return {baseline:{start:s,end:bEnd,planned_end:planned,days:Math.round((bEnd-s)/DAY*10)/10},
  follow_up:live===null?null:{start:live,end:live+RULES.FOLLOW_UP_DAYS*DAY}};
}
// Where a moment falls, with the slot number inside its phase. Outside the two phases nothing is measured.
function slotAt(t,exp){
 const w=windows(exp);
 if(w.follow_up&&t>=w.follow_up.start)return t<w.follow_up.end?{phase:'FOLLOW_UP',slot:Math.floor((t-w.follow_up.start)/STEP)}:{phase:'DONE'};
 if(exp.change_published_at)return {phase:'PENDING'};
 if(t>=w.baseline.start&&t<w.baseline.end)return {phase:'BASELINE',slot:Math.floor((t-w.baseline.start)/STEP)};
 return {phase:'WAITING'};
}
// Planned slots of a phase up to now (a slot is planned once it has started).
function plannedSlots(win,now){
 if(!win)return 0;const until=Math.min(win.end,now);
 return until<=win.start?0:Math.ceil((until-win.start)/STEP);
}

function closedSlots(win,now){
 if(!win||now<=win.start)return 0;
 return now>=win.end?Math.ceil((win.end-win.start)/STEP):Math.floor((now-win.start)/STEP);
}

// One result per planned slot: the successful attempt if there is one, otherwise the last attempt.
function slotResults(checks){
 const by=new Map();
 for(const c of checks){if(c.status==='PENDING'||c.status==='QUEUED')continue;const k=c.page_id+'|'+c.phase+'|'+c.slot,cur=by.get(k);
  if(!cur||(cur.status!=='OK'&&(c.status==='OK'||c.attempt>cur.attempt)))by.set(k,c)}
 return [...by.values()];
}
function emptyCell(){return {planned:0,done:0,valid:0,failed:0,failed_attempts:0,in_top10:0,missed:0,overviews:0,sources_unknown:0,known:0,cited_exact:0,cited_domain_other_page:0,cited_site:0}}
function add(x,c){
 x.done++;if(c.status!=='OK'){x.failed++;return}
 x.valid++;if(c.organic_position!=null&&c.organic_position<=10)x.in_top10++;
 if(c.aio_state==='AIO_SOURCES_UNKNOWN'){x.overviews++;x.sources_unknown++;return}
 x.known++;
 if(c.aio_state==='AIO_WITH_SOURCES'){x.overviews++;if(c.cited_exact)x.cited_exact++;if(c.cited_domain_other_page)x.cited_domain_other_page++;if(c.cited_site)x.cited_site++}
}
// Counts per question and per group: planned, done, failed and missed slots; AI Overviews per valid check; exact-page
// citations per check with known sources (the primary measure) and per AI Overview with sources (diagnosis).
function counts(checks,pages,exp,now=Date.now(),ranks=[]){
 const w=windows(exp),planned={BASELINE:plannedSlots({start:w.baseline.start,end:w.baseline.end},now),FOLLOW_UP:plannedSlots(w.follow_up,now)};
 const per={};for(const p of pages)per[p.id]={page_id:p.id,url:p.url,role:p.role,query:p.query,BASELINE:emptyCell(),FOLLOW_UP:emptyCell()};
 // Missed: a slot whose time has passed without a result. The slot that is still open is not missed yet.
 const closed={BASELINE:closedSlots({start:w.baseline.start,end:w.baseline.end},now),FOLLOW_UP:closedSlots(w.follow_up,now)},doneClosed={};
 for(const c of slotResults(checks)){const q=per[c.page_id];if(q&&q[c.phase]){add(q[c.phase],c);if(c.slot<closed[c.phase]){const k=c.page_id+'|'+c.phase;doneClosed[k]=(doneClosed[k]||0)+1}}}
 for(const c of checks){const q=per[c.page_id];if(q&&q[c.phase]&&c.status==='FAILED')q[c.phase].failed_attempts++}
 // Position up to 100 (Serper.dev) per question and phase: how often it was read, how often the page was found, average.
 for(const q of Object.values(per))for(const ph of ['BASELINE','FOLLOW_UP'])q[ph].rank={read:0,found:0,sum:0,average:null};
 for(const r of ranks){const q=per[r.page_id];if(!q||!q[r.phase]||r.status!=='OK')continue;const x=q[r.phase].rank;x.read++;if(r.position!=null){x.found++;x.sum+=r.position}}
 for(const q of Object.values(per))for(const ph of ['BASELINE','FOLLOW_UP']){const x=q[ph].rank;x.average=x.found?Math.round(x.sum/x.found*10)/10:null;delete x.sum}
 const groups={TREATED:{BASELINE:emptyCell(),FOLLOW_UP:emptyCell()},CONTROL:{BASELINE:emptyCell(),FOLLOW_UP:emptyCell()}};
 for(const q of Object.values(per))for(const ph of ['BASELINE','FOLLOW_UP']){
  q[ph].planned=planned[ph];q[ph].missed=Math.max(0,closed[ph]-(doneClosed[q.page_id+'|'+ph]||0));
  const g=groups[q.role]&&groups[q.role][ph];if(!g)continue;for(const k of Object.keys(g))g[k]+=q[ph][k];
 }
 return {...groups,questions:Object.values(per)};
}

// Guard coverage: in how many planned slots of each phase the frozen parts of a page were actually read.
function guardCoverage(guards,pages,exp,now=Date.now()){
 const w=windows(exp),out={};
 for(const p of pages){out[p.id]={};
  for(const [ph,win] of [['BASELINE',{start:w.baseline.start,end:w.baseline.end}],['FOLLOW_UP',w.follow_up]]){
   const planned=plannedSlots(win,now);
   const read=new Set(guards.filter(g=>String(g.page_id)===String(p.id)&&g.phase===ph&&g.status==='CHECKED').map(g=>g.slot)).size;
   out[p.id][ph]={planned,read,share:planned?read/planned:null};
  }}
 return out;
}

function execution(exp,now=new Date()){
 if(exp.guard_broken)return {state:'FROZEN_PART_CHANGED',detail:exp.guard_broken};
 if(exp.early_change)return {state:'CHANGED_BEFORE_PUBLICATION',detail:exp.early_change};
 if(exp.change_reverted)return {state:'CHANGE_REVERTED',detail:exp.change_reverted};
 if(exp.change_live_at)return {state:'CHANGE_VERIFIED',at:exp.change_live_at};
 if(exp.change_published_at)return {state:'CHANGE_NOT_VERIFIED_YET',published_at:exp.change_published_at};
 const w=windows(exp);
 return now.getTime()<w.baseline.planned_end?{state:'BASELINE_RUNNING',baseline_ends_at:new Date(w.baseline.planned_end).toISOString()}:
  {state:'READY_FOR_CHANGE',baseline_ended_at:new Date(w.baseline.planned_end).toISOString()};
}

const share=x=>x.known?x.cited_exact/x.known:null;
// Change per question (follow-up minus baseline), averaged with equal weight per question; test minus comparison.
function did(questions){
 const mean=role=>{const d=questions.filter(q=>q.role===role).map(q=>share(q.FOLLOW_UP)-share(q.BASELINE));return d.length?d.reduce((a,b)=>a+b,0)/d.length:null};
 const t=mean('TREATED'),c=mean('CONTROL');
 return t===null||c===null?null:Math.round((t-c)*1000)/1000;
}
const label=d=>d>=RULES.ASSOCIATION_POINTS?'POSITIVE_ASSOCIATION':d<=-RULES.ASSOCIATION_POINTS?'NEGATIVE_ASSOCIATION':'NO_CLEAR_CHANGE';

// The outcome of the measurement, separate from the execution. Never a causal claim.
function outcome(exp,c,coverage,now=new Date()){
 const ex=execution(exp,now),t=now.getTime(),w=windows(exp);
 const undecided=reason=>({result:'UNDECIDED',reason});
 if(ex.state==='FROZEN_PART_CHANGED')return undecided('A part that had to stay the same changed: '+exp.guard_broken.parts.map(p=>PART_LABEL[p]||p).join(', ')+' on '+exp.guard_broken.url);
 if(ex.state==='CHANGED_BEFORE_PUBLICATION')return undecided('The change was already on the page before it was reported as published: '+exp.early_change.what+' ('+exp.early_change.url+')');
 if(ex.state==='CHANGE_REVERTED')return undecided('The change was removed again during the follow-up: '+exp.change_reverted.what+' ('+exp.change_reverted.url+')');
 if(ex.state!=='CHANGE_VERIFIED')return undecided('The change has not been verified live yet');
 if(w.baseline.end<w.baseline.planned_end)return undecided('The baseline lasted '+w.baseline.days+' days instead of '+RULES.BASELINE_DAYS+': the change was published too early');
 if(t<w.follow_up.end)return {result:'RUNNING',reason:'The '+RULES.FOLLOW_UP_DAYS+'-day follow-up is still running'};
 for(const [id,phases] of Object.entries(coverage||{}))for(const ph of ['BASELINE','FOLLOW_UP']){
  const g=phases[ph];if(g.planned&&g.share<RULES.MIN_GUARD_COVERAGE){const p=c.questions.find(q=>String(q.page_id)===String(id));
   return undecided('The frozen parts of '+(p?p.url:'a page')+' were read in only '+g.read+' of '+g.planned+' slots of the '+(ph==='BASELINE'?'baseline':'follow-up'))}}
 for(const q of c.questions)for(const ph of ['BASELINE','FOLLOW_UP']){const x=q[ph];
  if(!x.planned||x.known/x.planned<RULES.MIN_SLOT_COVERAGE)return undecided('Too few usable checks for “'+q.query+'”: '+x.known+' of '+x.planned+' slots in the '+(ph==='BASELINE'?'baseline':'follow-up')+' (failed, missed or sources unknown)')}
 const diff=did(c.questions),result=label(diff);
 // The result must not depend on one question: leave each question out once.
 for(const q of c.questions){const rest=c.questions.filter(x=>x!==q);
  if(!rest.some(x=>x.role===q.role))continue;
  if(label(did(rest))!==result)return {...undecided('The result depends on one question: without “'+q.query+'” it changes'),difference_in_citation_share:diff}}
 return {result,difference_in_citation_share:diff,
  reason:'Change in exact-page citations per valid check, question by question with equal weight: test pages minus comparison pages'};
}

const coreAnswerIssue=(before,after)=>!norm(after)||low(before)===low(after)||low(after).includes(low(before))||low(before).includes(low(after));
// Validation of a new test: one question belongs to one page, test and comparison pages on the same site.
function validateTest(body){
 const issues=[],t=body||{};
 if(!TYPES.includes(t.type))issues.push('type');
 if(!norm(t.name))issues.push('name');
 if(!/^[a-z]{2}$/.test(t.country||''))issues.push('country');
 if(!/^[a-z]{2}$/.test(t.language||''))issues.push('language');
 if(!DEVICE_CHOICES.includes(t.device))issues.push('device');
 const pages=Array.isArray(t.pages)?t.pages:[];
 if(!pages.some(p=>p&&p.role==='TREATED')||!pages.some(p=>p&&p.role==='CONTROL'))issues.push('pages: at least one test page and one comparison page');
 if(pages.length>RULES.MAX_QUERIES)issues.push('pages: at most '+RULES.MAX_QUERIES+' questions');
 const origins=new Set(),queries=new Set(),urls=new Set();
 pages.forEach((p,i)=>{
  let u;try{u=new URL(p.url);if(!/^https?:$/.test(u.protocol))throw 0}catch{issues.push('pages['+i+'].url');return}
  origins.add(u.origin);
  if(!['TREATED','CONTROL'].includes(p.role))issues.push('pages['+i+'].role');
  const q=low(p.query);if(!q)issues.push('pages['+i+'].query');else if(queries.has(q))issues.push('pages['+i+'].query: one question belongs to one page');queries.add(q);
  if(urls.has(pageKey(u.href)))issues.push('pages['+i+'].url: each page once');urls.add(pageKey(u.href));
  if(t.type==='INCOMING_LINKS'&&p.role==='TREATED'&&!(Array.isArray(p.sources)&&p.sources.length&&p.sources.every(s=>{try{return new URL(s).origin===u.origin}catch{return false}})))issues.push('pages['+i+'].sources: the pages that will link to this test page (same site)');
  // The new core answer may follow later (planned tests): it is required before the change is reported as published.
  if(t.type==='MICROSEMANTICS'&&p.role==='TREATED'&&(!norm(p.core_before)||(norm(p.core_after)&&coreAnswerIssue(p.core_before,p.core_after))))
   issues.push('pages['+i+'].core answers: the current and the new core answer (different, neither inside the other)');
 });
 if(origins.size>1)issues.push('pages: all on the same site');
 // Pages in the test keep their links and text: none of them can be a page that gets a new link.
 const inTest=new Set(pages.filter(p=>p).map(p=>pageKey(p.url)));
 if(t.type==='INCOMING_LINKS')pages.forEach((p,i)=>{if(p&&p.role==='TREATED'&&Array.isArray(p.sources)&&p.sources.some(s=>inTest.has(pageKey(s))))issues.push('pages['+i+'].sources: a page in this test cannot be a linking page')});
 return issues;
}

module.exports={renderedAnswer,RULES,TYPES,FROZEN,PART_LABEL,fingerprint,guardPrint,changedParts,coreAnswerState,contentLinks,linksTo,citation,windows,slotAt,
 plannedSlots,slotResults,counts,guardCoverage,execution,outcome,validateTest,coreAnswerIssue,DEVICE_CHOICES,devicesOf,combinedOutcome,organicPosition,pageKey,DAY,STEP,RANK_EVERY_MS};
