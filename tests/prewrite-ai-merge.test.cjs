'use strict';
// Owner 2026-12-18: what each of the five AI systems shows, in which form, and one text that combines all of it.
const test = require('node:test'), assert = require('node:assert/strict');
const merge = require('../src/prewrite-ai-merge.cjs');

const obs = (engine, answer, urls) => ({ engine, checked: true, validation_status: 'valid', answer_excerpt: answer, source_urls: urls || [] });
const PERPLEXITY = 'Top things to do in Mindelo:\n1. Visit the Mercado Municipal in the morning.\n2. Swim at Laginha Beach.\n3. Hear live morna music in the old town.\n4. Walk up Monte Verde for the view.\n5. Take the ferry to Santo Antão.\nAccording to travel writer Ana Lopes, the carnival in February is the highlight.';
const CLAUDE = 'Mindelo is best explored on foot. Start at the Mercado Municipal, spend the afternoon at Laginha Beach and end the day with live morna music in a bar.';
const CHATGPT = '- Mercado Municipal for local produce\n- Laginha Beach for swimming\n- Live morna music in the evening\n- Monte Verde viewpoint';
const OBS = [obs('perplexity', PERPLEXITY, ['https://a.example/1', 'https://b.example/2', 'https://c.example/3']), obs('claude', CLAUDE),
  obs('chatgpt', CHATGPT, ['https://a.example/1']), { engine: 'copilot', checked: false, validation_status: 'not_checked' },
  { engine: 'google', checked: true, validation_status: 'invalid', answer_excerpt: null }];
const OUTLINE = [{ h2: 'How to spend one day in Mindelo' }, { h2: 'Live morna music in Mindelo' }];

const PROPOSED = {
  points: [
    { point: 'Santo Antão ferry day trip', h2: 'How to spend one day in Mindelo', sources: [{ engine: 'perplexity', excerpt: 'Take the ferry to Santo Antão.' }] },
    { point: 'Mercado Municipal in the morning', h2: 'How to spend one day in Mindelo', sources: [
      { engine: 'perplexity', excerpt: 'Visit the Mercado Municipal in the morning.' }, { engine: 'claude', excerpt: 'Start at the Mercado Municipal, spend the afternoon' },
      { engine: 'chatgpt', excerpt: 'Mercado Municipal for local produce' }, { engine: 'copilot', excerpt: 'Mercado Municipal is the heart of the town' }] },
    { point: 'Live morna music at night', h2: 'Live morna music in Mindelo', sources: [
      { engine: 'perplexity', excerpt: 'Hear live morna music in the old town.' }, { engine: 'claude', excerpt: 'end the day with live morna music in a bar' }] },
    { point: 'Whale watching tours', h2: 'Nowhere', sources: [{ engine: 'claude', excerpt: 'Whale watching tours leave from the harbour daily.' }] }
  ],
  attributions: [{ engine: 'perplexity', excerpt: 'According to travel writer Ana Lopes, the carnival' }, { engine: 'claude', excerpt: 'According to an expert nobody quoted' }],
  merged_text: 'Spend one day in Mindelo on foot: the Mercado Municipal in the morning, a swim at Laginha Beach after lunch and live morna music at night. With a spare day, take the morning ferry to Santo Antão.',
  place: 'How to spend one day in Mindelo'
};

test('a point counts only the systems whose captured answer contains the passage; invented points disappear', () => {
  const r = merge.resolve(PROPOSED, OBS, OUTLINE);
  assert.equal(r.checked, 3);
  assert.deepEqual(r.points.map(p => [p.point, p.engines]), [
    ['Mercado Municipal in the morning', ['perplexity', 'claude', 'chatgpt']],
    ['Live morna music at night', ['perplexity', 'claude']],
    ['Santo Antão ferry day trip', ['perplexity']]]);
  assert.ok(!JSON.stringify(r).includes('Whale'), 'no passage in any answer: not an observation');
  assert.ok(!r.points.some(p => p.engines.includes('copilot')), 'copilot was not checked');
});

test('form, length and sources are measured from each answer; unchecked systems stay visible as not checked', () => {
  const r = merge.resolve(PROPOSED, OBS, OUTLINE);
  const by = Object.fromEntries(r.engines.map(e => [e.engine, e]));
  assert.deepEqual(r.engines.map(e => e.engine), ['google', 'chatgpt', 'perplexity', 'claude', 'copilot']);
  assert.equal(by.perplexity.shape, 'steps'); assert.equal(by.perplexity.items, 5); assert.equal(by.perplexity.sources, 3);
  assert.equal(by.chatgpt.shape, 'list'); assert.equal(by.chatgpt.items, 4);
  assert.equal(by.claude.shape, 'prose'); assert.equal(by.claude.items, 0);
  assert.equal(by.perplexity.attribution, 'According to travel writer Ana Lopes, the carnival');
  assert.equal(by.claude.attribution, '', 'an attribution that is not in the answer is dropped');
  assert.equal(by.copilot.checked, false); assert.equal(by.google.checked, false, 'an invalid answer is not an observation');
});

test('the combined text: own words, every point checked for coverage, placed in an outline H2', () => {
  const r = merge.resolve(PROPOSED, OBS, OUTLINE);
  assert.equal(r.merged.place, 'How to spend one day in Mindelo');
  assert.equal(r.merged.covered, 3); assert.deepEqual(r.merged.missing, []);
  const partial = merge.resolve({ ...PROPOSED, merged_text: 'Spend the morning at the Mercado Municipal and the evening with live morna music.' }, OBS, OUTLINE);
  assert.deepEqual(partial.merged.missing, ['Santo Antão ferry day trip']);
  const copy = merge.resolve({ ...PROPOSED, merged_text: 'Mindelo is best explored on foot. Start at the Mercado Municipal, spend the afternoon at Laginha Beach.' }, OBS, OUTLINE);
  assert.equal(copy.merged, null, 'a copied AI sentence is not our text');
  assert.equal(merge.resolve({ ...PROPOSED, place: 'Invented H2' }, OBS, OUTLINE).merged.place, 'direct_answer');
});

test('without captured answers: nothing is claimed', () => {
  const r = merge.resolve(PROPOSED, [], OUTLINE);
  assert.equal(r.checked, 0); assert.deepEqual(r.points, []); assert.equal(r.merged, null);
  assert.equal(merge.resolve(null, OBS, OUTLINE).points.length, 0);
});

test('the generator is asked for ai_answer_merge on free briefs', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '../src/index.js'), 'utf8');
  assert.match(src, /require\('\.\/prewrite-ai-merge\.cjs'\)/);
  assert.match(src, /mergeGuide\.resolve\(_evMerge/);
  assert.match(require('fs').readFileSync(require('path').join(__dirname, '../src/prewrite-evidence-call.cjs'), 'utf8'), /mergeGuide\.instructions/);
  assert.match(merge.instructions, /ai_answer_merge/);
});

test('Free Growth gets the evidence too, and a dropped combined text gets one retry (owner 2026-12-18)', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '../src/index.js'), 'utf8');
  assert.match(src, /const sectionGuide=publicBrief \? require\('\.\/prewrite-section-basis\.cjs'\) : null;/);
  assert.match(src, /_pwbRecordUsage\('ai_merge_text'/);
  assert.match(src, /if\(_again\.merged\)brief\.ai_answer_merge\.merged=_again\.merged;/);
});
