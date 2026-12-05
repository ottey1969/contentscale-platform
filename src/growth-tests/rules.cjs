'use strict';
// Test log rules (owner 2026-12-05, PR 4): two test types in one log, each with its own measurement rules.
// - INCOMING_LINKS: links from other pages of the site to the test page; the test page's text must stay the same.
// - MICROSEMANTICS: the core answers of the test pages are rewritten (entity, relation, value, conditions explicit);
//   title, H1 and internal links must stay the same on test AND comparison pages.
// AI Overviews are checked for a fixed set of questions (country, language, device fixed beforehand): a 14-day baseline
// before the change and a 42-day follow-up after the change was verified live, twice a week. Execution (was the change
// verified, did frozen parts stay frozen) and outcome (what was measured) are two separate fields. The outcome is
// association, never proof; with too few valid checks or a changed frozen part it is "undecided", with the reason.
const {createHash}=require('node:crypto');
const {parse}=require('parse5');
const {contentHtml}=require('../growth-wordpress-client-link-audit.cjs');
const {inspectWordPressPublication}=require('../growth-wordpress-publication.cjs');
const {mainText}=require('../growth-free/no-rewrite.cjs');
// One page, one key: host without www, no trailing slash, no fragment, no tracking parameters (other parameters stay).
const TRACKING=/^(utm_[a-z]+|gclid|fbclid|msclkid|srsltid|_ga)$/i;
function pageKey(raw){
 try{const u=new URL(raw);u.hash='';
  for(const k of [...u.searchParams.keys()])if(TRACKING.test(k))u.searchParams.delete(k);
  return u.protocol+'//'+u.host.toLowerCase().replace(/^www\./,'')+(u.pathname.replace(/\/+$/,'')||'')+(u.searchParams.toString()?'?'+u.searchParams.toString():'')}catch{return null}
}

const DAY=86400000;
const RULES=Object.freeze({BASELINE_DAYS:14,FOLLOW_UP_DAYS:42,CHECK_EVERY_DAYS:3.5,MAX_QUERIES:10,
 MIN_VALID_PER_GROUP_AND_PHASE:8,MIN_OVERVIEWS_TO_COMPARE_CITATIONS:3,ASSOCIATION_POINTS:0.15});
const TYPES=['INCOMING_LINKS','MICROSEMANTICS'];
// What must stay the same, per type and role ("text" = main text; "links" = internal link destinations in the main content).
const FROZEN={INCOMING_LINKS:{TREATED:['title','h1','text'],CONTROL:['title','h1','links','text']},
 MICROSEMANTICS:{TREATED:['title','h1','links'],CONTROL:['title','h1','links','text']}};

const norm=t=>String(t||'').replace(/\s+/g,' ').trim();
const sha=t=>createHash('sha256').update(t).digest('hex');
function walk(node,fn){fn(node);for(const c of node.childNodes||[])walk(c,fn)}
const textOf=n=>n.nodeName==='#text'?n.value:(n.childNodes||[]).map(textOf).join(' ');

// Visible content only (no attributes), so changing class names or tracking parameters gives no false alarm.
function fingerprint(html,url){
 const raw=String(html||''),doc=parse(raw);let title='',h1='';
 walk(doc,n=>{if(!title&&n.tagName==='title')title=norm(textOf(n));if(!h1&&n.tagName==='h1')h1=norm(textOf(n))});
 let links=[];try{links=inspectWordPressPublication(contentHtml(raw),url).outgoing_internal_links.map(pageKey).filter(Boolean)}catch{links=[]}
 links=[...new Set(links)].sort();
 const text=mainText(raw);
 return {title,h1,links:{count:links.length,sha256:sha(links.join('\n'))},text:{chars:text.length,sha256:sha(text)}};
}
function changedParts(before,after,parts){
 const same={title:(a,b)=>a.title===b.title,h1:(a,b)=>a.h1===b.h1,links:(a,b)=>a.links.sha256===b.links.sha256,text:(a,b)=>a.text.sha256===b.text.sha256};
 return parts.filter(p=>!same[p](before,after));
}
// The rewritten core answer is on the page and the old one is gone (compared as visible text, whitespace ignored).
function coreAnswerLive(html,{before,after}){
 const text=norm(mainText(html)).toLowerCase(),a=norm(after).toLowerCase(),b=norm(before).toLowerCase();
 return {after_found:!!a&&text.includes(a),before_gone:!b||!text.includes(b)};
}

