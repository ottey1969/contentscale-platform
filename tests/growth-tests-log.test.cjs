'use strict';
// Owner 2026-12-05: the test log. Two types only (incoming links, microsemantics). AI Overview baseline 14 days,
// follow-up 42 days, twice a week in planned slots; failed checks separate; exact-page citations separate from same-site
// citations; frozen parts by visible content and links; execution and outcome separate; owner only.
// Repair after the Codex review (owner 2026-12-05): every bug below has its own reproduction first.
const test=require('node:test'),assert=require('node:assert/strict');
const express=require('express');
const request=require('supertest');
const R=require('../src/growth-tests/rules.cjs');
const {checkAiOverview}=require('../src/growth-tests/aio.cjs');
const {sign}=require('../src/owner-session.cjs');
const DAY=R.DAY;

const OLD='A roof repair costs between 300 and 900 euro for a small leak.';
const NEW='A roof repair in Lodi costs 300 to 900 euro when the leak is smaller than one square metre.';
const html=({title='Roof repair cost',h1='Roof repair cost',h1b='',body=OLD,links=[],anchor='this page'}={})=>
 `<!doctype html><html><head><title>${title}</title></head><body><nav><a href="/menu">Menu</a></nav><main><article><h1>${h1}</h1>${h1b?`<h1>${h1b}</h1>`:''}<p>${body}</p><p>More explanation about the work, the materials and the planning of a repair on a normal house.</p>${links.map(l=>`<p>See <a href="${l}">${anchor}</a>.</p>`).join('')}</article></main></body></html>`;

test('fingerprint: visible content only; destination, anchor and number of links count; every H1 counts',()=>{
 const a=R.fingerprint(html({links:['https://site.test/b']}),'https://site.test/a');
 const noise=R.fingerprint(html({links:['https://site.test/b?utm_source=x']}).replace('<p>','<p class="new">'),'https://site.test/a');
 assert.deepEqual(R.changedParts(a,noise,['title','h1','links','text']),[],'class names and tracking parameters are no change');
 assert.deepEqual(R.changedParts(a,R.fingerprint(html({links:['https://site.test/c']}),'https://site.test/a'),['title','h1','links']),['links']);
 assert.deepEqual(R.changedParts(a,R.fingerprint(html({title:'Other',links:['https://site.test/b']}),'https://site.test/a'),['title','h1','links','text']),['title']);
 // Codex: a changed anchor or an extra link to the same destination went unnoticed (unique destinations only).
 assert.ok(R.changedParts(a,R.fingerprint(html({links:['https://site.test/b'],anchor:'roof prices'}),'https://site.test/a'),['links']).includes('links'));
 assert.ok(R.changedParts(a,R.fingerprint(html({links:['https://site.test/b','https://site.test/b']}),'https://site.test/a'),['links']).includes('links'));
 // Codex: only the first H1 was compared.
 assert.deepEqual(R.changedParts(R.fingerprint(html({h1b:'One'}),'https://site.test/a'),R.fingerprint(html({h1b:'Two'}),'https://site.test/a'),['h1']),['h1']);
 // Microsemantics: the text outside the agreed answer is compared; the answer itself may change.
 const page={role:'TREATED',url:'https://site.test/a',core_before:OLD,core_after:NEW};
 const before=R.guardPrint(html(),page,'MICROSEMANTICS'),after=R.guardPrint(html({body:NEW}),page,'MICROSEMANTICS');
 assert.deepEqual(R.changedParts(before,after,R.FROZEN.MICROSEMANTICS.TREATED),[]);
 const elsewhere=R.guardPrint(html({body:NEW+' Extra sentence.'}),page,'MICROSEMANTICS');
 assert.deepEqual(R.changedParts(before,elsewhere,R.FROZEN.MICROSEMANTICS.TREATED),['outside']);
 assert.deepEqual(R.coreAnswerState(html({body:NEW}),{before:OLD,after:NEW}),{after_found:true,before_found:false});
 assert.deepEqual(R.coreAnswerState(html(),{before:OLD,after:NEW}),{after_found:false,before_found:true});
});

