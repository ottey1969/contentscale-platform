'use strict';
// Owner 2026-12-29: the free tools are not shown to customers for now; their forms go to /ceo. The owner keeps access.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const { freeToolsGate } = require('../src/free-tools-gate.cjs');

function server(env = {}, owner = false) {
  const app = express();
  app.use(express.json());
  app.use(freeToolsGate({ env, isOwner: () => owner }));
  app.all('*', (req, res) => res.status(200).send('tool'));
  return new Promise(r => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
}
async function call(s, method, url, body) {
  const r = await fetch('http://127.0.0.1:' + s.address().port + url, { method, redirect: 'manual',
    headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, location: r.headers.get('location') || '', text: await r.text() };
}

test('visitors go from the tool forms to /ceo (temporary), starts are refused; everything else keeps working', async () => {
  const s = await server();
  try {
    assert.deepStrictEqual(await call(s, 'GET', '/free-pre-write').then(r => [r.status, r.location]), [302, '/ceo']);
    assert.deepStrictEqual(await call(s, 'GET', '/free-pre-write?lang=nl').then(r => [r.status, r.location]), [302, '/ceo?lang=nl']);
    assert.deepStrictEqual(await call(s, 'GET', '/free-growth/?url=https://x.nl').then(r => [r.status, r.location]), [302, '/ceo']);
    assert.strictEqual((await call(s, 'GET', '/free-pre-write?lang=xx')).location, '/ceo', 'no unknown language passed on');
    const start = await call(s, 'POST', '/api/free-pre-write', { keyword: 'x' });
    assert.strictEqual(start.status, 403);
    assert.strictEqual(JSON.parse(start.text).redirect, '/ceo');
    assert.strictEqual((await call(s, 'POST', '/api/free-growth/checks', { url: 'https://x.nl' })).status, 403);
    for (const [m, u, b] of [['GET', '/free-pre-write/r'], ['GET', '/api/free-pre-write/result'], ['GET', '/free-growth/r/abc?k=1'],
      ['GET', '/free-growth/admin'], ['GET', '/free-growth?invite=tok'], ['POST', '/api/free-growth/checks', { invite: 'tok' }],
      ['POST', '/api/free-pre-write/ai-answer', {}], ['GET', '/ceo'], ['GET', '/']])
      assert.strictEqual((await call(s, m, u, b)).status, 200, m + ' ' + u);
  } finally { s.close(); }
});

test('the owner keeps full use, and FREE_TOOLS_OPEN=1 reopens the tools', async () => {
  for (const s of [await server({}, true), await server({ FREE_TOOLS_OPEN: '1' })]) {
    try {
      assert.strictEqual((await call(s, 'GET', '/free-pre-write')).status, 200);
      assert.strictEqual((await call(s, 'POST', '/api/free-pre-write', { keyword: 'x' })).status, 200);
      assert.strictEqual((await call(s, 'GET', '/free-growth')).status, 200);
    } finally { s.close(); }
  }
});

test('the gate runs before both tools are registered', () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/index.js'), 'utf8');
  const gate = src.indexOf("app.use(require('./free-tools-gate.cjs').freeToolsGate());");
  assert.ok(gate > 0 && gate < src.indexOf("registerFreeGrowth(app,pool,{") && gate < src.indexOf("require('./free-prewrite.cjs').registerFreePrewrite(app, pool"));
  assert.ok(gate > src.indexOf("app.use(express.json({ limit: '50mb' }));"), 'after the body parser, so an invitation in the body is seen');
});
