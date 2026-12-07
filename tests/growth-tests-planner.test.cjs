'use strict';
// Owner 2026-12-06: the test planner. Fully automatic test plans for a whole site, with the reason for every choice;
// never a page twice; one test per topic cluster at a time; a draw decides the test page; the owner can switch the type.
const test=require('node:test'),assert=require('node:assert/strict');
const P=require('../src/growth-tests/planner.cjs');
const R=require('../src/growth-tests/rules.cjs');

const O='https://site.test';
const filler=n=>Array.from({length:n},(_,i)=>'Practical detail number '+i+' explains the work, the planning and the materials for a normal house.').join(' ');
const page=({title,h1,answer='This guide explains in plain words what the work involves, what it costs and when you should call a professional for help.',body=filler(30),links=[]})=>
 `<!doctype html><html><head><title>${title}</title></head><body><nav><a href="/">Home</a></nav><main><article><h1>${h1}</h1><p>${answer}</p><p>${body}</p>`+
 links.map(l=>`<p>Read <a href="${l}">more here</a>.</p>`).join('')+`</article></main></body></html>`;
const GARDEN=['/garden-design-ideas/','/garden-lighting-ideas/','/garden-fence-ideas/','/garden-path-ideas/','/garden-pond-ideas/'];
function site(){
 const pages={
  '/':page({title:'Home',h1:'Welcome home services'}),
  '/contact/':page({title:'Contact',h1:'Contact us today'}),
  '/case-study-roofing/':page({title:'Case study',h1:'Case study roofing project'}),
  '/diensten/':page({title:'Diensten',h1:'All our services here'}),
  '/es/techo/':page({title:'Techo',h1:'Reparación de techo precio'}),
  '/broken/':null,
  '/roof-repair-cost/':page({title:'Roof repair cost',h1:'Roof repair cost guide'}),
  '/roof-leak-repair/':page({title:'Roof leak repair',h1:'Roof leak repair guide'}),
  '/roof-replacement-cost/':page({title:'Roof replacement cost',h1:'Roof replacement cost guide'}),
  '/roof-inspection-checklist/':page({title:'Roof inspection checklist',h1:'Roof inspection checklist guide'}),
  // Thin pages: no test candidates (too little text), but natural linking pages; they already link to the garden pages.
  '/tips-a/':page({title:'Tips A',h1:'Tips from the team',body:'Our notes on roof repair cost, then roof leak repair, then roof replacement cost and finally roof inspection checklist for owners.',links:GARDEN}),
  '/tips-b/':page({title:'Tips B',h1:'More tips from us',body:'A short word about roof repair cost; also roof leak repair; also roof replacement cost; also roof inspection checklist.',links:GARDEN}),
  '/tips-c/':page({title:'Tips C',h1:'Seasonal tips list',body:'Spring is the time to plan.',links:GARDEN}),
  '/tips-d/':page({title:'Tips D',h1:'Winter tips list',body:'Winter needs care.',links:GARDEN}),
 };
 for(const g of GARDEN){const w=g.replace(/\//g,'').split('-');pages[g]=page({title:w.join(' '),h1:w.join(' ')+' plan'})}
 return pages;
}
function readers(pages,{noAio=['garden pond ideas plan'],rank={}}={}){
 const calls=[];
 return {calls,
  inventory:async({kind,page:n})=>({items:kind==='pages'&&n===1?Object.keys(pages).map(u=>({url:O+u})):[],may_have_next_page:false}),
  readHtml:async url=>{const h=pages[new URL(url).pathname];return h?{status:200,final_url:url,html:h,truncated:false}:{status:404,final_url:url,html:'',truncated:false}},
  aio:async({query})=>{calls.push(query);return {status:'OK',aio_present:!noAio.includes(query),aio_state:'NO_AIO',references:[],organic:[]}},
  // Positions up to 100 (Serper.dev in production).
  rank:async({query})=>({status:'OK',organic:rank[query]?['https://other.test/',rank[query]]:['https://other.test/'],depth:100})};
}
const plan=(pages,extra={})=>{const r=readers(pages,extra.readerOpts);return P.planSite({site:O,country:'nl',language:'nl',device:'mobile',draw:()=>0,...r,...extra}).then(x=>({...x,calls:r.calls}))};

test('core answer: skips the byline and the "this article explains" intro, prefers the marked short answer',()=>{
 const wrap=ps=>`<html><body><main><article><p>AI-content en SEO · E-E-A-T · Scaled content abuse · Bewerken</p><h1>Onderwerp</h1>${ps.map(p=>'<p>'+p+'</p>').join('')}<p>${filler(20)}</p></article></main></body></html>`;
 const byline='Door Ottmar J.G. Francisca · Onafhankelijk SEO- en AI Search Optimization-specialist · Opgesteld op 10 november 2026 · Bijgewerkt op 12 november 2026 voor de nieuwste richtlijnen van Google';
 const short='Kort antwoord: Bij AI-content en Google draait het om kwaliteit, niet om het gereedschap. Google beoordeelt een pagina op wat ze de lezer oplevert, wie er ook schreef.';
 assert.equal(P.pageFacts(O+'/a/',wrap([byline,short])).answer,short);
 const lede='GEO is de reden dat je verkeer daalt terwijl je rankings gelijk blijven. Dit artikel legt uit wat GEO is, hoe het verschilt van SEO, en hoe je meet of het werkt — in 30 seconden, gratis.';
 const def='Wat is GEO? Generative Engine Optimization (GEO) is het optimaliseren van je content, merkentiteit en technische opzet zodat AI-zoekmachines je herkennen en citeren in hun antwoorden.';
 assert.equal(P.pageFacts(O+'/b/',wrap([lede,def])).answer,def);
 const plainDef='Content scaling betekent dat je team meer nuttige content publiceert en onderhoudt, zonder kwaliteitsverlies. Dat begint met een proces dat je team kan herhalen.';
 assert.equal(P.pageFacts(O+'/c/',wrap([plainDef])).answer,plainDef,'an ordinary first answer paragraph stays the answer');
 assert.equal(P.pageFacts(O+'/d/',wrap(['By Jane Doe · Roofing specialist · Published on 3 March 2026 · Updated on 9 March 2026 after the latest inspection season round'])).answer.startsWith('By '),false);
});

test('question from the H1: its main part, not the subtitle, year or "de gids" (live plan 5)',()=>{
 const q=h1=>P.questionOf({url:O+'/x/',h1},null).query;
 assert.equal(q('Internationale SEO: de gids voor 2026 voor NL'),'internationale seo');
 assert.equal(q('Hoe AI-zoek werkt: van chunks tot antwoorden met RAG en vector search'),'hoe ai zoek werkt');
 assert.equal(q('AEO vs GEO vs SEO: het verschil en wanneer je wat inzet'),'aeo vs geo vs seo');
 assert.equal(q('Website verkeer gedaald? Zo vind en herstel je de oorzaak'),'website verkeer gedaald');
 assert.equal(q('Dakreparatie kosten in Lodi'),'dakreparatie kosten in lodi','no subtitle: the H1 stays');
});

test('two pages with nearly the same question are not paired (live plan 5: wat is geo / generative engine optimization geo)',()=>{
 const pg=(u,q)=>({url:O+u,query:q,incoming:1,words:900,linkSet:new Set(),gscQueries:null});
 const r=P.pairs([pg('/a/','generative engine optimization geo'),pg('/b/','wat is generative engine optimization geo'),pg('/c/','dakgoot vervangen kosten')],{draw:()=>0});
 assert.ok(r.pairs.every(p=>!(/generative/.test(p.treated.query)&&/generative/.test(p.control.query))));
 assert.ok(P.similarQuestions('generative engine optimization geo','generative engine optimization geo ai overviews rankings'));
 assert.equal(P.similarQuestions('content scaling','seo check'),false);
});

test('exclusions: homepage, contact, case study, hub, other market, unreadable, too little text, each with its reason',async()=>{
 const r=await plan(site());
 const reason=u=>(r.excluded.find(x=>x.url===O+u)||{}).reason||'';
 assert.match(reason('/'),/Homepage/);assert.match(reason('/contact/'),/Contact, legal/);assert.match(reason('/case-study-roofing/'),/Case study: protected/);
 assert.match(reason('/diensten/'),/Overview page/);assert.match(reason('/es/techo/'),/Another market \(es\)/);assert.match(reason('/broken/'),/could not be read/);
 assert.match(reason('/tips-c/'),/Too little text/);
 assert.match(reason('/garden-pond-ideas/'),/No AI Overview for “garden pond ideas plan”/);
});

test('plan: clusters by topic, one test each, the type explained, a draw per pair, linking pages with the place for the link',async()=>{
 const r=await plan(site(),{readerOpts:{rank:{'roof repair cost guide':O+'/roof-repair-cost/'}}});
 assert.equal(r.tests.length,2);
 const roof=r.tests.find(t=>/roof/.test(t.cluster)),garden=r.tests.find(t=>/garden/.test(t.cluster));
 assert.equal(roof.type,'INCOMING_LINKS');assert.match(roof.type_why,/4 of 4 pages have 3 or fewer internal links/);
 assert.equal(garden.type,'MICROSEMANTICS',/garden pages already get links from 4 pages/);assert.match(garden.type_why,/already have internal links/);
 assert.equal(roof.pages.filter(p=>p.role==='TREATED').length,2);assert.equal(roof.pages.filter(p=>p.role==='CONTROL').length,2);
 for(const p of roof.pages){assert.ok(p.why.some(w=>/AI Overview seen/.test(w)));assert.match(p.draw,/^Draw tails: this page became the/);assert.match(p.query_source,/from the H1/)}
 assert.ok(roof.pages.find(p=>p.url===O+'/roof-repair-cost/').why.includes('now #2 in Google for this question'));
 assert.ok(roof.pages.find(p=>p.url===O+'/roof-leak-repair/').why.includes('now not in the top 100 for this question'));
 for(const p of roof.pages.filter(p=>p.role==='TREATED')){assert.ok(p.sources.length>=1);
  for(const s of p.source_detail){assert.ok(['/tips-a/','/tips-b/'].includes(new URL(s.url).pathname));assert.match(s.why,/does not link to the page yet/);assert.ok(s.paragraph.includes(s.anchor))}}
 for(const p of garden.pages.filter(p=>p.role==='TREATED'))assert.match(p.core_before,/This guide explains in plain words/);
 // Never a page twice: test pages, comparison pages and linking pages are all different across the plan.
 const all=r.tests.flatMap(t=>t.pages.flatMap(p=>[p.url,...(p.sources||[])]));
 const own=r.tests.flatMap(t=>t.pages.map(p=>p.url));assert.equal(new Set(own).size,own.length);
 for(const t of r.tests)for(const p of t.pages)for(const s of p.sources||[])assert.ok(!own.includes(s));
 assert.ok(all.length>=8);assert.equal(r.pages_in_tests,8);assert.equal(r.estimated_searches,8*P.LIMITS.SEARCHES_PER_PAGE);assert.equal(r.estimated_cost_usd,Math.round(8*P.LIMITS.SEARCHES_PER_PAGE*0.0012*100)/100);
});

test('the owner can switch the type of a cluster; the AI Overview checks of the earlier plan are reused',async()=>{
 const first=await plan(site());
 const roof=first.tests.find(t=>/roof/.test(t.cluster));
 const again=await plan(site(),{overrides:{[roof.cluster_key]:'MICROSEMANTICS'},aioCache:new Map(first.aio_cache)});
 const t=again.tests.find(x=>x.cluster_key===roof.cluster_key);
 assert.equal(t.type,'MICROSEMANTICS');assert.equal(t.type_why,'Chosen by the owner');
 assert.equal(again.calls.length,0,'no new searches for questions already checked');
});

test('register: a page in a running test is never planned again; its cluster waits; same type never twice',async()=>{
 const reg=P.buildRegister([{name:'Links A',type:'INCOMING_LINKS',status:'RUNNING',url:O+'/roof-leak-repair/',role:'TREATED',sources:[O+'/tips-a/']},
  {name:'Old',type:'MICROSEMANTICS',status:'DONE',url:O+'/garden-design-ideas/',role:'TREATED',sources:[]}]);
 const r=await plan(site(),{register:reg});
 const reason=u=>(r.excluded.find(x=>x.url===O+u)||{}).reason||'';
 assert.match(reason('/roof-leak-repair/'),/Already in a running test \(“Links A”\)/);
 assert.ok(r.skipped.some(x=>/roof/.test(x.cluster)&&/already running in this cluster/.test(x.reason)));
 assert.ok(r.reserve.some(x=>x.url===O+'/roof-repair-cost/'&&/Waits until the running test/.test(x.reason)));
 assert.match(reason('/garden-design-ideas/'),/Already had a microsemantics test/);
 assert.equal(P.exclusion({url:O+'/tips-a/',readable:true,words:900,h1:'Tips'},{origin:O,language:'nl',register:reg}),'Linking page in the running test “Links A”');
 assert.equal(P.exclusion({url:O+'/garden-design-ideas/',readable:true,words:900,h1:'Garden'},{origin:O,language:'nl',register:reg,type:'INCOMING_LINKS'}),null,'the other test type is allowed after the first is done');
});

test('both devices: every question is checked on both, an AI Overview on either counts, the cost doubles',async()=>{
 const r=await plan(site(),{device:'both'});
 assert.equal(r.calls.length,r.aio_checked*2);
 assert.equal(r.estimated_searches,8*P.LIMITS.SEARCHES_PER_PAGE*2);
 for(const t of r.tests)assert.equal(t.device,'both');
});

test('AI Overview checks that fail are counted and named; when none succeeds the plan stops; the budget limits the checks',async()=>{
 const pages=site();const r0=readers(pages);
 let n=0;const some=async q=>{n++;return n%3===0?{status:'FAILED',error:'DataForSEO HTTP 500'}:r0.aio(q)};
 const r=await P.planSite({site:O,country:'nl',language:'nl',device:'mobile',draw:()=>0,...r0,aio:some});
 assert.ok(r.aio_failed>=1);assert.equal(r.aio_error,'DataForSEO HTTP 500');
 await assert.rejects(P.planSite({site:O,country:'nl',language:'nl',device:'mobile',draw:()=>0,...r0,aio:async()=>({status:'FAILED',error:'DataForSEO is not configured'})}),
  e=>e.message==='AIO_UNAVAILABLE'&&/not configured/.test(e.detail));
 const few=await P.planSite({site:O,country:'nl',language:'nl',device:'both',draw:()=>0,...readers(pages),maxChecks:6});
 assert.equal(few.aio_checked,3,'6 checks over 2 devices = 3 questions');
 await assert.rejects(P.planSite({site:O,country:'nl',language:'nl',device:'both',draw:()=>0,...readers(pages),maxChecks:1}),/BUDGET/);
});

test('pairs: never two pages that link to each other; the draw is recorded',()=>{
 const mk=(u,links=[],incoming=0)=>({url:O+u,query:u,incoming,words:900,linkSet:new Set(links.map(l=>R.pageKey(O+l)))});
 const {pairs,reserve}=P.pairs([mk('/a',['/b']),mk('/b'),mk('/c'),mk('/d')],{draw:()=>1});
 assert.equal(pairs.length,2);
 for(const p of pairs)assert.ok(!(new URL(p.treated.url).pathname==='/a'&&new URL(p.control.url).pathname==='/b')&&!(new URL(p.treated.url).pathname==='/b'&&new URL(p.control.url).pathname==='/a'));
 assert.equal(pairs[0].draw,1);assert.equal(reserve.length,0);
});

test('Search Console: an uploaded “Pages” export, Dutch or English headers; a protected site is refused',async()=>{
 const g=P.gscFromCsv('Top pagina\'s,Klikken,Vertoningen,CTR,Positie\nhttps://site.test/roof-repair-cost/,0,"1,240",0%,"23,4"\nhttps://site.test/x,1,10,10%,5');
 assert.equal(g.pages.get(R.pageKey(O+'/roof-repair-cost')).impressions,1240);assert.equal(g.pages.get(R.pageKey(O+'/roof-repair-cost')).position,23.4);
 assert.throws(()=>P.gscFromCsv('a,b\n1,2'),/GSC_CSV_COLUMNS/);
 const q=P.gscFromRows([{query:'roof repair price',url:O+'/roof-repair-cost/',impressions:50,clicks:0,position:31},{query:'roof cost',url:O+'/roof-repair-cost/',impressions:5,clicks:0,position:40}]);
 assert.deepEqual(P.questionOf({url:O+'/roof-repair-cost/',h1:'Roof repair cost guide'},q),{query:'roof repair price',source:'Search Console: most impressions for this page'});
 // Owner 2026-12-07: Perfect Roofing Team is no longer protected; it is planned like any site (here: no pages in the fake inventory).
 await assert.rejects(P.planSite({site:'https://www.perfectroofingteam.com',country:'us',language:'en',device:'mobile',...readers({})}),/INVENTORY_EMPTY/);
});

// ---- End to end with Postgres: plan in the background, create from the plan, register, planned microsemantics. ----
const DB=process.env.GROWTH_E2E_DATABASE_URL||'';
const express=require('express');
const request=require('supertest');
const {sign}=require('../src/owner-session.cjs');
const KEY='growth-tests-secret-0123456789';
const cookie=()=>{const exp=Date.now()+3600000;return 'gf_admin='+exp+'.'+sign(KEY,String(exp))};

test('planner end to end (Postgres)',{skip:!DB&&'GROWTH_E2E_DATABASE_URL not set'},async t=>{
 const {Pool}=require('pg');const pool=new Pool({connectionString:DB});
 t.after(()=>pool.end());
 for(const x of ['growth_test_ranks','growth_test_guards','growth_test_checks','growth_test_pages','growth_tests','growth_test_plans'])await pool.query('DROP TABLE IF EXISTS '+x);
 const {registerGrowthTests}=require('../src/growth-tests/routes.cjs');
 const pages=site(),r=readers(pages);
 const app=express();app.use(express.json({limit:'4mb'}));
 registerGrowthTests(app,pool,{adminKey:KEY,readHtml:r.readHtml,aio:r.aio,inventoryReader:r.inventory,schedule:false});
 const api=(m,u,b)=>{const q=request(app)[m]('/api/owner/tests'+u).set('Cookie',cookie());return b?q.send(b):q};
 const waitPlan=async id=>{for(let i=0;i<100;i++){const p=(await api('get','/plans/'+id)).body.plan;if(p.status!=='RUNNING')return p;await new Promise(x=>setTimeout(x,50))}throw Error('plan did not finish')};

 await t.test('owner only',async()=>{
  await request(app).post('/api/owner/tests/plans').send({site:O}).expect(404);
  await request(app).get('/api/owner/tests/plans').expect(404);
 });
 let plan;
 await t.test('a plan runs in the background and explains every choice',async()=>{
  assert.ok((await api('post','/plans',{site:'http://x.test',country:'nl',language:'nl',device:'mobile'}).expect(400)).body.issues.includes('site: an https address'));
  // Owner 2026-12-07: Perfect Roofing Team can be planned like any site.
  const prt=(await api('post','/plans',{site:'https://perfectroofingteam.com',country:'us',language:'en',device:'mobile'}).expect(200)).body.id;
  assert.notEqual((await waitPlan(prt)).status,'RUNNING');
  const id=(await api('post','/plans',{site:O,country:'nl',language:'nl',device:'mobile'}).expect(200)).body.id;
  plan=await waitPlan(id);
  assert.equal(plan.status,'DONE');assert.equal(plan.result.tests.length,2);assert.equal(plan.result.gsc,'none');
  assert.equal(plan.result.aio_cache,undefined,'internal cache stays on the server');
 });
 let created;
 await t.test('create from the plan: the reasons are stored; never twice',async()=>{
  const i=plan.result.tests.findIndex(x=>x.type==='INCOMING_LINKS');
  const first=plan.result.tests[i].pages[0];
  created=(await api('post','/plans/'+plan.id+'/create',{index:i,queries:{[first.url]:'what does a roof inspection cost'}}).expect(200)).body.id;
  await api('post','/plans/'+plan.id+'/create',{index:i}).expect(409);
  const s=(await api('get','/'+created).expect(200)).body;
  const tp=s.pages.find(p=>p.role==='TREATED');
  const edited=s.pages.find(p=>p.url===first.url);assert.equal(edited.query,'what does a roof inspection cost');assert.match(edited.why.query_source,/corrected by the owner/);
  assert.ok(tp.why.reasons.some(w=>/AI Overview seen/.test(w)));assert.match(tp.why.draw,/Draw/);assert.ok(tp.why.sources.length>=1);
  assert.equal((await pool.query('SELECT plan_id FROM growth_tests WHERE id=$1',[created])).rows[0].plan_id,String(plan.id));
 });
 await t.test('register: pages and linking pages of a running test are refused for a new test, also when made by hand',async()=>{
  const s=(await api('get','/'+created).expect(200)).body;const tp=s.pages.find(p=>p.role==='TREATED'),cp=s.pages.find(p=>p.role==='CONTROL');
  const other=s.pages.filter(p=>p.role==='TREATED')[1];
  const res=await api('post','',{type:'INCOMING_LINKS',name:'Manual',country:'nl',language:'nl',device:'mobile',pages:[
   {url:tp.url,role:'TREATED',query:'other question one',sources:[O+'/tips-c/']},{url:O+'/garden-path-ideas/',role:'CONTROL',query:'other question two'}]}).expect(400);
  assert.match(res.body.issues.join(' '),/is already in the running test/);
  const src=await api('post','',{type:'MICROSEMANTICS',name:'Manual 2',country:'nl',language:'nl',device:'mobile',pages:[
   {url:O+'/garden-path-ideas/',role:'TREATED',query:'q one two',core_before:'This guide explains in plain words what the work involves, what it costs and when you should call a professional for help.'},
   {url:other.sources[0],role:'CONTROL',query:'q three four'}]}).expect(400);
  assert.match(src.body.issues.join(' '),/is already in the running test/);
  assert.ok(cp);
  // A new plan leaves the running cluster alone and never proposes its pages again.
  const p2=await waitPlan((await api('post','/plans',{site:O,country:'nl',language:'nl',device:'mobile',from_plan:plan.id}).expect(200)).body.id);
  const own=new Set(s.pages.flatMap(p=>[p.url,...(p.sources||[])]));
  for(const x of p2.result.tests)for(const p of x.pages){assert.ok(!own.has(p.url));for(const u of p.sources||[])assert.ok(!own.has(u))}
  assert.ok(p2.result.skipped.some(x=>/already running in this cluster/.test(x.reason)));
 });
 await t.test('Search Console in a plan: the reason is shown when it cannot be read; real questions are used when it can',async()=>{
  const mkApp=opts=>{const a=express();a.use(express.json());registerGrowthTests(a,pool,{adminKey:KEY,readHtml:r.readHtml,aio:r.aio,inventoryReader:r.inventory,schedule:false,...opts});return a};
  const planWith=async opts=>{const a=mkApp(opts);const id=(await request(a).post('/api/owner/tests/plans').set('Cookie',cookie()).send({site:O,country:'nl',language:'nl',device:'mobile',gsc_property:'sc-domain:site.test'}).expect(200)).body.id;
   for(let i=0;i<100;i++){const p=(await request(a).get('/api/owner/tests/plans/'+id).set('Cookie',cookie())).body.plan;if(p.status!=='RUNNING')return p;await new Promise(x=>setTimeout(x,50))}};
  assert.equal((await planWith({gscTokenProvider:async()=>null})).result.gsc,'not connected: no Search Console access is configured on the server');
  const denied=await planWith({gscTokenProvider:async()=>'ya29.secret-token',gscRowsReader:async()=>{throw Error('GSC 403 for sc-domain:site.test: {"error":{"message":"User does not have sufficient permission for site sc-domain:site.test."}} Bearer ya29.secret-token')}});
  assert.match(denied.result.gsc,/^connection failed: GSC 403 .*sufficient permission/);assert.doesNotMatch(denied.result.gsc,/ya29|secret/);
  // Which account needs access is named (live 2026-12-07: 403 for sc-domain:contentscale.site, account unknown to the owner).
  const named=await planWith({gscAccount:{method:'service account',email:'reader@proj.iam.gserviceaccount.com'},gscTokenProvider:async()=>'t',gscRowsReader:async()=>{throw Error('GSC 403 for sc-domain:site.test: User does not have sufficient permission for site')}});
  assert.match(named.result.gsc,/add reader@proj\.iam\.gserviceaccount\.com as a user .*Restricted is enough/);
  const pv=(await request(mkApp({gscAccount:{method:'service account',email:'reader@proj.iam.gserviceaccount.com'}})).get('/api/owner/tests/provider').set('Cookie',cookie()).expect(200)).body;
  assert.deepEqual(pv.gsc,{method:'service account',email:'reader@proj.iam.gserviceaccount.com'});
  const ok=await planWith({gscTokenProvider:async()=>'t',gscRowsReader:async()=>[{query:'garden path design',url:O+'/garden-path-ideas/',impressions:40,clicks:0,position:35}]});
  assert.equal(ok.result.gsc,'connected');
  const gp=ok.result.tests.flatMap(x=>x.pages).find(p=>p.url===O+'/garden-path-ideas/');
  if(gp){assert.equal(gp.query,'garden path design');assert.match(gp.query_source,/Search Console/)}
  else assert.ok(ok.result.reserve.concat(ok.result.excluded).some(x=>x.url===O+'/garden-path-ideas/'));
 });

 await t.test('planned microsemantics: the new core answer is added later and required before publication',async()=>{
  const i=plan.result.tests.findIndex(x=>x.type==='MICROSEMANTICS');
  // A plan made before the byline fix stored the author line as core answer: creating reads the page again.
  const stale=JSON.parse(JSON.stringify(plan.result));const sp=stale.tests[i].pages.find(p=>p.role==='TREATED');
  sp.core_before='Door Ottmar J.G. Francisca · Onafhankelijk SEO- en AI Search Optimization-specialist · Opgesteld op 10 november 2026';
  await pool.query('UPDATE growth_test_plans SET result=$2 WHERE id=$1',[plan.id,JSON.stringify(stale)]);
  const id=(await api('post','/plans/'+plan.id+'/create',{index:i}).expect(200)).body.id;
  let s=(await api('get','/'+id).expect(200)).body;const tp=s.pages.find(p=>p.role==='TREATED');
  assert.equal(tp.core_after,null);
  const fresh=P.pageFacts(sp.url,(await r.readHtml(sp.url)).html).answer;
  assert.ok(fresh&&!/^Door /.test(fresh));assert.equal(s.pages.find(p=>p.url===sp.url).core_before,fresh);
  assert.match((await api('post','/'+id+'/published').expect(409)).body.error,/Add the new core answer first/);
  await api('post','/'+id+'/core-answer',{page_id:tp.id,core_after:tp.core_before}).expect(400);
  await api('post','/'+id+'/core-answer',{page_id:tp.id,core_after:'Practical detail number 3'}).expect(400);
  await api('post','/'+id+'/core-answer',{page_id:tp.id,core_after:'A garden plan in Lodi costs 500 to 2,000 euro, depending on size, materials and whether you do the work yourself.'}).expect(200);
  s=(await api('get','/'+id).expect(200)).body;assert.match(s.pages.find(p=>p.id===tp.id).core_after,/Lodi/);
 });
 await t.test('Search Console property added to a running test after access was granted; refused while Google says no',async()=>{
  const id=(await api('get','').expect(200)).body.tests.find(x=>x.type==='MICROSEMANTICS').id;
  let allowed=false;
  const a=express();a.use(express.json());
  registerGrowthTests(a,pool,{adminKey:KEY,readHtml:r.readHtml,aio:r.aio,inventoryReader:r.inventory,schedule:false,gscAccount:{method:'service account',email:'reader@proj.iam.gserviceaccount.com'},
   gscTokenProvider:async()=>'t',gscRowsReader:async prop=>{if(!allowed)throw Error('GSC 403 for '+prop+': User does not have sufficient permission for site');return []}});
  const call=b=>request(a).post('/api/owner/tests/'+id+'/gsc-property').set('Cookie',cookie()).send(b);
  assert.match((await call({property:'sc-domain:other.test'}).expect(400)).body.error,/not a property of this site/);
  const no=(await call({property:'sc-domain:site.test'}).expect(409)).body.error;
  assert.match(no,/sufficient permission/);assert.match(no,/add reader@proj\.iam\.gserviceaccount\.com as a user/);
  assert.equal((await api('get','/'+id).expect(200)).body.test.gsc_property,null,'nothing saved without access');
  allowed=true;
  const ok=(await call({property:'sc-domain:site.test'}).expect(200)).body;
  assert.equal(ok.test.gsc_property,'sc-domain:site.test');
 });
 await t.test('Search Console export added to a plan: no new page reads, only changed questions checked again, created tests unchanged',async()=>{
  const {zip}=require('./growth-tests-gsc-export.test.cjs');
  const reads=[];const checks=[];
  const a=express();a.use(express.json({limit:'5mb'}));
  registerGrowthTests(a,pool,{adminKey:KEY,readHtml:async(u,o)=>{reads.push(u);return r.readHtml(u,o)},aio:async q=>{checks.push(q.query);return r.aio(q)},inventoryReader:r.inventory,schedule:false});
  const api2=(m,u,b)=>{const q=request(a)[m]('/api/owner/tests'+u).set('Cookie',cookie());return b?q.send(b):q};
  await pool.query('DELETE FROM growth_test_guards;DELETE FROM growth_test_checks;DELETE FROM growth_test_ranks;DELETE FROM growth_test_pages;DELETE FROM growth_tests');
  const id=(await api2('post','/plans',{site:O,country:'nl',language:'nl',device:'mobile'}).expect(200)).body.id;
  let p;for(let i=0;i<100;i++){p=(await api2('get','/plans/'+id)).body.plan;if(p.status!=='RUNNING')break;await new Promise(x=>setTimeout(x,50))}
  const roofTest=p.result.tests.findIndex(x=>/roof/.test(x.cluster));const garden=p.result.tests.findIndex(x=>/garden/.test(x.cluster));
  await api2('post','/plans/'+id+'/create',{index:garden}).expect(200);
  const roofPage=p.result.tests[roofTest].pages[0];const gardenPage=p.result.tests[garden].pages[0];
  const z=zip({'Queries.csv':'Top queries,Clicks,Impressions,CTR,Position\n'+roofPage.query.split(' ').slice(0,3).join(' ')+' price,0,120,0%,44\n'+gardenPage.query+' today,0,90,0%,50',
   'Pages.csv':'Top pages,Clicks,Impressions,CTR,Position\n'+roofPage.url+',0,150,0%,46'});
  reads.length=0;checks.length=0;
  await api2('post','/plans/'+id+'/gsc-export',{file_base64:Buffer.from('nonsense').toString('base64')}).expect(400);
  const up=(await api2('post','/plans/'+id+'/gsc-export',{file_base64:z.toString('base64'),name:'export.zip'}).expect(200)).body;assert.deepEqual([up.pages,up.queries],[1,2]);
  for(let i=0;i<100;i++){p=(await api2('get','/plans/'+id)).body.plan;if(p.status!=='RUNNING')break;await new Promise(x=>setTimeout(x,50))}
  assert.equal(reads.length,0,'the site is not read again');
  const rp=p.result.tests[roofTest].pages[0];
  assert.equal(rp.query,roofPage.query.split(' ').slice(0,3).join(' ')+' price');assert.equal(rp.previous_query,roofPage.query);
  assert.match(rp.query_source,/^Search Console export: 120 impressions; matched to this page by its words/);
  assert.ok(rp.why.includes('150 impressions, 0 clicks, position 46 (Search Console export)'));
  assert.deepEqual(checks,[rp.query],'only the changed question is checked again');
  assert.equal(p.result.tests[garden].pages[0].query,gardenPage.query,'a test already created keeps its question');
  assert.match(p.result.gsc,/^export: 1 pages, 2 questions; 1 questions changed/);
 });
});
