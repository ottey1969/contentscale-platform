'use strict';
// Owner 2026-12-18, live Mindelo brief after #801/#802: the gate still failed. 54 expert candidates: the backfill stopped
// after 10 extra attempts with 6 read, so ±38 untried candidates still counted as needed; statistics read 2 of 28. And
// "Is Mindelo worth visiting?" lost its answer: the support passage is compared character for character.
const test = require('node:test'), assert = require('node:assert/strict');
const { backfillEvidencePages } = require('../src/prewrite-evidence-backfill.cjs');
const { mergeAnswers } = require('../src/prewrite-recovery.cjs');
const pl = require('../src/prewrite-plain-language.cjs');

test('the backfill keeps reading until enough pages are read: many PDFs and blocked sites first', async () => {
  const candidates = Array.from({ length: 40 }, (_, i) => 'https://c' + i + '.example/p');
  const corpus = new Map();
  // The first 16 candidates cannot be read (documents, refusals); the rest can.
  const fetchPage = async u => Number(u.match(/c(\d+)/)[1]) < 16 ? null : { url: u, text: 'x'.repeat(400) };
  const r = await backfillEvidencePages({ candidates, corpus, required: 10, maxAttempts: 24, fetchPage, attempted: [] });
  assert.equal(r.read, 8, 'within 24 attempts: 16 failed, 8 read');
  const src = require('fs').readFileSync(require('path').join(__dirname, '../src/index.js'), 'utf8');
  assert.match(src, /candidates:_pwbQuoteCandidateUrls,corpus:_pwbCorpusMap,required:10,maxAttempts:_pwbBf\.MAX_ATTEMPTS/);
  assert.match(src, /candidates:_pwbStatCandidateUrls,corpus:_pwbCorpusMap,required:8,maxAttempts:_pwbBf\.MAX_ATTEMPTS/);
  assert.ok(require('../src/prewrite-evidence-backfill.cjs').MAX_ATTEMPTS >= 24);
});

test('a PAA support passage counts with other quote and dash styles; the words must still match', () => {
  const page = { url: 'https://visit.example/mindelo', text: 'Is Mindelo worth visiting? Yes – it’s Cape Verde’s cultural capital, with live morna every night.' };
  const q = ['Is Mindelo worth visiting?'];
  const rows = [{ id: 1, a: 'Yes: Mindelo is the cultural capital of Cape Verde, with live morna music every night.', support: "Yes - it's Cape Verde's cultural capital, with live morna every night." }];
  assert.deepEqual(mergeAnswers([], q, rows, '', { 0: page }).map(x => x.q), q);
  const reasons = [];
  assert.deepEqual(mergeAnswers([], q, [{ id: 1, a: 'Yes, it is great.', support: 'Yes, Mindelo has the best beaches in Africa.' }], '', { 0: page }, 'en', reasons), []);
  assert.deepEqual(reasons, [{ q: q[0], reason: 'support_not_found' }], 'why it was dropped is recorded');
});

test('"lively" and "beautiful" are hollow too', () => {
  assert.deepEqual(pl.hollow('Mindelo offers a lively music scene and a beautiful coastline.', 'en'), ['lively', 'beautiful']);
  assert.deepEqual(pl.hollow('Een levendige stad met een prachtige kust.', 'nl'), ['levendige', 'prachtige']);
  assert.deepEqual(pl.hollow('Una ciudad animada con una costa hermosa.', 'es'), ['animada', 'hermosa']);
});

test('the generator records why PAA answers were dropped', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '../src/index.js'), 'utf8');
  assert.match(src, /recovery\.mergeAnswers\(\[\],_open,_obj\.paa_questions,context,sources,_pwbSerpMarket\.hl,_paaRejected\)/);
  assert.match(src, /brief\.paa_fill_review=/);
});
