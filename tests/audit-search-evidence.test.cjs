'use strict';
// Owner 2026-12-12: the Audit must also show Google positions and AI systems, give structure/linking advice, and accept
// pasted source code (it only did in "Test (1 page)"; a blocked site stopped the 20-page audit completely).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const se = require('../src/audit-search-evidence.cjs');

const BASE = 'https://ikstavoorverzoening.nl/';
const page = (canonical, title, extra = '') => `<!DOCTYPE html><html lang="nl"><head><title>${title}</title>${canonical ? `<link rel="canonical" href="${canonical}">` : ''}</head><body><h1>${title}</h1><p>${'Tekst over verzoening. '.repeat(10)}</p>${extra}</body></html>`;

test('several pasted pages are split and matched to their own canonical URL; no canonical = the audited URL', () => {
  const text = page('', 'Home') + '\n' + page('https://ikstavoorverzoening.nl/verzoengesprek/', 'Verzoengesprek') + '\n' +
    page('https://andere-site.nl/x', 'Vreemd') + page('https://www.ikstavoorverzoening.nl/tarieven', 'Tarieven');
  const map = se.splitPastedPages(text, BASE);
  assert.deepEqual([...map.keys()], ['https://ikstavoorverzoening.nl/', 'https://ikstavoorverzoening.nl/verzoengesprek', 'https://www.ikstavoorverzoening.nl/tarieven']);
  assert.match(map.get('https://ikstavoorverzoening.nl/verzoengesprek'), /<title>Verzoengesprek/);
  assert.equal(se.splitPastedPages('kort', BASE).size, 0);
  const withScript = page('', 'Home', '<script>var t="<html><body>x</body></html>";</script><!-- <!DOCTYPE html> -->') + page('https://ikstavoorverzoening.nl/b', 'B');
  const two = se.splitPastedPages(withScript, BASE);
  assert.deepEqual([...two.keys()], ['https://ikstavoorverzoening.nl/', 'https://ikstavoorverzoening.nl/b'], 'a script holding <html> is not a new page');
  assert.match(two.get('https://ikstavoorverzoening.nl/'), /<\/script>/);
});

test('market: country domain first, else the chosen page language', () => {
  assert.deepEqual(se.auditMarket(BASE, 'auto'), { gl: 'nl', hl: 'nl' });
  assert.deepEqual(se.auditMarket('https://example.com/', 'es'), { gl: 'es', hl: 'es' });
  assert.deepEqual(se.auditMarket('https://example.com/', 'auto'), { gl: 'us', hl: 'en' });
});

test('keywords: the entered ones (max 10), else derived from page titles without the brand', () => {
  const pages = [{ pageType: 'homepage', title: 'Ik Sta Voor Verzoening', h1: 'Ik Sta Voor Verzoening' },
    { pageType: 'supporting', title: 'Verzoengesprek voor ouders | Ik Sta Voor Verzoening', h1: 'x' },
    { pageType: 'supporting', title: 'Ik Sta Voor Verzoening - Familiebemiddeling Utrecht', h1: 'x' }];
  const derived = se.auditKeywords('', pages, { brands: ['ik sta voor verzoening'], domain: 'ikstavoorverzoening.nl' });
  assert.equal(derived.source, 'derived');
  assert.deepEqual(derived.keywords, ['verzoengesprek voor ouders', 'familiebemiddeling utrecht']);
  const entered = se.auditKeywords(Array.from({ length: 12 }, (_, i) => 'zoekwoord ' + i).join('\n'), pages, {});
  assert.equal(entered.source, 'entered');
  assert.equal(entered.keywords.length, 10);
  assert.equal(entered.over_limit, 2);
});

function fakeFetch(calls) {
  return async (url, opt) => {
    calls.push(String(url));
    if (/serper\.dev/.test(url)) {
      const q = JSON.parse(opt.body).q;
      const organic = q === 'verzoengesprek'
        ? [{ position: 1, link: 'https://concurrent.nl/a' }, { position: 2, link: 'https://www.ikstavoorverzoening.nl/verzoengesprek/' }]
        : q === 'kapot' ? null : [{ position: 1, link: 'https://concurrent.nl/a' }];
      if (!organic) return { ok: false, status: 500, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => ({ organic }) };
    }
    if (/api\.anthropic\.com/.test(url)) return { ok: true, status: 200, json: async () => ({ content: [{ type: 'text', text: 'ANSWER:\nIk Sta Voor Verzoening helpt ouders.', citations: [{ url: 'https://ikstavoorverzoening.nl/' }] }] }) };
    return { ok: false, status: 500, json: async () => ({}) };
  };
}

