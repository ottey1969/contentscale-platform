'use strict';
const profiles=require('./conversion-profile.cjs');
const conversions=require('./site-conversions.cjs');
const escape=value=>String(value??'—').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const number=x=>x!=null && x!=='' && Number.isFinite(Number(x))?Number(x).toLocaleString('en-GB',{maximumFractionDigits:1}):'—';
const date=x=>x && Number.isFinite(Date.parse(x))?new Date(x).toISOString().slice(0,10):'—';
const table=(headers,rows)=>'<article><table><thead><tr>'+headers.map(h=>'<th>'+escape(h)+'</th>').join('')+
  '</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+escape(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></article>';
function navigation(days,selected){
  return '<nav class="periods" aria-label="Website">'+['',...conversions.projects().keys()].map(site=>
    '<a href="?days='+days+(site?'&amp;site='+site:'')+'"'+(selected===site?' aria-current="page"':'')+'>'+(site||'App overview')+'</a>').join('')+'</nav>';
}
function queryRate(row){
  const counts=[row.clicks,row.impressions];
  if(!counts.every(v=>/^[0-9]+$/.test(String(v))&&Number.isSafeInteger(Number(v))))return null;
  const [clicks,impressions]=counts.map(Number);
  return impressions>0&&clicks<=impressions?100*clicks/impressions:null;
}
function rateLabel(rate){
  if(rate===null)return null;
  if(rate>0&&rate<0.01)return '<0.01%';
  return rate.toLocaleString('en-GB',{maximumFractionDigits:2})+'%';
}
function searchCheck(rows,site,findings){
  const candidate=rows.find(r=>queryRate(r)===0&&String(r.query||'').trim());
  if(!candidate)return '';
  const path=String(candidate.url).split(/[?#]/)[0];
  findings[3]=path+' · “'+candidate.query+'” · '+number(candidate.impressions)+' impressions, zero clicks. Check position and search intent, then compare CTR at similar rankings.';
  const normalize=value=>String(value||'').trim().toLowerCase().replace(/\s+/g,' ');
  const advice=new Map([
    ['commercial','Help readers compare options with clear criteria and evidence before offering a quote.'],
    ['informational','Answer the question first. Link the relevant answer to the next practical step.'],
    ['transactional','Show availability, terms and the action needed to complete the request or purchase.'],
    ['navigational','Check whether the title names the exact brand and destination.']
  ]);
  const match=normalize(candidate.query)===normalize(candidate.keyword);
  const hint=!match&&candidate.keyword?'The intent analysis uses a different target keyword. Check this query separately.':
    (match&&advice.get(normalize(candidate.intent)))||'Check which page types appear for this query before choosing a call to action.';
  return '<section><b>Check first</b><p>'+escape(path)+' recorded for “'+escape(candidate.query)+'” '+
    number(candidate.impressions)+' impressions and no clicks. GSC import · '+date(candidate.imported_at)+'</p>'+
    '<p>Check ranking by device and country first. Compare the visible title and snippet with the top results. Test a title and meta description that promise a specific benefit the page delivers.</p>'+
    '<p>'+hint+' Compare CTR for the same query and page at similar positions after the change.</p>'+
    '<a href="/owner/cro?site='+encodeURIComponent(site)+'#landing='+encodeURIComponent(path)+'">Open landing page in Quick Audit</a></section>';
}
async function tracker(pool,site,id,findings){
  const heading='<h2>Visibility · Google Search Console</h2><p>Content Quality · GRAAF &nbsp; / &nbsp; Search Intent · Intelligence &nbsp; / &nbsp; Improvement · Proof &amp; History</p>';
  if(!/^[1-9]\d{0,9}$/.test(id||''))return heading+'<p>Connect the Tracker project for this domain to load data.</p>';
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
    if(!rows.length)return heading+'<p>No matching Tracker pages. Check the project connection.</p>';
    const next=searchCheck(rows,site,findings);
    return heading+next+'<p>Up to 50 pages with one verified query per page from the latest GSC import. Snapshot dates are independent of the selected period.</p>'+
      table(['Page','Query · import (UTC)','Impressions','Clicks','Query CTR','Target keyword','Target intent · analysis (UTC)','Current GRAAF','GRAAF before change · verification (UTC)'],
        rows.map(r=>[String(r.url).split(/[?#]/)[0],r.query?r.query+' · '+date(r.imported_at):null,number(r.impressions),number(r.clicks),rateLabel(queryRate(r)),r.keyword,
          r.intent && r.intent!=='unknown'?r.intent+' · '+date(r.serp_spy_at):null,number(r.last_graaf_score),
          r.implementation_verified_at?number(r.implementation_before_graaf)+' · '+date(r.implementation_verified_at):'Unverified']))+
      '<p>Compare the query and intent with the offer. A higher GRAAF score alone cannot prove a conversion lift.</p>';
  }catch{return heading+'<p>Tracker data unavailable.</p>'}
}
async function json(url,options){
  const res=await fetch(url,{...options,redirect:'error',signal:AbortSignal.timeout(6000)});
  if(!res.ok)throw Error('provider');
  return res.json();
}
// A closed GA4 funnel counts ordered users. Daily site events cannot establish this sequence.
const journeys={
  lead:[
    ['Entry','session_start'],
    ['Enquiry','generate_lead','Compare the landing promise with the enquiry CTA. Test one clearer next step and monitor qualified enquiries per entrant.'],
    ['Qualified','qualify_lead','Verify CRM qualification events. Check whether the offer states audience, budget and fit before the form.'],
    ['Customer','close_convert_lead','Verify won deals in the CRM. Check follow-up delay and unresolved objections before testing a faster response.']
  ],
  shop:[
    ['Entry','session_start'],
    ['Product','view_item','Compare the entry message and product links. Test a direct route to the relevant product.'],
    ['Cart','add_to_cart','Check stock, variants and total cost on mobile. Test clearer availability near the cart button.'],
    ['Checkout','begin_checkout','Check unexpected shipping fees and account requirements. Test showing delivery costs earlier.'],
    ['Purchase','purchase','Verify purchase events against orders. Check payment errors and mobile checkout before changing the offer.']
  ]
};
async function journey(site,property,options,scope,mode,path,findings){
  const heading='<h3>Entry to sale · GA4</h3>';
  if(!mode)return heading+'<p>Choose a lead or shop funnel in the site configuration after verifying the events.</p>';
  if(!Object.hasOwn(journeys,mode) || (path && !/^[/][^?#\\\s]{0,500}$/.test(path)))
    return heading+'<p>Check the funnel type and entry path configuration.</p>';
  const route=journeys[mode];
  const steps=route.map(([name,eventName],i)=>{
    const event={funnelEventFilter:{eventName}};
    const page={funnelFieldFilter:{fieldName:'pagePath',stringFilter:{matchType:'EXACT',caseSensitive:true,value:path}}};
    return {name,filterExpression:i===0 && path?{andGroup:{expressions:[event,page]}}:event};
  });
  const intro=heading+'<p>'+escape(path||'All entry pages')+' · Active users in order, across sessions within the period. Only events on this host count. GA4 property time zone.</p>'+
    '<details><summary>Verify event coverage</summary><p>'+route.map(r=>r[1]).join(' → ')+
    '</p><p>Check consent, host names, CRM or order matching and sales delays. Missing tracking or later sales can look like drop-off.</p></details>';
  try{
    const {funnelTable:f}=await json('https://analyticsdata.googleapis.com/v1alpha/properties/'+property+':runFunnelReport',
      {...options,body:JSON.stringify({...scope,funnel:{isOpenFunnel:false,steps}})});
    if(!f?.rows?.length)return intro+'<p>No journey data returned. Verify entry events and the selected period.</p>';
    const dim=f.dimensionHeaders.findIndex(h=>h.name==='funnelStepName');
    const metric=f.metricHeaders.findIndex(h=>h.name==='activeUsers');
    const counts=steps.map(({name},i)=>{
      const matches=f.rows.filter(r=>r.dimensionValues[dim]?.value===(i+1)+'. '+name);
      const raw=matches.length===1?matches[0].metricValues[metric]?.value:null;
      return /^\d+$/.test(raw)?Number(raw):NaN;
    });
    if(counts.some((n,i)=>!Number.isSafeInteger(n)|| (i>0 && n>counts[i-1])))
      return intro+'<p>Incomplete or inconsistent user counts. Verify all steps before estimating drop-off.</p>';
    if(!counts[0])return intro+'<p>No measured entries.</p>';
    const pct=(n,d)=>d?number(100*n/d)+'%':'—';
    const end=counts.at(-1);
    const sampled=f.metadata?.samplingMetadatas?.length;
    const totals='<p><strong>Entry to '+(mode==='lead'?'customer':'purchase')+' · '+number(end)+' / '+number(counts[0])+' ('+pct(end,counts[0])+')</strong></p>';
    let largest=0, index=0;
    const rows=counts.map((n,i)=>{
      const base=i?counts[i-1]:0, gap=i?base-n:0;
      if(i && gap>largest){largest=gap;index=i}
      return [route[i][0],number(n),pct(n,base),base?number(gap):'—',pct(gap,base)];
    });
    const report=intro+(sampled?'<p>Sampled GA4 data. Treat differences as estimates.</p>':'')+totals+
      table(['Stage','Active users','Progression','User drop','Drop %'],rows);
    if(!largest)return report+'<p>No measured user drop.</p>';
    const transition=i=>route[i-1][0]+' → '+route[i][0];
    const drops=counts.slice(1).map((n,j)=>({i:j+1,gap:counts[j]-n,base:counts[j]})).filter(d=>d.gap>0);
    const tied=drops.filter(d=>d.gap===largest);
    const finding='<h4>'+(tied.length>1?'Tied for largest user drop':'Largest user drop')+' · '+
      tied.map(d=>transition(d.i)).join(' / ')+'</h4><p>'+
      tied.map(d=>number(d.gap)+' of '+number(d.base)+' users ('+pct(d.gap,d.base)+')').join(' / ')+
      ' did not reach the next step within the period.</p>';
    if(!end){
      const first=counts.indexOf(0);
      findings[4]=transition(first)+' · Zero reached this step. Verify '+route[first][1]+' against source records before a test.';
      return report+finding+'<p>First zero · '+transition(first)+' · Verify '+route[first][1]+
        ' against the source records. Check that each required event fires and matches the same users before testing changes.</p>';
    }
    const maxRate=Math.max(...drops.map(d=>d.gap/d.base));
    const rates=drops.filter(d=>d.gap/d.base===maxRate);
    const comparison=rates.some(d=>d.gap!==largest)?'<p>Highest drop rate · '+
      rates.map(d=>transition(d.i)+' · '+number(d.gap)+' of '+number(d.base)+' ('+pct(d.gap,d.base)+')').join(' / ')+
      '. Check the group size before prioritising this step.</p>':'';
    const action=tied.length===1?'Investigate first · '+route[index][2]:
      'Compare the tied steps against CRM or order records before choosing a change.';
    findings[4]=(sampled?'Sampled · ':'')+tied.map(d=>transition(d.i)+' · '+number(d.gap)+' of '+number(d.base)+' dropped').join(' / ')+'. '+action;
    return report+finding+comparison+'<p>'+action+'</p><p>Compare the full entry-to-sale rate over equivalent periods with equal follow-up time.</p>';
  }catch{return intro+'<p>Journey unavailable. Check GA4 funnel access and event configuration.</p>'}
}
async function ga4(site,days,property,env,prefix,findings){
  const heading='<h2>Acquisition &amp; Engagement · GA4</h2>';
  const result=(content,analysis='')=>({channels:heading+content,analysis});
  if(!/^\d+$/.test(property||'') || !env.CS_GA4_CLIENT_ID || !env.CS_GA4_CLIENT_SECRET || !env.CS_GA4_REFRESH_TOKEN)
    return result('<p>Connect a GA4 property with read-only access.</p>');
  try{
    const auth=await json('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({
      grant_type:'refresh_token',client_id:env.CS_GA4_CLIENT_ID,client_secret:env.CS_GA4_CLIENT_SECRET,refresh_token:env.CS_GA4_REFRESH_TOKEN})});
    if(!auth.access_token)throw Error('oauth');
    const options={method:'POST',headers:{Authorization:'Bearer '+auth.access_token,'Content-Type':'application/json'}};
    const scope={dateRanges:[{startDate:(days-1)+'daysAgo',endDate:'today'}],
      dimensionFilter:{filter:{fieldName:'hostName',stringFilter:{matchType:'EXACT',value:site}}}};
    const [data,analysis]=await Promise.all([
      json('https://analyticsdata.googleapis.com/v1beta/properties/'+property+':runReport',{
        ...options,body:JSON.stringify({...scope,dimensions:[{name:'sessionDefaultChannelGroup'}],
          metrics:['sessions','engagedSessions','userEngagementDuration'].map(name=>({name}))})}).catch(()=>null),
      journey(site,property,options,scope,env[prefix+'GA4_FUNNEL'],env[prefix+'GA4_ENTRY'],findings)
    ]);
    if(!data)return result('<p>GA4 unavailable. Check property and access.</p>',analysis);
    if(!data.rows?.length)return result('<p>No GA4 data for this domain and period.</p>',analysis);
    return result(table(['Channel','Sessions','Engaged sessions','Engagement time per session (seconds)'],data.rows.map(r=>{
      const [sessions,engaged,duration]=r.metricValues.map(v=>Number(v.value));
      return [r.dimensionValues[0].value,number(sessions),number(engaged),sessions?number(duration/sessions):'—'];
    }))+'<p>GA4 uses the property time zone. Engagement time is an indicator of attention.</p>',analysis);
  }catch{return result('<p>GA4 unavailable. Check property and access.</p>')}
}
function behaviourReport(data,notes){
  const checks={
    deadclick:'Find elements that look clickable. Test whether a tap opens the expected destination.',
    rageclick:'Replay repeated taps. Check response time, overlays and feedback after the first tap.',
    quickbackclick:'Compare the referring link with the first screen. Check whether visitors find the promised content.',
    excessivescroll:'Look for repeated scrolling. Check whether visitors can find prices, answers or the next step.'
  };
  const count=value=>typeof value==='number'||typeof value==='string'?
    (/^[0-9]+$/.test(value)&&Number.isSafeInteger(Number(value))?Number(value):null):null;
  const signals=[];
  let skipped=false;
  for(const metric of data){
    const name=String(metric?.metricName).replace(/\s/g,'').toLowerCase().replace(/(count|s)$/,'');
    if(!Object.hasOwn(checks,name))continue;
    const info=metric.information?.length===1?metric.information[0]:null;
    const hits=count(info?.sessionsWithMetricCount);
    const total=count(info?.sessionsCount);
    if(hits===null||(total!==null&&hits>total)){skipped=true;continue}
    signals.push({label:metric.metricName,hits,total,rate:rateLabel(total?100*hits/total:null),check:checks[name]});
  }
  if(!signals.length)return '<p>No usable click data returned.</p>';
  signals.sort((a,b)=>b.hits-a.hits);
  const top=signals[0];
  let focus='';
  if(top.hits){
    const leaders=signals.filter(item=>item.hits===top.hits);
    const summary=leaders.length===1&&top.total?
      number(top.hits)+' of '+number(top.total)+' sessions ('+top.rate+')':number(top.hits)+' affected sessions per signal';
    notes[5]=leaders.map(item=>item.label).join(' and ')+' · '+summary+'. '+
      (leaders.length===1?top.check:'Review recordings for each signal before choosing a page to test.');
    focus='<p><strong>Check first · '+leaders.map(item=>escape(item.label)).join(' and ')+'</strong> · '+escape(summary)+
      '. Filter recordings by signal, then compare pages and devices before changing the page.</p>';
  }else if(signals.every(item=>item.total===0))focus='<p>No sessions recorded for these signals.</p>';
  else focus='<p>No affected sessions reported for the available signals.</p>';
  return focus+table(['Signal','Sessions with signal','Sessions','Share','What to check'],
    signals.map(item=>[item.label,number(item.hits),number(item.total),item.rate,item.check]))+
    '<small>Ordered by affected sessions. Sessions can overlap across signals. Verify any effect on conversions separately.'+
    (skipped?' Incomplete or inconsistent signals were excluded.':'')+'</small>';
}
const cache=new Map();
async function clarity(site,token,findings){
  const heading='<h2>Behaviour · Microsoft Clarity</h2>';
  if(!token)return heading+'<p>Connect a separate Clarity project for this domain to investigate click issues.</p>';
  const key=require('node:crypto').createHash('sha256').update(site+token).digest('hex');
  const unpack=async pending=>{
    const {html,notes}=await pending;
    Object.assign(findings,notes);
    return html;
  };
  const prior=cache.get(site);
  if(prior?.key===key && Date.now()-prior.at<6*3600000)return unpack(prior.value);
  const value=(async()=>{
    try{
      const data=await json('https://www.clarity.ms/export-data/api/v1/project-live-insights?numOfDays=3',
        {headers:{Authorization:'Bearer '+token}});
      const notes={};
      return {notes,html:heading+'<p>Project level · last 3 days · retrieved '+new Date().toISOString().slice(0,16).replace('T',' ')+' UTC. Check the affected pages in Clarity.</p>'+
        behaviourReport(data,notes)};
    }catch{return {html:heading+'<p>Clarity unavailable. Check project access.</p>'}}
  })();
  cache.set(site,{key,at:Date.now(),value});
  return unpack(value);
}
async function report(pool,site,days,env=process.env){
  const project=conversions.projects(env).get(site);
  if(!project)throw Error('site');
  const findings={};
  const prefix='CS_CI_'+project.key+'_';
  const fallback=project.goal||env[prefix+'GOAL']||'Define the main action and how to confirm it.';
  const [evidence,acquisition,behaviour,events,record]=await Promise.all([
    tracker(pool,site,env[prefix+'TRACKER_ID'],findings),ga4(site,days,env[prefix+'GA4_PROPERTY'],env,prefix,findings),
    clarity(site,env[prefix+'CLARITY_TOKEN'],findings),conversions.reportWithHealth(pool,days,undefined,site,env,findings),
    profiles.read(pool,site,project.key)]);
  const goal=record?.profile?.primary||fallback;
  const route=(record?.profile?.funnel||'').split('\n').join(' → ');
  return '<h2>'+site+'</h2><p><b>Conversion goal</b> · <span id="profileGoal">'+escape(goal)+'</span></p><p id="profileRoute">'+escape(route)+'</p>'+
    '<div id="step-1"></div>'+profiles.render(record,site,fallback,escape)+
    '<details id="step-2"><summary>02 · Tracking Health</summary><h3>Automatic checks · '+days+' calendar days (UTC)</h3>'+events.health+'<h3>Manual checks</h3>'+
    ['Verify that tracking respects consent.','Trace a test enquiry through the form, Analytics and CRM.','Check for duplicate tags, domain changes and missing confirmations.','Compare date ranges, time zones and metric definitions.'].map(x=>'<p><label><input type="checkbox"> '+x+'</label></p>').join('')+
    '<small>Manual checks for this session only.</small></details><p>Start with the search query. Compare engagement by channel with contact actions. Sources use different counting methods and are independent at user level.</p>'+
    '<div id="step-3"></div>' +evidence+acquisition.channels+'<div id="step-5"></div>'+behaviour+'<section id="step-4"><h2>04 · Conversion Funnel</h2>'+acquisition.analysis+'<h3>Conversion &amp; Drop-off · first-party tracking</h3><p>'+days+' calendar days (UTC). Consented data only. Clicks alone do not confirm enquiries.</p>'+events.html+'</section>'+worksheet(site,goal,days,findings);
}
function worksheet(site,goal,days,findings){
  const sources={2:'Tracking · '+days+' days UTC',4:'GA4 funnel · '+days+' days',3:'GSC · latest import',5:'Clarity · 3 days'};
  const items=[2,4,3,5].filter(step=>findings[step]).map(step=>
    '<li><a href="#step-'+step+'">'+sources[step]+'</a> · '+escape(findings[step])+'</li>');
  const advice=items.length?'<p>Suggested review order based on measurement reliability and proximity to the conversion goal.</p><ol>'+items.join('')+'</ol>':
    '<p>No evidence-based priority yet. Check data availability and run a controlled conversion test.</p>';
  const questions=[
    ['1. Observation','Which page and step stand out? Record the source, period, counts and denominator.'],
    ['2. Alternative explanation','Check consent, tracking errors, traffic mix and mobile usage. What else could explain the difference?'],
    ['3. Hypothesis','If I change … for …, I expect … because … . What result would contradict this?'],
    ['4. Test','Choose one change and a comparison group. Set a start date, duration and success criterion in advance.'],
    ['5. Evaluation','Compare confirmed enquiries per eligible session with the baseline. Check lead quality. What remains uncertain?'],
    ['6. Decision','Keep, investigate further or roll back? Record the evidence and next review date.'],
  ];
  return '<section id="step-6" class="case" data-site="'+site+'"><h2>CRO worksheet · '+site+'</h2><p><span id="worksheetGoal">'+escape(goal)+'</span> · '+days+' days</p>'+
    '<h3>06 · Recommendations</h3>'+advice+'<details><summary>How do I interpret these signals?</summary><ul>'+
    '<li>Many impressions but few clicks? Check ranking, intent and title before editing the landing page.</li>'+
    '<li>Strong engagement but few contact actions? Review the next step on mobile and compare the path with your CRO audit.</li>'+
    '<li>Many attempts but few confirmations? Test validation, submission and tracking.</li>'+
    '<li>Compare equivalent periods and definitions. Seasonality or channel mix can also explain a change.</li></ul></details>'+
    questions.map(([label,hint],i)=>(i===3?'<h3 id="step-7">07 · Testing &amp; Proof</h3>':'')+'<label>'+label+'<textarea autocomplete="off" rows="3" placeholder="'+hint+'"></textarea></label>').join('')+
    '<p>Exclude personal data. Download the worksheet before changing website or period. Entries are not saved on the server.</p>'+
    '<button type="button">Download worksheet</button> <span role="status"></span></section>';
}
module.exports={navigation,report};
