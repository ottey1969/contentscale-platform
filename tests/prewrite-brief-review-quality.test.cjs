'use strict';
// Owner 2026-12-14, package "Kwaliteit + presentatie" (after the review by the requester of "Doorzichtig en transparant
// zeil"): a check before delivery, a gap per ranking page instead of one template, which AI cites which site and "is one
// of these yours?", and the numbers found on a source page with that page. Fixture = the copied brief after #740.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const review = require('../src/prewrite-brief-review.cjs');
const ro = require('../src/prewrite-research-only.cjs');
const q = require('../src/prewrite-quality.cjs');
const { registerFreePrewrite } = require('../src/free-prewrite.cjs');
let chromium = null; try { ({ chromium } = require('playwright')); } catch {}
const brief = () => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'prewrite-brief-doorzichtig-zeil-4.json'), 'utf8'));
const codes = b => b.brief_review.flags.map(f => f.code);

test('the check before delivery flags what the requester stumbled over, in the brief language', () => {
  const b = brief();
  review.reviewBrief(b);
  const c = codes(b);
  for (const code of ['PLACEHOLDER', 'THIN_FAQ', 'STEP_POINTS_TO_NOTHING', 'GUIDE_FOR_BUYING_SEARCH', 'TITLE_SELLS_H1_EXPLAINS', 'NO_VERIFIED_NUMBERS'])
    assert.ok(c.includes(code), code + ' in ' + c.join(','));
  assert.ok(b.brief_review.flags.some(f => f.code === 'THIN_FAQ' && /Hoe kies ik de juiste dikte/.test(f.message)));
  assert.ok(b.brief_review.flags.every(f => !/\b(?:the|should|section)\b/.test(f.message)), 'Dutch messages');
  // With the category-page advice the guide flag is gone.
  const r = brief(); r.research_only = true; ro.researchOnlyAdvice(r); review.reviewBrief(r);
  assert.ok(!codes(r).includes('GUIDE_FOR_BUYING_SEARCH'));
});

test('a clean brief has no flags', () => {
  const b = { language: 'nl', search_intent: { primary: 'informational' }, content_decision: { recommended_treatment: 'CREATE_NEW_PAGE' },
    meta_package: { h1: 'Wat is transparant zeil?', seo_title: 'Wat is transparant zeil? Uitleg en toepassingen', url_slug: '/transparant-zeil/' },
    paa_questions: [{ q: 'Wat is transparant zeil?', a: 'Transparant zeil is een doorzichtige folie die wind en regen tegenhoudt, terwijl het licht en het uitzicht blijven.' }],
    definitive_outline: [{ h2: 'Wat is transparant zeil?', cover: ['Definitie'] }], action_plan: [{ step: 1, action: 'Schrijf de pagina volgens het paginaplan.' }],
    fact_safety: { output_validation: { passed: true } } };
  review.reviewBrief(b);
  assert.deepEqual(b.brief_review.flags, []);
});

test('a gap that repeats another ranking page\'s gap is left out; each page keeps its own', () => {
  const b = { language: 'nl', competitor_table: [
    { rank: 1, domain: 'a.nl', company_or_publisher: 'A', what_they_have: 'Raamzeil 0,5 mm.', the_gap: 'Mist een vergelijking tussen PVC en PE transparant zeil.', what_to_add: 'Een vergelijking PVC vs PE.' },
    { rank: 2, domain: 'b.nl', company_or_publisher: 'B', what_they_have: 'Maatwerk.', the_gap: 'Mist een duidelijke vergelijking tussen PVC en PE zeil.', what_to_add: 'Vergelijking PVC en PE.' },
    { rank: 3, domain: 'c.nl', company_or_publisher: 'C', what_they_have: 'Tafelzeil.', the_gap: 'Geen uitleg over krimp bij kou en acclimatiseren voor montage.', what_to_add: 'Uitleg over acclimatiseren.' }] };
  review.reviewBrief(b);
  assert.deepEqual(b.competitor_table.map(r => !!r.the_gap), [true, false, true]);
  assert.equal(b.competitor_table[1].what_they_have, 'Maatwerk.', 'the row keeps what the page has');
  assert.ok(codes(b).includes('SAME_GAP'));
  assert.equal(q.writerBrief(b).competition_gaps.length, 2);
  review.reviewBrief(b);
  assert.equal(b.brief_review.repeated_gaps, 1, 'running the check again does not count the repeat twice');
});

