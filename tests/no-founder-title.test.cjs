'use strict';
// Owner rule: Ottmar J.G. Francisca is not a founder. Public pages must not call him
// "Founder" (visible text, alt text or schema). Other people's titles stay untouched.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', 'public');
function htmlFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return htmlFiles(p);
    return e.name.endsWith('.html') ? [p] : [];
  });
}

const ABOUT_OTTMAR = /(ottmar|francisca|contentscale)[^<>\n]{0,80}\bfounder\b|\bfounder\b[^<>\n]{0,80}(ottmar|francisca|contentscale)|"founder"\s*:\s*\{\s*"@type"\s*:\s*"Person"\s*,\s*"name"\s*:\s*"Ottmar|"jobTitle"\s*:\s*"Founder/i;

test('public pages never present Ottmar as Founder', () => {
  const hits = [];
  for (const file of htmlFiles(ROOT)) {
    const src = fs.readFileSync(file, 'utf8').replace(/<!--[\s\S]*?-->/g, '');
    src.split('\n').forEach((line, i) => {
      if (ABOUT_OTTMAR.test(line)) hits.push(`${path.relative(ROOT, file)}:${i + 1}`);
    });
    // multi-line schema block: "founder": { "@type": "Person", "name": "Ottmar ..." }
    if (/"founder"\s*:\s*\{\s*"@type"\s*:\s*"Person"\s*,\s*"name"\s*:\s*"Ottmar/i.test(src)) hits.push(`${path.relative(ROOT, file)}: schema founder`);
  }
  assert.deepStrictEqual(hits, []);
});

test('the scanner page has no founder badge for Ottmar', () => {
  const src = fs.readFileSync(path.join(ROOT, 'unified-scan-page.html'), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  assert.doesNotMatch(src, /Verified Founder/);
  assert.doesNotMatch(src, /badge:\s*'FOUNDER'/);
});

test('client founders and quoted experts keep their own title', () => {
  const story = fs.readFileSync(path.join(ROOT, 'blog', 'top-seo-agency-success-story.html'), 'utf8');
  assert.match(story, /Founder, DutchSEO \(anonymised\)/);
});
