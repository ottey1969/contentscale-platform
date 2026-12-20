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
function result(withWriter, brief = BRIEF) {
  const writer = view.build(brief, { researchOnly: true });
  return { success: true, status: 'open', research_only: true, language: 'en', region: 'us', keyword: brief.keyword,
    target: { mode: 'RESEARCH', url: '/mindelo-things-to-do/' }, instructions: 'INSTRUCTIONS', brief, editor_brief: writerBrief(brief),
    ...(withWriter ? { writer, writer_text: view.text(writer) } : {}) };
}
async function open(browser, base, withWriter, brief = BRIEF) {
  const page = await browser.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.route('**/api/free-pre-write/result', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify(result(withWriter, brief)) }));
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
    const want = ['What to do', 'Title, description and H1', 'Direct answer: start the page with this', 'TL;DR', 'AI systems: what they show and the text that combines it', 'Ready for the five AI systems', 'H2 plan', 'Top 10 and our plan',
      'Researched facts and quotes', 'Entities', 'FAQ and People Also Ask', 'Schema markup', 'Top opportunities: why our page can be better'];
    let at = -1; for (const h of want) { const i = headings.findIndex(x => x.startsWith(h)); assert.ok(i > at, '"' + h + '" in order in ' + JSON.stringify(headings)); at = i; }

    const research = box.locator(':scope > details.wb-research');
    assert.equal(await research.count(), 1);
    assert.equal(await research.evaluate(d => d.open), false, 'the research is folded');
    assert.match(await research.locator(':scope > summary').innerText(), /Research and sources/);

    const text = await box.innerText();
    // "Research extensively. Show selectively." What the writer must read is far less than the old report of the same brief,
    // and never more than what the old report already showed unfolded.
    // The AI-systems block is new content the old report never had (owner 2026-12-18): measured on its own and capped,
    // so the rest of the brief keeps its reduction.
    const blockLen = start => box.evaluate((b, start) => { let on = false, n = 0; for (const x of b.children) { if (x.tagName === 'H3') on = x.textContent.startsWith(start); if (on) n += x.tagName === 'DETAILS' ? x.querySelector('summary').innerText.length : x.innerText.length; } return n; }, start);
    const aiBlock = await blockLen('AI systems'), readyBlock = await blockLen('Ready for the five');
    assert.ok(aiBlock > 0 && aiBlock <= 1100, 'AI systems block ' + aiBlock + ' characters');
    // The four AI-readiness checks (owner 2026-12-18), also new content: one line each.
    assert.ok(readyBlock > 0 && readyBlock <= 750, 'readiness block ' + readyBlock + ' characters');
    // The checked list section (owner 2026-12-19) is new content too, the text to paste: measured on its own and capped.
    const listBlock = await blockLen('Ready to paste');
    assert.ok(listBlock > 0 && listBlock <= 900, 'list section block ' + listBlock + ' characters');
    const aiLen = aiBlock + readyBlock + listBlock;
    assert.ok(text.length - aiLen < oldAll * 0.5, 'visible ' + (text.length - aiLen) + ' of ' + oldAll + ' characters in the old report');
    assert.ok(text.length - aiLen <= oldText.length, 'visible ' + (text.length - aiLen) + ', old unfolded ' + oldText.length);
    for (const s of ['Things to Do in Mindelo, Cape Verde – 1-Day Itinerary', 'With one day, combine the markets', 'How to spend one day in Mindelo',
      'A day in Mindelo can combine the markets, Laginha Beach and live morna music.', 'Not in our plan yet', '“Morna is the soul of Cape Verde.” — Cesária Évora',
      'Is Mindelo safe?', 'Google PAA', 'Article', 'A one-day walking route']) assert.ok(text.includes(s), s);
    for (const s of ['Stay one night.', 'Has six hours in port.', 'Local guide quotes.']) assert.ok(!text.includes(s), 'folded: ' + s);
    // "What to do" (owner 2026-12-18, "holle taal"): concrete steps from the checks; the real generic model steps are left out.
    assert.ok(text.includes('Add the 7 topics from the top 10 that are not in our plan yet'), 'a concrete step');
    for (const s of ['Create comprehensive content', 'Optimize meta tags', 'Ensure all claims', 'Review and refine']) assert.ok(!text.includes(s), 'generic step shown: ' + s);
    // Five AI systems: form per system, points with how many show them. No combined text (owner 2026-12-20).
    for (const s of ['4 of 5 AI systems checked.', 'Not checked Microsoft Copilot', 'Use a list of 5 items (2/4 answer with a list).',
      'Name who said it: author, expert or organisation (Perplexity).', 'Mercado Municipal in the morning', '2/4 · ChatGPT Search, Perplexity']) assert.ok(text.includes(s), s);
    for (const s of ['Combined text', 'Covers 4 of 4 points.', 'With a spare day, take the morning ferry to Santo Antão.']) assert.ok(!text.includes(s), 'still shown: ' + s);
    for (const s of ['Reachable Check on publication No website yet', 'Answer in the first paragraph Fix', 'misses the question\'s words: cape, verde',
      'Author and date Check on publication']) assert.ok(text.includes(s), s);
    const per = box.locator('details', { has: page.locator(':scope > summary', { hasText: 'Per AI system' }) });
    await per.locator(':scope > summary').click();
    const perText = await per.innerText();
    for (const s of ['Numbered list of 5', 'Prose', '“According to travel writer Ana Lopes, the carnival”']) assert.ok(perText.includes(s), 'per system: ' + s);
    assert.equal((text.match(/Optional questions outside the main topic/g) || []).length, (await box.locator('h4', { hasText: 'Optional questions' }).count()) && 1, 'optional questions once, not after every FAQ');
    assert.ok(text.includes('Observed') && text.includes('Potential gap') && text.includes('Verified') && text.includes('Needs verification'), 'statuses are shown');

    // The evidence behind a section opens on click, with the passage and a link to inspect (research only).
    const evidence = box.locator('.wb-section').first().locator('details.wb-evidence');
    await evidence.locator(':scope > summary').click();
    assert.match(await evidence.innerText(), /Laginha Beach is a short walk from the centre\./);
    assert.equal(await evidence.locator('a').getAttribute('rel'), 'noopener noreferrer nofollow');
    // An AI point: the pages to link to, once each with who cited them, never a competitor; then what each system said (owner 2026-12-19).
    const aiSource = box.locator('table.wb-ai-points details.wb-point-sources').first();
    assert.equal(await aiSource.locator(':scope > summary').innerText(), 'Link to (2)');
    await aiSource.locator(':scope > summary').click();
    assert.deepEqual(await aiSource.locator('.wb-links a').evaluateAll(x => x.map(a => [a.textContent, a.getAttribute('href')])),
      [['mindelo-culture.example ↗', 'https://mindelo-culture.example/guide/'], ['visitcapverde.example ↗', 'https://visitcapverde.example/sao-vicente/']]);
    const said = await aiSource.innerText();
    assert.match(said, /cited by ChatGPT Search, Perplexity/);
    assert.match(said, /What each AI system says/i);
    assert.match(said, /Claude cited no source pages in this answer\./);
    assert.ok(!/tripguide|utm_source|Research only/.test(said), said);
    // The checked list section: its own section, open, copied as Markdown (owner 2026-12-19).
    const readyHead = box.locator('h3', { hasText: 'Ready to paste: list section' });
    assert.equal(await readyHead.count(), 1);
    const ready = box.locator('.wb-list-ready');
    assert.match(await ready.innerText(), /checked against the page it links to \(2 pages read\): 3 kept, 2 left out/);
    // Owner 2026-12-20 (screenshot in Free Growth): long lines ran out of the box. The text wraps, on any page.
    // Free Growth has no Pre-Write stylesheet, so the wrapping is set on the box itself.
    const box2 = await ready.locator('pre').evaluate(el => ({ inline: el.style.whiteSpace, ws: getComputedStyle(el).whiteSpace, over: el.scrollWidth - el.clientWidth }));
    assert.equal(box2.inline, 'pre-wrap', 'set on the element, so it holds in Free Growth too');
    assert.equal(box2.ws, 'pre-wrap'); assert.ok(box2.over <= 1, 'no horizontal overflow: ' + box2.over);
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await ready.locator('button.wb-list-ready-copy').click();
    await ready.locator('button.wb-list-ready-copy', { hasText: '✓ Copied' }).waitFor({ timeout: 5000 });
    assert.match(await page.evaluate(() => navigator.clipboard.readText()), /^## What are the best things to do in Mindelo\?\n\n1\. \*\*Relax at Laginha Beach\*\*/);
    // With a checked section the recipe is not shown (owner 2026-12-19, after the first live run).
    assert.equal(await box.locator('.wb-recipe').count(), 0);

    const copied = await page.locator('#editor').inputValue();
    assert.ok(copied.startsWith('# What to do'), 'Copy starts with the writer brief');
    assert.ok(copied.indexOf('INSTRUCTIONS') > copied.indexOf('# Top opportunities'), 'the data for AI tools comes after it');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});

