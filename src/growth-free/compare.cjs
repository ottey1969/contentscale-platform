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
function googleRows(report) {
  const topics = arr(report && report.competitor_overview && report.competitor_overview.topics);
  const rows = topics.filter(t => t && clean(t.topic) && String(t.fits_search || '').toUpperCase() !== 'NO').map(t => ({
    topic: clean(t.topic, 160), sites: [...new Set(arr(t.sections).map(s => clean(s && s.host, 120)).filter(Boolean))],
    ours: t.this_page_heading ? clean(t.this_page_heading, 200) : null, action: G_ACTION[t.this_page] || 'CHECK' }))
    .sort((a, b) => G_ORDER[a.action] - G_ORDER[b.action]);
  // Our own H2 sections that no ranking-page topic matches: what only we have, the edge to keep.
  const used = new Set(topics.map(t => clean(t && t.this_page_heading).toLowerCase()).filter(Boolean));
  const h = report && report.page_content && report.page_content.headings || {};
  const ours_only = topics.length ? [...new Set(arr(h.h2).map(x => clean(x, 200)).filter(x => x && !used.has(x.toLowerCase())))].slice(0, 8) : [];
  return { rows: rows.slice(0, 15), ours_only };
}

module.exports = { aiRows, googleRows, coverage };
