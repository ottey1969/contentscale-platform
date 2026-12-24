'use strict';
// Free Growth check, end to end: the real Free routes, the real Growth research engine, the real Postgres store and the
// real result page in a browser. Only the outside world is replaced (TEST pages, TEST Google results, TEST writer).
// A visitor: opens the form, enters page + search term + market + language + email, waits for the result, pastes an AI
// answer, selects topics, lets AI write concepts, downloads the editor brief, the JSON and the CMS package (ZIP). Checks: no browser error, the
// rows are in the Free tables only, and no Tracker table is created or written.
// Runs only with PREWRITE_E2E_DATABASE_URL (a local, disposable PostgreSQL) and Playwright.
const test = require('node:test'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const DB = process.env.PREWRITE_E2E_DATABASE_URL || '';
const local = /^postgres(?:ql)?:\/\/[^@]+@(?:127\.0\.0\.1|localhost)(?::\d+)?\//.test(DB);
let pg = null, chromium = null; try { pg = require('pg'); } catch (e) {} try { ({ chromium } = require('playwright')); } catch (e) {}
const skip = !local ? 'set PREWRITE_E2E_DATABASE_URL to a local, disposable PostgreSQL' : !pg ? 'pg not installed' : !chromium && 'Playwright not installed';

const URL_ = 'https://acme-roofing.example/roof-repair-lodi-nj/';
const ownHtml = '<html><head><title>Roof Repair in Lodi, NJ | Acme Roofing</title></head><body><h1>Roof Repair in Lodi, NJ</h1>' +
  '<h2>Our roof repair services</h2><p>Our crew repairs leaking roofs, replaces damaged tiles and seals flashing for homes in Lodi and nearby towns, and we explain every repair we recommend before we start working on your property.</p>' +
  '<h2>Why homeowners call us</h2><p>We are licensed and insured in New Jersey, and we send a technician to look at the damage after you call us about a leak, so you know what is wrong with the roof before you decide anything.</p></body></html>';
const comp = (h, rows) => '<html><body><article><h1>' + h + '</h1>' + rows.map(([a, b]) => '<h2>' + a + '</h2><p>' + b + '</p>').join('') + '</article></body></html>';
const estimateA = 'A repair estimate lists materials, labour and access. The estimate should explain how hidden decking damage changes the estimate, and a written estimate lets you compare quotes from different crews before you approve any work on the property, so you understand every line.';
const estimateB = 'Ask the contractor for a written estimate that separates materials from labour. A clear estimate also states what happens if hidden damage appears, so the final invoice never surprises you after the old layer is removed from the roof, and an itemised estimate is easier to compare.';
const PAGES = { [URL_]: ownHtml,
  'https://roofer-a.example/roof-repair-nj/': comp('Roof repair in Paterson, NJ', [['How a repair estimate is built', estimateA]]),
  'https://roofer-b.example/services/roof-repair/': comp('Roof repairs in Bergen County, NJ', [['What goes into an estimate', estimateB]]) };
const LEADS = [['https://roofer-a.example/roof-repair-nj/', 'Roof Repair in Paterson, NJ | Roofer A'], ['https://roofer-b.example/services/roof-repair/', 'Roof Repairs in Bergen County NJ - Roofer B']]
  .map(([url, title], i) => ({ url, title, snippet: 'Local roof repair', source: 'SERPER_GOOGLE_ORGANIC', serp_position: i + 1 }));

test('Free Growth: a visitor goes through every step in a browser, against Postgres, without touching the Tracker', { skip, timeout: 240000 }, async () => {
  const express = require('express');
  const { registerFreeGrowth, freeGrowthConfig } = require('../src/growth-free/routes.cjs');
  const pool = new pg.Pool({ connectionString: DB });
  // The weekly free limit stays on; a rerun on the same disposable database starts as a new week for this visitor.
  await pool.query("DELETE FROM free_tool_usage WHERE tool='FREE_GROWTH'").catch(() => {});
  const writes = [], mails = [];
  let publishedText = '';
  const engineDeps = { retryDelayMs: 0, aiGapModel: null, judgeTasks: require('./helpers/meaning-check-stand-in.cjs').judgeTasks,
    fetchLive: async url => { const html = PAGES[url]; if (!html) throw Object.assign(Error('TEST page not available'), { code: 'PUBLIC_HTML_UNAVAILABLE' });
      return { html: url === URL_ && publishedText ? html.replace('</body>', '<p>' + publishedText + '</p></body>') : html, status: 200, redirect_chain: [], final_url: url, retrieved_at: new Date().toISOString(), truncated: false, source: 'LIVE_PUBLIC_HTTPS' }; },
    searchLive: async ({ query }) => ({ status: 'FRESH_GOOGLE_ORGANIC_LEADS', source: 'SERPER_GOOGLE_ORGANIC', query, leads: LEADS, provider_attempts: ['SERPER_GOOGLE_ORGANIC'], checked_at: new Date().toISOString() }),
    // TEST writer stand-in: one section per selected task.
    // TEST stand-in for the AI that rewrites a first-person title/description as the service.
    metaModel: { call: async () => JSON.stringify({ title: 'Roof Repair in Lodi, NJ | Acme Roofing', description: 'Acme Roofing repairs leaking roofs in Lodi, NJ, with a written estimate before any work starts.' }) },
    // TEST stand-in for Google (Serper) in the "Suggest customer questions" helper.
    questionFetch: async () => ({ ok: true, json: async () => ({ peopleAlsoAsk: [{ question: 'How much does roof repair cost in Lodi NJ?' }], relatedSearches: [{ query: 'emergency roof repair lodi' }] }) }),
    questionModel: null,
    // TEST stand-in for the sentence repair (weak openings, team advice): replaces only the sentence it is given.
    // (Flagged sentences are left alone here, so the one-click removal below stays testable.)
    styleModel: { call: async prompt => { const items = JSON.parse(prompt.split('\n').pop());
      return JSON.stringify({ fixes: items.filter(x => x.problem === 'OPENING_FILLER').map(x => ({ n: x.n, sentence: 'A repair estimate shows what each part of the roof work costs before you approve it.' })) }); } },
    generateDraft: async args => { writes.push(args); return { status: 'AI_DRAFT_REVIEW_REQUIRED', draft: { sections: (args.readerTask?.tasks || []).map(x => ({ task_code: x.code, h2: 'How to read a repair estimate',
      // The second sentence is a product claim the page does not make: it is flagged and must go before the download.
      paragraphs: writes.length > 1 ? ['Many people wonder how to read a repair estimate before they approve it.', 'Ask for a written estimate that lists materials, labour and access separately before you approve any work on the roof.']
        : ['Ask for a written estimate that lists materials, labour and access separately before you approve any work on the roof.', 'Our platform tracks every roof repair citation in ChatGPT every day.'] })) } }; } };
  const app = express(); app.use(express.json({ limit: '1mb' }));
  // The key's site domain (here 127.0.0.1): e-mail links open on the domain the visitor used, without extra settings.
  const baseCfg = freeGrowthConfig({ GROWTH_FREE_ACCESS_KEYS: 'e2e-open-key-1' });
  const service = registerFreeGrowth(app, pool, { config: { ...baseCfg, accessKeys: baseCfg.accessKeys.map(k => ({ ...k, hosts: ['127.0.0.1'] })), writing: 'admin', adminKey: 'e2e-owner-secret-0123456789', writeLimit: 2, perIp: 50, daily: 20, perEmail: 10 }, engineDeps, fetchImpl: async () => ({ ok: true }), sendEmail: async m => { mails.push(m); return true; } });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port;
  const browser = await chromium.launch();
  try {
    const before = (await pool.query("SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name LIKE 'tracker\\_%'")).rows.map(r => r.table_name).sort();
    const ctx = await browser.newContext({ acceptDownloads: true }); const p = await ctx.newPage();
    // The evidence (Google · AI answers · Search Console) is one section with tabs below the steps.
    const evidence = async tab => { if(tab==='ai'){await p.locator('#freeAiResearch').scrollIntoViewIfNeeded();return;} if (!(await p.locator('#stepResearch').evaluate(el => el.open))) await p.locator('#stepResearch > summary').click(); await p.click('.rtabs button[data-tab="' + tab + '"]'); };
    const errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    // 1. The form: page, search term, market, language, email.
    const authorImage = await ctx.request.get(base + '/blog/images/ottmar-francisca.jpg');
    assert.equal(authorImage.status(), 200);
    assert.match(authorImage.headers()['content-type'], /^image\/jpeg/);
    await ctx.route('**/*', route => {
      if (new URL(route.request().url()).origin === base) return route.continue();
      return route.abort();
    });
    await p.goto(base + '/free-growth?key=e2e-open-key-1');
    // Legacy access-key form: no question-discovery credits without approval.
    // Visitors type their question; approved invitations use the same full research engine with discovery enabled.
    assert.equal(await p.locator('#cqFind').count(), 0, 'no paid question-discovery button for an unapproved visitor');
    await p.fill('#url', URL_);
    await p.fill('#query', 'roof repair lodi nj');
    await p.fill('#market', 'us — United States'); await p.fill('#language', 'English'); await p.fill('#search_location', 'New Jersey, United States');
    const email = 'TEST-' + crypto.randomBytes(3).toString('hex') + '@acme-roofing.example';
    await p.fill('#email', email);
    // Typed draft survives refresh without submitting a check or consuming provider credits.
    await p.reload();
    assert.equal(await p.inputValue('#url'), URL_);
    assert.equal(await p.inputValue('#query'), 'roof repair lodi nj');
    assert.equal(await p.inputValue('#market'), 'us — United States');
    assert.equal(await p.inputValue('#search_location'), 'New Jersey, United States');
    assert.equal(await p.inputValue('#language'), 'English');
    assert.equal(await p.inputValue('#email'), email);
    // Reset clears the saved draft, then the user can enter another question immediately.
    await p.click('#growthFreeReset');
    assert.equal(await p.inputValue('#query'), '');
    await p.reload();
    assert.equal(await p.inputValue('#query'), '', 'reset query remains blank after refresh');
    await p.fill('#url', URL_);
    await p.fill('#query', 'roof repair lodi nj');
    await p.fill('#market', 'us — United States'); await p.fill('#language', 'English'); await p.fill('#search_location', 'New Jersey, United States');
    // Advanced: AI answers visible first; Sitemap and Search Console are collapsed individually.
    assert.equal(await p.locator('#freeExtraSources').evaluate(el=>el.open),false);
    await p.locator('#freeExtraSources > summary').click();
    assert.equal(await p.locator('#aiStart').isVisible(),true);
    assert.equal(await p.locator('#freeSitemapSection').evaluate(el=>el.open),false);
    assert.equal(await p.locator('#freeGscSection').evaluate(el=>el.open),false);
    assert.equal(await p.locator('textarea[data-engine]').count(),5);
    const advancedHtml=await p.locator('#freeExtraSources').innerHTML();
    assert.ok(advancedHtml.indexOf('id="aiStart"')<advancedHtml.indexOf('id="freeSitemapSection"'));
    assert.ok(advancedHtml.indexOf('id="freeSitemapSection"')<advancedHtml.indexOf('id="freeGscSection"'));
    await p.reload();
    assert.equal(await p.inputValue('#query'),'roof repair lodi nj');
    await p.fill('#email', email); await p.check('input[name=consent]');
    // Optional Search Console export (TEST data), filtered on exactly this page.
    await p.locator('#freeExtraSources > summary').click();
    await p.locator('#freeGscSection > summary').click();
    const { zip } = require('./helpers/zip.cjs');
    await p.setInputFiles('#gscFile', { name: 'Performance-export.zip', mimeType: 'application/zip', buffer: zip({
      'Queries.csv': 'Top queries,Clicks,Impressions,CTR,Position\nroof repair lodi nj,2,310,0.65%,14.2\nroof leak repair lodi,1,120,0.8%,9.5\n',
      'Dates.csv': 'Date,Clicks,Impressions,CTR,Position\n2026-10-01,1,200,0.5%,13.0\n2026-10-02,2,230,0.9%,12.0\n',
      'Filters.csv': 'Filter,Value\nSearch type,Web\nPage,' + URL_ + '\n' }) });
    await p.click('#f button[type=submit]');
    await p.waitForURL(/\/free-growth\/r\//, { timeout: 30000 });
    const oldResult = new URL(p.url());
    await service.idle();
    const resume = await ctx.newPage();
    try {
      for(const variant of [URL_.replace('/roof-', '/Roof-'), URL_+'?view=alternate', URL_.replace('://', '://www.')]){
        await resume.goto(base+'/free-growth?key=e2e-open-key-1&url='+encodeURIComponent(variant));
        assert.equal(await resume.locator('#existingLocal').isVisible(),false,variant);
      }
      const historical = require('./fixtures/free-growth-prt-emergency/check.json');
      await resume.goto(base+'/free-growth?key=e2e-open-key-1&url='+encodeURIComponent(historical.url));
      assert.equal(await resume.locator('#existingLocal').isVisible(),false,'an existing historical page cannot open a result for another page');
      await resume.goto(base+'/free-growth?key=e2e-open-key-1&url='+encodeURIComponent(URL_));
      assert.equal(await resume.locator('#existingLocal').isVisible(),true,'the exact page can reopen its result');
      await resume.evaluate(({url,result})=>{
        const oldKey=url.replace(/^https?:[/][/]/,'').replace(/[/]+$/,'').toLowerCase();
        localStorage.removeItem('growthFreeForm');
        localStorage.setItem('growthFreeResults',JSON.stringify({[oldKey]:result}));
      },{url:URL_,result:oldResult.pathname+oldResult.search});
      await resume.goto(base+'/free-growth?key=e2e-open-key-1');
      assert.equal(await resume.inputValue('#url'),'');
      await resume.locator('#existingLocal').waitFor({state:'visible',timeout:4000});
      const reopened=new URL(await resume.locator('#existingLocalLink').getAttribute('href'),base);
      assert.equal(reopened.pathname,oldResult.pathname);
      assert.equal(reopened.searchParams.get('k'),oldResult.searchParams.get('k'));
      const { latestDoneFor, recentResult }=require('../src/growth-free/store.cjs');
      assert.ok(await latestDoneFor(pool,{url:URL_,owner:true}));
      assert.equal(await latestDoneFor(pool,{url:URL_.replace('/roof-', '/Roof-'),owner:true}),null);
      const {engineVersion}=require('../src/growth-free/engine.cjs');
      const {rows:[checked]}=await pool.query('SELECT url,query,market,access_label FROM growth_free_checks WHERE public_id=$1',[oldResult.pathname.split('/').pop()]);
      const reused=await recentResult(pool,{url:checked.url,query:checked.query,market:checked.market,engineVersion:engineVersion(),accessLabel:checked.access_label});
      assert.equal(Boolean(reused),false,'a report researched with an uploaded Search Console export cannot become a reusable result');
    } finally { await resume.close(); }
    // 2. The result (Google research done by the real engine).
    await service.idle();
    await p.waitForSelector('#growthOneBrief', { timeout: 60000 });
    assert.equal(await p.locator('details.journey-section').count(), 3, 'three clear workflow steps: choose, write, publish & measure');
    await p.click('#stepResearch > summary');
    await p.waitForSelector('#google', { timeout: 60000 });
    assert.match(await p.textContent('h1'), /Your page in Google and in AI answers/);
    assert.equal(await p.locator('#freeNextAction').count(),0,'No duplicate brief action');
    assert.equal(await p.locator('#briefCopyAll').isVisible(),true);
    assert.equal(await p.locator('#growthBriefDetails > summary').count(),1);
    // Owner 2026-11-19: one list of what to put in the content, most to least important, visible in the brief,
    // every item with its position, action and the signals that placed it there; nothing is published automatically.
    assert.equal(await p.locator('#growthPriorities').isVisible(),true);
    assert.match(await p.textContent('#growthPrioritiesTitle'),/What to put in your content — most to least important/);
    const prio=await p.evaluate(()=>[...document.querySelectorAll('#growthPriorities > ol.prio-list > li.prio-item:not(.prio-trim)')].map(li=>({
     title:li.querySelector('.prio-head strong').textContent,tier:li.querySelector('.prio-tier').textContent,
     score:Number((li.querySelector('details > summary').textContent.match(/score (\d+)/)||[])[1])})));
    assert.ok(prio.length>0,'at least one item');
    for(let i=1;i<prio.length;i++)assert.ok(prio[i-1].score>=prio[i].score,'sorted from most to least important');
    const api=await p.evaluate(async()=>(await fetch(API+Q,{cache:'no-store'})).json());
    assert.equal(api.content_priorities.publish_allowed,false);
    assert.deepEqual(prio.map(x=>x.title),api.content_priorities.items.slice(0,25).map(x=>x.title),'the page shows the server list in the same order');

    // Search Console: verified for this page, used in the research, the search term found in it.
    assert.match(await p.textContent('#gsc + p'), /^Verified for this page\./);
    assert.match(await p.textContent('body'), /Your search term “roof repair lodi nj”: 310 impressions, 2 clicks, position 14\.2\./);
    await p.click('#stepResearch > summary'); // Close technical evidence before testing the post-save destination.
    // 3. AI research is one optional detail within the combined result; the brief is above it.
    assert.equal(await p.locator('#growthOneBrief').isVisible(), true);
    assert.equal(await p.locator('#growthBriefDetails').evaluate(el=>el.open), false);
    assert.equal(await p.locator('#freeAiResearch').isVisible(), true);
    assert.equal(await p.locator('#freeAiResearch').evaluate(el=>el.open), false);
    await p.locator('#freeAiResearch > summary').click();
    assert.equal(await p.locator('#freeAiResearch').evaluate(el => !!el.closest('#stepResearch')), false);
    assert.equal(await p.locator('#freeAiResearch [role="progressbar"]').count(), 1);
    assert.ok(await p.evaluate(() => document.querySelector('#freeAiResearch').compareDocumentPosition(document.querySelector('#stepReview')) & Node.DOCUMENT_POSITION_FOLLOWING));
    const prompt = await p.inputValue('#aiPrompt'); assert.match(prompt, /roof repair lodi nj/);
    await p.locator('#aiRecheck summary').click();
    await p.selectOption('#aiEngine', 'perplexity');
    await p.fill('#aiText', 'ANSWER:\nTEST: For roof repair in Lodi NJ, ask for a written estimate and check the licence of the roofer.\n\nRESOURCES:\nhttps://roofer-a.example/roof-repair-nj/');
    // A refresh before "Analyse answer" keeps the pasted answer (per check and AI system).
    await p.reload(); await p.waitForSelector('#aiText', { state: 'attached', timeout: 30000 });
    if (!(await p.locator('#aiText').isVisible())) { if (!(await p.locator('#freeAiResearch').evaluate(el=>el.open))) await p.locator('#freeAiResearch > summary').click(); if (!(await p.locator('#aiRecheck').evaluate(el=>el.open))) await p.locator('#aiRecheck > summary').click(); }
    await p.selectOption('#aiEngine', 'perplexity');
    assert.match(await p.inputValue('#aiText'), /TEST: For roof repair in Lodi NJ/, 'the pasted answer is still there after a refresh');
    await p.click('#aiSave');
    await p.waitForFunction(() => /1 of 5/.test(document.getElementById('freeAiResearch')?.textContent || ''), null, { timeout: 30000 });
    assert.equal(await p.locator('#freeAiResearch').isVisible(), true, 'the saved AI answer returns to the visible research card');
    assert.equal(await p.locator('#stepResearch').evaluate(el => el.open), false, 'saving an AI answer must not force-open technical evidence');
    assert.equal(await p.locator('#freeAiResearch [role="progressbar"]').getAttribute('aria-valuenow'), '1');
    // AI gap: the page Perplexity cites instead of yours is read and compared, like the Google gap.
    await p.waitForSelector('#aiGap', { state: 'attached', timeout: 30000 });
    assert.match(await p.locator('#aiGap ~ .card').first().textContent(), /How a repair estimate is built[^]*roofer-a\.example/);
    // 4. Select topics and let AI write concepts.
    await p.locator('#stepReview > summary').click();
    const picks = await p.$$('.gapPick'); assert.ok(picks.length >= 1, 'at least one topic to select');
    // Side by side (as in Tracker Growth): the competitor's words next to this page, and one click adds the topic.
    await evidence('google');
    assert.match(await p.textContent('#sideBySide + p + .card'), /How a repair estimate is built[^]*A repair estimate lists materials[^]*Your page:[^]*Our roof repair services/);
    await p.click('.sbsAdd');
    assert.match(await p.textContent('.sbsStatus'), /Added to your choice in step 1/);
    if (!(await p.locator('#stepReview').evaluate(el => el.open))) await p.locator('#stepReview > summary').click();
    if (!(await picks[0].isChecked())) await picks[0].check();
    await p.waitForFunction(() => /selected · saved/.test(document.getElementById('gapStatus').textContent));
    const chosenId = await picks[0].getAttribute('value');
    await p.reload();
    await p.waitForSelector('#ownerUnlockForm',{state:'attached'});
    assert.equal(await p.locator('#gapWrite').count(),0,'ordinary visitors cannot use AI writing');
    assert.match(await p.textContent('#nextWrite'), /AI writing is switched off for this link\. Owner: unlock it in step 2/, 'the reason is shown right under the choice');
    assert.equal(await p.locator('.gapPick[value="' + chosenId + '"]').isChecked(), true, 'selection survives a page reload');
    // Opening step 3 closes step 2 above it: the visitor stays at step 3 and does not have to scroll back up.
    await p.setViewportSize({ width: 900, height: 700 });
    await p.locator('#stepPrepare > summary').evaluate(el => el.scrollIntoView({ block: 'center' }));
    await p.locator('#stepPrepare > summary').click();
    await p.waitForTimeout(150);
    const top = await p.locator('#stepPrepare > summary').evaluate(el => el.getBoundingClientRect().top);
    assert.ok(top >= -1 && top < 700 * 0.6, 'step 3 header stays in view after opening (top=' + top + ')');
    await p.fill('#ownerUnlockKey','e2e-owner-secret-0123456789');
    await p.click('#ownerUnlockButton');
    await p.waitForSelector('#gapWrite');
    assert.equal(await p.locator('#ownerUnlockKey').count(),0,'the owner password field disappears after login');
    assert.match(await p.textContent('#stepPrepare'),/Owner mode enabled/);
    assert.equal(await p.locator('.gapPick[value="' + chosenId + '"]').isChecked(),true,'unlock preserves the original H2 selection');
    const storedSelection = await (await fetch(new URL((await p.getAttribute('a[download][href*="report.json"]', 'href')), base))).json();
    assert.ok(storedSelection.selected_item_ids.includes(chosenId), 'selection is saved in the report');
    // The owner gets one automated preparation action instead of an empty manual package.
    assert.equal(await p.locator('#pkgOpen').count(), 0, 'no blank CMS editor before automatic writing');
    if (!(await p.locator('#stepReview').evaluate(el => el.open))) await p.locator('#stepReview > summary').click();
    // Writing starts right under the choice in step 2; step 3 opens and shows the progress.
    assert.match(await p.textContent('#nextWriteBtn'), /Write the 1 chosen H2\(s\) with AI/);
    await p.click('#nextWriteBtn');
    await p.waitForFunction(() => /H2 draft\(s\) prepared automatically for review/.test(document.getElementById('gapStatus').textContent), null, { timeout: 30000 });
    assert.equal(writes.length, 1, 'one click starts the existing AI writer');
    assert.match(await p.inputValue('.pkgH2'), /How to read a repair estimate/);
    assert.equal(await p.locator('.pkgUse').count(), 1, 'only written H2 sections appear in the CMS editor');
    assert.equal(await p.locator('.pkgUse:checked').count(), 1, 'prepared copy is preselected');
    assert.match(await p.inputValue('.pkgText'), /Ask for a written estimate/);
    assert.equal(await p.locator('#pkgIncludeAll').isDisabled(),true,'already-included H2s show a completed action');
    assert.match(await p.getAttribute('#pkgIncludeAll','class'),/cms-action-complete/,'green when all prepared H2s are included');
    await p.click('#pkgExcludeAll');
    assert.equal(await p.locator('#pkgIncludeAll').isEnabled(),true,'blue selection is available after excluding prepared text');
    assert.match(await p.getAttribute('#pkgIncludeAll','class'),/cms-action-ready/);
    await p.click('#pkgIncludeAll');
    assert.match(await p.textContent('#pkgBulkStatus'), /prepared H2\(s\) included/);
    assert.match(await p.getAttribute('#pkgIncludeAll','class'),/cms-action-complete/);
    const savedPrepared = await p.inputValue('.pkgText');
    await p.locator('.pkg-edit > summary').click();
    await p.fill('.pkgText','');
    assert.equal(await p.locator('#pkgIncludeAll').isDisabled(),true,'bulk action must be gray when no prepared text exists');
    assert.match(await p.getAttribute('#pkgIncludeAll','class'),/cms-action-unavailable/);
    await p.fill('.pkgText',savedPrepared);
    assert.match(await p.getAttribute('#pkgIncludeAll','class'),/cms-action-complete/);
    // 5. Downloads: the complete brief (at the bottom of the result since owner 2026-11-20) and the JSON.
    await p.locator('#briefExport').scrollIntoViewIfNeeded();
    const [brief] = await Promise.all([p.waitForEvent('download'), p.click('#briefDownloadAll')]);
    assert.equal(brief.suggestedFilename(), 'growth-complete-editor-brief.md');
    assert.doesNotMatch(require('node:fs').readFileSync(await brief.path(),'utf8'),/Decision: [A-Z_]+/,'the brief says the outcome in words, not a status code');
    const jsonUrl = await p.getAttribute('a[download][href*="report.json"]', 'href');
    const report = await (await fetch(new URL(jsonUrl, base))).json();
    assert.equal(report.search_console.latest.used_in_research, true);
    assert.match(report.disclaimer, /A Search Console export verified for this exact page was used/);
    assert.ok((report.report.destination_gsc_queries || []).some(q => q.query === 'roof repair lodi nj'), 'the research used the uploaded terms');
    // 5b. The CMS package (same ZIP as the Tracker): the original page is read, the editor must approve, then the ZIP downloads.
    if (!(await p.locator('#stepPrepare').evaluate(el => el.open))) await p.locator('#stepPrepare > summary').click();
    await p.waitForFunction(() => /Original page read now: “Roof Repair in Lodi, NJ \| Acme Roofing”/.test(document.body.textContent), null, { timeout: 30000 });
    assert.equal(await p.inputValue('#pkgTitle'), 'Roof Repair in Lodi, NJ | Acme Roofing');
    // A flagged sentence: one click removes exactly that sentence; the rest of the text stays.
    assert.match(await p.textContent('.pkgFlags'), /Our platform tracks every roof repair citation in ChatGPT every day\./);
    // Each flagged sentence: show it in the text, keep it when it is true (undo possible), or remove it.
    await p.click('.pkgFlagShow');assert.equal(await p.locator('.pkgText').first().isVisible(), true, 'the text opens at the sentence');
    if (await p.locator('.pkgFlagKeep').count()) {
      await p.click('.pkgFlagKeep');assert.match(await p.textContent('.pkgFlagState'), /Kept — you confirmed it is true/);
      assert.equal(await p.locator('#pkgDropAll').isVisible(), false, 'a kept sentence is not offered for removal');
      await p.click('.pkgFlagUnkeep');
    }
    await p.click('#pkgDropAll');
    assert.doesNotMatch(await p.inputValue('.pkgText'), /Our platform tracks/);
    assert.match(await p.inputValue('.pkgText'), /Ask for a written estimate/);
    assert.match(await p.textContent('.pkgFlagState'), /Removed or rewritten by you|Rewritten by AI/);
    // A description in the first person: the visitor chooses. First, AI rewrites it as the service on request...
    const firstPerson = 'I repair leaking roofs in Lodi, NJ, and my crew gives a written estimate before any work starts.';
    await p.fill('#pkgMeta', firstPerson);
    await p.selectOption('#pkgCms', 'wordpress');
    await p.check('#pkgApprove');
    await p.click('#pkgDownload');
    await p.waitForFunction(() => /Does this page present you as a person/.test(document.getElementById('pkgIssues').textContent), null, { timeout: 30000 });
    await p.waitForSelector('#pkgMetaVoice button');
    assert.equal(await p.inputValue('#pkgMeta'), firstPerson, 'nothing is rewritten without the visitor asking');
    await p.click('#pkgMetaVoice button');
    await p.waitForFunction(() => /Rewritten by AI as the service/.test((document.getElementById('pkgMetaVoice') || {}).textContent || ''), null, { timeout: 30000 });
    assert.equal(await p.inputValue('#pkgMeta'), 'Acme Roofing repairs leaking roofs in Lodi, NJ, with a written estimate before any work starts.');
    // ...or the page presents a person: "I" and "my" stay, and the package is made.
    await p.fill('#pkgMeta', firstPerson);
    await p.check('#pkgPersonal');
    await p.uncheck('#pkgApprove');
    await p.click('#pkgDownload');
    await p.waitForFunction(() => /Tick that you reviewed the page/.test(document.getElementById('pkgIssues').textContent), null, { timeout: 30000 });
    assert.doesNotMatch(await p.textContent('#pkgIssues'), /as a person/);
    await p.check('#pkgApprove');
    const [pkg] = await Promise.all([p.waitForEvent('download'), p.click('#pkgDownload')]);
    assert.equal(pkg.suggestedFilename(), 'cms-package.zip');
    const zipNames = [...require('node:fs').readFileSync(await pkg.path()).toString('latin1').matchAll(/(0\d-[a-z-]+\.(?:md|html|json)|manifest\.json)/g)].map(m => m[1]);
    for (const n of ['manifest.json', '01-implementation.md', '02-approved-copy.md', '03-content-fragments.html', '04-seo-metadata.json', '05-measurement-plan.md']) assert.ok(zipNames.includes(n), n);
    assert.match(require('node:fs').readFileSync(await pkg.path()).toString('utf8'), /Evidence: verified/);
    assert.match(require('node:fs').readFileSync(await pkg.path()).toString('utf8'), /"voice": "PERSONAL_BRAND"[^]*I repair leaking roofs/, 'the personal choice is recorded and the words kept');
    // 6. A later export (one CSV, not page-filtered): stored with the check, shown as not verified, research not re-run.
    await evidence('gsc');
    await p.locator('#gscUpload > summary').click();
    await p.setInputFiles('#gscLater', { name: 'Queries.csv', mimeType: 'text/csv', buffer: Buffer.from('Top queries,Clicks,Impressions,CTR,Position\nroof repair lodi nj,3,340,0.9%,13.1\n') });
    await p.click('#gscSave');
    await p.waitForFunction(() => /Not verified for this page\./.test(document.body.textContent), null, { timeout: 30000 });
    assert.match(await p.textContent('body'), /2 exports uploaded for this check/);
    // Owner 2026-12-25: "als ik upload zie ik het niet veranderen". The page re-rendered on the Google tab, so the new
    // Search Console figures were in the page but hidden. After the upload the Search Console tab is the one shown.
    assert.equal(await p.locator('.rtab-pane[data-tab="gsc"]').isVisible(), true, 'the Search Console tab is shown');
    assert.equal(await p.locator('.rtabs button[data-tab="gsc"]').getAttribute('aria-selected'), 'true');
    assert.match(await p.locator('.rtab-pane[data-tab="gsc"]').innerText(), /Not verified for this page\./);
    // 7. After publication: the date, a confirmation e-mail, two exports (4 weeks before and after) side by side, one
    // reminder e-mail with the result link, and the stop link.
    const { windowsOf } = require('../src/growth-free/reminders.cjs');
    const published = new Date(Date.now() - 40 * 86400000).toISOString().slice(0, 10), w = windowsOf(published);
    assert.equal(await p.isVisible('#pubDate'), false, 'step 5 waits until the change is live');
    await p.locator('#stepPublish > summary').click();
    const status = new URL((await p.getAttribute('a[download][href*="report.json"]', 'href')), base);
    const trackerUrl = new URL(status);
    trackerUrl.pathname = trackerUrl.pathname.replace(/report\.json$/, 'tracker');
    assert.equal((await ctx.request.post(trackerUrl.href, { data: { token: 'a'.repeat(48) } })).status(), 404);
    const reportUrl = new URL(status);
    reportUrl.pathname = reportUrl.pathname.replace(/report\.json$/, 'implementation-report');
    const implementation = { schema: 'contentscale.implementation.v1', url: URL_, status: 'implemented',
      summary: 'Clarified what is included in a written repair estimate.', change_types: ['content'], evidence: 'Editor supplied summary' };
    const wrongPage = await ctx.request.post(reportUrl.href, { data: { report: { ...implementation, url: URL_.slice(0, -1) } } });
    assert.equal(wrongPage.status(), 400);
    await p.getByText('Implementation Report', { exact: true }).click();
    await p.locator('#pubReport').fill(JSON.stringify(implementation));
    await p.locator('#pubImport').click();
    await p.locator('#pubImportStatus').getByText(/Report saved in history/).waitFor();
    const duplicate = await ctx.request.post(reportUrl.href, { data: { report: implementation } });
    assert.equal(duplicate.status(), 200, await duplicate.text());
    assert.equal((await duplicate.json()).publication.published_on, null, 'receiving a report does not declare publication');
    await p.click('#pubOpen summary');
    await p.fill('#pubDate', published); await p.click('#pubSave');
    await p.waitForFunction(() => /One e-mail on .* to t\*\*\*@acme-roofing\.example/i.test(document.getElementById('pubBox').textContent), null, { timeout: 30000 });
    assert.equal(mails.length, 1); assert.deepEqual(mails[0].to, [email.toLowerCase()]); assert.match(mails[0].subject, /Reminder set/);
    const days = (a, b) => { const out = []; for (let t = Date.parse(a + 'T00:00:00Z'); t <= Date.parse(b + 'T00:00:00Z'); t += 86400000) out.push(new Date(t).toISOString().slice(0, 10)); return out; };
    const period = (win, imp) => zip({ 'Queries.csv': 'Top queries,Clicks,Impressions,CTR,Position\nroof repair lodi nj,2,' + imp + ',0.5%,12.0\n',
      'Dates.csv': 'Date,Clicks,Impressions,CTR,Position\n' + days(win.start, win.end).map(d => d + ',1,' + Math.round(imp / 28) + ',0.5%,12.0').join('\n') + '\n',
      'Filters.csv': 'Filter,Value\nPage,' + URL_ + '\n' });
    for (const [win, imp, n] of [[w.before, 280, 3], [w.after, 560, 4]]) {
      await evidence('gsc');
      if (!(await p.locator('#gscUpload').evaluate(el => el.open))) await p.locator('#gscUpload > summary').click();
      await p.setInputFiles('#gscLater', { name: 'Performance-' + win.start + '.zip', mimeType: 'application/zip', buffer: period(win, imp) });
      await p.click('#gscSave');
      await p.waitForFunction(k => new RegExp(k + ' exports uploaded').test(document.body.textContent), String(n), { timeout: 30000 });
    }
    const latest = await (await fetch(new URL((await p.getAttribute('a[download][href*="report.json"]', 'href')), base))).json();
    const proof = p.locator('#freeProofHistory');
    await proof.getByRole('heading', { name: 'Proof & History', exact: true }).waitFor();
    assert.equal(await proof.getByRole('button', { name: 'Continue with Tracker' }).count(), 1);
    assert.equal(latest.proof_history.baseline.url, URL_);
    assert.equal(latest.proof_history.gsc.latest.status, 'VERIFIED_FOR_PAGE');
    const changedText = 'Your written estimate includes labour, materials, access equipment and removal of the damaged roofing. When we find hidden deck damage, we take photos and request your written approval before adding any repair to the estimate.';
    const verificationUrl = new URL(status);
    verificationUrl.pathname = verificationUrl.pathname.replace(/report\.json$/, 'publication/verify');
    assert.equal((await ctx.request.post(verificationUrl.href, { data: { excerpt: changedText } })).status(), 422);
    publishedText = changedText;
    const form = p.locator('#pubVerify');
    await form.getByRole('textbox').fill(changedText);
    await form.getByRole('button').click();
    await form.getByRole('status').getByText('Live text verified', { exact: true }).waitFor();
    const reopened = await ctx.newPage();
    await reopened.goto(p.url());
    await reopened.locator('#freeProofHistory').getByRole('heading', { name: 'Proof & History' }).waitFor();
    const savedProof = (await (await ctx.request.get(status.href)).json()).proof_history;
    assert.equal(savedProof.publication.history.filter(entry => entry.report?.summary === implementation.summary && !entry.published_on).length, 1);
    const live = savedProof.publication.history.flatMap(entry => entry.live_verification_history || []);
    assert.equal(live.length, 1);
    assert.equal(live[0].url, URL_);
    assert.equal(live[0].source, 'LIVE_PUBLIC_HTTPS');
    assert.deepEqual(savedProof.baseline, latest.proof_history.baseline);
    assert.equal(savedProof.publication.published_on, published);
    await reopened.close();

    assert.equal(latest.search_console.latest.status, 'VERIFIED_FOR_PAGE');
    assert.equal(latest.search_console.latest.used_in_research, false, 'a late verified GSC export is not falsely claimed as research evidence');
    const cmp = await p.textContent('#pubBox');
    assert.match(cmp, /Before and after in Google/); assert.doesNotMatch(cmp, /No export yet/);
    assert.match(cmp, /280 shown · 28 clicks[^]*560 shown · 28 clicks/); assert.doesNotMatch(cmp, /not exactly the 4 weeks/);
    const due = await service.sendDueReminders({ now: new Date() });
    assert.deepEqual(due, { sent: 1, failed: 0 });
    const reminder = mails[1]; assert.match(reminder.subject, /Four weeks after your update/); assert.deepEqual(reminder.to, [email.toLowerCase()]);
    const resultLink = /href="([^"]*\/free-growth\/r\/[^"]*)"/.exec(reminder.html)[1], stopLink = /href="([^"]*\/free-growth\/stop\/[^"]*)"/.exec(reminder.html)[1];
    assert.equal(new URL(resultLink).pathname, new URL(p.url()).pathname, 'the e-mail links to this result');
    assert.equal(new URL(resultLink).origin, 'https://127.0.0.1', 'the link uses the domain the visitor used');
    assert.deepEqual(await service.sendDueReminders({ now: new Date() }), { sent: 0, failed: 0 }, 'sent once');
    assert.match(await (await fetch(base + new URL(stopLink).pathname)).text(), /Reminder stopped/);
    // Completed AI research: five saved answers must not leave the large input form open.
    for (const engine of ['google_aio', 'chatgpt', 'claude', 'copilot']) {
      await evidence('ai');
      if (!(await p.locator('#freeAiResearch').evaluate(el=>el.open))) await p.locator('#freeAiResearch > summary').click();
      if (!(await p.locator('#aiRecheck').evaluate(el=>el.open))) await p.locator('#aiRecheck > summary').click();
      await p.selectOption('#aiEngine', engine);
      await p.fill('#aiText', 'ANSWER:\nRoof repair Lodi NJ advice includes checking written estimates and leak repair procedures.\n\nRESOURCES:\nhttps://roofer-a.example/roof-repair-nj/');
      await p.click('#aiSave');
      await p.waitForFunction(value => document.getElementById('ai').textContent.includes(value + ' of 5'), ['google_aio', 'chatgpt', 'claude', 'copilot'].indexOf(engine) + 2);
    }
    await evidence('ai');
    assert.equal(await p.locator('#aiRecheck').evaluate(el => el.open), false, 'five completed AI answers collapse the entry form');
    assert.equal(await p.locator('#aiText').isVisible(), false);
    assert.match(await p.textContent('#aiRecheck > summary'), /Research another AI system · Recheck a real answer/);
    await p.locator('#aiRecheck > summary').click();
    assert.equal(await p.locator('#aiText').isVisible(), true, 'user can deliberately recheck an answer');
    // Write a concept again (owner 2026-11-09 "schrijft niet"): every selected H2 has a concept, so the button would do
    // nothing; ticking "Write this H2 again" uses the remaining round and the new concept replaces the old one.
    await p.reload();
    if (!(await p.locator('#stepPrepare').evaluate(el => el.open))) await p.locator('#stepPrepare > summary').click();
    await p.waitForSelector('.gapRewrite', { state: 'attached', timeout: 30000 });
    assert.equal(await p.locator('.gapRewrite').isChecked(), false, 'a concept without a weak opening is not ticked');
    await p.locator('.gapRewrite').check();
    await p.waitForFunction(() => /Write the 1 ticked concept\(s\) again with AI/.test(document.getElementById('gapWrite').textContent));
    await p.click('#gapWrite');
    await p.waitForFunction(() => /written again by AI/.test(document.getElementById('gapWriteStatus').textContent), null, { timeout: 30000 });
    assert.equal(writes.length, 2, 'one more AI round');
    assert.match(await p.textContent('#gapWritten'), /Many people wonder how to read a repair estimate/);
    // The new concept opens with "Many people wonder": after a reload it is ticked for another round by itself.
    await p.reload();
    if (!(await p.locator('#stepPrepare').evaluate(el => el.open))) await p.locator('#stepPrepare > summary').click();
    await p.waitForSelector('.gapRewrite', { state: 'attached', timeout: 30000 });
    assert.equal(await p.locator('.gapRewrite').isChecked(), true, 'a weak opening is ticked automatically');
    assert.match(await p.textContent('#gapWritten'), /ticked for you: weak opening/);
    // In the CMS package the weak opening is already repaired by AI (only that sentence), and the change is shown.
    await p.waitForSelector('.pkgStyleNote', { state: 'attached', timeout: 30000 });
    const repaired = await p.inputValue('.pkgText');
    assert.match(repaired, /^A repair estimate shows what each part of the roof work costs before you approve it\./);
    assert.doesNotMatch(repaired, /Many people wonder/); assert.match(repaired, /Ask for a written estimate that lists materials/);
    assert.match(await p.textContent('.pkgStyleNote'), /Weak opening: Many people wonder how to read a repair estimate/);
    assert.deepEqual(errors, [], 'no browser error on the way');
    // Database: the check and the AI answer are in the Free tables; no Tracker table was created or written.
    const row = (await pool.query('SELECT id,status,email FROM growth_free_checks WHERE lower(email)=lower($1)', [email])).rows[0];
    assert.equal(row.status, 'DONE');
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM growth_free_ai_answers WHERE check_id=$1', [row.id])).rows[0].n, 5);
    assert.deepEqual((await pool.query('SELECT status FROM growth_free_gsc_uploads WHERE check_id=$1 ORDER BY id', [row.id])).rows.map(r => r.status), ['VERIFIED_FOR_PAGE', 'NOT_VERIFIED_FOR_PAGE', 'VERIFIED_FOR_PAGE', 'VERIFIED_FOR_PAGE']);
    assert.ok((await pool.query('SELECT reminder_opt_out_at FROM growth_free_checks WHERE id=$1', [row.id])).rows[0].reminder_opt_out_at, 'the stop link stopped the reminder');
    // A research result that predates publication history still has its original date and note.
    await pool.query("UPDATE growth_free_checks SET publication_history='[]'::jsonb WHERE id=$1", [row.id]);
    const legacy = await ctx.request.post(verificationUrl.href, { data: { excerpt: changedText } });
    assert.equal(legacy.status(), 200, await legacy.text());
    const oldPublication = (await legacy.json()).publication.history[0];
    assert.equal(oldPublication.published_on, published);
    assert.equal(oldPublication.source, 'legacy');
    assert.equal(oldPublication.live_verification_history[0].url, URL_);
    const after = (await pool.query("SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name LIKE 'tracker\\_%'")).rows.map(r => r.table_name).sort();
    assert.deepEqual(after, before, 'no Tracker table created');
    for (const [locale, title, cta] of [
      ['nl', 'Bewijs en historie', 'Verder met Tracker'],
      ['es', 'Evidencias e historial', 'Continuar con Tracker']
    ]) {
      await pool.query('UPDATE growth_free_checks SET ui_lang=$1 WHERE id=$2', [locale, row.id]);
      const mobile = await ctx.newPage();
      await mobile.setViewportSize({ width: 390, height: 844 });
      const link = new URL(p.url());
      link.searchParams.set('lang', locale);
      await mobile.goto(link.href);
      const section = mobile.locator('#freeProofHistory');
      await section.getByRole('heading', { name: title, exact: true }).waitFor();
      assert.equal(await section.getByRole('button', { name: cta, exact: true }).isVisible(), true);
      await mobile.close();
    }
  } finally { await browser.close(); srv.close(); await pool.end(); }
});

test('the first-screen tool evidence respects viewport size, hidden controls and in-page shortcuts', {
 skip: !chromium && 'Playwright not installed', timeout: 15000
}, async () => {
 const { observeToolControls, VIEWPORTS } = require('../src/growth-free/tool-access.cjs');
 const browser = await chromium.launch();
 try {
  const page = await browser.newPage({ viewport: VIEWPORTS.desktop });
  await page.route('https://es.example.com/checker/', route => route.fulfill({contentType:'text/html',body:
   '<meta name="viewport" content="width=device-width, initial-scale=1"><style>@media(max-width:500px){.desktop{display:none}}</style>' +
   '<main><h1>SEO checker gratis</h1><a class="desktop" href="https://app.example.com/">Analizar mi web</a>' +
   '<form hidden><input type="url"><button>Scan</button></form><div style="height:1000px"></div>' +
   '<section id="checker"><form><input type="url"><button>Analizar</button></form></section></main>'
  }));
  await page.goto('https://es.example.com/checker/');
  const desktop = await page.evaluate(observeToolControls);
  assert.deepEqual(desktop, {inline:'below_first_screen',jump:false,links:['https://app.example.com/']});
  await page.setViewportSize(VIEWPORTS.mobile);
  assert.deepEqual(await page.evaluate(observeToolControls),{inline:'below_first_screen',jump:false,links:[]});
  await page.locator('h1').evaluate(h=>h.insertAdjacentHTML('afterend','<a href="#checker">Abrir el checker</a>'));
  assert.equal((await page.evaluate(observeToolControls)).jump,true);
  await page.locator('div').evaluate(spacer=>spacer.style.height='10px');
  assert.equal((await page.evaluate(observeToolControls)).inline,'first_screen');
 } finally { await browser.close(); }
});

test('long imported source URLs stay inside Free Growth cards at desktop and mobile widths', {
  skip: !chromium && 'Playwright not installed', timeout: 20000
}, async () => {
  const app = require('express')();
  const { registerFreeGrowth } = require('../src/growth-free/routes.cjs');
  registerFreeGrowth(app, null, {storage:{ensureTables:async()=>{},getCheck:async()=>null}});
  const server = app.listen(0);
  let browser;
  try {
    browser = await chromium.launch();
    const origin = 'http://127.0.0.1:' + server.address().port;
    const sourceUrl = 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/' + 'A'.repeat(420);
    const url = 'https://customer.example/checker/';
    const page = await browser.newPage();
    await page.route('**/api/free-growth/checks/overflow?*', route => route.fulfill({ json: {
      success: true, status: 'DONE', ui_lang: 'es', url,
      summary: { url, decision: 'NO_CHANGE', headline: 'Conserva la página', checked: { search_term: 'seo checker gratis' },
        tasks: [], steps: [], limitations: [], gaps: { status: 'NO_CHANGE', items: [], ranking_pages_read: 0 } },
      proof_history: { baseline: { url }, prewrite: { brief: {}, additions: [{ position: 1, gap: sourceUrl, add: 'Comprueba la fuente.' }] } }
    } }));
    await page.goto(origin + '/free-growth/r/overflow?k=fixture&lang=es');
    const citation = page.locator('#prewriteAdditions li').filter({ hasText: sourceUrl });
    await citation.waitFor({ timeout: 5000 }).catch(async error => { throw Error((await page.locator('#out').innerText()).slice(0,350), { cause: error }); });
    for (const width of [1024, 320]) {
      await page.setViewportSize({ width, height: 900 });
      assert.ok(await citation.evaluate(el => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const right = el.closest('#growthOneBrief').getBoundingClientRect().right;
        return Array.from(range.getClientRects()).every(rect => rect.right <= right);
      }), 'source fits its card at ' + width);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth === document.documentElement.clientWidth),
        'report fits the viewport at ' + width);
    }
    assert.ok((await citation.textContent()).includes(sourceUrl), 'the full source is retained');
  } finally {
    await browser?.close();
    server.close();
  }
});
