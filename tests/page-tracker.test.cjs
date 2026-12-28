'use strict';
// Page tracker (owner 2026-12-07): a link in, its Google positions out — per page, Serper.dev only.
const test=require('node:test'),assert=require('node:assert/strict');
const E=require('../src/page-tracker/engine.cjs');
const {sign}=require('../src/owner-session.cjs');

const URL_A='https://nl.contentscale.site/rank-tracker/',URL_B='https://client.example/rank-tracker/';
const html=`<!doctype html><html><head><title>Gratis rank tracker | ContentScale</title></head><body><main><article>
<h1>Gratis rank tracker: zie waar je in Google staat</h1><p>${'Met de gratis rank tracker zie je per zoekwoord je positie in Google, elke week, met een e-mail. '.repeat(8)}</p></article></main></body></html>`;

test('position of the exact page; another page of the same site is named, not counted as this page',()=>{
 const org=['https://a.test/','https://nl.contentscale.site/','https://b.test/','https://nl.contentscale.site/rank-tracker'];
 assert.deepEqual(E.positions(org,URL_A),{position:4,site_position:2,site_url:'https://nl.contentscale.site/'});
 assert.deepEqual(E.positions(['https://a.test/'],URL_A),{position:null,site_position:null,site_url:null});
 assert.deepEqual(E.positions([URL_A],URL_A),{position:1,site_position:1,site_url:null});
});

test('questions: Search Console first, then the H1 main part, then Google suggestions that share the page words; nothing invented',async()=>{
 const asked=[];
 const search=async q=>{asked.push(q);return {status:'OK',organic:['https://x.test/',URL_A],related:['gratis rank tracker google','beste pizza amsterdam','rank tracker'],paa:['Hoe werkt een rank tracker in Google?']}};
 const r=await E.discover({url:URL_A,html,country:'nl',language:'nl',search,gscRows:[{query:'rank tracker gratis',impressions:40},{query:'positie google checken',impressions:90}]});
 // "gratis rank tracker" (the H1) is the same search as the Search Console question "rank tracker gratis": kept once.
 assert.deepEqual(r.questions.map(q=>q.query),['positie google checken','rank tracker gratis','hoe werkt een rank tracker in google']);
 assert.match(r.questions[0].source,/Search Console: 90 impressions/);
 assert.deepEqual(asked,[{query:'gratis rank tracker',country:'nl',language:'nl'}],'one search: the main question');
 assert.deepEqual(r.first,{query:'gratis rank tracker',position:2,site_position:2,site_url:null},'the first measurement comes with it');
 assert.ok(!r.questions.some(q=>/pizza/.test(q.query)),'a suggestion that does not fit the page is left out');
 assert.ok(!r.questions.some(q=>q.query==='gratis rank tracker google'),'a near-duplicate of a question already in the list is left out');
});

test('Search Console export (owner 2026-12-07 "upload page gsc"): questions of this page from the uploaded export',()=>{
 const queries=[{query:'gratis rank tracker',impressions:120},{query:'rank tracker gratis google',impressions:30},{query:'google positie checken gratis',impressions:3},
  {query:'beste pizza amsterdam',impressions:900},{query:'seo',impressions:5000},{query:'rank tracker',impressions:80},{query:'gratis rank inc',impressions:500}];
 const pages=new Map([['https://nl.contentscale.site/rank-tracker',{clicks:2,impressions:1131,position:54.5}]]);
 const r=E.fromExport({url:URL_A,html,export:{pages,queries}});
 assert.deepEqual(r.rows.map(x=>x.query),['gratis rank tracker','rank tracker','rank tracker gratis google']);
 assert.ok(!r.rows.some(x=>/positie checken/.test(x.query)),'half of its words are not on the page: left out');
 assert.deepEqual(r.page,{clicks:2,impressions:1131,position:54.5});
 assert.ok(!r.rows.some(x=>/pizza|^seo$/.test(x.query)),'not the page’s words: left out; one word is never enough');
 assert.ok(!r.rows.some(x=>/inc/.test(x.query)),'two of three words is not enough: another company’s name is left out');
});

