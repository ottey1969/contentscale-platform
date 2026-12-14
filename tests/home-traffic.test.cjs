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
    setTimeout,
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

test('scan request and rendered result are distinct, bounded and consent gated', () => {
  const handlers={}, events=[];
  let allowed=true;
  const w={addEventListener(){}};
  w.top=w;
  const context={window:w, location:{pathname:'/'},navigator:{},setTimeout,
    document:{visibilityState:'visible',addEventListener:(name,fn)=>handlers[name]=fn},
    localStorage:{getItem:()=>JSON.stringify({analytics:allowed})},
    fetch:async (_,init)=>events.push(JSON.parse(init.body).event)};
  w.csConsent={get:()=>({analytics:allowed})};
  require('node:vm').runInNewContext(require('node:fs').readFileSync(require.resolve('../src/home-traffic.js'),'utf8'),context);
  assert.equal(w.csHomeScanRequest(),undefined);
  const click=()=>handlers.click({isTrusted:true,target:{closest:()=>({id:'quick-singleScanBtn'})}});
  click();
  assert.deepEqual(events,['view','scan']);
  const first=w.csHomeScanRequest();
  allowed=false;
  first();
  assert.deepEqual(events,['view','scan','requested']);
  allowed=true;
  click();
  const second=w.csHomeScanRequest();
  second();second();
  assert.deepEqual(events,['view','scan','requested','rendered']);
});

test('both scan methods on all app homes signal only after validation and rendering', () => {
  for (const locale of ['', 'nl/', 'es/']) {
    const source = require('node:fs').readFileSync(
      require('node:path').join(__dirname, '../public', locale, 'index.html'), 'utf8');
    const {instrument} = require('../scripts/home-scan-events.cjs');
    const html = instrument(source);
    assert.equal(instrument(html),html);
    const hooks = html.split('const onHomeResult = window.csHomeScanRequest?.();');
    assert.equal(hooks.length, 3);
    for (const [i, path] of ['/api/scan/paste', '/api/scan'].entries()) {
      const body = hooks[i + 1].split('onHomeResult?.();')[0];
      assert.ok(body.trim().split('\n')[0].includes("await fetch('" + path + "'"));
      assert.match(body, /!data\.success\) throw [\s\S]*displayScanResult\(data\);\s*$/);
    }
  }
});
test('owner sees separate counts per scan stage', async () => {
  const rows = ['view','scan','requested','rendered'].map((event,i) =>
    ({lang:'nl',source:'search',event,hits:10-i}));
  const html = await report({query:async()=>({rows})}, 7, true);
  assert.match(html,/Scanknop bovenaan<b>9<\/b>/);
  assert.match(html,/Scanverzoek gestart<b>8<\/b>/);
  assert.match(html,/Resultaat getoond<b>7<\/b>/);
});

test('scan ratios use combined counts and flag inconsistent measurements', async () => {
  const sample = async counts => report({query:async()=>({rows:counts.flatMap((set,i)=>
    ['view','scan','requested','rendered'].map((event,j)=>({
      event,lang:i?'nl':'en',source:'search',hits:set[j],last_day:'2026-12-14'
    })))})},7,true);
  const normal=await sample([[90,40,20,10],[10,10,5,5]]);
  assert.match(normal,/50 van 100/);
  assert.match(normal,/15 van 25/);
  assert.match(normal,/60%/);
  assert.match(normal,/2026-12-14/);
  assert.match(normal,/invoerveld/);
  const incomplete=await sample([[1,2,0,1]]);
  assert.match(incomplete,/Controleer de meting/);
  assert.doesNotMatch(incomplete,/200%|Infinity|NaN/);
  const empty=await sample([]);
  assert.doesNotMatch(empty,/0 van 0|NaN/);
});
