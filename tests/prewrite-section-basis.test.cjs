'use strict';
// Owner 2026-12-18: per H2 and per top opportunity, why it beats Google and the AI answers, with passages that can be
// checked. A passage only counts when it appears word for word in what was captured; the rest stays a hypothesis.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const basis = require('../src/prewrite-section-basis.cjs');

const outline = [{ h2: 'How to spend one day in Mindelo' }, { h2: 'Live music in Mindelo' }];
const pages = [{ rank: 1, url: 'https://travel.example/mindelo/' }, { rank: 2, url: 'https://guide.example/cape-verde/' }, { rank: 3, url: 'https://blog.example/mindelo/' }];
const long = s => s + ' ' + 'Filler text about the island and its history. '.repeat(12);
const scrapes = [{ text: long('The Mercado Municipal sells fruit and fish. Laginha Beach is a short walk from the centre.') },
  { text: long('Mindelo is known for morna music and the Baia das Gatas festival.') }, { text: long('Ferries leave for Santo Antao every morning.') }];
const observations = [{ engine: 'claude', checked: true, validation_status: 'valid', answer_excerpt: 'Visitors enjoy live morna in the bars of the old town every evening.' }];

test('a section passage counts only when it is in the captured page or AI answer', () => {
  const out = basis.resolveSections([
    { h2: 'How to spend one day in Mindelo', kind: 'observed', why: 'Turns separate sights into a route.', sources: [{ rank: 1, excerpt: 'Laginha Beach is a short walk from the centre.' }, { engine: 'claude', excerpt: 'Visitors enjoy live morna in the bars of the old town every evening.' }] },
    { h2: 'Live music in Mindelo', kind: 'observed', why: 'Where to hear morna tonight.', sources: [{ rank: 2, excerpt: 'Mindelo hosts a jazz festival every single week of the year.' }] },
    { h2: 'Not an H2 of the outline', kind: 'original', why: 'x', sources: [] }], outline, pages, scrapes, observations);
  assert.equal(out.length, 2, 'only H2s of the outline');
  assert.deepEqual(out[0].sources, [{ rank: 1, url: 'https://travel.example/mindelo/', excerpt: 'Laginha Beach is a short walk from the centre.' }, { engine: 'claude', excerpt: 'Visitors enjoy live morna in the bars of the old town every evening.' }]);
  assert.equal(out[0].kind, 'observed');
  assert.deepEqual(out[1].sources, [], 'an invented passage is dropped');
  assert.equal(out[1].kind, 'potential', 'observed without anything observed becomes a hypothesis');
});

test('opportunities: max five, no duplicates, confirmed only when the ranking pages do not have it', () => {
  const rows = [
    { saw: 'Separate sights', add: 'A one-day walking route with times', why: 'Helps plan', kind: 'confirmed', h2: 'How to spend one day in Mindelo', sources: [{ rank: 1, excerpt: 'The Mercado Municipal sells fruit and fish.' }] },
    { saw: 'Market mentioned', add: 'Mercado Municipal fruit and fish', why: 'Already there', kind: 'confirmed', sources: [] },
    { saw: 'a', add: 'A one-day walking route with times', why: 'dup', kind: 'potential', sources: [] },
    ...[1, 2, 3, 4].map(i => ({ saw: 'Seen ' + i, add: 'Added ' + i, why: 'Why ' + i, kind: 'original', sources: [] }))];
  const out = basis.resolveOpportunities(rows, outline, pages, scrapes, observations);
  assert.equal(out.length, 5);
  assert.equal(out[0].kind, 'confirmed', 'no ranking page has a walking route with times');
  assert.equal(out[0].h2, 'How to spend one day in Mindelo');
  assert.equal(out[0].sources.length, 1);
  assert.equal(out[1].kind, 'potential', 'the market is on rank 1, so not a confirmed gap');
  assert.ok(!out.some((x, i) => i > 0 && x.add === 'A one-day walking route with times'), 'no duplicate');
});

test('the generator asks for section_basis and opportunities and keeps only checked passages', () => {
  const s = fs.readFileSync(path.join(__dirname, '..', 'src', 'index.js'), 'utf8');
  assert.match(s, /require\('\.\/prewrite-section-basis\.cjs'\)/);
  // Asked in the separate evidence call (owner 2026-12-18), which carries these instructions.
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'src', 'prewrite-evidence-call.cjs'), 'utf8'), /sectionGuide\.instructions/);
  assert.match(s, /require\('\.\/prewrite-evidence-call\.cjs'\)/);
  assert.match(s, /brief\.section_basis=sectionGuide\.resolveSections\(/);
  assert.match(s, /brief\.opportunities=sectionGuide\.resolveOpportunities\(/);
});
