'use strict';
// Review by the requester of the brief "Doorzichtig en transparant zeil" (Errol, relayed by the owner 2026-12-14),
// fixture = the copied brief after #740:
// - "Advies voor dunne folies (bv.) voor tafelzeil": the sizes left, the empty "(bv.)" stayed.
// - FAQ "Hoe kies ik de juiste dikte?" kept only "Het gewicht (g/m²) geeft ook een indicatie …": no answer left.
// - Step 5 "link naar de opgegeven autoriteitsbronnen" while there are none; step 9 "Schrijf de conclusie en secties,
//   en vul de sectie in …".
// - The free brief's page reader refused every redirect (REDIRECT_LIMIT ×3), so shop pages were never read.
// - Intent "commercial, wants to buy" but a stand-alone guide page: owner chose "koopgids-advies": the buying guide goes
//   on the category page first.
// - English rules and reasons in a Dutch report.
// - Owner: competitor names stay in the research (AI answer summaries); the writer's text stays anonymous.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const nc = require('../src/prewrite-numeric-claims.cjs');
const polish = require('../src/prewrite-brief-polish.cjs');
const ro = require('../src/prewrite-research-only.cjs');
const brief = () => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'prewrite-brief-doorzichtig-zeil-4.json'), 'utf8'));

test('a point to cover loses its example sizes without an empty "(bv.)"', () => {
  const b = { language: 'nl', page_blueprint: [{ h2: 'Dikte', cover: ['Advies voor dunne folies (bv. 0,3 tot 0,5 mm) voor tafelzeil, tentramen.', 'Advies voor middelzware folies (bijv. 0,75 mm) voor veranda\'s.', 'Uitleg (e.g. 2 mm).'] }] };
  nc.removeUnverified(b, nc.unverifiedNumbers(b));
  assert.deepEqual(b.page_blueprint[0].cover, ['Advies voor dunne folies voor tafelzeil, tentramen.', 'Advies voor middelzware folies voor veranda\'s.', 'Uitleg.']);
});

test('a frequently asked question whose first sentence had no source leaves the FAQ', () => {
  const b = { language: 'nl', paa_questions: [
    { q: 'Hoe kies ik de juiste dikte transparant zeil?', a: 'Voor een veranda is 0,5 mm tot 1 mm aan te raden. Het gewicht (g/m²) geeft ook een indicatie van de stevigheid.' },
    { q: 'Hoe maak ik het schoon?', a: 'Met lauw water. Een zeil van 2 mm droogt trager.' }] };
  const removed = nc.removeUnverified(b, nc.unverifiedNumbers(b));
  assert.deepEqual(b.paa_questions.map(x => x.q), ['Hoe maak ik het schoon?']);
  assert.equal(b.paa_questions[0].a, 'Met lauw water.');
  assert.ok(removed.some(r => r.field === 'paa_questions' && /Hoe kies ik/.test(r.text)));
});

test('the action plan drops a link step without links and a clause about sections that do not exist', () => {
  const b = brief();
  polish.polishBrief(b);
  const steps = b.action_plan.map(a => a.action);
  assert.ok(!steps.some(s => /autoriteitsbronnen|externe links/i.test(s)), steps.join('\n'));
  assert.ok(steps.includes('Schrijf de conclusie.'), steps.join('\n'));
  assert.ok(steps.some(x => /met de veelgestelde vragen en hun antwoorden/.test(x)) && !steps.some(x => /\d+ PAA/.test(x)), 'no stale count of questions');
  assert.ok(steps.some(x => /^Verzamel en verwerk de snelle feiten,/.test(x)), steps.join('\n'));
  assert.deepEqual(b.action_plan.map(a => a.step), steps.map((_, i) => i + 1));
  const c = { language: 'nl', conclusion: { recap: 'x' }, action_plan: [{ step: 1, action: "Schrijf de 'conclusion' en 'first_hand_experience' secties, en vul de 'trust_signals' sectie in met de verzamelde informatie." }] };
  polish.polishBrief(c);
  assert.equal(c.action_plan[0].action, 'Schrijf de conclusie.');
});

test('the free brief reads a page behind a redirect on the same site, not one that lands on the home page', async () => {
  const SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'index.js'), 'utf8');
  const fn = SRC.match(/async function scrapeBodyText\(url, maxChars, publicReader(?:, opts = \{\})?\) \{[\s\S]*?\n\}\n/)[0];
  const ctx = { URL }; vm.runInNewContext(fn + ';this.scrape=scrapeBodyText;', ctx);
  const html = '<html><body><main>' + 'Transparant PVC zeil 0,5 mm. '.repeat(20) + '</main></body></html>';
  const reader = final => async (url, opt) => { assert.ok(opt.redirects >= 3, 'follows a normal shop redirect chain'); return { status: 200, final_url: final, html }; };
  const ok = await ctx.scrape('http://afdekzeilen.nl/maatwerk/raamzeil', 6000, reader('https://www.afdekzeilen.nl/nl/maatwerk/raamzeil/'));
  assert.match(ok.text, /Transparant PVC zeil/);
  const home = await ctx.scrape('https://www.afdekzeilen.nl/maatwerk/raamzeil', 6000, reader('https://www.afdekzeilen.nl/'));
  assert.equal(home.text, '');
  const other = await ctx.scrape('https://www.afdekzeilen.nl/maatwerk/raamzeil', 6000, reader('https://www.andere-shop.nl/maatwerk/raamzeil'));
  assert.equal(other.text, '');
});

