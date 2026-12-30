'use strict';
// Owner 2026-12-11: "prewrite brief heeft 15 briefs, maar als owner kan ik ze niet vinden, link om te openen en daarvoor
// de onderzochte seed keyword is handig in owner". Only a hash of each brief's private key is stored, so the owner had no
// way back to a brief. /owner/pre-write lists every public brief with its seed keyword and an Open link that works for the
// owner session only (read-only, by id). Without the session everything answers 404 or asks to sign in.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const express = require('express');
const request = require('supertest');
const KEY = 'owner-briefs-secret-0123456789ab';
process.env.GROWTH_FREE_ADMIN_KEY = KEY;
const { sign } = require('../src/owner-session.cjs');
const { registerFreePrewrite } = require('../src/free-prewrite.cjs');
const { AREAS } = require('../src/owner-overview.cjs');
let chromium = null; try { ({ chromium } = require('playwright')); } catch {}
const cookie = (exp = Date.now() + 3600000) => 'gf_admin=' + exp + '.' + sign(KEY, String(exp));

const ROWS = [
  { id: 7, created_at: new Date('2026-12-10T14:00:00Z'), keyword: 'What is the best adult AI chat platform?', language: 'en', region: 'us',
    public_site: null, status: 'failed', published_url: null },
  { id: 6, created_at: new Date('2026-12-09T09:30:00Z'), keyword: 'seo check <b>', language: 'nl', region: 'nl',
    public_site: 'https://nl.contentscale.site/', status: 'open', published_url: null },
  { id: 5, created_at: new Date('2026-12-08T08:00:00Z'), keyword: 'Adult AI Chat: Roleplay AI Platforms', language: 'en', region: 'us',
    public_site: null, status: 'open', published_url: null }
];
const RESULT_ROW = { id: 7, status: 'failed', keyword: ROWS[0].keyword, language: 'en', region: 'us', public_site: null,
  brief_json: { failure: { stage: 'serp', reason: 'NO_GOOGLE_RESULTS' } }, published_url: null, created_at: ROWS[0].created_at };
const seen = [];
const pool = { query: async (sql, params = []) => {
  seen.push([sql, params]);
  if (/FROM prewrite_briefs/.test(sql) && /ORDER BY created_at DESC/.test(sql)) return { rows: ROWS };
  if (/^\s*DELETE FROM prewrite_briefs/.test(sql)) return { rows: [], rowCount: params[0] === 7 ? 1 : 0 };
  if (/FROM prewrite_briefs/.test(sql) && /WHERE id=\$1/.test(sql) && /public_access_hash IS NOT NULL/.test(sql)) return { rows: params[0] === 7 ? [RESULT_ROW] : [] };
  if (/FROM prewrite_briefs WHERE client_id IS NULL AND public_access_hash=\$1/.test(sql)) return {rows:[RESULT_ROW]};
  return { rows: [] };
} };
function app() {
  const a = express(); a.use(express.json()); a.use(express.static(path.join(__dirname, '..', 'public')));
  registerFreePrewrite(a, pool); return a;
}

test('without the owner session: no list, no brief by id', async () => {
  const a = app();
  await request(a).get('/api/free-pre-write/owner/briefs').expect(404);
  await request(a).get('/api/free-pre-write/owner/briefs').set('Cookie', 'gf_admin=' + (Date.now() + 3600000) + '.forged').expect(404);
  await request(a).get('/api/free-pre-write/result?owner_id=7').expect(404);
  const page = await request(a).get('/owner/pre-write').expect(200);
  assert.match(page.text, /href="\/owner"/);
  assert.doesNotMatch(page.text, /adult AI chat/);
  assert.equal(page.headers['cache-control'], 'no-store');
  assert.match(page.headers['x-robots-tag'], /noindex/);
});

