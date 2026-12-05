'use strict';
// Owner 2026-12-05 (PR 4): the test log. Two types only (incoming links, microsemantics). AI Overview baseline 14 days,
// follow-up 42 days, twice a week; failed checks separate; exact-page citations separate from same-site citations;
// frozen parts by visible content and link destinations; execution and outcome separate; owner only.
const test=require('node:test'),assert=require('node:assert/strict');
const express=require('express');
const request=require('supertest');
const R=require('../src/growth-tests/rules.cjs');
const {checkAiOverview}=require('../src/growth-tests/aio.cjs');
const {sign}=require('../src/owner-session.cjs');
const DAY=R.DAY;

const html=({title='Roof repair cost',h1='Roof repair cost',body='A roof repair costs between 300 and 900 euro for a small leak.',links=[]}={})=>
 `<!doctype html><html><head><title>${title}</title></head><body><nav><a href="/menu">Menu</a></nav><main><article><h1>${h1}</h1><p>${body}</p><p>More explanation about the work, the materials and the planning of a repair on a normal house.</p>${links.map(l=>`<p>See <a href="${l}">this page</a>.</p>`).join('')}</article></main></body></html>`;

test('fingerprint: visible content and link destinations only; attribute noise is no change',()=>{
 const a=R.fingerprint(html({links:['https://site.test/b']}),'https://site.test/a');
 const noise=R.fingerprint(html({links:['https://site.test/b?utm_source=x']}).replace('<p>','<p class="new">'),'https://site.test/a');
 assert.deepEqual(R.changedParts(a,noise,['title','h1','links','text']),[]);
 const moved=R.fingerprint(html({links:['https://site.test/c']}),'https://site.test/a');
 assert.deepEqual(R.changedParts(a,moved,['title','h1','links']),['links']);
 const retitled=R.fingerprint(html({title:'Other',links:['https://site.test/b']}),'https://site.test/a');
 assert.deepEqual(R.changedParts(a,retitled,['title','h1','links','text']),['title']);
});

test('citation: exact page and another page of the same site are separate; phases; core answer check',()=>{
 assert.deepEqual(R.citation(['https://www.site.test/a/','https://x.test/'],'https://site.test/a'),{cited_exact:true,cited_domain_other_page:false});
 assert.deepEqual(R.citation(['https://site.test/other'],'https://site.test/a'),{cited_exact:false,cited_domain_other_page:true});
 const s='2026-01-01T00:00:00Z',t=ms=>new Date(Date.parse(s)+ms).toISOString();
 assert.equal(R.phaseOf(t(13*DAY),{started_at:s}),'BASELINE');
 assert.equal(R.phaseOf(t(15*DAY),{started_at:s}),'GAP');
 assert.equal(R.phaseOf(t(20*DAY),{started_at:s,change_live_at:t(16*DAY)}),'FOLLOW_UP');
 assert.equal(R.phaseOf(t(59*DAY),{started_at:s,change_live_at:t(16*DAY)}),'GAP');
 const page=html({body:'A roof repair in Lodi costs 300 to 900 euro when the leak is smaller than one square metre.'});
 assert.deepEqual(R.coreAnswerLive(page,{before:'A roof repair costs between 300 and 900 euro for a small leak.',after:'A roof repair in Lodi costs 300 to 900 euro when the leak is smaller than one square metre.'}),{after_found:true,before_gone:true});
 assert.deepEqual(R.coreAnswerLive(html(),{before:'A roof repair costs between 300 and 900 euro for a small leak.',after:'new'}),{after_found:false,before_gone:false});
});

