'use strict';
// Owner 2026-12-18, first real Mindelo brief: the Perplexity answer was full of markdown (**bold**), curly apostrophes and
// en dashes, and every passage the model quoted was dropped, so no section, opportunity or AI point had evidence. The words
// must still match exactly; formatting does not count.
const test = require('node:test'), assert = require('node:assert/strict');
const passage = require('../src/prewrite-passage.cjs');
const merge = require('../src/prewrite-ai-merge.cjs');
const sections = require('../src/prewrite-section-basis.cjs');

const ANSWER = 'ANSWER:\nMindelo is ideal for a relaxed 2–3 day visit combining culture, beaches, music, and island scenery:\n\n' +
  '- **Explore the historic center:** Walk around Praça Nova, Rua de Lisboa, Amílcar Cabral Square, the Municipal Market, and the colorful Mercado de Peixe.\n' +
  '- **Visit cultural sights:** See the Palácio do Povo, Torre de Belém, Fortim d’El-Rei, and the Centro Nacional de Artesanato e Design.[1][2]\n' +
  '- **Relax at Laginha Beach:** This city beach is convenient for swimming, sunbathing, and waterfront drinks.';

test('formatting is ignored, the words are not', () => {
  assert.ok(passage.contains(ANSWER, 'Explore the historic center: Walk around Praça Nova, Rua de Lisboa'), 'markdown bold');
  assert.ok(passage.contains(ANSWER, "Torre de Belém, Fortim d'El-Rei, and the Centro Nacional"), 'curly apostrophe');
  assert.ok(passage.contains(ANSWER, 'a relaxed 2-3 day visit'), 'en dash');
  assert.ok(passage.contains(ANSWER, 'Centro Nacional de Artesanato e Design.'), 'citation markers [1][2]');
  assert.ok(passage.contains(ANSWER, 'relax at laginha beach: this city beach'), 'case');
  assert.ok(!passage.contains(ANSWER, 'Explore the historic centre: Walk around Praça Nova'), 'another word is another passage');
  assert.ok(!passage.contains(ANSWER, 'Laginha Beach is the best beach in Cape Verde'), 'invented');
  assert.ok(!passage.contains(ANSWER, ''), 'empty');
});

test('an AI point quoted without the markdown now counts; an invented one still does not', () => {
  const obs = [{ engine: 'perplexity', checked: true, validation_status: 'valid', answer_excerpt: ANSWER, source_urls: ['https://a.example/'] }];
  const r = merge.resolve({ points: [
    { point: 'Historic center walk', h2: 'direct_answer', sources: [{ engine: 'perplexity', excerpt: 'Explore the historic center: Walk around Praça Nova, Rua de Lisboa' }] },
    { point: 'Whale watching', h2: 'direct_answer', sources: [{ engine: 'perplexity', excerpt: 'Whale watching tours leave the harbour daily.' }] }] }, obs, []);
  assert.deepEqual(r.points.map(p => p.point), ['Historic center walk']);
});

test('a ranking page passage with a curly apostrophe counts', () => {
  const pages = [{ rank: 1, url: 'https://rank.example/mindelo' }];
  const scrapes = [{ text: 'The fort, Fortim d’El-Rei, overlooks the bay – a short climb from the centre.' }];
  assert.deepEqual(sections.checkRefs([{ rank: 1, excerpt: "Fortim d'El-Rei, overlooks the bay - a short climb" }], pages, scrapes, []).length, 1);
});
