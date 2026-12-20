'use strict';
// Free Growth for an existing page, in two tables (owner 2026-12-20: "ik moet in deze growth niet veel zien … AI systems rows
// met bron en hetzelfde voor search: wat hebben we, wat hebben ze, wat hebben ze niet of wat kan beter").
//  - AI: every point the AI systems show, how many show it, the sources to link, and whether it is on our page.
//  - Google: the topics the ranking pages cover, which of them we lack or cover partly, and what only we have.
// "On our page" is decided by code on the page's own text (shared word stems); without the text nothing is claimed.
const { stems } = require('../prewrite-quality.cjs');

const arr = x => Array.isArray(x) ? x : [];
const clean = (s, n = 300) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);

function coverage(point, ownStems) {
  if (!ownStems || !ownStems.size) return 'CHECK';
  const want = [...stems(point)];
  if (!want.length) return 'CHECK';
  const share = want.filter(w => ownStems.has(w)).length / want.length;
  return share >= 0.6 ? 'ON_PAGE' : share <= 0.3 ? 'MISSING' : 'CHECK';
}
const AI_ACTION = { ON_PAGE: 'KEEP', MISSING: 'ADD', CHECK: 'CHECK' };

function aiRows(points, ownText, checked) {
  const own = clean(ownText, 60000) ? stems(ownText) : null;
  return arr(points).filter(p => p && clean(p.point)).map(p => {
    const status = coverage(p.point, own);
    const systems = arr(p.systems);
    return { point: clean(p.point), count: Number(p.count) || 0,
      shown: (Number(p.count) || 0) + '/' + (Number(checked) || 0) + (systems.length ? ' · ' + systems.join(', ') : ''),
      sources: arr(p.links).slice(0, 3).map(l => ({ site: clean(l.host, 120), url: clean(l.url, 500) })).filter(s => /^https?:\/\//i.test(s.url)),
      status, action: AI_ACTION[status] };
  });
}

const G_ACTION = { NO: 'ADD', PARTLY: 'IMPROVE', YES: 'KEEP', UNKNOWN: 'CHECK' };
const G_ORDER = { ADD: 0, IMPROVE: 1, CHECK: 2, KEEP: 3 };
const bare = h => clean(h, 120).replace(/^www\./i, '');
function googleRows(report) {
  const ov = report && report.competitor_overview || {};
  const topics = arr(ov.topics);
  // Which Google results were read, with their position (owner 2026-12-20: "#1, #4 welke tot 10?").
  const pos = new Map();
  for (const p of arr(ov.ranking_pages)) { const site = bare(p && p.host); if (!site || pos.has(site)) continue;
    const n = Number(p.serp_position); pos.set(site, Number.isInteger(n) && n > 0 ? n : null); }
  const read = [...pos].map(([site, position]) => ({ site, position })).sort((a, b) => (a.position ?? 99) - (b.position ?? 99));
  const named = site => pos.get(site) ? site + ' #' + pos.get(site) : site;
  const rows = topics.filter(t => t && clean(t.topic) && String(t.fits_search || '').toUpperCase() !== 'NO').map(t => ({
    topic: clean(t.topic, 160), sites: [...new Set(arr(t.sections).map(s => bare(s && s.host)).filter(Boolean))]
      .sort((a, b) => (pos.get(a) ?? 99) - (pos.get(b) ?? 99)).map(named),
    ours: t.this_page_heading ? clean(t.this_page_heading, 200) : null, action: G_ACTION[t.this_page] || 'CHECK' }))
    .sort((a, b) => G_ORDER[a.action] - G_ORDER[b.action]);
  // Our own H2 sections that no ranking-page topic matches: what only we have, the edge to keep.
  const used = new Set(topics.map(t => clean(t && t.this_page_heading).toLowerCase()).filter(Boolean));
  const h = report && report.page_content && report.page_content.headings || {};
  const ours_only = topics.length ? [...new Set(arr(h.h2).map(x => clean(x, 200)).filter(x => x && !used.has(x.toLowerCase())))].slice(0, 8) : [];
  return { rows: rows.slice(0, 15), ours_only, read };
}

module.exports = { aiRows, googleRows, coverage };