test('validation: one question per page, both groups, one site, sources for links, both core answers for microsemantics',()=>{
 const base={type:'INCOMING_LINKS',name:'T',country:'nl',language:'nl',device:'mobile'};
 const ok={...base,pages:[{url:'https://site.test/a',role:'TREATED',query:'q1',sources:['https://site.test/s']},{url:'https://site.test/b',role:'CONTROL',query:'q2'}]};
 assert.deepEqual(R.validateTest(ok),[]);
 assert.ok(R.validateTest({...ok,pages:[ok.pages[0],{...ok.pages[1],query:'Q1'}]}).some(x=>/one question belongs to one page/.test(x)));
 assert.ok(R.validateTest({...ok,pages:[ok.pages[0]]}).some(x=>/comparison page/.test(x)));
 assert.ok(R.validateTest({...ok,pages:[ok.pages[0],{...ok.pages[1],url:'https://other.test/b'}]}).some(x=>/same site/.test(x)));
 assert.ok(R.validateTest({...ok,pages:[{...ok.pages[0],sources:[]},ok.pages[1]]}).some(x=>/sources/.test(x)));
 assert.ok(R.validateTest({...ok,pages:[{...ok.pages[0],sources:['https://site.test/b']},ok.pages[1]]}).some(x=>/cannot be a linking page/.test(x)));
 const ms={...base,type:'MICROSEMANTICS',pages:[{url:'https://site.test/a',role:'TREATED',query:'q1',core_before:'x',core_after:'x'},ok.pages[1]]};
 assert.ok(R.validateTest(ms).some(x=>/core answers/.test(x)));
 assert.ok(R.validateTest({...base,type:'LAYOUT',pages:ok.pages}).includes('type'),'no layout/tab test');
});

test('outcome: undecided with a reason, running, and the association from both denominators',()=>{
 const live='2026-01-15T00:00:00Z',done=new Date(Date.parse(live)+43*DAY);
 const g=(valid,overviews,cited)=>({checks:valid+1,failed:1,valid,overviews,cited_exact:cited,cited_domain_other_page:0});
 const c=(tb,tf,cb,cf)=>({TREATED:{BASELINE:tb,FOLLOW_UP:tf},CONTROL:{BASELINE:cb,FOLLOW_UP:cf}});
 const exp={started_at:'2026-01-01T00:00:00Z',change_published_at:live,change_live_at:live};
 assert.match(R.outcome({...exp,change_live_at:null},c(),done).reason,/not been verified/);
 assert.equal(R.outcome(exp,c(),new Date(Date.parse(live)+DAY)).result,'RUNNING');
 assert.match(R.outcome({...exp,guard_broken:{url:'https://site.test/b',parts:['title']}},c(),done).reason,/title on https:\/\/site.test\/b/);
 assert.match(R.outcome(exp,c(g(7,7,0),g(8,8,0),g(8,8,0),g(8,8,0)),done).reason,/Too few valid checks: 7 for the test pages in the baseline/);
 assert.match(R.outcome(exp,c(g(8,2,0),g(8,8,0),g(8,8,0),g(8,8,0)),done).reason,/Too few AI Overviews/);
 const pos=R.outcome(exp,c(g(8,8,1),g(12,12,9),g(8,8,1),g(12,12,2)),done);
 assert.equal(pos.result,'POSITIVE_ASSOCIATION');assert.equal(pos.difference_in_citation_share,0.583);
 assert.equal(R.outcome(exp,c(g(8,8,2),g(12,12,3),g(8,8,2),g(12,12,3)),done).result,'NO_CLEAR_CHANGE');
 assert.equal(R.outcome(exp,c(g(8,8,6),g(12,12,1),g(8,8,2),g(12,12,3)),done).result,'NEGATIVE_ASSOCIATION');
 const counted=R.counts([{page_id:1,phase:'BASELINE',status:'FAILED'},{page_id:1,phase:'BASELINE',status:'OK',aio_present:false},
  {page_id:1,phase:'BASELINE',status:'OK',aio_present:true,cited_exact:false,cited_domain_other_page:true}],[{id:1,role:'TREATED'}]);
 assert.deepEqual(counted.TREATED.BASELINE,{checks:3,failed:1,valid:2,overviews:1,cited_exact:0,cited_domain_other_page:1});
});

