'use strict';
// AI Overview checks for the test log (owner 2026-12-06): DataForSEO, Google Organic SERP "Advanced", standard queue
// (about $0.0006 per check, plus $0.0006 for an AI Overview that loads later; refunded when there is none). The server
// keeps the planned slots, so the few minutes in the queue do not matter: a check is posted and its result is fetched in
// a later pass. The first 10 results only (the AI Overview and whether the page is in the top 10); the position up to
// 100 comes from Serper.dev (rankCheck below, 2 credits, the existing pack).
// Four outcomes are kept apart (repair after the Codex review, owner 2026-12-05):
// - FAILED: no usable result (not configured, HTTP error, provider status not OK, task failed); never "no AI Overview".
// - NO_AIO: a valid result page without an AI Overview.
// - AIO_WITH_SOURCES: an AI Overview whose source list was read (the list may be empty).
// - AIO_SOURCES_UNKNOWN: an AI Overview without a source list; it counts as an AI Overview, citations stay unknown.
const API='https://api.dataforseo.com/v3';
const QUEUED=new Set([40601,40602]);// "Task Handed", "Task In Queue": not ready yet.
const configured=(env=process.env)=>!!(env.DATAFORSEO_LOGIN&&env.DATAFORSEO_PASSWORD);
const auth=env=>'Basic '+Buffer.from(env.DATAFORSEO_LOGIN+':'+env.DATAFORSEO_PASSWORD).toString('base64');
const countryName=code=>{try{const c=String(code||'').toUpperCase();if(!/^[A-Z]{2}$/.test(c))return null;const n=new Intl.DisplayNames(['en'],{type:'region'}).of(c);return n&&n!==c?n:null}catch{return null}};