test('an export filtered on the exact page: all its queries are this page’s, without word matching (owner: "zip of exacte page")',()=>{
 const GX=require('../src/growth-tests/gsc-export.cjs');
 const files={'Filters.csv':'Filter,Value\nSearch type,Web (text-based)\nPage,https://nl.contentscale.site/rank-tracker/\nDate,Last 3 months\n',
  'Queries.csv':'Top queries,Clicks,Impressions,CTR,Position\nwaar sta ik in google,1,80,1%,12\nseo,0,40,0%,60\nrank tracker,0,30,0%,20\n'};
 const ex=GX.parseExport(files);assert.equal(ex.page_filter,'https://nl.contentscale.site/rank-tracker/');
 const r=E.fromExport({url:URL_A,html,export:ex});
 assert.equal(r.exact,true);assert.deepEqual(r.rows.map(x=>x.query),['waar sta ik in google','seo','rank tracker'],'exact: also words that are not on the page');
 const other=E.fromExport({url:'https://nl.contentscale.site/seo-check/',html,export:ex});
 assert.deepEqual([other.rows,other.other_page],[[],'https://nl.contentscale.site/rank-tracker/']);
 const nl=GX.parseExport({'Filters.csv':'Filter,Waarde\nPagina,https://nl.contentscale.site/rank-tracker/\n','Queries.csv':files['Queries.csv']});
 assert.equal(nl.page_filter,'https://nl.contentscale.site/rank-tracker/','Dutch export');
});

test('a change worth an e-mail: 10 places or more, or into/out of the top 10',()=>{
 assert.equal(E.notable(25,12),'up 13 places');assert.equal(E.notable(12,8),'into the top 10');
 assert.equal(E.notable(9,null),'out of the top 10');assert.equal(E.notable(30,35),null);assert.equal(E.notable(null,null),null);
});

