'use strict';
// Test planner (owner 2026-12-06): plans the tests of a whole site automatically and explains every choice.
// 1. Reads every public page (WordPress REST: pages and posts) and the internal links in the main content.
// 2. Leaves out what cannot be tested, with the reason: homepage, hub, contact/legal, case studies, another market,
//    unreadable, too little text, and pages that are (or were) in a test (a page never runs twice at the same time,
//    and never gets the same test type twice).
// 3. Groups pages into topic clusters; one test per cluster at a time, clusters run side by side.
// 4. Chooses the test type per cluster (few incoming links: link test; otherwise microsemantics), the owner can switch.
// 5. Ranks pages: AI Overview seen for the question (checked once now), demand from Search Console when available,
//    position 4-20, room to improve. Pairs similar pages; a draw decides which one is the test page.
// 6. For link tests: picks pages outside every test that do not link yet, with the paragraph where the link fits.
const {randomInt}=require('node:crypto');
const R=require('./rules.cjs');
const {mainText}=require('../growth-free/no-rewrite.cjs');
const {automaticSuggestions}=require('../growth-wordpress-links.cjs');
const {contentHtml}=require('../growth-wordpress-client-link-audit.cjs');
const {parse}=require('parse5');

const LIMITS=Object.freeze({MAX_PAGES:500,MIN_WORDS:300,MAX_PER_TEST:10,MIN_PAIRS:2,FEW_LINKS:3,AIO_PRECHECK_MAX:80,SOURCES_PER_PAGE:2,CLUSTER_SIMILARITY:0.18,
 // AI Overview checks per page per device: 16 planned slots plus some retries.
 SEARCHES_PER_PAGE:18});
const STOP=new Set(('de het een en van in op te voor met is wat hoe je jouw uw je bij aan of als dat die dit zijn worden kan om naar ook niet meer '+
 'the a an and of in on to for with is what how your you at or as that this are be can do does from by why when which '+
 'el la los las un una y de del en para con es que como su sus por al lo se')
 .split(/\s+/));
const LEGAL=/(^|\/)(contact|contacto|privacy|privacidad|cookie|cookies|voorwaarden|algemene-voorwaarden|terms|disclaimer|impressum|aviso-legal|sitemap|login|account|cart|winkelwagen|checkout|bedankt|thank-you|gracias)(\/|$)/i;
const HUB=/(^|\/)(diensten|services|servicios|blog|nieuws|news|categorie|category|tag|author|auteur)(\/|$)/i;
const CASE=/case[\s-]?stud|casestud|caso[\s-]de[\s-]estudio/i;

const norm=t=>String(t||'').replace(/\s+/g,' ').trim();
const plain=t=>norm(t).toLowerCase().normalize('NFD').replace(/\p{M}/gu,'');
const words=t=>(plain(t).match(/[\p{L}\p{N}]+/gu)||[]);
const tokens=t=>new Set(words(t).filter(w=>w.length>=3&&!STOP.has(w)&&!/^\d+$/.test(w)));
function walk(node,fn){fn(node);for(const c of node.childNodes||[])walk(c,fn)}
const textOf=n=>n.nodeName==='#text'?n.value:(n.childNodes||[]).map(textOf).join(' ');

// Not a core answer: the author/date line, and an intro that only announces what the article explains.
const BYLINE=/^(door|by|por|geschreven door|written by|escrito por)\s|\b(opgesteld|bijgewerkt|gepubliceerd|published|updated|publicado|actualizado)\s+(op|on|el)\s+\d/i;
const META_INTRO=/\b(in )?(dit artikel|this article|este art[ií]culo)\s+(legt|laat|beschrijft|lees je|explains|shows|covers|explica|muestra)/i;
// A paragraph that marks itself as the short answer wins over the first paragraph.
const ANSWER_MARK=/^(kort antwoord|kort gezegd|in het kort|short answer|in short|respuesta corta|en resumen|en pocas palabras)\b/i;