test('Google positions: found, not in the top 30 and a failed check are three different answers', async () => {
  const calls = [];
  const rows = await se.googlePositions({ keywords: ['verzoengesprek', 'mediation', 'kapot'], host: 'ikstavoorverzoening.nl', gl: 'nl', hl: 'nl',
    env: { SERPER_API_KEY: 'k' }, fetchImpl: fakeFetch(calls) });
  assert.equal(rows[0].status, 'FOUND'); assert.equal(rows[0].position, 2);
  assert.equal(rows[1].status, 'NOT_IN_TOP'); assert.equal(rows[1].position, null);
  assert.equal(rows[2].status, 'NOT_CHECKED'); assert.equal(rows[2].position, null);
});

test('AI answers are fetched only when nothing was pasted, only from configured systems, in the audit paste format', async () => {
  const calls = [];
  const pages = [{ pageType: 'supporting', title: 'Verzoengesprek | Ik Sta Voor Verzoening' }];
  const args = { base: BASE, domain: 'ikstavoorverzoening.nl', pages, keywordsRaw: '', pageLanguage: 'auto', brands: [], env: { SERPER_API_KEY: 'k', ANTHROPIC_API_KEY: 'a' }, fetchImpl: fakeFetch(calls) };
  const auto = await se.collect({ ...args, aiAnswersGiven: false });
  assert.equal(auto.ai.mode, 'automatic');
  assert.equal(auto.ai.question, 'verzoengesprek');
  assert.match(auto.ai.paste_text, /^=== Claude ===\nANSWER:\nIk Sta Voor Verzoening helpt ouders\.\n\nRESOURCES:\nhttps:\/\/ikstavoorverzoening\.nl\//);
  assert.ok(auto.ai.not_configured.includes('Perplexity'));
  assert.ok(!calls.some(u => /perplexity|openai/.test(u)), 'unconfigured systems are not called');
  calls.length = 0;
  const manual = await se.collect({ ...args, aiAnswersGiven: true });
  assert.equal(manual.ai.mode, 'manual');
  assert.ok(!calls.some(u => /anthropic/.test(u)), 'pasted answers win: no AI call');
});

test('the Audit uses pasted source in every mode, adds Google/AI evidence and reports pages it could not scan', () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/index.js'), 'utf8');
  const a = src.indexOf('async function _auditSiteHandler'), part = src.slice(a, src.indexOf("app.post('/api/audit-site'", a));
  assert.doesNotMatch(part, /mode==='test'&&_pageIndex===0&&typeof sourceHtml/);
  assert.match(part, /const _pastedPages = _auditSearch\.splitPastedPages\(sourceHtml, base\);/);
  assert.match(part, /const _manualHtml=_pastedPages\.get\(_auditSearch\.normUrl\(u, base\)\)\|\|'';/);
  assert.match(part, /const _homeHtml = _pastedHome \|\| \(await/, 'a pasted homepage is the page list when the site blocks the scanner');
  assert.match(part, /_auditSearch\.collect\(/);
  assert.match(part, /^async function _auditSiteHandler\(req, res\) \{\s*const _auditSearch = require\('\.\/audit-search-evidence\.cjs'\);/, 'the module is loaded inside the handler (tests run the handler on its own)');
  assert.match(part, /search_evidence: _searchEvidence,/);
  assert.match(part, /pages_not_scanned: scanFailures\.map\(/);
  const page = src.slice(src.indexOf("app.get('/audit', (req, res)"), src.indexOf("app.get('/audit', (req, res)") + 60000);
  assert.match(page, /<textarea id="auditKeywords"/);
  assert.doesNotMatch(page, /Alleen voor <strong>Test \(1 pagina\)<\/strong>/);
});
