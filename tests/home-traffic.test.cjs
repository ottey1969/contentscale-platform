const test = require('node:test'),
  assert = require('node:assert/strict'),
  express = require('express'),
  request = require('supertest');
const { register, report } = require('../src/home-traffic.cjs');
const host = 'app.contentscale.site';
test('traffic rejects unapproved data and only writes bounded categories', async () => {
  const queries = [],
    app = express();
  register(
    app,
    {
      async query(sql, args) {
        queries.push(args);
      },
    },
    'a'.repeat(32),
    true,
  );
  const send = (data, origin = 'https://' + host) =>
    request(app)
      .post('/api/home-traffic')
      .set('Host', host)
      .set('Origin', origin)
      .send(data);
  const valid = { analytics: true, source: 'search', event: 'view' };
  await send({ ...valid, analytics: false }).expect(400);
  await send({ ...valid, url: 'private' }).expect(400);
  await send(valid, 'https://other.example').expect(403);
  await send({ ...valid, event: 'email' }).expect(400);
  assert.equal(queries.length, 0);
  await send(valid).expect(204);
  assert.deepEqual(queries.at(-1), ['en', 'search', 'view']);
});
test('disabled by default with no DB access', async () => {
  const app = express();
  register(app, null, '', false);
  await request(app).post('/api/home-traffic').expect(404);
  assert.match(await report(null, 7, false), /uitgeschakeld/);
});
test('consent changes gate every event, including revocation and duplicate clicks', () => {
  const handlers = {},
    events = [];
  let prefs = null;
  const context = {
    document: {
      referrer: 'https://chatgpt.com/private',
      visibilityState: 'visible',
      addEventListener: (name, fn) => (handlers[name] = fn),
    },
    location: { pathname: '/' },
    navigator: {},
    csConsent: { get: () => prefs },
    localStorage: { getItem: () => JSON.stringify(prefs) },
    addEventListener: () => {},
    fetch: async (url, init) => {
      events.push(JSON.parse(init.body));
    },
  };
  context.window = context.top = context;
  require('node:vm').runInNewContext(
    require('node:fs').readFileSync(
      require.resolve('../src/home-traffic.js'),
      'utf8',
    ),
    { ...context, URL },
  );
  const click = (id) =>
    handlers.click({ isTrusted: true, target: { closest: () => ({ id }) } });
  click('quick-singleScanBtn');
  prefs = { analytics: false };
  handlers['cs:consent']();
  click('quick-singleScanBtn');
  assert.equal(events.length, 0);
  prefs = { analytics: true };
  handlers['cs:consent']();
  handlers['cs:consent']();
  click('quick-singleScanBtn');
  click('quick-singlePasteBtn');
  prefs = { analytics: false };
  handlers['cs:consent']();
  handlers.click({
    isTrusted: true,
    target: {
      closest: () => ({ origin: undefined, pathname: '/free-growth' }),
    },
  });
  assert.deepEqual(events, [
    { analytics: true, event: 'view', source: 'ai' },
    { analytics: true, event: 'scan', source: 'ai' },
  ]);
});