// Facts of one page from its HTML: title, H1, words, internal links in the main content, and the first answer paragraph.
function pageFacts(url,html){
 let title='',h1='';const doc=parse(String(html||''));
 walk(doc,n=>{if(!title&&n.tagName==='title')title=norm(textOf(n));if(!h1&&n.tagName==='h1')h1=norm(textOf(n))});
 const links=[...new Set(R.contentLinks(html,url).map(l=>l.split(' | ')[0]))];
 const text=mainText(html);let answer='';
 try{const cands=[];walk(parse(contentHtml(String(html||''))),n=>{if(n.tagName==='p'){const t=norm(textOf(n));if(t.split(' ').length>=15&&!BYLINE.test(t)&&!META_INTRO.test(t))cands.push(t)}});
  answer=cands.find(t=>ANSWER_MARK.test(t))||cands[0]||''}catch{}
 return {title,h1,words:words(text).length,links,answer:answer.slice(0,600)};
}

// Why a page cannot be part of a test (null when it can). Order: the most basic reason first.
function exclusion(page,{origin,language,register,type}){
 const u=new URL(page.url),path=u.pathname.replace(/\/+$/,'')||'/';
 if(!page.readable)return 'The page could not be read completely';
 if(path==='/')return 'Homepage: it links to almost everything and stays unchanged';
 const seg=path.split('/').filter(Boolean)[0]||'';
 if(/^[a-z]{2}$/.test(seg)&&seg!==language)return 'Another market ('+seg+')';
 if(u.origin!==origin)return 'Another site';
 if(LEGAL.test(path))return 'Contact, legal or account page';
 if(CASE.test(path)||CASE.test(page.h1))return 'Case study: protected, it is not changed';
 if(HUB.test(path))return 'Overview page (hub): it mainly links to other pages';
 if(page.words<LIMITS.MIN_WORDS)return 'Too little text to test ('+page.words+' words, at least '+LIMITS.MIN_WORDS+')';
 const r=register.get(R.pageKey(page.url));
 if(r&&r.running)return r.running_own?'Already in a running test (“'+r.running+'”)':'Linking page in the running test “'+r.running+'”';
 if(r&&type&&r.done.includes(type))return 'Already had a '+(type==='INCOMING_LINKS'?'link':'microsemantics')+' test';
 return null;
}

// Register of a site: which pages are in a running test (in any role, also as linking page) and which test types a page
// already had. Built from the stored tests.
function buildRegister(rows){
 const reg=new Map();const get=k=>{if(!reg.has(k))reg.set(k,{running:null,running_own:false,done:[]});return reg.get(k)};
 for(const r of rows){
  const keys=[[R.pageKey(r.url),true],...(r.sources||[]).map(s=>[R.pageKey(s),false])];
  for(const [k,own] of keys){if(!k)continue;const e=get(k);
   if(r.status!=='DONE'){e.running=e.running||r.name;if(own)e.running_own=true}
   else if(own&&r.role!=='SOURCE')e.done.push(r.type)}
 }
 return reg;
}

// Topic clusters from the words in title, H1 and address (average similarity, deterministic). Small groups that cannot
// hold a test (fewer than 4 pages) are joined to the closest cluster.
function jaccard(a,b){let n=0;for(const x of a)if(b.has(x))n++;return n?n/(a.size+b.size-n):0}
function clusters(pages){
 const items=pages.map(p=>({p,t:tokens(p.title+' '+p.h1+' '+new URL(p.url).pathname.replace(/[-/]/g,' '))}));
 let groups=items.map(i=>[i]);
 const sim=(g,h)=>{let s=0;for(const a of g)for(const b of h)s+=jaccard(a.t,b.t);return s/(g.length*h.length)};
 for(;;){let best=null;
  for(let i=0;i<groups.length;i++)for(let j=i+1;j<groups.length;j++){const s=sim(groups[i],groups[j]);if(s>=LIMITS.CLUSTER_SIMILARITY&&(!best||s>best.s))best={i,j,s}}
  if(!best)break;groups[best.i]=groups[best.i].concat(groups[best.j]);groups.splice(best.j,1);
 }
 for(;;){const small=groups.findIndex(g=>g.length<4);if(small<0||groups.length<2)break;
  const g=groups[small];let bi=-1,bs=-1;groups.forEach((h,i)=>{if(i===small)return;const s=sim(g,h)+(h.length>=4?0.001:0);if(s>bs){bs=s;bi=i}});
  groups[bi]=groups[bi].concat(g);groups.splice(small,1);
 }
 return groups.map(g=>{
  const count=new Map();for(const i of g)for(const w of i.t)count.set(w,(count.get(w)||0)+1);
  const label=[...count].filter(([,n])=>n>=2).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,3).map(([w])=>w);
  const urls=g.map(i=>i.p.url).sort();
  return {label:label.length?label.join(' · '):'mixed pages',key:R.pageKey(urls[0]),pages:g.map(i=>i.p)};
 });
}

