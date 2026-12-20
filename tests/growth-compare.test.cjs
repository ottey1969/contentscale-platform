'use strict';
// Owner 2026-12-20: "ik moet in deze growth niet veel zien … AI systems rows met bron en hetzelfde voor search: wat hebben
// we, wat hebben ze, wat hebben ze niet of wat kan beter". Free Growth for an existing page: two tables, nothing more.
const test = require('node:test'), assert = require('node:assert/strict');
const C = require('../src/growth-free/compare.cjs');

const OWN = 'Content at scale means producing and improving a larger volume of useful content through repeatable research, writing, editing and measurement workflows. Human review, verified facts and consistent editorial guidelines keep quality high. Track your AI citations and rankings in 2026.';

test('AI rows: every point with its systems and sources, and whether it is on our page', () => {
  const points = [
    { point: 'Repeatable production workflows and editorial governance', count: 5, systems: [], links: [{ url: 'https://bynder.example/x', host: 'bynder.example', by: ['Perplexity'] }] },
    { point: 'Human review keeps quality high', count: 2, systems: ['Claude', 'Microsoft Copilot'], links: [] },
    { point: 'Repurpose long guides into newsletters and social posts', count: 1, systems: ['Google AI Overviews / Gemini'], links: [{ url: 'https://imagekit.example/g', host: 'imagekit.example', by: ['Google AI Overviews / Gemini'] }] }];
  const sorted = C.aiRows(points, OWN, 5), rows = points.map(p => sorted.find(r => r.point === p.point));
  assert.deepEqual(rows.map(r => [r.point, r.status]), [
    ['Repeatable production workflows and editorial governance', 'ON_PAGE'],
    ['Human review keeps quality high', 'ON_PAGE'],
    ['Repurpose long guides into newsletters and social posts', 'MISSING']]);
  assert.equal(rows[0].shown, '5/5');
  assert.equal(rows[1].shown, '2/5 · Claude, Microsoft Copilot');
  assert.deepEqual(rows[2].sources, [{ site: 'imagekit.example', url: 'https://imagekit.example/g' }]);
  // Owner 2026-12-20 (same principle as Google): one system of five is not "most", so a missing point is optional.
  assert.deepEqual(rows.map(r => r.action), ['KEEP', 'KEEP', 'OPTIONAL']);
  // Without our page text nothing is claimed: every row is "check".
  assert.deepEqual(C.aiRows(points, '', 5).map(r => r.status), ['CHECK', 'CHECK', 'CHECK']);
});

test('Google rows: what they have and we lack, what we have only partly, and what only we have', () => {
  const report = { page_content: { headings: { h1: ['Content at scale'], h2: ['What is content at scale?', 'Track your AI citations', 'Pricing and plans'] } },
    competitor_overview: { topics: [
      { topic: 'Step-by-step workflow for scaling content', ranking_pages: 2, sections: [{ host: 'cognizant.example' }, { host: 'jellyfish.example' }], this_page: 'NO', this_page_heading: null },
      { topic: 'Definition of content at scale', ranking_pages: 1, sections: [{ host: 'cognizant.example' }], this_page: 'YES', this_page_heading: 'What is content at scale?' },
      { topic: 'Role of AI in content production', ranking_pages: 1, sections: [{ host: 'jellyfish.example' }], this_page: 'PARTLY', this_page_heading: 'Track your AI citations' },
      { topic: 'Agency services', ranking_pages: 1, sections: [{ host: 'jellyfish.example' }], this_page: 'NO', fits_search: 'NO' }] } };
  const g = C.googleRows(report);
  // Owner 2026-12-20: the same groups as the AI table. Both pages have it, we do not: add. One page of two, partly: optional.
  assert.deepEqual(g.rows.map(r => [r.topic, r.action, r.sites.join(','), r.count + '/' + r.total]), [
    ['Step-by-step workflow for scaling content', 'ADD', 'cognizant.example,jellyfish.example', '2/2'],
    ['Role of AI in content production', 'OPTIONAL', 'jellyfish.example', '1/2'],
    ['Definition of content at scale', 'KEEP', 'cognizant.example', '1/2']], 'add first, then optional, then keep');
  assert.deepEqual(g.other, ['Agency services'], 'a topic for another search is named apart, not as work');
  assert.equal(g.rows[1].ours, 'Track your AI citations');
  assert.deepEqual(g.ours_only, ['Pricing and plans'], 'our own sections no ranking page has: your edge, keep');
  assert.deepEqual(C.googleRows(null), { rows: [], other: [], ours_only: [], read: [], total: 0 });
});

test('Google rows say which results were read, with their Google position (owner: "#1, #4 welke tot 10?")', () => {
  const report = { competitor_overview: { ranking_pages: [{ host: 'www.mediavalet.example', serp_position: 4 }, { host: 'protiviti.example', serp_position: 1 }, { host: 'x.example', serp_position: null }],
    topics: [{ topic: 'Metadata at scale', ranking_pages: 2, sections: [{ host: 'www.mediavalet.example' }, { host: 'protiviti.example' }], this_page: 'NO' }] } };
  const g = C.googleRows(report);
  assert.deepEqual(g.read, [{ site: 'protiviti.example', position: 1 }, { site: 'mediavalet.example', position: 4 }, { site: 'x.example', position: null }], 'by position, without www');
  assert.deepEqual(g.rows[0].sites, ['protiviti.example #1', 'mediavalet.example #4'], 'each site with its position');
});

