'use strict';
// "Improve without rewriting" (owner 2026-12-05): one decision per page, its evidence and one measurable first action.
// Why a proposal fits: the words of the search term that the link text contains (in the order of the search term).
function matchWords(query,anchor){
 const words=t=>String(t||'').toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').match(/[\p{L}\p{N}]+/gu)||[];
 const inAnchor=new Set(words(anchor));
 return [...new Set(words(query).filter(w=>w.length>=3&&inAnchor.has(w)))];
}

// After execution: does the source page now link to the target in its main content? null when it could not be read.
async function linkLive({source,target,readHtml}){
 try{
  const r=await readHtml(source,{redirects:0,limit:1500000});
  if(!r||r.status!==200||r.truncated||pageKey(r.final_url||source)!==pageKey(source))return {live:null};
  const goal=pageKey(target);
  return {live:inspectWordPressPublication(contentHtml(String(r.html||'')),source).outgoing_internal_links.some(h=>pageKey(h)===goal)};
 }catch{return {live:null}}
}

// The research decision decides whether the text stays; when it stays, the first action is incoming internal links from
// existing pages of the same site (the WP Connect / link audit logic, unchanged). Everything shown comes from what was
// read: how many pages were considered, read and not readable, which already link, and where a link fits in a paragraph
// that already exists. A hash of the page text is kept, so a later check proves the text stayed the same.
// No ranking change is predicted. Read-only: nothing is changed on the website.
const {createHash}=require('node:crypto');
const {parse}=require('parse5');
const {contentHtml}=require('../growth-wordpress-client-link-audit.cjs');
const {inspectWordPressPublication}=require('../growth-wordpress-publication.cjs');
const {automaticSuggestions}=require('../growth-wordpress-links.cjs');
const {effortSignals,copyOverlap,COPY_THRESHOLD}=require('./effort-evidence.cjs');

const MAX_PAGES=15,MAX_PROPOSALS=5,BATCH=5;
const NOT_CONTENT=/\.(?:xml|pdf|jpe?g|png|gif|webp|svg|zip|mp4|mp3)$|\/(?:wp-admin|wp-login|wp-json|feed|tag|author|cart|checkout|my-account)(?:\/|$)/i;

// One address per page: no fragment, no trailing slash difference.
function pageKey(raw){
 try{const u=new URL(raw);u.hash='';return u.origin+u.pathname.replace(/\/+$/,'')+u.search}catch{return null}
}

// The visible text of the main content (article, else main, else body), without scripts, styles and markup.
function mainText(html){
 const fragment=contentHtml(String(html||''));
 const strip=node=>{
  if(['script','style','noscript','template','svg'].includes(node.tagName))return '';
  if(node.nodeName==='#text')return node.value;
  return (node.childNodes||[]).map(strip).join(' ');
 };
 return strip(parse(fragment)).replace(/\s+/g,' ').trim();
}
function textFingerprint(html){
 const text=mainText(html);
 return {sha256:createHash('sha256').update(text).digest('hex'),chars:text.length};
}

// Same-site pages that could link to the target: the sitemap first, then the pages the target itself links to.
function candidatePages(target,{sitemapUrls=[],targetHtml=''}={}){
 const origin=new URL(target).origin,self=pageKey(target),seen=new Set([self]),out=[];
 let linked=[];
 try{linked=inspectWordPressPublication(contentHtml(String(targetHtml||'')),target).outgoing_internal_links}catch{linked=[]}
 for(const raw of [...sitemapUrls,...linked]){
  let u;try{u=new URL(raw)}catch{continue}
  u.hash='';
  const key=pageKey(u.href);
  if(u.origin!==origin||u.username||u.password||!/^https?:$/.test(u.protocol)||NOT_CONTENT.test(u.pathname)||seen.has(key))continue;
  seen.add(key);out.push(u.href);
 }
 return out;
}

async function inboundLinkEvidence({target,query='',candidates=[],readHtml,maxPages=MAX_PAGES,limit=MAX_PROPOSALS}){
 const goal=pageKey(target);
 const urls=candidates.slice(0,maxPages),pages=[];
 for(let i=0;i<urls.length;i+=BATCH){
  pages.push(...await Promise.all(urls.slice(i,i+BATCH).map(async url=>{
   try{
    const r=await readHtml(url,{redirects:0,limit:1500000});
    if(!r||r.status!==200||pageKey(r.final_url||url)!==pageKey(url)||r.truncated)return {url,status:'unavailable'};
    const rendered=contentHtml(String(r.html||''));
    const outgoing=inspectWordPressPublication(rendered,url).outgoing_internal_links;
    return {url,status:'checked',rendered,links_to_target:outgoing.some(href=>pageKey(href)===goal)};
   }catch{return {url,status:'unavailable'}}
  })));
 }
 const checked=pages.filter(p=>p.status==='checked');
 const proposals=automaticSuggestions(checked.filter(p=>!p.links_to_target),target,query,limit,{client:true})
  .map(p=>({source:p.source,target:p.target,anchor:p.anchor,heading:p.heading||null,paragraph:String(p.paragraph||'').slice(0,600),
   match_words:matchWords(query,p.anchor)}));
 return {status:'OBSERVED',pages_considered:urls.length,candidates_found:candidates.length,pages_read:checked.length,
  pages_unavailable:urls.length-checked.length,already_linking:checked.filter(p=>p.links_to_target).map(p=>p.url),proposals};
}

