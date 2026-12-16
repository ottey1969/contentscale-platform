'use strict';
// Owner 2026-12-16, review of the Free Growth brief for https://contentscale.site/ ("what tool is best to fix my content at
// scale content"): "het moet beter worden dan ervoor". Five things that hurt the page's visibility, each with its fix:
// 1. internal links: a private tracker link (/track/<token>/live) and an unrelated app page (Lead Crawler) were proposed,
//    because every page of the site shares the word "content";
// 2. a People Also Ask answer said "The context does not list specific tools…" (the answer fill ran after the clean-up);
// 3. the action plan named competitors (Surfer SEO, Phrasly): the competitor check did not look at it;
// 4. the brief was "EXPAND" but had no surgical changes, and none of the four topics Growth had verified were in it;
// 5. a long, specific question was planned on the homepage (new H1), while own pages fit better (one is cited by Claude).
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs');
const Q = require('../src/prewrite-quality.cjs');
const CB = require('../src/growth-free/complete-brief.cjs');
const review = require('../src/prewrite-brief-review.cjs');
const SRC = fs.readFileSync(require.resolve('../src/index.js'), 'utf8');

const HOME = 'https://contentscale.site/';
const KEYWORD = 'what tool is best to fix my content at scale content';
const page = (url, heading, type = 'content') => ({ url, heading, h1: heading, type, text: heading });
const PAGES = [
  page('https://app.contentscale.site/', 'Free Content Score Checker', 'interactive_tool'),
  page('https://app.contentscale.site/track/7b67efcf05e5a90a23bdac380e3bf7a6139899e56ac9c466/live', 'Live content tracker', 'interactive_tool'),
  page('https://app.contentscale.site/lead-crawler', 'AI VOICE AGENTS & LEAD CRAWLER PRO content', 'interactive_tool'),
  page('https://contentscale.site/ai-content-quality-checker/', 'AI Content Quality Checker: fix content before you publish'),
  page('https://contentscale.site/content-at-scale-is-now-brandwell/', 'Content at Scale is now BrandWell: what to use to fix content'),
  page('https://contentscale.site/seo-contentscore/', 'SEO ContentScore'),
  page('https://contentscale.site/services/', 'SEO Consulting & AI Search Optimization Services', 'service'),
  page('https://contentscale.site/blog/', 'Content blog'),
  page('https://contentscale.site/resources/', 'Content resources'),
  page('https://contentscale.site/about/', 'About ContentScale content')
];

