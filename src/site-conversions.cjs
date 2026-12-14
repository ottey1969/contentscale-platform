'use strict';
const sites=['contentscale.site','nl.contentscale.site','es.contentscale.site'];
const pages=['home','article','service','contact','other'];
const labels={view:'Weergaven',phone:'Telefoon',email:'E-mail',contact:'Contactlink',scan:'Quick Scan',growth:'Growth',prewrite:'Pre-Write',tracker:'Tracker',start:'Formulier gestart',submit:'Verzendpoging',sent:'Verzending bevestigd'};
const enabled=()=>process.env.CS_SITE_CONVERSIONS==='true';
const today="(CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date";
function register(app,pool,on=enabled()){
  if(!on)return;
  let ready;
  const limit=require('express-rate-limit').rateLimit({windowMs:60000,limit:120,standardHeaders:false,legacyHeaders:false});
  app.post('/api/site-conversions',limit,require('express').json({limit:'512b'}),async(req,res)=>{
    const site=sites.find(s=>req.get('origin')==='https://'+s);
    if(!site || req.hostname!=='app.contentscale.site' || !req.is('application/json'))return res.sendStatus(403);
    const b=req.body;
    if(!b || b.analytics!==true || Object.keys(b).length!==3 || !pages.includes(b.page) ||
       typeof b.event!=='string' || !Object.hasOwn(labels,b.event))return res.sendStatus(400);
    if(/bot|crawler|spider|headless/i.test(req.get('user-agent')||''))return res.sendStatus(204);
    try{
      ready??=pool.query(`CREATE TABLE IF NOT EXISTS cs_site_counts(
        day date NOT NULL,site text NOT NULL,page text NOT NULL,event text NOT NULL,hits bigint NOT NULL,
        PRIMARY KEY(day,site,page,event))`).catch(e=>{ready=null;throw e});
      await ready;
      await pool.query(`WITH expired AS (DELETE FROM cs_site_counts WHERE day < ${today}-89)
        INSERT INTO cs_site_counts(day,site,page,event,hits) VALUES(${today},$1,$2,$3,1)
        ON CONFLICT(day,site,page,event) DO UPDATE SET hits=cs_site_counts.hits+1`,[site,b.page,b.event]);
      return res.sendStatus(204);
    }catch{return res.sendStatus(503)}
  });
}
async function report(pool,days,on=enabled(),selected){
  if(!on)return '<p>WordPress-meting uitgeschakeld. Activeer de pilot in de app en in ContentScale Connect. Statistiektoestemming is vereist.</p>';
  try{
    const {rows}=await pool.query(`SELECT site,page,event,SUM(hits) AS hits FROM cs_site_counts
      WHERE day BETWEEN ${today}-($1::int-1) AND ${today} GROUP BY site,page,event`,[days]);
    return sites.filter(s=>!selected||s===selected).map(site=>{
      const data=rows.filter(r=>r.site===site && pages.includes(r.page) && Object.hasOwn(labels,r.event));
      const heading='<h3>'+site+'</h3>';
      if(!data.length)return heading+'<p>Nog geen metingen voor deze periode.</p>';
      const sum=(event,set=data)=>set.filter(r=>r.event===event).reduce((n,r)=>n+Number(r.hits),0);
      const cells=(set,events)=>events.map(k=>'<td>'+sum(k,set)+'</td>').join('');
      const events=Object.keys(labels).slice(0,8);
      const table='<article><table><thead><tr><th>Paginatype</th>'+events.map(k=>'<th>'+labels[k]+'</th>').join('')+'</tr></thead><tbody>'+
        pages.map((p,i)=>{
          const set=data.filter(r=>r.page===p);
          return set.length?'<tr><th>'+['Homepage','Informatie','Diensten','Contact','Overig'][i]+'</th>'+cells(set,events)+'</tr>':'';
        }).join('')+'</tbody></table></article>';
      const funnel=['start','submit','sent'].map(k=>sum(k));
      let outcome='Geen formulierstarts gemeten. Controleer de aansluiting van Contact Form 7.';
      if(funnel[0]){
        const [a,b,c]=funnel;
        outcome='Gestart '+a+' → verzendpoging '+b+' → verzending bevestigd '+c+'. ';
        outcome+=a>=b && b>=c?'Verschil per stap: '+(a-b)+' en '+(b-c)+'.':'Onvolledige reeks. Controleer de meting.';
      }
      if(funnel[0]>funnel[1] && funnel[1]>=funnel[2])outcome+=' Test de verplichte velden en foutmeldingen op mobiel.';
      if(funnel[1]>funnel[2])outcome+=' Controleer de verzending en de bevestiging van een testaanvraag.';
      return heading+table+'<h3>Drop-off · Contact Form 7</h3><p>'+outcome+'</p><small>Per paginalading telt elke actie één keer. Verschillen kunnen door ontbrekende toestemming of metingen ontstaan. Een verzendbevestiging zegt niets over leadkwaliteit.</small>';
    }).join('');
  }catch(e){return e.code==='42P01'?'<p>Nog geen metingen.</p>':'<p>WordPress-metingen niet beschikbaar.</p>'}
}
module.exports={sites,register,report};
