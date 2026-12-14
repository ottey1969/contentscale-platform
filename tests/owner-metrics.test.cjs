const test = require('node:test'),
  assert = require('node:assert/strict');
const request = require('supertest'),
  express = require('express');
const { registerOwnerOverview } = require('../src/owner-overview.cjs');
const key = 'a'.repeat(32),
  exp = String(Date.now() + 60000);
const cookie =
  'gf_admin=' + exp + '.' + require('../src/owner-session.cjs').sign(key, exp);
test('owner metrics gate, bounded window and unavailable sources', async () => {
  const app = express();
  let calls = 0;
  registerOwnerOverview(
    app,
    {
      async query(sql, args) {
        calls++;
        assert.match(sql, /^SELECT COUNT/);
        assert.equal(args[0], 30);
        if (sql.includes('rank_free_accounts')) throw Error('private');
        return { rows: [{ total: 8, m0: 4, m1: 3, m2: 1, email: 'private' }] };
      },
    },
    { adminKey: key },
  );
  const path = '/owner/metrics';
  await request(app).get(path).expect(404);
  await request(app)
    .get(path + '?days=0')
    .set('Cookie', cookie)
    .expect(400);
  assert.equal(calls, 0);
  const r = await request(app)
    .get(path + '?days=30')
    .set('Cookie', cookie)
    .expect(200);
  assert.equal(calls, 5);
  assert.match(r.text, /75%/);
  assert.match(r.text, /href="\?days=30" aria-current="page"/);
  assert.match(r.text, /prefers-reduced-motion/);
  const nonce = r.text.match(/<script nonce="([^"]+)">/)[1];
  assert.ok(r.headers['content-security-policy'].includes("script-src 'nonce-"+nonce+"'"));
  assert.match(r.text, /Niet beschikbaar/);
  assert.doesNotMatch(r.text, /private/);
  assert.match(r.headers['cache-control'], /no-store/);
});