test('citation: exact page, another page of the site and the site at all are independent (Codex: else-if lost one)',()=>{
 assert.deepEqual(R.citation(['https://www.site.test/a/','https://x.test/'],'https://site.test/a'),{cited_exact:true,cited_domain_other_page:false,cited_site:true});
 assert.deepEqual(R.citation(['https://site.test/other'],'https://site.test/a'),{cited_exact:false,cited_domain_other_page:true,cited_site:true});
 assert.deepEqual(R.citation(['https://site.test/a','https://site.test/other'],'https://site.test/a'),{cited_exact:true,cited_domain_other_page:true,cited_site:true});
 const exp={started_at:'2026-01-01T00:00:00Z'};
 const c=R.counts([{page_id:1,phase:'BASELINE',slot:0,attempt:1,status:'OK',aio_present:true,aio_state:'AIO_WITH_SOURCES',cited_exact:true,cited_domain_other_page:true,cited_site:true}],
  [{id:1,role:'TREATED',query:'q',url:'https://site.test/a'}],exp,Date.parse(exp.started_at)+DAY);
 assert.equal(c.TREATED.BASELINE.cited_exact,1);assert.equal(c.TREATED.BASELINE.cited_domain_other_page,1,'both are counted');
});

test('slots: a retried check counts once, failed attempts stay visible, sources unknown are no citation and no zero',()=>{
 const exp={started_at:'2026-01-01T00:00:00Z'},s=Date.parse(exp.started_at);
 const pages=[{id:1,role:'TREATED',query:'q',url:'https://site.test/a'}];
 const c=R.counts([{page_id:1,phase:'BASELINE',slot:0,attempt:1,status:'FAILED'},
  {page_id:1,phase:'BASELINE',slot:0,attempt:2,status:'OK',aio_present:true,aio_state:'AIO_WITH_SOURCES',cited_exact:true},
  {page_id:1,phase:'BASELINE',slot:1,attempt:1,status:'OK',aio_present:true,aio_state:'AIO_SOURCES_UNKNOWN'},
  {page_id:1,phase:'BASELINE',slot:2,attempt:1,status:'OK',aio_present:false,aio_state:'NO_AIO'},
  {page_id:1,phase:'BASELINE',slot:3,attempt:1,status:'PENDING'}],pages,exp,s+13*DAY).TREATED.BASELINE;
 assert.deepEqual(c,{planned:4,done:3,valid:3,failed:0,failed_attempts:1,in_top10:0,missed:1,overviews:2,sources_unknown:1,known:2,cited_exact:1,cited_domain_other_page:0,cited_site:0});
});

test('phases: the baseline closes at the earliest known change; nothing is measured between publication and verification',()=>{
 const s='2026-01-01T00:00:00Z',S=Date.parse(s),at=d=>new Date(S+d*DAY).toISOString();
 assert.deepEqual(R.slotAt(S+3.6*DAY,{started_at:s}),{phase:'BASELINE',slot:1});
 assert.deepEqual(R.slotAt(S+15*DAY,{started_at:s}),{phase:'WAITING'});
 // Codex: publishing on day 5 kept measuring "baseline" until day 14.
 assert.deepEqual(R.slotAt(S+6*DAY,{started_at:s,change_published_at:at(5)}),{phase:'PENDING'});
 assert.equal(R.windows({started_at:s,change_published_at:at(5)}).baseline.days,5);
 assert.deepEqual(R.slotAt(S+6*DAY,{started_at:s,early_change:{at:at(4)}}),{phase:'WAITING'});
 assert.deepEqual(R.slotAt(S+20*DAY,{started_at:s,change_published_at:at(15),change_live_at:at(16)}),{phase:'FOLLOW_UP',slot:1});
 assert.deepEqual(R.slotAt(S+59*DAY,{started_at:s,change_published_at:at(15),change_live_at:at(16)}),{phase:'DONE'});
});

test('validation: one question per page, both groups, one site, sources for links, two different core answers',()=>{
 const base={type:'INCOMING_LINKS',name:'T',country:'nl',language:'nl',device:'mobile'};
 const ok={...base,pages:[{url:'https://site.test/a',role:'TREATED',query:'q1',sources:['https://site.test/s']},{url:'https://site.test/b',role:'CONTROL',query:'q2'}]};
 assert.deepEqual(R.validateTest(ok),[]);
 assert.ok(R.validateTest({...ok,pages:[ok.pages[0],{...ok.pages[1],query:'Q1'}]}).some(x=>/one question belongs to one page/.test(x)));
 assert.ok(R.validateTest({...ok,pages:[ok.pages[0]]}).some(x=>/comparison page/.test(x)));
 assert.ok(R.validateTest({...ok,pages:[ok.pages[0],{...ok.pages[1],url:'https://other.test/b'}]}).some(x=>/same site/.test(x)));
 assert.ok(R.validateTest({...ok,pages:[{...ok.pages[0],sources:[]},ok.pages[1]]}).some(x=>/sources/.test(x)));
 assert.ok(R.validateTest({...ok,pages:[{...ok.pages[0],sources:['https://site.test/b']},ok.pages[1]]}).some(x=>/cannot be a linking page/.test(x)));
 const ms=(b,a)=>({...base,type:'MICROSEMANTICS',pages:[{url:'https://site.test/a',role:'TREATED',query:'q1',core_before:b,core_after:a},ok.pages[1]]});
 assert.ok(R.validateTest(ms('x','x')).some(x=>/core answers/.test(x)));
 assert.ok(R.validateTest(ms(OLD,OLD+' In Lodi.')).some(x=>/neither inside the other/.test(x)),'the old answer inside the new one can never be "gone"');
 assert.ok(R.validateTest({...base,type:'LAYOUT',pages:ok.pages}).includes('type'),'no layout/tab test');
});

