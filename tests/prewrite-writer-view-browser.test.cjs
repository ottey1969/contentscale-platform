'use strict';
// Owner 2026-12-18: the writer must be able to start writing right away, without first analysing a research report. The
// writer brief comes first; the research stays available but folded; Copy and Download start with the same short brief.
const test = require('node:test'), assert = require('node:assert/strict');
const path = require('node:path'), express = require('express');
const { registerFreePrewrite } = require('../src/free-prewrite.cjs');
const view = require('../src/prewrite-writer-view.cjs');
const { writerBrief } = require('../src/prewrite-quality.cjs');
let chromium = null; try { ({ chromium } = require('playwright')); } catch {}

const BRIEF = require('./fixtures/prewrite-writer-mindelo.json');
const KEY = 'f'.repeat(64);
function app() { const a = express(); a.use(express.json()); a.use(express.static(path.join(__dirname, '..', 'public'))); registerFreePrewrite(a, { query: () => { throw Error('no database'); } }); return a; }
function result(withWriter) {
  const writer = view.build(BRIEF, { researchOnly: true });
  return { success: true, status: 'open', research_only: true, language: 'en', region: 'us', keyword: BRIEF.keyword,
    target: { mode: 'RESEARCH', url: '/mindelo-things-to-do/' }, instructions: 'INSTRUCTIONS', brief: BRIEF, editor_brief: writerBrief(BRIEF),
    ...(withWriter ? { writer, writer_text: view.text(writer) } : {}) };
}
async function open(browser, base, withWriter) {
  const page = await browser.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.route('**/api/free-pre-write/result', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify(result(withWriter)) }));
  await page.goto(base + '/free-pre-write/r?lang=en#' + KEY);
  const box = page.locator('#brief-readable'); await box.waitFor({ state: 'visible' });
  return { page, box, errors };
}

test('the writer brief first, in writing order; the research folded; much shorter; Copy starts with it', { skip: !chromium && 'Playwright not installed', timeout: 60000 }, async () => {
  const srv = app().listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  const browser = await chromium.launch();
  try {
    const before = await open(browser, base, false);
    const oldText = await before.box.innerText();
    const oldAll = await before.box.evaluate(b => b.textContent.replace(/\s+/g, ' ').length);
    await before.page.close();

    const { page, box, errors } = await open(browser, base, true);
    const headings = await box.locator(':scope > h3').allInnerTexts();
    const want = ['What to do', 'Title, description and H1', 'Direct answer: start the page with this', 'TL;DR', 'H2 plan', 'Top 10 and our plan',
      'Researched facts and quotes', 'Entities', 'FAQ and People Also Ask', 'Schema markup', 'Top opportunities: why our page can be better'];
    let at = -1; for (const h of want) { const i = headings.findIndex(x => x.startsWith(h)); assert.ok(i > at, '"' + h + '" in order in ' + JSON.stringify(headings)); at = i; }

    const research = box.locator(':scope > details.wb-research');
    assert.equal(await research.count(), 1);
    assert.equal(await research.evaluate(d => d.open), false, 'the research is folded');
    assert.match(await research.locator(':scope > summary').innerText(), /Research and sources/);

    const text = await box.innerText();
    // "Research extensively. Show selectively." What the writer must read is far less than the old report of the same brief,
    // and never more than what the old report already showed unfolded.
    assert.ok(text.length < oldAll * 0.5, 'visible ' + text.length + ' of ' + oldAll + ' characters in the old report');
    assert.ok(text.length <= oldText.length, 'visible ' + text.length + ', old unfolded ' + oldText.length);
    for (const s of ['Things to Do in Mindelo, Cape Verde – 1-Day Itinerary', 'With one day, combine the markets', 'How to spend one day in Mindelo',
      'A day in Mindelo can combine the markets, Laginha Beach and live morna music.', 'Not in our plan yet', '“Morna is the soul of Cape Verde.” — Cesária Évora',
      'Is Mindelo safe?', 'Google PAA', 'Article', 'A one-day walking route']) assert.ok(text.includes(s), s);
    for (const s of ['Stay one night.', 'Has six hours in port.', 'Local guide quotes.']) assert.ok(!text.includes(s), 'folded: ' + s);
    assert.ok(text.includes('Write the page.'), 'the action plan stays under What to do');
    assert.ok(text.includes('Observed') && text.includes('Potential gap') && text.includes('Verified') && text.includes('Needs verification'), 'statuses are shown');

    // The evidence behind a section opens on click, with the passage and a link to inspect (research only).
    const evidence = box.locator('.wb-section').first().locator('details.wb-evidence');
    await evidence.locator(':scope > summary').click();
    assert.match(await evidence.innerText(), /Laginha Beach is a short walk from the centre\./);
    assert.equal(await evidence.locator('a').getAttribute('rel'), 'noopener noreferrer nofollow');

    const copied = await page.locator('#editor').inputValue();
    assert.ok(copied.startsWith('# What to do'), 'Copy starts with the writer brief');
    assert.ok(copied.indexOf('INSTRUCTIONS') > copied.indexOf('# Top opportunities'), 'the data for AI tools comes after it');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});