// Citation of a check: the exact test page, or only another page of the same site.
function citation(references,pageUrl){
 const key=pageKey(pageUrl),host=new URL(pageUrl).hostname.replace(/^www\./,'');
 let exact=false,domain=false;
 for(const r of references||[]){let u;try{u=new URL(r)}catch{continue}
  if(pageKey(u.href)===key)exact=true;else if(u.hostname.replace(/^www\./,'')===host)domain=true}
 return {cited_exact:exact,cited_domain_other_page:domain};
}

// The phase a check belongs to: BASELINE before the change (from the start, at most 14 days), FOLLOW_UP in the 42 days
// after the change was verified live, otherwise GAP (counted nowhere).
function phaseOf(checkedAt,{started_at,change_live_at}){
 const t=Date.parse(checkedAt),s=Date.parse(started_at),live=change_live_at?Date.parse(change_live_at):null;
 if(live!==null&&t>=live)return t<live+RULES.FOLLOW_UP_DAYS*DAY?'FOLLOW_UP':'GAP';
 return t>=s&&t<s+RULES.BASELINE_DAYS*DAY?'BASELINE':'GAP';
}

// Counts per group and phase, with both denominators: AI Overviews per valid check, citations per AI Overview.
function counts(checks,pages){
 const role=Object.fromEntries(pages.map(p=>[String(p.id),p.role]));
 const empty=()=>({checks:0,failed:0,valid:0,overviews:0,cited_exact:0,cited_domain_other_page:0});
 const out={TREATED:{BASELINE:empty(),FOLLOW_UP:empty()},CONTROL:{BASELINE:empty(),FOLLOW_UP:empty()}};
 for(const c of checks){
  const g=out[role[String(c.page_id)]];if(!g||!g[c.phase])continue;const x=g[c.phase];
  x.checks++;if(c.status!=='OK'){x.failed++;continue}
  x.valid++;if(c.aio_present){x.overviews++;if(c.cited_exact)x.cited_exact++;else if(c.cited_domain_other_page)x.cited_domain_other_page++}
 }
 return out;
}
const rate=(a,b)=>b?a/b:null;

function execution(exp){
 if(exp.guard_broken)return {state:'FROZEN_PART_CHANGED',detail:exp.guard_broken};
 if(exp.change_live_at)return {state:'CHANGE_VERIFIED',at:exp.change_live_at};
 if(exp.change_published_at)return {state:'CHANGE_NOT_VERIFIED_YET',published_at:exp.change_published_at};
 return {state:'BASELINE_RUNNING'};
}

// The outcome of the measurement, separate from the execution. Never a causal claim.
function outcome(exp,c,now=new Date()){
 const ex=execution(exp);
 const undecided=reason=>({result:'UNDECIDED',reason});
 if(ex.state==='FROZEN_PART_CHANGED')return undecided('A part that had to stay the same changed: '+exp.guard_broken.parts.join(', ')+' on '+exp.guard_broken.url);
 if(ex.state!=='CHANGE_VERIFIED')return undecided('The change has not been verified live yet');
 if(now.getTime()<Date.parse(exp.change_live_at)+RULES.FOLLOW_UP_DAYS*DAY)return {result:'RUNNING',reason:'The 42-day follow-up is still running'};
 for(const g of ['TREATED','CONTROL'])for(const p of ['BASELINE','FOLLOW_UP'])
  if(c[g][p].valid<RULES.MIN_VALID_PER_GROUP_AND_PHASE)return undecided('Too few valid checks: '+c[g][p].valid+' for the '+(g==='TREATED'?'test':'comparison')+' pages in the '+(p==='BASELINE'?'baseline':'follow-up')+' (at least '+RULES.MIN_VALID_PER_GROUP_AND_PHASE+')');
 for(const g of ['TREATED','CONTROL'])for(const p of ['BASELINE','FOLLOW_UP'])
  if(c[g][p].overviews<RULES.MIN_OVERVIEWS_TO_COMPARE_CITATIONS)return undecided('Too few AI Overviews to compare citations: '+c[g][p].overviews+' for the '+(g==='TREATED'?'test':'comparison')+' pages in the '+(p==='BASELINE'?'baseline':'follow-up')+' (at least '+RULES.MIN_OVERVIEWS_TO_COMPARE_CITATIONS+')');
 const d=g=>rate(c[g].FOLLOW_UP.cited_exact,c[g].FOLLOW_UP.overviews)-rate(c[g].BASELINE.cited_exact,c[g].BASELINE.overviews);
 const diff=Math.round((d('TREATED')-d('CONTROL'))*1000)/1000;
 const result=diff>=RULES.ASSOCIATION_POINTS?'POSITIVE_ASSOCIATION':diff<=-RULES.ASSOCIATION_POINTS?'NEGATIVE_ASSOCIATION':'NO_CLEAR_CHANGE';
 return {result,difference_in_citation_share:diff,reason:'Change in the share of AI Overviews citing the exact page: test pages minus comparison pages'};
}