test('research only with buying intent: the buying guide goes on the category page first', () => {
  const b = brief(); b.research_only = true;
  ro.researchOnlyAdvice(b);
  assert.equal(b.content_decision.placement, 'CATEGORY_PAGE_FIRST');
  assert.match(b.content_decision.reason, /categoriepagina/);
  assert.match(b.content_decision.reason, /\/transparant-zeil-gids\//);
  assert.match(b.action_plan[0].action, /^Verkoopt u dit product\?.*categoriepagina.*\/transparant-zeil-gids\//);
  assert.ok(!b.action_plan.some(a => /^Creëer de nieuwe pagina/.test(a.action)));
  assert.match(b.link_research.internal.reason, /geen website opgegeven/i);
  // An informational search keeps the new-page advice.
  const i = brief(); i.research_only = true; i.search_intent.primary = 'informational'; i.search_intent.auto_detected = 'informational';
  ro.researchOnlyAdvice(i);
  assert.equal(i.content_decision.placement, undefined);
  assert.match(i.action_plan[0].action, /^Creëer de nieuwe pagina/);
});

test('a Dutch report has no English rules, reasons or intent labels', () => {
  const b = brief();
  b.fact_safety.output_validation.rule = 'Unsupported quantified/performance claims were removed from paste-ready fields. Verify them in Claims & Facts, then regenerate.';
  ro.localizeReport(b);
  const texts = [b.fact_safety.rule, b.fact_safety.output_validation.rule, b.link_research.external.rule, b.link_research.external.reason,
    b.link_research.internal.rule, b.link_research.internal.reason, b.search_intent.moment_label, b.search_intent.moment_mindset,
    b.search_intent.intent_bridge, b.search_intent.secondary_requirement, b.search_intent.strategy, ...b.search_intent.evidence];
  for (const t of texts) assert.doesNotMatch(t, /\b(?:the|and|only|were|must|SERP|Keep|should|which|page)\b/, t);
  assert.equal(b.search_intent.moment_label, 'Beslismoment');
  assert.equal(b.search_intent.evidence[0], '2 signalen van een koopbeslissing in de zoekresultaten');
  const es = brief(); es.language = 'es'; ro.localizeReport(es);
  assert.equal(es.search_intent.moment_label, 'Momento de decisión');
});

test('the public view: buying-intent instructions and a localized report', () => {
  const { __test } = require('../src/free-prewrite.cjs');
  const b = brief(); b.research_only = true; ro.researchOnlyAdvice(b);
  const v = __test.view({ status: 'open', language: 'nl', keyword: b.keyword, region: 'nl', public_site: null, brief_json: b }, x => JSON.parse(JSON.stringify(x)));
  assert.match(v.instructions, /^ALLEEN ONDERZOEK — koopintentie/);
  assert.match(v.instructions, /categoriepagina/);
  assert.equal(v.brief.search_intent.moment_label, 'Beslismoment');
  assert.equal(v.editor_brief.search_intent.moment_label, 'Beslismoment');
});

test('competitor names stay in the summaries of the AI answers; the writer text stays anonymous', () => {
  const q = require('../src/prewrite-quality.cjs');
  const b = { language: 'nl', competitor_table: [{ rank: 1, domain: 'bol.com', company_or_publisher: 'Bol.com', the_gap: 'Bol.com mist een vergelijking.', what_to_add: 'Een vergelijking.' }],
    ai_answer: { direct_answer: 'Bij bol.com koopt u zeil.' },
    ai_systems_analysis: { claude: { answer_summary: 'Claude noemt bol.com en Praxis.', citation_sources: [] } } };
  const w = q.writerBrief(b);
  assert.match(w.ai_systems_analysis.claude.answer_summary, /bol\.com/);
  assert.doesNotMatch(w.ai_answer.direct_answer, /bol/i);
  assert.doesNotMatch(w.competition_gaps[0].gap, /bol/i);
});

// Owner 2026-12-25 (AI-schrijflab): a Google Search Central blog post could not be read. The lab reads documentation
// pages with the compact reader and accepts a page cut at the limit; the briefs keep refusing a cut page.
test('the AI-schrijflab reads a long page cut at the limit; the briefs do not', async () => {
  const SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'index.js'), 'utf8');
  const fn = SRC.match(/async function scrapeBodyText\(url, maxChars, publicReader(?:, opts = \{\})?\) \{[\s\S]*?\n\}\n/)[0];
  const ctx = { URL }; vm.runInNewContext(fn + ';this.scrape=scrapeBodyText;', ctx);
  const html = '<html><body><main>' + 'You can be part of those web conversations. '.repeat(20) + '</main></body></html>';
  const seen = [];
  const reader = async (url, opt) => { seen.push(opt); return { status: 200, final_url: url, html, truncated: true }; };
  const U = 'https://developers.google.com/search/blog/2026/12/the-ai-search-conversation';
  assert.equal((await ctx.scrape(U, 8000, reader)).text, '', 'a brief refuses a cut page');
  assert.match((await ctx.scrape(U, 8000, reader, { compact: true, allowTruncated: true })).text, /web conversations/);
  assert.equal(seen[1].compact, true);
  assert.match(SRC, /readPage: async \(url, maxChars\) => \{ const sc = await scrapeBodyText\(url, maxChars \|\| 8000, reader, \{ compact: true, allowTruncated: true \}\)/);
});
