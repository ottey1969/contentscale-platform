'use strict';
// Owner 2026-12-16, second review of the Free Growth brief for https://contentscale.site/ ("kijk de brief na"):
// 1. surgical_changes was still empty and the four topics Growth verified were missing (the AI repair did not make them);
// 2. the homepage H1 was replaced by the long question ("What Tool is Best to Fix Content at Scale? Your Comprehensive Guide");
// 3. a section advised tools that "bypass detection" (spam risk, and it does not fit a quality brand);
// 4. small things: a link anchor cut mid-sentence ("Your AI Tool Writes in 2 Minutes. Google Ignores") and research text with
//    "a ranking page.ai" / "the a ranking page SEO plugin" after a competitor name was taken out.
const test = require('node:test'), assert = require('node:assert/strict');
const CB = require('../src/growth-free/complete-brief.cjs');
const Q = require('../src/prewrite-quality.cjs');
const review = require('../src/prewrite-brief-review.cjs');

const HOME = 'https://contentscale.site/';
const ctx = { page_url: HOME, keep_sections: ['How to Achieve Content Scale: 4 Key Strategies', 'The ContentScale Engine'], graaf: { recommendations: [] }, owner_facts: [], page_elements: [],
  verified_topics: [
    { title: 'Personalization and audience segment targeting', where: 'In your section “How to Achieve Content Scale: 4 Key Strategies”', instruction: 'Extend your existing section with a clear answer about “Personalization and audience segment targeting”. Do not copy the example pages.' },
    { title: 'Batch content creation', where: 'Where it answers the customer question best', instruction: 'Add a section that answers “Batch content creation” in your own words. Do not copy the example pages.' },
    { title: 'Content calendars and publishing schedules', where: 'Where it answers the customer question best', instruction: 'Add a section that answers “Content calendars and publishing schedules” in your own words. Do not copy the example pages.' },
    { title: 'Content Management Systems (CMS) and platform tooling', where: 'Where it answers the customer question best', instruction: 'Add a section that answers “Content Management Systems (CMS) and platform tooling” in your own words. Do not copy the example pages.' }] };
const research = { pages: [], reads: [], organic: [], url: HOME, own: '', answers: {},
  ownPages: [{ url: HOME, h1: 'Content at Scale: SEO and AI Visibility with ContentScale', heading: 'Content at Scale: SEO and AI Visibility with ContentScale', type: 'content' }] };
const briefOf = () => ({ keyword: 'what tool is best to fix my content at scale content', language: 'en', surgical_changes: [], preserve_sections: [],
  content_decision: { recommended_treatment: 'EXPAND_EXISTING_PAGE', closest_existing_url: HOME },
  meta_package: { h1: 'What Tool is Best to Fix Content at Scale? Your Comprehensive Guide', seo_title: 'Best Tools to Fix Content at Scale' },
  recommended_title_h1: 'What Tool is Best to Fix Content at Scale? Your Comprehensive Guide' });

test('1. Growth\'s verified topics become surgical changes when the model gave none; the kept sections are preserved', () => {
  const b = briefOf();
  CB.applyTarget(b, ctx, research);
  assert.equal(b.surgical_changes.length, 4);
  assert.equal(b.surgical_changes[0].where, 'In your section “How to Achieve Content Scale: 4 Key Strategies”');
  assert.match(b.surgical_changes[1].change, /Batch content creation/);
  assert.ok(b.surgical_changes.every(c => c.why && c.complete_when && c.source === 'growth_verified'));
  assert.equal(CB.surgicalCoverage(b, b.growth_context).ok, true);
  assert.deepEqual(b.preserve_sections, ctx.keep_sections);
  // The model's own changes stay; only missing topics are added.
  const mine = briefOf();
  mine.surgical_changes = [{ where: 'Under “The ContentScale Engine”', change: 'Add how batch content creation keeps one brief per page.', why: 'x', complete_when: 'y' }];
  CB.applyTarget(mine, ctx, research);
  assert.equal(mine.surgical_changes[0].where, 'Under “The ContentScale Engine”');
  assert.equal(mine.surgical_changes.filter(c => /Batch content creation/.test(c.change)).length, 0, 'a covered topic is not added twice');
  assert.equal(mine.surgical_changes.length, 4);
});

