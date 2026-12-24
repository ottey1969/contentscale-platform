'use strict';
// Owner 2026-12-10: "als ik een vraag wil onderzoeken maar geen url heb, voorwerk, kan dat niet?" The website field is now
// optional. Empty means research only: Google, the ranking pages and the AI answers, without reading any website. The
// brief is a new-page blueprint at a proposed path and says plainly what was not checked (existing pages, internal links,
// own offer). There is nothing to approve, publish or verify; Copy and Download stay.
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');

const database = process.env.PREWRITE_E2E_DATABASE_URL || '';
const disposable = /^postgres(?:ql)?:\/\/[^@]+@(?:127\.0\.0\.1|localhost)(?::\d+)?\//.test(database);
let chromium = null; try { ({ chromium } = require('playwright')); } catch {}

test('a question without a website is researched as research only', { skip: !disposable && 'Requires disposable PostgreSQL', timeout: 90000 }, async () => {
  const { randomBytes } = require('node:crypto');
  const { Pool } = require('pg');
  const { registerFreePrewrite } = require('../src/free-prewrite.cjs');
  const schema = 'free_prewrite_ro_' + randomBytes(6).toString('hex');
  const admin = new Pool({ connectionString: database });
  const pool = new Pool({ connectionString: database, options: '-c search_path=' + schema });
  const prev = { ...process.env };
  let server, browser;
  try {
    await admin.query('CREATE SCHEMA ' + schema);
    await pool.query(`CREATE TABLE prewrite_briefs (id SERIAL PRIMARY KEY, client_id INT, status TEXT, keyword TEXT, language TEXT, region TEXT,
      brief_json JSONB, published_url TEXT, created_at TIMESTAMP DEFAULT NOW(), public_site TEXT, public_access_hash TEXT UNIQUE,
      implementation_reports JSONB NOT NULL DEFAULT '[]')`);
    const calls = [];
    const app = express();
    app.use(express.json());
    app.use(express.static(require('node:path').join(__dirname, '../public')));
    registerFreePrewrite(app, pool, { dailyLimit: 20, perWeek: 0,
      discover: async () => { throw Error('research only must not read a website'); },
      generate: async context => {
        calls.push(context);
        if (context.keyword === 'broken') throw Object.assign(Error('x'), { stage: 'serp', reason: 'HTTP_502' });
        // What the generator stores for a research-only brief.
        await pool.query("UPDATE prewrite_briefs SET status='open',brief_json=$2 WHERE id=$1", [context.id, {
          keyword: context.keyword, research_only: true,
          content_decision: { recommended_treatment: 'CREATE_NEW_PAGE', closest_existing_url: 'none', reason: 'Research only.' },
          meta_package: { h1: 'AI character chat explained', seo_title: 'AI character chat', url_slug: '/ai-character-chat/' },
          opening_passage: { direct_answer: 'AI character chat lets you talk with a fictional character.' },
          definitive_outline: [{ h2: 'What is AI character chat?', purpose: 'Define it.' }],
          action_plan: [{ step: 1, action: 'Write the page.' }]
        }]);
      } });
    const post = (key, body) => request(app).post('/api/free-pre-write').set('Authorization', 'Bearer ' + key)
      .send({ keyword: 'ai character chat', email: 'a@b.example', region: 'us', language: 'en', ...body });
    const result = async key => {
      for (let i = 0; i < 50; i++) {
        const { body } = await request(app).get('/api/free-pre-write/result').set('Authorization', 'Bearer ' + key);
        if (body.status !== 'generating') return body;
        await new Promise(r => setTimeout(r, 50));
      }
      throw Error('still generating');
    };
    // A pricing page needs a website; it is refused with the field named.
    assert.equal((await post(randomBytes(32).toString('hex'), { website: '', pricingSource: 'https://x.example/prices/' }).expect(400)).body.code, 'PRICING_URL');

    const key = randomBytes(32).toString('hex');
    await post(key, { website: '' }).expect(202);
    const brief = await result(key);
    assert.equal(calls[0].researchOnly, true);
    assert.equal(calls[0].site, null);
    assert.deepEqual(calls[0].urls, []);
    assert.equal((await pool.query('SELECT public_site FROM prewrite_briefs WHERE id=$1', [calls[0].id])).rows[0].public_site, null);
    assert.equal(brief.status, 'open');
    assert.equal(brief.research_only, true);
    assert.equal(brief.website, null);
    assert.deepEqual(brief.target, { mode: 'RESEARCH', url: '/ai-character-chat/' });
    assert.match(brief.research_note, /existing pages, internal links and your own offer were not checked/);
    assert.match(brief.instructions, /^RESEARCH ONLY/);
    assert.equal(brief.growth_url, undefined);
    assert.equal(brief.failure, undefined);
    assert.ok(brief.editor_brief && typeof brief.editor_brief === 'object');
    // Nothing to approve or publish without a website.
    await request(app).post('/api/free-pre-write/publish').set('Authorization', 'Bearer ' + key).send({ report: '{}' }).expect(409);
    // A website given as null (a correction of a research-only brief) is research only too.
    const again = randomBytes(32).toString('hex');
    await post(again, { website: null, revisionOf: key, email: '' }).expect(202);
    assert.equal((await result(again)).research_only, true);
    // A research-only run that fails says why, like any other.
    const broken = randomBytes(32).toString('hex');
    await post(broken, { website: '', keyword: 'broken' }).expect(202);
    assert.deepEqual((await result(broken)).failure, { stage: 'serp', step: 2, reason: 'HTTP_502' });

    if (chromium) {
      server = app.listen(0, '127.0.0.1');
      await new Promise(resolve => server.once('listening', resolve));
      const origin = 'http://127.0.0.1:' + server.address().port;
      browser = await chromium.launch({ args: ['--no-sandbox'] });
      const page = await browser.newPage();
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.goto(origin + '/free-pre-write?lang=nl');
      assert.equal(await page.locator('[name=website]').getAttribute('required'), null, 'the website is optional');
      assert.match(await page.locator('#website-note').innerText(), /Leeg: alleen onderzoek/);
      await page.goto(origin + '/free-pre-write/r?lang=en#' + key);
      await page.locator('#brief-readable').waitFor({ state: 'visible', timeout: 10000 });
      assert.equal(await page.locator('#decision h2').innerText(), 'RESEARCH · /ai-character-chat/');
      assert.match(await page.locator('#decision').innerText(), /Research only: no website was given/);
      assert.match(await page.locator('#brief-readable').innerText(), /What is AI character chat\?/);
      // Since the writer view (AGENTS.md "What to do comes first") the copy text opens with the decision, which says research
      // only on its first line; the RESEARCH ONLY instructions for the writer follow further down.
      const editor = await page.locator('#editor').inputValue();
      assert.match(editor, /^# What to do\nResearch only \(no website\): \/ai-character-chat\//);
      assert.match(editor, /\nRESEARCH ONLY — write a new page at the proposed path/);
      assert.ok(await page.locator('#copy-brief').isVisible());
      assert.equal(await page.locator('#implementation').isVisible(), false, 'no approval or publication steps');
      assert.deepEqual(errors, []);
    }
  } finally {
    process.env = prev;
    if (browser) await browser.close();
    if (server) await new Promise(resolve => server.close(resolve));
    await pool.end();
    await admin.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE');
    await admin.end();
  }
});
