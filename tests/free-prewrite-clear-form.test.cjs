'use strict';
// Owner 2026-12-12: "als ik de form leeg wil hebben moet er bovenaan een clear form knop komen". The form remembers what
// was typed (draft) and refills after "Start again", so there was no way back to an empty form.
const test = require('node:test'), assert = require('node:assert/strict');
const path = require('node:path'), express = require('express');
const { registerFreePrewrite } = require('../src/free-prewrite.cjs');
let chromium = null; try { ({ chromium } = require('playwright')); } catch {}

test('"Clear form" at the top empties every field, forgets the draft and survives a reload', { skip: !chromium && 'Playwright not installed', timeout: 60000 }, async () => {
  const app = express(); app.use(express.json()); app.use(express.static(path.join(__dirname, '..', 'public')));
  registerFreePrewrite(app, { query: () => { throw Error('no database'); } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.route('**/api/free-pre-write/availability**', r => r.fulfill({ contentType: 'application/json', body: '{}' }));
    for (const [lang, label, country] of [['en', 'Clear form', 'US'], ['nl', 'Formulier leegmaken', 'NL'], ['es', 'Vaciar formulario', 'ES']]) {
      await page.goto(base + '/free-pre-write?lang=' + lang + '&website=https%3A%2F%2Fsite.example%2F&keyword=romantische%20ai%20chat&again=1');
      const button = page.locator('#intake button.clear-form');
      assert.equal((await button.textContent()).trim(), label, lang);
      // At the top: before the first field.
      assert.ok(await page.evaluate(() => { const b = document.querySelector('#intake button.clear-form'), f = document.querySelector('#intake input[name=website]');
        return !!(b.compareDocumentPosition(f) & Node.DOCUMENT_POSITION_FOLLOWING); }), lang + ' at the top');
      await page.fill('[name=email]', 'x@site.example'); await page.selectOption('[name=country]', 'MX'); await page.selectOption('[name=search-language]', 'es');
      await page.fill('[name=ai-question]', 'Romantische AI-chat'); await page.fill('[name=ai-chatgpt]', 'Pasted answer');
      await page.selectOption('[name=google-source]', 'ai_overview');
      await page.evaluate(() => localStorage.setItem('cs-free-prewrite:sent', '{"email":"old@site.example"}'));
      // Cancel keeps everything.
      page.once('dialog', d => d.dismiss());
      await button.click();
      assert.equal(await page.inputValue('[name=ai-chatgpt]'), 'Pasted answer', lang + ' cancel keeps the form');
      page.once('dialog', d => d.accept());
      await button.click();
      for (const name of ['website', 'keyword', 'slug', 'email', 'pricing-source', 'ai-question', 'ai-google_aio', 'ai-chatgpt', 'ai-perplexity', 'ai-claude', 'ai-copilot']) {
        assert.equal(await page.inputValue(`[name="${name}"]`), '', lang + ' ' + name);
      }
      assert.equal(await page.inputValue('[name=country]'), country, lang + ' country back to its default');
      assert.equal(await page.inputValue('[name=search-language]'), '', lang + ' search language back to "same as country"');
      assert.equal(await page.inputValue('[name=google-source]'), await page.evaluate(() => document.querySelector('[name=google-source]').options[0].value));
      assert.equal(await page.evaluate(() => localStorage.getItem('cs-free-prewrite:sent')), null);
      assert.equal(await page.evaluate(() => location.search), '?lang=' + lang);
      const prompt = await page.inputValue('#intake .ai-prompt');
      assert.doesNotMatch(prompt, /Romantische|romantische/, lang + ' prompt follows the empty form');
      await page.reload();
      assert.equal(await page.inputValue('[name=ai-chatgpt]'), '', lang + ' still empty after a reload');
      assert.equal(await page.inputValue('[name=keyword]'), '', lang + ' topic not refilled from the address');
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});