test('without a checked list section: "Write the list section yourself" with the formula, steps and a prompt to copy', { skip: !chromium && 'Playwright not installed', timeout: 60000 }, async () => {
  const srv = app().listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  const browser = await chromium.launch();
  try {
    const brief = JSON.parse(JSON.stringify(BRIEF)); delete brief.list_section;
    const { page, box, errors } = await open(browser, base, true, brief);
    assert.equal(await box.locator('.wb-list-ready').count(), 0);
    // Owner 2026-12-20: "zonder ai prompt" — the formula and the steps, no prompt and no copy button.
    const recipe = box.locator('.wb-recipe');
    await recipe.locator(':scope > summary').click();
    assert.match(await recipe.innerText(), /Write the list section yourself[\s\S]*Question H2 → 1–2 sentence answer[\s\S]*open each link and confirm/);
    // Owner 2026-12-20 evening: the prompt for an external AI is back, with a copy button.
    assert.match(await recipe.innerText(), /Prompt for an external AI/);
    assert.match(await recipe.locator('pre.wb-prompt').innerText(), /Write a list section for a web page about/);
    assert.equal(await recipe.locator('button.wb-prompt-copy').count(), 1);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});

test('the progress line disappears once the brief is ready', { skip: !chromium && 'Playwright not installed', timeout: 60000 }, async () => {
  const srv = app().listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage(); let calls = 0;
    await page.route('**/api/free-pre-write/result', r => r.fulfill({ contentType: 'application/json',
      body: JSON.stringify(calls++ === 0 ? { success: true, status: 'generating', progress: { step: 1 } } : result(true)) }));
    await page.goto(base + '/free-pre-write/r?lang=en#' + KEY);
    await page.locator('#brief-readable').waitFor({ state: 'visible', timeout: 20000 });
    assert.ok(calls >= 2, 'it was generating first');
    assert.doesNotMatch(await page.locator('#status').innerText(), /Research in progress/);
  } finally { await browser.close(); srv.close(); }
});