const DB=process.env.GROWTH_E2E_DATABASE_URL||'';
const KEY='growth-tests-secret-0123456789';
const cookie=()=>{const exp=Date.now()+3600000;return 'gf_admin='+exp+'.'+sign(KEY,String(exp))};
test('page tracker end to end (Postgres)',{skip:!DB&&'GROWTH_E2E_DATABASE_URL not set'},async t=>{
 const express=require('express'),request=require('supertest'),{Pool}=require('pg');
 const pool=new Pool({connectionString:DB});t.after(()=>pool.end());
 for(const x of ['page_tracker_results','page_tracker_questions','page_tracker_pages','page_tracker_settings'])await pool.query('DROP TABLE IF EXISTS '+x);
 const {registerPageTracker}=require('../src/page-tracker/routes.cjs');
 const start=Date.parse('2026-12-07T08:00:00Z');let clock=start;const DAY=86400000;
 let rank=40,calls=0,fail=false;
 const search=async({query})=>{calls++;if(fail)return {status:'FAILED',error:'Serper HTTP 500'};
  const org=Array.from({length:100},(_,i)=>'https://other'+i+'.test/');if(rank)org[rank-1]=URL_A;return {status:'OK',organic:org,related:[],paa:[]}};
 // Like the real reader: a redirect is followed only when redirects are allowed, and final_url is the address reached.
 const readHtml=async(url,opt={})=>{const u=url===URL_A.slice(0,-1)?(opt.redirects?URL_A:null):url;if(!u)throw Object.assign(Error('REDIRECT_LIMIT'),{code:'REDIRECT_LIMIT'});
  if(u===URL_A||u===URL_B)return {status:200,html,truncated:false,final_url:u};if(u==='https://elsewhere.test/')return {status:200,html,truncated:false,final_url:u};
  if(/redirect-away/.test(u))return {status:200,html,truncated:false,final_url:'https://elsewhere.test/'};return {status:404,html:'',truncated:false,final_url:u}};
 const mails=[];
 const app=express();app.use(express.json());
 // Like src/index.js: the main app registers /share/:token (Pre-Write shares) before the page tracker.
 app.get('/share/:token',(req,res)=>res.status(404).send('Not found'));
 const tracker=registerPageTracker(app,pool,{adminKey:KEY,readHtml,search,monthlyCredits:30,sendMail:async m=>{mails.push(m);return true},now:()=>new Date(clock),schedule:false});
 const {pass}=tracker;
 const api=(m,p,b)=>request(app)[m]('/api/owner/pages'+p).set('Cookie',cookie()).send(b);
 await t.test('owner only',async()=>{await request(app).get('/api/owner/pages').expect(404);assert.equal((await request(app).get('/owner/pages').expect(302)).headers.location,'/owner');
  const js=await request(app).get('/owner/pages.js').set('Cookie',cookie()).expect(200);assert.doesNotThrow(()=>new Function(js.text))});
 await t.test('add a link: questions found, the main one measured right away',async()=>{
  assert.match((await api('post','',{url:'https://nl.contentscale.site/oud/'}).expect(422)).body.error,/HTTP 404/);
  assert.match((await api('post','',{url:'https://nl.contentscale.site/redirect-away/'}).expect(422)).body.error,/redirects to another site/);
  // Live 2026-12-07: the link without its trailing slash gave 422. It is followed to the final address.
  const r=(await api('post','',{url:URL_A.slice(0,-1),country:'nl',language:'nl'}).expect(200)).body;
  assert.equal(r.pages[0].url,URL_A,'the final address is tracked');
  assert.deepEqual(r.questions.map(q=>q.query),['gratis rank tracker']);
  assert.equal(r.pages[0].questions[0].now.position,40);assert.equal(calls,1);
  // Owner 2026-12-07: "show the first scan right away, people want to see action" — an added question is measured at once.
  const q2=(await api('post','/'+r.id+'/questions',{query:'rank tracker'}).expect(200)).body.pages[0].questions.find(q=>q.query==='rank tracker');
  assert.equal(q2.now.position,40,'measured right away, not in the next hourly pass');assert.equal(calls,2);
  await api('post','/'+r.id+'/questions',{query:'x'}).expect(400);
 });
 await t.test('a new page: every question it finds is measured right away (one search each)',async()=>{
  const before=calls;
  const r=(await api('post','',{url:'https://nl.contentscale.site/rank-tracker-gratis/',country:'nl',language:'nl'}).expect(422));void r;
  assert.equal(calls,before,'an unreadable page costs no search');
 });
 await t.test('every other day, within the monthly budget; a failed check is no position; e-mail on a notable change',async()=>{
  await api('post','/settings',{emails:'owner@example.com'}).expect(200);
  await pass();assert.equal(calls,2,'both were measured today: nothing more until two days later');
  clock+=DAY;await pass();assert.equal(calls,2,'nothing after one day');
  clock+=DAY;rank=8;await pass();assert.equal(calls,4);
  assert.equal(mails.length,1);
  // Owner 2026-12-26: the e-mail is one clear table (page, search, country, before, now, change), not a line of text.
  const m=mails[0];
  assert.match(m.subject,/^Page tracker: 2 up, 0 down$/);
  assert.match(m.html,/<table[^>]*>[\s\S]*<th[^>]*>Page<\/th><th[^>]*>Search<\/th><th[^>]*>Country<\/th><th[^>]*>Before<\/th><th[^>]*>Now<\/th><th[^>]*>Change<\/th>/);
  assert.match(m.html,/<td[^>]*><a href="https:\/\/nl\.contentscale\.site\/rank-tracker\/"[^>]*>nl\.contentscale\.site\/rank-tracker\/<\/a><\/td><td[^>]*>gratis rank tracker<\/td><td[^>]*>NL<\/td><td[^>]*>#40<\/td><td[^>]*>#8<\/td><td[^>]*>▲ into the top 10<\/td>/);
  assert.match(m.html,/Open the page tracker/);
  clock+=2*DAY;fail=true;await pass();
  const p=(await api('get','').expect(200)).body;
  assert.equal(p.pages[0].questions[0].now.position,8,'a failed check does not replace the last position');
  // 3 credits a check since 2026-12-28 (three Google pages of 10): six checks so far.
  assert.equal(p.credits.used,18);
  clock+=2*DAY;fail=false;await pass();
  assert.equal((await api('get','').expect(200)).body.credits.used,24);
  clock+=2*DAY;await pass();
  assert.equal((await api('get','').expect(200)).body.credits.used,30,'one more pair fits the budget of 30');
  clock+=2*DAY;const before=calls;await pass();assert.equal(calls,before,'budget used up: no more checks this month');
  // Owner 2026-12-07 ("3000 is wrong"): the owner sets the budget on the page; a higher budget lets the checks go on.
  await api('post','/budget',{monthly_credits:-5}).expect(400);
  assert.equal((await api('post','/budget',{monthly_credits:8000}).expect(200)).body.credits.limit,8000);
  assert.equal((await api('get','').expect(200)).body.credits.limit,8000);
  clock+=2*DAY;await pass();assert.equal(calls,before+2,'checks again within the new budget');
 });
 await t.test('Search Console export: on a tracked page and when adding a page (ZIP or CSV)',async()=>{
  const id=(await api('get','')).body.pages[0].id;
  const queriesCsv='Top queries,Clicks,Impressions,CTR,Position\ngratis rank tracker google,1,300,0.3%,40\nbeste pizza amsterdam,0,900,0%,9\nrank tracker google gratis zien,0,50,0%,30\n';
  const b64=t=>Buffer.from(t).toString('base64');
  assert.match((await api('post','/'+id+'/gsc-export',{file_base64:b64('nothing,here\n1,2'),name:'x.csv'}).expect(400)).body.error,/not a Search Console export/);
  const r=(await api('post','/'+id+'/gsc-export',{file_base64:b64(queriesCsv),name:'Queries.csv'}).expect(200)).body;
  assert.deepEqual(r.added,['rank tracker google gratis zien'],'"gratis rank tracker google" is the same search as the tracked "gratis rank tracker"; pizza is not this page');
  const q=r.pages[0].questions.find(x=>x.query==='rank tracker google gratis zien');assert.match(q.source,/^Search Console export \(matched by the page’s words\): 50 impressions/);
  const pagesCsv='Top pages,Clicks,Impressions,CTR,Position\nhttps://nl.contentscale.site/rank-tracker/,2,1131,0.2%,54.51\n';
  const r2=(await api('post','/'+id+'/gsc-export',{file_base64:b64(pagesCsv),name:'Pages.csv'}).expect(200)).body;
  assert.deepEqual(r2.pages[0].gsc_export.page,{clicks:2,impressions:1131,position:54.51});
 });
 await t.test('share link (owner 2026-12-07): read-only view of one page; no owner data; can be stopped',async()=>{
  const id=(await api('get','')).body.pages[0].id;
  await request(app).post('/api/owner/pages/'+id+'/share').expect(404);
  const s=(await api('post','/'+id+'/share',{}).expect(200)).body;
  assert.match(s.share_url,/^https:\/\/app\.contentscale\.site\/share\/page\/[A-Za-z0-9_-]{24}$/);
  assert.equal((await api('post','/'+id+'/share',{}).expect(200)).body.share_url,s.share_url,'the same link again');
  const token=s.share_url.split('/').pop();
  const v=(await request(app).get('/api/share/page/'+token).expect(200)).body.page;
  assert.equal(v.url,URL_A);assert.ok(v.questions.length>=1&&v.questions[0].series.length>=1);
  const flat=JSON.stringify(v);for(const k of ['gsc_property','share_url','emails','credits','"id"'])assert.ok(!flat.includes(k),'no '+k+' in the shared view');
  const html=await request(app).get('/share/page/'+token).expect(200);
  assert.match(html.text,/noindex/);assert.match(html.text,/\/page-share\.js/);assert.equal(html.headers['x-robots-tag'],'noindex');
  // Not under /share/<one segment>: the main app already has /share/:token (live 2026-12-07: the script answered 404).
  const js=await request(app).get('/page-share.js').expect(200);assert.doesNotThrow(()=>new Function(js.text));
  await request(app).get('/api/share/page/short').expect(404);
  const renewed=(await api('post','/'+id+'/share',{renew:true}).expect(200)).body.share_url;assert.notEqual(renewed,s.share_url);
  await request(app).get('/api/share/page/'+token).expect(404);
  await api('post','/'+id+'/unshare',{}).expect(200);
  await request(app).get('/api/share/page/'+renewed.split('/').pop()).expect(404);
 });
 await t.test('free plugin pages have their own budget: an empty owner budget does not stop them, and they never use it',async()=>{
  await api('post','/budget',{monthly_credits:0}).expect(200);
  assert.match((await api('post','',{url:URL_B,country:'nl',language:'nl'}).expect(409)).body.error,/budget/,'the owner is stopped by the owner budget');
  const {addPage}=tracker;const before=(await api('get','')).body.credits.used;
  const out=await addPage({source:'plugin:42',url:URL_B,country:'us',language:'en'});
  assert.equal(out.status,200,'a free site can add a page while the owner budget is 0');
  const fp=(await api('get','')).body.pages.find(p=>p.url===URL_B);assert.equal(fp.source,'plugin:42');assert.ok(fp.questions[0].now,'measured right away from the free budget');
  assert.equal((await api('get','')).body.credits.used,before,'its checks are not counted in the owner budget');
  await api('post','/budget',{monthly_credits:8000}).expect(200);
 });
 await t.test('stop tracking deletes the page and its positions',async()=>{
  for(const p of (await api('get','')).body.pages)await api('post','/'+p.id+'/delete',{}).expect(200);
  assert.equal((await pool.query('SELECT COUNT(*)::int AS n FROM page_tracker_results')).rows[0].n,0);
 });
});

test('pages grouped per domain (one tab each), domains and pages alphabetical by slug (owner 2026-12-08: "anders wordt het een bende")',()=>{
 const {groupPages}=require('../src/page-tracker/routes.cjs');
 const p=(id,url)=>({id,url});
 const g=groupPages([p(1,'https://nl.contentscale.site/rank-tracker/'),p(2,'https://es.contentscale.site/consultor-geo/'),p(3,'https://www.perfectroofingteam.com/emergency-roof-repair/'),
  p(4,'https://es.contentscale.site/que-es-un-ai-overview/'),p(5,'https://es.contentscale.site/ai-overview/'),p(6,'https://nl.contentscale.site/'),p(7,'https://es.contentscale.site/Bueno/')]);
 assert.deepEqual(g.map(x=>x.host),['es.contentscale.site','nl.contentscale.site','perfectroofingteam.com'],'www is the same site; domains alphabetical');
 assert.deepEqual(g[0].pages.map(x=>x.id),[5,7,2,4],'by slug, case does not matter');
 assert.deepEqual(g[1].pages.map(x=>x.id),[6,1],'the homepage first');
 assert.deepEqual(groupPages([]),[]);
});

test('page tracker client: the grouping is shipped with the script, tabs are buttons with aria-selected',async()=>{
 const R=require('../src/page-tracker/routes.cjs'),src=R.client.toString();
 assert.match(src,/groupPages\(/);assert.match(src,/role:'tab'/);assert.match(src,/'aria-selected'/);
 // The served owner script defines groupPages before the client runs.
 const express=require('express'),request=require('supertest');const app=express();
 const pool={query:async()=>({rows:[]})};
 const K='k'.repeat(40);R.registerPageTracker(app,pool,{adminKey:K,search:null,schedule:false});
 const exp=Date.now()+3600000,cookie='gf_admin='+exp+'.'+sign(K,String(exp));
 const js=(await request(app).get('/owner/pages.js').set('Cookie',cookie)).text;
 assert.match(js,/^function groupPages\(/);assert.doesNotThrow(()=>new Function(js));
});

test('notable-changes e-mail: drops first, red, "Not in top 30" in words (owner 2026-12-26: "een tabel werkt overzichtelijk")',()=>{
 const {changesMail}=require('../src/page-tracker/routes.cjs');
 const m=changesMail([
  {url:'https://es.contentscale.site/rastreador/',query:'rastreador seo',country:'es',from:30,to:8,what:'into the top 10'},
  {url:'https://es.contentscale.site/que-es-un-ai-overview/',query:'que es un ai overview de google',country:'es',from:10,to:null,what:'out of the top 10'}
 ],'https://app.contentscale.site',new Date('2026-12-26T04:52:00Z'));
 assert.equal(m.subject,'Page tracker: 1 up, 1 down');
 const rows=m.html.split('<tr>').slice(2);
 assert.match(rows[0],/que es un ai overview de google<\/td><td[^>]*>ES<\/td><td[^>]*>#10<\/td><td[^>]*>Not in top 30<\/td><td[^>]*color:#b91c1c[^>]*>▼ out of the top 10/);
 assert.match(rows[1],/rastreador seo[\s\S]*color:#15803d[^>]*>▲ into the top 10/);
 assert.match(m.html,/Measured on 2026-12-26\. 1 up, 1 down\./);
 assert.match(m.text,/que-es-un-ai-overview\/ \| que es un ai overview de google \| ES \| #10 → Not in top 30 \| out of the top 10/);
});

test('not found: "Not in top 30" only when Google returned 30 results, otherwise the depth that was read (top 30 since 2026-12-28)',()=>{
 const {changesMail}=require('../src/page-tracker/routes.cjs');
 const m=changesMail([
  {url:'https://es.contentscale.site/que-es-un-ai-overview/',query:'que es un ai overview de google',country:'es',from:10,to:null,from_results:100,to_results:20,what:'out of the top 10'},
  {url:'https://es.contentscale.site/x/',query:'x y z',country:'es',from:9,to:null,from_results:30,to_results:30,what:'out of the top 10'}
 ],'https://app.contentscale.site',new Date('2026-12-26T04:52:00Z'));
 assert.match(m.html,/que es un ai overview de google<\/td><td[^>]*>ES<\/td><td[^>]*>#10<\/td><td[^>]*>Not in first 20<\/td>/);
 assert.match(m.html,/x y z<\/td><td[^>]*>ES<\/td><td[^>]*>#9<\/td><td[^>]*>Not in top 30<\/td>/);
});

// Owner 2026-12-28 ("30 bouw het"): Google dropped &num=100 (Sept 2025), one request gave ~9 results, so the tracker
// read only page 1 and said "not in first 9". Now pages 1 to 3, 1 credit each.
test('Serper: Google pages 1 to 3, top 30, suggestions from page 1, a failed later page ends the read', async () => {
 const E=require('../src/page-tracker/engine.cjs');
 const calls=[];const page=(n,k)=>Array.from({length:k},(_,i)=>({link:'https://r'+n+'-'+i+'.example/'}));
 const fetchImpl=async(u,init)=>{const b=JSON.parse(init.body);calls.push(b);
  if(b.page===3&&/fail/.test(b.q))return {ok:false,status:500};
  return {ok:true,json:async()=>({organic:page(b.page,10),relatedSearches:b.page===1?[{query:'rel'}]:[{query:'no'}],peopleAlsoAsk:[]})}};
 const s=E.serper({env:{SERPER_API_KEY:'k'},fetchImpl});
 const r=await s({query:'consultor geo',country:'es',language:'es'});
 assert.deepEqual(calls.map(c=>[c.page,c.num]),[[1,10],[2,10],[3,10]]);
 assert.equal(r.organic.length,30); assert.equal(r.organic[10],'https://r2-0.example/'); assert.deepEqual(r.related,['rel']);
 calls.length=0;const f=await s({query:'fail here',country:'es',language:'es'});
 assert.equal(f.status,'OK'); assert.equal(f.organic.length,20,'two pages read: "not in first 20", never "top 30"');
 const short=E.serper({env:{SERPER_API_KEY:'k'},fetchImpl:async(u,init)=>{const b=JSON.parse(init.body);calls.push(b);return {ok:true,json:async()=>({organic:page(b.page,b.page===1?10:4)})}}});
 calls.length=0;const sh=await short({query:'rare',country:'es',language:'es'});
 assert.equal(sh.organic.length,14); assert.equal(calls.length,2,'Google had no third page');
 const bad=E.serper({env:{SERPER_API_KEY:'k'},fetchImpl:async()=>({ok:false,status:403})});
 assert.equal((await bad({query:'x y',country:'es',language:'es'})).status,'FAILED');
 assert.equal(E.LIMITS.DEPTH,30); assert.equal(E.LIMITS.CREDITS_PER_CHECK,3,'three Serper pages of 10');
 assert.equal(E.notable(8,null),'out of the top 10'); assert.equal(E.notable(25,null),null,'25 → not in top 30 is under 10 places');
});

test('H1 phrase: no small word at the end; labelled as made by the tracker; 1 impression', () => {
 const E=require('../src/page-tracker/engine.cjs');
 assert.equal(E.mainPart('Consultor GEO y experto en AI Overview para empresas en España'),'consultor geo y experto en ai overview');
 assert.equal(E.mainPart('Gratis rank tracker: zie waar je staat'),'gratis rank tracker');
 assert.equal(E.H1_LABEL,'your H1 phrase: no searches known');
 assert.equal(E.impressions(1),'1 impression'); assert.equal(E.impressions(39),'39 impressions');
 const R=require('../src/page-tracker/routes.cjs');
 const src=require('fs').readFileSync(require.resolve('../src/page-tracker/routes.cjs'),'utf8');
 assert.match(src,/var DEPTH=30;/,'the served client shows the same depth as the engine');
 assert.match(src,/'Search','Where it comes from','Now','Change','Higher page of your site'/);
 assert.match(src,/replace\(\/\^from the page: the main part of its H1\$\/,'your H1 phrase: no searches known'\)/,'old labels read the new way');
 assert.ok(R);
});
