'use strict';
// Runs the existing Growth research for ONE public URL without a Tracker account.
// The engine is reused unchanged; it receives a read-only data source that only
// knows this page. No GSC, no Case Study, no AI draft, no database writes.
const {registerGrowthAutomaticResearch}=require('../tracker-growth-automatic-routes.cjs');

const FREE_PAGE_ID=1,FREE_CLIENT_ID=0;

// Fingerprint of the research code that is running. A cached result is reused only when it was made by the same code,
// so a fix is visible on the next check instead of after 24 hours.
let version=null;
function engineVersion(){
 if(version)return version;
 const fs=require('fs'),path=require('path'),h=require('crypto').createHash('sha256');
 const walk=dir=>fs.readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name)).forEach(e=>{
  const f=path.join(dir,e.name);
  if(e.isDirectory())walk(f);else if(/\.(cjs|js)$/.test(e.name)&&!/\.test\.(cjs|js)$/.test(e.name)){h.update(path.relative(dir,f));h.update(fs.readFileSync(f))}
 });
 walk(path.join(__dirname,'..'));
 return version=h.digest('hex').slice(0,16);
}

function validatePublicUrl(raw){
 let u,t=String(raw||'').trim();
 // Owner 2026-11-10: an address typed without "https://" ("contentscale.site/how-ai-search-works/") is completed; a
 // question in the address field gets a message that says so (the question belongs in the search term).
 if(t&&!/^[a-z][a-z0-9+.-]*:/i.test(t)&&/^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?([/?#][^\s]*)?$/i.test(t))t='https://'+t;
 if(/\s/.test(t)&&!/^https?:\/\/\S+$/i.test(t))return {error:'This looks like a question or text, not a web address. Enter the page address here (e.g. https://example.com/page/) and the question under Search term.'};
 try{u=new URL(t)}catch{return {error:'Enter a full web address, e.g. https://example.com/page/'}}
 if(!['https:','http:'].includes(u.protocol))return {error:'Only http(s) web pages can be checked'};
 if(u.username||u.password)return {error:'Web addresses with a login are not supported'};
 const host=u.hostname.toLowerCase();
 if(!host.includes('.')||/^[0-9.]+$/.test(host)||host.includes(':')||/(^|\.)(localhost|local|internal|lan|home|corp)$/.test(host))
  return {error:'Enter a public website address'};
 if(u.port&&!['80','443'].includes(u.port))return {error:'Enter a public website address'};
 u.hash='';
 const url=u.toString();
 if(url.length>500)return {error:'This web address is too long'};
 return {url,host};
}

// The engine asks for a handful of Tracker tables. Only the page itself exists; every optional source (snapshots, AI
// evidence, site inventory) is empty. Search Console: only the rows of a visitor's export that is verified for exactly
// this page (src/growth-free/gsc-export.cjs), answered as the Tracker's page-verified rows of this page.
function readOnlySource(page,{gscRows=[],sitemapUrls=[]}={}){
 return {async query(sql){
  if(/^\s*(UPDATE|INSERT|DELETE|CREATE|ALTER|DROP|TRUNCATE)\b/i.test(sql))throw Error('FREE_GROWTH_ENGINE_IS_READ_ONLY');
  if(sql.includes('LEFT(html_content')&&/FROM tracker_pages\b/.test(sql))
   return {rows:[{id:FREE_PAGE_ID,tracker_client_id:FREE_CLIENT_ID,url:page.url,keyword:page.keyword,brief_content:null,saved_html:null}]};
  if(/FROM tracker_pages\\b/.test(sql)&&/id<>\\$2/.test(sql))
   return {rows:sitemapUrls.filter(url=>url!==page.url).slice(0,300).map(url=>({id:null,tracker_client_id:FREE_CLIENT_ID,url,keyword:'',sitemap_candidate:true,source_status:'UNVERIFIED_URL_ONLY'}))};
  if(/FROM tracker_gsc_queries\b/.test(sql)&&/page_id=\$2/.test(sql)&&/evidence_scope='page_verified'/.test(sql)&&!/page_id<>/.test(sql))
   return {rows:gscRows.filter(r=>r&&r.source_page_url===page.url)};
  return {rows:[]};
 }};
}

// market: {countries,language} chosen by the visitor, used exactly like a market set in the Tracker (else derived).
async function runFreeGrowthResearch({url,query,market=null,gscRows=[],sitemapUrls=[]},deps={}){
 const page={id:FREE_PAGE_ID,url,keyword:String(query||'').trim().slice(0,120),case_study_active:false};
 const route={};
 const options={retryDelayMs:deps.retryDelayMs??1500};
 for(const k of ['fetchLive','searchLive','renderOwn','judgeTasks','buildOverview'])if(typeof deps[k]==='function')options[k]=deps[k];
 // Free-only pilot: leave Tracker's default research reader untouched.
 // Explicit dependency injection wins in tests and integrations.
 let firecrawl=null;
 if(!options.fetchLive){
  firecrawl=require('../growth-free-firecrawl-reader.cjs').createFreeGrowthFirecrawlReader({module:'FREE_GROWTH'});
  if(firecrawl.stats.enabled)options.fetchLive=firecrawl.reader;
 }
 if(market&&(market.countries?.length||market.language))options.loadPageMarkets=async()=>market;
 // Free Growth-only explicit location: pin Google organic discovery to the chosen
 // US state/city. Serper receives market.location; the same state scopes rival-page filtering.
 // Tracker Growth's search implementation remains unchanged.
 if(market?.location){
  const {statesIn}=require('../growth-serp-quality.cjs');
  const {discoverGrowthCompetitorsWithFallback}=require('../growth-public-search-discovery.cjs');
  const lookup=options.searchLive||discoverGrowthCompetitorsWithFallback;
  // Outside the US (owner 2026-11-21): Google in the first market's country and language, localised to the place.
  const first=String((market.countries||[])[0]||'US').toUpperCase();
  const {glOf}=require('../growth-search-locale.cjs'),{DEFAULT_LANGUAGE}=require('../rank-free/engine.cjs');
  options.searchLive=(args)=>{
   const us=first==='US',gl=us?'us':glOf(first),hl=us?'en':(market.language||DEFAULT_LANGUAGE[gl]||'en');
   const local={...(args.market||{}),states:us?statesIn(market.location):[],country:gl,...(us?{}:{gl,hl}),location:market.location,source:'VISITOR_SELECTED_SEARCH_LOCATION'};
   return lookup({...args,market:local});
  };
 }
 registerGrowthAutomaticResearch({get(p,...h){route[p]=h}},readOnlySource(page,{gscRows,sitemapUrls}),(req,res,next)=>{
  req.growthTrackerClientId=FREE_CLIENT_ID;req.growth={can_edit:false,pages:[page]};next();
 },options);
 const stack=route['/api/tracker-client/:token/growth/auto-research'];
 const req={params:{token:'free-growth-check'},query:{page_id:String(FREE_PAGE_ID)}};
 const res={statusCode:200,status(c){this.statusCode=c;return this},set(){return this},json(b){this.body=b;return this}};
 await new Promise((ok,bad)=>{
  const at=i=>{if(i>=stack.length)return ok();Promise.resolve(stack[i](req,res,()=>at(i+1))).then(()=>{if(i===stack.length-1)ok()},bad)};
  at(0);
 });
 if(firecrawl&&res.body&&typeof res.body==='object'&&!Array.isArray(res.body)){
  res.body.research_reader={...firecrawl.stats};
 }
 if (res.statusCode === 200 && res.body?.success) {
  const {checkToolAccess}=require('./tool-access.cjs');
  const {renderPublicGrowthPage}=require('../growth-safe-browser-renderer.cjs');
  const access=await checkToolAccess({report:res.body,url,render:deps.renderToolAccess||renderPublicGrowthPage,fetchLive:deps.fetchLive});
  if(access)res.body.tool_access=access;
 }
 return {statusCode:res.statusCode,report:res.body};
}

module.exports={runFreeGrowthResearch,engineVersion,validatePublicUrl,readOnlySource};
