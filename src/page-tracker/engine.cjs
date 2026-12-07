'use strict';
// Page tracker (owner 2026-12-07): "you paste a link and see where it is" — positions per PAGE, not per keyword.
// The questions of a page come from Search Console when it is connected (the searches the page already shows up for),
// otherwise from the page itself (the main part of the H1 and the title) plus what Google itself suggests next to the
// results (related searches, People also ask) when it shares the page's words. Nothing is invented. Positions up to 100
// through Serper.dev (num 100 = 2 credits); not in the top 100 is shown as such, never as a number.
const R=require('../growth-tests/rules.cjs');
const P=require('../growth-tests/planner.cjs');
const norm=t=>String(t||'').replace(/\s+/g,' ').trim();
const plain=t=>norm(t).toLowerCase().normalize('NFD').replace(/\p{M}/gu,'');
const STOP=new Set(('de het een en van in op te voor met is wat hoe je jouw uw bij aan of als dat die dit zijn worden kan om naar ook niet meer '+
 'the a an and of in on to for with is what how your you are can do does el la los las un una y del en para con es que como su por').split(' '));
const tokens=t=>new Set((plain(t).match(/[\p{L}\p{N}]+/gu)||[]).filter(w=>w.length>=2&&!STOP.has(w)));
// Two questions that are the same search: all content words of the shorter one are in the other and it adds at most one
// word ("gratis rank tracker" / "gratis rank tracker google"); "rank tracker" and a longer question are different searches.
function similar(a,b){const x=tokens(a),y=tokens(b);if(!x.size||!y.size)return false;let n=0;for(const w of x)if(y.has(w))n++;
 return n===Math.min(x.size,y.size)&&Math.abs(x.size-y.size)<=1}
// The main part of a heading: before a colon, question mark, dash or pipe ("Gratis rank tracker: zie waar…" → "gratis rank tracker").
function mainPart(h){const clean=t=>plain(t).replace(/[^\p{L}\p{N} ]+/gu,' ').replace(/\s+/g,' ').trim();
 const full=clean(h),main=clean(String(h||'').split(/[:?|–—]|\s-\s/)[0]);return (main.split(' ').length>=2?main:full).split(' ').slice(0,8).join(' ')}
const LIMITS={QUESTIONS:5,CREDITS_PER_CHECK:2,EVERY_MS:2*86400000,MAX_PAGES:50};

