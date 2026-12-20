'use strict';
// Free Growth result = one complete brief, like the Free Pre-Write brief (owner 2026-12-16): the Growth check hands its
// research to the brief generator for the checked page, and the result page shows that brief at the top: the AI citation
// gaps first, what to change where, the competitors, the GRAAF ContentScore findings, a warning with better searches when
// Google shows another audience, and Copy / Download. The topic picker, AI writing and the CMS package are gone.
// Real Free routes, real Growth engine, real Postgres and a real browser; only the outside world and the generator's AI
// are replaced (TEST pages, TEST Google results, a TEST generator that saves a brief the way the real one does).
const test = require('node:test'), assert = require('node:assert/strict'), crypto = require('node:crypto'), path = require('node:path');
const DB = process.env.PREWRITE_E2E_DATABASE_URL || '';
const local = /^postgres(?:ql)?:\/\/[^@]+@(?:127\.0\.0\.1|localhost)(?::\d+)?\//.test(DB);
let pg = null, chromium = null; try { pg = require('pg'); } catch (e) {} try { ({ chromium } = require('playwright')); } catch (e) {}
const skip = !local ? 'set PREWRITE_E2E_DATABASE_URL to a local, disposable PostgreSQL' : !pg ? 'pg not installed' : !chromium && 'Playwright not installed';

const URL_ = 'https://contentscale-test.example/';
const ownHtml = '<html><head><title>Content at scale | ContentScale</title></head><body><h1>Content at scale for SEO and AI answers</h1>' +
  '<h2>What is content at scale?</h2><p>Content at scale means publishing more useful pages without losing quality, with a brief for every page and a human check before anything goes live on your site.</p>' +
  '<h2>The AI Citations Tracker</h2><p>The tracker asks AI systems the questions your customers ask and records which pages they cite, so you can see where your site is missing from the answers.</p></body></html>';
const comp = (h, rows) => '<html><body><article><h1>' + h + '</h1>' + rows.map(([a, b]) => '<h2>' + a + '</h2><p>' + b + '</p>').join('') + '</article></body></html>';
const cal = 'A content calendar is the single place where every planned piece is listed with its format, owner and publication date, so the whole team sees what is coming and nothing is published in a rush at the last minute.';
const PAGES = { [URL_]: ownHtml,
  'https://creator-a.example/scale-content/': comp('How to scale content creation', [['Your content calendar', cal]]),
  'https://creator-b.example/blog/scaling/': comp('Scaling content without burnout', [['Plan with a content calendar', cal.replace('single place', 'one place')]]) };
const LEADS = [['https://creator-a.example/scale-content/', 'How to scale content creation'], ['https://creator-b.example/blog/scaling/', 'Scaling content without burnout']]
  .map(([url, title], i) => ({ url, title, snippet: 'Content scaling', source: 'SERPER_GOOGLE_ORGANIC', serp_position: i + 1 }));