test('which AI cites which site, and without a website: is one of these yours?', () => {
  const b = brief(); b.research_only = true;
  review.reviewBrief(b);
  const top = b.citation_overlap.slice(0, 2).map(e => e.domain).sort();
  assert.deepEqual(top, ['afdekzeilen.nl', 'dekzeilenshop.nl']);
  assert.deepEqual(b.citation_overlap.find(e => e.domain === 'afdekzeilen.nl').systems.sort(), ['google_aio', 'perplexity']);
  assert.match(b.brief_review.own_page_question, /Is een van deze pagina’s van u\?/);
  const w = brief(); review.reviewBrief(w);
  assert.equal(w.brief_review.own_page_question, '', 'with a website the question is not asked');
});

test('the AI check only keeps contradictions quoted from the brief, and they survive the next check', async () => {
  const b = brief();
  const real = 'PE is lichter en voordeliger voor algemene afdekkingen.';
  b.paa_questions[1].a += ' ' + real;
  const said = 'Uitleg PE (polyetheen): eigenschappen (lichtgewicht, scheurvast, goedkoper), voor- en nadelen.';
  await review.addAiReview(b, async prompt => {
    assert.match(prompt, /CONTRADICT/);
    return { contradictions: [{ a: said, b: real }, { a: 'Invented sentence that is not in the brief at all.', b: real }] };
  });
  const found = b.brief_review.flags.filter(f => f.code === 'CONTRADICTION');
  assert.equal(found.length, 1);
  assert.match(found[0].message, /^Deze twee uitspraken spreken elkaar tegen/);
  review.reviewBrief(b);
  assert.equal(b.brief_review.flags.filter(f => f.code === 'CONTRADICTION').length, 1);
  const n = brief(); await review.addAiReview(n, async () => null);
  assert.ok(!codes(n).includes('CONTRADICTION'), 'no answer: no flag');
});

test('the generator runs the check in the final pass and the AI check once, behind the cost guard', () => {
  const SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'index.js'), 'utf8');
  const pass = SRC.slice(SRC.indexOf('function _pwbFinalPublicationPass(b){'), SRC.indexOf("b.final_qa_version='v504-meta-policy'"));
  assert.match(pass, /prewrite-brief-review\.cjs'\)\.reviewBrief\(b\)/);
  assert.match(SRC, /!_pwbSkipForBudget\('brief_review'\)[\s\S]{0,200}addAiReview\(brief/);
  assert.match(SRC, /must not repeat a gap you gave for another competitor/);
});

const KEY = 'e'.repeat(64);
test('the report shows the check, the citation overlap and the numbers found on a source page', { skip: !chromium && 'Playwright not installed', timeout: 60000 }, async () => {
  const b = brief(); b.research_only = true;
  b.measurement_facts = [{ number: '0.5', measurement: '0,5 mm', source_url: 'https://www.afdekzeilen.nl/maatwerk/transparant-pvc-raamzeil-op-maat-gemaakt/' }];
  review.reviewBrief(b);
  const a = express(); a.use(express.json()); a.use(express.static(path.join(__dirname, '..', 'public'))); registerFreePrewrite(a, { query: () => { throw Error('no database'); } });
  const srv = a.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.route('**/api/free-pre-write/result', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ success: true, status: 'open', language: 'nl', region: 'nl',
      website: null, research_only: true, keyword: b.keyword, target: { mode: 'RESEARCH', url: '/transparant-zeil-gids/' }, instructions: 'ALLEEN ONDERZOEK', brief: b, editor_brief: q.writerBrief(b) }) }));
    await page.route('**/api/free-pre-write/implementation-report', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ success: true, history: [], editor_brief: {} }) }));
    await page.goto(base + '/free-pre-write/r?lang=nl#' + KEY);
    const box = page.locator('#brief-readable'); await box.waitFor({ state: 'visible' });
    const text = await box.innerText();
    assert.match(text, /Controleer dit voordat u de brief gebruikt/);
    assert.match(text, /Het FAQ-antwoord op "Hoe kies ik de juiste dikte transparant zeil\?" is te kort/);
    assert.match(text, /Welke AI welke site citeert/);
    assert.match(text, /afdekzeilen\.nl · Google AI Overview \/ Gemini, Perplexity/);
    assert.match(text, /Is een van deze pagina’s van u\?/);
    assert.match(text, /Getallen gevonden op een bronpagina[\s\S]*0,5 mm — gevonden op https:\/\/www\.afdekzeilen\.nl\//);
    assert.ok(text.indexOf('Controleer dit voordat u de brief gebruikt') < text.indexOf('Welke AI welke site citeert'), 'the check comes first');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});
