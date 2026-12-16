'use strict';
// Owner 2026-12-10: "cant scan". Every Free Pre-Write ended with only "Research could not be completed.", for any site and
// any topic. The real cause was invisible: the homepage of propfirmmatch.com and ai-sex-chat.site could not be read
// (stopped at step 1, "website"), the error was logged as a bare "Error", and nothing was stored on the brief. Refusals from
// the shared generator (no Google results, Gemini parse, ...) were even thrown away by its empty json() stub.
// Now: the reason is stored on the brief, logged with its stage, and the report page says it in plain words with a
// "Start again" link. Bot blocks are still respected (never circumvented).
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
const fp = require('../src/free-prewrite.cjs');

const home = (over = {}) => ({ status: 200, final_url: 'https://site.example/', html: '<html><head><title>Site</title></head><body><a href="/a">A</a></body></html>', ...over });

test('reading the homepage tells why it failed: refusal, bot check, other domain, no answer', async () => {
  const fails = async (reader, reason, extra = {}) => {
    await assert.rejects(fp.discoverSite('https://site.example/', { fetchHtml: async () => null, homeReader: reader }),
      error => { assert.equal(error.message, 'Website unavailable'); assert.equal(error.stage, 'website'); assert.equal(error.reason, reason);
        for (const [k, v] of Object.entries(extra)) assert.equal(error[k], v); return true; });
  };
  await fails(async () => { throw Object.assign(Error('HTTP_403'), { code: 'HTTP_403' }); }, 'HTTP_403');
  await fails(async () => { throw Object.assign(Error('FETCH_TIMEOUT'), { code: 'FETCH_TIMEOUT' }); }, 'FETCH_TIMEOUT');
  await fails(async () => { throw Error('socket hang up'); }, 'UNREACHABLE');
  await fails(async () => home({ status: 503 }), 'HTTP_503');
  await fails(async () => home({ html: '<html><head><title>Just a moment...</title></head><body>Checking your browser</body></html>' }), 'BOT_CHECK');
  await fails(async () => home({ final_url: 'https://other.example/start' }), 'OTHER_DOMAIN', { redirected_to: 'other.example' });
  const ok = await fp.discoverSite('https://site.example/', { fetchHtml: async () => null, homeReader: async () => home() });
  assert.equal(ok.site, 'https://site.example/');
});

test('a refusal of the shared generator is no longer thrown away', () => {
  const refused = fp.generatorResponse();
  refused.status(502).json({ success: false, stage: 'serp', error: 'No Google results' });
  assert.throws(() => refused.check(), error => error.stage === 'serp' && error.reason === 'HTTP_502');
  const coded = fp.generatorResponse();
  coded.status(400).json({ success: false, code: 'INVALID_SEARCH_LOCATION' });
  assert.throws(() => coded.check(), error => error.reason === 'INVALID_SEARCH_LOCATION');
  const fine = fp.generatorResponse();
  fine.json({ success: true });
  assert.doesNotThrow(() => fine.check());
});

const database = process.env.PREWRITE_E2E_DATABASE_URL || '';
const disposable = /^postgres(?:ql)?:\/\/[^@]+@(?:127\.0\.0\.1|localhost)(?::\d+)?\//.test(database);
let chromium = null; try { ({ chromium } = require('playwright')); } catch {}

