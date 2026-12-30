'use strict';
// AI writing lab, end to end in a browser (owner 2026-12-25): owner only; fetch where an API exists; analyse; write
// automatically with Gemini; the same prompt for an external AI; paste its answer; the same check. Providers are fakes.
const test = require('node:test'), assert = require('node:assert/strict');
const express = require('express');
const { sign, SESSION } = require('../src/owner-session.cjs');
let chromium; try { ({ chromium } = require('playwright')); } catch (e) {}

const KEY = 'test-admin-key-0123456789';
const GOOGLE = 'https://developers.google.com/search/docs/fundamentals/ai-optimization-guide';
const BLOG = 'https://seo-blog.example/ai-overviews';
const PAGE = 'AI features in Google Search. To be eligible to be shown as a supporting link in AI Overviews, a page must be indexed and eligible to be shown in Google Search with a snippet. There are no additional technical requirements. Structured data is not required for AI features. Pages that answer the question directly are easier to show.';
const LONG = 'Search Central documentation menu and other sections of this guide. '.repeat(300);
const ANSWER = (t, u) => 'ANSWER:\n' + t + '\n\nRESOURCES:\n' + u.join('\n');
const WRITTEN = `## Hoe optimaliseer ik voor AI Overviews?
Zorg dat je pagina geïndexeerd is en een tekstfragment kan tonen.

1. **Zorg dat Google je pagina kan indexeren**
Een pagina verschijnt alleen als bron in AI Overviews wanneer Google haar heeft geïndexeerd en een tekstfragment kan tonen. Er zijn daarvoor geen extra technische eisen nodig.
Passage: "a page must be indexed and eligible to be shown in Google Search with a snippet"
Bron: [developers.google.com](${GOOGLE})

CHECK
1. Confirmed by developers.google.com`;
// Owner 2026-12-27: an item on an own fact, in the first person (needs "Dit doe ik echt" before it goes on the page).
const FACT = 'Ik meet elke week dezelfde vijftig vragen in vijf AI-systemen.';
const OWN_WRITTEN = `## hoe meet ik mijn zichtbaarheid in AI-antwoorden?
Meet het met vaste vragen in meerdere AI-systemen.

1. **Meet elke week dezelfde vijftig vragen**
Elke week meet ik dezelfde vijftig vragen, in vijf AI-systemen. Zo vergelijk ik elke week dezelfde vragen in dezelfde systemen.
Passage: "${FACT}"
Bron: [own facts](https://own.facts/)

CHECK
1. Confirmed by own facts`;
// Three points on three own facts: a section that can be Klaar.
const FACTS3 = [FACT, 'Elke meting bewaart de bronnen die elk AI-systeem noemt.', 'Na elke wijziging aan een pagina meet ik dezelfde vragen opnieuw.'];
const POINTS3 = ['Meet elke week dezelfde vragen', 'Bewaar de bronnen van elke meting', 'Meet opnieuw na een wijziging'];
const OWN_WRITTEN3 = OWN_WRITTEN.replace(/\n\nCHECK[\s\S]*$/, '') + `

2. **Bewaar de bronnen van elke meting**
Bij elke meting bewaar ik de bronnen die elk AI-systeem noemt. Zo zie ik welke bronnen elk systeem bij een meting noemt.
Passage: "${FACTS3[1]}"
Bron: [own facts](https://own.facts/)

3. **Meet opnieuw na elke wijziging**
Na elke wijziging aan een pagina meet ik opnieuw dezelfde vragen. Zo meet ik dezelfde vragen na elke wijziging aan een pagina.
Passage: "${FACTS3[2]}"
Bron: [own facts](https://own.facts/)

CHECK
1. Confirmed by own facts
2. Confirmed by own facts
3. Confirmed by own facts`;

