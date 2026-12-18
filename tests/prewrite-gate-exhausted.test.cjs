'use strict';
// Owner 2026-12-18, live Mindelo brief after #803: statistics 28 candidates, all tried, 3 readable and 25 not accessible
// (PDFs, unreachable) — the floor of six could never be met. "Is Mindelo worth visiting?" was rejected (support
// paraphrased). The plain rewrite was refused as "new name" because it wrote "Morna" where the original had *morna*.
const test = require('node:test'), assert = require('node:assert/strict');
const { coverage } = require('../src/prewrite-evidence-coverage.cjs');
const pl = require('../src/prewrite-plain-language.cjs');
const urls = n => Array.from({ length: n }, (_, i) => 'https://s' + i + '.example/p');

test('every candidate tried: the floor of six is not required; untried candidates left: it is', () => {
  const c = urls(28), blocked = new Map(c.slice(3).map(u => [u, 'NOT_HTML']));
  const all = coverage({ candidates: new Set(c), read: 3, unreadable: blocked, cap: 8 });
  assert.equal(all.ok, true); assert.equal(all.all_tried, true); assert.equal(all.not_accessible.length, 10, 'listed (first ten)');
  const some = new Map(c.slice(3, 13).map(u => [u, 'NOT_HTML']));
  const left = coverage({ candidates: new Set(c), read: 3, unreadable: some, cap: 8 });
  assert.equal(left.ok, false, '15 candidates never tried'); assert.equal(left.all_tried, false); assert.equal(left.floor, 6);
  assert.equal(coverage({ candidates: new Set(c), read: 0, unreadable: new Map(c.map(u => [u, 'UNREACHABLE'])), cap: 8 }).ok, false, 'not one page read (a network outage): nothing verified, never passed');
  assert.equal(coverage({ candidates: new Set(c), read: 1, unreadable: new Map(c.slice(1).map(u => [u, 'HTTP_403'])), cap: 8 }).ok, true, 'one read, the rest refused');
});

test('a word the original has in lowercase or markdown is no new name in the rewrite', () => {
  const original = "Mindelo, São Vicente's cultural capital, offers a rich blend of music, colonial history, and vibrant street life. Explore the colorful streets, visit the historic Praça Nova, relax at Laginha Beach, and immerse yourself in the island's renowned live music scene, especially *morna* and *coladeira*.";
  const rewritten = "Things to do in Mindelo, São Vicente's cultural capital: walk the colorful streets and the historic Praça Nova, relax at Laginha Beach and hear live Morna and Coladeira music in the evening.";
  const r = pl.acceptRewrite({ original, rewritten, keyword: 'mindelo cape verde things to do', language: 'en' });
  assert.equal(r.ok, true, r.reason);
  assert.equal(pl.acceptRewrite({ original, rewritten: rewritten.replace('Laginha Beach', 'Baía das Gatas'), keyword: 'mindelo cape verde things to do', language: 'en' }).reason, 'new_name');
});

test('a PAA question with a paraphrased support gets one retry that must copy the support word for word', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '../src/index.js'), 'utf8');
  assert.match(src, /_pwbRecordUsage\('paa_answers_retry'/);
  assert.match(src, /RETRY: copy the support of each answer character for character/);
  assert.match(src, /brief\.paa_fill_review=\{asked:_open\.length,answered:additions\.length,rejected:[^}]*retry:_paaRetry\}/);
});
