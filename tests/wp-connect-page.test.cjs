'use strict';
// Owner 2026-12-03: WP Connect becomes one product, "netjes en professioneel, maar ook handig en simpel", like WPVibe
// but with ContentScale's safe workflow. "Wat ik nu heb van Codex moet eruit, want het staat op de pagina van Free Growth."
// - /wp-connect: one owner-only screen with tabs Overview, Connect, Link audit, Internal links, Metadata.
// - Free Growth and Free Pre-Write no longer carry WordPress tools; the owner gets one "Open in WP Connect" link that
//   takes the report along (in the address hash, never sent to the server). Visitors see nothing.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const express=require('express');
const request=require('supertest');
const {sign}=require('../src/owner-session.cjs');
const {registerWpConnectPage}=require('../src/wp-connect-page.cjs');

const KEY='w'.repeat(40);
const owner=()=>{const exp=String(Date.now()+60000);return 'gf_admin='+exp+'.'+sign(KEY,exp)};
function app(){const a=express();a.use(express.static(path.join(__dirname,'..','public')));registerWpConnectPage(a);return a}
async function asOwner(fn){const prev=process.env.GROWTH_FREE_ADMIN_KEY;process.env.GROWTH_FREE_ADMIN_KEY=KEY;try{return await fn()}finally{if(prev===undefined)delete process.env.GROWTH_FREE_ADMIN_KEY;else process.env.GROWTH_FREE_ADMIN_KEY=prev}}

test('/wp-connect is the owner\'s one screen; visitors get no tools; the old audit address leads there',async()=>asOwner(async()=>{
 const a=app();
 const visitor=await request(a).get('/wp-connect').expect(403);
 assert.doesNotMatch(visitor.text,/wp-connect\.js/);
 const page=await request(a).get('/wp-connect?lang=nl').set('Cookie',owner()).expect(200);
 assert.match(page.headers['content-security-policy'],/script-src 'self'/);
 assert.match(page.headers['cache-control'],/no-store/);
 for(const tab of ['overview','connect','audit','place','links','metadata'])assert.match(page.text,new RegExp('data-tab="'+tab+'"'));
 assert.match(page.text,/<script src="\/wp-connect-i18n\.js\?v=5" defer><\/script><script src="\/wp-connect-preview\.js\?v=audit-overview" defer><\/script><script src="\/wp-connect\.js\?v=2" defer><\/script>/);
 assert.doesNotMatch(page.text,/<script>(?!<\/script>)/,'no inline script');
 assert.match(page.text,/href="\/growth\/wordpress\/connect"/);
 assert.match(page.text,/<script src="\/wp-connect-sites\.js\?v=4" defer><\/script>/);
 assert.match(page.text,/href="\/wp-connect\/contentscale-connect\.zip" download/);
 const old=await request(a).get('/growth/wordpress/link-audit').set('Cookie',owner()).expect(302);
 assert.equal(old.headers.location,'/wp-connect#audit');
}));

test('Free Growth and Free Pre-Write no longer carry the WordPress tools; the owner gets one link to WP Connect',()=>{
 const growth=fs.readFileSync(path.join(__dirname,'..','src','growth-free','routes.cjs'),'utf8');
 for(const gone of ['wp-connect-preview.js','wpInternalLinks','wpMetadataTest','data-wp-preview-slot','WordPressMetadataPreview','Linkaudit voor klanten'])
  assert.ok(!growth.includes(gone),'Free Growth still has '+gone);
 assert.match(growth,/if\(WP_PREVIEW_OWNER\)h\+='<p class="wp-connect-open"><a href="\/wp-connect#links&report='\+encodeURIComponent\(WP_PREVIEW_ID\)\+'&k='\+encodeURIComponent\(WP_PREVIEW_KEY\)\+'">Open in WP Connect →<\/a><\/p>'/);
 const prewrite=fs.readFileSync(path.join(__dirname,'..','src','free-prewrite.cjs'),'utf8');
 assert.ok(!prewrite.includes('wp-connect-preview.js'));
 const client=fs.readFileSync(path.join(__dirname,'..','public','free-prewrite.js'),'utf8');
 assert.ok(!client.includes('WordPressMetadataPreview'));
 assert.match(client,/'\/wp-connect#metadata&brief='\s*\+\s*encodeURIComponent\(sourceKey\)/);
});

