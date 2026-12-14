'use strict';
// Owner 2026-12-13: "SEO TITLE GEEFT FOUT AAN: Doorzichtig & transparant zeil kopen: PVC, dikte &" and "Search intent:
// Commercial: compare options before buying — ENGELS, MOET NL ZIJN". A title over 60 characters ended on "&"; the report
// of a Dutch brief opened with ?lang=en showed English labels and intent.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const express = require('express');
let chromium = null; try { ({ chromium } = require('playwright')); } catch {}

const SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'index.js'), 'utf8');
const trimSrc = SRC.match(/  const _metaTrim=function\(v,max,prefer\)\{[\s\S]*?\n  \};/)[0];
const ctx = {}; vm.runInNewContext('const _txt=v=>String(v==null?"":v).trim();' + trimSrc + ';this.trim=_metaTrim;', ctx);

test('a shortened SEO title never ends on a connector or punctuation', () => {
  // Owner 2026-12-14 ("niet opgelost: …kopen: gids, soorten"): a title that would lose part of its list ends at the
  // last whole part instead.
  assert.equal(ctx.trim('Doorzichtig & transparant zeil kopen: gids, soorten & prijzen vergelijken', 60, 60), 'Doorzichtig & transparant zeil kopen');
  assert.equal(ctx.trim('Doorzichtig & transparant zeil kopen: PVC, dikte & UV-bestendigheid vergelijken', 60, 60), 'Doorzichtig & transparant zeil kopen');
  assert.equal(ctx.trim('Transparent tarp buying guide | Types, thickness and UV resistance for outdoor use', 60, 60), 'Transparent tarp buying guide');
  // A meta description may hold a list; only its last words are tidied.
  const d = ctx.trim('Vergelijk doorzichtig zeil: PVC, gewapend en raamzeil. Lees welke dikte past bij je veranda, boot of tent en waarom UV-bestendigheid belangrijk is voor buiten en', 159, 159);
  assert.match(d, /: PVC, gewapend en raamzeil\./); assert.doesNotMatch(d, /\s(en|of)$/);
  // A description over the limit ends at its last full sentence when enough is left, not with a half sentence and a period.
  const full = 'Doorzichtig zeil laat licht door en houdt regen en wind tegen. Vergelijk PVC-raamzeil en gewapend zeil op dikte, helderheid en UV-bestendigheid voor je veranda of boot.';
  const cutFull = ctx.trim(full, 159, 159);
  assert.ok(cutFull.length >= 140 && cutFull.length <= 159, cutFull.length + ': too little left for a full sentence, so it stays long');
  assert.match(cutFull, /UV-bestendigheid…$/, 'ends on a whole word with an ellipsis, not with a fake period');
  const long = 'Vergelijk doorzichtig zeil van PVC, gewapend zeil en raamzeil op dikte, helderheid, UV-bestendigheid en prijs per vierkante meter. Lees welke dikte past bij jouw situatie.';
  assert.equal(ctx.trim(long, 159, 159), 'Vergelijk doorzichtig zeil van PVC, gewapend zeil en raamzeil op dikte, helderheid, UV-bestendigheid en prijs per vierkante meter.');
  for (const [title, end] of [['Transparent tarpaulin buying guide: PVC, thickness and UV resistance explained', 'thickness'],
    ['Lona transparente para terraza: grosor, PVC y resistencia a los rayos UV del sol', 'PVC'],
    ['Dakreparatie kosten per m² in 2026 voor platte daken en hellende daken met', 'en']]) {
    const out = ctx.trim(title, 60, 60);
    assert.ok(out.length <= 60, out);
    assert.doesNotMatch(out, /(?:[\s,;:|/+&\-–—]|\b(?:and|or|of|en|met|voor|van|de|het|y|o|con|para|del|la|el|the|with|for|to))$/i, out);
  }
  assert.equal(ctx.trim('Short title', 60, 60), 'Short title');
});

test('the report opens in the language of the brief unless the reader picked a language', { skip: !chromium && 'Playwright not installed', timeout: 60000 }, async () => {
  const a = express(); a.use(express.json()); a.use(express.static(path.join(__dirname, '..', 'public')));
  require('../src/free-prewrite.cjs').registerFreePrewrite(a, { query: () => { throw Error('no database'); } });
  const srv = a.listen(0), base = 'http://127.0.0.1:' + srv.address().port, KEY = 'd'.repeat(64);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.route('**/api/free-pre-write/result', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ success: true, status: 'open', language: 'nl', region: 'nl', keyword: 'doorzichtig zeil', website: '', research_only: true,
      target: { mode: 'RESEARCH', url: '' }, instructions: 'RESEARCH', brief: { language: 'nl', keyword: 'doorzichtig zeil', search_intent: { primary: 'commercial' }, meta_package: { h1: 'Doorzichtig zeil kopen', seo_title: 'Doorzichtig zeil kopen' } } }) }));
    await page.route('**/api/free-pre-write/implementation-report', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ success: true, history: [], editor_brief: {} }) }));
    await page.goto(base + '/free-pre-write/r?lang=en#' + KEY);
    await page.waitForURL(/lang=nl/);
    assert.match(page.url(), /#d{64}$/, 'the private key stays in the address');
    const box = page.locator('#brief-readable'); await box.waitFor({ state: 'visible' });
    const text = await box.innerText();
    assert.match(text, /Commercieel: opties vergelijken vóór aankoop/);
    assert.doesNotMatch(text, /compare options before buying|Search intent/);
    // The reader picks English: it stays English.
    await page.click('[data-lang-switch="en"]');
    await page.waitForURL(/lang=en/); await page.locator('#brief-readable').waitFor({ state: 'visible' }); await page.waitForTimeout(500);
    assert.match(page.url(), /lang=en/);
    assert.match(await page.locator('#brief-readable').innerText(), /Commercial: compare options before buying/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});

test('the form has "Report language" (default: same as the brief) and the chosen language goes into the report link', () => {
  const free = require('../src/free-prewrite.cjs');
  const client = fs.readFileSync(path.join(__dirname, '../public/free-prewrite.js'), 'utf8');
  assert.match(client, /const resultPath = root \+ '\/r\?lang=' \+ \(reportLang \|\| lang\) \+ \(reportLang \? '&rl=1' : ''\) \+ '#' \+ key;/);
  assert.match(client, /new URLSearchParams\(location\.search\)\.get\('rl'\) === '1'/);
  const src = fs.readFileSync(path.join(__dirname, '../src/free-prewrite.cjs'), 'utf8');
  for (const [lang, label, same] of [['en', 'Report language', 'Same as the brief'], ['nl', 'Rapporttaal', 'Zelfde als de brief'], ['es', 'Idioma del informe', 'Igual que el brief']]) {
    assert.ok(src.includes("'" + label + "', '" + same + "'"), lang);
  }
  assert.match(src, /<select name="report-language"><option value="">\$\{reportLanguageTexts\[lang\]\[1\]\}<\/option>/);
  assert.ok(free);
});