// Serper.dev: organic links up to 100 plus Google's own suggestions on page 1.
function serper({env=process.env,fetchImpl=global.fetch}={}){
 const key=env.SERPER_API_KEY||env.SERPAPI_KEY||'';
 if(!key)return null;
 return async({query,country,language})=>{
  try{
   const r=await fetchImpl('https://google.serper.dev/search',{method:'POST',headers:{'X-API-KEY':key,'Content-Type':'application/json'},
    body:JSON.stringify({q:String(query).slice(0,300),gl:country,hl:language,num:100}),signal:AbortSignal.timeout(20000)});
   if(!r.ok)return {status:'FAILED',error:'Serper HTTP '+r.status};
   const d=await r.json();
   return {status:'OK',organic:(Array.isArray(d.organic)?d.organic:[]).map(o=>o&&o.link).filter(x=>typeof x==='string').slice(0,100),
    related:(d.relatedSearches||[]).map(x=>x&&x.query).filter(Boolean),paa:(d.peopleAlsoAsk||[]).map(x=>x&&x.question).filter(Boolean)};
  }catch(e){return {status:'FAILED',error:String(e.message||'search failed').slice(0,160)}}
 };
}
const hostOf=u=>{try{return new URL(u).hostname.toLowerCase().replace(/^www\./,'')}catch{return ''}};
// One result read: the position of this exact page, and the best page of the same site (another page may rank instead).
function positions(organic,pageUrl){
 const key=R.pageKey(pageUrl),host=hostOf(pageUrl);let page=null,site=null,siteUrl=null;
 (organic||[]).forEach((u,i)=>{const k=R.pageKey(u);if(!k)return;if(page===null&&k===key)page=i+1;
  if(site===null&&hostOf(u)===host){site=i+1;siteUrl=u}});
 return {position:page,site_position:site,site_url:site!==null&&R.pageKey(siteUrl)!==key?siteUrl:null};
}
// A suggestion fits the page when most of its words are on the page (title, H1, URL).
// (Three of four words at least: "perfect roofing inc" is another company, not a question of perfectroofingteam.com.)
function fits(q,pageWords){const t=[...tokens(q)];if(t.length<2)return false;const hit=t.filter(w=>pageWords.has(w)).length;return hit>=2&&hit/t.length>=0.75}
// The questions of a page. gscRows: [{query,impressions}] of this page (may be empty). search: Serper (one call for the
// main question; its result is also the first measurement).
async function discover({url,html,country,language,gscRows=[],gscLabel='Search Console',search}){
 const facts=P.pageFacts(url,html);
 const main=mainPart(facts.h1||facts.title);
 const pageWords=tokens([facts.title,facts.h1,new URL(url).pathname.replace(/[-/_]/g,' ')].join(' '));
 const out=[],seen=new Set();
 const add=(query,source)=>{const q=plain(query).replace(/[?!.]+$/,'');if(!q||q.split(' ').length<2||seen.has(q)||out.length>=LIMITS.QUESTIONS)return;
  if([...seen].some(s=>similar(s,q)))return;seen.add(q);out.push({query:q,source})};
 for(const r of [...gscRows].sort((a,b)=>(b.impressions||0)-(a.impressions||0)))add(r.query,gscLabel+': '+(r.impressions||0)+' impressions');
 let first=null;
 if(main){first=await search({query:main,country,language});add(main,'from the page: the main part of its H1')}
 if(first&&first.status==='OK')for(const s of [...first.related,...first.paa])if(fits(s,pageWords))add(s,'Google suggests it next to the results for “'+main+'”');
 return {questions:out,first:first&&first.status==='OK'?{query:plain(main),...positions(first.organic,url)}:null,title:facts.title,h1:facts.h1};
}
// The uploaded Search Console export (Performance → Export → ZIP) has the pages and the queries as two separate lists:
// which query belongs to this page is not in it. A query counts for this page when its words are (nearly) all the page's
// own words (title, H1, address); one word is never enough. Most impressions first. The page row gives its totals.
function fromExport({url,html,export:ex}){
 // An export filtered on this exact page (Performance → + New → Page → Exact URL, then Export): all its queries belong
 // to this page. Filtered on another page: none of them do.
 if(ex.page_filter){
  if(R.pageKey(ex.page_filter)!==R.pageKey(url))return {rows:[],page:null,exact:false,other_page:ex.page_filter};
  return {rows:(ex.queries||[]).filter(q=>q.impressions>0).sort((a,b)=>b.impressions-a.impressions).map(q=>({query:plain(q.query),impressions:q.impressions})),
   page:(ex.pages&&ex.pages.get(R.pageKey(url)))||null,exact:true};
 }
 const facts=P.pageFacts(url,html);
 const pageWords=tokens([facts.title,facts.h1,new URL(url).pathname.replace(/[-/_]/g,' ')].join(' '));
 const rows=(ex.queries||[]).filter(q=>q.impressions>0&&fits(q.query,pageWords)).sort((a,b)=>b.impressions-a.impressions)
  .map(q=>({query:plain(q.query),impressions:q.impressions}));
 return {rows,page:(ex.pages&&ex.pages.get(R.pageKey(url)))||null,exact:false};
}
// A change worth an e-mail: 10 places or more, or into/out of the top 10.
function notable(prev,now){
 const a=prev==null?101:prev,b=now==null?101:now;
 if(a===b)return null;
 if((a>10)!==(b>10))return b<=10?'into the top 10':'out of the top 10';
 return Math.abs(a-b)>=10?(b<a?'up '+(a-b)+' places':'down '+(b-a)+' places'):null;
}
module.exports={LIMITS,serper,positions,discover,fromExport,fits,notable,tokens,similar,mainPart};
