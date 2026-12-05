'use strict';
// Owner 2026-12-05: a step-by-step guide in Free Growth that explains every step and sends you to the next one, for the
// owner/admin only (visitors later, when it works well). The server adds it only with the owner session.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {ownerGuide,STEPS,T}=require('../src/growth-free/owner-guide.cjs');
const routes=fs.readFileSync(path.join(__dirname,'../src/growth-free/routes.cjs'),'utf8');
let chromium=null;try{({chromium}=require('playwright'))}catch(e){}

test('every step has a title, what you do and why, in English, Dutch and Spanish',()=>{
 for(const lang of ['en','nl','es'])for(const page of Object.keys(STEPS))for(const s of STEPS[page]){
  assert.equal(T[lang][s.k].length,3,lang+' '+s.k);
  for(const x of T[lang][s.k])assert.ok(x.trim().length>3,lang+' '+s.k);
 }
 for(const k of ['guide','step','what','why','prev','show','next','done','close','reopen'])for(const lang of ['nl','es'])assert.notEqual(T[lang][k],T.en[k],lang+' '+k+' is translated');
 assert.equal(T.nl.next,'Volgende →');
 // Owner 2026-12-05: the guide follows the quality gate and the effort / copy check.
 assert.deepEqual(STEPS.result.slice(0,4).map(s=>s.k),['decision','weak','links','effort'],'in the order of the page');
 assert.match(T.nl.decision[1],/zonder gekopieerde tekst/);assert.match(T.nl.effort[2],/30%/);assert.match(T.es.weak[0],/respuestas clave/);assert.equal(T.es.show,'Muéstramelo');
});

test('the guide is one self-contained block, excluded from the page translator, with no closing tag inside its data',()=>{
 const h=ownerGuide('result','nl');
 assert.match(h,/^<div id="ownerGuide" data-no-translate aria-live="polite"><\/div><style>/);
 assert.equal((h.match(/<\/script>/g)||[]).length,1);
 assert.equal(ownerGuide('nope','nl'),'');
 assert.match(ownerGuide('form','xx'),/"guide":"Guide"/,'unknown language falls back to English');
});

test('the server adds the guide only for the owner session',()=>{
 assert.match(routes,/\$\{cfg&&cfg\.ownerGuide\|\|''\}<\/body>/);
 assert.match(routes,/ownerGuide:owner&&owner\.signedIn\?ownerGuide\('form',lang\):''/);
 assert.match(routes,/ownerGuide:cfg\.wordPressPreviewOwner\?ownerGuide\('result',lang\):''/);
});

test('browser: steps, "Show me", next and close; parts that are not on the page are skipped',{skip:!chromium&&'Playwright not installed',timeout:60000},async t=>{
 const html='<!doctype html><html><body><main><input id="url"><details id="freeExtraSources"><summary>x</summary><div style="height:1400px"></div><p>in</p></details><button id="freePrimaryRun">Start</button></main>'+ownerGuide('form','nl')+'</body></html>';
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage();
 await page.setContent(html);
 const card=page.locator('#ownerGuide .og-card');
 await card.waitFor();
 assert.match(await card.innerText(),/Stap 1 van 3/,'query, market and Search Console are not on this page: skipped');
 assert.match(await card.innerText(),/De pagina/);
 // The panel never blocks the page (owner e2e: the guide covered "Sign out"): text lets clicks through, the page gets room.
 assert.equal(await page.$eval('#ownerGuide .og-card',e=>getComputedStyle(e).pointerEvents),'none');
 assert.equal(await page.$eval('#ownerGuide .og-main',e=>getComputedStyle(e).pointerEvents),'auto');
 assert.equal(await page.$eval('body',b=>b.classList.contains('og-room')),true);
 await page.click('#ownerGuide .og-main');
 assert.match(await card.innerText(),/Stap 2 van 3[\s\S]*Extra bewijs/);
 assert.equal(await page.$eval('#freeExtraSources',d=>d.open),true,'Next opens the part it explains');
 assert.equal(await page.$eval('#freeExtraSources',d=>d.classList.contains('og-focus')),true);
 await page.click('#ownerGuide .og-x');
 assert.equal(await page.locator('#ownerGuide .og-pill').innerText(),'Gids');
 assert.equal(await page.$eval('body',b=>b.classList.contains('og-room')),false,'closed: no extra room');
 await page.click('#ownerGuide .og-pill');
 assert.match(await card.innerText(),/Stap 2 van 3/,'reopens where you left it');
 await page.click('#ownerGuide .og-main');await page.click('#ownerGuide .og-main');
 assert.equal(await page.locator('#ownerGuide .og-pill').count(),1,'Done closes the guide');
});
