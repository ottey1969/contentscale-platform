'use strict';
const profiles=require('./conversion-profile.cjs');
const conversions=require('./site-conversions.cjs');
const escape=value=>String(value??'—').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const number=x=>x!=null && x!=='' && Number.isFinite(Number(x))?Number(x).toLocaleString('nl-NL',{maximumFractionDigits:1}):'—';
const date=x=>x && Number.isFinite(Date.parse(x))?new Date(x).toISOString().slice(0,10):'—';
const table=(headers,rows)=>'<article><table><thead><tr>'+headers.map(h=>'<th>'+escape(h)+'</th>').join('')+
  '</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+escape(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></article>';
function navigation(days,selected){
  return '<nav class="periods" aria-label="Website">'+['',...conversions.projects().keys()].map(site=>
    '<a href="?days='+days+(site?'&amp;site='+site:'')+'"'+(selected===site?' aria-current="page"':'')+'>'+(site||'App-overzicht')+'</a>').join('')+'</nav>';
}
async function tracker(pool,site,id){
  const heading='<h2>Visibility · Google Search Console</h2><p>Content Quality · GRAAF &nbsp; / &nbsp; Search Intent · Intelligence &nbsp; / &nbsp; Improvement · Proof &amp; History</p>';
  if(!/^[1-9]\d{0,9}$/.test(id||''))return heading+'<p>Koppel het eigen Tracker-project voor dit domein. Er zijn nog geen gegevens opgehaald.</p>';
  try{
    const {rows}=await pool.query(`SELECT p.url,p.keyword,p.last_graaf_score,p.implementation_before_graaf,
      p.implementation_verified_at,p.serp_spy->>'search_intent' AS intent,p.serp_spy_at,
      q.query,q.impressions,q.clicks,q.imported_at
      FROM tracker_pages p JOIN tracker_clients c ON c.id=p.tracker_client_id
      LEFT JOIN LATERAL (
        SELECT query,impressions,clicks,imported_at FROM tracker_gsc_queries
        WHERE tracker_client_id=p.tracker_client_id AND page_id=p.id
          AND source_page_url=p.url AND evidence_scope='page_verified'
        ORDER BY imported_at DESC,impressions DESC NULLS LAST,id DESC LIMIT 1
      ) q ON true
      WHERE c.id=$1 AND c.status IS DISTINCT FROM 'deleted'
        AND lower(trim(trailing '/' from c.domain)) IN ($2,'https://'||$2)
        AND (p.url='https://'||$2 OR p.url LIKE 'https://'||$2||'/%')
      ORDER BY q.impressions DESC NULLS LAST,p.id LIMIT 50`,[Number(id),site]);
    if(!rows.length)return heading+'<p>Geen overeenkomende Tracker-pagina’s. Controleer de projectkoppeling.</p>';
    const candidate=rows.find(r=>Number(r.impressions)>0 && r.clicks!=null && Number(r.clicks)===0);
    const next=candidate?'<section><b>Eerst controleren</b><p>'+escape(String(candidate.url).split(/[?#]/)[0])+' had voor “'+escape(candidate.query)+'” '+number(candidate.impressions)+' vertoningen en geen klik in de opgeslagen gegevens. Bekijk de positie, de zoekintentie en de zoekresultaattitel voordat je de pagina aanpast.</p></section>':'';
    return heading+next+'<p>Maximaal 50 pagina’s. Per pagina één geverifieerde zoekopdracht uit de laatste GSC-import. Dit zijn opgeslagen momentopnamen met eigen datums, onafhankelijk van de periode bovenaan.</p>'+
      table(['Pagina','Zoekopdracht · import (UTC)','Vertoningen','Klikken','Doelzoekwoord','Intentie · analyse (UTC)','GRAAF nu','GRAAF vóór wijziging · verificatie (UTC)'],
        rows.map(r=>[String(r.url).split(/[?#]/)[0],r.query?r.query+' · '+date(r.imported_at):null,number(r.impressions),number(r.clicks),r.keyword,
          r.intent && r.intent!=='unknown'?r.intent+' · '+date(r.serp_spy_at):null,number(r.last_graaf_score),
          r.implementation_verified_at?number(r.implementation_before_graaf)+' · '+date(r.implementation_verified_at):'Geen verificatie']))+
      '<p>Vergelijk zoekopdracht en intentie met het aanbod. Een verandering in GRAAF bewijst geen conversiestijging.</p>';
  }catch{return heading+'<p>Tracker-gegevens niet beschikbaar.</p>'}
}
async function json(url,options){
  const res=await fetch(url,{...options,redirect:'error',signal:AbortSignal.timeout(6000)});
  if(!res.ok)throw Error('provider');
  return res.json();
}
async function ga4(site,days,property,env){
  const heading='<h2>Acquisition &amp; Engagement · GA4</h2>';
  if(!/^\d+$/.test(property||'') || !env.CS_GA4_CLIENT_ID || !env.CS_GA4_CLIENT_SECRET || !env.CS_GA4_REFRESH_TOKEN)
    return heading+'<p>GA4 is nog niet gekoppeld. Koppel de property en alleen-lezen toegang.</p>';
  try{
    const auth=await json('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({
      grant_type:'refresh_token',client_id:env.CS_GA4_CLIENT_ID,client_secret:env.CS_GA4_CLIENT_SECRET,refresh_token:env.CS_GA4_REFRESH_TOKEN})});
    if(!auth.access_token)throw Error('oauth');
    const data=await json('https://analyticsdata.googleapis.com/v1beta/properties/'+property+':runReport',{
      method:'POST',headers:{Authorization:'Bearer '+auth.access_token,'Content-Type':'application/json'},
      body:JSON.stringify({dateRanges:[{startDate:(days-1)+'daysAgo',endDate:'today'}],
        dimensions:[{name:'sessionDefaultChannelGroup'}],
        dimensionFilter:{filter:{fieldName:'hostName',stringFilter:{matchType:'EXACT',value:site}}},
        metrics:['sessions','engagedSessions','userEngagementDuration'].map(name=>({name}))})});
    if(!data.rows?.length)return heading+'<p>Geen GA4-gegevens voor dit domein en deze periode.</p>';
    return heading+table(['Kanaal','Sessies','Betrokken sessies','Actieve seconden per sessie'],data.rows.map(r=>{
      const [sessions,engaged,duration]=r.metricValues.map(v=>Number(v.value));
      return [r.dimensionValues[0].value,number(sessions),number(engaged),sessions?number(duration/sessions):'—'];
    }))+'<p>GA4 gebruikt de tijdzone van de property. Actieve tijd geeft een indicatie van aandacht.</p>';
  }catch{return heading+'<p>GA4 niet beschikbaar. Controleer toegang en property.</p>'}
}
const cache=new Map();
async function clarity(site,token){
  const heading='<h2>Behaviour · Microsoft Clarity</h2>';
  if(!token)return heading+'<p>Koppel een apart Clarity-project voor dit domein om klikproblemen te beoordelen.</p>';
  const key=require('node:crypto').createHash('sha256').update(site+token).digest('hex');
  const prior=cache.get(site);
  if(prior?.key===key && Date.now()-prior.at<6*3600000)return prior.value;
  const value=(async()=>{
    try{
      const data=await json('https://www.clarity.ms/export-data/api/v1/project-live-insights?numOfDays=3',
        {headers:{Authorization:'Bearer '+token}});
      const rows=[];
      for(const metric of data){
        const name=String(metric.metricName).replace(/\s/g,'').toLowerCase();
        if(!/^(deadclick|rageclick|quickbackclick|excessivescroll)(s|count)?$/.test(name))continue;
        const info=metric.information?.[0];
        if(info?.sessionsWithMetricCount!=null)rows.push([metric.metricName,number(info.sessionsWithMetricCount),number(info.sessionsCount)]);
      }
      return heading+'<p>Projectniveau · laatste 3 dagen · opgehaald '+new Date().toISOString().slice(0,16).replace('T',' ')+' UTC. Controleer de betrokken pagina’s in Clarity.</p>'+
        (rows.length?table(['Signaal','Sessies met signaal','Sessies'],rows):'<p>Geen bruikbare klikgegevens ontvangen.</p>');
    }catch{return heading+'<p>Clarity niet beschikbaar. Controleer de projecttoegang.</p>'}
  })();
  cache.set(site,{key,at:Date.now(),value});
  return value;
}
async function report(pool,site,days,env=process.env){
  const project=conversions.projects(env).get(site);
  if(!project)throw Error('site');
  const prefix='CS_CI_'+project.key+'_';
  const fallback=project.goal||env[prefix+'GOAL']||'Bepaal de belangrijkste actie en hoe je die bevestigt.';
  const [evidence,acquisition,behaviour,events,record]=await Promise.all([
    tracker(pool,site,env[prefix+'TRACKER_ID']),ga4(site,days,env[prefix+'GA4_PROPERTY'],env),
    clarity(site,env[prefix+'CLARITY_TOKEN']),conversions.report(pool,days,undefined,site,env),
    profiles.read(pool,site,project.key)]);
  const goal=record?.profile?.primary||fallback;
  const route=(record?.profile?.funnel||'').split('\n').join(' → ');
  return '<h2>'+site+'</h2><p><b>Conversiedoel</b> · <span id="profileGoal">'+escape(goal)+'</span></p><p id="profileRoute">'+escape(route)+'</p>'+
    '<div id="step-1"></div>'+profiles.render(record,site,fallback,escape)+
    '<details id="step-2"><summary>02 · Meetkwaliteit</summary><p>Controleer per website vóór je conclusies trekt.</p>'+
    ['Controleer of toestemming wordt gerespecteerd.','Controleer één testaanvraag in het formulier, Analytics en het CRM.','Controleer dubbele tags, domeinwissels en ontbrekende bevestigingen.','Vergelijk periode, tijdzone en definities van de cijfers.'].map(x=>'<p><label><input type="checkbox"> '+x+'</label></p>').join('')+
    '<small>Handmatige controle voor deze sessie. Geen automatische validatie.</small></details>'+'<p>Begin bij de zoekopdracht. Vergelijk daarna de betrokkenheid per kanaal met contactacties. De bronnen gebruiken verschillende telmethoden en zijn niet per persoon gekoppeld.</p>'+
    '<div id="step-3"></div>'+evidence+acquisition+'<div id="step-5"></div>'+behaviour+'<h2 id="step-4">Conversion &amp; Drop-off · eigen meting</h2><p>'+days+' kalenderdagen (UTC). Alleen met toestemming. Klikken zijn geen bevestigde aanvragen.</p>'+events+worksheet(site,goal,days);
}
function worksheet(site,goal,days){
  const questions=[
    ['1. Observatie','Welke pagina en stap vallen op? Noteer de bron, periode, aantallen en de noemer van je percentage.'],
    ['2. Alternatieve verklaring','Controleer eerst toestemming, meetfouten, verkeersmix en mobiel gebruik. Wat kan het verschil nog meer verklaren?'],
    ['3. Hypothese','Als ik … verander voor …, verwacht ik … omdat … . Welk resultaat spreekt dit tegen?'],
    ['4. Test','Kies één verandering en een vergelijkingsgroep. Noteer startdatum, looptijd en vooraf gekozen succescriterium.'],
    ['5. Evaluatie','Vergelijk bevestigde aanvragen per geschikte sessie met de uitgangssituatie. Controleer ook leadkwaliteit. Wat blijft onzeker?'],
    ['6. Besluit','Behouden, verder onderzoeken of terugdraaien? Leg het bewijs en de volgende controledatum vast.'],
  ];
  return '<section id="step-6" class="case" data-site="'+site+'"><h2>CRO-werkblad · '+site+'</h2><p><span id="worksheetGoal">'+escape(goal)+'</span> · '+days+' dagen</p>'+
    '<details><summary>Hoe interpreteer ik de signalen?</summary><ul>'+
    '<li>Veel vertoningen en weinig klikken? Controleer positie, zoekintentie en titel voordat je de landingspagina wijzigt.</li>'+
    '<li>Wel betrokkenheid, weinig contactacties? Bekijk de volgende stap op mobiel en vergelijk de route met de CRO-audit.</li>'+
    '<li>Veel pogingen, weinig bevestigingen? Test validatie en verzending. Controleer ook de meetcode.</li>'+
    '<li>Vergelijk alleen cijfers met dezelfde definitie en periode. Een verschil vóór en na een wijziging kan ook door seizoen of kanaalmix komen.</li></ul></details>'+
    questions.map(([label,hint],i)=>(i===3?'<h3 id="step-7">07 · Testen &amp; bewijs</h3>':'')+'<label>'+label+'<textarea autocomplete="off" rows="3" placeholder="'+hint+'"></textarea></label>').join('')+
    '<p>Gebruik geen persoonsgegevens. Download het werkblad vóór je van website of periode wisselt. Invoer wordt niet op de server opgeslagen.</p>'+
    '<button type="button">Werkblad downloaden</button> <span role="status"></span></section>';
}
module.exports={navigation,report};
