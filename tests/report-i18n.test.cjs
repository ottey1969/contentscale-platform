'use strict';
// Owner 2026-12-04: "vergeet niet in alle 3 talen allemaal" + /audit-process redesign in all languages.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const i18n=require('../src/report-i18n.cjs');
const ap=require('../src/audit-process-page.cjs');
const src=fs.readFileSync(path.resolve(__dirname,'../src/index.js'),'utf8');

test('every GRAAF recommendation title the engine can produce has NL and ES',()=>{
 const titles=[...src.matchAll(/add\(\{ title: *'([^']+)'/g)].map(m=>m[1]);
 assert.ok(titles.length>=35,'engine titles found: '+titles.length);
 for(const t of new Set(titles)){assert.ok(i18n.TITLES[t],'missing translation: '+t);assert.equal(i18n.TITLES[t].length,2);}
});
test('fixed report wording is translated; data, URLs, scripts and English stay untouched',()=>{
 const html='<h2>Why This Page Was Selected</h2><b>The weakest business page of the 7 pages I pre-checked.</b><span class="graaf-count">3 validated recommendations</span><span><b>310</b> words</span><b>1. 🚨 Critical: No H1 Heading Found</b><a href="https://x.example/Why This Page Was Selected">https://x.example/</a><script>var t=">Days 1–7<";</script><b>Days 1–7</b><b>🚨 Duplicate &lt;title&gt; Tags</b>';
 const nl=i18n.translateHtml(html,'nl'),es=i18n.translateHtml(html,'es');
 assert.match(nl,/Waarom deze pagina is gekozen/);assert.match(nl,/De zwakste bedrijfspagina van de 7 pagina’s/);assert.match(nl,/3 gevalideerde aanbevelingen/);
 assert.match(nl,/<b>310<\/b> woorden/);assert.match(nl,/1\. 🚨 Kritiek: geen H1-kop gevonden/);assert.match(nl,/<b>Dag 1–7<\/b>/);assert.match(nl,/Dubbele &lt;title&gt;-tags/);
 assert.match(nl,/href="https:\/\/x\.example\/Why This Page Was Selected"/,'attributes untouched');assert.match(nl,/var t=">Days 1–7<"/,'scripts untouched');
 assert.match(es,/Por qué se eligió esta página/);assert.match(es,/3 recomendaciones validadas/);
 assert.equal(i18n.translateHtml(html,'en'),html);
});
test('CEO report and Quick Scan apply the translation; the debug JSON record is not shown to prospects',()=>{
 assert.match(src,/out=out\.replace\(\/<details><summary>Technical evidence record \\\(admin\\\/debug\\\)<\\\/summary>/);
 assert.equal((src.match(/require\('\.\/report-i18n\.cjs'\)\.translateHtml\(out,lang\)/g)||[]).length,2);
});
test('/audit-process: four languages, everything the audit does, photo, both CTAs, no invented numbers',()=>{
 for(const lang of ['nl','en-gb','en-us','es']){
  const h=ap.renderAuditProcessPage(lang);
  assert.match(h,/<div class="art"><svg/);assert.match(h,/ottmar-francisca\.jpg/);assert.match(h,/calendly\.com\/aioeditors/);assert.match(h,/Tawk_API\.maximize/);
  assert.match(h,/hreflang="x-default"/);assert.match(h,/prefers-reduced-motion:reduce/);
  assert.equal((h.match(/class="feat rv"/g)||[]).length,6,lang);assert.equal((h.match(/<div class="dec rv"/g)||[]).length,8,lang);assert.match(h,/<code class="k7">WRITE<\/code>/,lang);
  const text=h.replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>|<[^>]+>/g,' ');
  assert.doesNotMatch(text,/\d+\s?%|€|\$\d/,'no invented numbers or prices');
 }
 assert.match(ap.renderAuditProcessPage('nl'),/Interne-linkaudit \+ linkplan/);
 for(const l of ['nl','en-gb','en-us','es'])assert.match(ap.renderAuditProcessPage(l),/GEO \+ SEO Content Architect/,l);
 assert.match(ap.renderAuditProcessPage('es'),/Pre-Write Brief y Growth/);
 assert.match(ap.renderAuditProcessPage('en-us'),/OPTIMIZE/);assert.match(ap.renderAuditProcessPage('en-gb'),/OPTIMISE/);
 assert.match(src,/require\('\.\/audit-process-page\.cjs'\)\.renderAuditProcessPage\(lang\)/);
});
// Owner 2026-12-04: /audit-process without a language gave "Cannot GET".
test('/audit-process and /audit-process/ redirect to the visitor language',()=>{
 const a=src.indexOf("app.get(/^\\/audit-process\\/?$/"),b=src.indexOf('});',a)+3;
 assert.ok(a>0,'root route exists');
 let handler;require('node:vm').runInNewContext(src.slice(a,b),{app:{get:(p,h)=>{handler=h;assert.ok(p.test('/audit-process')&&p.test('/audit-process/')&&!p.test('/audit-process/nl'));}},String});
 const go=al=>{let to;handler({headers:{'accept-language':al}},{redirect:(c,u)=>{to=u}});return to;};
 assert.equal(go('nl-NL,nl;q=0.9,en;q=0.8'),'/audit-process/nl');
 assert.equal(go('es-ES,es;q=0.9'),'/audit-process/es');
 assert.equal(go('en-GB,en;q=0.9'),'/audit-process/en-gb');
 assert.equal(go('en-US'),'/audit-process/en-us');
 assert.equal(go('de-DE'),'/audit-process/en-us');
 assert.equal(go(''),'/audit-process/en-us');
});
// Owner 2026-12-04: "discoverable voor google?" — indexable, canonical, structured data, sitemap, linked from the homepages.
test('/audit-process is discoverable: index, canonical, OG, JSON-LD, sitemap and homepage links',()=>{
 for(const lang of ['nl','en-gb','en-us','es']){
  const h=ap.renderAuditProcessPage(lang),url='https://app.contentscale.site/audit-process/'+lang;
  assert.match(h,/<meta name="robots" content="index,follow/);assert.doesNotMatch(h,/noindex/);
  assert.ok(h.includes('<link rel="canonical" href="'+url+'">'),lang);assert.ok(h.includes('<meta property="og:url" content="'+url+'">'),lang);
  const ld=JSON.parse(h.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.deepEqual(ld['@graph'].map(x=>x['@type']),['WebPage','Service','Person','BreadcrumbList']);
  assert.doesNotMatch(JSON.stringify(ld),/aggregateRating|ratingValue|"price"/,'no invented ratings or prices');
  assert.ok(src.includes("'/audit-process/"+lang+"'"),'in sitemap: '+lang);
  const title=h.match(/<title>([^<]*)/)[1],desc=h.match(/<meta name="description" content="([^"]*)/)[1];
  assert.match(title,/SEO/,'focus keyword in title');assert.match(title,/GEO/);assert.ok(title.length<=60,title);assert.ok(desc.length>=120&&desc.length<=160,'meta description length '+desc.length);
 }
 for(const [f,u] of [['index.html','/audit-process/en-us'],['nl/index.html','/audit-process/nl'],['es/index.html','/audit-process/es']])
  assert.ok(fs.readFileSync(path.resolve(__dirname,'../public/'+f),'utf8').includes('<a href="'+u+'"'),f);
});
test('/audit-process is never served stale from a cache (owner: old noindex version still live after deploy)',()=>{
 const a=src.indexOf("app.get(/^\\/audit-process\\/(nl|en-gb|en-us|es)\\/?$/"),b=src.indexOf('});',a);
 assert.match(src.slice(a,b),/res\.set\('Cache-Control','no-cache'\);/);
 assert.doesNotMatch(src.slice(a,b),/max-age=300/);
});
// Owner 2026-12-04: promote /audit-process with a card under the scanner on all three homepages.
test('homepages EN/NL/ES show the 20-Page Audit card under the scanner, in their own language',()=>{
 for(const [f,u,t] of [['index.html','/audit-process/en-us','See the 20-Page Audit'],['nl/index.html','/audit-process/nl','Bekijk de 20-Page Audit'],['es/index.html','/audit-process/es','Ver la Auditoría de 20 páginas']]){
  const h=fs.readFileSync(path.resolve(__dirname,'../public/'+f),'utf8');
  assert.equal(h.split('data-audit-card="1"').length-1,1,f);
  const i=h.indexOf('data-audit-card="1"');
  assert.ok(i>h.indexOf('id="quick-singleScanBtn"'),'after the scanner: '+f);
  const card=h.slice(i,h.indexOf('</div>\n               </div>',i));
  assert.ok(card.includes('<a href="'+u+'"')&&card.includes(t),f);
 }
});