function server({ classifyFails = false, three = false } = {}) {
  const prompts = [], fetched = [], app = express();
  app.use(express.json({ limit: '1mb' }));
  require('../src/ai-writer-lab-routes.cjs').registerAiWriterLab(app, {
    adminKey: KEY,
    configuredEngines: () => ({ google_aio: true, perplexity: false, chatgpt: false, claude: false, copilot: false }),
    fetchAiAnswer: async (engine, q, o) => { fetched.push(o); return { status: 'SUCCESS', provider: 'TEST', text: ANSWER('Zorg dat je pagina geïndexeerd is en in aanmerking komt voor een tekstfragment. Er zijn geen extra technische eisen.', [GOOGLE]) }; },
    gemini: async (prompt, o) => { prompts.push(prompt);
      // Who is a competitor of the business (owner 2026-12-26): the SEO blog sells what ContentScale sells.
      if (/^The business that publishes the page:/.test(prompt)) { if (classifyFails) throw new Error('quota');
        const q = (prompt.match(/The question the page answers: (".*?")\./) || [])[1] || '""';
        const cited = ((prompt.match(/Sites the AI answers cite: (.*)\./) || [])[1] || '').split(', ').filter(h => h && h !== '(none)');
        return JSON.stringify({ fits: !/verzoening|quarrel/i.test(q), neutral: cited.filter(h => h !== 'seo-blog.example'), brand: /content at scale/i.test(q) ? 'Content at Scale' : '',
          better_question: /content at scale/i.test(q) ? 'hoe meet ik mijn zichtbaarheid in AI-antwoorden?' : '',
          followups: ['welke vragen moet ik meten in AI-systemen?', 'hoe vaak meet ik mijn AI-zichtbaarheid?', 'nope'],
          questions: ['hoe zorg ik dat AI-zoekmachines mijn website als bron noemen?', 'welke tool is het beste voor AI-zichtbaarheid?', 'waarom noemt ChatGPT mijn website niet als bron?'] }); }
      if (/OWN FACTS \(/.test(prompt) && !(o && o.json)) return three ? OWN_WRITTEN3 : OWN_WRITTEN;
      if (three && o && o.json && /^List the points/.test(prompt)) return JSON.stringify({ points: POINTS3.map(point => ({ point, sources: [{ engine: 'google', excerpt: 'meet je zichtbaarheid' }, { engine: 'chatgpt', excerpt: 'geïndexeerd' }] })) });
      if (/Turn this page heading into the questions/.test(prompt)) return JSON.stringify({ language: 'es', questions: ['¿Qué hace un consultor GEO?', '¿Cómo consigo que la IA cite mi web?', '¿Qué es un experto en AI Overview?'] });
      if (o && o.json) return JSON.stringify({ points: [{ point: 'Zorg dat de pagina geïndexeerd is', sources: [{ engine: 'google', excerpt: 'Zorg dat je pagina geïndexeerd is' }, { engine: 'chatgpt', excerpt: 'Je pagina moet geïndexeerd zijn.' }] }] });
      return 'Natuurlijk!\n' + WRITTEN; },
    perplexity: null,
    // Owner 2026-12-25: 0 of 10 approved while every quote was on the Spanish Google page, which is ~25,000 characters;
    // the lab read only the first 8,000. The fake page has the text after 20,000 characters of other text, and the
    // reader returns only as much as the lab asks for.
    readPage: async (url, max) => url === GOOGLE ? (LONG + PAGE).slice(0, max || 8000) : '',
    rankingHosts: async () => ['ranking-agency.example']
  });
  return { app, prompts, fetched };
}

test('not signed in: the page asks to sign in, the API answers 404', async () => {
  const { app } = server(); const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    assert.match(await (await fetch(base + '/owner/ai-writer')).text(), /Log eerst in op/);
    assert.equal((await fetch(base + '/api/owner/ai-writer/engines')).status, 404);
    assert.equal((await fetch(base + '/api/owner/ai-writer/analyse', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"question":"x"}' })).status, 404);
  } finally { srv.close(); }
});

test('owner: fetch, analyse, write automatically, the same prompt externally, paste and check', { skip: !chromium && 'Playwright not installed', timeout: 90000 }, async () => {
  const { app, prompts, fetched } = server(); const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port;
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext();
    const exp = Date.now() + 3600000;
    await ctx.addCookies([{ name: SESSION, value: exp + '.' + sign(KEY, exp), url: base }]);
    const p = await ctx.newPage(); const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.goto(base + '/owner/ai-writer');
    // All countries by default, three languages (owner 2026-12-25: "land … moet alle zijn, taal 3, waarom NL alleen").
    assert.equal(await p.locator('#country').inputValue(), '');
    assert.equal(await p.locator('#country option').first().innerText(), 'Alle landen');
    assert.ok(await p.locator('#country option').count() >= 10, 'other countries to choose');
    assert.deepEqual(await p.locator('#lang option').evaluateAll(o => o.map(x => x.value)), ['nl', 'en', 'es']);
    // No "official only" any more (owner 2026-12-27): official and neutral sources, never a competitor of this business.
    assert.equal(await p.locator('#officialOnly').count(), 0);
    assert.equal(await p.locator('#business').inputValue(), 'contentscale');
    assert.equal(await p.locator('#businessText').isVisible(), false);
    // An H1 becomes a question (owner 2026-12-25), in its own language.
    await p.fill('#q', 'Consultor GEO y experto en AI Overview para que la IA te cite');
    assert.equal(await p.locator('#qHelp').isVisible(), true, 'no question mark: the offer appears');
    await p.click('#toQuestion');
    await p.locator('button.qChoice').first().waitFor();
    assert.equal(await p.locator('button.qChoice').count(), 3);
    await p.locator('button.qChoice', { hasText: '¿Qué hace un consultor GEO?' }).click();
    assert.equal(await p.locator('#q').inputValue(), '¿Qué hace un consultor GEO?');
    assert.equal(await p.locator('#lang').inputValue(), 'es', 'the language of the H1');
    assert.equal(await p.locator('#qHelp').isVisible(), false);
    await p.reload();
    assert.equal(await p.locator('#q').inputValue(), '¿Qué hace un consultor GEO?', 'a chosen question is remembered');
    assert.equal(await p.locator('#lang').inputValue(), 'es');
    await p.selectOption('#lang', 'nl');
    // Step by step for someone new (owner 2026-12-25: "stap 1 is AI-systemen, stap 2 …"): the guide shows where you are
    // and what to do; the bar says it again with a button that goes there.
    // Tabs (owner 2026-12-25: "zaken onder tabs zetten"): Analyse, Schrijven, Herstellen and Klaar are tabs.
    const tab = k => p.click('#guide li:nth-child(' + k + ')');
    const step = () => p.evaluate(() => [...document.querySelectorAll('#guide li')].findIndex(li => li.classList.contains('current')) + 1);
    assert.equal(await p.locator('#guide li').count(), 6);
    assert.equal(await step(), 2, 'a question is in: the AI systems');
    assert.match(await p.locator('#barGuide').innerText(), /Stap 2 van 6/);
    await p.fill('#q', '');
    assert.equal(await step(), 1, 'no question: step 1');
    await p.fill('#q', 'hoe optimaliseer ik voor AI Overviews');
    // The prompt to paste into each AI system (owner 2026-12-25: "ik mis de knop voor prompt kopiëren"), updated with the
    // question, language and country.
    await p.locator('#researchPrompt', { hasText: 'hoe optimaliseer ik voor AI Overviews' }).waitFor({ timeout: 10000 });
    assert.match(await p.locator('#researchPrompt').innerText(), /^Answer this exact customer question as an independent user would receive it:[\s\S]*Dutch \(nl\)/);
    assert.equal(await p.locator('#copyResearch').isVisible(), true);
    await p.selectOption('#country', 'BE');
    await p.locator('#researchPrompt', { hasText: 'Belgium' }).waitFor({ timeout: 10000 });
    await p.selectOption('#country', '');
    await p.locator('button.fetch[data-id="google_aio"]').waitFor();
    assert.equal(await p.locator('button.fetch').count(), 1, 'a fetch button only where an API key exists');
    assert.match(await p.locator('#systems').innerText(), /Geen API-sleutel: plak het antwoord/);
    assert.equal(await p.locator('#writer option[value=perplexity]').evaluate(o => o.disabled), true, 'Perplexity as writer needs its key');
    await p.click('button.fetch[data-id="google_aio"]');
    await p.locator('#st_google_aio', { hasText: 'Opgehaald' }).waitFor();
    assert.equal(fetched[0].country, '', 'asked without a country');
    await p.fill('#a_chatgpt', ANSWER('Je pagina moet geïndexeerd zijn. Volgens Google blijven de bestaande SEO-principes de basis.', [GOOGLE, BLOG]));
    assert.equal(await step(), 3, 'question and answers in: analyse');
    await p.click('#analyse');
    await p.locator('#points').waitFor({ state: 'hidden' }); // after the analysis the next step (Schrijven) is shown
    // Unchanged answers: analysing again keeps the analysis (owner 2026-12-25: "elke keer iets anders").
    const analyses = () => prompts.filter(x => /^List the points that these AI answers give/.test(x)).length, before = analyses();
    await p.click('#analyse');
    await p.locator('#analyseStatus', { hasText: 'niet veranderd' }).waitFor();
    assert.equal(analyses(), before, 'no new analysis');
    assert.deepEqual(await p.evaluate(() => [saved.pool.length, saved.result]), [0, null], 'a new analysis starts with an empty pool');
    await tab(3);
    await p.locator('#points tbody tr').first().waitFor();
    const row = await p.locator('#points tbody tr').first().innerText();
    assert.match(row, /Zorg dat de pagina geïndexeerd is/); assert.match(row, /2\/2/); assert.match(row, /developers\.google\.com/);
    // First person by default; the external prompt follows a change of voice (owner 2026-12-25).
    assert.equal(await p.locator('#voice').inputValue(), 'i');
    assert.match(await p.locator('#prompt').textContent(), /first person singular of the consultant/);
    await tab(4); await p.selectOption('#voice', 'general');
    await p.locator('#prompt', { hasText: 'neutral voice' }).waitFor({ state: 'attached' });
    await p.selectOption('#voice', 'i');
    await p.locator('#prompt', { hasText: 'first person singular' }).waitFor({ state: 'attached' });
    await tab(3);
    const prompt = await p.locator('#prompt').textContent();
    assert.match(prompt, /^TASK\nWrite one list section for a web page\. Write everything in Dutch\./);
    assert.match(prompt, /open every page in the lists yourself/);
    // One button (owner 2026-12-25: "het duurt lang het voor elkaar te krijgen"): Maak af writes, repairs and stops at
    // Klaar or after three rounds, with the progress in the bar.
    assert.equal(await p.locator('#barFinish').isVisible(), true);
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#actionBar button.next')].map(b => b.id)), ['barCopyPrompt'], 'copying the prompt for ChatGPT or Claude is the next step (owner 2026-12-27)');
    assert.equal(await p.locator('#barFinish').isVisible(), true, 'Maak af (Gemini) stays');
    assert.match(await p.locator('#extHead').innerText(), /Schrijven met ChatGPT of Claude \(aanbevolen\)/);
    assert.equal(await p.locator('#extCard ol.steps li').count(), 3, 'three numbered steps');
    await p.click('#barCopyPrompt');
    await p.waitForFunction(() => /Gekopieerd|Kopiëren lukte niet/.test(document.querySelector('#copyPromptStatus').textContent));
    const writes = () => prompts.filter(x => /^TASK\n/.test(x)).length, w0 = writes();
    await p.click('#barFinish');
    await p.locator('#barGuide', { hasText: 'Maak af klaar' }).waitFor({ timeout: 30000 });
    assert.ok(writes() - w0 >= 1 && writes() - w0 <= 3, 'at most three rounds');
    assert.match(await p.locator('#barGuide').innerText(), /ronde/);
    await p.evaluate(() => { saved.pool = []; saved.result = null; saved.written = null; });
    await tab(4);
    await p.click('#write');
    await p.locator('#writeResult table.result').waitFor({ timeout: 30000 });
    assert.ok(await step() >= 5, 'written: repair or done');
    // The verdict in the sticky bar (owner 2026-12-25: "sticky klaar niet klaar?").
    assert.match(await p.locator('#barVerdict').innerText(), /^(Nog niet klaar|Klaar) · 1 van 1/);
    const auto = await p.locator('#writeResult').innerText();
    assert.match(auto, /1 van 1 punten goedgekeurd/); assert.match(await p.locator('#writeResult').textContent(), /1 pagina's gelezen/, 'in the folded details');
    assert.match(await p.locator('#readyText').textContent(), /^## Hoe optimaliseer ik voor AI Overviews\?[\s\S]*Bron: \[developers\.google\.com\]/);
    assert.doesNotMatch(await p.locator('#readyText').textContent(), /Passage/);
    assert.equal(await p.locator('#writeResult details.more').evaluate(d => d.open), false, 'details (Door, Bron) stay folded');
    // The automatic prompt is the external prompt plus the pages.
    const autoPrompt = [...prompts].reverse().find(x => /^TASK\n/.test(x)); // the last writing prompt (a judge prompt may follow)
    assert.ok(autoPrompt.includes('PAGE ' + GOOGLE));
    const rules = s => s.slice(s.indexOf('RULES'), s.indexOf('POINTS\n'));
    assert.equal(rules(autoPrompt), rules(prompt), 'the same rules, format and example');
    await tab(4);
    await p.fill('#external', 'Hier is het resultaat:\n' + WRITTEN);
    await p.click('#check');
    await p.locator('#checkResult table.result').waitFor();
    assert.match(await p.locator('#checkResult').innerText(), /1 van 1 punten goedgekeurd/);
    // One pool (owner 2026-12-25: "afgekeurde punten van allemaal … onthouden werkt niet"): a worse external answer does
    // not undo the item Gemini got approved.
    await tab(4);
    await p.fill('#external', WRITTEN.replace('a page must be indexed and eligible to be shown in Google Search with a snippet', 'every page gets a bonus for using FAQ schema markup on it'));
    await Promise.all([p.waitForResponse(r => r.url().endsWith('/api/owner/ai-writer/check')), p.click('#check')]);
    assert.match(await p.locator('#barWrite').innerText(), /Schrijf open punten/, 'with a pool Gemini writes only the open points');
    await p.waitForTimeout(300);
    assert.match(await p.locator('#checkResult').innerText(), /1 van 1 punten goedgekeurd/);
    assert.match(await p.locator('#checkResult details.more').textContent(), /Gemini/, 'who wrote the approved item, in the details');
    assert.equal(await p.locator('#repairBox').isVisible(), false, 'nothing open');
    // An empty pool (as on a new page, the analysis kept): the worse answer is rejected and only that point goes back.
    await p.evaluate(() => { saved.pool = []; });
    await tab(4);
    await p.click('#check');
    await p.locator('#checkResult', { hasText: 'weggelaten' }).waitFor();
    assert.match(await p.locator('#checkResult').innerText(), /0 van 1 punten goedgekeurd/);
    assert.match(await p.locator('#checkResult').innerText(), /Nog niet klaar/);
    // Only the rejected point goes back to the external AI, with its reason (owner 2026-12-25: "herschrijf alleen de fouten").
    assert.equal(await p.locator('#repairBox').isVisible(), true);
    assert.match(await p.locator('#repairPrompt').innerText(), /Rewrite only the points below[\s\S]*REJECTED BEFORE: /);
    // The sticky bar at the bottom (owner 2026-12-25: "controleer sticky … en herschrijf ook").
    assert.equal(await p.locator('#actionBar').evaluate(e => getComputedStyle(e).position), 'sticky');
    // Only the buttons of this step (owner 2026-12-25: "alleen laten zien wat ik echt moet doen"): before copying the
    // repair prompt, 'Controleer herstel' is not shown and 'Schrijf open punten' pulses.
    const nextStep = () => p.evaluate(() => [...document.querySelectorAll('#actionBar button.next')].map(b => b.id));
    assert.equal(await p.locator('#barRepair').isVisible(), false);
    assert.equal(await p.locator('#barAnalyse').isVisible(), false);
    assert.deepEqual(await nextStep(), ['barFinish'], 'open points: Maak af');
    // After copying the repair prompt, 'Controleer herstel' and the reply field pulse (owner 2026-12-25: "5 herstellen
    // blinkt schrijf open punten maar moet niet controleer herstel zijn?").
    await p.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await p.click('#barCopyRepair');
    await p.locator('#barGuide', { hasText: 'Plak de herstelprompt in je externe AI' }).waitFor();
    assert.deepEqual(await nextStep(), ['barRepair']);
    assert.equal(await p.locator('#repairText').evaluate(e => e.classList.contains('next')), true);
    assert.equal(await p.locator('#barRepair').evaluate(e => getComputedStyle(e).animationName), 'csBlink');
    await p.fill('#repairText', WRITTEN.slice(WRITTEN.indexOf('1. **')));
    assert.deepEqual(await nextStep(), ['barRepair'], 'a reply pasted: check it');
    await p.click('#barRepair');
    await p.locator('#checkResult', { hasText: '1 van 1 punten goedgekeurd' }).waitFor();
    assert.equal(await p.locator('#repairBox').isVisible(), false, 'nothing left to repair');
    // Remembered after a reload (owner 2026-12-25: "en gegevens onthouden, wellicht een reset form knop"), also what a
    // button filled in (owner 2026-12-25: "onthouden? niet gedaan"): the fetched answer and the written results.
    await p.selectOption('#country', 'BE');
    await p.waitForTimeout(400);
    await p.reload();
    await p.locator('#a_google_aio').waitFor();
    assert.ok((await p.locator('#a_google_aio').inputValue()).length > 20, 'the automatically fetched answer');
    await p.locator('#checkResult table.result').waitFor({ state: 'attached', timeout: 5000 });
    assert.match(await p.locator('#checkResult').innerText(), /1 van 1 punten goedgekeurd/, 'the last result (after the repair)');
    assert.ok((await p.evaluate(() => saved.pool.map(x => x.by))).includes('Extern herstel 1'), 'the pool is remembered');
    // Every approved item went past the judge, and the pool keeps only what supplied an approved item and the newest
    // answer (owner 2026-12-25: "van 1 missing naar" 3 open, after the pool was cut at 12).
    assert.ok(prompts.some(x => /^For each numbered pair: is the ITEM about its POINT/.test(x)));
    assert.ok((await p.evaluate(() => saved.pool.length)) <= 2, 'a small pool');
    assert.ok(await step() >= 5, 'the step is remembered after a reload');
    await p.locator('#a_chatgpt').waitFor();
    assert.equal(await p.locator('#q').inputValue(), 'hoe optimaliseer ik voor AI Overviews');
    assert.equal(await p.locator('#lang').inputValue(), 'nl');
    assert.equal(await p.locator('#country').inputValue(), 'BE');
    assert.match(await p.locator('#a_chatgpt').inputValue(), /Je pagina moet geïndexeerd zijn/);
    assert.match(await p.locator('#external').inputValue(), /every page gets a bonus/);
    assert.equal(await p.locator('#analysis').isVisible(), true, 'the analysis comes back');
    assert.match(await p.locator('#points tbody').innerText(), /Zorg dat de pagina geïndexeerd is/);
    assert.match(await p.locator('#prompt').textContent(), /^TASK\nWrite one list section/);
    await p.locator('#researchPrompt', { hasText: 'Belgium' }).waitFor({ timeout: 10000 });
    // A collapsed bar at the bottom explains what it does, why, and why it can work (owner 2026-12-25).
    assert.equal(await p.locator('#labHelp').evaluate(d => d.open), false, 'collapsed');
    await p.click('#labHelp summary');
    const help = await p.locator('#labHelp').innerText();
    for (const t of ['Wat het doet.', 'Waarom.', 'Waarom het kan werken.', 'Wat het niet belooft.']) assert.ok(help.includes(t), t);
    // Reset: a second click confirms, so one stray click loses nothing.
    await p.click('#resetLab');
    assert.equal(await p.locator('#q').inputValue(), 'hoe optimaliseer ik voor AI Overviews', 'one click only asks');
    assert.match(await p.locator('#resetLab').innerText(), /nogmaals/);
    assert.ok((await p.locator('#resetLab').boundingBox()).y < (await p.locator('#q').boundingBox()).y, 'the reset button at the top');
    await p.click('#resetLab');
    assert.equal(await p.locator('#q').inputValue(), '');
    assert.equal(await p.locator('#country').inputValue(), '');
    assert.equal(await p.locator('#a_chatgpt').inputValue(), '');
    assert.equal(await p.locator('#external').inputValue(), '');
    assert.equal(await p.locator('#analysis').isVisible(), false);
    assert.equal(await p.locator('#writeResult').innerText(), '');
    await p.reload();
    await p.locator('#a_chatgpt').waitFor();
    assert.equal(await p.locator('#q').inputValue(), '', 'nothing comes back after a reset');
    assert.equal(await p.locator('#a_chatgpt').inputValue(), '');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});

// Owner 2026-12-26 ("nu alle antwoorden gezocht wat tijd kost en toen external gedaan"): a question about tools, every
// source a blog. The lab warns while the answers come in, gives no external prompt when no point has a source, and
// writes every point as own practice in one step.
const TOOL_ANSWER = t => ANSWER(t, [BLOG]);
const cookieOf = () => { const exp = Date.now() + 3600000; return SESSION + '=' + exp + '.' + sign(KEY, exp); };
const api = (base, path, body) => fetch(base + '/api/owner/ai-writer' + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookieOf() }, body: JSON.stringify(body) }).then(r => r.json());

test('no official source: the count says 0, the analysis gives no external prompt', async () => {
  const { app } = server(); const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const answers = { google_aio: TOOL_ANSWER('Zorg dat je pagina geïndexeerd is en meet je zichtbaarheid met een tool.'), chatgpt: TOOL_ANSWER('Je pagina moet geïndexeerd zijn.') };
    assert.deepEqual(await api(base, '/sources', { question: 'hoe meet ik mijn zichtbaarheid in AI-antwoorden?', answers }), { success: true, answers: 2, sources: 1, official: 0, other: 1, official_hosts: [],
      fits: true, competitors: ['seo-blog.example'], rivals: 1, usable: 0, rival_hosts: ['seo-blog.example'], tool_heavy: true,
      questions: ['hoe zorg ik dat AI-zoekmachines mijn website als bron noemen?', 'waarom noemt ChatGPT mijn website niet als bron?'] }, 'a question that draws tools gets better ones, never one about a tool');
    const v = await api(base, '/analyse', { competitors: 'avoid',  question: 'hoe meet ik mijn zichtbaarheid in AI-antwoorden?', language: 'nl', answers });
    assert.equal(v.success, true); assert.equal(v.points.length, 1);
    assert.equal(v.sourced, 0); assert.equal(v.no_sources, true); assert.equal(v.prompt, '', 'no prompt that can only end in NOT CONFIRMED');
    // With an official page among the sources the prompt is there as before.
    const ok = await api(base, '/analyse', { competitors: 'avoid',  question: 'hoe optimaliseer ik voor AI Overviews?', language: 'nl', answers: { google_aio: ANSWER('Zorg dat je pagina geïndexeerd is.', [GOOGLE]), chatgpt: ANSWER('Je pagina moet geïndexeerd zijn.', [GOOGLE]) } });
    assert.equal(ok.no_sources, false); assert.equal(ok.sourced, 1); assert.match(ok.prompt, /Pages you may use: https:\/\/developers\.google\.com/);
    // Own practice for every point at once (up to ten).
    const points = Array.from({ length: 7 }, (_, i) => ({ point: 'Punt ' + (i + 1), count: 2, systems: ['ChatGPT'], said: [], links: [] }));
    const own = await api(base, '/own', { question: 'hoe meet ik mijn zichtbaarheid?', language: 'nl', points, ids: [1, 2, 3, 4, 5, 6, 7] });
    assert.equal(own.success, true);
  } finally { srv.close(); }
});

test('browser: warning while pasting, no prompt, all points as own practice', { skip: !chromium && 'Playwright not installed', timeout: 60000 }, async () => {
  const { app } = server(); const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port;
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext();
    const exp = Date.now() + 3600000;
    await ctx.addCookies([{ name: SESSION, value: exp + '.' + sign(KEY, exp), url: base }]);
    const p = await ctx.newPage(); const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.goto(base + '/owner/ai-writer');
    await p.selectOption('#competitors', 'avoid'); // the old rule, still a choice (owner decision 2026-12-30)
    await p.fill('#q', 'hoe meet ik mijn zichtbaarheid in AI-antwoorden?');
    await p.locator('#a_chatgpt').waitFor();
    await p.fill('#a_google_aio', TOOL_ANSWER('Zorg dat je pagina geïndexeerd is en meet je zichtbaarheid met een tool.'));
    await p.locator('#srcWarn').waitFor();
    assert.match(await p.locator('#srcWarn').innerText(), /Nog geen enkele officiële bron in 1 antwoord/);
    // Own facts take the warning away: they are the source; without them it comes back (owner 2026-12-27).
    await p.fill('#facts', FACT); await p.waitForFunction(() => !document.querySelector('#srcWarn'));
    await p.fill('#facts', ''); await p.locator('#srcWarn').waitFor();
    await p.fill('#a_chatgpt', TOOL_ANSWER('Je pagina moet geïndexeerd zijn.'));
    await p.click('#analyse');
    await p.locator('#ownAll').waitFor();
    assert.match(await p.locator('#noSrc').innerText(), /Geen enkel punt heeft een bron/);
    assert.match(await p.locator('#analyseStatus').innerText(), /0 met een bron/);
    assert.match(await p.locator('#prompt').textContent(), /Geen prompt/);
    await p.click('#ownAll');
    await p.waitForFunction(() => /Zorg dat Google je pagina kan indexeren/.test(document.getElementById('readyText').textContent));
    assert.match(await p.locator('#readyText').innerText(), /^## hoe meet ik mijn zichtbaarheid in AI-antwoorden\?/);
    assert.match(await p.locator('#readyIntro').innerText(), /Geen enkel punt heeft een officiële bron/);
    assert.equal(await p.locator('#ownBox').isVisible(), true);
    // A reload keeps it.
    await p.reload(); await p.locator('#ownBox').waitFor({ state: 'visible' });
    // The question changes afterwards (owner 2026-12-26: "als ik nu intussen de vraag wil wijzigen kan dat niet").
    assert.equal(await p.locator('#qChanged').isVisible(), false, 'same question: no choice');
    await p.fill('#q', 'hoe volg ik mijn zichtbaarheid in AI-zoekmachines?');
    await p.locator('#qChanged').waitFor();
    assert.match(await p.locator('#qWas').innerText(), /hoe meet ik mijn zichtbaarheid in AI-antwoorden\?/);
    await p.click('#qHeadOnly');
    await p.waitForFunction(() => document.getElementById('qChanged').hidden);
    assert.match(await p.locator('#readyText').innerText(), /^## hoe volg ik mijn zichtbaarheid in AI-zoekmachines\?/, 'only the heading changes');
    assert.match(await p.locator('#readyText').innerText(), /Zorg dat Google je pagina kan indexeren/, 'the work stays');
    await p.click('#analyse');
    assert.match(await p.locator('#analyseStatus').innerText(), /niet veranderd/, 'no new analysis needed');
    await p.reload(); await p.locator('#ownBox').waitFor({ state: 'visible' });
    assert.match(await p.locator('#readyText').innerText(), /^## hoe volg ik mijn zichtbaarheid in AI-zoekmachines\?/, 'kept after a reload');
    // A really new question: start again, settings stay.
    await p.fill('#q', 'welke tools meten AI-zichtbaarheid?');
    await p.locator('#qChanged').waitFor();
    await p.click('#qRestart');
    await p.waitForFunction(() => document.getElementById('analysis').hidden);
    assert.equal(await p.locator('#a_chatgpt').inputValue(), '');
    assert.equal(await p.locator('#q').inputValue(), 'welke tools meten AI-zichtbaarheid?');
    assert.equal(await p.locator('#business').inputValue(), 'contentscale');
    assert.equal(await p.locator('#qChanged').isVisible(), false);
    assert.equal(await p.locator('#readyText').innerText(), '');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});

// Owner 2026-12-27 ("dus maak dat sterker, los de problemen op"): competitors per business, never a link; own facts make
// the page unique; a brand in the question gets a better question; follow-up questions; first person only when true.
test('competitors and own facts: the blog is out, the own fact is in, no link to it', async () => {
  const { app, prompts } = server(); const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const answers = { google_aio: TOOL_ANSWER('Zorg dat je pagina geïndexeerd is en meet je zichtbaarheid met een tool.'), chatgpt: TOOL_ANSWER('Je pagina moet geïndexeerd zijn.') };
    const q = 'hoe meet ik mijn zichtbaarheid in AI-antwoorden beyond content at scale?';
    const v = await api(base, '/analyse', { competitors: 'avoid',  question: q, language: 'nl', answers, business: 'contentscale', facts: '- ' + FACT + '\nx' });
    assert.deepEqual(v.competitors, ['seo-blog.example'], 'the SEO blog sells what ContentScale sells');
    assert.equal(v.own_facts, 1, 'a line of one letter is no fact');
    assert.equal(v.brand, 'Content at Scale'); assert.equal(v.better_question, 'hoe meet ik mijn zichtbaarheid in AI-antwoorden?');
    assert.deepEqual(v.followups, ['welke vragen moet ik meten in AI-systemen?', 'hoe vaak meet ik mijn AI-zichtbaarheid?'], 'a follow-up is a question');
    assert.deepEqual(v.points[0].links, ['https://own.facts/']); assert.equal(v.points[0].kinds['https://own.facts/'], 'own');
    assert.equal(v.no_sources, false, 'the own fact is a source');
    assert.match(v.prompt, /OWN FACTS \(https:\/\/own\.facts\/\)\n- Ik meet elke week/);
    assert.match(v.prompt, /12\. Never name a company, agency, tool or product that sells what this business sells \(ContentScale: an SEO and GEO consultant/);
    assert.doesNotMatch(v.prompt, /seo-blog\.example/, 'a competitor is no page to use');
    const cls = prompts.find(x => /^The business that publishes the page:/.test(x));
    assert.match(cls, /Sites the AI answers cite: seo-blog\.example\./);
    // A roofer: who is a competitor changes with the business.
    const roof = await api(base, '/analyse', { competitors: 'avoid',  question: 'hoe vaak moet ik mijn dak laten inspecteren?', language: 'nl', answers, business: 'roofing' });
    assert.match(prompts.filter(x => /^The business that publishes the page:/.test(x)).pop(), /Perfect Roofing Team: a roofing contractor in New Jersey/);
    assert.equal(roof.success, true);
    const other = await api(base, '/analyse', { competitors: 'avoid',  question: 'hoe vaak knip ik mijn haar?', language: 'nl', answers, business: 'other', businessText: 'Kapsalon in Utrecht' });
    assert.match(prompts.filter(x => /^The business that publishes the page:/.test(x)).pop(), /^The business that publishes the page: Kapsalon in Utrecht\./);
    assert.equal(other.success, true);
    // Writing with Gemini: the item on the own fact is approved, and the page shows the fact without a link.
    const w = await api(base, '/write', { competitors: 'avoid',  question: v.points.length && 'hoe meet ik mijn zichtbaarheid in AI-antwoorden?', language: 'nl', points: v.points, checked: 2, writer: 'gemini', facts: FACT, business: 'contentscale' });
    assert.equal(w.success, true, w.error);
    assert.equal(w.items[0].kept, true, JSON.stringify(w.items[0].reasons)); assert.equal(w.items[0].own, true);
    assert.match(w.markdown, /Elke week meet ik dezelfde vijftig vragen/);
    assert.doesNotMatch(w.markdown, /own\.facts|Bron:/, 'an own fact is no link');
    assert.ok(!prompts.some(x => /^TASK\n/.test(x) && /PAGE https:\/\/own\.facts/.test(x)), 'own facts are no page block');
  } finally { srv.close(); }
});

test('competitors unknown: only official sources and own facts', async () => {
  const { app } = server({ classifyFails: true }); const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const answers = { google_aio: ANSWER('Zorg dat je pagina geïndexeerd is.', [GOOGLE, 'https://neutral.example/x']), chatgpt: ANSWER('Je pagina moet geïndexeerd zijn.', [GOOGLE]) };
    const v = await api(base, '/analyse', { question: 'hoe optimaliseer ik voor AI Overviews?', language: 'nl', answers });
    assert.equal(v.success, true); assert.equal(v.competitors, null);
    assert.deepEqual(v.points[0].links, [GOOGLE], 'no neutral site when it is not known who competes');
    assert.equal(v.points[0].kinds[GOOGLE], 'official');
  } finally { srv.close(); }
});

test('browser: business, own facts, brand, follow-ups, "Dit doe ik echt"', { skip: !chromium && 'Playwright not installed', timeout: 90000 }, async () => {
  const { app } = server({ three: true }); const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port;
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext();
    const exp = Date.now() + 3600000;
    await ctx.addCookies([{ name: SESSION, value: exp + '.' + sign(KEY, exp), url: base }]);
    const p = await ctx.newPage(); const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.goto(base + '/owner/ai-writer');
    await p.selectOption('#competitors', 'avoid'); // the old rule, still a choice (owner decision 2026-12-30)
    await p.selectOption('#business', 'other'); assert.equal(await p.locator('#businessText').isVisible(), true);
    await p.selectOption('#business', 'contentscale'); assert.equal(await p.locator('#businessText').isVisible(), false);
    // The example is a form with gaps for this business, never a fact (owner 2026-12-27).
    assert.match(await p.locator('#facts').getAttribute('placeholder'), /^Voorbeeld \(vul in, of wis\):\nEen SEO- en GEO-optimalisatie kost vanaf €\[prijs\]/);
    assert.doesNotMatch(await p.locator('#facts').getAttribute('placeholder'), /€339/);
    await p.selectOption('#business', 'roofing'); assert.match(await p.locator('#facts').getAttribute('placeholder'), /roof inspection costs \$\[price\]/);
    await p.selectOption('#business', 'contentscale');
    await p.fill('#q', 'hoe meet ik mijn zichtbaarheid in AI-antwoorden beyond content at scale?');
    await p.fill('#facts', FACTS3.join('\n'));
    await p.locator('#a_chatgpt').waitFor();
    await p.fill('#a_google_aio', TOOL_ANSWER('Zorg dat je pagina geïndexeerd is en meet je zichtbaarheid met een tool.'));
    await p.fill('#a_chatgpt', TOOL_ANSWER('Je pagina moet geïndexeerd zijn.'));
    await p.reload(); assert.equal(await p.locator('#facts').inputValue(), FACTS3.join('\n'), 'own facts are remembered');
    await p.click('#analyse');
    await p.locator('#analyseStatus', { hasText: '3 met een bron' }).waitFor();
    await p.click('#guide li:nth-child(3)');
    assert.match(await p.locator('#report').innerText(), /Concurrenten \(nooit een link, nooit bij naam\): seo-blog\.example/);
    assert.match(await p.locator('#points tbody tr').first().innerText(), /eigen feit/);
    assert.match(await p.locator('#brandNote').innerText(), /Je vraag noemt "Content at Scale"/);
    assert.equal(await p.locator('#followups button.qUse').count(), 2);
    // Finish the section: the item is in the first person, so it waits for a yes.
    await p.click('#guide li:nth-child(4)'); await p.click('#write');
    await p.locator('#writeResult table.result').waitFor({ state: 'attached', timeout: 30000 });
    await p.locator('#meBox').waitFor({ state: 'attached' });
    assert.equal(await p.locator('input.meOk').count(), 3);
    assert.doesNotMatch(await p.locator('#readyText').textContent(), /Elke week meet ik/, 'not on the page before "Dit doe ik echt"');
    assert.match(await p.locator('#barVerdict').innerText(), /^Nog niet klaar[\s\S]*ik-vorm niet bevestigd: 1, 2, 3/);
    assert.equal(await p.evaluate(() => saved.result.ready), true, 'the check itself approves all three');
    await p.click('#guide li:nth-child(6)');
    await p.locator('input.meOk').nth(0).check();
    assert.match(await p.locator('#readyText').textContent(), /Elke week meet ik dezelfde vijftig vragen/);
    assert.doesNotMatch(await p.locator('#readyText').textContent(), /Bij elke meting bewaar ik/, 'point 2 still waits');
    assert.match(await p.locator('#meNote').innerText(), /2 punten in de ik-vorm niet bevestigd \(2, 3\)/);
    await p.locator('input.meOk').nth(1).check(); await p.locator('input.meOk').nth(2).check();
    assert.match(await p.locator('#readyText').textContent(), /^## [^\n]+\n\n[^\n]+\n\n1\. \*\*Meet elke week[\s\S]*\n2\. \*\*Bewaar[\s\S]*\n3\. \*\*Meet opnieuw/);
    assert.match(await p.locator('#barVerdict').innerText(), /^Klaar/);
    assert.doesNotMatch(await p.locator('#readyText').textContent(), /own\.facts/);
    assert.doesNotMatch(await p.locator('#barVerdict').innerText(), /ik-vorm/);
    await p.reload(); await p.click('#guide li:nth-child(6)');
    assert.equal(await p.locator('input.meOk:checked').count(), 3, 'the yes is remembered');
    // The better question goes into the question field and offers the existing choice.
    await p.click('#guide li:nth-child(3)');
    await p.click('#brandNote button.qUse');
    assert.equal(await p.locator('#q').inputValue(), 'hoe meet ik mijn zichtbaarheid in AI-antwoorden?');
    await p.locator('#qChanged').waitFor();
    assert.deepEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});

// Owner 2026-12-27 ("tools wil ik niet hebben"): the early check says when a question draws tools, with better questions.
test('the early check: an official source is no tool question; classification once per question and sites', async () => {
  const { app, prompts } = server(); const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const cls = () => prompts.filter(x => /^The business that publishes the page:/.test(x)).length;
    const mixed = { google_aio: ANSWER('Zorg dat je pagina geïndexeerd is.', [GOOGLE, 'https://neutral.example/a', BLOG]), chatgpt: ANSWER('Je pagina moet geïndexeerd zijn.', [GOOGLE]) };
    const v = await api(base, '/sources', { question: 'hoe optimaliseer ik voor AI Overviews?', language: 'nl', answers: mixed });
    assert.equal(v.tool_heavy, false, '1 of 3 pages is a competitor'); assert.deepEqual(v.questions, []); assert.equal(v.rivals, 1);
    await api(base, '/sources', { question: 'hoe optimaliseer ik voor AI Overviews?', language: 'nl', answers: mixed });
    await api(base, '/analyse', { question: 'hoe optimaliseer ik voor AI Overviews?', language: 'nl', answers: mixed });
    assert.equal(cls(), 1, 'the same question and sites: one classification');
    const off = await api(base, '/sources', { question: 'hoe optimaliseer ik voor AI Overviews?', language: 'nl', answers: { google_aio: ANSWER('Zorg dat je pagina geïndexeerd is.', [GOOGLE]) } });
    assert.equal(off.tool_heavy, false); assert.equal(cls(), 1, 'only official sources: nothing to classify');
    const a = await api(base, '/analyse', { question: 'hoe meet ik mijn zichtbaarheid?', language: 'nl', answers: { google_aio: TOOL_ANSWER('Meet je zichtbaarheid met een tool.') } });
    assert.equal(a.tool_heavy, true); assert.equal(a.questions.length, 2);
  } finally { srv.close(); }
});

test('browser: the tool warning after the first answer; a better question in one click', { skip: !chromium && 'Playwright not installed', timeout: 60000 }, async () => {
  const { app } = server(); const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port;
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext(); const exp = Date.now() + 3600000;
    await ctx.addCookies([{ name: SESSION, value: exp + '.' + sign(KEY, exp), url: base }]);
    const p = await ctx.newPage(); const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.goto(base + '/owner/ai-writer');
    await p.fill('#q', 'hoe meet ik mijn zichtbaarheid in AI-antwoorden?');
    await p.locator('#a_google_aio').waitFor();
    await p.fill('#a_google_aio', TOOL_ANSWER('Meet je zichtbaarheid in AI-antwoorden met een tool.'));
    await p.locator('#toolWarnQ').waitFor();
    assert.match(await p.locator('#toolWarnQ').innerText(), /Deze vraag trekt tools aan: 1 van de 1 geciteerde pagina's zijn van concurrenten \(seo-blog\.example\)/);
    assert.equal(await p.locator('[id^=toolWarn]').count(), 1, 'one warning, under the question');
    assert.equal(await p.locator('#toolWarnQ button.qUse').count(), 2);
    await p.locator('#toolWarnQ button.qUse').first().click();
    assert.equal(await p.locator('#q').inputValue(), 'hoe zorg ik dat AI-zoekmachines mijn website als bron noemen?');
    await p.locator('#qNew').waitFor(); assert.equal(await p.locator('[id^=toolWarn]').count(), 0, 'no warning for a question it was not about');
    assert.equal(await p.locator('#toolWarnQ').count(), 0);
    // Answers kept from an earlier visit: the warning comes on load, also under the question (live 2026-12-27).
    await p.fill('#q', 'hoe meet ik mijn zichtbaarheid in AI-antwoorden?'); await p.evaluate(() => save());
    await p.reload();
    await p.locator('#toolWarnQ').waitFor();
    assert.match(await p.locator('#toolWarnQ').innerText(), /Deze vraag trekt tools aan/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});

// Owner 2026-12-27: the text version of a Google page becomes the page itself; one site behind most points is flagged.
test('analysis: Google .md links become the page; one neutral site behind most points', async () => {
  const { app } = server(); const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const v = await api(base, '/analyse', { question: 'hoe optimaliseer ik voor AI Overviews?', language: 'nl',
      answers: { google_aio: ANSWER('Zorg dat je pagina geïndexeerd is.', ['https://developers.google.com/search/docs/appearance/ai-features.md']), chatgpt: ANSWER('Je pagina moet geïndexeerd zijn.', ['https://developers.google.com/search/docs/appearance/ai-features.md.txt']) } });
    assert.deepEqual(v.points[0].links, ['https://developers.google.com/search/docs/appearance/ai-features']);
    assert.equal(v.one_site, null, 'one point is no section to judge');
  } finally { srv.close(); }
});

// Live 2026-12-27 ("7x Deze vraag trekt tools aan"): on SEO and GEO most cited pages are from agencies and tools. Without
// them enough pages are left, so no warning, only a line in the analysis; the warning shows once, under the question.
test('many competitors but enough usable pages: no warning, an info line; own facts count as a source', async () => {
  const { app } = server(); const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const answers = { google_aio: ANSWER('Zorg dat je pagina geïndexeerd is.', [GOOGLE, 'https://neutral.example/a', BLOG, 'https://www.seo-blog.example/b', 'https://www.seo-blog.example/c']), chatgpt: ANSWER('Je pagina moet geïndexeerd zijn.', [GOOGLE]) };
    const v = await api(base, '/sources', { question: 'hoe optimaliseer ik voor AI Overviews?', language: 'nl', answers });
    assert.equal(v.rivals, 3); assert.equal(v.usable, 2); assert.equal(v.tool_heavy, false, '3 of 5 pages from competitors, 2 usable left');
    const a = await api(base, '/analyse', { question: 'hoe optimaliseer ik voor AI Overviews?', language: 'nl', answers });
    assert.equal(a.tool_heavy, false, 'every point kept a source'); assert.equal(a.rivals, 3);
    const only = { google_aio: TOOL_ANSWER('Meet je zichtbaarheid in AI-antwoorden met een tool.') };
    assert.equal((await api(base, '/sources', { question: 'hoe meet ik mijn zichtbaarheid?', language: 'nl', answers: only })).tool_heavy, true);
    assert.equal((await api(base, '/sources', { question: 'hoe meet ik mijn zichtbaarheid?', language: 'nl', answers: only, facts: 'Ik meet elke week dezelfde vijftig vragen in vijf AI-systemen.' })).tool_heavy, false, 'own facts are a source');
  } finally { srv.close(); }
});

// Owner 2026-12-27 ("onthouden text"): a pasted answer to the repair prompt was wiped when Gemini wrote a round or the
// page reloaded. It stays until it is checked.
test('browser: the answer to the repair prompt is kept until it is checked', { skip: !chromium && 'Playwright not installed', timeout: 90000 }, async () => {
  const { app } = server(); const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port;
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext(); const exp = Date.now() + 3600000;
    await ctx.addCookies([{ name: SESSION, value: exp + '.' + sign(KEY, exp), url: base }]);
    const p = await ctx.newPage(); const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.goto(base + '/owner/ai-writer');
    await p.fill('#q', 'hoe optimaliseer ik voor AI Overviews?');
    await p.locator('#a_chatgpt').waitFor();
    await p.fill('#a_google_aio', ANSWER('Zorg dat je pagina geïndexeerd is.', [GOOGLE]));
    await p.fill('#a_chatgpt', ANSWER('Je pagina moet geïndexeerd zijn.', [GOOGLE]));
    await p.click('#analyse'); await p.locator('#analyseStatus', { hasText: 'met een bron' }).waitFor();
    await p.click('#guide li:nth-child(4)'); await p.fill('#external', 'not a section'); await p.click('#check');
    await p.locator('#repairBox').waitFor({ state: 'attached' }); await p.waitForFunction(() => !!document.querySelector('#repairPrompt').textContent);
    await p.evaluate(() => { document.querySelector('#repairText').value = 'my pasted repair answer'; document.querySelector('#repairText').dispatchEvent(new Event('input', { bubbles: true })); });
    await p.reload(); await p.waitForFunction(() => !!document.querySelector('#repairPrompt').textContent);
    assert.equal(await p.locator('#repairText').inputValue(), 'my pasted repair answer', 'kept after a reload');
    await p.click('#guide li:nth-child(4)'); await p.click('#write');
    await p.waitForFunction(() => (saved.pool || []).some(x => x.by === 'Gemini'), null, { timeout: 30000 });
    assert.equal(await p.locator('#repairText').inputValue(), 'my pasted repair answer', 'kept after a Gemini round');
    await p.evaluate(() => document.querySelector('#checkRepair').click());
    await p.waitForFunction(() => document.querySelector('#repairText').value === '', null, { timeout: 30000 });
    await p.reload(); assert.equal(await p.locator('#repairText').inputValue(), '', 'a checked answer leaves the box');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});

// Live 2026-12-27: "Hoe kies je voor verzoening in een conflict?" with ContentScale as the business.
test('browser: a question that does not fit the business says so; another business takes it away', { skip: !chromium && 'Playwright not installed', timeout: 60000 }, async () => {
  const { app } = server(); const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port;
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext(); const exp = Date.now() + 3600000;
    await ctx.addCookies([{ name: SESSION, value: exp + '.' + sign(KEY, exp), url: base }]);
    const p = await ctx.newPage(); const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.goto(base + '/owner/ai-writer');
    await p.fill('#q', 'Hoe kies je voor verzoening in een conflict?');
    await p.locator('#a_google_aio').waitFor();
    await p.fill('#a_google_aio', ANSWER('Luister eerst naar de ander.', [GOOGLE, 'https://neutral.example/a']));
    await p.locator('#fitWarn').waitFor();
    assert.match(await p.locator('#fitWarn').innerText(), /Deze vraag past niet bij ContentScale \(SEO\/GEO\)/);
    await p.selectOption('#business', 'other'); await p.fill('#businessText', 'Mediator voor conflicten op het werk'); await p.locator('#businessText').dispatchEvent('change');
    assert.equal(await p.locator('#fitWarn').count(), 1, 'the fake keeps saying no for this question');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});

// Owner 2026-12-28 ("werkt niet"): the session expired overnight and every click answered "Not found".
test('browser: an expired session says so, with the way back, and keeps the work', { skip: !chromium && 'Playwright not installed', timeout: 60000 }, async () => {
  const { app } = server(); const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port;
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext(); const exp = Date.now() + 3600000;
    await ctx.addCookies([{ name: SESSION, value: exp + '.' + sign(KEY, exp), url: base }]);
    const p = await ctx.newPage(); const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.goto(base + '/owner/ai-writer');
    assert.equal(await p.locator('#sessionGone').isVisible(), false);
    await p.fill('#q', 'hoe optimaliseer ik voor AI Overviews?');
    await p.locator('#a_chatgpt').waitFor();
    await p.fill('#a_google_aio', ANSWER('Zorg dat je pagina geïndexeerd is.', [GOOGLE]));
    await p.fill('#a_chatgpt', ANSWER('Je pagina moet geïndexeerd zijn.', [GOOGLE]));
    await ctx.clearCookies();
    await p.click('#analyse');
    await p.locator('#sessionGone').waitFor();
    assert.match(await p.locator('#sessionGone').innerText(), /Je sessie is verlopen\. Log opnieuw in op \/owner/);
    assert.equal(await p.locator('#sessionGone a').getAttribute('href'), '/owner');
    assert.match(await p.locator('#analyseStatus').innerText(), /sessie is verlopen/);
    assert.doesNotMatch(await p.locator('body').innerText(), /Not found/);
    assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('cs-ai-writer-lab-v1')).answers.chatgpt.length > 20), true, 'the work stays');
    await ctx.addCookies([{ name: SESSION, value: exp + '.' + sign(KEY, exp), url: base }]);
    await p.click('#analyse'); await p.locator('#analyseStatus', { hasText: 'met een bron' }).waitFor();
    assert.equal(await p.locator('#sessionGone').isVisible(), false, 'gone again after logging in');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});

