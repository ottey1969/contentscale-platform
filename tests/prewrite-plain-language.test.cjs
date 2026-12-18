'use strict';
// Owner 2026-12-18: "Holle taal" in the direct answer and in "What to do".
const test = require('node:test'), assert = require('node:assert/strict');
const pl = require('../src/prewrite-plain-language.cjs');
const REAL = 'Mindelo, the vibrant cultural capital of Cape Verde on São Vicente island, offers a rich tapestry of experiences. From relaxing on Laginha Beach and exploring colorful colonial architecture to immersing yourself in the soulful sounds of morna music and discovering bustling local markets, Mindelo promises a captivating visit.';
const KW = 'mindelo cape verde things to do';

test('the hollow words in the real Mindelo answer are found (EN/NL/ES)', () => {
  assert.deepEqual(pl.hollow(REAL, 'en'), ['rich tapestry', 'vibrant', 'captivating', 'soulful', 'immersing yourself', 'bustling', 'promises a']);
  assert.deepEqual(pl.hollow('Een bruisende stad met adembenemende uitzichten.', 'nl'), ['bruisende', 'adembenemende']);
  assert.deepEqual(pl.hollow('Una ciudad vibrante e inolvidable.', 'es'), ['vibrante', 'inolvidable']);
  assert.deepEqual(pl.hollow('Things to do in Mindelo: the Mercado Municipal, Laginha Beach and live morna music.', 'en'), []);
});

test('a plain rewrite is accepted only when it adds nothing', () => {
  const good = 'Things to do in Mindelo, Cape Verde, on São Vicente island: relax on Laginha Beach, walk past the colourful colonial architecture, hear morna music in the evening and visit the local markets.';
  assert.deepEqual(pl.acceptRewrite({ original: REAL, rewritten: good, keyword: KW, language: 'en' }), { ok: true, text: good });
  const reason = r => pl.acceptRewrite({ original: REAL, rewritten: r, keyword: KW, language: 'en' }).reason;
  assert.equal(reason(good.replace('relax', 'relax in the vibrant city and relax')), 'still_hollow');
  assert.equal(reason(good + ' Ferries leave at 8 a.m.'), 'new_number');
  assert.equal(reason(good.replace('the local markets', 'the Torre de Belém')), 'new_name');
  assert.equal(reason('Things to do in Mindelo: relax on the beach, hear music in the evening and visit the markets and some sights today.'), 'lost_names');
  assert.equal(reason('Mindelo is nice.'), 'length');
  const keep = 'discovering bustling local markets';
  assert.equal(pl.acceptRewrite({ original: REAL, rewritten: good, keyword: KW, language: 'en', keep }).reason, 'lost_basis', 'a source-backed clause must stay');
});

test('a generic step is recognised; a step that names something of this page is kept', () => {
  const specifics = ['Laginha Beach', 'Monte Verde', 'Practical Tips for Your Mindelo Visit'];
  for (const s of ['Create comprehensive content for the new page based on the blueprint, focusing on cultural depth.',
    'Ensure all claims are factually accurate and supported by the provided evidence.', 'Optimize meta tags, H1, and opening passage for target keyword and user intent.',
    'Review and refine content for clarity, readability, and citation potential.'])
    assert.equal(pl.genericStep(s, specifics), true, s);
  assert.equal(pl.genericStep('Ensure the Monte Verde section gives the taxi and aluguer options.', specifics), false);
  assert.equal(pl.genericStep('Shorten the direct answer to 60 words.', specifics), false);
  assert.equal(pl.genericStep('Add a map of the ferry route.', specifics), false, 'not generic: kept');
  assert.equal(pl.genericStep("Create comprehensive content for the new page 'mindelo cape verde things to do' based on the blueprint.", ['Monte Verde']), true, 'naming the topic is not specific');
});

test('the generator asks for plain language and cleans the direct answer', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '../src/index.js'), 'utf8');
  assert.match(src, /plainGuide\.instructions/);
  assert.match(src, /plainGuide\.acceptRewrite\(/);
  assert.match(src, /_pwbRecordUsage\('plain_opening'/);
});

test('marketing hollow words are found (owner 2026-12-18, "content at scale")', () => {
  const plain = require('../src/prewrite-plain-language.cjs');
  assert.deepEqual(plain.hollow('Master content at scale with our comprehensive blueprint.', 'en'), ['comprehensive']);
  assert.deepEqual(plain.hollow('De ultieme gids voor naadloze workflows', 'nl'), ['ultieme gids', 'naadloze']);
  assert.deepEqual(plain.hollow('La guía definitiva', 'es'), ['guía definitiva']);
  assert.deepEqual(plain.hollow('Content at scale: what it means in 2026', 'en'), []);
});