// Owner 2026-12-20: "search en ai hetzelfde principe: wat heb ik dat overeenkomt, wat hebben ze samen, wat hebben ze niet
// samen, wat heb ik niet", plus the specialist additions: another audience apart, why to strengthen, your edge first.
const PAGE = '<html><body><h1>Content at scale for SEO</h1>' +
  '<h2>What is content at scale?</h2><p>Content at scale means publishing more useful pages for search without losing quality, because every page starts from a researched brief and a human editor checks it before it goes live on the site, so that the facts and the brand voice stay right.</p>' +
  '<h2>Human review</h2><p>A human editor reads every page before publication and fixes what the brief missed, so quality stays high even when volume rises and more writers join the team over the year.</p>' +
  '<h2>The GRAAF score for every page</h2><p>Every page gets a GRAAF score out of 100 that shows what is missing for search and for AI answers, so the editor knows what to fix first and can see the page improve after each round of edits on the site.</p>' +
  '<p>Read the <a href="https://developers.google.com/search">Google guidance</a>.</p></body></html>';
const TEXT = PAGE.replace(/<[^>]+>/g, ' ');

test('the same groups for AI and Google: most have it and you not = add, most and you partly = strengthen, one = optional', () => {
  const points = [
    { point: 'Measure results with analytics dashboards', count: 4, systems: [], links: [{ url: 'https://a.example/x', host: 'a.example' }] },
    { point: 'Human review before publishing keeps quality', count: 5, systems: [], links: [] },
    { point: 'A human editor and a style guide with 12 rules', count: 3, systems: [], links: [{ url: 'https://b.example/y', host: 'b.example' }] },
    { point: 'Hire freelance writers on marketplaces', count: 1, systems: ['Claude'], links: [] }];
  const r = C.compare({ points, checked: 5, ownHtml: PAGE, ownText: TEXT, ownUrl: 'https://cs.example/', query: 'content at scale' });
  const by = Object.fromEntries(r.ai.rows.map(x => [x.point, x]));
  assert.equal(by['Measure results with analytics dashboards'].action, 'ADD', '4/5 have it, the page does not');
  assert.equal(by['Human review before publishing keeps quality'].action, 'KEEP');
  assert.equal(by['Hire freelance writers on marketplaces'].action, 'OPTIONAL', 'one system of five');
  const s = by['A human editor and a style guide with 12 rules'];
  assert.equal(s.status, 'PARTLY'); assert.equal(s.action, 'STRENGTHEN');
  assert.equal(s.yours, 'Human review', 'the section of the page that covers it partly');
  // Measured on that section: one sentence of 31 words, no number, no link.
  assert.deepEqual(s.why.map(w => w.code), ['LONG_FIRST_SENTENCE', 'NO_NUMBER', 'NO_SOURCE', 'SHORT'], 'they give a number and sources; that section has neither');
  assert.deepEqual(s.why.find(w => w.code === 'SHORT').n, 31);
  assert.deepEqual(r.ai.rows.map(x => x.action), ['ADD', 'STRENGTHEN', 'OPTIONAL', 'KEEP'], 'the work first');
  assert.deepEqual(r.ai.edge, ['The GRAAF score for every page'], 'what only this page has: the edge');
});

test('Google: another audience is set apart, AI + Google marks the strongest signal', () => {
  const report = { competitor_overview: { ranking_pages: [{ host: 'dam1.example', serp_position: 1 }, { host: 'dam2.example', serp_position: 2 }, { host: 'seo.example', serp_position: 3 }],
    topics: [
      { topic: 'Metadata and taxonomy for digital assets', sections: [{ host: 'dam1.example' }, { host: 'dam2.example' }], this_page: 'NO' },
      { topic: 'Measuring results with analytics', sections: [{ host: 'dam1.example' }, { host: 'seo.example' }], this_page: 'NO' },
      { topic: 'Human review of every page', sections: [{ host: 'dam2.example', excerpt: 'Editors check 3 times' }, { host: 'seo.example' }], this_page: 'PARTLY', this_page_heading: 'Human review' }] } };
  const plain = C.googleRows(report, { ownText: TEXT, query: 'content at scale' });
  assert.equal(plain.rows.find(x => /Metadata/.test(x.topic)).action, 'ADD', 'without an audience signal a gap is a gap');
  const r = C.compare({ points: [{ point: 'Measure results with analytics', count: 3, links: [] }], checked: 5, report, ownHtml: PAGE, ownText: TEXT,
    ownUrl: 'https://cs.example/', query: 'content at scale', otherAudience: true });
  assert.deepEqual(r.google.other, ['Metadata and taxonomy for digital assets'], 'Google shows another audience: a topic with no word of the page is theirs');
  const m = r.google.rows.find(x => /Measuring/.test(x.topic));
  assert.equal(m.action, 'ADD'); assert.equal(m.ai_google, true); assert.equal(r.ai.rows[0].ai_google, true, 'both sides are marked');
  const h = r.google.rows.find(x => /Human review/.test(x.topic));
  assert.equal(h.action, 'STRENGTHEN'); assert.deepEqual(h.why.map(w => w.code), ['LONG_FIRST_SENTENCE', 'NO_NUMBER', 'SHORT'], 'a ranking page gives a number, the section does not; no source rule for Google');
  assert.equal(r.google.total, 3);
});

test('without the page text nothing is claimed in either table', () => {
  const r = C.compare({ points: [{ point: 'Measure results', count: 4 }], checked: 5, report: { competitor_overview: { topics: [{ topic: 'Measure results', sections: [{ host: 'a.example' }, { host: 'b.example' }], this_page: 'NO' }] } }, query: 'x' });
  assert.equal(r.ai.rows[0].action, 'CHECK'); assert.deepEqual(r.ai.edge, []);
});
