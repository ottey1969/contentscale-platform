'use strict';
// Owner 2026-12-18, live twice: right after a Free Growth check, the result page said "The complete brief could not be made"
// while the brief was still starting (the GRAAF scan of the page runs first). The page stopped waiting, and "Make the brief
// again" then used a second brief. While the brief starts, the page waits; a second start is refused.
const test = require('node:test'), assert = require('node:assert/strict'), crypto = require('node:crypto'), path = require('node:path');
const DB = process.env.PREWRITE_E2E_DATABASE_URL || '';
const local = /^postgres(?:ql)?:\/\/[^@]+@(?:127\.0\.0\.1|localhost)(?::\d+)?\//.test(DB);
let pg = null, chromium = null; try { pg = require('pg'); } catch (e) {} try { ({ chromium } = require('playwright')); } catch (e) {}
const skip = !local ? 'set PREWRITE_E2E_DATABASE_URL to a local, disposable PostgreSQL' : !pg ? 'pg not installed' : !chromium && 'Playwright not installed';

const URL_ = 'https://contentscale-race-test.example/'; // its own page: a check of the same page and question is a cached result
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

test('Free Growth: while the complete brief starts, the page waits and a second start is refused', { skip, timeout: 240000 }, async () => {
  let release; const scanGate = { promise: new Promise(r => { release = r; }) };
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
    contentScan: async () => { await scanGate.promise; return ({ success: true, score: 64, scanned_at: new Date().toISOString(), recommendations: [{ title: 'Add a direct answer under the H1', priority: 'high', action: 'Answer the question in 40 to 60 words.' }] }); } };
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
    // The check is done, the brief is still starting (the scan is held).
    await p.waitForFunction(() => { const s = document.getElementById('cbStatus'); return s && s.textContent.trim().length > 0; }, null, { timeout: 60000 });
    await p.waitForTimeout(1500);
    const status = await p.locator('#cbStatus').innerText();
    assert.doesNotMatch(status, /could not be made/, 'the page must wait while the brief starts');
    const [id, k] = [new URL(p.url()).pathname.split('/').pop(), new URL(p.url()).searchParams.get('k')];
    const api = base + '/api/free-growth/checks/' + id + '/brief?k=' + encodeURIComponent(k);
    const state = await (await fetch(api)).json();
    assert.equal(state.state, 'WAITING');
    const again = await fetch(api, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    assert.equal(again.status, 409, 'no second brief while the first starts');
    release();
    // The complete brief folds once it is ready (owner 2026-12-20); open it, then it must be there.
    await p.waitForFunction(() => { const d = document.getElementById('completeBrief'); return d && !d.open; }, null, { timeout: 60000 });
    await p.locator('#completeBrief > summary').click();
    await p.locator('#cbReadable h3').first().waitFor({ timeout: 60000 });
    assert.equal(generated.length, 1);
    assert.equal((await (await fetch(api)).json()).remaining, 2, 'one brief used');
  } finally { release && release(); await browser.close(); srv.close(); await service.idle?.(); await pool.end(); }
});
