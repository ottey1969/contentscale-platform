'use strict';
// Owner 2026-12-30: "2 van 5 is minder dan de Lab (5 van 6), waarom gebruikt het niet al lab" — "ja, compleet hetzelfde".
// Brief #223: the list got one write; list_retry was skipped (editorial_reserve) because the list shared the brief's 10
// calls. The list of Pre-Write and Free Growth now has the Lab's room: its own budget (up to three writes with their
// judges, whole pages in the prompt), outside the brief's calls, so the editor keeps its reserve.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'index.js'), 'utf8');
const at = SRC.indexOf("require('./section-engine.cjs')"), part = SRC.slice(at, at + 7000);

test('the list call does not use the brief cost guard and records its own usage', () => {
  const call = part.slice(part.indexOf('const call=async'), part.indexOf('const out=await _lsEngine.write'));
  assert.ok(call.length > 50, 'list call found');
  assert.doesNotMatch(call, /_pwbSkipForBudget\(|_pwbRecordUsage\(/, 'not counted against the brief');
  assert.match(call, /_lsUsage\.calls\.push\(/);
  assert.match(call, /_lsUsage\.calls\.length>=_lsBudget\.max_calls/, 'own hard cap');
  assert.match(part, /brief\.generation_usage\.list=_lsUsage/);
});

test('the same room as the Lab: three rounds and whole pages', () => {
  const w = part.slice(part.indexOf('const out=await _lsEngine.write'), part.indexOf('const out=await _lsEngine.write') + 600);
  assert.doesNotMatch(w, /promptPageChars/, 'whole pages, as in the Lab');
  assert.doesNotMatch(w, /rounds:/, 'default rounds (3), as in the Lab');
});

test('the owner sees the list calls in the diagnostics', () => {
  const free = require('../src/free-prewrite.cjs');
  const view = free.__test.view({ status: 'open', language: 'es', keyword: 'x', public_site: null, owner: true,
    brief_json: { keyword: 'x', content_decision: {}, generation_usage: { calls: [{ label: 'full_brief' }], list: { calls: [{ label: 'list_section' }, { label: 'list_review' }, { label: 'list_retry' }] } } } }, x => x, { owner: true });
  const d = require('../src/free-prewrite.cjs').__test.ownerDiagnostics({ generation_usage: { calls: [{ label: 'full_brief' }], list: { calls: [{ label: 'list_section' }, { label: 'list_retry' }] } } });
  assert.deepEqual(d.list_calls, ['list_section', 'list_retry']);
  assert.ok(view);
});
