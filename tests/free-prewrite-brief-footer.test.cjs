'use strict';
// Owner 2026-12-14: "in Copy brief + Download (.txt) aan het einde verwijzen naar Free Pre-Write Brief: Keyword & AI Search
// Research | ContentScale (https://app.contentscale.site/pre-write-intelligence/en-us)". The reference is in the report
// language (NL/ES pages for Dutch and Spanish) and says it is not part of the page.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const express = require('express');
let chromium = null; try { ({ chromium } = require('playwright')); } catch {}

const KEY = 'c'.repeat(64);
async function copied(lang) {
  const a = express(); a.use(express.json()); a.use(express.static(path.join(__dirname, '..', 'public')));
  require('../src/free-prewrite.cjs').registerFreePrewrite(a, { query: () => { throw Error('no database'); } });
  const srv = a.listen(0), browser = await chromium.launch();
  try {
    const page = await browser.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.route('**/api/free-pre-write/result', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ success: true, status: 'open', language: lang, region: lang === 'en' ? 'us' : lang, keyword: 'transparent tarp',
      website: '', research_only: true, target: { mode: 'RESEARCH', url: '' }, instructions: 'RESEARCH ONLY', editor_brief: { keyword: 'transparent tarp', language: lang }, brief: { language: lang, keyword: 'transparent tarp', meta_package: { h1: 'Transparent tarp' } } }) }));
    await page.route('**/api/free-pre-write/implementation-report', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ success: true, history: [], editor_brief: {} }) }));
    await page.goto('http://127.0.0.1:' + srv.address().port + '/free-pre-write/r?lang=' + lang + '#' + KEY);
    await page.locator('#editor').waitFor({ state: 'attached' });
    await page.waitForFunction(() => document.getElementById('editor').value.length > 20);
    const editor = await page.locator('#editor').inputValue();
    const download = await page.evaluate(async () => (await fetch(document.getElementById('download').href)).text());
    assert.deepEqual(errors, []);
    return { editor, download };
  } finally { await browser.close(); srv.close(); }
}

test('copy brief and download end with the reference to the Pre-Write page, in the report language', { skip: !chromium && 'Playwright not installed', timeout: 90000 }, async () => {
  const en = await copied('en');
  assert.match(en.editor, /\n---\nNot part of the page\. This brief was made with the free Pre-Write Brief by ContentScale:\nFree Pre-Write Brief: Keyword & AI Search Research \| ContentScale\nhttps:\/\/app\.contentscale\.site\/pre-write-intelligence\/en-us\n$/);
  assert.equal(en.download, en.editor, 'the .txt download is the same text');
  assert.match(en.editor, /^RESEARCH ONLY\n\n\{/, 'the brief itself comes first, unchanged');
  const nl = await copied('nl');
  assert.match(nl.editor, /Niet voor de pagina\. Deze brief is gemaakt met de gratis Pre-Write Brief van ContentScale:\nGratis Pre-Write Brief: zoekwoord- en AI-onderzoek \| ContentScale\nhttps:\/\/app\.contentscale\.site\/pre-write-intelligence\/nl\n$/);
  const es = await copied('es');
  assert.match(es.editor, /No forma parte de la página\.[\s\S]*https:\/\/app\.contentscale\.site\/pre-write-intelligence\/es\n$/);
});

test('both places that build the brief text add the reference', () => {
  const src = require('fs').readFileSync(path.join(__dirname, '..', 'public', 'free-prewrite.js'), 'utf8');
  assert.equal((src.match(/JSON\.stringify\([^;]*editor_brief[^;]*null, 2\) \+ briefFooter\(\);/g) || []).length, 2);
});
