'use strict';
// Owner 2026-12-18, choice A: a page nobody may read does not fail the brief; at least 6 pages must really be read.
const test = require('node:test'), assert = require('node:assert/strict');
const { coverage, reasonOf } = require('../src/prewrite-evidence-coverage.cjs');
const urls = n => Array.from({ length: n }, (_, i) => 'https://s' + i + '.example/p');

test('the Mindelo case: 10 candidates, 9 read, 1 refused access → enough', () => {
  const c = urls(10), un = new Map([[c[3], 'HTTP_403']]);
  const r = coverage({ candidates: new Set(c), read: 9, unreadable: un, cap: 10 });
  assert.equal(r.ok, true); assert.equal(r.required, 9);
  assert.deepEqual(r.not_accessible, [{ host: 's3.example', reason: 'HTTP_403' }]);
});

test('a readable page that was not read still counts; nothing is waved through', () => {
  const c = urls(10);
  assert.equal(coverage({ candidates: new Set(c), read: 9, unreadable: new Map(), cap: 10 }).ok, false, 'no reason: still needed');
});

test('at least 6 pages really read', () => {
  const c = urls(10), un = new Map(c.slice(0, 5).map(u => [u, 'BOT_CHECK']));
  const r = coverage({ candidates: new Set(c), read: 5, unreadable: un, cap: 10 });
  // Owner 2026-12-18 (after the live brief: 28 statistics candidates, 25 not accessible): when every candidate was tried,
  // the floor is not required; while untried candidates remain, it is.
  assert.equal(r.required, 5); assert.equal(r.ok, true, 'all 10 tried: 5 read, 5 bot checks');
  const untried = coverage({ candidates: new Set(urls(12)), read: 5, unreadable: un, cap: 10 });
  assert.equal(untried.floor, 6); assert.equal(untried.ok, false, '2 candidates never tried: 5 read is not enough');
  assert.equal(coverage({ candidates: new Set(urls(4)), read: 4, unreadable: new Map(), cap: 10 }).ok, true, 'fewer than 6 candidates: all of them');
  assert.equal(coverage({ candidates: new Set(urls(12)), read: 8, unreadable: new Map(), cap: 8 }).ok, true, 'the usual cap still holds');
});

test('the reason is what the reader saw', () => {
  assert.equal(reasonOf({ text: '', status: 403 }), 'HTTP_403');
  assert.equal(reasonOf({ text: '', status: 0, error: 'NOT_HTML' }), 'NOT_HTML');
  assert.equal(reasonOf({ text: 'short', status: 200 }), 'NO_READABLE_TEXT');
  assert.equal(reasonOf(null, Object.assign(Error('x'), { code: 'ETIMEDOUT' })), 'UNREACHABLE');
});

test('the generator uses it for statistics and expert sources', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '../src/index.js'), 'utf8');
  assert.match(src, /require\('\.\/prewrite-evidence-coverage\.cjs'\)/);
  assert.match(src, /_pwbExpertCoverage=_pwbCov\.coverage\(\{candidates:_pwbQuoteCandidateUrls/);
  assert.match(src, /_pwbStatCoverage=_pwbCov\.coverage\(\{candidates:_pwbStatCandidateUrls/);
});