let chromium=null;try{({chromium}=require('playwright'))}catch{}
test('browser: tabs switch; a Free Growth report link opens Internal links, a brief link opens Metadata',{skip:!chromium&&'Playwright not installed',timeout:60000},async()=>asOwner(async()=>{
 const a=app();
 const srv=a.listen(0),base='http://127.0.0.1:'+srv.address().port;
 const browser=await chromium.launch();
 try{
  const ctx=await browser.newContext();const [name,value]=owner().split('=');await ctx.addCookies([{name,value,url:base}]);
  const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/api/free-pre-write/result',r=>r.fulfill({contentType:'application/json',body:JSON.stringify({success:true,status:'open',target:{mode:'EXPAND',url:'https://nl.contentscale.site/seo-check/'}})}));
  await page.goto(base+'/wp-connect?lang=nl');
  await page.locator('#tab-overview').waitFor({state:'visible'});
  assert.equal(await page.locator('#tab-audit').isVisible(),false);
  await page.click('[data-tab="audit"]');
  await page.locator('#tab-audit form').waitFor({state:'visible'});
  assert.match(page.url(),/#audit$/);
  // A Free Growth report link: the Internal links tool opens for that report.
  await page.goto(base+'/wp-connect?lang=nl#links&report=abcdefghijkl&k=keykeykeykeykeykeykeykeyk');
  await page.locator('#tab-links summary').waitFor({state:'visible'});
  assert.match(await page.locator('#tab-links').innerText(),/WP Connect · Interne links/);
  // Pasting a report link does the same.
  await page.goto(base+'/wp-connect?lang=nl#links');
  await page.fill('#links-report','https://app.contentscale.site/free-growth/r/abcdefghijkl?k=keykeykeykeykeykeykeykeyk');
  await page.click('#links-open');
  await page.locator('#tab-links summary').waitFor({state:'visible'});
  // A Free Pre-Write brief link: the metadata preview for its existing page.
  await page.goto(base+'/wp-connect?lang=nl#metadata&brief='+'b'.repeat(64));
  await page.locator('#tab-metadata summary').waitFor({state:'visible'});
  assert.match(await page.locator('#tab-metadata').innerText(),/https:\/\/nl\.contentscale\.site\/seo-check\//);
  assert.deepEqual(errors,[]);
 }finally{await browser.close();srv.close()}
}));

// Owner 2026-12-03: "Engels, Nederlands en Spaans". The page and the tools follow ?lang= (else the browser language,
// else English); switching keeps the open tab and report. The confirmation word follows the language too.
test('WP Connect in English, Dutch and Spanish',async()=>asOwner(async()=>{
 const a=app();
 const want={en:['Overview','Link audit','WordPress changes, safe and verifiable'],nl:['Overzicht','Linkaudit','WordPress-wijzigingen, veilig en controleerbaar'],es:['Resumen','Auditoría de enlaces','Cambios en WordPress, seguros y verificables']};
 for(const [lang,texts] of Object.entries(want)){
  const html=(await request(a).get('/wp-connect?lang='+lang).set('Cookie',owner()).expect(200)).text;
  assert.match(html,new RegExp('<html lang="'+lang+'">'));
  for(const t of texts)assert.ok(html.includes(t),lang+': '+t);
 }
 assert.match((await request(a).get('/wp-connect').set('Cookie',owner()).set('Accept-Language','es-ES,es;q=0.9').expect(200)).text,/<html lang="es">/);
 assert.match((await request(a).get('/wp-connect').set('Cookie',owner()).set('Accept-Language','fr-FR').expect(200)).text,/<html lang="en">/);
 // Every Dutch text of the tools has an English and a Spanish version.
 const src=fs.readFileSync(path.join(__dirname,'..','public','wp-connect-preview.js'),'utf8')+fs.readFileSync(path.join(__dirname,'..','public','wp-connect.js'),'utf8');
 const sites=fs.readFileSync(path.join(__dirname,'..','public','wp-connect-sites.js'),'utf8');
 // The client-site screen: its texts and its message and status tables (translated with L(...) when shown).
 const sitesTexts=[...sites.matchAll(/L\('((?:[^'\\]|\\.)*)'\)/g),...sites.slice(sites.indexOf('const ISSUES'),sites.indexOf('let sites')).matchAll(/: '((?:[^'\\]|\\.)*)'/g)];
 const vm=require('node:vm');const dict=fs.readFileSync(path.join(__dirname,'..','public','wp-connect-i18n.js'),'utf8');
 for(const lang of ['en','es']){
  const w={document:{documentElement:{lang}}};w.window=w;vm.runInNewContext(dict,w);
  for(const m of [...src.matchAll(/L\('((?:[^'\\]|\\.)*)'\)/g),...sitesTexts]){
   const text=vm.runInNewContext("'"+m[1]+"'");
   assert.notEqual(w.WPConnectT(text),text,lang+' missing: '+text);
  }
 }
}));

test('browser: Spanish tools, the Spanish confirmation word, and switching language keeps the report',{skip:!chromium&&'Playwright not installed',timeout:60000},async()=>asOwner(async()=>{
 const a=app();
 const srv=a.listen(0),base='http://127.0.0.1:'+srv.address().port;
 const browser=await chromium.launch();
 try{
  const ctx=await browser.newContext();const [name,value]=owner().split('=');await ctx.addCookies([{name,value,url:base}]);
  const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/wp-connect?lang=es#audit');
  await page.locator('#tab-audit form').waitFor({state:'visible'});
  assert.match(await page.locator('#tab-audit').innerText(),/Ejecutar auditoría de enlaces/);
  assert.match(await page.locator('#tab-audit').innerText(),/Sitio web del cliente/);
  await page.goto(base+'/wp-connect?lang=es#links&report=abcdefghijkl&k=keykeykeykeykeykeykeykeyk');
  await page.locator('#tab-links summary').waitFor({state:'visible'});
  assert.match(await page.locator('#tab-links').innerText(),/WP Connect · Enlaces internos/);
  await page.click('[data-lang="en"]');
  await page.waitForURL(u=>u.searchParams.get('lang')==='en');
  assert.equal(new URL(page.url()).hash,'#links&report=abcdefghijkl&k=keykeykeykeykeykeykeykeyk');
  await page.locator('#tab-links summary').waitFor({state:'visible'});
  assert.match(await page.locator('#tab-links').innerText(),/WP Connect · Internal links/);
  const src=fs.readFileSync(path.join(__dirname,'..','public','wp-connect-preview.js'),'utf8');
  assert.match(src,/const CONFIRM_WORD = \(\{en:'publish',es:'publicar'\}\)/);
  assert.ok(!/confirmation\.value\.trim\(\) !== 'publiceer'/.test(src));
  assert.deepEqual(errors,[]);
 }finally{await browser.close();srv.close()}
}));

// Owner 2026-12-03: "doen, werk ze allemaal af" — a pairing code instead of a shared password, and links (incoming and
// outgoing) on every connected client site: approve with backup, the confirmation word, then place, check and restore.
test('browser: pairing code, connected sites, and placing and restoring a link on a client site',{skip:!chromium&&'Playwright not installed',timeout:60000},async()=>asOwner(async()=>{
 const a=app();
 const srv=a.listen(0),base='http://127.0.0.1:'+srv.address().port;
 const browser=await chromium.launch();
 try{
  const ctx=await browser.newContext();const [name,value]=owner().split('=');await ctx.addCookies([{name,value,url:base}]);
  await ctx.addInitScript(()=>localStorage.setItem('adminKey','f'.repeat(64)));
  const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const calls=[];let status='PREPARED';
  const job=()=>({id:7,site_id:3,direction:'incoming',status,source:'https://client.example/services/',target:'https://client.example/audit/',anchor:'internal linking audit',paragraph:'x',public_verified:status==='APPLIED'?true:null,history:[]});
  await page.route('**/api/wp-connect/**',async route=>{
   const req=route.request(),url=new URL(req.url()),body=req.postData()?JSON.parse(req.postData()):null;
   calls.push([req.method(),url.pathname,body,req.headers()['x-admin-key']]);
   const json=data=>route.fulfill({contentType:'application/json',body:JSON.stringify({success:true,...data})});
   if(url.pathname==='/api/wp-connect/pairing-codes')return json({code:'CS-ABCDE-FGHJK',expires_at:new Date(Date.now()+900000).toISOString()});
   if(url.pathname==='/api/wp-connect/sites')return json({sites:[{id:3,origin:'https://client.example',label:'Client A',wp_user:'editor',links_live:status==='APPLIED'?1:0}]});
   if(url.pathname==='/api/wp-connect/sites/3/link-suggestions')return json({direction:body.direction,page:body.url,checked:12,existing:[],suggestions:[{source:'https://client.example/services/',target:body.url,anchor:'internal linking audit',paragraph:'Our internal linking audit shows which pages need links.',kind:'pages',source_post_id:41,review_sha256:'c'.repeat(64)}]});
   if(url.pathname==='/api/wp-connect/sites/3/link-jobs')return json({job:{id:7,status:'PREPARED'}});
   if(url.pathname==='/api/wp-connect/link-jobs')return json({jobs:[job()]});
   if(url.pathname==='/api/wp-connect/link-jobs/7/apply'){status='APPLIED';return json({job:job(),public_verified:true})}
   if(url.pathname==='/api/wp-connect/link-jobs/7/rollback'){status='ROLLED_BACK';return json({job:job(),public_verified:true})}
   return route.fulfill({status:404,contentType:'application/json',body:'{"success":false}'});
  });
  await page.goto(base+'/wp-connect?lang=nl#connect');
  await page.locator('#sites-list tr').first().waitFor();
  assert.match(await page.locator('#sites-list').innerText(),/client\.example[\s\S]*Client A[\s\S]*editor/);
  await page.fill('#pair-label','Client A');
  await page.click('#pair-make');
  await page.locator('#pair-code').filter({hasText:'CS-ABCDE-FGHJK'}).waitFor();
  assert.match(await page.locator('#pair-status').innerText(),/werkt één keer/);
  assert.deepEqual(calls.find(c=>c[1]==='/api/wp-connect/pairing-codes').slice(2),[{label:'Client A'},'f'.repeat(64)]);
  // Place links: proposal, approve with backup, the confirmation word, place, restore.
  await page.click('[data-tab="place"]');
  await page.selectOption('#place-site','3');
  await page.fill('#place-url','https://client.example/audit/');
  await page.click('#place-find');
  await page.locator('#place-suggestions mark').filter({hasText:'internal linking audit'}).waitFor();
  await page.click('#place-suggestions button');
  await page.locator('#place-jobs tr').filter({hasText:'Goedgekeurd, back-up gemaakt'}).waitFor();
  assert.deepEqual(calls.find(c=>c[1]==='/api/wp-connect/sites/3/link-jobs')[2].review_sha256,'c'.repeat(64));
  await page.click('#place-jobs button:has-text("Plaatsen")');
  assert.match(await page.locator('#place-jobs-status').innerText(),/Typ publiceer/);
  assert.ok(!calls.some(c=>c[1].endsWith('/apply')),'nothing is placed without the confirmation word');
  await page.fill('#place-confirm','publiceer');
  await page.click('#place-jobs button:has-text("Plaatsen")');
  await page.locator('#place-jobs tr').filter({hasText:'Geplaatst'}).waitFor();
  assert.match(await page.locator('#place-jobs-status').innerText(),/gecontroleerd en klopt/);
  assert.deepEqual(calls.find(c=>c[1].endsWith('/apply'))[2],{confirmation:'publiceer'});
  await page.fill('#place-confirm','publiceer');
  await page.click('#place-jobs button:has-text("Herstellen")');
  await page.locator('#place-jobs tr').filter({hasText:'Hersteld'}).waitFor();
  // English: English texts and the English confirmation word; the server still receives the fixed word.
  await page.goto(base+'/wp-connect?lang=en#place');
  assert.equal(await page.locator('#confirm-word').innerText(),'publish');
  await page.click('[name="place-direction"][value="outgoing"]');
  assert.match(await page.locator('#place-url-label').innerText(),/Page that should link onwards/);
  assert.deepEqual(errors,[]);
 }finally{await browser.close();srv.close()}
}));

// Owner 2026-12-03: "ja" to links where they move rankings (Search Console positions 5–20) and proof per link.
test('browser: Search Console opportunities lead to proposals with the query, and placed links show before/after',{skip:!chromium&&'Playwright not installed',timeout:60000},async()=>asOwner(async()=>{
 const a=app();
 const srv=a.listen(0),base='http://127.0.0.1:'+srv.address().port;
 const browser=await chromium.launch();
 try{
  const ctx=await browser.newContext();const [name,value]=owner().split('=');await ctx.addCookies([{name,value,url:base}]);
  await ctx.addInitScript(()=>localStorage.setItem('adminKey','f'.repeat(64)));
  const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const calls=[];let measured=false;
  await page.route('**/api/wp-connect/**',async route=>{
   const req=route.request(),url=new URL(req.url()),body=req.postData()?JSON.parse(req.postData()):null;
   calls.push([url.pathname,body]);
   const json=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify({success:status===200,...data})});
   if(url.pathname==='/api/wp-connect/gsc-account')return json({service_account_email:'reader@project.iam.gserviceaccount.com'});
   if(url.pathname==='/api/wp-connect/sites')return json({sites:[{id:3,origin:'https://client.example',label:null,wp_user:'editor',links_live:1,gsc_property:null}]});
   if(url.pathname==='/api/wp-connect/sites/3/gsc')return json({issues:['WP_CONNECT_GSC_NO_ACCESS'],service_account_email:'reader@project.iam.gserviceaccount.com'},409);
   if(url.pathname==='/api/wp-connect/sites/3/opportunities')return json({start_date:'2026-11-03',end_date:'2026-11-30',min_position:5,max_position:20,min_impressions:20,
    opportunities:[{url:'https://client.example/audit/',query:'internal linking audit',position:8.3,query_impressions:1420,query_clicks:4,page_impressions:1500,page_clicks:9}]});
   if(url.pathname==='/api/wp-connect/sites/3/link-suggestions')return json({direction:body.direction,page:body.url,checked:12,existing:[],suggestions:[{source:'https://client.example/services/',target:body.url,anchor:'internal linking audit',paragraph:'Our internal linking audit helps.',kind:'pages',source_post_id:41,review_sha256:'c'.repeat(64)}]});
   if(url.pathname==='/api/wp-connect/sites/3/link-jobs')return json({job:{id:8,status:'PREPARED'}});
   if(url.pathname==='/api/wp-connect/link-jobs/9/measure'){measured=true;return json({job:{}})}
   if(url.pathname==='/api/wp-connect/link-jobs')return json({jobs:[{id:9,site_id:3,direction:'incoming',status:'APPLIED',source:'https://client.example/services/',target:'https://client.example/audit/',
    anchor:'internal linking audit',paragraph:'x',public_verified:true,history:[],gsc_query:'internal linking audit',applied_at:'2026-10-01T09:00:00Z',measure_due:!measured,
    measurement:measured?{before:{start:'2026-09-03',end:'2026-09-30',page:{clicks:3,impressions:200,position:11.2},query:{query:'internal linking audit',clicks:1,impressions:80,position:9.1}},
     after:{start:'2026-10-02',end:'2026-10-29',page:{clicks:7,impressions:310,position:8.4},query:{query:'internal linking audit',clicks:3,impressions:120,position:6.2}},after_available_on:'2026-11-02'}:null}]});
   return route.fulfill({status:404,contentType:'application/json',body:'{"success":false}'});
  });
  await page.goto(base+'/wp-connect?lang=nl#connect');
  await page.locator('#gsc-account').filter({hasText:'reader@project.iam.gserviceaccount.com'}).waitFor();
  await page.fill('#sites-list input','sc-domain:client.example');
  await page.click('#sites-list button:has-text("Opslaan")');
  await page.locator('#sites-status').filter({hasText:'Geen toegang tot deze property'}).waitFor();
  assert.match(await page.locator('#sites-status').innerText(),/reader@project\.iam\.gserviceaccount\.com/);
  await page.click('[data-tab="place"]');
  await page.selectOption('#place-site','3');
  // The approved job's due measurement is requested automatically, then shown.
  await page.locator('#place-jobs').filter({hasText:'positie 9,1 → 6,2'}).waitFor();
  const jobs=await page.locator('#place-jobs').innerText();
  assert.match(jobs,/Voor \(2026-09-03 – 2026-09-30\): 3 klikken, 200 vertoningen, positie 11,2/);
  assert.match(jobs,/Na \(2026-10-02 – 2026-10-29\): 7 klikken, 310 vertoningen, positie 8,4/);
  assert.match(jobs,/seizoen en andere wijzigingen tellen ook mee/);
  await page.click('#place-opps-find');
  await page.locator('#place-opps td').filter({hasText:'internal linking audit'}).waitFor();
  assert.match(await page.locator('#place-opps').innerText(),/8,3[\s\S]*1\.420/);
  await page.click('#place-opps button');
  await page.locator('#place-suggestions mark').waitFor();
  assert.deepEqual(calls.find(c=>c[0]==='/api/wp-connect/sites/3/link-suggestions')[1],{direction:'incoming',url:'https://client.example/audit/',query:'internal linking audit'});
  await page.click('#place-suggestions button');
  await page.locator('#place-suggestions button:has-text("Goedgekeurd")').waitFor();
  assert.equal(calls.find(c=>c[0]==='/api/wp-connect/sites/3/link-jobs')[1].query,'internal linking audit');
  // English: decimal point and English words.
  await page.goto(base+'/wp-connect?lang=en#place');
  await page.selectOption('#place-site','3');
  await page.locator('#place-jobs').filter({hasText:'position 9.1 → 6.2'}).waitFor();
  assert.deepEqual(errors,[]);
 }finally{await browser.close();srv.close()}
}));

// Owner 2026-12-03: "moet beter overzichtelijk en professioneel". The audit result: summary tiles, proposal tables with
// the anchor marked in its paragraph, and one page table with counts (full lists only on request).
test('browser: the link audit result is a clear overview with tiles, proposal tables and a page table',{skip:!chromium&&'Playwright not installed',timeout:60000},async()=>asOwner(async()=>{
 const a=app();
 const srv=a.listen(0),base='http://127.0.0.1:'+srv.address().port;
 const browser=await chromium.launch();
 try{
  const ctx=await browser.newContext({viewport:{width:1280,height:900}});const [name,value]=owner().split('=');await ctx.addCookies([{name,value,url:base}]);
  await ctx.addInitScript(()=>localStorage.setItem('adminKey','f'.repeat(64)));
  const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const S='https://nl.contentscale.site';
  const report={site:S,tier:'basic',limits:{pages:5,links:5},discovery_incomplete:false,priority:[S+'/generative-engine-optimization-geo/'],
   proposals:[{source:S+'/wat-is-geo/',target:S+'/generative-engine-optimization-geo/',anchor:'generative engine optimization',heading:'Wat is GEO?',paragraph:'Met generative engine optimization word je geciteerd door AI.'}],
   outgoing_proposals:[],
   pages:[{url:S+'/',status:'checked',outgoing:[S+'/wat-is-geo/',S+'/diensten/'],incoming_from_audited_pages:[S+'/wat-is-geo/']},
    {url:S+'/generative-engine-optimization-geo/',status:'checked',outgoing:[S+'/',S+'/wat-is-geo/',S+'/diensten/'],incoming_from_audited_pages:[]},
    {url:S+'/wat-is-geo/',status:'checked',outgoing:[S+'/'],incoming_from_audited_pages:[S+'/']},
    {url:S+'/oud/',status:'unavailable'}]};
  await page.route('**/api/growth/wordpress/client-link-audit',r=>r.fulfill({contentType:'application/json',body:JSON.stringify({success:true,report})}));
  await page.goto(base+'/wp-connect?lang=nl#audit');
  await page.fill('#audit-tool input[type=url]',S+'/');
  await page.fill('#audit-tool textarea',S+'/generative-engine-optimization-geo/');
  await page.click('#audit-tool button:has-text("Voer linkaudit uit")');
  await page.locator('.audit-tiles').waitFor();
  const tiles=await page.locator('.audit-tile').allInnerTexts();
  assert.deepEqual(tiles.map(t=>t.split('\n')[0]),['3 / 4','1','0','1']);
  // Proposal table: paths, the anchor marked inside its paragraph, the heading.
  const proposal=page.locator('.audit-section').nth(0);
  assert.match(await proposal.locator('h3').innerText(),/Inkomende links naar de prioriteitspagina’s \(1\)/);
  assert.equal(await proposal.locator('tbody a').first().innerText(),'/wat-is-geo/');
  assert.equal(await proposal.locator('mark').innerText(),'generative engine optimization');
  assert.match(await proposal.innerText(),/Onder kop: Wat is GEO\?/);
  assert.match(await page.locator('.audit-section').nth(1).innerText(),/Geen voorstel/);
  // Page table: priority first with a badge and a red zero, counts instead of long lists, unavailable page muted.
  const rows=page.locator('.audit-pages tbody tr');
  assert.match(await rows.nth(0).innerText(),/\/generative-engine-optimization-geo\/\s*Prioriteit\s*0\s*3/);
  assert.equal(await rows.nth(0).locator('.count.zero').count(),1);
  assert.match(await rows.nth(3).innerText(),/\/oud\/\s*Niet gecontroleerd/);
  assert.equal(await page.locator('.audit-pages details[open]').count(),0,'full lists only on request');
  assert.equal(await page.locator('#audit-tool pre').count(),0,'no raw text dumps');
  // Select all / none controls the CSV button.
  await proposal.locator('thead input').uncheck();
  assert.equal(await page.locator('#audit-tool button:has-text("Download linkplan")').isDisabled(),true);
  await proposal.locator('thead input').check();
  assert.equal(await page.locator('#audit-tool button:has-text("Download linkplan")').isDisabled(),false);
  // A hidden field stays hidden: the label style must not override the hidden attribute (confirmation and profile
  // fields of the NL tool showed too early).
  assert.equal(await page.evaluate(()=>{const l=document.createElement('label');l.hidden=true;document.body.append(l);return getComputedStyle(l).display}),'none');
  assert.equal(await page.locator('#audit-tool button:has-text("Download linkplan")').getAttribute('class'),'secondary');
  if(process.env.WP_CONNECT_SCREENSHOT)await page.screenshot({path:process.env.WP_CONNECT_SCREENSHOT,fullPage:true});
  assert.deepEqual(errors,[]);
 }finally{await browser.close();srv.close()}
}));