test('Free Growth: the result is one complete brief, made for the checked page, with AI citation gaps first', { skip, timeout: 240000 }, async () => {
  const express = require('express');
  const { registerFreeGrowth, freeGrowthConfig } = require('../src/growth-free/routes.cjs');
  const completeBrief = require('../src/growth-free/complete-brief.cjs');
  const pool = new pg.Pool({ connectionString: DB });
  await pool.query("DELETE FROM free_tool_usage WHERE tool='FREE_GROWTH'").catch(() => {});
  await pool.query(`CREATE TABLE IF NOT EXISTS prewrite_briefs (id SERIAL PRIMARY KEY, client_id INTEGER, keyword TEXT NOT NULL, working_title TEXT,
    language TEXT, region TEXT, brief_json JSONB NOT NULL, competitors_scraped INTEGER, created_at TIMESTAMP DEFAULT NOW())`);
  await pool.query(`ALTER TABLE prewrite_briefs ADD COLUMN IF NOT EXISTS public_access_hash TEXT, ADD COLUMN IF NOT EXISTS public_site TEXT,
    ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT 'open', ADD COLUMN IF NOT EXISTS published_url TEXT`);
  const generated = [];
  // TEST generator: saves a brief the way the real generator does for a free brief, after the Growth target is applied.
  let failNext = null, holdNext = null;
  const generate = async context => {
    generated.push(context);
    if (holdNext) { const h = holdNext; holdNext = null; await context.stage('serp'); await h.promise; }
    if (failNext) { const f = failNext; failNext = null; await context.stage('serp'); throw Object.assign(Error('TEST refusal'), f); }
    const brief = completeBrief.applyTarget({
      keyword: context.keyword, language: context.language,
      content_decision: { recommended_treatment: 'CREATE_NEW_PAGE', closest_existing_url: 'none', reason: 'TEST' },
      meta_package: { h1: 'Content at scale for SEO and AI answers', seo_title: 'Content at scale | ContentScale', meta_description: 'TEST description', url_slug: 'content-scaling' },
      surgical_changes: [{ where: 'Under “What is content at scale?”', change: 'Add how a brief and a human review keep quality when you publish more.', why: 'Every AI answer names briefs and review.', complete_when: 'The section names both.' }],
      preserve_sections: ['The AI Citations Tracker'],
      competitor_table: [{ rank: 1, domain: 'creator-a.example', page_title: 'How to scale content creation', exact_url: 'https://creator-a.example/scale-content/', what_they_have: 'A content calendar', the_gap: 'No quality review', what_to_add: 'A review step' }],
      ai_systems_analysis: { claude: { checked: true, answer_summary: 'Claude names briefs, brand voice and human review.', domain_citations: ['developers.google.com'], citation_sources: [{ source_name: 'Google Search Central', exact_url: 'https://developers.google.com/search/docs/essentials/spam-policies' }], citation_needs: ['A definition of scaled content abuse and how your process avoids it'] } },
      // Two AI systems with points (owner 2026-12-20: the AI table with "on our page").
      ai_answer_merge: { checked: 2, engines: [
        { engine: 'perplexity', label: 'Perplexity', checked: true, shape: 'list', items: 3, words: 120, sources: 1, urls: ['https://source.example/guide'] },
        { engine: 'claude', label: 'Claude', checked: true, shape: 'prose', items: 0, words: 90, sources: 0, urls: [] }],
        points: [
          { point: 'A brief and a human check keep quality', h2: 'direct_answer', engines: ['perplexity', 'claude'], sources: [{ engine: 'perplexity', excerpt: 'A brief and a human check keep the quality' }] },
          { point: 'Repurpose long guides into newsletters and social posts', h2: 'direct_answer', engines: ['perplexity'], sources: [{ engine: 'perplexity', excerpt: 'Repurpose long guides into newsletters' }] }] },
      growth_audience_check: { same_audience: false, page_audience: 'Businesses that buy SEO content', ranking_audience: 'Social media creators', why: 'Both ranking pages are written for creators.', better_queries: ['content at scale for SEO'] }
    }, context.growthContext);
    await pool.query(`UPDATE prewrite_briefs SET brief_json=$2, status='open' WHERE id=$1 AND status='generating'`, [context.id, JSON.stringify(brief)]);
  };
  const engineDeps = { retryDelayMs: 0, aiGapModel: null, judgeTasks: require('./helpers/meaning-check-stand-in.cjs').judgeTasks,
    fetchLive: async url => { const html = PAGES[url]; if (!html) throw Object.assign(Error('TEST page not available'), { code: 'PUBLIC_HTML_UNAVAILABLE' });
      return { html, status: 200, redirect_chain: [], final_url: url, retrieved_at: new Date().toISOString(), truncated: false, source: 'LIVE_PUBLIC_HTTPS' }; },
    searchLive: async ({ query }) => ({ status: 'FRESH_GOOGLE_ORGANIC_LEADS', source: 'SERPER_GOOGLE_ORGANIC', query, leads: LEADS, provider_attempts: ['SERPER_GOOGLE_ORGANIC'], checked_at: new Date().toISOString() }),
    questionFetch: async () => ({ ok: true, json: async () => ({ peopleAlsoAsk: [], relatedSearches: [] }) }), questionModel: null,
    // TEST GRAAF scan of the page.
    contentScan: async () => ({ success: true, score: 64, scanned_at: new Date().toISOString(), recommendations: [{ title: 'Add a direct answer under the H1', priority: 'high', action: 'Answer the question in 40 to 60 words.' }] }) };
  const app = express(); app.use(express.json({ limit: '1mb' }));
  app.get('/free-prewrite.js', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'free-prewrite.js')));
  const baseCfg = freeGrowthConfig({ GROWTH_FREE_ACCESS_KEYS: 'e2e-open-key-1' });
  const service = registerFreeGrowth(app, pool, { completeBrief: { generate, discover: async site => ({ site, urls: [], sitemap_urls: 0 }), fetchAiAnswer: async () => ({ status: 'NOT_CONFIGURED' }) },
    config: { ...baseCfg, accessKeys: baseCfg.accessKeys.map(k => ({ ...k, hosts: ['127.0.0.1'] })), perIp: 50, daily: 20, perEmail: 10 }, engineDeps });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port;
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] }); const p = await ctx.newPage();
    const errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await ctx.route('**/*', route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
    await p.goto(base + '/free-growth?key=e2e-open-key-1');
    await p.fill('#url', URL_);
    await p.fill('#query', 'content scaling');
    await p.fill('#market', 'us — United States'); await p.fill('#language', 'English'); await p.fill('#search_location', 'New Jersey, United States');
    await p.fill('#email', 'TEST-' + crypto.randomBytes(3).toString('hex') + '@contentscale-test.example'); await p.check('input[name=consent]');
    await p.locator('#freeExtraSources > summary').click(); await p.locator('#freeGscSection > summary').click(); await p.check('#noGsc');
    await p.click('#f button[type=submit]');
    await p.waitForURL(/\/free-growth\/r\//, { timeout: 30000 });
    await service.idle();
    // Owner 2026-12-20: "ik moet in deze growth niet veel zien". First the two comparison tables; the complete brief is folded.
    try { await p.locator('#cmpAi tbody tr').first().waitFor({ timeout: 60000 }); }
    catch (e) { throw Error('No AI comparison. generated=' + generated.length + ' errors=' + errors.join(' | ') + ' html=' + await p.locator('#growthCompare').innerHTML().catch(() => '?')); }
    const order = await p.evaluate(() => { const c = document.getElementById('growthCompare'), b = document.getElementById('completeBrief');
      return !!(c && b && (c.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)); });
    assert.ok(order, 'the comparison comes before the complete brief');
    const aiRows = await p.locator('#cmpAi tbody tr').allInnerTexts();
    // Owner 2026-12-20: the same groups for AI and Google. Both systems give it and the page has it: keep.
    // One system of two gives it and the page does not: optional (one is not "most").
    assert.ok(aiRows.some(r => /A brief and a human check keep quality/.test(r) && /2\/2/.test(r) && /On your page/.test(r) && /Keep/.test(r)), aiRows.join(' | '));
    assert.ok(aiRows.some(r => /Repurpose long guides/.test(r) && /1\/2/.test(r) && /Not on your page/.test(r) && /Optional/.test(r) && /source\.example/.test(r)), aiRows.join(' | '));
    // Owner 2026-12-20 (screenshot): "Your edge" / "Optional" broke inside the word in the narrow Action column.
    await p.setViewportSize({ width: 390, height: 800 });
    const badges = await p.locator('#cmpAi td span[class^="cmp-"]').evaluateAll(els => els.map(el => {
      const cs = getComputedStyle(el); return { text: el.textContent, ws: cs.whiteSpace, lines: Math.round(el.getBoundingClientRect().height / parseFloat(cs.lineHeight || '20')) }; }));
    assert.ok(badges.length >= 2, 'badges in the AI table');
    for (const b of badges) { assert.equal(b.ws, 'nowrap', b.text + ' stays on one line'); assert.ok(b.lines <= 1, b.text + ' is one line: ' + JSON.stringify(b)); }
    await p.setViewportSize({ width: 1280, height: 800 });
    assert.match(await p.locator('.cmp-key').innerText(), /Add = most have it, you do not · Strengthen = most have it, you partly · Optional = one has it · Your edge = only you/);
    // A more specific question (owner 2026-12-20): asked on request; this check has no H1 question and no People-also-ask list.
    assert.match(await p.locator('#cmpQuestions').innerText(), /This check used “content scaling”/);
    await p.click('#cmpQBtn');
    await p.locator('#cmpQBox', { hasText: 'No more specific question found.' }).waitFor({ timeout: 30000 });
    // With candidates, the page's own renderer shows the source, whom Google shows, and a new check only where it fits.
    const qs = await p.evaluate(() => { const box = document.createElement('div'); box.innerHTML = cmpQuestionsHtml({ questions: [
      { text: 'How do I track if AI tools cite my content?', from: 'PAA', fit: 'FITS', reason: 'AI visibility tools', titles: ['Track AI citations'] },
      { text: 'What is content at scale for enterprises?', from: 'TOP3', fit: 'OTHER', titles: ['DAM glossary'] }] }, window.__d || {}, { url: 'https://contentscale-test.example/' });
      return { text: box.innerText, links: [...box.querySelectorAll('a')].map(a => a.href) }; });
    assert.match(qs.text, /from People also ask/); assert.match(qs.text, /Fits your page/); assert.match(qs.text, /Another audience/); assert.match(qs.text, /Google: DAM glossary/);
    assert.equal(qs.links.length, 1, 'no new check offered for another audience');
    assert.match(qs.links[0], /query=How(\+|%20)do(\+|%20)I(\+|%20)track/);
    assert.equal(await p.locator('#cmpAi a[href="https://source.example/guide"]').count(), 2, 'the source is a link at both points Perplexity shows');
    assert.equal(await p.locator('#cmpGoogle').count(), 1, 'the Google table is there');
    assert.equal(await p.locator('#completeBrief').evaluate(el => el.tagName === 'DETAILS' && !el.open), true, 'the complete brief is folded');
    // Owner 2026-12-20: "het is niet duidelijk wat ik heb gescanned, #1, #4 welke tot 10, tot 5?" Which Google results were read.
    // In this fixture Google shows another audience, so no ranking page is compared: the line says so instead of being silent.
    assert.match(await p.locator('#cmpGoogleRead').innerText(), /Read in Google: 0 of the top 10 could be compared/);
    // With read pages (compare.cjs gives them with their position), the page's own renderer shows each position.
    const shown = await p.evaluate(() => cmpGoogleHtml({ read: [{ site: 'mediavalet.example', position: 1 }, { site: 'protiviti.example', position: 4 }],
      rows: [{ topic: 'Metadata at scale', sites: ['mediavalet.example #1'], ours: null, action: 'ADD' }], ours_only: [] }));
    assert.match(shown, /#1 mediavalet\.example · #4 protiviti\.example/); assert.match(shown, /2 of the top 10 readable/); assert.match(shown, /mediavalet\.example #1/);
    // "Saved research & actions" (eight jump buttons) is gone: the two tables say what to do (owner 2026-12-20).
    assert.equal(await p.locator('#growthResearchNav').count(), 0, 'no research navigation');
    // The AI research panel keeps only what helps: no provenance essay, no repeated source list, no contradiction.
    const aiPanel = await p.locator('#freeAiResearch').evaluate(el => el.textContent);
    for (const gone of ['AI answer provenance', 'Sources mentioned in the AI answers', 'This is not a Google AI Overview', 'AI visibility observations'])
      assert.ok(!aiPanel.includes(gone), gone);
    assert.match(aiPanel, /\d+ sources|not checked/, 'the number on each AI system says what it counts');
    // Adding an AI answer is offered next to the AI table, with the systems that are missing.
    const addLink = p.locator('#cmpAiAdd');
    assert.match(await addLink.innerText(), /Add an AI answer/);
    await addLink.click();
    assert.equal(await p.locator('#aiRecheck').evaluate(el => el.open), true, 'the form opens');
    assert.ok(await p.locator('#aiText').isVisible(), 'the answer box is visible');
    assert.equal(generated.length, 1);
    await p.locator('#completeBrief > summary').click();
    try { await p.locator('#cbReadable h3').first().waitFor({ timeout: 60000 }); }
    catch (e) { throw Error('No brief on the page. generated=' + generated.length + ' status=' + await p.locator('#cbStatus').innerText().catch(() => '?') + ' complete=' + await p.locator('#completeBrief').count() + ' errors=' + errors.join(' | ')); }

    // The generator made the brief for this page, with what Growth checked and the GRAAF findings.
    assert.equal(generated[0].targetUrl, URL_);
    assert.equal(generated[0].growthContext.page_url, URL_);
    assert.equal(generated[0].growthContext.graaf.recommendations[0].title, 'Add a direct answer under the H1');
    const row = (await pool.query("SELECT growth_check_id FROM prewrite_briefs WHERE id=$1", [generated[0].id])).rows[0];
    assert.ok(Number(row.growth_check_id) > 0, 'the brief belongs to its Growth check');

    const box = p.locator('#cbReadable');
    const headings = await box.locator('h3').allTextContents();
    // The AI citation gaps come right after the decision, before the competitors.
    const ai = headings.findIndex(h => /AI/.test(h)), competitors = headings.findIndex(h => /ompetitor/.test(h));
    assert.ok(ai >= 0 && competitors > ai, headings.join(' | '));
    assert.ok(headings.some(h => /What to change on your page/.test(h)), headings.join(' | '));
    assert.ok(headings.some(h => /GRAAF ContentScore/.test(h)), headings.join(' | '));
    const text = await box.innerText();
    assert.match(text, /Expand the existing page/);
    assert.match(text, /Under “What is content at scale\?”/);
    assert.match(text, /Add a direct answer under the H1/);
    assert.match(text, /A definition of scaled content abuse/);
    // The writer brief for the existing page (owner 2026-12-18): what stays, what changes where, what the AI systems need,
    // the GRAAF findings; the earlier Growth report is folded under "Research and sources".
    for (const h of ['Keep as it is', 'Change on the page', 'What the AI systems need to cite this page', 'GRAAF ContentScore 64/100']) assert.match(text, new RegExp(h.replace(/[/]/g, '\\/')), h);
    assert.match(text, /Under “What is content at scale\?”: Add how a brief and a human review keep quality/);
    assert.doesNotMatch(text, /Under “Under/, 'the place is said once');
    assert.equal(await box.locator('details.wb-research').count(), 1);
    // Another audience in Google: said, with a better search that starts a new check.
    assert.match(text, /Google shows pages for another audience/);
    const better = box.locator('.audience-check a', { hasText: 'content at scale for SEO' });
    assert.equal(await better.count(), 1);
    assert.match(await better.getAttribute('href'), /content(\+|%20)at(\+|%20)scale(\+|%20)for(\+|%20)SEO/);
    // Competitors are research only: never a link.
    assert.equal(await box.locator('a[href*="creator-a.example"]').count(), 0);

    // Copy and Download give the full brief with the instructions for the page.
    const dl = p.waitForEvent('download'); await p.click('#cbDownload'); const file = await dl;
    const body = require('node:fs').readFileSync(await file.path(), 'utf8');
    // Owner 2026-12-18: Copy and Download start with the writer brief (as in Free Pre-Write); the instructions follow.
    assert.match(body, /^# What to do\nExpand the existing page: https:\/\/contentscale-test\.example\//);
    assert.match(body, /\n---\n\nEXPAND https:\/\/contentscale-test\.example\//);
    assert.match(body, /growth_context/);
    await p.click('#cbCopy');
    await p.locator('#cbCopyStatus', { hasText: 'Copied' }).waitFor({ timeout: 5000 });
    assert.match(await p.evaluate(() => navigator.clipboard.readText()), /^# What to do\nExpand the existing page: https:\/\/contentscale-test\.example\/[\s\S]*\n---\n\nEXPAND https:\/\/contentscale-test\.example\//);

    // No topic picker, AI writing, CMS package or the old Growth brief export on the page.
    for (const id of ['#stepReview', '#stepPrepare', '#pkg', '#briefExport', '#briefCopyAll', '#growthPriorities', '#freeNextAction'])
      assert.equal(await p.locator(id).count(), 0, id + ' is gone');
    // Make again: allowed, and counted (3 per check).
    assert.match(await p.locator('#cbAgainNote').innerText(), /left for this check: 2/);
    assert.deepEqual(errors, []);

    // Owner 2026-12-16: "wat zijn de dots … geen animatie after make the brief again". While the brief is made the page
    // says which step it is on (like Free Pre-Write), and hides Copy, Download and the earlier brief.
    let release; holdNext = { promise: new Promise(resolve => { release = resolve; }) };
    await p.click('#cbAgain');
    await p.locator('#cbStepLine', { hasText: 'Step 2 of 5' }).waitFor({ timeout: 30000 });
    assert.match(await p.locator('#cbStepLine').innerText(), /Step 2 of 5 · Checking Google results/);
    assert.match(await p.locator('#cbSteps').innerText(), /Reading your website[\s\S]*Checking Google results[\s\S]*Checking facts/);
    assert.equal(await p.locator('#cbSteps li.done').count(), 1);
    assert.ok(await p.locator('#cbBar').evaluate(el => parseFloat(el.style.width) > 0), 'the bar shows progress');
    assert.equal(await p.locator('#completeBrief .pulse span').first().evaluate(el => getComputedStyle(el).animationName !== 'none'), true, 'the dots move');
    assert.equal(await p.locator('#cbCopy').isVisible(), false, 'no Copy of the earlier brief while a new one is made');
    assert.equal(await p.locator('#cbReadable').isVisible(), false);
    release();
    await p.locator('#cbReadable h3').first().waitFor({ timeout: 60000 });
    assert.equal(await p.locator('#cbCopy').isVisible(), true, 'Copy is back with the new brief');

    // Owner 2026-12-16: "copy brief en download werken niet". A brief that could not be made says why, and shows no
    // Copy or Download buttons (they were visible but did nothing: the CSS overrode their hidden attribute).
    failNext = { stage: 'serp', reason: 'HTTP_502' };
    await p.click('#cbAgain');
    await p.locator('#cbStatus', { hasText: 'HTTP_502' }).waitFor({ timeout: 30000 });
    const why = await p.locator('#cbStatus').innerText();
    assert.match(why, /The complete brief could not be made\./);
    assert.match(why, /step 2/);
    assert.equal(await p.locator('#cbCopy').isVisible(), false, 'no Copy without a brief');
    assert.equal(await p.locator('#cbDownload').isVisible(), false, 'no Download without a brief');
    assert.equal(await p.locator('#cbReadable').isVisible(), false, 'the previous brief is not shown as if it were this one');
    // That was the third brief of this check (3 per check): no brief left, so no button to make another one.
    assert.match(await p.locator('#cbAgainNote').innerText(), /left for this check: 0/);
    assert.equal(await p.locator('#cbAgain').isVisible(), false, 'no brief left for this check');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); srv.close(); await service.idle?.(); await pool.end(); }
});
