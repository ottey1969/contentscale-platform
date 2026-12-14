'use strict';
// Owner 2026-12-13: "free pre write geeft bij gemini aan dat ik geen gegevens heb toegevoegd, klopt niet" ("ik heb beide
// gedaan ook handmatig") and "bij ai zegt het ook not cited maar het kan niet is een nieuwe page".
// 1. A pasted conversation (research prompt + answer) keeps the answer after the last ANSWER: instead of being rejected.
// 2. The report says why an answer was not used (in the page language) instead of "not researched".
// 3. The form asks for the Google source before sending when the Google/Gemini field has text.
// 4. A new page is not "Your site cited: no": it cannot be cited yet; research only shows no own-site line.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const research = require('../public/prewrite-ai-answer-research.js');
const brief = require('../src/prewrite-brief-research.cjs');

const prompt = research.buildCustomerResearchPrompt('wat kost dakreparatie', { language: 'nl', market: 'NL' });
const answer = 'ANSWER:\nEen dakreparatie kost meestal tussen enkele honderden en enkele duizenden euro, afhankelijk van het type dak.\n\nRESOURCES:\nhttps://www.milieucentraal.nl/dak';

test('a pasted conversation keeps the answer after the research prompt', () => {
  const pasted = prompt + '\n\n' + answer;
  assert.equal(research.validateAnswer(pasted, 'wat kost dakreparatie').reason, 'prompt_echo', 'the whole paste is a prompt echo');
  const kept = research.salvageAnswer(pasted);
  assert.equal(kept, answer);
  assert.equal(research.validateAnswer(kept, 'wat kost dakreparatie').valid, true);
  assert.equal(research.salvageAnswer(answer), answer, 'a clean answer is unchanged');
  assert.equal(research.salvageAnswer(prompt), prompt, 'only the prompt stays a prompt (and is rejected)');
  assert.equal(research.validateAnswer(research.salvageAnswer(prompt), 'wat kost dakreparatie').valid, false);
});

test('the screening and the free form use the kept answer', () => {
  const manual = { google_aio: prompt + '\n\n' + answer, chatgpt: '', perplexity: '', claude: '', copilot: '' };
  const rejected = brief.screenManualAnswers(manual, 'wat kost dakreparatie', 'gemini', 'wat kost dakreparatie');
  assert.deepEqual(rejected, {});
  assert.equal(manual.google_aio, answer);
  const src = fs.readFileSync(path.join(__dirname, '../src/free-prewrite.cjs'), 'utf8');
  assert.match(src, /for \(const engine of aiEngines\) out\[engine\] = research\.salvageAnswer\(text\(raw\[engine\], 12000\)\);/);
  const idx = fs.readFileSync(path.join(__dirname, '../src/index.js'), 'utf8');
  assert.match(idx, /const v=_prewriteBriefResearch\.salvageAnswer\(String\(raw\[k\]\|\|''\)\.trim\(\)\);if\(!v\)return;/);
});

test('the report names the reason an answer was not used, and handles a new page and research only', () => {
  const free = require('../src/free-prewrite.cjs');
  const client = fs.readFileSync(path.join(__dirname, '../public/free-prewrite.js'), 'utf8');
  assert.match(client, /observations/);
  assert.match(client, /t\.aiNotUsed/);
  assert.match(client, /t\.newPageCite/);
  assert.match(client, /if \(own && !newPage\)/);
  const page = free.__test && free.__test.reportTexts;
  for (const lang of ['en', 'nl', 'es']) {
    const t = page[lang];
    for (const k of ['aiNotUsed', 'newPageCite', 'citedOther']) assert.ok(t[k], lang + ' ' + k);
    for (const r of ['prompt_echo', 'source_not_chosen', 'source_conflict', 'too_short', 'placeholder', 'query_only', 'context_contaminated']) assert.ok(t.aiReasons[r], lang + ' reason ' + r);
  }
});

