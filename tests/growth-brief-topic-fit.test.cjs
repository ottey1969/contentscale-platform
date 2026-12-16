'use strict';
// Owner 2026-12-16 19:27: Free Growth for https://contentscale.site/content-at-scale-is-now-brandwell/ with the customer
// question "Why doesn't ChatGPT mention my business, and how do I get cited in AI answers?" "kon niets scannen":
// 1. the question has nothing to do with the page (a BrandWell rebrand page): Growth found 0/8 matches and stayed
//    "undecided", while the brief rewrote the page's H1 to the question. Now: a flag with the own pages that fit, and the
//    page keeps its H1;
// 2. "ensure" was softened to "aims to support" everywhere, which broke instructions ("aims to support your robots.txt
//    file and server configurations do not block these bots");
// 3. three FAQ answers had the same text word for word.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs');
const CB = require('../src/growth-free/complete-brief.cjs');
const Q = require('../src/prewrite-quality.cjs');
const review = require('../src/prewrite-brief-review.cjs');
const SRC = fs.readFileSync(require.resolve('../src/index.js'), 'utf8');

const PAGE = 'https://contentscale.site/content-at-scale-is-now-brandwell/';
const QUESTION = "Why doesn't ChatGPT mention my business, and how do I get cited in AI answers?";
const ownPages = [
  { url: PAGE, h1: 'Content at Scale Is Now BrandWell: What Changed and the Best Alternative', heading: 'Content at Scale Is Now BrandWell', type: 'content' },
  { url: 'https://contentscale.site/get-cited-by-ai-in-48-hours/', h1: 'Get Cited by AI in 48 Hours', heading: 'Get Cited by AI in 48 Hours: how ChatGPT answers mention a business', type: 'content' },
  { url: 'https://contentscale.site/how-ai-search-works/', h1: 'How AI Search Works', heading: 'How AI Search Works: answers and citations', type: 'content' },
  { url: 'https://contentscale.site/', h1: 'ContentScale', heading: 'ContentScale', type: 'content' }];
const ctx = url => ({ page_url: url, verified_topics: [], keep_sections: [], graaf: { recommendations: [] }, owner_facts: [], page_elements: [] });
const research = { pages: [], reads: [], organic: [], url: PAGE, own: '', answers: {}, ownPages };

test('1. a question about another topic than the page is flagged, with the own pages that fit; the page keeps its H1', () => {
  const brief = { keyword: QUESTION, language: 'en', content_decision: { recommended_treatment: 'EXPAND_EXISTING_PAGE', closest_existing_url: PAGE },
    meta_package: { h1: "Why Doesn't ChatGPT Mention Your Business, and How Do I Get Cited in AI Answers?" }, recommended_title_h1: "Why Doesn't ChatGPT Mention Your Business?" };
  CB.applyTarget(brief, ctx(PAGE), research);
  const fit = brief.growth_context.target_fit;
  assert.equal(fit.state, 'page_other_topic');
  assert.equal(fit.better_pages[0].url, 'https://contentscale.site/get-cited-by-ai-in-48-hours/');
  assert.ok(!fit.better_pages.some(p => p.url === PAGE));
  assert.equal(brief.meta_package.h1, 'Content at Scale Is Now BrandWell: What Changed and the Best Alternative');
  assert.match(brief.meta_package.proposed_h1_not_used, /ChatGPT/);
  review.reviewBrief(brief);
  const flag = brief.brief_review.flags.find(f => f.code === 'PAGE_OTHER_TOPIC');
  assert.ok(flag, JSON.stringify(brief.brief_review.flags));
  assert.match(flag.message, /get-cited-by-ai-in-48-hours/);
  // A question about the page's own topic is fine.
  const fine = { keyword: 'what is the best BrandWell alternative', language: 'en', content_decision: { recommended_treatment: 'EXPAND_EXISTING_PAGE', closest_existing_url: PAGE }, meta_package: { h1: 'x' } };
  CB.applyTarget(fine, ctx(PAGE), research);
  assert.equal(fine.growth_context.target_fit, undefined);
});

test('2. "ensure" becomes "make sure", not "aims to support"', () => {
  const s = Q.softenPromise;
  assert.equal(s('To get cited, ensure your website is crawlable by AI bots.'), 'To get cited, make sure your website is crawlable by AI bots.');
  assert.equal(s('AI systems rely on crawlers; ensure your robots.txt file and server configurations do not block these bots.'),
    'AI systems rely on crawlers; make sure your robots.txt file and server configurations do not block these bots.');
  assert.equal(s('Our scan ensures top rankings.'), 'Our scan helps make sure top rankings.'.replace('helps make sure top rankings', 'helps make sure top rankings'));
  assert.equal(s('This guarantees a citation.'), 'This can support a citation.');
  assert.equal(s('We will ensure you are cited.'), 'We can help make sure you are cited.');
  assert.doesNotMatch(SRC, /\.replace\(\/\\bensures\?\\b\/gi,'aims to support'\)/, 'no "ensure" → "aims to support" left in the generator');
});

test('3. FAQ answers that repeat an earlier answer word for word are left out', () => {
  const a = 'To get cited, make sure your website is crawlable by AI bots and answer questions directly.';
  const out = Q.cleanPaa([{ q: 'How can I get my brand cited in ChatGPT?', a }, { q: 'How to get ChatGPT to cite sources?', a },
    { q: 'How can I get ChatGPT to recommend my business?', a: a.toUpperCase() }, { q: 'Does schema help?', a: 'Schema helps AI read facts, but it does not guarantee a mention.' }]);
  assert.deepEqual(out.map(x => x.q), ['How can I get my brand cited in ChatGPT?', 'Does schema help?']);
});
