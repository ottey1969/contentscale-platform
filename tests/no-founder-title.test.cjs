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

// Owner 2026-12-26: Amsterdam is not his place of residence (he works remotely); the City of Amsterdam
// is correct as his former employer and stays.
test('public pages do not present Amsterdam as where he lives or works from', () => {
  const RES = /based in Amsterdam|built in Amsterdam|Made in Amsterdam|consultant in Amsterdam|Ottmar J\.?G\.? Francisca · Amsterdam|"addressLocality":\s*"Amsterdam"/i;
  const hits = [];
  for (const file of [...htmlFiles(ROOT), path.join(ROOT, 'index.js')]) {
    fs.readFileSync(file, 'utf8').split('\n').forEach((l, i) => { if (RES.test(l)) hits.push(path.relative(ROOT, file) + ':' + (i + 1)); });
  }
  assert.deepStrictEqual(hits, []);
  const home = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(home, /public safety for Dutch municipalities, including the City of Amsterdam, I bring/);
});

test('the phone assistant never introduces him as founder', () => {
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8'), /founder of ContentScale/i);
});

test('the example placeholder carries no personal certificate number', () => {
  const js = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
  assert.doesNotMatch(js, /Burger Service \d/);
});

test('author bios speak in first person, without banned claims', () => {
  const files = ['blog/blog-template.html', 'blog/contentscale-platform-2026.html', 'blog/eeat-ai-priority.html',
    'blog/top-seo-agency-success-story.html', 'index.html', 'es/index.html', 'nl/index.html', 'unified-scan-page.html'];
  for (const f of files) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.doesNotMatch(src, /Francisca(<\/strong>)? is (the creator|an independent)/, f);
    assert.doesNotMatch(src, /\bhe brings\b/, f);
    assert.doesNotMatch(src, /\bHe created the (<strong[^>]*>)?GRAAF/, f);
    assert.match(src, /\bI bring\b/, f);
  }
  const scan = fs.readFileSync(path.join(ROOT, 'unified-scan-page.html'), 'utf8');
  assert.doesNotMatch(scan, /78% traffic recovery rate/);
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8'), /Current role: Founder/);
});

test('client founders and quoted experts keep their own title', () => {
  const story = fs.readFileSync(path.join(ROOT, 'blog', 'top-seo-agency-success-story.html'), 'utf8');
  assert.match(story, /Founder, DutchSEO \(anonymised\)/);
});
