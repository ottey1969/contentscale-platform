'use strict';
const fs=require('node:fs');
const {ownerSessionValid}=require('./owner-session.cjs');
const {groups,validate}=require('./conversion-profile.cjs');
const api='/api/owner/cro-assessments';
const fields={
  status:['Not started','In progress','Completed'],
  findings:2000,evidence:2000,hypothesis:1200,action:1200,
  priority:['Unrated','High','Medium','Low'],impact:800,validation:1200,summary:1500
};
const record=x=>x&&typeof x==='object'&&!Array.isArray(x);
const text=(x,max)=>typeof x==='string'&&x.length<=max&&!x.includes('\0');
const title=x=>text(x,120)&&x.trim().length>0;
const step=x=>record(x)&&Object.entries(x).every(([k,v])=>Object.hasOwn(fields,k)&&
  (Array.isArray(fields[k])?fields[k].includes(v):text(v,fields[k])));
function address(s){
  if(!text(s,500)||!/^https:\/\//i.test(s)||/[?#@\s\\]/.test(s))return null;
  try{return new URL(s).origin}catch{return null}
}
function valid(d){
  return record(d)&&Object.keys(d).every(k=>['name','profile','business','routes'].includes(k))&&title(d.name)&&
    record(d.profile)&&(!Object.keys(d.profile).length||validate(d.profile))&&step(d.business)&&
    Array.isArray(d.routes)&&d.routes.length>0&&d.routes.length<=50&&d.routes.every(r=>
      record(r)&&Object.keys(r).every(k=>['name','website','landing','destination','steps','closer'].includes(k))&&
      (r.closer===undefined||require('./cro-closer.js').valid(r.closer))&&title(r.name)&&address(r.website)&&(r.landing===''||address(r.landing)===address(r.website))&&
      (r.destination===''||address(r.destination))&&Array.isArray(r.steps)&&r.steps.length===6&&r.steps.every(step));
}
const validId=id=>typeof id==='string'&&/^[a-z0-9-]{1,64}$/.test(id);
function register(app,pool,key){
  function guard(req,res,next){
    res.set({'Cache-Control':'private, no-store','X-Robots-Tag':'noindex','Referrer-Policy':'no-referrer'});
    if(!ownerSessionValid(req,key))return res.sendStatus(404);
    next();
  }
  app.get('/owner/cro/assessment',guard,(_req,res)=>{
    const nonce=require('node:crypto').randomBytes(18).toString('base64');
    res.set('Content-Security-Policy',"default-src 'none'; connect-src 'self'; form-action 'none'; script-src 'nonce-"+nonce+"'; style-src 'unsafe-inline'; frame-ancestors 'none'");
    const read=name=>fs.readFileSync(__dirname+'/cro-'+name,'utf8');
    const style=read('workspace.css');
    const calculatorStyle=style.slice(style.indexOf('#fcBox,#fcGrid')).split('#caseStudy{')[0];
    res.send(read('assessment.html').replace('</style>',()=>calculatorStyle+'</style>').replace('<!--script-->',()=>'<script nonce="'+nonce+'">const groups='+JSON.stringify(groups)+',limits='+JSON.stringify(fields)+';\n'+read('closer.js')+'\n'+read('calculator.js')+'\n'+read('guide.js')+'\n'+read('assessment.js')+'</script>'));
  });
  app.get(api,guard,async(_req,res)=>{
    try{
      const {rows}=await pool.query("SELECT id,data->>'name' AS name FROM cs_cro_assessments ORDER BY updated_at DESC");
      res.json(rows);
    }catch(e){if(e.code==='42P01')return res.json([]);res.sendStatus(503)}
  });
  app.get(api+'/:id',guard,async(req,res)=>{
    if(!validId(req.params.id))return res.sendStatus(400);
    try{
      const {rows}=await pool.query('SELECT data,version FROM cs_cro_assessments WHERE id=$1',[req.params.id]);
      if(!rows.length)return res.sendStatus(404);
      res.json(rows[0]);
    }catch(e){res.sendStatus(e.code==='42P01'?404:503)}
  });
  app.post(api,guard,(req,res,next)=>{
    if(!req.is('application/json')||req.get('sec-fetch-site')!=='same-origin'||req.get('x-cs-assessment')!=='1')return res.sendStatus(403);
    next();
  },require('express').json({limit:'1mb'}),async(req,res)=>{
    const {id,version,data}=req.body||{};
    if(!validId(id)||!Number.isSafeInteger(version)||version<0||!valid(data))return res.sendStatus(400);
    try{
      await pool.query('CREATE TABLE IF NOT EXISTS cs_cro_assessments (id text PRIMARY KEY,data jsonb NOT NULL,version integer NOT NULL DEFAULT 1,updated_at timestamptz NOT NULL DEFAULT now())');
      const args=[id,JSON.stringify(data)];
      const {rows}=version===0?
        await pool.query('INSERT INTO cs_cro_assessments(id,data) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING version',args):
        await pool.query('UPDATE cs_cro_assessments SET data=$2,version=version+1,updated_at=now() WHERE id=$1 AND version=$3 RETURNING version',[...args,version]);
      if(!rows.length)return res.sendStatus(409);
      res.json(rows[0]);
    }catch{res.sendStatus(503)}
  });
}
module.exports={register};
