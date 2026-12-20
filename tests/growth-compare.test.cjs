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
  const rows = C.aiRows(points, OWN, 5);
  assert.deepEqual(rows.map(r => [r.point, r.status]), [
    ['Repeatable production workflows and editorial governance', 'ON_PAGE'],
    ['Human review keeps quality high', 'ON_PAGE'],
    ['Repurpose long guides into newsletters and social posts', 'MISSING']]);
  assert.equal(rows[0].shown, '5/5');
  assert.equal(rows[1].shown, '2/5 · Claude, Microsoft Copilot');
  assert.deepEqual(rows[2].sources, [{ site: 'imagekit.example', url: 'https://imagekit.example/g' }]);
  assert.deepEqual(rows.map(r => r.action), ['KEEP', 'KEEP', 'ADD'], 'missing first is the reader\'s job; the action says it');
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
  assert.deepEqual(g.rows.map(r => [r.topic, r.action, r.sites.join(',')]), [
    ['Step-by-step workflow for scaling content', 'ADD', 'cognizant.example,jellyfish.example'],
    ['Role of AI in content production', 'IMPROVE', 'jellyfish.example'],
    ['Definition of content at scale', 'KEEP', 'cognizant.example']], 'off-search topics are left out; add first, then improve, then keep');
  assert.equal(g.rows[1].ours, 'Track your AI citations');
  assert.deepEqual(g.ours_only, ['Pricing and plans'], 'our own sections no ranking page has: your edge, keep');
  assert.deepEqual(C.googleRows(null), { rows: [], ours_only: [], read: [] });
});

test('Google rows say which results were read, with their Google position (owner: "#1, #4 welke tot 10?")', () => {
  const report = { competitor_overview: { ranking_pages: [{ host: 'www.mediavalet.example', serp_position: 4 }, { host: 'protiviti.example', serp_position: 1 }, { host: 'x.example', serp_position: null }],
    topics: [{ topic: 'Metadata at scale', ranking_pages: 2, sections: [{ host: 'www.mediavalet.example' }, { host: 'protiviti.example' }], this_page: 'NO' }] } };
  const g = C.googleRows(report);
  assert.deepEqual(g.read, [{ site: 'protiviti.example', position: 1 }, { site: 'mediavalet.example', position: 4 }, { site: 'x.example', position: null }], 'by position, without www');
  assert.deepEqual(g.rows[0].sites, ['protiviti.example #1', 'mediavalet.example #4'], 'each site with its position');
});