test('the form asks for the Google source when the Google/Gemini field has text', () => {
  const client = fs.readFileSync(path.join(__dirname, '../public/free-prewrite.js'), 'utf8');
  assert.match(client, /function googleSourceMissing\(form\)/);
  assert.equal((client.match(/if \(googleSourceMissing\(/g) || []).length, 2, 'new brief and correction');
  const free = require('../src/free-prewrite.cjs');
  for (const lang of ['en', 'nl', 'es']) assert.match(free.__test.aiFieldsHtml(lang), /<select name="google-source" data-missing="[^"]{20,}"/);
});

// In the browser: the report of a new page and of a brief with a rejected Google answer.
const express = require('express');
let chromium = null; try { ({ chromium } = require('playwright')); } catch {}
const KEY = 'e'.repeat(64);
function server() { const a = express(); a.use(express.json()); a.use(express.static(path.join(__dirname, '..', 'public'))); require('../src/free-prewrite.cjs').registerFreePrewrite(a, { query: () => { throw Error('no database'); } }); return a.listen(0); }
async function report(lang, result) {
  const srv = server(), browser = await chromium.launch();
  try {
    const page = await browser.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.route('**/api/free-pre-write/result', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ success: true, status: 'open', language: lang, region: 'nl', keyword: 'dakreparatie kosten', ...result }) }));
    await page.route('**/api/free-pre-write/implementation-report', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ success: true, history: [], editor_brief: {} }) }));
    await page.goto('http://127.0.0.1:' + srv.address().port + '/free-pre-write/r?lang=' + lang + '#' + KEY);
    const box = page.locator('#brief-readable'); await box.waitFor({ state: 'visible' });
    const text = await box.innerText(); assert.deepEqual(errors, []); return text;
  } finally { await browser.close(); srv.close(); }
}
const ai = {
  google_aio: { checked: false },
  chatgpt: { checked: true, answer_summary: 'ChatGPT names roofers.', domain_citations: ['rival.example'], exact_page_citations: [], citation_sources: [] },
  perplexity: { checked: true, answer_summary: 'Perplexity cites the own blog.', domain_citations: [], exact_page_citations: ['https://www.dak.example/blog/'], citation_sources: [] },
  claude: { checked: false }, copilot: { checked: false } };
const observations = [{ engine: 'google', checked: false, validation_status: 'invalid', error_reason: 'source_not_chosen', error_message: 'Choose where this Google answer comes from: Google AI Overview or Gemini.' },
  { engine: 'claude', checked: false, validation_status: 'not_checked', error_reason: null }];

test('report: a new page cannot be cited yet, and a rejected Google answer says why (NL)', { skip: !chromium && 'Playwright not installed', timeout: 60000 }, async () => {
  const text = await report('nl', { website: 'https://dak.example/', target: { mode: 'CREATE', url: 'https://dak.example/dakreparatie-kosten/' }, instructions: 'CREATE',
    brief: { language: 'nl', keyword: 'dakreparatie kosten', content_decision: { recommended_treatment: 'CREATE_NEW_PAGE' }, meta_package: { h1: 'Dakreparatie kosten' }, ai_systems_analysis: ai, prewrite_ai_answer_research: { observations } } });
  assert.match(text, /Google AI Overview \/ Gemini · Antwoord ontvangen maar niet gebruikt/);
  assert.match(text, /Antwoord ontvangen maar niet gebruikt: Kies waar dit Google-antwoord vandaan komt: Google AI Overview of Gemini\./);
  assert.match(text, /ChatGPT Search[\s\S]*Nieuwe pagina: nog niet gepubliceerd, dus nog niet te citeren\./);
  // One formal form of address (owner 2026-12-14): "Uw site", not "Je/Jouw site".
  assert.match(text, /Perplexity[\s\S]*Uw site wordt geciteerd, met een andere pagina/);
  assert.doesNotMatch(text, /(?:Jouw|Uw) site geciteerd/);
  assert.match(text, /Claude · niet onderzocht/, 'a system without an answer stays "not researched"');
});

test('report: research only (no website) shows no own-site line', { skip: !chromium && 'Playwright not installed', timeout: 60000 }, async () => {
  const text = await report('en', { website: '', research_only: true, target: { mode: 'RESEARCH', url: '' }, instructions: 'RESEARCH',
    brief: { language: 'en', keyword: 'roof repair cost', content_decision: { recommended_treatment: 'CREATE_NEW_PAGE' }, meta_package: { h1: 'Roof repair cost' }, ai_systems_analysis: ai } });
  assert.match(text, /ChatGPT names roofers\./);
  assert.doesNotMatch(text, /Your site cited|cannot be cited yet|with another page/);
});
