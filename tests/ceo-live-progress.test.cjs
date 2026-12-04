'use strict';
// Owner 2026-12-04: large sites take longer — say so; and while waiting, show what ContentScale already found in the
// sitemap (facts the owner may not expect an outsider to know). EN/NL/ES.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
let src=fs.readFileSync(path.resolve(__dirname,'../src/index.js'),'utf8');
const a=src.indexOf('const _ceoProgress=new Map();'),b=src.indexOf("app.post('/api/ceo-report/start'",a);
assert.ok(a>0&&b>a,'progress block moved');
let route;const ctx={Map,Date,URL,Number,String,Object,Math,isFinite,app:{get:(p,h)=>{route=h}}};
vm.runInNewContext(src.slice(a,b)+';globalThis.set=_ceoProgressSet;globalThis.facts=_ceoSitemapFacts;globalThis.pid=_ceoProgressId;',ctx);

test('sitemap facts: count, languages, biggest sections, stale pages, newest update',()=>{
 const old='2023-01-01',now=new Date().toISOString().slice(0,10);
 const e=[...Array(30)].map((_,i)=>({loc:'https://x.example/en/blog/p'+i,lastmod:i<20?old:now})).concat([...Array(5)].map((_,i)=>({loc:'https://x.example/ar/services/s'+i,lastmod:''})));
 const f=JSON.parse(JSON.stringify(ctx.facts(e,'https://x.example')));
 assert.equal(f.urls,35);assert.deepEqual(f.languages.sort(),['ar','en']);
 assert.deepEqual(f.top_sections[0],{name:'blog',count:30});assert.equal(f.not_updated_12m,20);assert.equal(f.dated,30);assert.equal(f.newest,now);
 assert.equal(ctx.facts([],'https://x.example'),null);
});
test('progress endpoint: only random ids, merges facts, no-store, unknown id is harmless',()=>{
 assert.equal(ctx.pid('abc'),'');assert.equal(ctx.pid('../../etc'),'');const id='a'.repeat(32);assert.equal(ctx.pid(id),id);
 ctx.set(id,{stage:'crawling',facts:{sitemap:{urls:1200}}});ctx.set(id,{stage:'selected',facts:{weakest_path:'/x/',weakest_score:41}});
 let out,hdr={};const res={set:(k,v)=>{hdr[k]=v},json:o=>{out=JSON.parse(JSON.stringify(o))}};
 route({params:{id}},res);assert.equal(hdr['Cache-Control'],'no-store');assert.equal(out.stage,'selected');assert.equal(out.facts.sitemap.urls,1200);assert.equal(out.facts.weakest_score,41);
 route({params:{id:'b'.repeat(32)}},res);assert.equal(out.stage,'starting');
});
test('server wires progress through discovery, selector and start handler',()=>{
 assert.match(src,/req\._ceoProgress=progressSet;/);assert.match(src,/typeof _ceoProgressSet==='function'\)_ceoProgressSet\(progressId,patch\)/);
 assert.match(src,/progress\(\{stage:'crawling',facts:\{sitemap_found:sitemapFound,sitemap_source:sitemapSource\|\|null,sitemap_partial:sitemapChildTotal>sitemapChildRead,sitemap_declared_broken:brokenDeclared,sitemap:_ceoSitemapFacts\(sitemapEntries,origin\)\}\}\)/);
 assert.match(src,/req\._ceoProgress\(\{stage:'selected',facts:\{pages_prechecked:scores\.length/);
});

src=require('../scripts/fix-ceo-form-validation.cjs').patch(require('../scripts/fix-ceo-domain-validation.cjs').patch(src));
const ra=src.indexOf("app.get(['/quick-scan/start','/ceo'"),rb=src.indexOf("res.type('html').send(localizedMeta",ra),re=src.indexOf('});',rb)+3;
let handler;vm.runInNewContext(src.slice(ra,re),{app:{get:(p,h)=>{handler=h}},pool:{query:async()=>({rows:[]})},_pqsEnsureCampaignLinks:async()=>{},_pqsResolveLanguage:l=>l==='auto'?'en':l,console:{warn(){}},JSON,String,encodeURIComponent});
const page=lang=>{let out='';handler({path:'/ceo',headers:{},query:{lang}},{type(){return this},send(h){out=h}});return out;};

test('waiting copy explains that large websites take longer (EN/NL/ES)',()=>{
 assert.match(page('en'),/A website with hundreds or thousands of pages takes longer/);
 assert.match(page('nl'),/Een website met honderden of duizenden pagina’s duurt langer/);
 assert.match(page('es'),/Un sitio con cientos o miles de páginas tarda más/);
 assert.match(page('en'),/progress_id:PID/);
});

let chromium=null;try{({chromium}=require('playwright'))}catch{}
test('browser: live facts appear while the report is built',{skip:!chromium&&'playwright not installed'},async()=>{
 const b=await chromium.launch();const pg=await b.newPage();const errs=[];pg.on('pageerror',e=>errs.push(String(e)));
 let calls=0;
 await pg.route('**/api/ceo-report/progress/**',r=>{calls++;r.fulfill({contentType:'application/json',body:JSON.stringify({success:true,stage:'selected',facts:{sitemap_found:true,sitemap:{urls:1248,languages:['en','ar'],top_sections:[{name:'blog',count:900}],not_updated_12m:412,newest:'2026-11-30'},pages_crawled:35,urls_found:120,pages_prechecked:18,weakest_path:'/open-account/',weakest_score:41,best_score:78}})});});
 await pg.route('**/api/ceo-report/start',r=>{setTimeout(()=>r.abort().catch(()=>{}),20000)});// stays on the waiting screen
 await pg.route('http://ceo.test/',r=>r.fulfill({contentType:'text/html',body:page('nl')}));
 await pg.goto('http://ceo.test/');await pg.fill('#url','example.com');await pg.click('#go');
 await pg.waitForFunction(()=>document.querySelectorAll('#ceoLive li').length>=8,null,{timeout:8000});
 const text=await pg.textContent('#ceoLive');
 assert.match(text,/Je sitemap bevat 1[.,]?248 URL’s\./);assert.match(text,/grote website/);assert.match(text,/\/en\/, \/ar\//);
 assert.match(text,/412 URL’s in je sitemap zijn de afgelopen 12 maanden niet bijgewerkt/);assert.match(text,/Zwakste pagina: \/open-account\/ \(voorcheck 41\/100\)/);assert.match(text,/78\/100/);
 assert.match(await pg.textContent('#ceoBusyMsg'),/Zwakste pagina gevonden/);assert.match(await pg.textContent('#ceoElapsed'),/Verstreken 0:0\d/);
 assert.ok(calls>=1);assert.deepEqual(errs,[]);await b.close().catch(()=>{});
});