test('outcome: undecided with a concrete reason; per question with equal weight; not dependent on one question',()=>{
 const s='2026-01-01T00:00:00Z',S=Date.parse(s),at=d=>new Date(S+d*DAY).toISOString();
 const exp={started_at:s,change_published_at:at(14),change_live_at:at(14)};
 const done=new Date(S+57*DAY);
 const cell=(planned,known,cited)=>({planned,done:known,valid:known,failed:0,failed_attempts:0,missed:planned-known,overviews:known,sources_unknown:0,known,cited_exact:cited,cited_domain_other_page:0,cited_site:cited});
 const q=(id,role,b,f)=>({page_id:id,role,query:'q'+id,url:'https://site.test/'+id,BASELINE:cell(4,...b),FOLLOW_UP:cell(12,...f)});
 const c=qs=>({questions:qs});
 const cov=ids=>Object.fromEntries(ids.map(i=>[i,{BASELINE:{planned:4,read:4,share:1},FOLLOW_UP:{planned:12,read:12,share:1}}]));
 const good=[q(1,'TREATED',[4,0],[12,9]),q(2,'TREATED',[4,1],[12,10]),q(3,'CONTROL',[4,0],[12,1]),q(4,'CONTROL',[4,1],[12,2])];
 assert.match(R.outcome({...exp,change_live_at:null},c(good),cov([1,2,3,4]),done).reason,/not been verified/);
 assert.equal(R.outcome(exp,c(good),cov([1,2,3,4]),new Date(S+20*DAY)).result,'RUNNING');
 assert.match(R.outcome({...exp,guard_broken:{url:'https://site.test/b',parts:['title']}},c(good),cov([1,2,3,4]),done).reason,/title on https:\/\/site.test\/b/);
 // Codex: a change published before day 14 still gave a positive or negative outcome.
 assert.match(R.outcome({...exp,change_published_at:at(5),change_live_at:at(5)},c(good),cov([1,2,3,4]),new Date(S+48*DAY)).reason,/baseline lasted 5 days/);
 assert.match(R.outcome({...exp,early_change:{url:'https://site.test/s',what:'a link to https://site.test/1',at:at(3)}},c(good),cov([1,2,3,4]),done).reason,/already on the page before/);
 assert.match(R.outcome({...exp,change_reverted:{url:'https://site.test/s',what:'the link to https://site.test/1 is gone',at:at(30)}},c(good),cov([1,2,3,4]),done).reason,/removed again/);
 // Codex: an unreadable guard did not change the outcome.
 const thin=cov([1,2,3,4]);thin[3].FOLLOW_UP={planned:12,read:8,share:8/12};
 assert.match(R.outcome(exp,c(good),thin,done).reason,/read in only 8 of 12 slots of the follow-up/);
 assert.match(R.outcome(exp,c([q(1,'TREATED',[2,0],[12,9]),...good.slice(1)]),cov([1,2,3,4]),done).reason,/Too few usable checks for “q1”: 2 of 4/);
 const pos=R.outcome(exp,c(good),cov([1,2,3,4]),done);
 assert.equal(pos.result,'POSITIVE_ASSOCIATION');assert.equal(pos.difference_in_citation_share,0.667,'(0.75+0.583)/2 minus (0.083-0.083)/2');
 // Codex: with few AI Overviews one citation moved the result; now one question carrying the whole effect is undecided.
 const one=[q(1,'TREATED',[4,0],[12,12]),q(2,'TREATED',[4,0],[12,0]),q(5,'TREATED',[4,0],[12,0]),q(3,'CONTROL',[4,0],[12,0]),q(4,'CONTROL',[4,0],[12,0])];
 assert.match(R.outcome(exp,c(one),cov([1,2,3,4,5]),done).reason,/depends on one question: without “q1”/);
 const flat=[q(1,'TREATED',[4,1],[12,3]),q(2,'TREATED',[4,1],[12,3]),q(3,'CONTROL',[4,1],[12,3]),q(4,'CONTROL',[4,1],[12,3])];
 assert.equal(R.outcome(exp,c(flat),cov([1,2,3,4]),done).result,'NO_CLEAR_CHANGE');
 const neg=[q(1,'TREATED',[4,3],[12,0]),q(2,'TREATED',[4,3],[12,1]),q(3,'CONTROL',[4,1],[12,3]),q(4,'CONTROL',[4,1],[12,3])];
 assert.equal(R.outcome(exp,c(neg),cov([1,2,3,4]),done).result,'NEGATIVE_ASSOCIATION');
});