// Validation of a new test: one question belongs to one page, test and comparison pages on the same site.
function validateTest(body){
 const issues=[],t=body||{};
 if(!TYPES.includes(t.type))issues.push('type');
 if(!norm(t.name))issues.push('name');
 if(!/^[a-z]{2}$/.test(t.country||''))issues.push('country');
 if(!/^[a-z]{2}$/.test(t.language||''))issues.push('language');
 if(!['desktop','mobile'].includes(t.device))issues.push('device');
 const pages=Array.isArray(t.pages)?t.pages:[];
 if(!pages.some(p=>p&&p.role==='TREATED')||!pages.some(p=>p&&p.role==='CONTROL'))issues.push('pages: at least one test page and one comparison page');
 if(pages.length>RULES.MAX_QUERIES)issues.push('pages: at most '+RULES.MAX_QUERIES+' questions');
 const origins=new Set(),queries=new Set(),urls=new Set();
 pages.forEach((p,i)=>{
  let u;try{u=new URL(p.url);if(!/^https?:$/.test(u.protocol))throw 0}catch{issues.push('pages['+i+'].url');return}
  origins.add(u.origin);
  if(!['TREATED','CONTROL'].includes(p.role))issues.push('pages['+i+'].role');
  const q=norm(p.query).toLowerCase();if(!q)issues.push('pages['+i+'].query');else if(queries.has(q))issues.push('pages['+i+'].query: one question belongs to one page');queries.add(q);
  if(urls.has(pageKey(u.href)))issues.push('pages['+i+'].url: each page once');urls.add(pageKey(u.href));
  if(t.type==='INCOMING_LINKS'&&p.role==='TREATED'&&!(Array.isArray(p.sources)&&p.sources.length&&p.sources.every(s=>{try{return new URL(s).origin===u.origin}catch{return false}})))issues.push('pages['+i+'].sources: the pages that will link to this test page (same site)');
  if(t.type==='MICROSEMANTICS'&&p.role==='TREATED'&&(!norm(p.core_before)||!norm(p.core_after)||norm(p.core_before)===norm(p.core_after)))issues.push('pages['+i+'].core answers: the current and the new core answer');
 });
 if(origins.size>1)issues.push('pages: all on the same site');
 // Pages in the test keep their text (and comparison pages their links): none of them can be a page that gets a new link.
 const control=new Set(pages.filter(p=>p).map(p=>{try{return pageKey(new URL(p.url).href)}catch{return ''}}));
 if(t.type==='INCOMING_LINKS')pages.forEach((p,i)=>{if(p&&p.role==='TREATED'&&Array.isArray(p.sources)&&p.sources.some(s=>{try{return control.has(pageKey(new URL(s).href))}catch{return false}}))issues.push('pages['+i+'].sources: a page in this test cannot be a linking page')});
 return issues;
}

module.exports={RULES,TYPES,FROZEN,fingerprint,changedParts,coreAnswerLive,citation,phaseOf,counts,execution,outcome,validateTest,pageKey,DAY};
