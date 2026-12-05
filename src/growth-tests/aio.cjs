'use strict';
// One AI Overview check for the test log: is there an AI Overview for the question (fixed country, language, device),
// and which pages does it cite. SerpApi (the same account as Pre-Write). A failed or unconfigured check is recorded as
// FAILED and counted separately: it is never "no AI Overview".
async function getJson(fetchImpl,url){
 const r=await fetchImpl(url,{signal:AbortSignal.timeout(45000)});
 if(!r.ok)throw Object.assign(new Error('SerpApi '+r.status),{status:r.status});
 return r.json();
}
function serpUrl(env,params){return 'https://serpapi.com/search.json?'+new URLSearchParams({...params,api_key:env.SERPAPI_COM_KEY}).toString()}

async function checkAiOverview({query,country,language,device},{env=process.env,fetchImpl=global.fetch}={}){
 if(!env.SERPAPI_COM_KEY)return {status:'FAILED',error:'SerpApi is not configured'};
 try{
  const gl=country==='uk'?'gb':country;
  const data=await getJson(fetchImpl,serpUrl(env,{engine:'google',q:query,gl,hl:language,device,no_cache:'true'}));
  let aio=data&&data.ai_overview;
  if(aio&&aio.page_token&&!Array.isArray(aio.references)){
   const more=await getJson(fetchImpl,serpUrl(env,{engine:'google_ai_overview',page_token:aio.page_token}));
   aio=more&&more.ai_overview||aio;
  }
  if(aio&&aio.error&&!Array.isArray(aio.references))return {status:'FAILED',error:'AI Overview could not be loaded'};
  const references=aio&&Array.isArray(aio.references)?aio.references.map(r=>r&&(r.link||r.url)).filter(x=>typeof x==='string').slice(0,40):[];
  return {status:'OK',aio_present:!!aio,references};
 }catch(e){return {status:'FAILED',error:String(e&&e.message||'check failed').slice(0,200)}}
}
module.exports={checkAiOverview};