// Owner 2026-12-28 ("ik wil niet elke keer compleet beginnen vanaf het begin"): a clean analysis keeps the setup.
test('browser: "Wis antwoorden en resultaten" clears answers and results, keeps question, business and facts', { skip: !chromium && 'Playwright not installed', timeout: 90000 }, async () => {
  const { app } = server(); const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port;
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext(); const exp = Date.now() + 3600000;
    await ctx.addCookies([{ name: SESSION, value: exp + '.' + sign(KEY, exp), url: base }]);
    const p = await ctx.newPage(); const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.goto(base + '/owner/ai-writer');
    await p.fill('#q', 'hoe optimaliseer ik voor AI Overviews?');
    await p.selectOption('#business', 'other'); await p.fill('#businessText', 'Mediator in Utrecht'); await p.fill('#facts', FACT);
    await p.selectOption('#lang', 'nl');
    await p.locator('#a_chatgpt').waitFor();
    await p.fill('#a_google_aio', ANSWER('Zorg dat je pagina geïndexeerd is.', [GOOGLE]));
    await p.fill('#a_chatgpt', ANSWER('Je pagina moet geïndexeerd zijn.', [GOOGLE]));
    await p.click('#analyse'); await p.locator('#analyseStatus', { hasText: 'met een bron' }).waitFor();
    await p.click('#guide li:nth-child(4)'); await p.fill('#external', 'not a section'); await p.click('#check');
    await p.waitForFunction(() => (saved.pool || []).length > 0);
    await p.click('#clearResults');
    assert.equal(await p.locator('#clearResults').innerText(), 'Zeker? Klik nog eens', 'one click clears nothing');
    assert.equal(await p.evaluate(() => !!saved.analysis), true);
    await p.click('#clearResults');
    for (const id of ['#a_google_aio', '#a_chatgpt', '#external', '#repairText']) assert.equal(await p.locator(id).inputValue(), '', id);
    assert.deepEqual(await p.evaluate(() => [saved.analysis, (saved.pool || []).length, saved.result]), [null, 0, null]);
    assert.equal(await p.locator('#analysis').isVisible(), false);
    assert.match(await p.locator('#fetchAllStatus').innerText(), /^Gewist\. Vraag, bedrijf en eigen feiten staan er nog/);
    await p.reload();
    assert.equal(await p.locator('#q').inputValue(), 'hoe optimaliseer ik voor AI Overviews?');
    assert.equal(await p.locator('#business').inputValue(), 'other'); assert.equal(await p.locator('#businessText').inputValue(), 'Mediator in Utrecht');
    assert.equal(await p.locator('#facts').inputValue(), FACT);
    assert.equal(await p.locator('#a_chatgpt').inputValue(), '', 'still cleared after a reload');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});

// Owner decision 2026-12-30: by default the lab names competitors; a fact from their page is attributed to them.
test('by default a competitor page is a source, marked, and the prompt asks to attribute it', async () => {
  const { app } = server(); const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const answers = { google_aio: TOOL_ANSWER('Zorg dat je pagina geïndexeerd is en meet je zichtbaarheid met een tool.'), chatgpt: TOOL_ANSWER('Je pagina moet geïndexeerd zijn.') };
    const v = await api(base, '/analyse', { question: 'hoe meet ik mijn zichtbaarheid in AI-antwoorden?', language: 'nl', answers, business: 'contentscale' });
    assert.equal(v.success, true); assert.equal(v.named, true);
    assert.equal(v.no_sources, false, 'the competitor page is a source now');
    assert.match(v.prompt, /seo-blog\.example[^\n]* \(competitor page\)/);
    assert.match(v.prompt, /12\. You may name a company/);
    assert.doesNotMatch(v.prompt, /12\. Never name a company/);
  } finally { srv.close(); }
});
