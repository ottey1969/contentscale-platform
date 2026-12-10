'use strict';
// Owner 2026-12-10: "start again is alles weer leeg". The "Start again" link after a failed brief only carried the website
// and the topic; the e-mail, country, slug, question, Google source and every pasted AI answer were gone, because the
// draft is cleared when a brief starts. What was sent is now kept in this browser and filled in again on "Start again".
const test = require('node:test'), assert = require('node:assert/strict');
const path = require('node:path');
const express = require('express');
const { registerFreePrewrite } = require('../src/free-prewrite.cjs');
let chromium = null; try { ({ chromium } = require('playwright')); } catch {}

function app() {
  const a = express(); a.use(express.json()); a.use(express.static(path.join(__dirname, '..', 'public')));
  registerFreePrewrite(a, { query: () => { throw Error('no database'); } }); return a;
}

test('"Start again" after a failed brief fills in everything that was sent', { skip: !chromium && 'Playwright not installed', timeout: 60000 }, async () => {
  const srv = app().listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.route('**/api/free-pre-write/availability**', r => r.fulfill({ contentType: 'application/json', body: '{}' }));
    await page.route('**/api/free-pre-write', r => r.request().method() === 'POST'
      ? r.fulfill({ status: 202, contentType: 'application/json', body: '{"success":true}' }) : r.continue());
    await page.route('**/api/free-pre-write/result', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({
      success: true, status: 'failed', website: 'https://site.example/', keyword: 'best adult ai chat',
      failure: { stage: 'serp', step: 2, reason: 'NO_GOOGLE_RESULTS' } }) }));
    await page.goto(base + '/free-pre-write?lang=en');
    const filled = {
      website: 'https://site.example/', keyword: 'best adult ai chat', slug: '/adult-ai-chat/', email: 'tester@site.example',
      country: 'NL', 'pricing-source': 'https://site.example/pricing/', 'ai-question': 'What is the best adult AI chat?',
      'ai-google_aio': 'Google answer', 'ai-chatgpt': 'ChatGPT answer', 'ai-perplexity': 'Perplexity answer',
      'ai-claude': 'Claude answer', 'ai-copilot': 'Copilot answer'
    };
    for (const [name, value] of Object.entries(filled)) await page.fill(`[name="${name}"]`, value);
    await page.selectOption('[name=google-source]', 'ai_overview');
    await page.click('#intake button[type=submit]');
    await page.waitForURL(u => u.pathname === '/free-pre-write/r');
    await page.locator('#retry').waitFor({ state: 'visible' });
    await page.click('#retry');
    await page.waitForURL(u => u.pathname === '/free-pre-write');
    await page.locator('#intake').waitFor({ state: 'visible' });
    for (const [name, value] of Object.entries(filled)) assert.equal(await page.inputValue(`[name="${name}"]`), value, name);
    assert.equal(await page.inputValue('[name=google-source]'), 'ai_overview');
    // A fresh visit without "Start again" does not get the old answers back.
    await page.evaluate(() => localStorage.removeItem('cs-free-prewrite:intake'));
    await page.goto(base + '/free-pre-write?lang=en');
    assert.equal(await page.inputValue('[name=ai-chatgpt]'), '');
  } finally { await browser.close(); srv.close(); }
});

// Owner 2026-12-10: "voor de onderzoek zonder website moeten de scan tekst worden aangepast". Research without a website
// never reads a website, so step 1 must not say "Reading your website".
test('research without a website does not say it reads a website', { skip: !chromium && 'Playwright not installed', timeout: 60000 }, async () => {
  const srv = app().listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  const browser = await chromium.launch();
  try {
    const expected = { en: 'Preparing the research (no website, so no site checks)', nl: 'Onderzoek voorbereiden (zonder website, dus geen sitecontrole)',
      es: 'Preparando la investigación (sin sitio web, sin revisar ningún sitio)' };
    for (const lang of ['en', 'nl', 'es']) {
      for (const researchOnly of [true, false]) {
        const page = await browser.newPage();
        await page.route('**/api/free-pre-write/result', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({
          success: true, status: 'generating', ...(researchOnly ? { research_only: true, website: null } : { website: 'https://site.example/' }),
          keyword: 'adult ai chat', progress: { stage: 'serp', step: 2, steps: 5, elapsed_seconds: 12 } }) }));
        await page.goto(base + '/free-pre-write/r?lang=' + lang + '#' + 'e'.repeat(64));
        await page.locator('#progress').waitFor({ state: 'visible' });
        const first = (await page.locator('#progress-list li').first().textContent()).trim();
        if (researchOnly) assert.equal(first, expected[lang], lang);
        else assert.notEqual(first, expected[lang], lang + ' with website');
        await page.close();
      }
    }
  } finally { await browser.close(); srv.close(); }
});
