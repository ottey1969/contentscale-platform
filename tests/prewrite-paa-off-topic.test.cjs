'use strict';
// Owner 2026-12-18, live: "content at scale" failed its quality check on "Is scale AI still growing?", a question about the
// company Scale AI. A question about another subject is set aside; a question about the topic itself never is.
const test = require('node:test'), assert = require('node:assert/strict');
const { offTopic } = require('../src/prewrite-recovery.cjs');

const Q = ['Is scale AI still growing?', 'How much does content at scale cost?', 'What is content at scale?'];

test('a question the model marks as another subject is set aside only when it lacks a main word of the keyword', () => {
  const out = offTopic(Q, [{ id: 1, off_topic: true, reason: 'About the company Scale AI' }, { id: 2, off_topic: true }, { id: 3, a: 'x', support: 'y' }], 'content at scale');
  assert.deepEqual(out.map(x => x.q), ['Is scale AI still growing?']);
  assert.equal(out[0].reason, 'About the company Scale AI');
  assert.deepEqual(out[0].missing, ['content']);
});

test('no mark from the model, a bad id or a keyword without main words: nothing is set aside', () => {
  assert.deepEqual(offTopic(Q, [{ id: 1 }, { id: 9, off_topic: true }, { id: '1', off_topic: true }], 'content at scale'), []);
  assert.deepEqual(offTopic(Q, [{ id: 1, off_topic: true }], 'how much'), []);
});

test('the PAA prompt asks for the mark, and a set-aside question does not count as unanswered', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '../src/index.js'), 'utf8');
  assert.match(src, /gets \{"id":1,"off_topic":true,"reason":"short reason"\} instead of an answer\. For every question return its numeric ID once\./);
  // Since #933 every question comes back once (an answer, off_topic, or explicit insufficient evidence), so a missing ID can be retried.
  // Since 2026-12-29 the page's own question in other words is answered by the opening too (_byOpening).
  assert.match(src, /const outstanding=_realPaa\.filter\(q=>!_s\(_paaAnswerMap\.get\(_paaKey\(q\)\)\)&&!_offTopic\.has\(_paaKey\(q\)\)&&!_byOpening\(q\)\);/);
  assert.match(src, /brief\.paa_off_topic=_paaOff/);
});
