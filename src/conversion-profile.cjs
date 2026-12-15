'use strict';
const {ownerSessionValid}=require('./owner-session.cjs');
const {projects}=require('./site-conversions.cjs');
const groups=[
  ['Bedrijf en markt',[
    ['company','Bedrijfsnaam'],['model','Bedrijfsmodel en aanbod'],['audience','Doelgroep'],
    ['market','Land of markt'],['language','Taal van de website']]],
  ['Doel en klantreis',[
    ['primary','Primaire conversie'],['secondary','Secundaire conversies'],
    ['confirm','Wanneer is de conversie bevestigd?'],
    ['funnel','Conversieroute · één stap per regel, minimaal twee',800]]],
  ['Uitgangsmeting',[
    ['period','Meetperiode en bron'],['volume','Maandelijks bezoekersvolume'],
    ['rate','Conversieratio (%)'],['definition','Berekening · bijvoorbeeld aanvragen per sessie'],
    ['value','Gemiddelde klantwaarde'],['currency','Valuta · drielettercode zoals EUR'],
    ['sources','Beschikbare databronnen en toegangsstatus',500]]],
  ['Onderzoeksvraag',[
    ['problem','Waar loopt het bedrijf tegenaan?',1200],
    ['history','Wat is al geprobeerd en met welk resultaat?',1200],
    ['target','Gewenst resultaat, meetpunt en termijn',800]]],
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
  app.post('/api/owner/conversion-profile', (req,res,next)=>{
    res.set('Cache-Control','private, no-store');
    if(!ownerSessionValid(req,key))return res.sendStatus(404);
    if(!req.is('application/json')||req.get('sec-fetch-site')!=='same-origin'||req.get('x-cs-profile')!=='1')return res.sendStatus(403);
    next();
  },require('express').json({limit:'48kb'}),async(req,res)=>{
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
  if(!record)return '<p role="alert">Bedrijfsprofiel niet beschikbaar. Herlaad om opnieuw te proberen.</p>';
  const {profile,version}=record;
  return '<details id="intake" '+(version?'':'open')+'><summary>01 · Bedrijfsprofiel en conversiedoelen</summary>'+
    '<p>Alleen voor de eigenaar. Vul in wat je weet. Laat onbekende cijfers leeg. Gebruik geen persoonsgegevens of toegangscodes. Deze intake start geen metingen.</p>'+
    '<form id="profile" method="post" autocomplete="off" data-site="'+site+'" data-version="'+version+'" data-fallback="'+escape(fallback)+'">'+
    groups.map(([title,items])=>'<fieldset><legend>'+title+'</legend>'+items.map(([name,label,max])=>{
      const value=escape(profile[name]??'');
      const pattern={volume:'[0-9]{1,12}',rate:'[0-9]{1,3}([.,][0-9]{1,6})?',value:'[0-9]{1,12}([.,][0-9]{1,6})?',currency:'[A-Za-z]{3}'}[name];
      return '<label>'+label+(max?'<textarea name="'+name+'" rows="'+(name==='funnel'?5:3)+'" maxlength="'+max+'">'+value+'</textarea>':
        '<input name="'+name+'" maxlength="200" '+(pattern?'pattern="'+pattern+'" ':'')+'value="'+value+'">')+'</label>';
    }).join('')+'</fieldset>').join('')+
    '<p>De route is een onderzoeksplan. Controleer per stap of je die daadwerkelijk meet.</p>'+
    '<button>Profiel opslaan</button> <span role="status">'+(version?'Opgeslagen · versie '+version:'Nog niet opgeslagen')+'</span></form></details>';
}
function bindProfile(){
  const form=document.querySelector('#profile');
  if(!form)return;
  const note=form.querySelector('[role=status]'), button=form.querySelector('button');
  let dirty=false;
  form.oninput=()=>{dirty=true;note.textContent='Niet-opgeslagen wijzigingen'};
  window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});
  form.onsubmit=async e=>{
    e.preventDefault();
    if(button.disabled)return;
    const profile=Object.fromEntries(new FormData(form));
    const steps=profile.funnel.split('\n').map(x=>x.trim()).filter(Boolean);
    if(steps.length===1||steps.length>20){note.textContent='Gebruik 2 tot 20 stappen of laat de route leeg.';return}
    if(Number(profile.rate.replace(',','.'))>100){note.textContent='Gebruik een percentage van 0 tot 100.';return}
    if(profile.value&&!profile.currency){note.textContent='Vul ook de valuta in.';return}
    const controls=form.querySelectorAll('fieldset,button');
    controls.forEach(el=>{el.disabled=true});
    button.setAttribute('aria-busy','true');
    note.textContent='Opslaan…';
    try{
      const res=await fetch('/api/owner/conversion-profile',{method:'POST',headers:{'Content-Type':'application/json','X-CS-Profile':'1'},
        body:JSON.stringify({site:form.dataset.site,version:Number(form.dataset.version),profile})});
      if(!res.ok){
        note.textContent=res.status===409?'Nieuwere versie gevonden. Kopieer je invoer en herlaad de pagina.':
          res.status===400?'Vul minstens één veld in en controleer de getallen.':'Opslaan mislukt. Controleer je sessie en probeer opnieuw.';
        return;
      }
      const {version}=await res.json();
      form.dataset.version=version;
      const goal=profile.primary.trim()||form.dataset.fallback;
      document.getElementById('profileGoal').textContent=goal;
      document.getElementById('worksheetGoal').textContent=goal;
      document.getElementById('profileRoute').textContent=steps.join(' → ');
      dirty=false;
      note.textContent='✓ Opgeslagen · versie '+version;
    }catch{note.textContent='Verbinding verbroken. Controleer de opgeslagen versie.'}
    finally{controls.forEach(el=>{el.disabled=false});button.removeAttribute('aria-busy')}
  };
}
module.exports={register,read,render,bindProfile};