// The question of a page: the top Search Console query for the page when there is one, otherwise its H1.
function questionOf(page,gsc){
 const g=gsc&&gsc.pages.get(R.pageKey(page.url));
 if(g&&g.top_query)return {query:g.top_query,source:'Search Console: most impressions for this page'};
 const clean=t=>plain(t).replace(/[^\p{L}\p{N} ]+/gu,' ').replace(/\s+/g,' ').trim();
 const full=clean(page.h1||page.title);
 // The main part of the H1: before a colon, question mark, dash or pipe ("Internationale SEO: de gids voor 2026" →
 // "internationale seo"); the subtitle is not what people search.
 const main=clean(String(page.h1||page.title||'').split(/[:?|–—]|\s-\s/)[0]);
 const q=(main.split(' ').length>=2?main:full).split(' ').slice(0,8).join(' ');
 return {query:q,source:'from the H1'+(q!==full.split(' ').slice(0,8).join(' ')?' (its main part)':'')+'; no Search Console question available'};
}

// Search Console per page: from a connected property (query x page rows) or from an uploaded "Pages" export (CSV).
function gscFromRows(rows){
 const pages=new Map();
 for(const r of rows){const k=R.pageKey(r.url);if(!k)continue;const e=pages.get(k)||{clicks:0,impressions:0,pos_w:0,top_query:null,top_impr:-1,queries:new Set()};
  e.clicks+=r.clicks||0;e.impressions+=r.impressions||0;e.pos_w+=(r.position||0)*(r.impressions||0);
  if(r.query){e.queries.add(plain(r.query));if((r.impressions||0)>e.top_impr){e.top_impr=r.impressions||0;e.top_query=r.query}}
  pages.set(k,e)}
 for(const e of pages.values())e.position=e.impressions?Math.round(e.pos_w/e.impressions*10)/10:null;
 return {pages,source:'connected'};
}
function gscFromCsv(text){
 const lines=String(text||'').replace(/^﻿/,'').split(/\r?\n/).filter(l=>l.trim());
 if(lines.length<2)throw Error('GSC_CSV_EMPTY');
 const split=l=>{const out=[];let cur='',q=false;for(const ch of l){if(ch==='"')q=!q;else if(ch===','&&!q){out.push(cur);cur=''}else cur+=ch}out.push(cur);return out.map(s=>s.trim())};
 const head=split(lines[0]).map(h=>plain(h));
 const col=re=>head.findIndex(h=>re.test(h));
 const iu=col(/page|pagina|url/),ic=col(/click|klik/),ii=col(/impression|vertoning|impresion/),ip=col(/position|positie|posicion/);
 if(iu<0||ii<0)throw Error('GSC_CSV_COLUMNS');
 // Counts are whole numbers (any separator is a thousands separator); the position has one decimal ("23,4" or "23.4").
 const int=s=>Number(String(s||'').replace(/[^\d]/g,''))||0;
 const dec=s=>Number(String(s||'').replace(/[^\d.,]/g,'').replace(',','.'))||null;
 const rows=lines.slice(1).map(split).filter(c=>/^https?:/.test(c[iu]||'')).map(c=>({url:c[iu],clicks:ic>=0?int(c[ic]):0,impressions:int(c[ii]),position:ip>=0?dec(c[ip]):null}));
 const g=gscFromRows(rows);g.source='uploaded';return g;
}

