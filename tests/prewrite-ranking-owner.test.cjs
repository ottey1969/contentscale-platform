'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const existing = require('../src/prewrite-existing-page.cjs');
const { ownRanking, applyRankingOwner } = require('../src/prewrite-ranking-owner.cjs');

// Owner 2026-12-18, live: "content at scale", US. The homepage ranks #1; /content-at-scale/ has every keyword word in its
// address, so the Brief advised to expand that page instead.
const sitemap = ['https://contentscale.site/', 'https://contentscale.site/content-at-scale/', 'https://contentscale.site/content-scale-vs-content-at-scale/',
  'https://contentscale.site/content-at-scale-is-now-brandwell/', 'https://contentscale.site/graaf-framework/', 'https://es.contentscale.site/content-at-scale/'];
const organic = [{ rank: 1, url: 'https://contentscale.site/' }, { rank: 2, url: 'https://www.cognizant.com/x' }, { rank: 4, url: 'https://www.mediavalet.com/y' }];
const brief = () => ({ language: 'en', keyword: 'content at scale', content_decision: { recommended_treatment: 'CREATE_NEW_PAGE' }, meta_package: { url_slug: 'content-at-scale-blueprint' } });

function run(b, extra = {}) {
  // The order of src/index.js: the ranking owner first, then the address check.
  const same = existing.findSameIntentPages('content at scale', sitemap, { region: 'us' });
  applyRankingOwner(b, { organic, ownOrigin: 'https://contentscale.site', region: 'us', sameIntent: same, ...extra });
  return existing.applyExistingPageDecision(b, same);
}

test('the own page Google ranks for the keyword is the page to improve, not the page whose address matches', () => {
  const b = run(brief());
  assert.equal(b.content_decision.recommended_treatment, 'EXPAND_EXISTING_PAGE');
  assert.equal(b.content_decision.closest_existing_url, 'https://contentscale.site/');
  assert.equal(b.content_decision.previous_recommendation, 'CREATE_NEW_PAGE');
  assert.match(b.content_decision.reason, /ranks https:\/\/contentscale\.site\/ at #1/);
  assert.deepEqual(b.ranking_owner, { url: 'https://contentscale.site/', rank: 1 });
  assert.equal(b.meta_package.url_slug, '/');
});

test('other own pages for the same keyword are reported as competing, pages of another market are not', () => {
  const b = run(brief());
  const urls = b.cannibalization.pages.map(p => p.url);
  assert.ok(urls.includes('https://contentscale.site/content-at-scale/'));
  assert.ok(urls.includes('https://contentscale.site/content-scale-vs-content-at-scale/') || urls.includes('https://contentscale.site/content-at-scale-is-now-brandwell/'));
  assert.ok(!urls.some(u => u.startsWith('https://es.')));
  assert.ok(!urls.includes('https://contentscale.site/'));
  assert.equal(b.cannibalization.owner.url, 'https://contentscale.site/');
  assert.equal(b.cannibalization.owner.rank, 1);
  assert.match(b.cannibalization.advice, /link from each to https:\/\/contentscale\.site\//);
  assert.equal(b.content_decision.cannibalization_risk, 'high');
});

test('a Dutch brief gets the reason in Dutch', () => {
  const b = run({ ...brief(), language: 'nl' });
  assert.match(b.content_decision.reason, /^Google toont https:\/\/contentscale\.site\/ al op #1/);
});

test('Free Growth keeps the page it checks and reports the own page that ranks higher', () => {
  const b = run(brief(), { fixedTarget: 'https://contentscale.site/content-at-scale/' });
  // applyExistingPageDecision chose /content-at-scale/; the fixed target is not moved.
  assert.equal(b.content_decision.closest_existing_url, 'https://contentscale.site/content-at-scale/');
  assert.deepEqual(b.ranking_owner, { url: 'https://contentscale.site/', rank: 1 });
  const home = b.cannibalization.pages.find(p => p.url === 'https://contentscale.site/');
  assert.equal(home.rank, 1);
});

test('no own page in the top 10: the address match stays the decision, nothing else changes', () => {
  const b = brief();
  const same = existing.findSameIntentPages('graaf framework', sitemap, { region: 'us' });
  applyRankingOwner(b, { organic: organic.slice(1), ownOrigin: 'https://contentscale.site', region: 'us', sameIntent: same });
  existing.applyExistingPageDecision(b, same);
  assert.equal(b.content_decision.closest_existing_url, 'https://contentscale.site/graaf-framework/');
  assert.equal(b.ranking_owner, undefined);
  assert.equal(b.cannibalization, undefined);
});

test('research only: nothing is decided about own pages', () => {
  const b = brief();
  applyRankingOwner(b, { organic, ownOrigin: 'https://contentscale.site', region: 'us', researchOnly: true });
  assert.equal(b.content_decision.recommended_treatment, 'CREATE_NEW_PAGE');
});

test('ownRanking: own host only, www ignored, other markets out, best rank first', () => {
  const r = ownRanking([{ rank: 5, url: 'https://www.contentscale.site/a/' }, { rank: 2, url: 'https://contentscale.site/' },
    { rank: 3, url: 'https://es.contentscale.site/b/' }, { rank: 1, url: 'https://other.com/' }], 'https://contentscale.site', { region: 'us' });
  assert.deepEqual(r.map(x => x.rank), [2, 5]);
});

test('an own page an AI system already cites is marked, with advice to keep its role (owner 2026-12-18)', () => {
  // Google AI Overview linked /content-at-scale/ for "What does content at scale mean?".
  const b = brief();
  b.ai_source_leads = [{ url: 'https://contentscale.site/content-at-scale/', system: 'google_aio' }];
  b.ai_systems_analysis = { google_aio: { checked: true }, perplexity: { checked: true, citation_sources: [{ exact_url: 'https://www.mediavalet.com/y' }] } };
  run(b);
  const page = b.cannibalization.pages.find(p => p.url === 'https://contentscale.site/content-at-scale/');
  assert.deepEqual(page.cited_by, ['Google AI Overview']);
  assert.match(b.cannibalization.cited_advice, /^A page an AI system already cites is not a competitor to remove/);
  const { citedBy } = require('../src/prewrite-ranking-owner.cjs');
  assert.deepEqual(citedBy(b, 'https://contentscale.site/'), { cited: [], notCited: ['Google AI Overview', 'Perplexity'] });
  // No AI citation: no mark and no extra advice.
  const plain = run(brief());
  assert.ok(plain.cannibalization.pages.every(p => !p.cited_by));
  assert.equal(plain.cannibalization.cited_advice, undefined);
});