async function call(fetchImpl,env,path,body){
 const r=await fetchImpl(API+path,{method:body?'POST':'GET',headers:{Authorization:auth(env),'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(45000)});
 // An error answer carries DataForSEO's own reason (e.g. 40104 "Please verify your account"): show it, not just the HTTP code.
 if(!r.ok){let why='';try{const e=await r.json();why=e&&e.status_message?': '+String(e.status_message).slice(0,160)+(e.status_code?' ('+e.status_code+')':''):''}catch{}
  throw Object.assign(new Error('DataForSEO HTTP '+r.status+why),{status:r.status})}
 const d=await r.json();
 if(!d||d.status_code!==20000)throw Error('DataForSEO: '+String(d&&d.status_message||'no answer').slice(0,160));
 return d;
}

// Posts one check. Returns {status:'QUEUED',task_id,cost} or {status:'FAILED',error}.
async function submitCheck({query,country,language,device},{env=process.env,fetchImpl=global.fetch}={}){
 if(!configured(env))return {status:'FAILED',error:'DataForSEO is not configured (DATAFORSEO_LOGIN and DATAFORSEO_PASSWORD)'};
 const location=countryName(country==='uk'?'gb':country);if(!location)return {status:'FAILED',error:'Unknown country: '+country};
 try{
  const d=await call(fetchImpl,env,'/serp/google/organic/task_post',[{keyword:String(query).slice(0,700),location_name:location,language_code:language,device,
   os:device==='mobile'?'android':'windows',depth:10,load_async_ai_overview:true}]);
  const t=d.tasks&&d.tasks[0];
  if(!t||t.status_code!==20100||!t.id)return {status:'FAILED',error:'DataForSEO: '+String(t&&t.status_message||'task not created').slice(0,160)};
  return {status:'QUEUED',task_id:t.id,cost:Number(t.cost)||0};
 }catch(e){return {status:'FAILED',error:String(e.message||'check failed').slice(0,200)}}
}

// The outcome of a finished check: the AI Overview (with every reference, also those inside its parts) and the organic
// results in order.
function parseResult(result,taskId){
 const items=Array.isArray(result&&result.items)?result.items:[];
 const organic=items.filter(i=>i&&i.type==='organic'&&typeof i.url==='string').sort((a,b)=>(a.rank_group||0)-(b.rank_group||0)).map(i=>i.url);
 const provider={id:taskId,provider:'dataforseo',check_url:result&&result.check_url||null,datetime:result&&result.datetime||null};
 const aio=items.find(i=>i&&i.type==='ai_overview');
 if(!aio)return {status:'OK',aio_present:false,aio_state:'NO_AIO',references:[],organic,provider,token_status:null};
 const refs=[];let listed=Array.isArray(aio.references);
 for(const r of aio.references||[])if(r&&typeof r.url==='string')refs.push(r.url);
 for(const el of aio.items||[]){if(Array.isArray(el&&el.references)){listed=true;for(const r of el.references)if(r&&typeof r.url==='string')refs.push(r.url)}}
 const references=[...new Set(refs)].slice(0,200);
 return listed?{status:'OK',aio_present:true,aio_state:'AIO_WITH_SOURCES',references,organic,provider,token_status:aio.asynchronous_ai_overview?'ASYNC':null}
  :{status:'OK',aio_present:true,aio_state:'AIO_SOURCES_UNKNOWN',references:[],organic,provider,token_status:'NO_SOURCES'};
}
// Reads a posted check: {status:'QUEUED'} while it waits, otherwise the outcome.
async function fetchCheck(taskId,{env=process.env,fetchImpl=global.fetch}={}){
 if(!configured(env))return {status:'FAILED',error:'DataForSEO is not configured'};
 try{
  const d=await call(fetchImpl,env,'/serp/google/organic/task_get/advanced/'+encodeURIComponent(taskId));
  const t=d.tasks&&d.tasks[0];
  if(!t)return {status:'FAILED',error:'DataForSEO: no task in the answer'};
  if(QUEUED.has(t.status_code))return {status:'QUEUED'};
  if(t.status_code!==20000)return {status:'FAILED',error:'DataForSEO: '+String(t.status_message||t.status_code).slice(0,160)};
  return parseResult(t.result&&t.result[0],taskId);
 }catch(e){return {status:'FAILED',error:String(e.message||'check failed').slice(0,200)}}
}

// Several checks at once (the planner): post all, then fetch until every one is done or the time is up.
async function checkMany(list,{env=process.env,fetchImpl=global.fetch,pollMs=20000,maxMs=50*60000,sleep=ms=>new Promise(r=>setTimeout(r,ms)),onProgress=()=>{},clock=()=>Date.now()}={}){
 const out=await Promise.all(list.map(q=>submitCheck(q,{env,fetchImpl})));
 const cost=out.reduce((n,x)=>n+(x.cost||0),0);
 const started=clock();
 for(;;){
  const open=out.map((x,i)=>x.status==='QUEUED'?i:-1).filter(i=>i>=0);
  onProgress({done:out.length-open.length,total:out.length});
  if(!open.length)break;
  if(clock()-started>maxMs){for(const i of open)out[i]={status:'FAILED',error:'DataForSEO: no result within '+Math.round(maxMs/60000)+' minutes'};break}
  await sleep(pollMs);
  for(const i of open){const task=out[i].task_id;const r=await fetchCheck(task,{env,fetchImpl});out[i]=r.status==='QUEUED'?{status:'QUEUED',task_id:task}:r}
 }
 return {results:out,cost};
}

// Balance of the DataForSEO account (free endpoint), for the owner page.
async function balance({env=process.env,fetchImpl=global.fetch}={}){
 if(!configured(env))return null;
 try{const d=await call(fetchImpl,env,'/appendix/user_data');const res=d.tasks&&d.tasks[0]&&d.tasks[0].result&&d.tasks[0].result[0];
  return res&&res.money?{balance:Number(res.money.balance)}:null}catch{return null}
}

// Position of a page up to 100 (Serper.dev, 2 credits; Serper has no device choice): {status:'OK',organic,depth} or FAILED.
const serperKey=(env=process.env)=>env.SERPER_API_KEY||env.SERPAPI_KEY||'';
async function rankCheck({query,country,language},{env=process.env,fetchImpl=global.fetch}={}){
 const key=serperKey(env);if(!key)return {status:'FAILED',error:'Serper.dev is not configured'};
 try{
  const r=await fetchImpl('https://google.serper.dev/search',{method:'POST',headers:{'X-API-KEY':key,'Content-Type':'application/json'},
   body:JSON.stringify({q:String(query).slice(0,400),gl:country,hl:language,num:100}),signal:AbortSignal.timeout(20000)});
  if(!r.ok)return {status:'FAILED',error:'Serper HTTP '+r.status};
  const d=await r.json();const organic=Array.isArray(d&&d.organic)?d.organic:[];
  return {status:'OK',organic:organic.filter(o=>o&&typeof o.link==='string').map(o=>o.link).slice(0,100),depth:organic.length};
 }catch(e){return {status:'FAILED',error:String(e.message||'rank check failed').slice(0,200)}}
}

// One check, waiting for its result.
async function checkAiOverview(q,opts={}){const {results}=await checkMany([q],{pollMs:5000,maxMs:10*60000,...opts});return results[0]}

module.exports={configured,submitCheck,fetchCheck,parseResult,checkMany,checkAiOverview,balance,rankCheck,serperKey,countryName};