// Priority of a page inside its cluster, with the reasons that make it up.
function priority(page,gsc,type){
 const why=[];let score=0;
 if(page.aio===true){score+=100;why.push('AI Overview seen for “'+page.query+'”')}
 if(page.rank_now!==undefined)why.push(page.rank_now?'now #'+page.rank_now+' in Google for this question':'now not in the top 100 for this question');
 else if(page.aio===null)why.push('AI Overview not checked');
 const g=gsc&&gsc.pages.get(R.pageKey(page.url));
 if(g){score+=Math.min(40,Math.log10(1+g.impressions)*10);why.push(g.impressions+' impressions, '+g.clicks+' clicks'+(g.position!=null?', position '+g.position:''));
  if(g.position!=null&&g.position>=4&&g.position<=20){score+=15;why.push('within reach (position 4-20)')}}
 if(type==='INCOMING_LINKS'){score+=Math.max(0,10-page.incoming)*3;why.push(page.incoming+' internal links to this page')}
 else{why.push(page.incoming+' internal links; the first answer paragraph is the core answer to improve')}
 return {score:Math.round(score*10)/10,why};
}

// Pairs of similar pages (fewest links and length close together); a draw decides the test page in each pair.
// Pages that link to each other directly are never a pair (a change on one would reach the other).
// Two questions that are nearly the same (all content words of the shorter one are in the other): two such pages would measure the same search.
function similarQuestions(a,b){const x=tokens(a),y=tokens(b);if(!x.size||!y.size)return false;
 let n=0;for(const w of x)if(y.has(w))n++;return n===Math.min(x.size,y.size)}
function pairs(list,{draw=n=>randomInt(n)}={}){
 const left=[...list].sort((a,b)=>a.incoming-b.incoming||a.words-b.words||a.url.localeCompare(b.url));
 const out=[],reserve=[];
 while(left.length){const a=left.shift();
  const i=left.findIndex(b=>!a.linkSet.has(R.pageKey(b.url))&&!b.linkSet.has(R.pageKey(a.url))&&!(a.gscQueries&&b.gscQueries&&(a.gscQueries.has(plain(b.query))||b.gscQueries.has(plain(a.query))))&&!similarQuestions(a.query,b.query));
  if(i<0){reserve.push({page:a,reason:'No similar page to compare with that does not link to it or compete for its question'});continue}
  const b=left.splice(i,1)[0];const flip=draw(2);
  out.push({treated:flip?b:a,control:flip?a:b,draw:flip});
 }
 return {pairs:out,reserve};
}

