'use strict';
// WP Connect × Google Search Console (owner 2026-12-03: "wat kunnen we doen om de concurrentie voorbij te gaan" → 1. links
// where they move rankings, 2. proof per link).
// 1. Opportunities: pages of a connected site that already rank on positions 5–20 for a query with real impressions. A
//    link proposal then has a reason ("staat op 8,3 voor X, 420 vertoningen in 28 dagen"). Only Search Console numbers.
// 2. Proof: for every placed link the destination page is measured in Search Console in the 28 days before and the 28
//    days after the day the link went live (the same windows as Growth publications). A period is read only once it is
//    final (last day + 3 days). A missing row is reported as "no data", never as zero.
const {getPageMetrics,getQueryPages}=require('./gsc-client');
const {windowDates}=require('./tracker-growth-measurement.cjs');

const DAY=86400000;
const ymd=ms=>new Date(ms).toISOString().slice(0,10);
const MIN_POSITION=5,MAX_POSITION=20,MIN_IMPRESSIONS=20;

// A Search Console property that belongs to this site: sc-domain:<host or parent domain>, or the https URL prefix.
function propertyForSite(value,origin){
 if(typeof value!=='string')return null;
 const property=value.trim();
 const host=new URL(origin).hostname.toLowerCase();
 const domain=/^sc-domain:([a-z0-9.-]+)$/i.exec(property);
 if(domain){
  const d=domain[1].toLowerCase();
  return d.includes('.')&&(host===d||host.endsWith('.'+d))?'sc-domain:'+d:null;
 }
 try{
  const url=new URL(property);
  if(url.protocol!=='https:'||url.search||url.hash||url.username||url.password)return null;
  const h=url.hostname.toLowerCase();
  if(h!==host&&h!=='www.'+host&&'www.'+h!==host)return null;
  return url.origin+(url.pathname.endsWith('/')?url.pathname:url.pathname+'/');
 }catch{return null}
}

const pageKey=url=>{try{const u=new URL(url);u.hash='';u.search='';return u.href}catch{return null}};

// rows: [{query,url,clicks,impressions,position}] from getQueryPages. Returns the best opportunity per page.
function opportunitiesFromRows(rows,origin,{limit=20,minImpressions=MIN_IMPRESSIONS}={}){
 const pages=new Map();
 for(const row of rows||[]){
  const url=pageKey(row.url);
  if(!url||new URL(url).origin!==origin)continue;
  if(!Number.isFinite(row.impressions)||!Number.isFinite(row.position)||!Number.isFinite(row.clicks))continue;
  const page=pages.get(url)||{url,impressions:0,clicks:0,best:null};
  page.impressions+=row.impressions;page.clicks+=row.clicks;
  if(row.position>=MIN_POSITION&&row.position<=MAX_POSITION&&row.impressions>=minImpressions&&
     (!page.best||row.impressions>page.best.impressions))page.best={query:row.query,impressions:row.impressions,clicks:row.clicks,position:row.position};
  pages.set(url,page);
 }
 return [...pages.values()].filter(p=>p.best)
  .sort((a,b)=>b.best.impressions-a.best.impressions||a.best.position-b.best.position)
  .slice(0,limit)
  .map(p=>({url:p.url,query:p.best.query,position:Math.round(p.best.position*10)/10,query_impressions:p.best.impressions,
   query_clicks:p.best.clicks,page_impressions:p.impressions,page_clicks:p.clicks}));
}

function lastFinalRange(now=new Date(),days=28){
 const end=now.getTime()-3*DAY;
 return {startDate:ymd(end-(days-1)*DAY),endDate:ymd(end)};
}

async function readOpportunities({property,origin,token,fetchImpl=fetch,now=new Date(),reader=getQueryPages}){
 const range=lastFinalRange(now);
 const rows=await reader(property,{...range,minImpressions:1,rowLimit:25000},token,fetchImpl);
 return {...range,opportunities:opportunitiesFromRows(rows,origin)};
}

// Which measurement periods are final (last day + 3 days) for a link that went live on appliedAt.
function measurementPlan(appliedAt,now=new Date()){
 const windows=windowDates(new Date(appliedAt).toISOString());
 const final=period=>Date.parse(windows[period].end+'T23:59:59Z')<=now.getTime()-3*DAY;
 return {windows,final:['before','after'].filter(final),
  after_available_on:ymd(Date.parse(windows.after.end+'T00:00:00Z')+4*DAY)};
}

async function measurePeriod({property,pageUrl,query,start,end,token,fetchImpl=fetch,reader=getPageMetrics}){
 const r=await reader(property,pageUrl,{startDate:start,endDate:end,withQueries:Boolean(query),queryLimit:25000},token,fetchImpl);
 const page=Number.isFinite(r.impressions)&&Number.isFinite(r.clicks)
  ?{clicks:r.clicks,impressions:r.impressions,position:Number.isFinite(r.position)?Math.round(r.position*10)/10:null}:null;
 const row=query?(r.topQueries||[]).find(x=>String(x.query).trim().toLowerCase()===query.trim().toLowerCase()):null;
 const exact=row&&Number.isFinite(row.impressions)&&Number.isFinite(row.clicks)
  ?{query:row.query,clicks:row.clicks,impressions:row.impressions,position:Number.isFinite(row.position)?Math.round(row.position*10)/10:null}:null;
 return {start,end,page,query:exact};
}

// Measures the final periods that are not measured yet. Returns the new measurement object (or the old one if nothing new).
async function measureLink({measurement,appliedAt,property,pageUrl,query,token,fetchImpl=fetch,now=new Date(),reader}){
 const plan=measurementPlan(appliedAt,now);
 const out={...(measurement||{}),windows:plan.windows,after_available_on:plan.after_available_on};
 for(const period of plan.final){
  if(out[period])continue;
  const w=plan.windows[period];
  out[period]=await measurePeriod({property,pageUrl,query,start:w.start,end:w.end,token,fetchImpl,reader});
  out[period].measured_at=now.toISOString();
 }
 return out;
}

function serviceAccountEmail(env=process.env){
 try{return JSON.parse(env.GSC_SERVICE_ACCOUNT_JSON||'').client_email||null}catch{return null}
}

module.exports={propertyForSite,opportunitiesFromRows,readOpportunities,lastFinalRange,measurementPlan,measurePeriod,measureLink,
 serviceAccountEmail,MIN_POSITION,MAX_POSITION,MIN_IMPRESSIONS};