test('a failed free brief stores, returns and shows the reason with a way to start again', {
  skip: !disposable && 'Requires disposable PostgreSQL', timeout: 90000
}, async () => {
  const { randomBytes } = require('node:crypto');
  const { Pool } = require('pg');
  const schema = 'free_prewrite_fail_' + randomBytes(6).toString('hex');
  const admin = new Pool({ connectionString: database });
  const pool = new Pool({ connectionString: database, options: '-c search_path=' + schema });
  const prev = { ...process.env };
  process.env.FREE_PREWRITE_PER_WEEK = '0';
  let server, browser;
  const warnings = [];
  const warn = console.warn;
  console.warn = (...args) => { warnings.push(require('node:util').format(...args)); };
  try {
    await admin.query('CREATE SCHEMA ' + schema);
    await pool.query(`CREATE TABLE prewrite_briefs (id SERIAL PRIMARY KEY, client_id INT, status TEXT, keyword TEXT, language TEXT, region TEXT,
      brief_json JSONB, published_url TEXT, created_at TIMESTAMP DEFAULT NOW(), public_site TEXT, public_access_hash TEXT UNIQUE,
      implementation_reports JSONB NOT NULL DEFAULT '[]')`);
    const app = express();
    app.use(express.json());
    app.use(express.static(require('node:path').join(__dirname, '../public')));
    fp.registerFreePrewrite(app, pool, { dailyLimit: 20, perWeek: 0,
      discover: async site => {
        if (site.includes('blocked')) throw Object.assign(Error('Website unavailable'), { stage: 'website', reason: 'HTTP_403' });
        return { site, urls: [] };
      },
      generate: async ({ keyword, stage }) => {
        await stage('serp');
        if (keyword === 'refused') { const res = fp.generatorResponse(); res.status(502).json({ success: false, stage: 'serp' }); res.check(); }
        // 'silent': returns without a brief, the status stays 'generating'.
      } });
    const run = async (website, keyword) => {
      const key = randomBytes(32).toString('hex');
      await request(app).post('/api/free-pre-write').set('Authorization', 'Bearer ' + key)
        .send({ website, keyword, email: 'a@b.example', region: 'us', language: 'en' }).expect(202);
      for (let i = 0; i < 50; i++) {
        const { body } = await request(app).get('/api/free-pre-write/result').set('Authorization', 'Bearer ' + key);
        if (body.status === 'failed') return { body, key };
        await new Promise(r => setTimeout(r, 50));
      }
      throw Error('never failed');
    };
    const blocked = await run('https://blocked.example/', 'ai character chat');
    assert.deepEqual(blocked.body.failure, { stage: 'website', step: 1, reason: 'HTTP_403' });
    assert.deepEqual(blocked.body.brief, {}, 'the reason is not shown as raw research JSON');
    const refused = await run('https://fine.example/', 'refused');
    assert.deepEqual(refused.body.failure, { stage: 'serp', step: 2, reason: 'HTTP_502' });
    const silent = await run('https://fine.example/', 'silent');
    assert.deepEqual(silent.body.failure, { stage: 'serp', step: 2, reason: 'NO_RESULT' });
    assert.ok(warnings.some(w => /\[free-prewrite\] failed brief=\d+ stage=website reason=HTTP_403/.test(w)), warnings.join('\n'));
    assert.ok(warnings.some(w => /stage=serp reason=NO_RESULT/.test(w)), warnings.join('\n'));
    // Owner 2026-12-10: "mislukte niet meetellen". A brief that was never made does not use the shared daily total.
    const { body: day } = await request(app).get('/api/free-pre-write/availability?lang=en');
    assert.equal(day.daily_left, 20, 'three failed briefs left the daily total untouched');
    // A brief that was made but did not pass the quality check did cost research, so it still counts.
    await pool.query(`INSERT INTO prewrite_briefs (keyword,language,region,brief_json,status,public_site,public_access_hash)
      VALUES ('made','en','us','{"ai_quality_check":{"missing":["official_sources"]}}','failed','https://fine.example/','x')`);
    assert.equal((await request(app).get('/api/free-pre-write/availability?lang=en')).body.daily_left, 19);

    if (chromium) {
      server = app.listen(0, '127.0.0.1');
      await new Promise(resolve => server.once('listening', resolve));
      const origin = 'http://127.0.0.1:' + server.address().port;
      browser = await chromium.launch({ args: ['--no-sandbox'] });
      for (const [lang, words] of [['en', /does not let automated tools read/], ['nl', /laat geautomatiseerde tools/], ['es', /no permite que herramientas automáticas/]]) {
        const page = await browser.newPage();
        const errors = []; page.on('pageerror', e => errors.push(e.message));
        await page.goto(origin + '/free-pre-write/r?lang=' + lang + '&rl=1#' + blocked.key);
        await page.locator('#retry').waitFor({ state: 'visible', timeout: 10000 });
        const text = await page.locator('#status').innerText();
        assert.match(text, words);
        assert.match(text, /HTTP_403/);
        const href = await page.locator('#retry').getAttribute('href');
        assert.match(href, new RegExp('^/free-pre-write\\?lang=' + lang + '&website=https%3A%2F%2Fblocked\\.example%2F&keyword=ai\\+character\\+chat&again=1$'));
        assert.deepEqual(errors, []);
        await page.close();
      }
    }
  } finally {
    console.warn = warn;
    process.env = prev;
    if (browser) await browser.close();
    if (server) await new Promise(resolve => server.close(resolve));
    await pool.end();
    await admin.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE');
    await admin.end();
  }
});
