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
 for(const tab of ['overview','connect','audit','links','metadata'])assert.match(page.text,new RegExp('data-tab="'+tab+'"'));
 assert.match(page.text,/<script src="\/wp-connect-i18n\.js\?v=1" defer><\/script><script src="\/wp-connect-preview\.js\?v=wp-connect-i18n" defer><\/script><script src="\/wp-connect\.js\?v=2" defer><\/script>/);
 assert.doesNotMatch(page.text,/<script>(?!<\/script>)/,'no inline script');
 assert.match(page.text,/href="\/growth\/wordpress\/connect"/);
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
 const vm=require('node:vm');const dict=fs.readFileSync(path.join(__dirname,'..','public','wp-connect-i18n.js'),'utf8');
 for(const lang of ['en','es']){
  const w={document:{documentElement:{lang}}};w.window=w;vm.runInNewContext(dict,w);
  for(const m of src.matchAll(/L\('((?:[^'\\]|\\.)*)'\)/g)){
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