test('AI Overview check: fixed country/language/device, follows the page token, a failure is FAILED (never "no AI Overview")',async()=>{
 const urls=[];
 const fetchImpl=async url=>{urls.push(new URL(url));const u=new URL(url);
  if(u.searchParams.get('engine')==='google')return {ok:true,json:async()=>({ai_overview:{page_token:'tok'}})};
  return {ok:true,json:async()=>({ai_overview:{references:[{link:'https://site.test/a'},{link:'https://x.test/'}]}})}};
 const r=await checkAiOverview({query:'roof repair cost',country:'nl',language:'nl',device:'mobile'},{env:{SERPAPI_COM_KEY:'k'},fetchImpl});
 assert.deepEqual(r,{status:'OK',aio_present:true,references:['https://site.test/a','https://x.test/']});
 assert.equal(urls[0].searchParams.get('gl'),'nl');assert.equal(urls[0].searchParams.get('device'),'mobile');assert.equal(urls[0].searchParams.get('no_cache'),'true');
 assert.equal(urls[1].searchParams.get('page_token'),'tok');
 assert.equal((await checkAiOverview({query:'q',country:'nl',language:'nl',device:'mobile'},{env:{}})).status,'FAILED');
 assert.equal((await checkAiOverview({query:'q',country:'nl',language:'nl',device:'mobile'},{env:{SERPAPI_COM_KEY:'k'},fetchImpl:async()=>({ok:false,status:500})})).status,'FAILED');
 assert.deepEqual(await checkAiOverview({query:'q',country:'nl',language:'nl',device:'mobile'},{env:{SERPAPI_COM_KEY:'k'},fetchImpl:async()=>({ok:true,json:async()=>({organic_results:[]})})}),{status:'OK',aio_present:false,references:[]});
});

// ---- End to end with Postgres: owner only, baseline, publish, verification, follow-up, outcome, frozen parts. ----
const DB=process.env.GROWTH_E2E_DATABASE_URL||'';
const KEY='growth-tests-secret-0123456789';
const cookie=()=>{const exp=Date.now()+3600000;return 'gf_admin='+exp+'.'+sign(KEY,String(exp))};