test('1. internal links: never a private tracker link, and a word every page shares is no topic', () => {
  const links = Q.suggestInternalLinks([], PAGES, KEYWORD, HOME, { max: 6 });
  const urls = links.map(l => l.link_to);
  assert.ok(!urls.some(u => /\/track\//.test(u)), urls.join(' '));
  assert.ok(!urls.includes('https://app.contentscale.site/lead-crawler'), urls.join(' '));
  assert.ok(!urls.includes('https://contentscale.site/blog/') && !urls.includes('https://contentscale.site/about/'), 'only "content" in common');
  assert.ok(urls.includes('https://app.contentscale.site/'), 'the own tool stays');
  assert.ok(urls.includes('https://contentscale.site/ai-content-quality-checker/'), 'a page about fixing content stays');
  // A proposed link with a private address is dropped too.
  const proposed = Q.suggestInternalLinks([{ link_to: PAGES[1].url, anchor_text: 'Live' }], PAGES, KEYWORD, HOME, { max: 6 });
  assert.ok(!proposed.some(l => /\/track\//.test(l.link_to)));
  assert.equal(Q.privateUrl('https://app.contentscale.site/free-growth/r/bVw4BOi0eAIB?k=Rh5V2xU3B5IL0qeQi9TLHqjg'), true);
  assert.equal(Q.privateUrl('https://contentscale.site/seo-contentscore/'), false);
});

test('2. a People Also Ask answer that talks about "the context" is removed, also after the answer fill', () => {
  assert.deepEqual(Q.cleanPaa([{ q: 'What are the top 5 tools for content creators?', a: 'The context does not list specific tools for content creators.' },
    { q: 'Which tool?', a: 'The provided information does not name a tool.' }, { q: 'How to scale?', a: 'Plan the pages and review each one.' }]).map(x => x.q), ['How to scale?']);
  assert.match(SRC, /paa_answers filled from the Brief[^\n]*\n[^\n]*\n?\s*\}else[^\n]*\n[\s\S]{0,400}?brief\.paa_questions=_pwbQuality\.cleanPaa\(brief\.paa_questions\);\s*\n\s*_pwbFinalPublicationPass\(brief\);/);
});

test('3. the action plan is checked for competitor names, and an emptied step goes', () => {
  const brands = Q.competitorBrands({ serpUrls: ['https://surferseo.com/blog/', 'https://phrasly.ai/'], ownUrl: HOME, aiCompanies: ['Surfer SEO', 'Phrasly'] });
  const brief = { action_plan: [
    { step: 1, action: 'Expand the section that defines SEO, AI humanization and grammar issues.', priority: 'high' },
    { step: 2, action: 'Explain how tools like Surfer SEO help fix content at scale.', priority: 'high' },
    { step: 3, action: 'Add the ContentScale scan as the first step. Compare it with Phrasly.', priority: 'medium' }] };
  assert.ok(Q.competitorFields(brief, brands).includes('action_plan'));
  Q.scrubCompetitorSentences(brief, brands);
  assert.deepEqual(brief.action_plan.map(a => a.action), ['Expand the section that defines SEO, AI humanization and grammar issues.', 'Add the ContentScale scan as the first step.']);
  // The model repair rewrites the action plan without the names first; the scrub is the last resort.
  assert.match(SRC, /_pwbCompetitorKeys=_pwbQuality\.competitorFields\(brief,_pwbBrands\)\.filter\(function\(k\)\{return \[[^\]]*'action_plan'/);
  assert.match(SRC, /action_plan:'Return exactly \{"action_plan":/);
  assert.match(SRC, /if\(_key==='action_plan'&&Array\.isArray\(_r\.obj\.action_plan\)\)brief\.action_plan=/);
});

test('4. a Growth brief needs surgical changes on the page that cover the topics Growth verified', () => {
  const ctx = { page_url: HOME, verified_topics: [
    { title: 'Batch content creation', where: 'Where it answers the customer question best' },
    { title: 'Content calendars and publishing schedules', where: 'Where it answers the customer question best' }] };
  const none = CB.surgicalCoverage({ surgical_changes: [] }, ctx);
  assert.equal(none.ok, false);
  assert.deepEqual(none.missing, ['Batch content creation', 'Content calendars and publishing schedules']);
  const partly = CB.surgicalCoverage({ surgical_changes: [
    { where: 'Under “How to Achieve Content Scale”', change: 'Add how batch creation of content keeps one brief per page.', why: 'Two ranking pages cover it.', complete_when: 'The section exists.' },
    { where: 'Under “The ContentScale Engine”', change: 'Add a short answer on fixing existing pages.', why: 'AI answers ask it.', complete_when: 'Done.' },
    { where: 'Under the FAQ', change: 'Add a question on review.', why: 'PAA.', complete_when: 'Done.' }] }, ctx);
  assert.deepEqual(partly.missing, ['Content calendars and publishing schedules']);
  const full = CB.surgicalCoverage({ surgical_changes: [...partly.changes, { where: 'Under “Planning”', change: 'Add how a content calendar and publishing schedule keep the pace.', why: 'Verified.', complete_when: 'Done.' }] }, ctx);
  assert.equal(full.ok, true);
  // Readiness fails without them, the canonical repair asks for them with the verified topics.
  assert.match(SRC, /if\(b\.growth_context&&b\.growth_context\.page_url\)\{const _sc=require\('\.\/growth-free\/complete-brief\.cjs'\)\.surgicalCoverage\(b,b\.growth_context\);checks\.surgical_changes=_sc\.ok;critical\.push\('surgical_changes'\);/);
  assert.match(SRC, /surgical_changes:'Return exactly \{"surgical_changes":/);
  assert.match(SRC, /if\(_key==='surgical_changes'&&Array\.isArray\(_r\.obj\.surgical_changes\)\)brief\.surgical_changes=/);
});

test('5. a long, specific question on the homepage is flagged, with the own pages that fit better', () => {
  const brief = { keyword: KEYWORD, language: 'en', content_decision: { recommended_treatment: 'EXPAND_EXISTING_PAGE', closest_existing_url: HOME },
    meta_package: { h1: 'What Tool is Best to Fix My Content at Scale?' },
    ai_systems_analysis: { claude: { citation_sources: [{ exact_url: 'https://contentscale.site/content-at-scale-is-now-brandwell/' }, { exact_url: 'https://www.aiignitions.com/x' }] } } };
  CB.applyTarget(brief, { page_url: HOME, verified_topics: [], keep_sections: [], graaf: { recommendations: [] }, owner_facts: [], page_elements: [] },
    { pages: [], reads: [], organic: [], url: HOME, own: '', answers: {}, ownPages: PAGES });
  const fit = brief.growth_context.target_fit;
  assert.equal(fit.state, 'homepage_specific_question');
  assert.equal(fit.better_pages[0].url, 'https://contentscale.site/content-at-scale-is-now-brandwell/', 'the page an AI already cites comes first');
  assert.deepEqual(fit.better_pages[0].cited_by, ['Claude']);
  assert.ok(fit.better_pages.some(p => p.url === 'https://contentscale.site/ai-content-quality-checker/'));
  assert.ok(!fit.better_pages.some(p => /\/track\/|lead-crawler/.test(p.url)));
  review.reviewBrief(brief);
  const flag = brief.brief_review.flags.find(f => f.code === 'HOMEPAGE_SPECIFIC_QUESTION');
  assert.ok(flag, JSON.stringify(brief.brief_review.flags));
  assert.match(flag.message, /homepage/i);
  assert.match(flag.message, /content-at-scale-is-now-brandwell/);
  // A short, brand-level search on the homepage is fine.
  const brand = { keyword: 'contentscale', language: 'en', content_decision: { recommended_treatment: 'EXPAND_EXISTING_PAGE', closest_existing_url: HOME } };
  CB.applyTarget(brand, { page_url: HOME, verified_topics: [], keep_sections: [], graaf: { recommendations: [] }, owner_facts: [], page_elements: [] }, { pages: [], reads: [], organic: [], url: HOME, own: '', answers: {}, ownPages: PAGES });
  assert.equal(brand.growth_context.target_fit, undefined);
  // The generator hands the own pages to Growth.
  assert.match(SRC, /ownPages:_pwbOwnPages\.map\(p=>\(\{url:p\.url,heading:p\.heading,h1:p\.h1,type:p\.type\}\)\)/);
});
