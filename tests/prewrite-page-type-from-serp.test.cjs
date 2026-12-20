'use strict';
// Owner 2026-12-14, package "Paginatype uit Google" (after the review of the brief "Doorzichtig en transparant zeil"):
// the SERP check knew tools, guides and services, not shops, so page_type stayed null while Google showed shop and
// category pages, and the brief planned a stand-alone guide of 2,600 words. Now shop, category and product pages are
// recognised, the page type and placement follow them (with or without a website), and the generator is told.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const q = require('../src/prewrite-quality.cjs');
const ro = require('../src/prewrite-research-only.cjs');
const review = require('../src/prewrite-brief-review.cjs');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'index.js'), 'utf8');
const brief = () => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'prewrite-brief-doorzichtig-zeil-4.json'), 'utf8'));

// The kind of top 10 the requester described: almost all shop and category pages.
const SHOP_SERP = [
  { url: 'https://www.afdekzeilen.nl/transparant-afdekzeil-veranda-terras/', title: 'Transparant afdekzeil kopen? | Afdekzeilen.nl', snippet: 'Bestel transparant zeil voor veranda en terras. Gratis verzending vanaf € 50.' },
  { url: 'https://www.dekzeilenshop.nl/nl/maatwerk/transparant-pvc-dekzeil/', title: 'Transparant PVC dekzeil op maat', snippet: 'Op maat gemaakt, 630 gr/m². Direct online bestellen.' },
  { url: 'https://www.bol.com/nl/nl/l/afdekzeilen/12345/', title: 'Doorzichtig zeil | Afdekzeilen | bol', snippet: 'Op voorraad, morgen in huis.' },
  { url: 'https://www.esvocampingshop.com/doorzichtig-zeil', title: 'Doorzichtig zeil kopen? | ESVO Campingshop', snippet: 'Glashelder raamzeil per 10 cm.' },
  { url: 'https://www.gamma.nl/assortiment/tafelzeil-transparant-per-cm/p/B625354', title: 'Tafelzeil transparant per cm', snippet: '€ 1,99 per 10 cm.' },
  { url: 'https://verandazeil.com/doorzichtig-zeil-voor-je-overkapping/', title: 'Doorzichtig zeil voor je overkapping: waar let je op?', snippet: 'Lees waar je op let bij het kiezen.' },
  { url: 'https://www.amazon.nl/Transparant-Waterdicht-Doorzichtig/dp/B0DF5C19P2', title: 'Transparant zeil waterdicht', snippet: 'Gratis bezorging.' },
  { url: 'https://www.tafelzeilshop.nl/categorie/transparant-tafelzeil/', title: 'Transparant tafelzeil op maat', snippet: 'Achteraf betalen.' }
];
const INFO_SERP = [
  { url: 'https://nl.wikipedia.org/wiki/Polyvinylchloride', title: 'Polyvinylchloride - Wikipedia', snippet: 'Polyvinylchloride is een kunststof.' },
  { url: 'https://www.kunststofinfo.nl/pvc-uitleg', title: 'Wat is PVC? Uitleg over pvc-folie', snippet: 'Alles over de eigenschappen van pvc.' },
  { url: 'https://www.bouwen.nl/gids/zeil', title: 'Gids: zeil kiezen voor buiten', snippet: 'Waar let je op?' }
];

test('shop, category and product pages in the top 10 are recognised', () => {
  const f = q.serpFormats(SHOP_SERP);
  assert.equal(f.primary, 'category_page');
  assert.equal(f.shop_count, 7);
  assert.equal(f.rows_seen, 8);
  assert.equal(f.evidence.find(e => /gamma/.test(e.url)).format, 'product_page');
  assert.equal(f.evidence.find(e => /bol\.com/.test(e.url)).format, 'category_page');
  const i = q.serpFormats(INFO_SERP);
  assert.equal(i.primary, 'editorial_help');
  assert.equal(i.shop_count, 0);
  // Tools are still tools.
  assert.equal(q.serpFormats([{ url: 'https://a.example/seo-checker', title: 'SEO checker', snippet: 'Enter your website URL and run the scan.' }]).primary, 'interactive_tool');
});

test('the page type follows the shops in Google, whatever the intent label', () => {
  const plan = q.intentPlan('informational', q.serpFormats(SHOP_SERP), [], 'CREATE_NEW_PAGE');
  assert.equal(plan.page_type, 'category_page');
  assert.equal(plan.serp_shop_pages, 7);
  assert.equal(plan.serp_pages_seen, 8);
  assert.equal(q.intentPlan('informational', q.serpFormats(INFO_SERP), [], 'CREATE_NEW_PAGE').page_type, 'editorial_help');
  // Fewer than half shops: no category page.
  assert.equal(q.intentPlan('commercial', q.serpFormats([...INFO_SERP, SHOP_SERP[0]]), [], 'CREATE_NEW_PAGE').page_type, null);
});

