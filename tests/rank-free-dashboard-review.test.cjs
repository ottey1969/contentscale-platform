'use strict';
// Owner 2026-12-16, dashboard of es.contentscale.site (Spain, Spanish), "deze werkt niet naar behoren":
// 1. "content at scale": "not found", while the owner's other site contentscale.site was #1 in the same results;
// 2. "contentscale" (the brand): Google shows Android's ContentScale documentation; nothing said the word means something else;
// 3. Google Maps measured "amsterdam" for a Spanish site: every keyword "not found", without a hint why;
// 4. "niet gevonden in de 28 resultaten die Google toonde" in large bold letters over six lines in the position column.
// All results below are SYNTHETIC test input.
const test = require('node:test'), assert = require('node:assert/strict');
const engine = require('../src/rank-free/engine.cjs');
const { dashboardPage } = require('../src/rank-free/routes.cjs');

const organic = list => ({ ok: true, json: async () => ({ organic: list.map((link, i) => ({ link, title: 'T' + i, position: i + 1 })) }) });

test('1. the owner\'s other site in the results is recorded, also when the tracked site is not found', async () => {
  const links = ['https://contentscale.site/content-at-scale/', 'https://eyesift.com/a', 'https://innomakerpartners.com/b', 'https://x.example/1', 'https://y.example/2'];
  const r = await engine.checkRank({ keyword: 'content at scale', host: 'es.contentscale.site', gl: 'es', hl: 'es', key: 'k', maxPages: 1, fetchImpl: async () => organic(links) });
  assert.equal(r.status, 'NOT_IN_RESULTS');
  assert.deepEqual(r.sibling, { position: 1, host: 'contentscale.site', url: 'https://contentscale.site/content-at-scale/' });
  // The tracked site itself is never its own sibling, and another domain is never a sibling.
  const own = await engine.checkRank({ keyword: 'x', host: 'contentscale.site', gl: 'us', hl: 'en', key: 'k', maxPages: 1,
    fetchImpl: async () => organic(['https://other.example/', 'https://contentscale.site/'] ) });
  assert.equal(own.status, 'FOUND');
  assert.equal(own.sibling, undefined);
});

const base = { host: 'es.contentscale.site', gl: 'es', hl: 'es', country: 'Spanje', language: 'Spaans', provider_ready: true };
const kw = (keyword, result) => ({ keyword, history: [{ result: { checked_at: '2026-12-16T00:00:00Z', ...result } }] });

test('1+4. the dashboard names the other site, and "not found" is short, not big and bold', () => {
  const html = dashboardPage('nl', { ...base, keywords: [kw('content at scale', { status: 'NOT_IN_RESULTS', depth: 28, all_results_shown: true,
    top: [{ position: 1, host: 'contentscale.site', url: 'https://contentscale.site/content-at-scale/' }], sibling: { position: 1, host: 'contentscale.site', url: 'https://contentscale.site/content-at-scale/' } })] }, 'tok', { maxKeywords: 10 });
  assert.match(html, /Je andere site contentscale\.site staat op 1/);
  assert.match(html, /<td class="pos miss"[^>]*>niet gevonden<span class="sub">in de 28 resultaten die Google toonde<\/span><\/td>/);
  assert.match(html, /\.pos\.miss\{[^}]*font-weight:600/);
});

test('2. a brand name for which Google shows something else is said', () => {
  const html = dashboardPage('nl', { ...base, keywords: [kw('contentscale', { status: 'NOT_IN_RESULTS', depth: 26, all_results_shown: true,
    top: [{ position: 1, host: 'developer.android.com' }, { position: 2, host: 'developer.android.com' }, { position: 3, host: 'ithelp.ithome.com.tw' }] })] }, 'tok', { maxKeywords: 10 });
  assert.match(html, /Google toont voor dit woord vooral iets anders \(developer\.android\.com, ithelp\.ithome\.com\.tw\)/);
  // Not for a keyword that is not the brand.
  const other = dashboardPage('nl', { ...base, keywords: [kw('consultor geo', { status: 'NOT_IN_RESULTS', depth: 26, all_results_shown: true, top: [{ position: 1, host: 'meteoria.ai' }] })] }, 'tok', { maxKeywords: 10 });
  assert.doesNotMatch(other, /vooral iets anders/);
});

test('3. Maps places in another country than the one tracked, and "not found" everywhere, are explained', async () => {
  const places = ['https://bureau.nl/', 'https://agency.nl/', 'https://studio.nl/', 'https://x.com/'].map((website, i) => ({ title: 'P' + i, website, position: i + 1 }));
  const m = await engine.checkMaps({ keyword: 'consultor geo', host: 'es.contentscale.site', location: 'amsterdam', gl: 'es', hl: 'es', key: 'k',
    fetchImpl: async () => ({ ok: true, json: async () => ({ places }) }) });
  assert.deepEqual(m.place_tlds, ['nl', 'nl', 'nl', 'com']);
  const maps = { location: 'amsterdam', ...m };
  const data = { ...base, maps_location: 'amsterdam', keywords: ['consultor geo', 'content at scale'].map(k => kw(k, { status: 'FOUND', position: 3, url: 'https://es.contentscale.site/', maps_places: [maps] })) };
  const html = dashboardPage('nl', data, 'tok', { maxKeywords: 10 });
  assert.match(html, /De bedrijven die Google Maps voor amsterdam toont, liggen vooral in een ander land \(\.nl\) dan het land dat je volgt \(Spanje\)/);
  assert.match(html, /Bij geen enkel zoekwoord gevonden in Google Maps/);
  // A place in the tracked country gets no warning.
  const es = { location: 'madrid', status: 'NOT_IN_RESULTS', depth: 4, place_tlds: ['es', 'es', 'com', 'es'] };
  const ok = dashboardPage('nl', { ...base, maps_location: 'madrid', keywords: [kw('consultor geo', { status: 'FOUND', position: 3, url: 'https://es.contentscale.site/', maps_places: [es] })] }, 'tok', { maxKeywords: 10 });
  assert.doesNotMatch(ok, /ander land/);
});
