'use strict';
const {projects}=require('./site-conversions.cjs');
const {comparePeriods}=require('./cro-closer.js');
const dates=['from','to','start','end'];
const counts=['before','baseGoals','after','testGoals'];
const textFields=['change','hypothesis','metric','notes'];
const fields=new Set(['criterion','priority','stage','decision',...textFields,...dates,...counts]);
function valid(x){
  if(!x||!Number.isInteger(x.criterion)||x.criterion<0||x.criterion>5||
    !Number.isFinite(x.priority)||x.priority<=0||x.priority>9||
    !['0','1','2'].includes(x.stage)||!['0','1','2','3'].includes(x.decision)||
    typeof x.change!=='string'||!x.change.trim()||Object.keys(x).some(k=>!fields.has(k)))return false;
  if([...textFields,...dates,...counts].some(k=>k in x&&(typeof x[k]!=='string'||x[k].length>1200||x[k].includes('\0'))))return false;
  const result=comparePeriods(x);
  return result.state!=='invalid'&&(x.stage!=='2'||(result.state==='ready'&&x.hypothesis?.trim()&&x.metric?.trim()));
}
async function measure(page,key,periods,env=process.env,read=fetch){
  const property=env['CS_CI_'+key+'_GA4_PROPERTY'];
  const {from,to,start,end}=periods;
  if(!dates.every(k=>typeof periods[k]==='string' && periods[k])||
    comparePeriods({from,to,start,end}).state==='invalid'||end>=new Date().toISOString().slice(0,10))throw Error('dates');
  if(!/^\d+$/.test(property||'')||!env.CS_GA4_CLIENT_ID||!env.CS_GA4_CLIENT_SECRET||!env.CS_GA4_REFRESH_TOKEN)throw Error('configuration');
  async function post(url,body,headers={}){
    const response=await read(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),headers,body});
    if(!response.ok)throw Error('provider');
    return response.json();
  }
  const auth=await post('https://oauth2.googleapis.com/token',new URLSearchParams({grant_type:'refresh_token',
    client_id:env.CS_GA4_CLIENT_ID,client_secret:env.CS_GA4_CLIENT_SECRET,refresh_token:env.CS_GA4_REFRESH_TOKEN}));
  if(!auth.access_token)throw Error('auth');
  const exact=(fieldName,value)=>({filter:{fieldName,stringFilter:{matchType:'EXACT',caseSensitive:true,value}}});
  async function period(startDate,endDate){
    const data=await post('https://analyticsdata.googleapis.com/v1beta/properties/'+property+':runReport',JSON.stringify({
      dateRanges:[{startDate,endDate}],metrics:[{name:'sessions'},{name:'sessionKeyEventRate'}],
      dimensionFilter:{andGroup:{expressions:[exact('hostName',page.hostname),exact('landingPage',page.pathname)]}}
    }),{Authorization:'Bearer '+auth.access_token,'Content-Type':'application/json'});
    const meta=data.metadata;
    if(meta?.subjectToThresholding||meta?.samplingMetadatas?.length||meta?.dataLossFromOtherRow||data.rows?.length!==1)throw Error('coverage');
    const [total,rate]=data.rows[0].metricValues.map(v=>v.value);
    const n=Number(total),r=Number(rate),converted=Math.round(n*r);
    if(!/^\d{1,12}$/.test(total)||n<1||typeof rate!=='string'||!rate.trim()||!Number.isFinite(r)||r<0||r>1||
      Math.abs(converted-n*r)>0.001)throw Error('coverage');
    return [String(n),String(converted)];
  }
  const [[before,baseGoals],[after,testGoals]]=await Promise.all([period(from,to),period(start,end)]);
  return {before,baseGoals,after,testGoals};
}
function register(app,pool,guard){
  app.post('/api/owner/cro-experiments',guard,require('express').json({limit:'512kb'}),async(req,res)=>{
    const {page:raw,op,version,items}=req.body||{};
    let page;
    try{page=new URL(raw)}catch{return res.sendStatus(400)}
    const project=projects().get(page.hostname);
    if(!project||page.protocol!=='https:'||page.username||page.password||page.port||page.search||page.hash||
      raw!==page.href||Buffer.byteLength(raw)>1600)return res.sendStatus(400);
    if(op==='measure'){
      try{return res.json(await measure(page,project.key,req.body))}
      catch(err){return res.sendStatus(err.message==='dates'?422:err.message==='configuration'?503:502)}
    }
    if(op!=='load'&&(op!=='save'||!Number.isSafeInteger(version)||version<0||
      !Array.isArray(items)||items.length>100||!items.every(valid)))return res.sendStatus(400);
    try{
      await pool.query(`CREATE TABLE IF NOT EXISTS cs_cro_experiments(
        project text NOT NULL,page text NOT NULL,items jsonb NOT NULL,version integer NOT NULL,
        PRIMARY KEY(project,page))`);
      const args=[project.key,raw];
      if(op==='load'){
        const {rows}=await pool.query('SELECT items,version FROM cs_cro_experiments WHERE project=$1 AND page=$2',args);
        return res.json(rows[0]||{items:[],version:0});
      }
      args.push(JSON.stringify(items));
      const result=version===0?
        await pool.query('INSERT INTO cs_cro_experiments VALUES($1,$2,$3,1) ON CONFLICT DO NOTHING RETURNING version',args):
        await pool.query('UPDATE cs_cro_experiments SET items=$3,version=version+1 WHERE project=$1 AND page=$2 AND version=$4 RETURNING version',[...args,version]);
      if(!result.rows.length)return res.sendStatus(409);
      res.json(result.rows[0]);
    }catch{return res.sendStatus(503)}
  });
}
module.exports={register,measure};
