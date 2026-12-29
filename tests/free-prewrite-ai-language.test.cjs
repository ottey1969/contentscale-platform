'use strict';
// Owner 2026-12-12: "als de country nl is dan moet de ai vragen in het nederlands, dan beste is om (nl) of iets dergelijks
// te laten plaatsen zodat we zeker weten dat ai het begrijpt, nu komt er soms engels of duits". The research prompt had no
// language or market, the automatic fetch sent the language of the page (EN) instead of the search country, and the
// automatic Perplexity check sent the bare keyword. "Romantische AI-chat" is also German. The prompt now names the language
// and market of the search country; the question itself stays unchanged.
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
const lib = require('../src/prewrite-ai-answer-research.cjs');
const aiFetch = require('../src/prewrite-ai-fetch.cjs');
const fp = require('../src/free-prewrite.cjs');
const { countryLanguage } = require('../src/country-language.cjs');
const { DEFAULT_LANGUAGE } = require('../src/rank-free/engine.cjs');

test('the search country decides the answer language; one list for the whole platform', () => {
  assert.equal(countryLanguage('nl'), 'nl');
  assert.equal(countryLanguage('BE'), 'nl');
  assert.equal(countryLanguage('mx'), 'es');
  assert.equal(countryLanguage('us'), 'en');
  assert.equal(countryLanguage('de'), 'de');
  assert.equal(countryLanguage('uk'), 'en');
  assert.equal(countryLanguage('zz'), '');
  assert.equal(DEFAULT_LANGUAGE.nl, 'nl', 'the rank tracker uses the same list');
});

test('the research prompt names the language and market; the question stays unchanged', () => {
  const nl = lib.buildCustomerResearchPrompt('Romantische AI-chat', { language: 'nl', country: 'nl' });
  assert.match(nl, /QUERY:\n\nRomantische AI-chat\n/);
  assert.match(nl, /LANGUAGE AND MARKET: Dutch \(nl\) · Netherlands \(NL\)/);
  assert.match(nl, /Write the ANSWER in Dutch/);
  const es = lib.buildCustomerResearchPrompt('chat erótico con ia', { language: 'es', country: 'mx' });
  assert.match(es, /LANGUAGE AND MARKET: Spanish \(es\) · Mexico \(MX\)/);
  // Without a market (the Tracker) the prompt is exactly as before.
  assert.equal(lib.buildCustomerResearchPrompt('seo check'), lib.buildCustomerResearchPrompt('seo check', {}));
  assert.doesNotMatch(lib.buildCustomerResearchPrompt('seo check'), /LANGUAGE AND MARKET/);
});

test('fetched answers use the language of the search country', async () => {
  const sent = [];
  const fetchImpl = async (url, opt) => { sent.push({ url, body: JSON.parse(opt.body || '{}') });
    return { ok: true, json: async () => url.includes('perplexity') ? { choices: [{ message: { content: 'ANSWER: Een antwoord.' } }], citations: ['https://a.example/'] }
      : { organic: [] } }; };
  await aiFetch.fetchAiAnswer('perplexity', 'Romantische AI-chat', { env: { PERPLEXITY_API_KEY: 'k' }, fetchImpl, language: 'nl', country: 'nl' });
  assert.match(sent[0].body.messages[0].content, /Write the ANSWER in Dutch/);
  await aiFetch.fetchAiAnswer('google_aio', 'Romantische AI-chat', { env: { SERPER_API_KEY: 'k' }, fetchImpl, language: 'nl', country: 'nl' });
  const serper = sent.find(x => x.url.includes('serper.dev'));
  assert.equal(serper.body.hl, 'nl'); assert.equal(serper.body.gl, 'nl');
});

test('the owner fetch follows the search country, not the language of the page', async () => {
  process.env.GROWTH_FREE_ADMIN_KEY = 'lang-secret-0123456789abcdef0123';
  const { sign } = require('../src/owner-session.cjs');
  const exp = Date.now() + 3600000, cookie = 'gf_admin=' + exp + '.' + sign(process.env.GROWTH_FREE_ADMIN_KEY, String(exp));
  const calls = [];
  const app = express(); app.use(express.json());
  fp.registerFreePrewrite(app, { query: async () => ({ rows: [] }) }, { fetchAiAnswer: async (engine, q, opt) => { calls.push({ engine, q, ...opt }); return { status: 'SUCCESS', text: 'ANSWER: x\n\nRESOURCES:\nNO VERIFIED RESOURCES' }; } });
  await request(app).post('/api/free-pre-write/ai-answer').set('Cookie', cookie)
    .send({ engine: 'chatgpt', question: 'Romantische AI-chat', language: 'en', country: 'nl' }).expect(200);
  assert.equal(calls[0].language, 'nl');
  assert.equal(calls[0].country, 'nl');
  assert.equal(calls[0].q, 'Romantische AI-chat');
  // An unknown country keeps the language that was sent.
  await request(app).post('/api/free-pre-write/ai-answer').set('Cookie', cookie)
    .send({ engine: 'chatgpt', question: 'q', language: 'es', country: 'zz' }).expect(200);
  assert.equal(calls[1].language, 'es');
});

