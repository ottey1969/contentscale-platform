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
test('expanded sample follows nested service pages and separates external sign-up', async () => {
  const r = await audit(
    'example.org/en/',
    async (url) => ({
      final_url: url,
      html:
        '<a href="https://facebook.com/example">Facebook</a><a href="https://join.example.org/">Sign up</a><a href="/en/logout">Logout</a>' +
        (url.endsWith('/en/')
          ? '<a href="/en/services">Services</a>'
          : url.endsWith('services')
            ? Array.from(
                { length: 30 },
                (_, i) => '<a href="/en/product/' + i + '">Product</a>',
              ).join('')
            : ''),
    }),
    10,
  );
  assert.equal(r.pages.length, 10);
  assert.equal(r.pages[0].actions.length, 1);
  assert.equal(r.pages[0].actions[0].internal, false);
  assert.ok(
    r.pages.every(
      (p) =>
        p.url.startsWith('https://example.org/en/') &&
        !p.url.includes('logout'),
    ),
  );
  assert.equal(r.remaining, 22);
});

test('report counts unique destinations including one external handoff across languages', async () => {
  const result = await audit(
    'example.org',
    async (url) => ({
      final_url: url,
      html: '<a href="/contact">Contact</a><a href="https://join.example.org/">Sign up</a>',
    }),
    20,
  );
  const html = require('fs').readFileSync(
    require.resolve('../src/cro-audit.html'),
    'utf8',
  );
  const script = html.split('<script>')[1].split('</script>')[0];
  for (const selectedIndex of [0, 1, 2]) {
    const nodes = {};
    const createElement = (tag) => ({
      tag,
      children: [],
      append(el) {
        this.children.push(el);
      },
      replaceChildren() {
        this.children = [];
      },
      classList: { toggle() {} },
    });
    const getElementById = (id) => (nodes[id] ??= createElement());
    nodes.lang = { value: ['NL', 'EN', 'ES'][selectedIndex], selectedIndex };
    const document = {
      createElement,
      getElementById,
      documentElement: {},
      querySelector: getElementById,
    };
    require('vm').runInNewContext(script + ';data=result;render()', {
      document,
      URL,
      result: { ...result, omit: [] },
    });
    assert.deepEqual(
      nodes.summary.children[0].children.map(
        (el) => el.children[0].textContent,
      ),
      [2, 2, 0, 0],
    );
    const flatten = (el) => [el, ...el.children.flatMap(flatten)];
    const all = flatten(nodes.report);
    assert.equal(all.filter((el) => el.tag === 'table').length, 6);
    assert.equal(all.filter((el) => el.tag === 'thead').length, 6);
    const evidence = all.filter((el) =>
      String(el.textContent).includes('join.example.org'),
    );
    assert.equal(evidence.length, 1);
  }
});