test('both devices: each device its own outcome; the overall result only when both agree',()=>{
 assert.deepEqual(R.devicesOf({device:'both'}),['mobile','desktop']);assert.deepEqual(R.devicesOf({device:'mobile'}),['mobile']);
 const base={type:'INCOMING_LINKS',name:'T',country:'nl',language:'nl',pages:[{url:'https://site.test/a',role:'TREATED',query:'q1',sources:['https://site.test/s']},{url:'https://site.test/b',role:'CONTROL',query:'q2'}]};
 assert.deepEqual(R.validateTest({...base,device:'both'}),[]);assert.ok(R.validateTest({...base,device:'tablet'}).includes('device'));
 const o=(result,reason='r')=>({result,reason});
 assert.equal(R.combinedOutcome([{device:'mobile',outcome:o('POSITIVE_ASSOCIATION','x')}]).result,'POSITIVE_ASSOCIATION');
 const same=R.combinedOutcome([{device:'mobile',outcome:o('POSITIVE_ASSOCIATION','x')},{device:'desktop',outcome:o('POSITIVE_ASSOCIATION','x')}]);
 assert.equal(same.result,'POSITIVE_ASSOCIATION');assert.match(same.reason,/^Same result on mobile and desktop/);
 const diff=R.combinedOutcome([{device:'mobile',outcome:o('POSITIVE_ASSOCIATION')},{device:'desktop',outcome:o('NO_CLEAR_CHANGE')}]);
 assert.equal(diff.result,'UNDECIDED');assert.equal(diff.reason,'Mobile and desktop differ: mobile positive association, desktop no clear change');
 assert.equal(R.combinedOutcome([{device:'mobile',outcome:o('RUNNING')},{device:'desktop',outcome:o('UNDECIDED')}]).result,'RUNNING');
});

