'use strict';
// Owner 2026-12-16 (Free Growth brief for contentscale.site): the brief "did not pass every quality check" because the
// competitor filter removed 32 sentences, emptying the SEO title, quick facts and the conclusion. Its "competitors" were the
// first part of every domain in Google and the AI sources, and several of those are ordinary words: ranked.ai, progress.com,
// sanity.io, contentatscale.ai. Every sentence with "ranked", "track progress", "sanity check" or "content at scale" went.
// Now a domain name that the research itself uses as an ordinary word (lowercase, inside a sentence) only counts when the
// domain is written out (ranked.ai). Real brand names (Semrush, Rank Math, rank-math) are still removed.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs');
const Q = require('../src/prewrite-quality.cjs');

const serpUrls = ['https://ranked.ai/blog/x', 'https://www.progress.com/sitefinity', 'https://www.sanity.io/guides', 'https://contentatscale.ai/',
  'https://www.semrush.com/blog/', 'https://rankmath.com/tools/'];
const ordinaryText = 'Pages get ranked when they answer the question directly. Teams track progress every week and do a sanity check before ' +
  'publishing. Publishing content at scale needs a brief for every page. Semrush is one of many tools; see semrush.com for details.';
const brands = Q.competitorBrands({ serpUrls, ownUrl: 'https://contentscale.site/', ordinaryText });

test('a domain name used as an ordinary word in the research is no competitor name in a sentence', () => {
  for (const text of ['How Your Content Gets Ranked in AI Answers', 'Track progress weekly.', 'Run a sanity check first.',
    'Publish content at scale without losing quality.', 'Progress is measured per page.'])
    assert.deepEqual(Q.namedCompetitors(text, brands), [], text);
});

test('written as a domain it is still a competitor, and real brand names still are', () => {
  assert.deepEqual(Q.namedCompetitors('Try ranked.ai or progress.com.', brands).sort(), ['progress', 'ranked']);
  assert.deepEqual(Q.namedCompetitors('Use Semrush or rank-math.', brands).sort(), ['rankmath', 'semrush']);
  assert.deepEqual(Q.namedCompetitors('Rank Math and SEMrush.', brands).sort(), ['rankmath', 'semrush']);
});

test('the scrub keeps the SEO title, quick facts and conclusion that only use ordinary words', () => {
  const brief = {
    meta_package: { seo_title: 'How Your Content Gets Ranked in AI Answers | ContentScale', meta_description: 'Track progress per page.' },
    quick_facts: [{ label: 'Check', value: 'Do a sanity check before you publish.' }, { label: 'Tools', value: 'Semrush checks rankings.' }],
    conclusion: { recap: 'Content at scale needs a brief.', recommendation: 'Track progress weekly and get ranked in AI answers.' }
  };
  const removed = Q.scrubCompetitorSentences(brief, brands);
  assert.equal(removed, 1);
  assert.equal(brief.meta_package.seo_title, 'How Your Content Gets Ranked in AI Answers | ContentScale');
  assert.equal(brief.quick_facts[0].value, 'Do a sanity check before you publish.');
  assert.equal(brief.quick_facts[1].value, '', 'the sentence naming Semrush goes');
  assert.equal(brief.conclusion.recommendation, 'Track progress weekly and get ranked in AI answers.');
});

test('without research text nothing changes: every domain name counts as before', () => {
  const plain = Q.competitorBrands({ serpUrls, ownUrl: 'https://contentscale.site/' });
  assert.deepEqual(Q.namedCompetitors('Track progress weekly.', plain), ['progress']);
});

test('the generator gives the research text to both competitor lists', () => {
  const src = fs.readFileSync(require.resolve('../src/index.js'), 'utf8');
  assert.equal((src.match(/_pwbQuality\.competitorBrands\(\{[^}]*ordinaryText:_pwbOrdinaryText/g) || []).length, 2);
  assert.match(src, /const _pwbOrdinaryText=/);
});