test('owner: every brief with its seed keyword, website, status and an Open link', async () => {
  const a = app();
  const list = (await request(a).get('/api/free-pre-write/owner/briefs').set('Cookie', cookie()).expect(200)).body;
  assert.equal(list.briefs.length, 3);
  assert.deepEqual(list.briefs[0], { id: 7, created_at: '2026-12-10T14:00:00.000Z', keyword: ROWS[0].keyword, language: 'en', region: 'us',
    website: null, status: 'failed', status_label: 'Failed', state: 'failed', published_url: null, open_url: '/free-pre-write/r?lang=en&owner_id=7' });
  // Owner 2026-12-11: "waarom op open en sommigen op finished". The raw status said "open" for a finished research brief.
  assert.deepEqual(list.briefs.map(b => [b.id, b.status_label]), [[7, 'Failed'], [6, 'Ready to approve'], [5, 'Done']]);
  const page = (await request(a).get('/owner/pre-write').set('Cookie', cookie()).expect(200)).text;
  assert.match(page, /What is the best adult AI chat platform\?/);
  assert.match(page, /seo check &lt;b&gt;/);
  assert.match(page, /Research only/);
  assert.match(page, /<span class="st st-done"[^>]*>Done<\/span>/);
  assert.match(page, /<span class="st st-ready"[^>]*>Ready to approve<\/span>/);
  assert.match(page, /<span class="st st-failed"[^>]*>Failed<\/span>/);
  assert.doesNotMatch(page, />open<\/span>/);
  assert.match(page, /https:\/\/nl\.contentscale\.site\//);
  assert.match(page, /href="\/free-pre-write\/r\?lang=en&amp;owner_id=7"/);
  assert.match(page, /href="\/free-pre-write\/r\?lang=nl&amp;owner_id=6"/);
});

test('owner: the brief opens by id, read-only; other ids and non-numbers are not found', async () => {
  const a = app();
  const brief = (await request(a).get('/api/free-pre-write/result?owner_id=7').set('Cookie', cookie()).expect(200)).body;
  assert.equal(brief.keyword, ROWS[0].keyword);
  assert.equal(brief.research_only, true);
  assert.equal(brief.owner_view, true);
  await request(a).get('/api/free-pre-write/result?owner_id=8').set('Cookie', cookie()).expect(404);
  await request(a).get('/api/free-pre-write/result?owner_id=7%20OR%201=1').set('Cookie', cookie()).expect(404);
  // Actions stay key-only: the owner id never approves, saves or publishes.
  await request(a).post('/api/free-pre-write/approve?owner_id=7').set('Cookie', cookie()).send({}).expect(res => assert.ok(res.status >= 400));
});

test('the owner overview links to the brief list', () => {
  const area = AREAS.find(x => x.url === '/owner/pre-write');
  assert.ok(area, 'card');
  assert.equal(area.name, 'Pre-Write briefs');
});

test('the result page opens an owner link and hides the actions', { skip: !chromium && 'Playwright not installed', timeout: 60000 }, async () => {
  const srv = app().listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const asked = [];
    await page.route('**/api/free-pre-write/result**', r => { asked.push(r.request().url()); r.fulfill({ contentType: 'application/json', body: JSON.stringify({
      success: true, owner_view: true, status: 'failed', research_only: true, website: null, keyword: 'adult ai chat', failure: { stage: 'serp', step: 2, reason: 'NO_GOOGLE_RESULTS' } }) }); });
    await page.goto(base + '/free-pre-write/r?lang=en&owner_id=7');
    await page.locator('#status').filter({ hasText: 'NO_GOOGLE_RESULTS' }).waitFor();
    assert.ok(asked.some(u => u.includes('/result?owner_id=7')), asked.join());
    assert.equal(await page.locator('#retry').count(), 0, 'no Start again: the owner did not send this form');
    // A made brief with a website: the brief is readable, the actions are hidden, nothing else is asked.
    const page2 = await browser.newPage();
    const asked2 = [];
    await page2.route('**/api/free-pre-write/**', r => { asked2.push(r.request().url()); r.fulfill({ contentType: 'application/json', body: JSON.stringify({
      success: true, owner_view: true, status: 'open', website: 'https://site.example/', keyword: 'seo check',
      target: { mode: 'CREATE', url: 'https://site.example/seo-check/' }, brief: { seed: 'seo check' }, editor_brief: {}, instructions: 'Write it.' }) }); });
    const errors = []; page2.on('pageerror', e => errors.push(String(e)));
    await page2.goto(base + '/free-pre-write/r?lang=en&owner_id=6');
    await page2.locator('#research').filter({ hasText: 'seo check' }).waitFor({ state: 'attached' });
    await page2.waitForTimeout(500);
    assert.deepEqual(errors, []);
    assert.ok(asked2.filter(u => !u.includes('/ai-answer/engines')).every(u => u.includes('/result?owner_id=6')), asked2.join());
    assert.equal(await page2.locator('#implementation').isVisible(), false);
    assert.equal(await page2.locator('#intent-adjust').isVisible(), false);
  } finally { await browser.close(); srv.close(); }
});

// Owner 2026-12-11: "it is completed en mogelijkheid te deleten". The page script had a fixed ?v= version, so browsers kept
// the old script (without owner links) and showed "Research could not be completed". The version is now the file's hash.
test('the page loads its scripts with a version that follows the file content', async () => {
  const crypto = require('node:crypto'), fs = require('node:fs');
  const page = (await request(app()).get('/free-pre-write/r?lang=en')).text;
  for (const file of ['free-prewrite.js', 'prewrite-ai-answer-research.js']) {
    const v = crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname, '..', 'public', file))).digest('hex').slice(0, 12);
    assert.ok(page.includes(`<script src="/${file}?v=${v}" defer>`), file);
  }
});

