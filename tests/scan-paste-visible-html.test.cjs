'use strict';
// Owner 2026-12-12: "bij app.contentscale.site html plakken ... staat duplicate, dus die moet worden nagekeken met wat url
// scan toont". A normal WordPress/Yoast page pasted as HTML got "Very Limited Main Content: Only 1 words", "Duplicate /
// Nested Document" (2× html/body), "Duplicate <title> Tags" (4×), "Duplicate Footer" (3×) and "Repeated schema: ImageObject,
// ListItem". The pasted-HTML scan read scripts, SVG icons and comments as page content: one script holding
// "<html><body>…</body></html>" became the body. The URL scan reads the rendered page and never reports these.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const v = require('../src/paste-html-source.cjs');

const svg = '<svg viewBox="0 0 24 24"><title>Facebook</title><path d="M0 0"/></svg>';
const PAGE = `<!DOCTYPE html><html lang="nl"><head><title>Verzoengesprek | Ik Sta Voor Verzoening</title>
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"WebPage"},{"@type":"ImageObject"},{"@type":"BreadcrumbList","itemListElement":[{"@type":"ListItem"},{"@type":"ListItem"}]},{"@type":"Organization","logo":{"@type":"ImageObject"}}]}</script>
<script>var t="<html><body>template</body></html>";</script><style>.x{content:"<footer>"}</style><!-- <title>old</title> --></head>
<body><header><nav>menu</nav>${svg}</header><main><h1>Ik Sta Voor Verzoening</h1><p>Een verzoengesprek helpt ouders.</p>
<article><p>Aanbod</p><footer class="entry-footer">Diensten</footer></article><blockquote><p>Fijn.</p><footer>Anna</footer></blockquote></main>
<footer class="site-footer">${svg}${svg}<p>© 2026</p></footer><noscript><iframe></iframe></noscript></body></html>`;

test('the visible page leaves out scripts, styles, comments, SVG icons and noscript; JSON-LD stays readable', () => {
  const visible = v.visibleHtml(PAGE);
  assert.doesNotMatch(visible, /<script|<style|<!--|<svg|<noscript/i);
  assert.equal((visible.match(/<title[\s>]/gi) || []).length, 1);
  assert.equal((visible.match(/<html[\s>]/gi) || []).length, 1);
  assert.equal((visible.match(/<body[\s>]/gi) || []).length, 1);
  assert.match(v.bodyHtml(visible), /Een verzoengesprek helpt ouders/);
  assert.equal(v.jsonLdBlocks(PAGE).length, 1, 'JSON-LD is read from the original source');
});

test('only page footers count: footers inside an article, quote or aside are part of that content', () => {
  assert.equal(v.pageFooterCount(v.visibleHtml(PAGE)), 1);
  assert.equal(v.pageFooterCount('<body><footer>a</footer><div><footer>b</footer></div></body>'), 2, 'two page footers stay a duplicate');
});

test('repeated schema: only top-level entities of a page-level type count', () => {
  assert.deepEqual(v.duplicateSchemaTypes(v.jsonLdBlocks(PAGE)), []);
  const two = [{ '@context': 'https://schema.org', '@type': 'Article', headline: 'a' }, { '@context': 'https://schema.org', '@type': 'Article', headline: 'b' }];
  assert.deepEqual(v.duplicateSchemaTypes(two), ['Article']);
  const graph = [{ '@graph': [{ '@type': 'FAQPage' }, { '@type': ['FAQPage'] }, { '@type': 'ImageObject' }, { '@type': 'ImageObject' }] }];
  assert.deepEqual(v.duplicateSchemaTypes(graph), ['FAQPage']);
});

test('the paste scan uses the visible page and these counts', () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/index.js'), 'utf8');
  const a = src.indexOf("app.post('/api/scan/paste'"), part = src.slice(a, src.indexOf("app.post(", a + 10));
  assert.match(part, /const sourceHtml = html;\s*\n\s*const rawHtml = _pasteSource\.visibleHtml\(sourceHtml\);/);
  assert.match(part, /const bodyHtml = _pasteSource\.bodyHtml\(rawHtml\);/);
  assert.match(part, /const schemaBlocks = _pasteSource\.jsonLdBlocks\(sourceHtml\);/);
  assert.match(part, /const duplicateSchemaTypes = _pasteSource\.duplicateSchemaTypes\(schemaBlocks\);/);
  assert.match(part, /const footerCount  = _pasteSource\.pageFooterCount\(rawHtml\);/);
});
