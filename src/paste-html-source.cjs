'use strict';
// Pasted page source → what a visitor (and the URL scan, which reads the rendered page) actually sees.
// Scripts, styles, comments, <template>, <noscript> and inline SVG icons are not page content: a script that holds
// "<html><body>…</body></html>" is not a second document, an SVG <title> is not a page title, and a theme comment
// is not a canonical tag.
const SKIP_BLOCKS = /<(script|style|template|noscript|svg)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;

function visibleHtml(html) {
  return String(html || '')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(SKIP_BLOCKS, ' ');
}

// The page body. Falls back to the whole input for a fragment without <body>.
function bodyHtml(visible) {
  const s = String(visible || '');
  const open = s.search(/<body[\s>]/i);
  if (open < 0) return s;
  const start = s.indexOf('>', open) + 1;
  const end = s.search(/<\/body\s*>/i);
  return end > start ? s.slice(start, end) : s.slice(start);
}

// JSON-LD lives in <script> tags, so it is read from the original source (comments removed).
function jsonLdBlocks(html) {
  const src = String(html || '').replace(/<!--[\s\S]*?-->/g, ' ');
  const out = [];
  for (const m of src.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { out.push(JSON.parse(m[1])); } catch (_) { /* invalid JSON-LD is reported elsewhere */ }
  }
  return out;
}

// A footer inside an article, quote, aside or another footer belongs to that content (post meta, quote source).
// Only page-level footers can be "duplicate".
const NESTING = new Set(['article', 'blockquote', 'aside', 'figure', 'footer', 'li', 'td']);
function pageFooterCount(visible) {
  const stack = [];
  let count = 0;
  const re = /<(\/?)([a-z][a-z0-9-]*)\b[^>]*?(\/?)>/gi;
  const VOID = /^(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/i;
  let m;
  while ((m = re.exec(String(visible || '')))) {
    const tag = m[2].toLowerCase();
    if (m[1]) {
      const i = stack.lastIndexOf(tag);
      if (i >= 0) stack.length = i;
      continue;
    }
    if (m[3] || VOID.test(tag)) continue;
    if (tag === 'footer' && !stack.some((t) => NESTING.has(t))) count += 1;
    if (NESTING.has(tag)) stack.push(tag);
  }
  return count;
}

// Repeated schema is only a problem for page-level entities (two Articles, two FAQPages, two Organizations).
// Nested values (logo ImageObject, BreadcrumbList ListItems, authors) repeat by design in Yoast/Rank Math graphs.
const PAGE_LEVEL = new Set([
  'Article', 'NewsArticle', 'BlogPosting', 'TechArticle', 'FAQPage', 'QAPage', 'HowTo', 'WebPage', 'AboutPage',
  'ContactPage', 'CollectionPage', 'ItemPage', 'ProfilePage', 'WebSite', 'Organization', 'LocalBusiness',
  'Corporation', 'BreadcrumbList', 'Product', 'Recipe', 'Event', 'Course', 'SoftwareApplication', 'Service',
]);
function topLevelEntities(blocks) {
  const out = [];
  const add = (node) => {
    if (Array.isArray(node)) { node.forEach(add); return; }
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node['@graph'])) { node['@graph'].forEach(add); return; }
    out.push(node);
  };
  (blocks || []).forEach(add);
  return out;
}
function duplicateSchemaTypes(blocks) {
  const counts = {};
  for (const e of topLevelEntities(blocks)) {
    const types = [].concat(e['@type'] || []).filter((t) => typeof t === 'string' && PAGE_LEVEL.has(t));
    for (const t of new Set(types)) counts[t] = (counts[t] || 0) + 1;
  }
  return Object.keys(counts).filter((t) => counts[t] > 1);
}

module.exports = { visibleHtml, bodyHtml, jsonLdBlocks, pageFooterCount, duplicateSchemaTypes, topLevelEntities };