test('the automatic Perplexity check uses the same prompt in the language of the search country', async () => {
  const calls = [];
  const fetchAnswer = async (engine, q, opt) => { calls.push({ engine, q, ...opt }); return { status: 'SUCCESS', text: 'ANSWER: Nederlands antwoord.\n\nRESOURCES:\nhttps://a.example/' }; };
  const filled = await fp.withPerplexityAnswer({ ai_question: 'Romantische AI-chat', perplexity: '' }, { keyword: 'romantische ai chat', region: 'nl', language: 'en', env: { PERPLEXITY_API_KEY: 'k' }, fetchAiAnswer: fetchAnswer });
  assert.deepEqual(calls.map(c => [c.engine, c.q, c.language, c.country]), [['perplexity', 'Romantische AI-chat', 'nl', 'nl']]);
  assert.match(filled.perplexity, /Nederlands antwoord/);
  // The topic when no question was asked.
  calls.length = 0;
  await fp.withPerplexityAnswer({ perplexity: '' }, { keyword: 'romantische ai chat', region: 'nl', language: 'en', env: { PERPLEXITY_API_KEY: 'k' }, fetchAiAnswer: fetchAnswer });
  assert.equal(calls[0].q, 'romantische ai chat');
  // A pasted Perplexity answer, no key, or a failed fetch: nothing changes (the generator keeps its own fallback).
  calls.length = 0;
  assert.equal((await fp.withPerplexityAnswer({ perplexity: 'pasted' }, { keyword: 'x', region: 'nl', env: { PERPLEXITY_API_KEY: 'k' }, fetchAiAnswer: fetchAnswer })).perplexity, 'pasted');
  assert.equal((await fp.withPerplexityAnswer({ perplexity: '' }, { keyword: 'x', region: 'nl', env: {}, fetchAiAnswer: fetchAnswer })).perplexity, '');
  assert.equal(calls.length, 0);
  const broken = async () => { throw Error('down'); };
  assert.equal((await fp.withPerplexityAnswer({ perplexity: '' }, { keyword: 'x', region: 'nl', env: { PERPLEXITY_API_KEY: 'k' }, fetchAiAnswer: broken })).perplexity, '');
  assert.equal((await fp.withPerplexityAnswer({ perplexity: '' }, { keyword: 'x', region: 'nl', env: { PERPLEXITY_API_KEY: 'k' }, fetchAiAnswer: async () => ({ status: 'NO_ANSWER' }) })).perplexity, '');
});