test('research only: the shops in Google put the buying guide on the category page, with the count, once', () => {
  const b = brief(); b.research_only = true; b.search_intent.primary = 'informational'; b.search_intent.auto_detected = 'informational';
  b.intent_plan = q.intentPlan('informational', q.serpFormats(SHOP_SERP), [], 'CREATE_NEW_PAGE');
  ro.serpPlacement(b);
  assert.equal(b.content_decision.placement, 'CATEGORY_PAGE_FIRST');
  assert.match(b.content_decision.reason, /In de zoekresultaten staan 7 van de 8 herkende pagina’s als webshop-, categorie- of productpagina/);
  const steps = b.action_plan.length;
  ro.serpPlacement(b); ro.researchOnlyAdvice(b);
  assert.equal(b.action_plan.length, steps, 'running it again adds no step');
  assert.equal(b.action_plan.filter(a => /^Verkoopt u dit product\?/.test(a.action)).length, 1);
});

test('with a website: a new page among shops becomes the category page, and a site that does not sell is warned', () => {
  const b = brief(); b.research_only = false; b.content_decision = { recommended_treatment: 'CREATE_NEW_PAGE', reason: 'Er is nog geen pagina.' };
  b.intent_plan = q.intentPlan('commercial', q.serpFormats(SHOP_SERP), [], 'CREATE_NEW_PAGE');
  ro.serpPlacement(b);
  assert.equal(b.content_decision.placement, 'CATEGORY_PAGE_FIRST');
  assert.equal(b.content_decision.recommended_treatment, 'CREATE_NEW_PAGE');
  assert.match(b.content_decision.reason, /^Er is nog geen pagina\. In de zoekresultaten staan 7 van de 8/);
  assert.match(b.content_decision.reason, /Verkoopt u dit product niet, dan maakt een losse gids weinig kans tussen deze webshops\./);
  // Expanding an existing page stays as it is.
  const e = brief(); e.research_only = false; e.content_decision = { recommended_treatment: 'EXPAND_EXISTING_PAGE', reason: 'Breid /zeil/ uit.' };
  e.intent_plan = q.intentPlan('commercial', q.serpFormats(SHOP_SERP), [], 'EXPAND_EXISTING_PAGE');
  ro.serpPlacement(e);
  assert.equal(e.content_decision.placement, undefined);
  assert.equal(e.content_decision.reason, 'Breid /zeil/ uit.');
  // An informational Google: no placement.
  const i = brief(); i.research_only = false; i.content_decision = { recommended_treatment: 'CREATE_NEW_PAGE', reason: 'x' };
  i.search_intent.primary = 'informational';
  i.intent_plan = q.intentPlan('informational', q.serpFormats(INFO_SERP), [], 'CREATE_NEW_PAGE');
  ro.serpPlacement(i);
  assert.equal(i.content_decision.placement, undefined);
});

test('the generator is told what Google shows, and the placement runs after the page type is known', () => {
  const p = ro.serpFormatPrompt(q.serpFormats(SHOP_SERP));
  assert.match(p, /SERP FORMAT: 7 of the 8 recognised top results are shop, category or product pages/);
  assert.match(p, /buying guide that sits on a category page, below the products/);
  assert.equal(ro.serpFormatPrompt(q.serpFormats(INFO_SERP)), '');
  assert.match(SRC, /\+ _pwbPlacement\.serpFormatPrompt\(_observedFormats\)/);
  // _pwbResearchOnly is the generator's own yes/no for "no website"; the module has its own name (a clash broke the start).
  assert.equal((SRC.match(/const _pwbResearchOnly\b/g) || []).length, 1);
  const plan = SRC.indexOf('brief.intent_plan=_pwbQuality.intentPlan(');
  // Since 2026-12-20 with the report language (the brief's own language is only set later in the generator).
  const place = SRC.indexOf('_pwbPlacement.serpPlacement(brief,language)');
  assert.ok(plan > 0 && place > plan, 'placement after the page type');
  assert.doesNotMatch(SRC, /require\('\.\/prewrite-research-only\.cjs'\)\.researchOnlyAdvice\(brief\)/, 'one call, not two');
  assert.match(SRC, /shop, category or product page\(s\) in the top/);
});

test('the shop count reads in Dutch and Spanish, and the guide flag stays away once placed', () => {
  const b = brief(); b.search_intent.evidence = ['7 shop, category or product page(s) in the top 8'];
  ro.localizeReport(b);
  assert.equal(b.search_intent.evidence[0], '7 webshop-, categorie- of productpagina’s in de top 8');
  const e = brief(); e.language = 'es'; e.search_intent.evidence = ['7 shop, category or product page(s) in the top 8'];
  ro.localizeReport(e);
  assert.equal(e.search_intent.evidence[0], '7 páginas de tienda, categoría o producto entre los 8 primeros');
  const r = brief(); r.research_only = true; r.intent_plan = q.intentPlan('commercial', q.serpFormats(SHOP_SERP), [], 'CREATE_NEW_PAGE');
  ro.serpPlacement(r); review.reviewBrief(r);
  assert.ok(!r.brief_review.flags.some(f => f.code === 'GUIDE_FOR_BUYING_SEARCH'));
});
