'use strict';
// Owner 2026-12-29 ("kijk en los op", free Pre-Write "Hoe kies je voor verzoening in een conflict?" for a Dutch site):
// the title read "Hoe kies u", grenswijs.be carried 4 of 5 points without a word, and "Leer hoe u…" passed as an answer.
const test = require('node:test'), assert = require('node:assert/strict');
const L = require('../src/prewrite-language.cjs'), view = require('../src/prewrite-writer-view.cjs');

test('Dutch formal questions: the verb before "u" takes its -t; nothing else changes', () => {
  const cases = { 'Hoe kies u voor verzoening in een conflict?': 'Hoe kiest u voor verzoening in een conflict?', 'Wat doe u als het misgaat?': 'Wat doet u als het misgaat?',
    'Kan u dit zelf?': 'Kunt u dit zelf?', 'Hoe vind u een mediator?': 'Hoe vindt u een mediator?', 'Hoe wordt u gelukkig?': 'Hoe wordt u gelukkig?',
    'Leer hoe u bewust kiest voor verzoening.': 'Leer hoe u bewust kiest voor verzoening.', 'Zo kiest u bewust.': 'Zo kiest u bewust.' };
  for (const [a, b] of Object.entries(cases)) assert.equal(L.formalVerbs(a), b, a);
});

test('the brief view: title, H1 and description in Dutch; a teaser description becomes the answer', () => {
  const b = { language: 'nl', keyword: 'hoe kies je voor verzoening in een conflict',
    meta_package: { seo_title: 'Hoe kies u voor verzoening in een conflict?', h1: 'Hoe kies u voor verzoening in een conflict?',
      meta_description: 'Leer hoe u bewust kiest voor verzoening in een conflict. Ontdek de stappen en voordelen van verzoening voor herstel van relaties.' },
    opening_passage: { direct_answer: 'Kiezen voor verzoening betekent dat u samen zoekt naar herstel in plaats van naar gelijk. Neem eerst afstand en praat daarna rustig verder.' } };
  const v = view.build(b, { language: 'nl' });
  assert.equal(v.meta.title, 'Hoe kiest u voor verzoening in een conflict?'); assert.equal(v.meta.h1, 'Hoe kiest u voor verzoening in een conflict?');
  assert.equal(v.meta.description, 'Kiezen voor verzoening betekent dat u samen zoekt naar herstel in plaats van naar gelijk.');
  assert.equal(view.build({ ...b, language: 'en', meta_package: { ...b.meta_package, seo_title: 'Hoe kies u' } }, { language: 'en' }).meta.title, 'Hoe kies u', 'only Dutch');
});

test('one site behind most points is said under the ready section', () => {
  const item = url => ({ heading: 'h', text: 'a b', sources: [{ site: new URL(url).hostname.replace(/^www\./, ''), url }] });
  const merge = require('../src/prewrite-ai-merge.cjs');
  const o = (engine, a, urls) => ({ engine, checked: true, validation_status: 'valid', answer_excerpt: a, source_urls: urls });
  const b = { language: 'nl', keyword: 'verzoening', definitive_outline: [{ h2: 'Afstand nemen', purpose: 'x', cover: ['pauze'] }],
    list_section: { items: [item('https://www.grenswijs.be/a'), item('https://www.grenswijs.be/b'), item('https://www.managementsite.nl/c'), item('https://www.grenswijs.be/d'), item('https://www.grenswijs.be/e')], checked: { pages: 4, kept: 10, dropped: 2, missing: [] } } };
  b.ai_answer_merge = merge.resolve({ points: [{ point: 'Neem afstand om te kalmeren bij ruzie', h2: 'Afstand nemen', sources: [{ engine: 'perplexity', excerpt: 'Neem afstand om te kalmeren' }] }] },
    [o('perplexity', 'Neem afstand om te kalmeren wanneer de ruzie oploopt.', ['https://www.grenswijs.be/a'])], b.definitive_outline);
  const r = view.build(b, { language: 'nl' }).ai.ready;
  assert.equal(r.one, '4 van de 5 punten rusten op één site (grenswijs.be). Voeg er een tweede bron of je eigen ervaring aan toe.');
  assert.match(r.note, /punten rusten op één site/);
  b.list_section.items = [item('https://www.grenswijs.be/a'), item('https://www.managementsite.nl/c'), item('https://www.rijksoverheid.nl/r'), item('https://www.grenswijs.be/d')];
  assert.equal(view.build(b, { language: 'nl' }).ai.ready.one, '', 'two of four: half is not most');
});

// Live 2026-12-29, the same question without a website: "Hoe kiest u voor verzoening in een conflict? stappenplan", and
// all four list points on smallbiztrends.com (an American business site) for a Dutch page.
test('a question ends the title; foreign-only points also get official pages of the search country', () => {
  const P = require('../src/prewrite-plain-language.cjs');
  assert.equal(P.plainTitle('Hoe kiest u voor verzoening in een conflict? stappenplan', 'nl'), 'Hoe kiest u voor verzoening in een conflict?');
  assert.equal(P.plainTitle('Wat is GEO? Uitleg en voorbeelden', 'nl'), 'Wat is GEO? Uitleg en voorbeelden', 'a short question with a real subtitle stays');
  const LS = require('../src/prewrite-list-section.cjs'), lab = require('../src/ai-writer-lab.cjs');
  const out = LS.withOfficial([{ point: 'p', links: [{ url: 'https://smallbiztrends.com/a' }] }, { point: 'q', links: [{ url: 'https://www.x.nl/a' }] }],
    [{ exact_url: 'https://www.rijksoverheid.nl/a' }, { exact_url: 'https://www.usa.gov/b' }], u => lab.isOfficialLink(u), 5, 'nl');
  assert.deepEqual(out.map(p => p.links.map(l => l.url)), [['https://smallbiztrends.com/a', 'https://www.rijksoverheid.nl/a'], ['https://www.x.nl/a']]);
  assert.deepEqual(LS.withOfficial([{ point: 'p', links: [{ url: 'https://smallbiztrends.com/a' }] }], [{ exact_url: 'https://www.usa.gov/b' }], u => lab.isOfficialLink(u), 5, 'nl')[0].links.map(l => l.url),
    ['https://smallbiztrends.com/a'], 'never pages of yet another country');
});