let chromium = null; try { ({ chromium } = require('playwright')); } catch {}
test('the prompt to copy into each AI system follows the search country', { skip: !chromium && 'Playwright not installed', timeout: 60000 }, async () => {
  const path = require('node:path');
  const app = express(); app.use(express.json()); app.use(express.static(path.join(__dirname, '..', 'public')));
  fp.registerFreePrewrite(app, { query: () => { throw Error('no database'); } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.route('**/api/free-pre-write/availability**', r => r.fulfill({ contentType: 'application/json', body: '{}' }));
    await page.goto(base + '/free-pre-write?lang=en');
    await page.fill('[name=ai-question]', 'Romantische AI-chat');
    await page.selectOption('[name=country]', 'NL');
    const prompt = () => page.inputValue('#intake .ai-prompt');
    assert.match(await prompt(), /QUERY:\n\nRomantische AI-chat\n/);
    assert.match(await prompt(), /LANGUAGE AND MARKET: Dutch \(nl\) · Netherlands \(NL\)/);
    await page.selectOption('[name=country]', 'MX');
    assert.match(await prompt(), /LANGUAGE AND MARKET: Spanish \(es\) · Mexico \(MX\)/);

  } finally { await browser.close(); srv.close(); }
});

// Owner 2026-12-12: "ik zie ... "language": "en" ... terwijl ik nl kies". Without a website the brief took the language of
// the page (?lang=en) instead of the search country.
test('the brief language follows the search country; the website market still wins', () => {
  assert.equal(fp.briefLanguageOf({ market: null, region: 'nl', language: 'en' }), 'nl');
  assert.equal(fp.briefLanguageOf({ market: null, region: 'BE', language: 'en' }), 'nl');
  assert.equal(fp.briefLanguageOf({ market: null, region: 'mx', language: 'nl' }), 'es');
  assert.equal(fp.briefLanguageOf({ market: null, region: 'us', language: 'nl' }), 'en');
  // A country whose language the brief does not support, or an unknown one: the language of the page.
  assert.equal(fp.briefLanguageOf({ market: null, region: 'de', language: 'en' }), 'en');
  assert.equal(fp.briefLanguageOf({ market: null, region: 'zz', language: 'es' }), 'es');
  // A website on es./nl. decides, as before.
  assert.equal(fp.briefLanguageOf({ market: { language: 'es', region: 'es' }, region: 'nl', language: 'en' }), 'es');
});

// Owner 2026-12-12: "language en market hoeft niet hetzelfde te zijn". Spanish speakers in the US, English speakers in
// the Netherlands: the search language can be chosen next to the country. "Same as country" keeps the country rule.
test('a chosen search language wins over the country and the website market', () => {
  assert.equal(fp.briefLanguageOf({ market: null, region: 'nl', language: 'nl', searchLanguage: 'en' }), 'en');
  assert.equal(fp.briefLanguageOf({ market: null, region: 'us', language: 'en', searchLanguage: 'es' }), 'es');
  assert.equal(fp.briefLanguageOf({ market: { language: 'es', region: 'es' }, region: 'es', language: 'es', searchLanguage: 'en' }), 'en');
  // Empty = same as country; a language the brief cannot be made in is not accepted as a choice.
  assert.equal(fp.briefLanguageOf({ market: null, region: 'nl', language: 'en', searchLanguage: '' }), 'nl');
  assert.equal(fp.briefLanguageOf({ market: null, region: 'nl', language: 'en', searchLanguage: 'ar' }), 'nl');
});

test('the chosen search language reaches the AI fetch and the Perplexity check', async () => {
  process.env.GROWTH_FREE_ADMIN_KEY = 'lang-secret-0123456789abcdef0123';
  const { sign } = require('../src/owner-session.cjs');
  const exp = Date.now() + 3600000, cookie = 'gf_admin=' + exp + '.' + sign(process.env.GROWTH_FREE_ADMIN_KEY, String(exp));
  const calls = [];
  const app = express(); app.use(express.json());
  fp.registerFreePrewrite(app, { query: async () => ({ rows: [] }) }, { fetchAiAnswer: async (engine, q, opt) => { calls.push(opt); return { status: 'SUCCESS', text: 'ANSWER: x\n\nRESOURCES:\nNO VERIFIED RESOURCES' }; } });
  await request(app).post('/api/free-pre-write/ai-answer').set('Cookie', cookie)
    .send({ engine: 'chatgpt', question: 'romantic ai chat', language: 'nl', searchLanguage: 'en', country: 'nl' }).expect(200);
  assert.deepEqual([calls[0].language, calls[0].country], ['en', 'nl']);
  const seen = [];
  await fp.withPerplexityAnswer({ perplexity: '' }, { keyword: 'romantic ai chat', region: 'nl', searchLanguage: 'en', language: 'nl', env: { PERPLEXITY_API_KEY: 'k' },
    fetchAiAnswer: async (e, q, opt) => { seen.push(opt); return { status: 'NO_ANSWER' }; } });
  assert.deepEqual([seen[0].language, seen[0].country], ['en', 'nl']);
});

test('the form offers "Same as country" or a search language, and sends the choice', { skip: !chromium && 'Playwright not installed', timeout: 60000 }, async () => {
  const path = require('node:path');
  const app = express(); app.use(express.json()); app.use(express.static(path.join(__dirname, '..', 'public')));
  fp.registerFreePrewrite(app, { query: () => { throw Error('no database'); } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.route('**/api/free-pre-write/availability**', r => r.fulfill({ contentType: 'application/json', body: '{}' }));
    let sent = null;
    await page.route('**/api/free-pre-write', r => { if (r.request().method() !== 'POST') return r.continue(); sent = JSON.parse(r.request().postData());
      return r.fulfill({ status: 503, contentType: 'application/json', body: '{"success":false,"code":"UNAVAILABLE"}' }); });
    await page.goto(base + '/free-pre-write?lang=nl');
    const select = page.locator('#intake select[name=search-language]');
    assert.deepEqual(await select.locator('option').evaluateAll(o => o.map(x => x.value)), ['', 'en', 'nl', 'es']);
    assert.equal(await select.inputValue(), '', 'default: same as country');
    await page.fill('[name=keyword]', 'romantic ai chat'); await page.selectOption('[name=country]', 'NL');
    assert.match(await page.inputValue('#intake .ai-prompt'), /LANGUAGE AND MARKET: Dutch \(nl\) · Netherlands \(NL\)/);
    await select.selectOption('en');
    assert.match(await page.inputValue('#intake .ai-prompt'), /LANGUAGE AND MARKET: English \(en\) · Netherlands \(NL\)/);
    await page.fill('[name=email]', 'x@site.example');
    await page.click('#intake button[type=submit]');
    for (let i = 0; i < 40 && !sent; i++) await page.waitForTimeout(100);
    assert.equal(sent.searchLanguage, 'en'); assert.equal(sent.region.toLowerCase(), 'nl');
  } finally { await browser.close(); srv.close(); }
});

// Owner 2026-12-12: "ik zie niet wat te doen" (the country was a bare text box with "US"; "ar" is Argentina, not Arabia).
// The country is a list with names in the language of the page; the search language explains itself with an example.
test('the country is a list of named countries, with the search language explained', async () => {
  const app = express(); app.use(express.json());
  fp.registerFreePrewrite(app, { query: () => { throw Error('no database'); } });
  const expected = { en: ['Saudi Arabia (SA)', 'Argentina (AR)', 'US', 'Same as country'], nl: ['Saoedi-Arabië (SA)', 'Argentinië (AR)', 'NL', 'Zelfde als land'],
    es: ['Arabia Saudí (SA)', 'Argentina (AR)', 'ES', 'Igual que el país'] };
  for (const [lang, [sa, ar, chosen, same]] of Object.entries(expected)) {
    const page = (await request(app).get('/free-pre-write?lang=' + lang).expect(200)).text;
    const select = page.match(/<select name="country"[^>]*>([\s\S]*?)<\/select>/);
    assert.ok(select, lang + ' country list');
    assert.match(select[1], new RegExp('<option value="SA">' + sa.replace(/[()]/g, '\\$&') + '</option>'), lang);
    assert.match(select[1], new RegExp('<option value="AR">' + ar.replace(/[()]/g, '\\$&') + '</option>'), lang);
    assert.match(select[1], new RegExp('<option value="' + chosen + '" selected>'), lang + ' default');
    assert.equal((select[1].match(/<option /g) || []).length, 62, lang + ' the Pre-Write country list (owner 2026-12-29: Peru and the other Spanish-speaking Latin American countries)');
    assert.match(page, new RegExp('<option value="">' + same + '</option>'));
    assert.match(page, /<p class="note search-language-note">/);
  }
});

// Owner 2026-12-18: "Gemini kan ook automatisch". An empty Google answer is fetched like Perplexity: the AI Overview when
// Google shows one and its text can be read, otherwise Gemini with Google Search. A pasted answer, or "no AI Overview"
// chosen by hand, is never replaced.
test('the Google / Gemini answer is fetched automatically when none was pasted, next to Perplexity', async () => {
  const calls = [];
  const fetchAnswer = async (engine, q, opt) => { calls.push({ engine, q, language: opt.language, country: opt.country });
    return engine === 'google_aio' ? { status: 'SUCCESS', google_source: 'gemini', provider: 'Gemini with Google Search (gemini-2.5-flash)', text: 'ANSWER: Gemini antwoord.\n\nRESOURCES:\nhttps://g.example/' }
      : { status: 'SUCCESS', provider: 'Perplexity API (sonar)', text: 'ANSWER: Perplexity antwoord.\n\nRESOURCES:\nhttps://p.example/' }; };
  const env = { PERPLEXITY_API_KEY: 'k', GEMINI_API_KEY: 'g' };
  const both = await fp.withAutomaticAnswers({ ai_question: 'Romantische AI-chat', perplexity: '', google_aio: '' }, { keyword: 'romantische ai chat', region: 'nl', language: 'en', env, fetchAiAnswer: fetchAnswer });
  assert.deepEqual(calls.map(c => [c.engine, c.q, c.language, c.country]).sort(), [['google_aio', 'Romantische AI-chat', 'nl', 'nl'], ['perplexity', 'Romantische AI-chat', 'nl', 'nl']]);
  assert.match(both.google_aio, /Gemini antwoord/); assert.equal(both.google_source, 'gemini');
  assert.match(both.perplexity, /Perplexity antwoord/);
  assert.deepEqual(both.automatic, { perplexity: 'Perplexity API (sonar)', google_aio: 'Gemini with Google Search (gemini-2.5-flash)' }, 'labelled as fetched, not pasted');
  // The real AI Overview keeps its own source.
  const aio = await fp.withGoogleAnswer({ google_aio: '' }, { keyword: 'x', region: 'us', env, fetchAiAnswer: async () => ({ status: 'SUCCESS', google_source: 'ai_overview', provider: 'Google AI Overview (Serper.dev)', text: 'ANSWER: AIO.' }) });
  assert.equal(aio.google_source, 'ai_overview');
  // Pasted, "no AI Overview" chosen by hand, no key, or a failed fetch: nothing changes.
  calls.length = 0;
  assert.equal((await fp.withGoogleAnswer({ google_aio: 'pasted', google_source: 'ai_overview' }, { keyword: 'x', region: 'nl', env, fetchAiAnswer: fetchAnswer })).google_aio, 'pasted');
  assert.equal((await fp.withGoogleAnswer({ google_aio: '', google_source: 'no_ai_overview' }, { keyword: 'x', region: 'nl', env, fetchAiAnswer: fetchAnswer })).google_source, 'no_ai_overview');
  assert.equal((await fp.withGoogleAnswer({ google_aio: '' }, { keyword: 'x', region: 'nl', env: {}, fetchAiAnswer: fetchAnswer })).google_aio, '');
  assert.equal(calls.length, 0);
  assert.equal((await fp.withGoogleAnswer({ google_aio: '' }, { keyword: 'x', region: 'nl', env, fetchAiAnswer: async () => { throw Error('down'); } })).google_aio, '');
  assert.deepEqual(fp.aiChecked({}, env), ['google_aio', 'perplexity'], 'the progress names both');
  assert.deepEqual(fp.aiChecked({ google_source: 'no_ai_overview' }, env), ['perplexity']);
});

test('a fetched Google or Perplexity answer is recorded as fetched via API, a pasted one as manual', () => {
  const br = require('../src/prewrite-brief-research.cjs');
  const answer = engine => 'ANSWER:\nMindelo is the cultural capital of Cape Verde, with live morna music, the Mercado Municipal and Laginha Beach (' + engine + ').\n\nRESOURCES:\nhttps://a.example/page';
  const run = automatic => br.researchForRequest({ keyword: 'mindelo cape verde things to do', language: 'en', region: 'us', automatic,
    manualAi: { google_aio: answer('google'), chatgpt: '', perplexity: answer('perplexity'), claude: '', copilot: '' }, perplexityEvidenceText: answer('perplexity'), rejected: {}, googleSource: 'gemini' }).research;
  const src = (r, e) => r.observations.find(o => o.engine === e).answer_source;
  const fetched = run({ google_aio: 'Gemini with Google Search (gemini-2.5-flash)', perplexity: 'Perplexity API (sonar)' });
  assert.equal(src(fetched, 'google'), 'automatic fallback'); assert.equal(src(fetched, 'perplexity'), 'automatic fallback');
  const pasted = run({});
  assert.equal(src(pasted, 'google'), 'manual'); assert.equal(src(pasted, 'perplexity'), 'manual');
});

test('the generator labels fetched answers as fetched and passes that to the research', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '../src/index.js'), 'utf8');
  assert.match(src, /Object\.defineProperty\(_manualAi,'automatic',\{value:_manualAiAuto,enumerable:false\}\)/);
  assert.match(src, /_manualAiAuto\.google_aio \? 'automatic, fetched via API \('/);
  assert.match(src, /Perplexity and Google AIO \/ Gemini have an automatic fallback/);
  const fp2 = require('fs').readFileSync(require('path').join(__dirname, '../src/free-prewrite.cjs'), 'utf8');
  assert.equal((fp2.match(/await withAutomaticAnswers\(/g) || []).length, 2, 'both free brief paths fetch both');
});
