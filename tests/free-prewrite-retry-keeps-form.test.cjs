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

// Owner 2026-12-10: "als ik alleen onderzoek doe moet dat niet getoond worden bij het scannen: Reading your website /
// Checking facts, links and quality". Research without a website shows only its three steps, numbered 1 to 3.
test('research without a website shows only the Google, ranking pages and writing steps', { skip: !chromium && 'Playwright not installed', timeout: 90000 }, async () => {
  const srv = app().listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  const browser = await chromium.launch();
  const visible = page => page.locator('#progress-list li:visible').allTextContents().then(x => x.map(t => t.trim()));
  try {
    // Owner 2026-12-11: "voor onderzoek alleen moet het ook zeggen dat het AI systemen onderzoekt". The AI answers are
    // checked right after the Google results, so step 1 names both.
    const three = { en: ['Checking Google results and AI answers (ChatGPT, Perplexity, Gemini, Claude, Copilot)', 'Reading the pages that rank', 'Writing the brief with AI'],
      nl: ['Google-resultaten en AI-antwoorden bekijken (ChatGPT, Perplexity, Gemini, Claude, Copilot)', 'De pagina’s lezen die goed scoren', 'De brief schrijven met AI'],
      es: ['Revisando los resultados de Google y las respuestas de IA (ChatGPT, Perplexity, Gemini, Claude, Copilot)', 'Leyendo las páginas que posicionan', 'Escribiendo el brief con IA'] };
    const ofThree = { en: 'Step 2 of 3', nl: 'Stap 2 van 3', es: 'Paso 2 de 3' };
    for (const lang of ['en', 'nl', 'es']) {
      for (const researchOnly of [true, false]) {
        const page = await browser.newPage();
        await page.route('**/api/free-pre-write/result', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({
          success: true, status: 'generating', ...(researchOnly ? { research_only: true, website: null } : { website: 'https://site.example/' }),
          keyword: 'adult ai chat', progress: { stage: 'competitor_scrape', step: 3, steps: 5, elapsed_seconds: 12 } }) }));
        await page.goto(base + '/free-pre-write/r?lang=' + lang + '#' + 'e'.repeat(64));
        await page.locator('#progress').waitFor({ state: 'visible' });
        const items = await visible(page);
        const kicker = await page.locator('#progress-step').textContent();
        if (researchOnly) {
          assert.deepEqual(items, three[lang], lang);
          assert.ok(kicker.startsWith(ofThree[lang]), lang + ': ' + kicker);
          assert.ok(kicker.endsWith(three[lang][1]), lang + ': ' + kicker);
        } else {
          assert.equal(items.length, 5, lang + ' with website');
          assert.ok(kicker.includes(' 3 ') && /5/.test(kicker), lang + ' with website: ' + kicker);
        }
        await page.close();
      }
    }
    // A failure says the step in the same numbering.
    const page = await browser.newPage();
    await page.route('**/api/free-pre-write/result', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({
      success: true, status: 'failed', research_only: true, website: null, keyword: 'x', failure: { stage: 'gemini', step: 4, reason: 'HTTP_502' } }) }));
    await page.goto(base + '/free-pre-write/r?lang=en#' + 'e'.repeat(64));
    await page.locator('#retry').waitFor({ state: 'visible' });
    assert.match(await page.locator('#status').textContent(), /step 3 \(Writing the brief with AI\)/);
  } finally { await browser.close(); srv.close(); }
});
