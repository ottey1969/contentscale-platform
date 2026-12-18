'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const express=require('express');
const request=require('supertest');
const {register,report}=require('../src/site-conversions.cjs');
const origin='https://nl.contentscale.site';
test('pilot is opt-in and stores only a validated origin and fixed categories',async()=>{
  const app=express(), off=express(), calls=[];
  const pool={query:async(sql,args)=>{calls.push(args);return {rows:[]}}};
  register(off,pool,false);
  register(app,pool,true);
  const send=(payload,site=origin,target=app)=>request(target).post('/api/site-conversions').set('Host','app.contentscale.site').set('Origin',site).send(payload);
  const data={analytics:true,event:'view',page:'home'};
  await send(data,origin,off).expect(404);
  await send(data,origin+'.example').expect(403);
  await send({...data,analytics:false}).expect(400);
  await send({...data,page:'/account?name=x'}).expect(400);
  await send({...data,event:'lead'}).expect(400);
  await send({...data,site:'contentscale.site'}).expect(400);
  await send(data).set('User-Agent','ExampleBot').expect(204);
  assert.equal(calls.length,0);
  await send(data).expect(204);
  await send(data,'https://es.contentscale.site').expect(204);
  assert.deepEqual(calls.slice(-2),[['nl.contentscale.site','home','view'],['es.contentscale.site','home','view']]);
});
test('owner report isolates hosts and distinguishes unavailable data',async()=>{
  const pool={query:async(sql,args)=>{
    assert.deepEqual(args,[30]);
    return {rows:[{site:'nl.contentscale.site',page:'home',event:'view',hits:'17'},{site:'<script>',page:'home',event:'view',hits:'999'}]};
  }};
  const html=await report(pool,30,true);
  assert.match(html,/nl\.contentscale\.site[\s\S]*>17</);
  assert.doesNotMatch(html,/999|<script>/);
  assert.match(html,/No data/);
  assert.match(await report(pool,7,false),/disabled/);
  assert.match(await report({query:async()=>{throw Error('secret')}},7,true),/unavailable/);
});
test('WordPress script requires explicit statistics consent, respects withdrawal and deduplicates',()=>{
  const raw=require('fs').readFileSync(require.resolve('../wordpress/contentscale-connect/conversions.js'),'utf8');
  const calls=[],listeners={};
  const document={visibilityState:'visible',cookie:'',addEventListener:(k,v)=>{listeners[k]=v}};
  const window={wp_has_consent:()=>true};window.top=window;
  const location=new URL(origin+'/diensten/?private=123');
  require('vm').runInNewContext(raw,{document,window,location,navigator:{},URL,fetch:async(url,opts)=>{calls.push(opts)}});
  assert.equal(calls.length,0);
  document.cookie='wp_consent_statistics=allow';
  listeners.visibilitychange();
  listeners.visibilitychange();
  const click=href=>listeners.click({isTrusted:true,target:{closest:()=>new URL(href,origin)}});
  click('tel:12345');click('tel:12345');
  click('https://app.contentscale.site/ceo?secret=1');
  const form={};
  listeners.input({isTrusted:true,target:{closest:()=>form}});
  listeners.submit({isTrusted:true,target:form});
  listeners.wpcf7mailsent({target:{contains:f=>f===form}});
  document.cookie='wp_consent_statistics=deny';
  click('mailto:private@example.org');
  assert.deepEqual(calls.map(c=>JSON.parse(c.body).event),['view','phone','scan','start','submit','sent']);
  assert.ok(calls.every(c=>c.credentials==='omit' && c.referrerPolicy==='origin'));
  assert.doesNotMatch(JSON.stringify(calls),/12345|secret|private/);
});
test('site tabs require owner access and keep the period scoped to the site',async()=>{
  const app=express(), key='x'.repeat(32),exp=String(Date.now()+60000);
  const cookie='gf_admin='+exp+'.'+require('../src/owner-session.cjs').sign(key,exp);
  require('../src/owner-metrics.cjs').register(app,{query:async()=>{throw Error('private')}},key);
  const path='/owner/metrics?site=nl.contentscale.site';
  await request(app).get(path).expect(404);
  await request(app).get(path+'.example').set('Cookie',cookie).expect(400);
  const r=await request(app).get(path).set('Cookie',cookie).expect(200);
  assert.match(r.text,/days=30&amp;site=nl.contentscale.site/);
  for(const section of ['Visibility','Acquisition','Engagement','Behaviour','Conversion','Drop-off','Content Quality','Search Intent','Improvement'])assert.ok(r.text.includes(section));
  assert.doesNotMatch(r.text,/private|<h2>Free Growth/);
});
test('isolated project, verified query, scoped GA4 request and escaped provider data',async t=>{
  const env={CS_CI_NL_TRACKER_ID:'7',CS_CI_NL_GA4_PROPERTY:'123',CS_CI_NL_CLARITY_TOKEN:'secret',
    CS_GA4_CLIENT_ID:'id',CS_GA4_CLIENT_SECRET:'secret',CS_GA4_REFRESH_TOKEN:'secret'};
  const original=global.fetch;
  t.after(()=>{global.fetch=original});
  const requests=[];
  global.fetch=async(url,options)=>{
    requests.push({url,options});
    const data=url.includes('oauth2')?{access_token:'secret'}:url.includes('clarity.ms')?
      [{metricName:'DeadClickS',information:[{sessionsWithMetricCount:'4',sessionsCount:'12'}]}]:
      {rows:[{dimensionValues:[{value:'Organic Search'}],metricValues:[{value:'9'},{value:'4'},{value:'90'}]}]};
    return {ok:true,json:async()=>data};
  };
  const queries=[];
  const pool={query:async(sql,args)=>{
    queries.push({sql,args});
    return {rows:[{url:origin+'/page?secret',query:'<script>',keyword:'example',intent:'commercial',last_graaf_score:89}]};
  }};
  const {report:dashboard}=require('../src/conversion-intelligence.cjs');
  const html=await dashboard(pool,'nl.contentscale.site',30,env);
  assert.deepEqual(queries[0].args,[7,'nl.contentscale.site']);
  assert.match(queries[0].sql,/page_verified/);
  assert.match(html,/Organic Search/);
  assert.match(html,/DeadClickS/);
  assert.match(html,/commercial/);
  assert.doesNotMatch(html,/secret|<script>/);
  const body=JSON.parse(requests.find(r=>r.url.includes('runReport')).options.body);
  assert.equal(body.dimensionFilter.filter.stringFilter.value,'nl.contentscale.site');
  assert.equal(body.dateRanges[0].startDate,'29daysAgo');
  const other=await dashboard(pool,'es.contentscale.site',30,env);
  assert.doesNotMatch(other,/Organic Search|DeadClickS|commercial/);
  assert.equal(requests.length,3);
});
test('downloadable plugin includes the optional pilot',()=>{
  const zip=require('../src/wp-connect-plugin-zip.cjs').buildPluginZip().toString('latin1');
  for(const file of ['conversions.php','conversions.js'])assert.ok(zip.includes('contentscale-connect/'+file));
});
test('custom websites use separate goals and permit only configured origins on the count endpoint',async()=>{
  const env={CS_CI_SITES:JSON.stringify([{host:'example.org',key:'STORE',goal:'Offerte <test>'},
    {host:'*.example.org',key:'WILD'},{host:'second.org',key:'STORE'},{host:'bad/path',key:'BAD'}])};
  const {projects}=require('../src/site-conversions.cjs');
  assert.deepEqual([...projects(env).keys()].slice(3),['example.org']);
  const app=express(),writes=[];
  register(app,{query:async(sql,args)=>writes.push(args)},true,env);
  const post=host=>request(app).post('/api/site-conversions').set('Host','app.contentscale.site')
    .set('Origin','https://'+host).type('text/plain').send(JSON.stringify({analytics:true,page:'home',event:'view'}));
  await post('other.example.org').expect(403);
  await post('example.org').expect('Access-Control-Allow-Origin','https://example.org').expect(204);
  assert.deepEqual(writes.at(-1),['example.org','home','view']);
  const html=await require('../src/conversion-intelligence.cjs').report({},'example.org',7,env);
  assert.match(html,/id="step-2".*Automatic checks · 7 calendar days.*Manual checks/);
  assert.match(html,/Offerte &#60;test&#62;/);
  assert.match(html,/Hypothesis/);
  assert.doesNotMatch(html,/<test>/);
});
test('other CMS integration waits for explicit consent and honours privacy preferences',()=>{
  const raw=require('fs').readFileSync(require.resolve('../wordpress/contentscale-connect/conversions.js'),'utf8');
  const calls=[],listeners={};
  const document={currentScript:{dataset:{csConsent:'explicit'}},visibilityState:'visible',addEventListener:(k,v)=>{listeners[k]=v}};
  const window={};window.top=window;
  const navigator={globalPrivacyControl:true};
  require('vm').runInNewContext(raw,{document,window,location:new URL('https://example.org'),navigator,URL,fetch:async(url,opts)=>calls.push(opts)});
  window.csConversionConsent=()=>true;
  listeners['cs:conversion-consent']();
  assert.equal(calls.length,0);
  navigator.globalPrivacyControl=false;
  listeners['cs:conversion-consent']();
  assert.equal(calls.length,1);
  assert.equal(calls[0].headers['Content-Type'],'text/plain');
  window.csConversionConsent=()=>false;
  listeners.click({isTrusted:true,target:{closest:()=>new URL('tel:123')}});
  assert.equal(calls.length,1);
});

test('owner intake rejects foreign writes, invalid metrics and stale versions',async()=>{
  const app=express(), key='k'.repeat(32), exp=String(Date.now()+60000);
  const cookie='gf_admin='+exp+'.'+require('../src/owner-session.cjs').sign(key,exp);
  const db={query:async(sql,args)=>{
    if(!args)return {rows:[]};
    assert.equal(args[0],'nl.contentscale.site');
    assert.equal(args[1],'NL');
    return {rows:sql.includes('INSERT')?[{version:1}]:[]};
  }};
  require('../src/owner-metrics.cjs').register(app,db,key);
  const url='/api/owner/conversion-profile';
  const data={site:'nl.contentscale.site',version:0,profile:{primary:'Aanvraag',rate:'1,8',funnel:'Bezoek\nAanvraag'}};
  const send=(body,from='same-origin')=>request(app).post(url).set('Cookie',cookie).set('Sec-Fetch-Site',from).set('X-CS-Profile','1').send(body);
  await request(app).post(url).send(data).expect(404);
  await send(data,'cross-site').expect(403);
  await send({...data,site:'unknown.example'}).expect(400);
  for(const profile of [{rate:'101'},{volume:'-1'},{value:'abc'},{funnel:'one'},{unknown:'x'}])
    await send({...data,profile}).expect(400);
  await send(data).expect(200);
  await send({...data,version:1}).expect(409);
});

const formReport=(counts,other=[])=>report({query:async()=>({rows:[
  ...['start','submit','sent'].map((event,i)=>({site:'contentscale.site',page:'contact',event,hits:counts[i]})),
  ...other
]})},30,true,'contentscale.site');
test('form analysis ranks absolute gaps, with separate denominators and downstream scenario',async()=>{
  const html=await formReport([100,60,30],[{site:'nl.contentscale.site',page:'contact',event:'start',hits:400}]);
  assert.match(html,/Investigate first · Start → attempt/);
  assert.match(html,/40%/);
  assert.match(html,/50%/);
  assert.match(html,/data-gap="40" data-yield="0.5"/);
  assert.match(html,/Contact · 100 → 60 → 30/);
  assert.match(await formReport([90,80,20]),/data-gap="60" data-yield="1"/);
});
test('inconsistent page types suppress advice even if totals look valid',async()=>{
  const html=await formReport([100,60,30],[{site:'contentscale.site',page:'home',event:'sent',hits:2}]);
  assert.match(html,/Incomplete sequence/);
  assert.doesNotMatch(html,/data-gap|Investigate first/);
});
test('no arithmetic on empty denominators, no opportunity invented',async()=>{
  for(const counts of [[0,0,0],[20,0,0],[10,10,10],[0,2,1]]){
    assert.doesNotMatch(await formReport(counts),/NaN|Infinity|data-gap/);
  }
});

test('GA4 journey uses ordered users on the selected host, isolated from channel and form counts',async t=>{
  const dashboard=require('../src/conversion-intelligence.cjs').report;
  const env={CS_CI_NL_GA4_PROPERTY:'123',CS_CI_NL_GA4_FUNNEL:'lead',CS_CI_NL_GA4_ENTRY:'/advies',
    CS_GA4_CLIENT_ID:'id',CS_GA4_CLIENT_SECRET:'secret',CS_GA4_REFRESH_TOKEN:'secret'};
  const original=global.fetch;
  t.after(()=>{global.fetch=original});
  let body,counts=[100,20,12,4],sampled=false;
  global.fetch=async(url,options)=>{
    if(url.includes('oauth2'))return {ok:true,json:async()=>({access_token:'token'})};
    if(url.endsWith(':runReport'))return {ok:true,json:async()=>({rows:[]})};
    assert.equal(url,'https://analyticsdata.googleapis.com/v1alpha/properties/123:runFunnelReport');
    body=JSON.parse(options.body);
    return {ok:true,json:async()=>({funnelTable:{
      dimensionHeaders:[{name:'funnelStepName'}],metricHeaders:[{name:'activeUsers'}],
      metadata:{samplingMetadatas:sampled?[{}]:[]},
      rows:counts.map((n,i)=>({dimensionValues:[{value:(i+1)+'. '+body.funnel.steps[i].name}],metricValues:[{value:String(n)}]})).reverse()
    }})};
  };
  const run=()=>dashboard({},'nl.contentscale.site',30,env);
  const html=await run();
  assert.match(html,/Entry to customer · 4 \/ 100 \(4%\)/);
  assert.match(html,/Largest user drop · Entry → Enquiry/);
  assert.match(html.split('id="step-6"')[1],/href="#step-4".*Entry → Enquiry · 80 of 100 dropped/);
  assert.match(html,/id="step-4".*Entry to sale · GA4.*first-party tracking/i);
  assert.match(html,/Largest user drop · Entry → Enquiry.*80%/);
  counts=[100,60,40,10];
  const split=await run();
  assert.match(split,/Largest user drop · Entry → Enquiry/);
  assert.match(split,/Highest drop rate · Qualified → Customer.*30 of 40.*75%/);
  counts=[100,60,40,0];
  const zero=await run();
  assert.match(zero,/First zero.*Qualified → Customer.*close_convert_lead/);
  assert.doesNotMatch(zero,/Investigate first/);
  counts=[100,90,80,70];
  assert.match(await run(),/Tied.*Entry → Enquiry.*Enquiry → Qualified.*Qualified → Customer/);
  assert.equal(body.funnel.isOpenFunnel,false);
  assert.equal(body.dimensionFilter.filter.stringFilter.value,'nl.contentscale.site');
  assert.equal(body.dateRanges[0].startDate,'29daysAgo');
  assert.equal(body.funnel.steps[0].filterExpression.andGroup.expressions[1].funnelFieldFilter.stringFilter.value,'/advies');
  assert.equal(body.funnel.steps.at(-1).filterExpression.funnelEventFilter.eventName,'close_convert_lead');
  for(const values of [[100,10,15,4],[100,20],[0,0,0,0]]){
    counts=values;
    assert.doesNotMatch(await run(),/Largest user drop|NaN|Infinity/);
  }
  env.CS_CI_NL_GA4_FUNNEL='shop';
  counts=[100,85,80,25,10];
  assert.match(await run(),/Largest user drop · Cart → Checkout/);
  assert.equal(body.funnel.steps.at(-1).filterExpression.funnelEventFilter.eventName,'purchase');
  sampled=true;
  assert.match(await run(),/Sampled/);
  global.fetch=async url=>({ok:true,json:async()=>url.includes('oauth2')?{access_token:'token'}:url.endsWith(':runReport')?
    {rows:[{dimensionValues:[{value:'Organic Search'}],metricValues:[{value:'9'},{value:'4'},{value:'90'}]}]}:Promise.reject(Error('private'))});
  const failed=await run();
  assert.match(failed,/Organic Search/);
  assert.match(failed,/Journey unavailable/);
  assert.doesNotMatch(failed,/private/);
});

test('Tracking Health separates missing views, inconsistent steps, silence and unavailable counts',async()=>{
  const {reportWithHealth}=require('../src/site-conversions.cjs');
  const site='contentscale.site';
  let calls=0;
  const run=(data,on=true)=>reportWithHealth({query:async()=>{
    calls++;
    return {rows:data.map(([event,hits,page='contact',domain=site])=>({site:domain,page,event,hits}))};
  }},7,on,site);
  const result=await run([['start',2],['submit',3],['sent',1],['view',50,'home'],['view',5,'contact','nl.contentscale.site']]);
  assert.equal(calls,1);
  assert.match(result.health,/Contact.*no page views/i);
  assert.match(result.health,/2 → 3 → 1/);
  assert.match(result.html,/Incomplete sequence/);
  assert.match((await run([['view',5],['submit',2],['start',3]])).health,/no confirmations/i);
  assert.match((await run([['view',5]])).health,/no form events/i);
  assert.match((await run([])).health,/no data/i);
  assert.match((await run([],false)).health,/disabled/i);
  assert.match((await run([['view',5],['start',3],['submit',2],['sent',1]])).health,/no count anomalies/i);
  assert.match((await reportWithHealth({query:async()=>{throw Error()}},7,true,site)).health,/unavailable/i);
});

test('Traffic and Intent separates missing clicks from zero, computes query CTR and opens the correct audit',async()=>{
  const dashboard=require('../src/conversion-intelligence.cjs').report;
  const row=(query,impressions,clicks,intent='commercial',keyword=query)=>({
    url:origin+'/'+query+'?private=1',query,impressions,clicks,intent,keyword,imported_at:'2026-01-01'
  });
  const render=rows=>dashboard({query:async sql=>({rows:sql.includes('tracker_pages')?rows:[]})},
    'nl.contentscale.site',7,{CS_CI_NL_TRACKER_ID:'7'});
  const html=await render([row('unknown',900,''),row('quote',500,'0'),row('example',80,2),row('rare',20000,1)]);
  assert.match(html,/Check first.*500 impressions and no clicks/);
  assert.match(html,/2\.5%/);
  assert.match(html,/&#60;0\.01%/);
  assert.match(html,/compare options/i);
  assert.match(html,/meta description/i);
  assert.ok(html.includes('/owner/cro?site=nl.contentscale.site#landing='+encodeURIComponent(origin+'/quote')));
  assert.doesNotMatch(html,/private=1/);
  assert.doesNotMatch(await render([row('empty',0,0),row('missing',200,null)]),/Check first|<td>0%/);
  const mismatch=await render([row('learn',400,0,'commercial','quote')]);
  assert.match(mismatch,/different target keyword/i);
  assert.doesNotMatch(mismatch,/compare options/i);
});

test('Visitor Behaviour ranks affected sessions, preserves unknowns and avoids invented page attribution',async t=>{
  const dashboard=require('../src/conversion-intelligence.cjs').report;
  const original=global.fetch;
  t.after(()=>{global.fetch=original});
  const signal=(metricName,sessionsWithMetricCount,sessionsCount)=>({metricName,information:[{sessionsWithMetricCount,sessionsCount}]});
  let calls=0;
  const run=async data=>{
    global.fetch=async url=>{
      assert.match(url,/clarity.ms.*numOfDays=3/);
      return {ok:true,json:async()=>data};
    };
    return dashboard({},'nl.contentscale.site',30,{CS_CI_NL_CLARITY_TOKEN:'fixture-'+(++calls)});
  };
  const html=await run([signal('DeadClickCount','3','12'),signal('RageClickCount',5,12),
    signal('QuickBackClick',2),signal('ExcessiveScroll',40,12)]);
  assert.match(html,/Check first · RageClickCount.*5 of 12.*41.67%/);
  assert.match(html,/DeadClickCount.*25%.*clickable/i);
  assert.match(html,/QuickBackClick<\/td><td>2<\/td><td>—<\/td><td>—/);
  assert.doesNotMatch(html,/333.33%|NaN|Infinity/);
  assert.match(html,/sessions can overlap/i);
  assert.doesNotMatch(await run([signal('DeadClick',0,12)]),/Check first/);
  assert.match(await run([signal('DeadClick',0,0)]),/No sessions/i);
  assert.match(await run([signal('DeadClick','',10)]),/No usable/);
  assert.match(await run([signal('QuickBackClick',4,20),signal('ExcessiveScroll',4,20)]),/Check first · QuickBackClick and ExcessiveScroll/);
});

test('Recommendations use current evidence, isolate cached Clarity and prioritise verification',async t=>{
  const dashboard=require('../src/conversion-intelligence.cjs').report;
  const env={CS_CI_NL_TRACKER_ID:'7',CS_CI_NL_CLARITY_TOKEN:'rec-test'};
  const original=global.fetch,enabled=process.env.CS_SITE_CONVERSIONS;
  t.after(()=>{global.fetch=original;if(enabled===undefined)delete process.env.CS_SITE_CONVERSIONS;else process.env.CS_SITE_CONVERSIONS=enabled});
  process.env.CS_SITE_CONVERSIONS='true';
  let calls=0;
  global.fetch=async()=>{calls++;return {ok:true,json:async()=>[{metricName:'DeadClick',information:[{sessionsWithMetricCount:5,sessionsCount:40}]}]}};
  const pool={query:async sql=>({rows:sql.includes('tracker_pages')?
    [{query:'<test>',url:origin+'/page?secret',clicks:0,impressions:42}]:
    sql.includes('cs_site_counts')?[{site:'nl.contentscale.site',event:'submit',page:'contact',hits:3}]:[]})};
  const render=async(db,config)=> (await dashboard(db,'nl.contentscale.site',7,config)).split('id="step-6"')[1].split('<details>')[0];
  const html=await render(pool,env);
  assert.match(html,/href="#step-2".*Contact.*href="#step-3".*42.*href="#step-5".*DeadClick/);
  assert.match(html,/&#60;test&#62;/);
  assert.doesNotMatch(html,/secret|<test>/);
  const cached=await render({},env);
  assert.match(cached,/DeadClick/);
  assert.doesNotMatch(cached,/42 impressions|href="#step-2"/);
  assert.equal(calls,1);
  assert.match(await render({},{}),/No evidence-based priority/);
});

test('CRO snapshots require owner consent, encrypt text, expire and support revocation',async()=>{
  const app=express(), key='x'.repeat(32),exp=String(Date.now()+60000);
  const cookie='gf_admin='+exp+'.'+require('../src/owner-session.cjs').sign(key,exp);
  let row;
  const pool={query:async(sql,args)=>{
    if(sql.startsWith('INSERT INTO cs_cro_shares')){
      row={site:args[0],digest:args[1],payload:args[2],expires:new Date(Date.now()+3600000)};
      return {rows:[row]};
    }
    if(sql.startsWith('DELETE FROM cs_cro_shares WHERE site')&&row?.digest===args[1])row=null;
    if(sql.startsWith('SELECT')){
      assert.match(sql,/expires > now\(\)/);
      return {rows:row&&row.expires>Date.now()&&[row.site,row.digest].includes(args[0])?[row]:[]};
    }
    return {rows:[]};
  }};
  require('../src/owner-metrics.cjs').register(app,pool,key);
  const api='/api/owner/cro-share';
  const call=body=>request(app).post(api).set('Cookie',cookie).set('Sec-Fetch-Site','same-origin').set('X-CS-Share','1').send({site:'example.org',...body});
  await request(app).post(api).send({}).expect(404);
  await request(app).post(api).set('Cookie',cookie).send({}).expect(403);
  await call({op:'create',text:'name@example.org'}).expect(400);
  const made=(await call({op:'create',text:'Form starts 42'}).expect(200)).body;
  assert.doesNotMatch(JSON.stringify(row),/Form starts/);
  assert.match(made.path,/^\/cro-share\/[\da-f]{64}$/);
  const view=await request(app).get(made.path).expect(200);
  assert.match(view.headers['cache-control'],/no-store/);
  assert.match(view.headers['content-type'],/text\/plain/);
  assert.match(view.text,/Form starts 42/);
  const active=(await call({op:'status'})).body;
  assert.equal(active.digest,row.digest);
  assert.ok(!active.path&&!active.payload);
  row.expires=new Date(0);
  await request(app).get(made.path).expect(404);
  row.expires=new Date(Date.now()+60000);
  await call({op:'revoke',digest:active.digest}).expect(200);
  await request(app).get(made.path).expect(404);
});
