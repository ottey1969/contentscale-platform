'use strict';
// Live brief 2026-12-29, "Hoe herstel je van een burn-out?" (NL, no website). Owner: "een halve tool is geen tool".
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const L = require('../src/prewrite-competitor-links.cjs');
const P = require('../src/prewrite-plain-language.cjs');
const V = require('../src/prewrite-writer-view.cjs');

test('public reference institutions count as official sources', () => {
  for (const u of ['https://www.thuisarts.nl/burn-out/ik-heb-een-burn-out', 'https://www.rivm.nl/x', 'https://www.nhg.org/x', 'https://www.uwv.nl/x',
    'https://www.kvk.nl/x', 'https://www.belastingdienst.nl/x', 'https://www.cbs.nl/x', 'https://www.juridischloket.nl/x', 'https://www.rechtspraak.nl/x',
    'https://www.ggdghor.nl/x', 'https://www.nhs.uk/x', 'https://www.who.int/x']) assert.ok(L.isOfficial(u), u);
  for (const u of ['https://www.stressedout.nl/x', 'https://burnoutcoach.nl/x', 'https://thuisarts.nl.example.com/x']) assert.ok(!L.isOfficial(u), u);
});

test('the H1 ends at its question, like the title', () => {
  assert.strictEqual(P.endAtQuestion('Hoe herstelt u van een burn-out? een gids voor duurzaam herstel'), 'Hoe herstelt u van een burn-out?');
  assert.strictEqual(P.endAtQuestion('Wat is GEO?'), 'Wat is GEO?');
  const v = V.build({ keyword: 'Hoe herstel je van een burn-out?', recommended_title_h1: 'Hoe herstelt u van een burn-out? een gids voor duurzaam herstel' }, { language: 'nl' });
  assert.strictEqual(v.meta.h1, 'Hoe herstelt u van een burn-out?');
});

const brief = {
  keyword: 'Hoe herstel je van een burn-out?',
  link_rivals: { ok: true, competitors: ['burnoutcoach.nl', 'stressedout.nl'], checked: 6 },
  evidence: { expert_quotes: [
    { quote: 'Herstel begint met erkennen dat je grenzen bent overschreden.', person: 'Anna Coach', role: 'burn-out coach', source_url: 'https://burnoutcoach.nl/herstel', source_title: 'Herstel' },
    { quote: 'Rust alleen is niet genoeg; geleidelijk weer opbouwen helpt.', person: 'Huisarts', role: 'NHG', source_url: 'https://www.thuisarts.nl/burn-out', source_title: 'Burn-out &#8211; Thuisarts.nl' },
  ] },
  measurement_facts: [{ measurement: 'Herstel duurt gemiddeld 6 tot 9 maanden', source_url: 'https://www.stressedout.nl/duur' }],
};

test('competitor quotes and facts are no verified facts; entities are decoded', () => {
  const v = V.build(brief, { language: 'nl' });
  const all = JSON.stringify(v);
  assert.ok(!all.includes('Anna Coach'), 'competitor quote left out');
  assert.ok(!all.includes('6 tot 9 maanden'), 'competitor fact left out');
  assert.ok(all.includes('Rust alleen is niet genoeg'), 'Thuisarts quote kept');
  assert.ok(!all.includes('&#8211;'), 'entity decoded');
  assert.ok(all.includes('Burn-out – Thuisarts.nl'));
});

test('the page question is no FAQ when a direct answer opens the page', () => {
  const b = { ...brief, evidence: {}, measurement_facts: [],
    opening_passage: { direct_answer: 'U herstelt van een burn-out door rust te nemen, oorzaken aan te pakken en geleidelijk weer op te bouwen met hulp van uw huisarts.' },
    faq_questions: [{ question: 'Hoe herstelt u van een burn-out?', answer: 'Door rust, het aanpakken van oorzaken en stap voor stap opbouwen.' },
      { question: 'Hoe lang duurt herstel van een burn-out?', answer: 'Vaak enkele maanden tot een jaar.' }] };
  const v = V.build(b, { language: 'nl' });
  const qs = JSON.stringify(v.faq);
  assert.ok(qs.includes('Hoe lang duurt herstel'), 'other FAQ kept');
  assert.ok(!qs.includes('Door rust, het aanpakken'), 'own question dropped');
});

test('index.js uses neutral top-10 pages as list sources and final-check evidence', () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/index.js'), 'utf8');
  assert.ok(src.includes('_lsMod.topSources('));
  const T = require('../src/prewrite-list-section.cjs').topSources;
  assert.deepStrictEqual(T(['https://www.thuisarts.nl/burn-out', 'https://burnoutcoach.nl/x', 'https://www.cnv.nl/burn-out', 'https://www.reddit.com/r/x'],
    { ok: true, competitors: ['burnoutcoach.nl'] }), ['https://www.thuisarts.nl/burn-out', 'https://www.cnv.nl/burn-out']);
  // Without a classification only official pages count.
  assert.deepStrictEqual(T(['https://www.cnv.nl/burn-out', 'https://www.rivm.nl/x'], { ok: false }), ['https://www.rivm.nl/x']);
  assert.ok(src.includes('brief.list_top_sources=_lsTopOfficial.slice(0,5)'));
  assert.ok(src.includes("brief.list_top_sources.includes(p.url)"));
});
