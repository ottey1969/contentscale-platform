'use strict';
// One AI Overview check for the test log: is there an AI Overview for the question (fixed country, language, device),
// and which pages does it cite. SerpApi (the same account as Pre-Write). Four outcomes are kept apart (repair after the
// Codex review, owner 2026-12-05):
// - FAILED: the search itself did not come back usable (HTTP error, provider error, status not "Success"); counted
//   separately, never as "no AI Overview".
// - NO_AIO: a valid result page without an AI Overview (also SerpApi's "no results" answer for the question).
// - AIO_WITH_SOURCES: an AI Overview whose source list was read (the list may be empty).
// - AIO_SOURCES_UNKNOWN: an AI Overview whose sources could not be loaded (a failed follow-up token, or an error in the
//   AI Overview block). It counts as an AI Overview, but citations stay unknown.
const NO_RESULTS=/hasn.?t returned any results/i;
async function getJson(fetchImpl,url){
 const r=await fetchImpl(url,{signal:AbortSignal.timeout(45000)});
 if(!r.ok)throw Object.assign(new Error('SerpApi '+r.status),{status:r.status});
 return r.json();
}
function serpUrl(env,params){return 'https://serpapi.com/search.json?'+new URLSearchParams({...params,api_key:env.SERPAPI_COM_KEY}).toString()}
// The organic results in the same answer (no extra search): where the page itself ranks, when it is in the list.
const organicOf=data=>(Array.isArray(data&&data.organic_results)?data.organic_results:[]).map(r=>r&&r.link).filter(x=>typeof x==='string').slice(0,100);
const linksOf=aio=>aio.references.map(r=>r&&(r.link||r.url)).filter(x=>typeof x==='string').slice(0,200);

async function checkAiOverview({query,country,language,device},{env=process.env,fetchImpl=global.fetch}={}){
 if(!env.SERPAPI_COM_KEY)return {status:'FAILED',error:'SerpApi is not configured'};
 const gl=country==='uk'?'gb':country;
 let data;
 try{data=await getJson(fetchImpl,serpUrl(env,{engine:'google',q:query,gl,hl:language,device,no_cache:'true'}))}
 catch(e){return {status:'FAILED',error:String(e&&e.message||'check failed').slice(0,200)}}
 const meta=data&&data.search_metadata||{},params=data&&data.search_parameters||{};
 const provider={id:meta.id||null,gl:params.gl||gl,hl:params.hl||language,device:params.device||device,location_used:params.location_used||null};
 if(!data||typeof data!=='object')return {status:'FAILED',error:'Empty answer',provider};
 if(data.error){
  if(NO_RESULTS.test(String(data.error)))return {status:'OK',aio_present:false,aio_state:'NO_AIO',references:[],organic:[],provider,token_status:null};
  return {status:'FAILED',error:String(data.error).slice(0,200),provider};
 }
 if(meta.status&&meta.status!=='Success')return {status:'FAILED',error:'Search status: '+String(meta.status).slice(0,60),provider};
 const aio=data.ai_overview,organic=organicOf(data);
 if(!aio)return {status:'OK',aio_present:false,aio_state:'NO_AIO',references:[],organic,provider,token_status:null};
 if(Array.isArray(aio.references))return {status:'OK',aio_present:true,aio_state:'AIO_WITH_SOURCES',references:linksOf(aio),organic,provider,token_status:null};
 if(aio.page_token){
  try{
   const more=await getJson(fetchImpl,serpUrl(env,{engine:'google_ai_overview',page_token:aio.page_token}));
   const m=more&&more.ai_overview;
   if(more&&!more.error&&m&&!m.error&&Array.isArray(m.references))return {status:'OK',aio_present:true,aio_state:'AIO_WITH_SOURCES',references:linksOf(m),organic,provider,token_status:'OK'};
   return {status:'OK',aio_present:true,aio_state:'AIO_SOURCES_UNKNOWN',references:[],organic,provider,token_status:'NO_SOURCES'};
  }catch(e){return {status:'OK',aio_present:true,aio_state:'AIO_SOURCES_UNKNOWN',references:[],organic,provider,token_status:'FAILED'}}
 }
 return {status:'OK',aio_present:true,aio_state:'AIO_SOURCES_UNKNOWN',references:[],organic,provider,token_status:aio.error?'AIO_ERROR':null};
}
module.exports={checkAiOverview};
