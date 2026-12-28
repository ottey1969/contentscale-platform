'use strict';
// Owner 2026-12-13: a Pre-Write Brief Intelligence page like /audit-process/en-us, about what the code does, offering the
// free research. Four languages, indexable, the free tool as the main action, no invented numbers or prices.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const page = require('../src/prewrite-process-page.cjs');
const audit = require('../src/audit-process-page.cjs');

const LANGS = ['nl', 'en-gb', 'en-us', 'es'];

test('four languages, each indexable with its own canonical, hreflang for all and x-default EN-US', () => {
  for (const l of LANGS) {
    const h = page.renderPrewriteProcessPage(l);
    assert.match(h, new RegExp('<link rel="canonical" href="https://app.contentscale.site/pre-write-intelligence/' + l + '">'));
    assert.match(h, /<meta name="robots" content="index,follow/);
    for (const x of LANGS) assert.ok(h.includes('href="https://app.contentscale.site/pre-write-intelligence/' + x + '"'), l + ' hreflang ' + x);
    assert.match(h, /hreflang="x-default" href="https:\/\/app.contentscale.site\/pre-write-intelligence\/en-us"/);
    assert.equal((h.match(/<h1>/g) || []).length, 1);
    assert.doesNotMatch(h, /audit-process/, 'no leftovers from the audit page');
  }
});

test('the free research is the main action, in the language of the page', () => {
  const want = { nl: 'nl', 'en-gb': 'en', 'en-us': 'en', es: 'es' };
  for (const l of LANGS) {
    const h = page.renderPrewriteProcessPage(l);
    const c = page.copyFor(l);
    assert.ok(h.includes('<a class="btn p" href="/free-pre-write?lang=' + want[l] + '">' + c.ctaFree), l);
    assert.match(c.sub, /(gratis|free|gratis)/i);
    assert.match(c.sub + c.endText, /(één brief per persoon per week|one brief per person per week|un brief por persona y semana|Un brief gratuito por persona y semana|Eén gratis brief per persoon per week|One free brief per person per week)/i, l + ' states the real limit');
  }
});

test('the copy describes what the Pre-Write code does and invents no numbers or prices', () => {
  for (const l of LANGS) {
    const text = JSON.stringify(page.copyFor(l));
    assert.doesNotMatch(text, /[€$£]\s?\d|\d+\s?%|\b\d{2,}\+? (clients|klanten|clientes|businesses)/i, l);
    assert.match(text, /Perplexity/); assert.match(text, /ChatGPT/);
  }
  const en = JSON.stringify(page.copyFor('en-gb'));
  for (const claim of ['same search intent', 'never proposed as a link', 'source page', 'checked against the brief', 'Google AI, Perplexity and Claude are checked automatically'])
    assert.ok(en.includes(claim), claim);
  // The facts behind those claims exist in the code.
  const src = f => fs.readFileSync(path.join(__dirname, '../src', f), 'utf8');
  assert.match(src('prewrite-existing-page.cjs'), /recommends expanding that page/);
  assert.match(src('prewrite-competitor-links.cjs'), /never become a link target/);
  // Owner 2026-12-29: Claude is the third system fetched automatically, and the code does it.
  assert.match(src('free-prewrite.cjs'), /Without answers, Google AI, Perplexity and Claude are checked automatically/);
  assert.match(src('free-prewrite.cjs'), /async function withClaudeAnswer/);
  assert.match(src('free-prewrite.cjs'), /One free brief per person per week/);
  assert.match(src('free-prewrite.cjs'), /Verify live page/);
});

test('the shared renderer keeps the 20-Page Audit page as it was', () => {
  const h = audit.renderAuditProcessPage('en-us');
  assert.match(h, /<link rel="canonical" href="https:\/\/app.contentscale.site\/audit-process\/en-us">/);
  assert.match(h, /Request your personal audit link/);
  assert.match(h, /"serviceType":"SEO and GEO content audit"/);
});

test('routes and sitemap', () => {
  const s = fs.readFileSync(path.join(__dirname, '../src/index.js'), 'utf8');
  assert.match(s, /app\.get\(\/\^\\\/pre-write-intelligence\\\/\(nl\|en-gb\|en-us\|es\)\\\/\?\$\//);
  assert.match(s, /'\/pre-write-intelligence\/en-us'/);
});

test('process page follows FREE_PREWRITE_PER_WEEK without changing default copy',()=>{
 for(const lang of LANGS){
  const two=page.copyFor(lang,2);
  for(const text of [two.sub,two.endText]) assert.match(text,/2 (gratis briefs|free briefs|briefs gratuitos)/);
  const zero=page.copyFor(lang,0);
  assert.doesNotMatch(zero.sub+zero.endText,/per week|por persona y semana/);
 }
});