test('AI Overview check: four states kept apart; a provider error or a failed token is never "AI Overview with 0 citations"',async()=>{
 const q={query:'roof repair cost',country:'nl',language:'nl',device:'mobile'},env={SERPAPI_COM_KEY:'k'};
 const meta={search_metadata:{id:'s1',status:'Success'},search_parameters:{gl:'nl',hl:'nl',device:'mobile'}};
 const urls=[];
 const twoStep=second=>async url=>{urls.push(new URL(url));const u=new URL(url);
  if(u.searchParams.get('engine')==='google')return {ok:true,json:async()=>({...meta,ai_overview:{page_token:'tok'}})};
  if(second instanceof Error)throw second;return {ok:true,json:async()=>second}};
 const r=await checkAiOverview(q,{env,fetchImpl:twoStep({ai_overview:{references:[{link:'https://site.test/a'},{link:'https://x.test/'}]}})});
 assert.equal(r.status,'OK');assert.equal(r.aio_state,'AIO_WITH_SOURCES');assert.deepEqual(r.references,['https://site.test/a','https://x.test/']);
 assert.equal(r.token_status,'OK');assert.equal(r.provider.id,'s1');
 assert.equal(urls[0].searchParams.get('gl'),'nl');assert.equal(urls[0].searchParams.get('device'),'mobile');assert.equal(urls[0].searchParams.get('no_cache'),'true');
 assert.equal(urls[1].searchParams.get('page_token'),'tok');
 // Codex: a token answer without an AI Overview fell back to the token object and counted as an AI Overview with 0 citations.
 assert.equal((await checkAiOverview(q,{env,fetchImpl:twoStep({search_metadata:{status:'Success'}})})).aio_state,'AIO_SOURCES_UNKNOWN');
 assert.equal((await checkAiOverview(q,{env,fetchImpl:twoStep(new Error('timeout'))})).aio_state,'AIO_SOURCES_UNKNOWN');
 assert.equal((await checkAiOverview(q,{env,fetchImpl:twoStep({error:'Invalid token'})})).aio_state,'AIO_SOURCES_UNKNOWN');
 // Codex: a top-level provider error or a non-success status was read as a valid page without an AI Overview.
 const one=body=>async()=>({ok:true,json:async()=>body});
 assert.equal((await checkAiOverview(q,{env,fetchImpl:one({error:'Your account has run out of searches.'})})).status,'FAILED');
 assert.equal((await checkAiOverview(q,{env,fetchImpl:one({search_metadata:{status:'Error'}})})).status,'FAILED');
 assert.equal((await checkAiOverview(q,{env,fetchImpl:one({error:"Google hasn't returned any results for this query."})})).aio_state,'NO_AIO');
 assert.equal((await checkAiOverview(q,{env,fetchImpl:one({...meta,organic_results:[]})})).aio_state,'NO_AIO');
 assert.equal((await checkAiOverview(q,{env,fetchImpl:one({...meta,ai_overview:{error:'Failed'}})})).aio_state,'AIO_SOURCES_UNKNOWN');
 assert.equal((await checkAiOverview(q,{env:{}})).status,'FAILED');
 assert.equal((await checkAiOverview(q,{env,fetchImpl:async()=>({ok:false,status:500})})).status,'FAILED');
 const many=Array.from({length:60},(_,i)=>({link:'https://x.test/'+i}));
 assert.equal((await checkAiOverview(q,{env,fetchImpl:one({...meta,ai_overview:{references:many}})})).references.length,60,'no cut at 40');
});

// ---- End to end with Postgres: owner only, starting situation, slots, publication, verification, follow-up. ----
const DB=process.env.GROWTH_E2E_DATABASE_URL||'';
const KEY='growth-tests-secret-0123456789';
const cookie=()=>{const exp=Date.now()+3600000;return 'gf_admin='+exp+'.'+sign(KEY,String(exp))};

