const test = require('node:test'),
  assert = require('node:assert/strict');
const { audit, register } = require('../src/cro-audit.cjs');
const request = require('supertest'),
  express = require('express');
const read = async (url) => ({
  final_url: url,
  html: url.endsWith('/')
    ? '<h1>Shop</h1><a href="/contact">Contact</a><a href="https://other.example/book">Book</a><script>gtag("config","G-12345678")</script>'
    : '<form><input required><input type=hidden required value=secret></form>',
});
test('follows internal action once, no values or scripts disclosed', async () => {
  const r = await audit('example.org', read);
  assert.equal(r.pages.length, 2);
  assert.deepEqual(r.pages[1].forms, [1]);
  assert.deepEqual(r.pages[0].tags, ['GA4']);
  assert.doesNotMatch(JSON.stringify(r), /secret|12345678/);
});
test('invalid targets never reach transport', async () => {
  for (const url of [
    'javascript:alert(1)',
    'http://localhost',
    'https://127.0.0.1',
    'https://a:b@example.org',
    'https://example.org/?token=x',
  ])
    await assert.rejects(
      audit(url, () => assert.fail()),
      /URL/,
    );
});
test('owner gate and partial coverage', async () => {
  const app = express(),
    key = 'a'.repeat(32),
    exp = String(Date.now() + 60000);
  register(app, key, async (url) => ({
    ...(await read(url)),
    truncated: true,
  }));
  await request(app).get('/owner/cro').expect(404);
  await request(app)
    .post('/api/owner/cro')
    .send({ url: 'example.org' })
    .expect(404);
  const r = await request(app)
    .post('/api/owner/cro')
    .set(
      'Cookie',
      'gf_admin=' +
        exp +
        '.' +
        require('../src/owner-session.cjs').sign(key, exp),
    )
    .send({ url: 'example.org' })
    .expect(200);
  assert.equal(r.body.pages[0].partial, true);
});
test('reports unavailable links separately and caps the sample', async () => {
  const r = await audit('example.org', async (url) => {
    if (url.endsWith('/'))
      return {
        final_url: url,
        html: [1, 2, 3, 4]
          .map((i) => '<a href="/contact/' + i + '">Contact</a>')
          .join(''),
      };
    throw Object.assign(Error(), { code: 'HTTP_404' });
  });
  assert.equal(r.failed.length, 3);
  assert.equal(r.failed[0].status, 'HTTP_404');
});
