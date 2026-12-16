'use strict';
const {ownerSessionValid}=require('./owner-session.cjs');
const {projects}=require('./site-conversions.cjs');
const groups=[
  ['Business and market',[
    ['company','Company name'],['model','Business model and offer'],['audience','Target audience'],
    ['market','Country or market'],['language','Website language']]],
  ['Conversion goals and customer journey',[
    ['primary','Primary conversion'],['secondary','Secondary conversions'],
    ['confirm','What confirms a conversion?'],
    ['funnel','Conversion funnel · one step per line, at least two',800]]],
  ['Performance baseline',[
    ['period','Measurement period and source'],['volume','Monthly traffic'],
    ['rate','Conversion rate (%)'],['definition','Metric definition · e.g. enquiries per session'],
    ['value','Average customer value'],['currency','Currency · three-letter code such as EUR'],
    ['sources','Available data sources and access status',500]]],
  ['Research question',[
    ['problem','What challenges is the business facing?',1200],
    ['history','What has been tried and what happened?',1200],
    ['target','Target outcome, KPI and time frame',800]]],
];
const fields=new Map(groups.flatMap(([,items])=>items.map(([name,,max])=>[name,max||200])));
function validate(input){
  if(!input || typeof input!=='object'||Array.isArray(input))return null;
  const profile={};
  for(const [name,raw] of Object.entries(input)){
    if(!fields.has(name)||typeof raw!=='string'||raw.length>fields.get(name)||raw.includes('\0'))return null;
    const value=raw.trim();
    if(!value)continue;
    if(name==='volume'&&!/^\d{1,12}$/.test(value))return null;
    if(['rate','value'].includes(name)){
      if(!/^\d{1,12}([.,]\d{1,6})?$/.test(value))return null;
      if(name==='rate' && Number(value.replace(',','.'))>100)return null;
    }
    if(name==='currency'&&!/^[a-z]{3}$/i.test(value))return null;
    if(name==='funnel'){
      const steps=value.split('\n').map(s=>s.trim()).filter(Boolean);
      if(steps.length<2||steps.length>20)return null;
      profile.funnel=steps.join('\n');
    }else profile[name]=value;
  }
  if(profile.value&&!profile.currency)return null;
  return Object.keys(profile).length?profile:null;
}
async function read(pool,site,key){
  try{
    const {rows}=await pool.query('SELECT profile,version FROM cs_conversion_profiles WHERE site=$1 AND project_key=$2',[site,key]);
    return rows[0]?.version?rows[0]:{profile:{},version:0};
  }catch(e){return e.code==='42P01'?{profile:{},version:0}:null}
}
function register(app,pool,key){
  const guard=(req,res,next)=>{
    res.set('Cache-Control','private, no-store');
    if(!ownerSessionValid(req,key))return res.sendStatus(404);
    if(!req.is('application/json')||req.get('sec-fetch-site')!=='same-origin'||req.get('x-cs-profile')!=='1')return res.sendStatus(403);
    next();
  };
  require('./cro-experiments.cjs').register(app,pool,guard);
  app.post('/api/owner/cro-priority',guard,require('express').json({limit:'2kb'}),async(req,res)=>{
    const {site,days}=req.body||{};
    if(!projects().has(site)||![7,30,90].includes(days))return res.sendStatus(400);
    if(process.env.CS_SITE_CONVERSIONS!=='true')return res.json({state:'unavailable'});
    try{
      const {rows}=await pool.query(`SELECT page,
        COALESCE(SUM(hits) FILTER (WHERE event='start'),0) AS starts,
        COALESCE(SUM(hits) FILTER (WHERE event='submit'),0) AS attempts,
        COALESCE(SUM(hits) FILTER (WHERE event='sent'),0) AS confirmed
        FROM cs_site_counts WHERE site=$1 AND event IN ('start','submit','sent')
        AND day BETWEEN (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date-($2::int-1)
        AND (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date GROUP BY page`,[site,days]);
      const counts=[0,0,0];
      for(const row of rows){
        const values=[row.starts,row.attempts,row.confirmed].map(Number);
        if(values.some((n,i)=>!Number.isSafeInteger(n)||n<0||(i>0 && n>values[i-1])))
          return res.json({state:'invalid'});
        values.forEach((n,i)=>counts[i]+=n);
      }
      if(!counts.every(Number.isSafeInteger))return res.json({state:'invalid'});
      return res.json(counts[0]?{state:'ok',counts}:{state:'empty'});
    }catch{return res.json({state:'unavailable'})}
  });
  app.post('/api/owner/cro-profile',guard,require('express').json({limit:'2kb'}),async(req,res)=>{
    const site=req.body?.site, project=projects().get(site);
    if(!project)return res.json({});
    const record=await read(pool,site,project.key);
    if(!record)return res.sendStatus(503);
    const {model,audience,primary}=record.profile||{};
    res.json({model,audience,primary});
  });
  app.post('/api/owner/conversion-profile',guard,require('express').json({limit:'48kb'}),async(req,res)=>{
    const {site,version,profile}=req.body||{};
    const project=projects().get(site);
    const clean=validate(profile);
    if(!project||!clean||!Number.isSafeInteger(version)||version<0)return res.sendStatus(400);
    try{
      await pool.query(`CREATE TABLE IF NOT EXISTS cs_conversion_profiles (
        site text NOT NULL, project_key text NOT NULL, profile jsonb NOT NULL,
        version integer NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY(site,project_key))`);
      const args=[site,project.key,JSON.stringify(clean)];
      const result=version===0?
        await pool.query('INSERT INTO cs_conversion_profiles(site,project_key,profile) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING version',args):
        await pool.query(`UPDATE cs_conversion_profiles SET profile=$3,version=version+1,updated_at=now()
          WHERE site=$1 AND project_key=$2 AND version=$4 RETURNING version`,[...args,version]);
      if(!result.rows.length)return res.sendStatus(409);
      res.json({version:result.rows[0].version});
    }catch{res.sendStatus(503)}
  });
}
function render(record,site,fallback,escape){
  if(!record)return '<p role="alert">Business profile unavailable. Reload to try again.</p>';
  const {profile,version}=record;
  return '<details id="intake" '+(version?'':'open')+'><summary>01 · Business Profile and Conversion Goals</summary>'+
    '<p>Owner only. Leave unknown figures blank. Do not enter personal data or credentials. Saving this profile does not enable tracking.</p>'+
    '<form id="profile" method="post" autocomplete="off" data-site="'+site+'" data-version="'+version+'" data-fallback="'+escape(fallback)+'">'+
    groups.map(([title,items])=>'<fieldset><legend>'+title+'</legend>'+items.map(([name,label,max])=>{
      const value=escape(profile[name]??'');
      const pattern={volume:'[0-9]{1,12}',rate:'[0-9]{1,3}([.,][0-9]{1,6})?',value:'[0-9]{1,12}([.,][0-9]{1,6})?',currency:'[A-Za-z]{3}'}[name];
      return '<label>'+label+(max?'<textarea name="'+name+'" rows="'+(name==='funnel'?5:3)+'" maxlength="'+max+'">'+value+'</textarea>':
        '<input name="'+name+'" maxlength="200" '+(pattern?'pattern="'+pattern+'" ':'')+'value="'+value+'">')+'</label>';
    }).join('')+'</fieldset>').join('')+
    '<p>This funnel describes the intended journey. Verify tracking at each step.</p>'+
    '<button>Save profile</button> <span role="status">'+(version?'Saved · version '+version:'Not saved yet')+'</span></form></details>';
}
function bindProfile(){
  const form=document.querySelector('#profile');
  if(!form)return;
  const note=form.querySelector('[role=status]'), button=form.querySelector('button');
  let dirty=false;
  form.oninput=()=>{dirty=true;note.textContent='Unsaved changes'};
  window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});
  form.onsubmit=async e=>{
    e.preventDefault();
    if(button.disabled)return;
    const profile=Object.fromEntries(new FormData(form));
    const steps=profile.funnel.split('\n').map(x=>x.trim()).filter(Boolean);
    if(steps.length===1||steps.length>20){note.textContent='Enter 2 to 20 steps or leave the funnel blank.';return}
    if(Number(profile.rate.replace(',','.'))>100){note.textContent='Enter a percentage between 0 and 100.';return}
    if(profile.value&&!profile.currency){note.textContent='Enter the currency as well.';return}
    const controls=form.querySelectorAll('fieldset,button');
    controls.forEach(el=>{el.disabled=true});
    button.setAttribute('aria-busy','true');
    note.textContent='Saving…';
    try{
      const res=await fetch('/api/owner/conversion-profile',{method:'POST',headers:{'Content-Type':'application/json','X-CS-Profile':'1'},
        body:JSON.stringify({site:form.dataset.site,version:Number(form.dataset.version),profile})});
      if(!res.ok){
        note.textContent=res.status===409?'A newer version exists. Copy your changes and reload.':
          res.status===400?'Complete at least one field and check the numbers.':'Save failed. Check your session and try again.';
        return;
      }
      const {version}=await res.json();
      form.dataset.version=version;
      const goal=profile.primary.trim()||form.dataset.fallback;
      document.getElementById('profileGoal').textContent=goal;
      document.getElementById('worksheetGoal').textContent=goal;
      document.getElementById('profileRoute').textContent=steps.join(' → ');
      dirty=false;
      note.textContent='✓ Saved · version '+version;
    }catch{note.textContent='Connection lost. Check the saved version.'}
    finally{controls.forEach(el=>{el.disabled=false});button.removeAttribute('aria-busy')}
  };
}
module.exports={register,read,render,bindProfile,groups,validate};