test('owner can delete a brief; nobody else can, and only public briefs', async () => {
  const a = app();
  seen.length = 0;
  await request(a).post('/api/free-pre-write/owner/briefs/7/delete').expect(404);
  assert.ok(!seen.some(([sql]) => /DELETE/.test(sql)), 'no delete without the owner session');
  await request(a).post('/api/free-pre-write/owner/briefs/7/delete').set('Cookie', cookie()).expect(200, { success: true });
  const del = seen.find(([sql]) => /^\s*DELETE FROM prewrite_briefs/.test(sql));
  assert.match(del[0], /WHERE id=\$1 AND client_id IS NULL AND public_access_hash IS NOT NULL/);
  assert.deepEqual(del[1], [7]);
  assert.ok(seen.some(([sql, p]) => /DELETE FROM free_prewrite_progress WHERE brief_id=\$1/.test(sql) && p[0] === 7), 'progress removed too');
  await request(a).post('/api/free-pre-write/owner/briefs/8/delete').set('Cookie', cookie()).expect(404);
  await request(a).post('/api/free-pre-write/owner/briefs/x/delete').set('Cookie', cookie()).expect(404);
  const page = (await request(a).get('/owner/pre-write').set('Cookie', cookie())).text;
  assert.match(page, /<button class="del" data-delete="7" data-keyword="What is the best adult AI chat platform\?">Delete<\/button>/);
  assert.match(page, /confirm\(/);
  const js = page.match(/<script>([\s\S]*?)<\/script>/)[1]; assert.doesNotThrow(() => new Function(js));
});

test('only authenticated owner sees a fixed editorial diagnosis on a private report',async()=>{
  const a=express();
  const row={...RESULT_ROW,status:'open',language:'nl',brief_json:{keyword:'voorbeeld',editorial_status:'review_needed',
    generation_usage:{cost_guard:{skipped_calls:[{label:'quality_editor',reason:'PRIVATE'}]}}}};
  registerFreePrewrite(a,{query:async sql=>({rows:/FROM prewrite_briefs/.test(sql)?[row]:[]})});
  const read=()=>request(a).get('/api/free-pre-write/result').set('Authorization','Bearer '+'a'.repeat(64));
  const visitor=(await read().expect(200)).body;
  assert.equal(visitor.editorial_note,undefined);
  assert.doesNotMatch(JSON.stringify(visitor),/PRIVATE|generation_usage|interne limiet/);
  const owner=(await read().set('Cookie',cookie()).expect(200)).body;
  assert.match(owner.editorial_note,/interne limiet/);
  assert.doesNotMatch(JSON.stringify(owner),/PRIVATE|generation_usage/);
});

test('owner sees incomplete lists on research and website briefs',async()=>{
 const a=express();
 registerFreePrewrite(a,{query:async()=>({rows:ROWS.slice(1).map(row=>({...row,list_check:{missing:[1,3]}}))})});
 const {body}=await request(a).get('/api/free-pre-write/owner/briefs').set('Cookie',cookie()).expect(200);
 assert.deepEqual(body.briefs.map(row=>row.state),['not-passed','not-passed']);
});

test('owner-only result diagnostics show call sequence and budget skips, never raw prompts or captured pages', async () => {
  const original=RESULT_ROW.brief_json;
  RESULT_ROW.brief_json={...original,generation_usage:{
    calls:[{label:'part1_decision_strategy',input_tokens:123,model:'private-model',prompt:'PRIVATE_PROMPT'}],
    cost_guard:{max_calls:10,skipped_calls:[{label:'list_retry',reason:'editorial_reserve',after_calls:8}]},
    snapshot:{pages:[{url:'https://example.org',text:'PRIVATE_CAPTURED_PAGE'}]}
  }};
  try {
    const a=app(),response=(await request(a).get('/api/free-pre-write/result?owner_id=7').set('Cookie',cookie()).expect(200)).body;
    assert.deepEqual(response.owner_diagnostics.calls,['part1_decision_strategy']);
    assert.deepEqual(response.owner_diagnostics.skipped,[{label:'list_retry',reason:'editorial_reserve',after_calls:8}]);
    assert.doesNotMatch(JSON.stringify(response),/PRIVATE_PROMPT|PRIVATE_CAPTURED_PAGE|private-model|generation_usage/);
    const customer=(await request(a).get('/api/free-pre-write/result?owner_id=7')
      .set('Authorization','Bearer '+'a'.repeat(64)).expect(200)).body;
    assert.equal(customer.owner_diagnostics,undefined);
    assert.doesNotMatch(JSON.stringify(customer),/PRIVATE_PROMPT|PRIVATE_CAPTURED_PAGE|private-model|generation_usage/);

    await request(a).get('/api/free-pre-write/result?owner_id=7').expect(404);
  } finally {RESULT_ROW.brief_json=original;}
});

test('live brief 215: editorial rejection prevents the owner dashboard reporting ready even when list and quality gates are complete',async()=>{
 const a=express();
 registerFreePrewrite(a,{query:async(sql)=>{
   assert.match(sql,/brief_json->>'editorial_status'.*AS editorial_status/);
   return {rows:[...ROWS.slice(1).map(row=>({...row,list_check:{missing:[]},editorial_status:'review_needed'})),
     {...ROWS[1],id:8,editorial_status:'checked'}, {...ROWS[2],id:9,editorial_status:'revised'}]};
 }});
 const {body}=await request(a).get('/api/free-pre-write/owner/briefs').set('Cookie',cookie()).expect(200);
 assert.deepEqual(body.briefs.map(row=>row.state),['not-passed','not-passed','ready','done']);
});