test('test log end to end (Postgres)',{skip:!DB&&'GROWTH_E2E_DATABASE_URL not set'},async t=>{
 const {Pool}=require('pg');const pool=new Pool({connectionString:DB});
 t.after(()=>pool.end());
 for(const x of ['growth_test_guards','growth_test_checks','growth_test_pages','growth_tests'])await pool.query('DROP TABLE IF EXISTS '+x);
 const {registerGrowthTests,ensure,runTest}=require('../src/growth-tests/routes.cjs');
 await ensure(pool);await ensure(pool);
 const start=Date.parse('2026-01-05T08:00:00Z');let clock=start;
 const pages={'https://site.test/a':html(),'https://site.test/a2':html({title:'Gutter cost',h1:'Gutter cost'}),'https://site.test/b':html({title:'Chimney cost',h1:'Chimney cost'}),
  'https://site.test/b2':html({title:'Skylight cost',h1:'Skylight cost'}),'https://site.test/s':html({title:'Blog',h1:'Blog'}),
  'https://site.test/old':html({title:'Old',h1:'Old',links:['https://site.test/a']})};
 const readHtml=async url=>pages[url]?{status:200,final_url:url,html:pages[url],truncated:false}:{status:404,final_url:url,html:'',truncated:false};
 let live=false,calls=0,failNext=0;
 const own={'roof repair cost':'https://site.test/a','gutter cost':'https://site.test/a2','chimney cost':'https://site.test/b','skylight cost':'https://site.test/b2'};
 const aio=async({query})=>{calls++;
  if(failNext>0){failNext--;return {status:'FAILED',error:'timeout'}}
  const treated=/roof|gutter/.test(query);
  return {status:'OK',aio_present:true,aio_state:'AIO_WITH_SOURCES',references:['https://x.test/',(live&&treated)?own[query]:'https://site.test/other'],provider:{id:'p'}}};
 const gscCalls=[];let gscLive='';
 const gscReader=async(property,pageUrl,opt)=>{gscCalls.push({property,pageUrl,...opt});return {clicks:opt.startDate<gscLive?3:7,impressions:100,position:8.24,topQueries:[]}};
 const app=express();app.use(express.json());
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
 const create=b=>request(app).post('/api/owner/tests').set('Cookie',cookie()).send(b);
 let id;
 await t.test('create: the starting situation is checked (Codex: an existing link was verified as a new change)',async()=>{
  assert.ok((await create({...body,pages:body.pages.slice(0,2)}).expect(400)).body.issues.some(x=>/comparison page/.test(x)));
  await create({...body,pages:[...body.pages.slice(0,3),{url:'https://site.test/missing',role:'CONTROL',query:'x'}]}).expect(422);
  const linked=await create({...body,pages:[{...body.pages[0],sources:['https://site.test/old']},...body.pages.slice(1)]}).expect(400);
  assert.match(linked.body.issues.join(' '),/site.test\/old already links to https:\/\/site.test\/a/);
  assert.equal((await pool.query('SELECT COUNT(*)::int AS n FROM growth_tests')).rows[0].n,0,'nothing stored for a refused test');
  id=(await create(body).expect(200)).body.id;
  const rows=(await pool.query('SELECT fingerprint,baseline FROM growth_test_pages WHERE test_id=$1 ORDER BY id',[id])).rows;
  assert.equal(rows[0].fingerprint.title,'Roof repair cost');assert.deepEqual(rows[0].baseline.sources,{'https://site.test/s':false});
 });
 // Each scenario below starts from an empty register: a page is never in two running tests and never gets the same type twice.
 const reset=async()=>{for(const x of ['growth_test_guards','growth_test_checks','growth_test_pages','growth_tests'])await pool.query('DELETE FROM '+x)};
 const run=async(testId=id)=>(await request(app).post('/api/owner/tests/'+testId+'/run').set('Cookie',cookie()).expect(200)).body;
 const get=async(testId=id)=>(await request(app).get('/api/owner/tests/'+testId).set('Cookie',cookie()).expect(200)).body;

 await t.test('runs at the same time never measure a slot twice (Codex: timer and buttons could double-count)',async()=>{
  const row=(await pool.query('SELECT * FROM growth_tests WHERE id=$1',[id])).rows[0];
  const slow=async q=>{await new Promise(r=>setTimeout(r,60));return aio(q)};
  await Promise.all([runTest(pool,row,{now:new Date(clock),readHtml,aio:slow}),runTest(pool,row,{now:new Date(clock),readHtml,aio:slow}),run()]);
  const n=(await pool.query('SELECT page_id,slot,COUNT(*)::int AS n FROM growth_test_checks WHERE test_id=$1 GROUP BY 1,2',[id])).rows;
  assert.equal(n.length,4);assert.ok(n.every(x=>x.n===1),'one check per page in slot 0');
  assert.equal((await pool.query('SELECT COUNT(*)::int AS n FROM growth_test_guards WHERE test_id=$1',[id])).rows[0].n,4,'one guard reading per page in slot 0');
 });

 await t.test('baseline: a failed check is retried inside its slot and counted once; nothing extra within a slot',async()=>{
  clock=start+3.5*DAY;failNext=1;await run();
  const before=calls;clock+=3600000;await run();assert.equal(calls,before,'no retry within 6 hours');
  clock+=6*3600000;await run();assert.equal(calls,before+1,'the failed check is retried once');
  for(const d of [7,10.5]){clock=start+d*DAY;await run();clock+=3600000;await run()}
  const s=await get();
  const tb=s.counts.TREATED.BASELINE,cb=s.counts.CONTROL.BASELINE;
  assert.deepEqual([tb.planned,tb.done,tb.valid,tb.failed,tb.missed,cb.valid],[8,8,8,0,0,8],'2 questions x 4 slots');
  assert.equal(tb.failed_attempts+cb.failed_attempts,1,'the failed attempt stays visible');
  assert.equal(s.execution.state,'BASELINE_RUNNING');assert.equal(s.test.baseline_ends_at,new Date(start+14*DAY).toISOString());
  clock=start+14*DAY;await run();
  const after=await get();
  assert.equal(after.execution.state,'READY_FOR_CHANGE');assert.equal(after.counts.TREATED.BASELINE.done,8,'no checks after the baseline');
 });

 await t.test('published but the link is not there yet: not verified, reason shown; then verified once and never redated',async()=>{
  clock=start+14.2*DAY;
  let s=(await request(app).post('/api/owner/tests/'+id+'/published').set('Cookie',cookie()).expect(200)).body;
  assert.equal(s.execution.state,'CHANGE_NOT_VERIFIED_YET');
  assert.ok(s.test.verification.detail.some(x=>/no link to https:\/\/site.test\/a yet/.test(x.issue)));
  pages['https://site.test/s']=html({title:'Blog',h1:'Blog',links:['https://site.test/a','https://site.test/a2']});live=true;
  clock=start+15*DAY;s=await run();
  assert.equal(s.execution.state,'CHANGE_VERIFIED');assert.equal(new Date(s.test.change_live_at).getTime(),clock);
  clock+=DAY;await request(app).post('/api/owner/tests/'+id+'/published').set('Cookie',cookie()).expect(200);
  s=await get();
  assert.equal(new Date(s.test.change_live_at).getTime(),start+15*DAY,'the first verification is kept');
 });

 await t.test('follow-up 42 days, then an outcome per question with equal weight',async()=>{
  const liveAt=start+15*DAY;
  for(let d=0;d<42;d+=3.5){clock=liveAt+d*DAY+3600000;await run()}
  clock=liveAt+42*DAY;await run();
  const s=await get();
  assert.equal(s.test.status,'DONE');
  assert.equal(s.counts.TREATED.FOLLOW_UP.planned,24,'2 questions x 12 slots');assert.equal(s.counts.TREATED.FOLLOW_UP.valid,24);
  assert.equal(s.counts.TREATED.FOLLOW_UP.cited_exact,24,'test pages cited after the change');
  assert.equal(s.counts.CONTROL.FOLLOW_UP.cited_exact,0);assert.equal(s.counts.CONTROL.FOLLOW_UP.cited_domain_other_page,24,'same-site citations kept apart');
  assert.equal(s.counts.questions.length,4);
  assert.equal(s.outcome.result,'POSITIVE_ASSOCIATION');assert.match(s.outcome.reason,/question by question with equal weight/);
 });

 await t.test('a link that disappears during the follow-up makes the outcome undecided (Codex: only checked once)',async()=>{
  await reset();
  pages['https://site.test/s']=html({title:'Blog',h1:'Blog'});live=false;
  const id2=(await create({...body,name:'Reverted'}).expect(200)).body.id;
  const base=clock;
  await pool.query('UPDATE growth_tests SET started_at=$2 WHERE id=$1',[id2,new Date(base-15*DAY)]);
  pages['https://site.test/s']=html({title:'Blog',h1:'Blog',links:['https://site.test/a','https://site.test/a2']});
  await request(app).post('/api/owner/tests/'+id2+'/published').set('Cookie',cookie()).expect(200);
  pages['https://site.test/s']=html({title:'Blog',h1:'Blog',links:['https://site.test/a2']});
  clock=base+4*DAY;const s=await run(id2);
  assert.equal(s.execution.state,'CHANGE_REVERTED');assert.match(s.outcome.reason,/removed again during the follow-up: the link to https:\/\/site.test\/a is gone/);
 });

 await t.test('a link placed during the baseline closes it and makes the outcome undecided',async()=>{
  await reset();
  pages['https://site.test/s']=html({title:'Blog',h1:'Blog'});
  const id3=(await create({...body,name:'Early'}).expect(200)).body.id;
  pages['https://site.test/s']=html({title:'Blog',h1:'Blog',links:['https://site.test/a']});
  clock+=3.6*DAY;let s=await run(id3);
  assert.equal(s.execution.state,'CHANGED_BEFORE_PUBLICATION');assert.match(s.outcome.reason,/already on the page before it was reported/);
  const n=(await pool.query('SELECT COUNT(*)::int AS n FROM growth_test_checks WHERE test_id=$1',[id3])).rows[0].n;
  clock+=3.6*DAY;s=await run(id3);
  assert.equal((await pool.query('SELECT COUNT(*)::int AS n FROM growth_test_checks WHERE test_id=$1',[id3])).rows[0].n,n,'no more measurements after the early change');
 });

 await t.test('Search Console: only after verification, only for a property of the site, page and question apart',async()=>{
  await reset();
  pages['https://site.test/s']=html({title:'Blog',h1:'Blog'});
  const fresh=(await create({...body,name:'Not live'}).expect(200)).body.id;
  await request(app).post('/api/owner/tests/'+fresh+'/gsc').set('Cookie',cookie()).expect(409);
  const bad=await create({...body,name:'GSC',gsc_property:'sc-domain:other.test'}).expect(400);
  assert.ok(bad.body.issues.some(x=>/gsc_property/.test(x)));
  await reset();
  const id4=(await create({...body,name:'GSC',gsc_property:'sc-domain:site.test'}).expect(200)).body.id;
  const liveAt=new Date(clock-40*DAY);gscLive=liveAt.toISOString().slice(0,10);
  await pool.query('UPDATE growth_tests SET change_published_at=$2,change_live_at=$2 WHERE id=$1',[id4,liveAt]);
  const s=(await request(app).post('/api/owner/tests/'+id4+'/gsc').set('Cookie',cookie()).expect(200)).body;
  const g=s.pages[0].gsc;
  assert.equal(g.before.page.clicks,3);assert.equal(g.after.page.clicks,7);assert.equal(g.after.page.position,8.2);assert.equal(g.after.query,null,'no question row is unknown');
  assert.ok(gscCalls.every(c=>c.property==='sc-domain:site.test'));
 });

 await t.test('microsemantics: starting situation checked; verified only with the new answer live; the rest of the text is frozen',async()=>{
  await reset();
  pages['https://site.test/a']=html();
  const ms={...body,type:'MICROSEMANTICS',name:'Core answers',pages:[{url:'https://site.test/a',role:'TREATED',query:'roof repair cost',core_before:OLD,core_after:NEW},body.pages[2]]};
  const missing=await create({...ms,pages:[{...ms.pages[0],core_before:'A sentence that is not on the page at all.'},ms.pages[1]]}).expect(400);
  assert.match(missing.body.issues.join(' '),/current core answer was not found/);
  pages['https://site.test/a']=html({body:OLD+' '+NEW});
  assert.match((await create(ms).expect(400)).body.issues.join(' '),/new core answer is already on/);
  pages['https://site.test/a']=html();
  const id5=(await create(ms).expect(200)).body.id;
  await pool.query('UPDATE growth_tests SET started_at=$2 WHERE id=$1',[id5,new Date(clock-15*DAY)]);
  let s=(await request(app).post('/api/owner/tests/'+id5+'/published').set('Cookie',cookie()).expect(200)).body;
  assert.deepEqual(s.test.verification.detail.map(x=>x.issue),['new core answer not found on the page','old core answer still on the page']);
  pages['https://site.test/a']=html({body:NEW});clock+=4*DAY;
  s=await run(id5);
  assert.equal(s.execution.state,'CHANGE_VERIFIED');
  pages['https://site.test/a']=html({body:NEW+' A sentence nobody agreed on.'});clock+=4*DAY;
  s=await run(id5);
  assert.equal(s.execution.state,'FROZEN_PART_CHANGED');assert.deepEqual(s.execution.detail.parts,['outside']);
 });

 await t.test('both devices: every slot is checked on mobile and on desktop, each counted on its own',async()=>{
  await reset();pages['https://site.test/a']=html();pages['https://site.test/b']=html({title:'Chimney cost',h1:'Chimney cost'});pages['https://site.test/s']=html({title:'Blog',h1:'Blog'});
  const seen=[];const app2=express();app2.use(express.json());
  registerGrowthTests(app2,pool,{adminKey:KEY,readHtml,aio:async q=>{seen.push(q.device);return aio(q)},now:()=>new Date(clock),schedule:false});
  const idb=(await request(app2).post('/api/owner/tests').set('Cookie',cookie()).send({...body,name:'Both',device:'both'}).expect(200)).body.id;
  await request(app2).post('/api/owner/tests/'+idb+'/run').set('Cookie',cookie()).expect(200);
  await request(app2).post('/api/owner/tests/'+idb+'/run').set('Cookie',cookie()).expect(200);
  assert.deepEqual([...new Set(seen)].sort(),['desktop','mobile']);assert.equal(seen.length,8,'4 pages x 2 devices, once per slot');
  const s=(await request(app2).get('/api/owner/tests/'+idb).set('Cookie',cookie()).expect(200)).body;
  assert.deepEqual(s.by_device.map(d=>d.device),['mobile','desktop']);
  for(const d of s.by_device)assert.equal(d.counts.TREATED.BASELINE.done,2);
 });

 await t.test('a frozen part that changes makes the outcome undecided, with the page and the part',async()=>{
  await reset();
  pages['https://site.test/a']=html();pages['https://site.test/s']=html({title:'Blog',h1:'Blog'});
  const id6=(await create({...body,name:'Second'}).expect(200)).body.id;
  pages['https://site.test/b']=html({title:'Chimney cost 2027',h1:'Chimney cost'});clock+=4*DAY;
  const s=await run(id6);
  assert.equal(s.execution.state,'FROZEN_PART_CHANGED');assert.match(s.outcome.reason,/title on https:\/\/site.test\/b/);
 });
});