// Plans the tests of one site. Pure apart from the injected readers (inventory, page reader, AI Overview check).
async function planSite({site,country,language,device,gsc=null,register=new Map(),runningClusterUrls=new Set(),overrides={},aioCache=new Map(),aioBatch=null,rank=null,maxChecks=Infinity,
 inventory,readHtml,aio,draw,progress=()=>{},now=new Date()}){
 const origin=new URL(site).origin;
 if(/perfectroofingteam\.com$/i.test(new URL(origin).hostname))throw Error('PROTECTED_SITE');
 // 1. Inventory.
 const urls=new Map();let incomplete=false;
 for(const kind of ['pages','posts'])for(let page=1;page<=20&&urls.size<LIMITS.MAX_PAGES;page++){
  let c;try{c=await inventory({siteUrl:origin,kind,page})}catch{incomplete=true;break}
  for(const it of c.items){if(urls.size>=LIMITS.MAX_PAGES)break;const k=R.pageKey(it.url);if(k&&!urls.has(k))urls.set(k,{url:it.url,kind:kind==='posts'?'post':'page'})}
  if(!c.may_have_next_page)break;
 }
 if(!urls.size)throw Error('INVENTORY_EMPTY');
 // 2. Read every page (bounded concurrency).
 const list=[...urls.values()],pages=[];let done=0;
 for(let i=0;i<list.length;i+=6){
  const got=await Promise.all(list.slice(i,i+6).map(async it=>{
   const r=await readHtml(it.url,{redirects:0,limit:1500000}).catch(()=>null);
   const ok=r&&r.status===200&&!r.truncated&&r.html;
   return ok?{...it,readable:true,html:r.html,...pageFacts(it.url,r.html)}:{...it,readable:false,title:'',h1:'',words:0,links:[],answer:''};
  }));
  pages.push(...got);done+=got.length;progress({step:'read',done,total:list.length});
 }
 // Incoming links counted from the main content of every readable page.
 const byKey=new Map(pages.map(p=>[R.pageKey(p.url),p]));
 for(const p of pages){p.linkSet=new Set(p.links);p.incomingFrom=[]}
 for(const p of pages)for(const l of p.links){const t=byKey.get(l);if(t&&t!==p)t.incomingFrom.push(p.url)}
 for(const p of pages){p.incoming=p.incomingFrom.length;
  const q=questionOf(p,gsc);p.query=q.query;p.query_source=q.source;
  const g=gsc&&gsc.pages.get(R.pageKey(p.url));p.gscQueries=g&&g.queries&&g.queries.size?g.queries:null;p.aio=null}
 // 3. Exclusions (type-independent) and questions that are not unique.
 const excluded=[];const eligible=[];const seenQ=new Map();const running=[];
 for(const p of pages){const why=exclusion(p,{origin,language,register});
  if(why){excluded.push({url:p.url,reason:why});if(/^Already in a running test/.test(why))running.push(p);continue}
  if(!p.query||p.query.split(' ').length<2){excluded.push({url:p.url,reason:'No usable question (H1 too short and no Search Console question)'});continue}
  const dup=seenQ.get(plain(p.query));if(dup){excluded.push({url:p.url,reason:'Same question as '+dup+' (one question belongs to one page)'});continue}
  seenQ.set(plain(p.query),p.url);eligible.push(p)}
 // 4. Clusters (all eligible pages plus the pages of running tests, so a cluster with a running test is skipped).
 const cl=clusters([...eligible,...running]);
 const runningKeys=new Set(running.map(p=>R.pageKey(p.url)));
 // 5. AI Overview pre-check: one check per page (per device), most promising pages first, bounded by the limit and the
 //    budget; all questions at once (the provider's queue). Failures are counted and shown, never read as "no AI Overview".
 const devices=R.devicesOf({device});
 const batch=aioBatch||(async list=>{const results=[];for(const q of list)results.push(await aio(q).catch(()=>({status:'FAILED',error:'check failed'})));return {results,cost:0}});
 const order=[...eligible].sort((a,b)=>a.incoming-b.incoming);const todo=[];
 for(const p of order){const hit=aioCache.get(R.pageKey(p.url)+'|'+plain(p.query));
  if(hit){p.aio=hit.aio;if(hit.rank!==undefined)p.rank_now=hit.rank;continue}
  if(todo.length>=LIMITS.AIO_PRECHECK_MAX||(todo.length+1)*devices.length>maxChecks)break;todo.push(p)}
 if(eligible.length&&!todo.length&&!eligible.some(p=>p.aio!=null)&&maxChecks<devices.length)throw Error('BUDGET');
 const asks=todo.flatMap(p=>devices.map(d=>({query:p.query,country,language,device:d})));
 const {results,cost}=asks.length?await batch(asks,pr=>progress({step:'aio',done:pr.done,total:pr.total})):{results:[],cost:0};
 let failed=0,firstError=null;const checked=todo.length;
 todo.forEach((p,i)=>{const got=results.slice(i*devices.length,(i+1)*devices.length);const ok=got.filter(x=>x&&x.status==='OK');
  if(!ok.length){failed++;firstError=firstError||(got.find(x=>x&&x.error)||{}).error||'check failed';p.aio=null;return}
  p.aio=ok.some(x=>x.aio_present);p.aio_checked_at=now.toISOString();aioCache.set(R.pageKey(p.url)+'|'+plain(p.query),{aio:p.aio})});
 if(checked&&failed===checked)throw Object.assign(Error('AIO_UNAVAILABLE'),{detail:firstError});
 // Position up to 100 now (Serper.dev), for the reasons shown with every page.
 if(rank)for(const p of todo){const r=await rank({query:p.query,country,language}).catch(()=>null);
  if(r&&r.status==='OK'){p.rank_now=R.organicPosition(r.organic,p.url);const c=aioCache.get(R.pageKey(p.url)+'|'+plain(p.query));if(c)c.rank=p.rank_now}}
 // 6. Per cluster: type, pages, pairs, linking pages.
 const used=new Set();const tests=[],skipped=[];const reserve=[];
 for(const c of cl){
  if(c.pages.some(p=>runningKeys.has(R.pageKey(p.url))||runningClusterUrls.has(R.pageKey(p.url)))){skipped.push({cluster:c.label,reason:'A test is already running in this cluster'});
   for(const p of c.pages)if(!runningKeys.has(R.pageKey(p.url)))reserve.push({url:p.url,reason:'Waits until the running test in its cluster is done'});continue}
  const few=c.pages.filter(p=>p.incoming<=LIMITS.FEW_LINKS).length;
  const auto=few>=c.pages.length/2?'INCOMING_LINKS':'MICROSEMANTICS';
  const type=overrides[c.key]||auto;
  const typeWhy=overrides[c.key]?'Chosen by the owner':
   auto==='INCOMING_LINKS'?few+' of '+c.pages.length+' pages have '+LIMITS.FEW_LINKS+' or fewer internal links: more links can make a difference':
   'Most pages already have internal links: a sharper core answer is the change to test';
  const usable=[];
  for(const p of c.pages){const why=exclusion(p,{origin,language,register,type});
   if(why){excluded.push({url:p.url,reason:why});continue}
   if(used.has(R.pageKey(p.url))){reserve.push({url:p.url,reason:'Already a linking page in another proposed test'});continue}
   if(p.aio===false){excluded.push({url:p.url,reason:'No AI Overview for “'+p.query+'” on '+now.toISOString().slice(0,10)+': nothing to measure'});continue}
   if(type==='MICROSEMANTICS'&&!p.answer){excluded.push({url:p.url,reason:'No answer paragraph found to improve'});continue}
   usable.push({...p,prio:priority(p,gsc,type)})}
  usable.sort((a,b)=>b.prio.score-a.prio.score||a.url.localeCompare(b.url));
  const top=usable.slice(0,LIMITS.MAX_PER_TEST);for(const p of usable.slice(LIMITS.MAX_PER_TEST))reserve.push({url:p.url,reason:'Lower priority than the '+LIMITS.MAX_PER_TEST+' pages chosen in this cluster'});
  const pr=pairs(top,{draw});for(const r of pr.reserve)reserve.push({url:r.page.url,reason:r.reason});
  const chosen=[];
  for(const pair of pr.pairs){
   const near=chosen.flatMap(c=>[c.treated,c.control]).find(o=>similarQuestions(o.query,pair.treated.query)||similarQuestions(o.query,pair.control.query));
   if(near){reserve.push({url:pair.treated.url,reason:'Question too close to “'+near.query+'” in the same test'},{url:pair.control.url,reason:'Its pair was left out (question too close to another page in the test)'});continue}
   let sources=[];
   if(type==='INCOMING_LINKS'){
    const inTest=new Set([...top.map(p=>R.pageKey(p.url))]);
    const candidates=pages.filter(s=>s.readable&&R.pageKey(s.url)!==R.pageKey(pair.treated.url)&&!inTest.has(R.pageKey(s.url))&&!used.has(R.pageKey(s.url))&&
     !s.linkSet.has(R.pageKey(pair.treated.url))&&!exclusionForSource(s,{origin,language,register}))
     .map(s=>({url:s.url,rendered:contentHtml(s.html)}));
    sources=automaticSuggestions(candidates,pair.treated.url,pair.treated.query,LIMITS.SOURCES_PER_PAGE,{client:true})
     .map(s=>({url:s.source,anchor:s.anchor,paragraph:norm(s.paragraph||s.context||'').slice(0,400),why:'Talks about “'+s.anchor+'” and does not link to the page yet'}));
    if(!sources.length){reserve.push({url:pair.treated.url,reason:'No other page has a natural place for a link to it'},{url:pair.control.url,reason:'Its pair could not get a link'});continue}
   }
   chosen.push({...pair,sources});
  }
  if(chosen.length<LIMITS.MIN_PAIRS){skipped.push({cluster:c.label,reason:'Fewer than '+LIMITS.MIN_PAIRS+' usable pairs (a test needs at least 2 test pages and 2 comparison pages)'});
   for(const p of chosen){reserve.push({url:p.treated.url,reason:'Cluster too small for a test'},{url:p.control.url,reason:'Cluster too small for a test'})}continue}
  for(const p of chosen){used.add(R.pageKey(p.treated.url));used.add(R.pageKey(p.control.url));for(const s of p.sources)used.add(R.pageKey(s.url))}
  const page=(p,role,pair)=>({url:p.url,role,query:p.query,query_source:p.query_source,why:p.prio.why,score:p.prio.score,incoming:p.incoming,words:p.words,
   draw:'Draw '+(pair.draw?'heads':'tails')+': this page became the '+(role==='TREATED'?'test page':'comparison page'),
   ...(role==='TREATED'&&type==='INCOMING_LINKS'?{sources:pair.sources.map(s=>s.url),source_detail:pair.sources}:{}),
   ...(role==='TREATED'&&type==='MICROSEMANTICS'?{core_before:p.answer}:{})});
  const testPages=chosen.flatMap(pr2=>[page(pr2.treated,'TREATED',pr2),page(pr2.control,'CONTROL',pr2)]);
  tests.push({cluster:c.label,cluster_key:c.key,type,type_why:typeWhy,other_type:type==='INCOMING_LINKS'?'MICROSEMANTICS':'INCOMING_LINKS',
   name:(type==='INCOMING_LINKS'?'Links':'Core answers')+' · '+c.label,country,language,device,pages:testPages,
   estimated_searches:testPages.length*LIMITS.SEARCHES_PER_PAGE*R.devicesOf({device}).length});
 }
 return {site:origin,country,language,device,read:pages.length,readable:pages.filter(p=>p.readable).length,inventory_incomplete:incomplete,
  gsc:gsc?gsc.source:'none',aio_checked:checked,aio_failed:failed,aio_error:firstError,cost,tests,skipped,excluded,reserve,
  pages_in_tests:tests.reduce((n,t)=>n+t.pages.length,0),estimated_searches:tests.reduce((n,t)=>n+t.estimated_searches,0),estimated_cost_usd:Math.round(tests.reduce((n,t)=>n+t.estimated_searches,0)*0.0012*100)/100,
  clusters:cl.map(c=>({label:c.label,key:c.key,pages:c.pages.length})),aio_cache:[...aioCache]};
}
// A linking page must be a normal readable page of the same market that is not in any running test.
function exclusionForSource(p,{origin,language,register}){
 const u=new URL(p.url),path=u.pathname.replace(/\/+$/,'')||'/';
 if(path==='/'||u.origin!==origin||LEGAL.test(path)||CASE.test(path)||CASE.test(p.h1))return true;
 const seg=path.split('/').filter(Boolean)[0]||'';if(/^[a-z]{2}$/.test(seg)&&seg!==language)return true;
 const r=register.get(R.pageKey(p.url));return !!(r&&r.running);
}

const notCoreAnswer=t=>BYLINE.test(norm(t))||META_INTRO.test(norm(t));
module.exports={LIMITS,pageFacts,notCoreAnswer,similarQuestions,exclusion,buildRegister,clusters,questionOf,gscFromRows,gscFromCsv,priority,pairs,planSite};