test('2. on the homepage the current H1 stays; the proposed one is kept apart', () => {
  const b = briefOf();
  CB.applyTarget(b, ctx, research);
  assert.equal(b.meta_package.h1, 'Content at Scale: SEO and AI Visibility with ContentScale');
  assert.equal(b.recommended_title_h1, 'Content at Scale: SEO and AI Visibility with ContentScale');
  assert.equal(b.meta_package.proposed_h1_not_used, 'What Tool is Best to Fix Content at Scale? Your Comprehensive Guide');
  // Another page of the site may get a new H1.
  const page = 'https://contentscale.site/content-at-scale/';
  const other = briefOf(); other.content_decision.closest_existing_url = page;
  CB.applyTarget(other, { ...ctx, page_url: page }, { ...research, url: page, ownPages: [{ url: page, h1: 'Content at Scale', heading: 'Content at Scale', type: 'content' }] });
  assert.equal(other.meta_package.h1, 'What Tool is Best to Fix Content at Scale? Your Comprehensive Guide');
});

test('3. advice to bypass AI detection is flagged', () => {
  const b = { language: 'en', definitive_outline: [{ h2: 'Tools for AI Detection & Humanization', cover: ['Bypassing AI detectors'],
    citation_hook: 'Specialized humanizer tools can rewrite AI-generated text to sound more natural and bypass detection, but manual review remains crucial.' }] };
  review.reviewBrief(b);
  const flag = b.brief_review.flags.find(f => f.code === 'DETECTION_BYPASS');
  assert.ok(flag, JSON.stringify(b.brief_review.flags));
  assert.match(flag.message, /spam/i);
  const nl = { language: 'nl', definitive_outline: [{ h2: 'Tools', cover: ['AI-detectie omzeilen'] }] };
  review.reviewBrief(nl);
  assert.ok(nl.brief_review.flags.some(f => f.code === 'DETECTION_BYPASS' && /spam/i.test(f.message)));
  const fine = { language: 'en', definitive_outline: [{ h2: 'Why AI detectors are unreliable', cover: ['Detectors give false positives'] }] };
  review.reviewBrief(fine);
  assert.ok(!fine.brief_review.flags.some(f => f.code === 'DETECTION_BYPASS'), 'explaining detectors is fine');
});

test('4. an anchor ends at a sentence, and a removed competitor name leaves no ".ai" or double article', () => {
  assert.equal(Q.wholeAnchor('Your AI Tool Writes in 2 Minutes. Google Ignores It for Months'), 'Your AI Tool Writes in 2 Minutes');
  const brief = { language: 'en', website_evidence: { origin: HOME },
    competitor_table: [{ rank: 1, domain: 'ranked.ai', company_or_publisher: 'Ranked', exact_url: 'https://ranked.ai/x', what_they_have: 'Promotes Ranked.ai Content Strategy as a tool.', the_gap: 'No process for fixing pages.', what_to_add: 'A process.' },
      { rank: 2, domain: 'yoast.com', company_or_publisher: 'Yoast', exact_url: 'https://yoast.com/y', what_they_have: 'Mentions the Yoast SEO plugin as helpful.', the_gap: 'No audit.', what_to_add: 'An audit.' }] };
  const out = JSON.stringify(Q.writerBrief(brief));
  assert.doesNotMatch(out, /page\.ai|the a ranking page/);
  assert.match(out, /Promotes a ranking page Content Strategy/);
  assert.match(out, /Mentions a ranking page SEO plugin/);
});
