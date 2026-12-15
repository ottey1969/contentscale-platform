'use strict';
// Owner 2026-12-15: rating question in the free-review emails. 👍 goes to Google,
// 👎 opens a private feedback form that mails Ottmar — but Google's policy forbids
// review gating, so the Google link must stay available to EVERY reader.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const express = require('express');
const rr = require('../src/review-request.cjs');

const GOOGLE = 'https://g.page/r/Cbo8U0czFI9HEBM/review';

test('the email block offers both votes and always shows the Google link', () => {
  const html = rr.ratingBlockHtml({ ref: 'abc123', language: 'en' });
  assert.match(html, /How would you rate this free review\?/);
  assert.ok(html.includes('https://app.contentscale.site/rate/abc123?v=up&amp;lang=en'));
  assert.ok(html.includes('https://app.contentscale.site/rate/abc123?v=down&amp;lang=en'));
  assert.ok(html.includes(GOOGLE), 'Google link visible to every reader, not only to 👍');
  assert.match(rr.ratingBlockHtml({ ref: 'x', language: 'nl' }), /Hoe beoordeel je deze gratis review\?/);
  assert.match(rr.ratingBlockHtml({ ref: 'x', language: 'es' }), /¿Cómo valoras esta revisión gratuita\?/);
});

test('an unsafe ref falls back to "manual" instead of reaching the URL', () => {
  assert.strictEqual(rr.cleanRef('../../etc"><script>'), 'manual');
  assert.strictEqual(rr.cleanRef('a1b2-c3_d4'), 'a1b2-c3_d4');
});

test('the 👎 page has the private form AND an equal Google review button (no review gating)', () => {
  const html = rr.feedbackPageHtml({ ref: 'abc', language: 'en' });
  assert.match(html, /<form id="fb"/);
  assert.match(html, /<a class="cs-google" href="https:\/\/g\.page\/r\/Cbo8U0czFI9HEBM\/review"/);
  assert.match(html, /Leave a public review on Google/);
  assert.match(html, /noindex,nofollow/);
});

async function server(deps) {
  const app = express(); app.use(express.json()); rr.register(app, deps);
  return new Promise(r => { const s = app.listen(0, () => r(s)); });
}

test('GET /rate/:ref?v=up redirects to Google; v=down shows the page with Google too', async () => {
  const saved = [], pool = { query: async (sql, p) => { if (/INSERT/.test(sql)) saved.push(p); return { rows: [] }; } };
  const s = await server({ pool, env: {} }); const base = 'http://127.0.0.1:' + s.address().port;
  try {
    const up = await fetch(base + '/rate/tok1?v=up&lang=en', { redirect: 'manual' });
    assert.strictEqual(up.status, 302);
    assert.strictEqual(up.headers.get('location'), GOOGLE);
    const down = await fetch(base + '/rate/tok1?v=down&lang=nl');
    const html = await down.text();
    assert.strictEqual(down.status, 200);
    assert.match(html, /Laat een openbare review achter op Google/);
    assert.ok(html.includes(GOOGLE));
    await new Promise(r => setTimeout(r, 20));
    assert.deepStrictEqual(saved.map(p => [p[0], p[1]]), [['tok1', 'up'], ['tok1', 'down']]);
  } finally { s.close(); }
});

test('GOOGLE_REVIEW_URL env overrides the default link', async () => {
  const s = await server({ env: { GOOGLE_REVIEW_URL: 'https://g.page/r/OTHER/review' } });
  try {
    const up = await fetch('http://127.0.0.1:' + s.address().port + '/rate/t?v=up', { redirect: 'manual' });
    assert.strictEqual(up.headers.get('location'), 'https://g.page/r/OTHER/review');
  } finally { s.close(); }
});

test('private feedback is mailed to the owner, escaped, with the reply address', async () => {
  const sent = []; const s = await server({ env: {}, notify: async m => { sent.push(m); } });
  const url = 'http://127.0.0.1:' + s.address().port + '/api/rate/tok9/feedback';
  try {
    const bad = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: ' ' }) });
    assert.strictEqual(bad.status, 400);
    const ok = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: 'Missing <b>prices</b>', email: 'a@b.co', lang: 'nl' }) });
    assert.strictEqual(ok.status, 200);
    assert.strictEqual(sent.length, 1);
    assert.match(sent[0].subject, /tok9/);
    assert.ok(sent[0].html.includes('Missing &lt;b&gt;prices&lt;/b&gt;'));
    assert.strictEqual(sent[0].replyTo, 'a@b.co');
  } finally { s.close(); }
});

test('index.js wires the routes, the Quick Scan completion email and the CEO Report page', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'index.js'), 'utf8');
  assert.match(src, /require\('\.\/review-request\.cjs'\)\.register\(app,/);
  const completion = src.slice(src.indexOf('async function _pqsMaybeSendCompletion'), src.indexOf('const _pqsIpLog=new Map()'));
  assert.match(completion, /_reviewRequest\.ratingBlockHtml\(\{ref:row\.token/);
  assert.match(src, /_reviewRequest\.ratingBlockHtml\(\{ref:token,language\}\)\+'<\/div><\/body>'/);
});
