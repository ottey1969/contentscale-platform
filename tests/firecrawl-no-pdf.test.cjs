'use strict';
// Owner 2026-12-18: the Firecrawl dashboard showed 368 credits for 5 successful jobs (±74 per job; a page is 1 credit).
// Firecrawl bills PDF parsing per PDF page. The normal reader refuses a PDF as NOT_HTML, and the fallback then sent it to
// Firecrawl, which parsed every page. A document is never a page to pay for: it does not go to Firecrawl, and a PDF that
// cannot be recognised by its address is requested unparsed, so it costs 1 credit, not one per page.
const test = require('node:test'), assert = require('node:assert/strict');
const { firecrawlUrlDecision } = require('../src/firecrawl-url-policy.cjs');
const { createFirecrawlManager } = require('../src/firecrawl-manager.cjs');
const { createFreeGrowthFirecrawlReader, createFallbackReader } = require('../src/growth-free-firecrawl-reader.cjs');

test('document addresses never go to Firecrawl', () => {
  for (const u of ['https://www.cabo-verde.example/guide/mindelo.pdf', 'https://x.example/a.PDF?download=1', 'https://x.example/b.docx', 'https://x.example/c.pptx', 'https://x.example/d.xlsx', 'https://x.example/e.doc'])
    assert.equal(firecrawlUrlDecision(u).skip, 'DOCUMENT', u);
  assert.equal(firecrawlUrlDecision('https://x.example/pdf-guide/').skip, null, 'a page about PDFs is a page');
  assert.equal(firecrawlUrlDecision('https://x.example/things-to-do.html').skip, null);
});

const env = { FIRECRAWL_API_KEY: 'fc-test', FREE_GROWTH_FIRECRAWL_ENABLED: 'true' };
const page = '<html><body>' + '<p>real readable content</p>'.repeat(60) + '</body></html>';
function spy() {
  const calls = [];
  return { calls, fetchImpl: async (url, init) => { calls.push(JSON.parse(init.body)); return { ok: true, json: async () => ({ success: true, data: { html: page, metadata: { sourceURL: JSON.parse(init.body).url } } }) }; } };
}
const manager = () => createFirecrawlManager({ fetchImpl: async () => ({ ok: false, status: 500, json: async () => ({}) }) });
const lookup = async () => [{ address: '93.184.216.34' }];

test('a file the normal reader refused as not HTML is not sent to Firecrawl', async () => {
  const s = spy();
  const notHtml = async () => { throw Object.assign(Error('NOT_HTML'), { code: 'NOT_HTML' }); };
  const r = createFallbackReader({ env, original: notHtml, fetchImpl: s.fetchImpl, lookup, manager: manager() });
  await assert.rejects(r('https://www.example.com/download?id=7'), e => e.code === 'NOT_HTML');
  assert.equal(s.calls.length, 0, 'not one Firecrawl request');
  assert.equal(r.stats.attempted, 0);
});

test('every Firecrawl request asks for no PDF parsing, so an unrecognised PDF costs 1 credit', async () => {
  const s = spy();
  const r = createFreeGrowthFirecrawlReader({ env, lookup, original: async u => ({ status: 200, html: '<html><body>tiny</body></html>', final_url: u }), fetchImpl: s.fetchImpl, manager: manager() });
  await r.reader('https://shop.example/a/');
  assert.equal(s.calls.length, 1);
  assert.deepEqual(s.calls[0].parsers, [], 'parsers: [] (unparsed PDF is billed 1 credit up to 10 MB)');
  assert.deepEqual(s.calls[0].formats, ['html']);
  const pdf = createFreeGrowthFirecrawlReader({ env, lookup, original: async u => ({ status: 200, html: '', final_url: u }), fetchImpl: s.fetchImpl, manager: manager() });
  await pdf.reader('https://x.example/guide.pdf');
  assert.equal(s.calls.length, 1, 'a .pdf address is skipped before any request');
});

// Owner 2026-12-25: "wat about Firecrawl" — the lab's normal reader got a Google Search Central blog post only cut at its
// limit, and Firecrawl was never asked (it only stepped in on a 5xx or a thin page). A caller can ask for Firecrawl when
// the normal page is cut; by default nothing changes.
test('a page cut at the limit goes to Firecrawl only when the caller asks for it', async () => {
  const cut = async u => ({ status: 200, html: page, final_url: u, truncated: true });
  const s1 = spy();
  const plain = createFallbackReader({ env, original: cut, fetchImpl: s1.fetchImpl, lookup, manager: manager() });
  const a = await plain('https://developers.google.com/search/blog/2026/12/the-ai-search-conversation');
  assert.equal(s1.calls.length, 0, 'default: the cut page is returned, no Firecrawl');
  assert.equal(a.truncated, true);
  const s2 = spy();
  const lab = createFallbackReader({ env, original: cut, fetchImpl: s2.fetchImpl, lookup, manager: manager(), whenTruncated: true });
  const b = await lab('https://developers.google.com/search/blog/2026/12/the-ai-search-conversation');
  assert.equal(s2.calls.length, 1, 'one Firecrawl request');
  assert.ok(!b.truncated, 'the whole readable page');
  assert.deepEqual(lab.stats.reasons, ['TRUNCATED']);
});