test('test log end to end (Postgres)',{skip:!DB&&'GROWTH_E2E_DATABASE_URL not set'},async t=>{
 const {Pool}=require('pg');const pool=new Pool({connectionString:DB});
 t.after(()=>pool.end());
 for(const x of ['growth_test_guards','growth_test_checks','growth_test_pages','growth_tests'])await pool.query('DROP TABLE IF EXISTS '+x);
 const {registerGrowthTests,ensure}=require('../src/growth-tests/routes.cjs');
 await ensure(pool);
 const start=Date.parse('2026-01-05T08:00:00Z');let clock=start;
 const pages={'https://site.test/a':html(),'https://site.test/a2':html({title:'Gutter cost',h1:'Gutter cost'}),'https://site.test/b':html({title:'Chimney cost',h1:'Chimney cost'}),
  'https://site.test/b2':html({title:'Skylight cost',h1:'Skylight cost'}),'https://site.test/s':html({title:'Blog',h1:'Blog'})};
 const readHtml=async url=>pages[url]?{status:200,final_url:url,html:pages[url],truncated:false}:{status:404,final_url:url,html:'',truncated:false};
 let live=false,calls=0;
 const aio=async({query})=>{calls++;
  if(calls%9===0)return {status:'FAILED',error:'timeout'};
  const own={'roof repair cost':'https://site.test/a','gutter cost':'https://site.test/a2','chimney cost':'https://site.test/b','skylight cost':'https://site.test/b2'}[query];
  const treated=/roof|gutter/.test(query);
  return {status:'OK',aio_present:true,references:['https://x.test/',(live&&treated)?own:'https://site.test/other']}};
 const app=express();app.use(express.json());
 const gscCalls=[];let gscLive='';
 const gscReader=async(property,pageUrl,opt)=>{gscCalls.push({property,pageUrl,...opt});return {clicks:opt.startDate<gscLive?3:7,impressions:100,position:8.24,topQueries:[]}};
 registerGrowthTests(app,pool,{adminKey:KEY,readHtml,aio,now:()=>new Date(clock),schedule:false,gscTokenProvider:async()=>'token',gscReader});

 await t.test('owner only',async()=>{
  await request(app).get('/api/owner/tests').expect(404);
  await request(app).post('/api/owner/tests').send({}).expect(404);
  const p=await request(app).get('/owner/tests').expect(302);assert.equal(p.headers.location,'/owner');
  await request(app).get('/owner/tests.js').expect(404);
  const ok=await request(app).get('/owner/tests').set('Cookie',cookie()).expect(200);
  assert.match(ok.text,/Test log/);assert.doesNotMatch(ok.text,/<script>/,'no inline script');
  const js=await request(app).get('/owner/tests.js').set('Cookie',cookie()).expect(200);
  assert.doesNotThrow(()=>new Function(js.text));
 });

 const body={type:'INCOMING_LINKS',name:'Links to cost pages',country:'nl',language:'nl',device:'mobile',pages:[
  {url:'https://site.test/a',role:'TREATED',query:'roof repair cost',sources:['https://site.test/s']},
  {url:'https://site.test/a2',role:'TREATED',query:'gutter cost',sources:['https://site.test/s']},
  {url:'https://site.test/b',role:'CONTROL',query:'chimney cost'},{url:'https://site.test/b2',role:'CONTROL',query:'skylight cost'}]};
 let id;
 await t.test('create: invalid is refused with the issues, an unreadable page is refused, a valid test stores fingerprints',async()=>{
  const bad=await request(app).post('/api/owner/tests').set('Cookie',cookie()).send({...body,pages:body.pages.slice(0,2)}).expect(400);
  assert.ok(bad.body.issues.some(x=>/comparison page/.test(x)));
  await request(app).post('/api/owner/tests').set('Cookie',cookie()).send({...body,pages:[...body.pages.slice(0,3),{url:'https://site.test/missing',role:'CONTROL',query:'x'}]}).expect(422);
  id=(await request(app).post('/api/owner/tests').set('Cookie',cookie()).send(body).expect(200)).body.id;
  const fp=(await pool.query('SELECT fingerprint FROM growth_test_pages WHERE test_id=$1 ORDER BY id',[id])).rows[0].fingerprint;
  assert.equal(fp.title,'Roof repair cost');
 });
 const run=async()=>(await request(app).post('/api/owner/tests/'+id+'/run').set('Cookie',cookie()).expect(200)).body;

 await t.test('baseline: twice a week per question, a second run the same day checks nothing',async()=>{
  for(let d=0;d<14;d+=3.5){clock=start+d*DAY;await run();
   const before=calls;clock+=3600000;await run();assert.equal(calls,before,'not due one hour later, not even a failed one');
   clock+=6*3600000;await run()}
  const s=(await request(app).get('/api/owner/tests/'+id).set('Cookie',cookie()).expect(200)).body;
  assert.equal(s.counts.TREATED.BASELINE.valid,8);assert.equal(s.counts.CONTROL.BASELINE.valid,8);
  assert.equal(s.counts.TREATED.BASELINE.failed+s.counts.CONTROL.BASELINE.failed,1,'failed checks counted separately');
  assert.equal(s.counts.TREATED.BASELINE.checks+s.counts.CONTROL.BASELINE.checks,17,'the failed check was retried');
  assert.equal(s.execution.state,'BASELINE_RUNNING');assert.equal(s.outcome.result,'UNDECIDED');
 });

 await t.test('published but the link is not there yet: not verified, the reason is shown; then verified once live',async()=>{
  clock=start+14*DAY;
  let s=(await request(app).post('/api/owner/tests/'+id+'/published').set('Cookie',cookie()).expect(200)).body;
  assert.equal(s.execution.state,'CHANGE_NOT_VERIFIED_YET');
  assert.ok(s.test.verification.detail.some(x=>/no link to https:\/\/site.test\/a yet/.test(x.issue)));
  pages['https://site.test/s']=html({title:'Blog',h1:'Blog',links:['https://site.test/a','https://site.test/a2']});live=true;
  clock=start+15*DAY;s=await run();
  assert.equal(s.execution.state,'CHANGE_VERIFIED');assert.equal(new Date(s.test.change_live_at).getTime(),clock);
 });

 await t.test('follow-up 42 days, then an outcome (association, with both denominators)',async()=>{
  const liveAt=start+15*DAY;
  for(let d=0;d<=42;d+=3.5){clock=liveAt+d*DAY;await run()}
  const s=(await request(app).get('/api/owner/tests/'+id).set('Cookie',cookie()).expect(200)).body;
  assert.equal(s.test.status,'DONE');
  assert.ok(s.counts.TREATED.FOLLOW_UP.valid>=8&&s.counts.CONTROL.FOLLOW_UP.valid>=8);
  assert.equal(s.counts.TREATED.FOLLOW_UP.cited_exact,s.counts.TREATED.FOLLOW_UP.overviews,'test pages cited after the change');
  assert.equal(s.counts.CONTROL.FOLLOW_UP.cited_exact,0);assert.equal(s.counts.CONTROL.FOLLOW_UP.cited_domain_other_page,s.counts.CONTROL.FOLLOW_UP.overviews,'same-site citations kept apart');
  assert.equal(s.outcome.result,'POSITIVE_ASSOCIATION');assert.match(s.outcome.reason,/test pages minus comparison pages/);
 });

 await t.test('Search Console: only after verification, only for a property of the site, 28-day windows kept apart',async()=>{
  await request(app).post('/api/owner/tests/'+id+'/gsc').set('Cookie',cookie()).expect(409);
  const bad=await request(app).post('/api/owner/tests').set('Cookie',cookie()).send({...body,name:'GSC',gsc_property:'sc-domain:other.test'}).expect(400);
  assert.ok(bad.body.issues.some(x=>/gsc_property/.test(x)));
  const id3=(await request(app).post('/api/owner/tests').set('Cookie',cookie()).send({...body,name:'GSC',gsc_property:'sc-domain:site.test'}).expect(200)).body.id;
  const liveAt=new Date(clock-40*DAY);gscLive=liveAt.toISOString().slice(0,10);
  await pool.query('UPDATE growth_tests SET change_published_at=$2,change_live_at=$2 WHERE id=$1',[id3,liveAt]);
  const s=(await request(app).post('/api/owner/tests/'+id3+'/gsc').set('Cookie',cookie()).expect(200)).body;
  const g=s.pages[0].gsc;
  assert.equal(g.before.page.clicks,3);assert.equal(g.after.page.clicks,7);assert.equal(g.after.page.position,8.2);
  assert.ok(gscCalls.every(c=>c.property==='sc-domain:site.test'));
 });

 await t.test('microsemantics: verified only when the new core answer is live and the old one gone; the new text is no guard break',async()=>{
  const before='A roof repair costs between 300 and 900 euro for a small leak.',after='A roof repair in Lodi costs 300 to 900 euro when the leak is smaller than one square metre.';
  const ms={...body,type:'MICROSEMANTICS',name:'Core answers',pages:[{url:'https://site.test/a',role:'TREATED',query:'roof repair cost',core_before:before,core_after:after},body.pages[2]]};
  const id4=(await request(app).post('/api/owner/tests').set('Cookie',cookie()).send(ms).expect(200)).body.id;
  let s=(await request(app).post('/api/owner/tests/'+id4+'/published').set('Cookie',cookie()).expect(200)).body;
  assert.deepEqual(s.test.verification.detail.map(x=>x.issue),['new core answer not found on the page','old core answer still on the page']);
  pages['https://site.test/a']=html({body:after});clock+=4*DAY;
  s=(await request(app).post('/api/owner/tests/'+id4+'/run').set('Cookie',cookie()).expect(200)).body;
  assert.equal(s.execution.state,'CHANGE_VERIFIED');
  pages['https://site.test/a']=html({body:after,links:['https://site.test/new']});clock+=4*DAY;
  s=(await request(app).post('/api/owner/tests/'+id4+'/run').set('Cookie',cookie()).expect(200)).body;
  assert.equal(s.execution.state,'FROZEN_PART_CHANGED');assert.deepEqual(s.execution.detail.parts,['links']);
 });

 await t.test('a frozen part that changes makes the outcome undecided, with the page and the part',async()=>{
  const id2=(await request(app).post('/api/owner/tests').set('Cookie',cookie()).send({...body,name:'Second'}).expect(200)).body.id;
  pages['https://site.test/b']=html({title:'Chimney cost 2027',h1:'Chimney cost'});clock+=4*DAY;
  const s=(await request(app).post('/api/owner/tests/'+id2+'/run').set('Cookie',cookie()).expect(200)).body;
  assert.equal(s.execution.state,'FROZEN_PART_CHANGED');
  assert.match(s.outcome.reason,/title on https:\/\/site.test\/b/);
 });
});
