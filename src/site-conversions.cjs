'use strict';
const sites=['contentscale.site','nl.contentscale.site','es.contentscale.site'];
function projects(env=process.env){
  const entries=new Map(sites.map((host,i)=>[host,{key:['EN','NL','ES'][i]}]));
  let extra;
  try{extra=JSON.parse(env.CS_CI_SITES||'[]')}catch{return entries}
  if(!Array.isArray(extra))return entries;
  const used=new Set(['EN','NL','ES']);
  for(const item of extra){
    const {host,key,goal}=item||{};
    if(typeof host!=='string'||host.length>253||! /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host))continue;
    if(typeof key!=='string'||!/^[A-Z][A-Z0-9]{1,20}$/.test(key)||used.has(key)||entries.has(host))continue;
    entries.set(host,{key,goal:typeof goal==='string'?goal.slice(0,160):''});
    used.add(key);
  }
  return entries;
}
const pages=['home','article','service','contact','other'];
const labels={view:'Page views',phone:'Phone',email:'Email',contact:'Contact link',scan:'Quick Scan',growth:'Growth',prewrite:'Pre-Write',tracker:'Tracker',start:'Form start',submit:'Submission attempt',sent:'Confirmed submission'};
const enabled=()=>process.env.CS_SITE_CONVERSIONS==='true';
const today="(CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date";
function register(app,pool,on=enabled(),env=process.env){
  if(!on)return;
  const allowed=[...projects(env).keys()];
  let ready;
  const limit=require('express-rate-limit').rateLimit({windowMs:60000,limit:120,standardHeaders:false,legacyHeaders:false});
  app.post('/api/site-conversions',limit,require('express').json({limit:'512b',type:['application/json','text/plain']}),async(req,res)=>{
    const site=allowed.find(s=>req.get('origin')==='https://'+s);
    if(!site || req.hostname!=='app.contentscale.site' || !req.is(['application/json','text/plain']))return res.sendStatus(403);
    res.vary('Origin').set('Access-Control-Allow-Origin','https://'+site);
    res.removeHeader('Access-Control-Allow-Credentials');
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
const pageNames=['Homepage','Informational','Services','Contact','Other'];
const invalid=([x,y,z])=>![x,y,z].every(Number.isSafeInteger)||x<y||y<z||z<0;
function formCounts(data){
  const counts=set=>['start','submit','sent'].map(event=>set.reduce((n,r)=>n+(r.event===event?Number(r.hits):0),0));
  const [a,b,c]=counts(data);
  const groups=pages.map((page,i)=>({label:pageNames[i],values:counts(data.filter(r=>r.page===page))}))
    .filter(g=>g.values.some(n=>n!==0));
  return {a,b,c,groups};
}
function trackingHealth(data,counts,findings){
  const warnings=[];
  for(const [i,page] of pages.entries()){
    const rows=data.filter(r=>r.page===page);
    if(rows.some(r=>r.event!=='view'&&Number(r.hits)>0)&&!rows.some(r=>r.event==='view'&&Number(r.hits)>0))
      warnings.push(pageNames[i]+' · Actions but no page views. Check the view trigger and consent timing.');
  }
  for(const {label,values} of counts.groups){
    const prefix=label+' · '+values.join(' → ')+'. ';
    if(invalid(values))warnings.push(prefix+'Check missing or repeated events and the reporting window.');
    else if(values[1]>0&&!values[2])warnings.push(prefix+'No confirmations. Test delivery and the confirmation trigger.');
  }
  if(warnings.length)findings[2]=warnings[0];
  if(!counts.groups.length)warnings.push('No form events. If you use Contact Form 7, verify the integration.');
  if(!warnings.length)warnings.push('No count anomalies detected. Run a controlled test to check for duplicates.');
  return '<p>First-party events by page type · Contact Form 7 starts → attempts → confirmations</p><ul>'+
    warnings.map(w=>'<li>'+w+'</li>').join('')+'</ul>';
}
function formAnalysis({a,b,c,groups},selected){
  const heading='<h3>Drop-off · Contact Form 7</h3>';
  if(!groups.length)return heading+'<p>No form starts recorded. Check the Contact Form 7 integration.</p>';
  const summary=heading+'<p>Started '+a+' → attempted '+b+' → confirmed '+c+'.</p>'+
    '<small>Each action counts once per page load. These are event counts, not linked journeys or unique leads. Consent, repeat visits and tracking gaps can affect the differences.</small>'+
    '<details><summary>Check counts by page type</summary><ul>'+groups.map(({label,values})=>
      '<li>'+label+' · '+values.join(' → ')+(invalid(values)?' · Check tracking':'')+'</li>').join('')+'</ul></details>';
  if(invalid([a,b,c])||groups.some(g=>invalid(g.values)))return summary+
    '<p>Incomplete sequence. Check tracking. Trace a test enquiry on the flagged page type and verify consent, attempt and confirmation events before comparing steps.</p>';
  const pct=(n,d)=>d?(100*n/d).toLocaleString('en-GB',{maximumFractionDigits:1})+'%':'—';
  const steps=[['Start → attempt',a,b],['Attempt → confirmation',b,c]];
  const table='<article><table><thead><tr><th>Step</th><th>Next / base</th><th>Progression</th><th>Gap</th><th>Gap %</th></tr></thead><tbody>'+
    steps.map(([name,x,y])=>'<tr><th>'+name+'</th><td>'+y+' / '+x+'</td><td>'+pct(y,x)+'</td><td>'+(x?x-y:'—')+'</td><td>'+pct(x-y,x)+'</td></tr>').join('')+
    '</tbody></table></article><p>Confirmations per start · '+c+' / '+a+' ('+pct(c,a)+')</p>';
  if(a===c)return summary+table+'<p>No count difference. Verify lead quality in the CRM.</p>';
  // Ties favour the step closest to confirmation.
  const first=a-b>b-c, gap=first?a-b:b-c, yieldRate=first?(b?c/b:0):1;
  const advice=first
    ? 'Unclear or excessive fields may cause friction. Check validation errors on mobile. Test removing one optional field and compare attempts per start.'
    : 'Delivery or confirmation tracking may fail. Send a test enquiry, compare the receipt with the CRM and verify the confirmation event. After fixing any issue, compare confirmations per attempt.';
  const focus=groups.slice().sort((x,y)=>{
    const difference=({values:[s,t,u]})=>first?s-t:t-u;
    return difference(y)-difference(x);
  })[0];
  const finding='<h4>Investigate first · '+steps[first?0:1][0]+'</h4><p>Largest absolute gap · '+gap+
    (a-b===b-c?' (tie, checking confirmation first)':'')+'. Start with '+focus.label+'. '+advice+
    ' Compare equivalent periods and check qualified leads per start.</p>';
  const scenario=selected && yieldRate>0 ?
    '<details id="form-scenario" data-gap="'+gap+'" data-yield="'+yieldRate+'"><summary>Estimate potential customer value</summary>'+
    '<p>Scenario for this period only. Enter your own assumptions. Nothing is saved.</p>'+
    '<label>Share of gap recovered (%) <input type="number" min="0" max="100" step="any" required></label> '+
    '<label>Confirmed enquiries becoming customers (%) <input type="number" min="0" max="100" step="any" required></label>'+
    '<p>Uses average customer value and currency from the business profile. '+(first?'Recovered attempts use the observed confirmation rate of '+pct(c,b)+'. ':'')+'This is a scenario, not measured lost revenue.</p>'+
    '<output aria-live="polite"></output></details>':'';
  return summary+table+finding+scenario;
}
const unavailable=html=>({html,health:html});
async function reportWithHealth(pool,days,on=enabled(),selected,env=process.env,findings={}){
  if(!on)return unavailable('<p>Site tracking disabled. Enable tracking in the app and connect your website. Analytics consent is required.</p>');
  try{
    const {rows}=await pool.query(`SELECT site,page,event,SUM(hits) AS hits FROM cs_site_counts
      WHERE day BETWEEN ${today}-($1::int-1) AND ${today} GROUP BY site,page,event`,[days]);
    let health='<p>No data for this period yet.</p>';
    const html=[...projects(env).keys()].filter(s=>!selected||s===selected).map(site=>{
      const data=rows.filter(r=>r.site===site && pages.includes(r.page) && Object.hasOwn(labels,r.event));
      const heading='<h3>'+site+'</h3>';
      if(!data.length)return heading+'<p>No data for this period yet.</p>';
      const sum=(event,set=data)=>set.filter(r=>r.event===event).reduce((n,r)=>n+Number(r.hits),0);
      const cells=(set,events)=>events.map(k=>'<td>'+sum(k,set)+'</td>').join('');
      const events=Object.keys(labels).slice(0,8);
      const table='<article><table><thead><tr><th>Page type</th>'+events.map(k=>'<th>'+labels[k]+'</th>').join('')+'</tr></thead><tbody>'+
        pages.map((p,i)=>{
          const set=data.filter(r=>r.page===p);
          return set.length?'<tr><th>'+pageNames[i]+'</th>'+cells(set,events)+'</tr>':'';
        }).join('')+'</tbody></table></article>';
      const counts=formCounts(data);
      if(selected)health=trackingHealth(data,counts,findings);
      return heading+table+formAnalysis(counts,selected);
    }).join('');
    return {html,health};
  }catch(e){return unavailable(e.code==='42P01'?'<p>No data yet.</p>':'<p>Website metrics unavailable.</p>')}
}
async function report(...args){return (await reportWithHealth(...args)).html}
module.exports={sites,projects,register,report,reportWithHealth};
