'use strict';
// Owner 2026-12-10: a Free Pre-Write for "What is the best adult AI chat platform to use right now?" (typed with the
// quotation marks) stopped at step 2 with HTTP_502. The quotes went to Google as an exact-phrase search of a whole
// question, which returns no results. Quotes around the topic are now removed, and a search without Google results
// says so in plain words. Same day: "als er zaken zijn die verplicht moeten worden ingevuld * plaatsen".
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const request = require('supertest');
const fp = require('../src/free-prewrite.cjs');

test('quotation marks around the topic are removed before the Google search', () => {
  assert.equal(fp.cleanTopic('"What is the best adult AI chat platform to use right now?"'),
    'What is the best adult AI chat platform to use right now?');
  assert.equal(fp.cleanTopic('  “adult ai chat”  '), 'adult ai chat');
  assert.equal(fp.cleanTopic("'seo check'"), 'seo check');
  assert.equal(fp.cleanTopic('«chat sexual ia»'), 'chat sexual ia');
  // Quotes inside the topic stay: only the wrapping ones are a search operator.
  assert.equal(fp.cleanTopic('the "best" seo tool'), 'the "best" seo tool');
  assert.equal(fp.cleanTopic('""'), '');
});

test('no Google results is its own reason, not a bare HTTP_502', () => {
  const refused = fp.generatorResponse();
  refused.status(502).json({ success: false, stage: 'serp', code: 'NO_GOOGLE_RESULTS' });
  assert.throws(() => refused.check(), error => error.stage === 'serp' && error.reason === 'NO_GOOGLE_RESULTS');
  const generator = fs.readFileSync(path.join(__dirname, '../src/index.js'), 'utf8');
  assert.match(generator, /stage:'serp',[\s\S]{0,200}code:_pwbSerperStatus===200\?'NO_GOOGLE_RESULTS':'GOOGLE_UNAVAILABLE'/);
  const ui = fs.readFileSync(path.join(__dirname, '../public/free-prewrite.js'), 'utf8');
  assert.match(ui, /reason === 'NO_GOOGLE_RESULTS'/);
  assert.match(ui, /reason === 'GOOGLE_UNAVAILABLE'/);
});

test('required fields carry a visible asterisk and the form explains it, in EN, NL and ES', async () => {
  const app = express();
  app.use(express.json());
  fp.registerFreePrewrite(app, { query: () => { throw Error('no database in this test'); } });
  for (const lang of ['en', 'nl', 'es']) {
    const page = (await request(app).get('/free-pre-write?lang=' + lang).expect(200)).text;
    for (const name of ['keyword', 'email']) {
      assert.match(page, new RegExp('<span class="req" aria-hidden="true">\\*</span><input name="' + name + '"'), lang + ' ' + name);
    }
    // Since 2026-12-12 the country is a list (owner: "ik zie niet wat te doen"); it keeps its asterisk.
    assert.match(page, /<span class="req" aria-hidden="true">\*<\/span><select name="country"/, lang + ' country');
    assert.doesNotMatch(page, /<span class="req" aria-hidden="true">\*<\/span><input name="website"/);
    assert.match(page, /<p class="note req-note">\* /);
    assert.match(page, /\.req\{/);
  }
});