// The research decision decides whether the text CAN stay; this layer never overrules it. Owner 2026-12-05: Free Growth
// is public, so "keep the text" also needs a ContentScore of at least 70/100. Below it the core answers come first;
// without a score the quality is "not assessed" and the text is never called good.
const QUALITY_THRESHOLD=70;
const VERDICT={IMPROVE_EXISTING:'EXPAND_SAME_URL',NEW_DISTINCT_PAGE:'NEW_PAGE',DATA_BLOCKED:'UNDECIDED'};
function decideNoRewrite({decision,links,quality,copy=null}){
 let verdict=VERDICT[decision];
 if(!verdict){
  const score=Number(quality&&quality.score);
  // Copied text first (owner 2026-12-05: "wie knipt en plakt"): it never keeps its text, whatever the score.
  if(copy&&Number(copy.max_share)>=COPY_THRESHOLD)verdict='COPIED_TEXT';
  else if(!quality||!Number.isFinite(score))verdict='QUALITY_NOT_ASSESSED';
  else if(score<QUALITY_THRESHOLD)verdict='IMPROVE_CORE_ANSWERS';
  else verdict=links?.status==='OBSERVED'&&links.proposals.length?'KEEP_TEXT_ADD_LINKS':links?.status==='OBSERVED'?'KEEP_TEXT_NO_LINK_FOUND':'KEEP_TEXT_LINKS_UNKNOWN';
 }
 const first={KEEP_TEXT_ADD_LINKS:'ADD_INCOMING_LINKS',KEEP_TEXT_NO_LINK_FOUND:'LEAVE_AND_MEASURE',KEEP_TEXT_LINKS_UNKNOWN:'LEAVE_AND_MEASURE',
  IMPROVE_CORE_ANSWERS:'PREWRITE_IMPROVE',COPIED_TEXT:'PREWRITE_IMPROVE',QUALITY_NOT_ASSESSED:'RUN_SCAN',
  EXPAND_SAME_URL:'PREWRITE_EXPAND',NEW_PAGE:'PREWRITE_NEW_PAGE',UNDECIDED:'NONE'}[verdict];
 return {verdict,first_action:first,keeps_text:verdict.startsWith('KEEP_TEXT')};
}
// The scan result as evidence: score, threshold and the three most serious findings (most serious first).
const RANK={critical:0,high:1,medium:2,low:3};
function qualityOf(scan){
 if(!scan||!Number.isFinite(Number(scan.score)))return null;
 const recs=(Array.isArray(scan.recommendations)?scan.recommendations:[]).map((r,i)=>({r,i}))
  .sort((a,b)=>(RANK[String(a.r.priority||'').toLowerCase()]??4)-(RANK[String(b.r.priority||'').toLowerCase()]??4)||a.i-b.i)
  .slice(0,3).map(({r})=>({title:String(r.title||'').slice(0,160),description:String(r.description||'').slice(0,300)}));
 return {score:Number(scan.score),threshold:QUALITY_THRESHOLD,scanned_at:scan.scanned_at||null,weakest:recs};
}

// Pre-Write, prefilled: the same site, the researched question and (for an expansion) the exact path of this page.
function prewriteLink({target,query,verdict,lang='en'}){
 if(!['EXPAND_SAME_URL','NEW_PAGE','IMPROVE_CORE_ANSWERS','COPIED_TEXT'].includes(verdict))return null;
 const u=new URL(target),p=new URLSearchParams({lang:['en','nl','es'].includes(lang)?lang:'en',website:u.origin+'/'});
 if(query)p.set('keyword',String(query).slice(0,300));
 if(verdict!=='NEW_PAGE'&&u.pathname!=='/')p.set('slug',u.pathname.slice(0,120));
 return '/free-pre-write?'+p.toString();
}

async function buildNoRewrite({target,query,decision,sitemapUrls=[],readHtml,scan=null,competitorUrls=[],lang='en'}){
 let targetHtml='',text=null;
 try{
  const r=await readHtml(target,{redirects:0,limit:1500000});
  if(r&&r.status===200&&!r.truncated&&pageKey(r.final_url||target)===pageKey(target)){targetHtml=String(r.html||'');text={...textFingerprint(targetHtml),observed_at:new Date().toISOString()}}
 }catch{}
 let links;
 try{links=await inboundLinkEvidence({target,query,candidates:candidatePages(target,{sitemapUrls,targetHtml}),readHtml})}
 catch{links={status:'UNAVAILABLE'}}
 // The GRAAF ContentScore runs only when the research says the text can stay (it decides whether it really can).
 let scan_result=null;
 if(!VERDICT[decision]&&typeof scan==='function'){try{scan_result=await scan(target)}catch{scan_result=null}}
 const quality=qualityOf(scan_result);
 // Effort evidence and copy overlap: the ranking pages the research already read (at most five, read publicly again,
 // never stored or shown: research only).
 let effort=null,copy=null;
 if(targetHtml){
  try{effort=effortSignals(targetHtml,target)}catch{effort=null}
  const texts=[];
  for(const url of [...new Set(competitorUrls)].slice(0,5)){
   try{const r=await readHtml(url,{redirects:1,limit:1500000});if(r&&r.status===200&&!r.truncated&&r.html)texts.push(mainText(r.html))}catch{}
  }
  copy=copyOverlap(mainText(targetHtml),texts);
 }
 const d=decideNoRewrite({decision,links,quality,copy});
 return {...d,target,links,quality,effort,copy,text,text_checks:[],link_checks:[],prewrite_url:prewriteLink({target,query,verdict:d.verdict,lang}),
  scan_result:quality?scan_result:null,note:'No ranking or traffic change is predicted. Nothing was changed on the website.'};
}

module.exports={QUALITY_THRESHOLD,qualityOf,linkLive,matchWords,buildNoRewrite,inboundLinkEvidence,candidatePages,decideNoRewrite,textFingerprint,mainText,prewriteLink,pageKey,MAX_PAGES,MAX_PROPOSALS};
