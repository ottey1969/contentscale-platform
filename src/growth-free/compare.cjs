'use strict';
// Free Growth for an existing page, in two tables that work the same way (owner 2026-12-20: "search en ai hetzelfde
// principe: wat heb ik dat overeenkomt, wat hebben ze samen, wat hebben ze niet samen, wat heb ik niet").
//  - AI: the points the AI systems give for the question, with how many systems give them and their sources.
//  - Google: the topics the readable ranking pages cover, with how many pages cover them and their Google position.
// Every row gets the same groups:
//   EDGE        you have it, they do not                      → your edge, keep and build on it (shown first)
//   ADD         most of them have it, you do not              → add
//   STRENGTHEN  most of them have it, you have it partly      → strengthen, with why (no number, short, no source…)
//   OPTIONAL    one of them has it (not most), you do not/partly → only if it is true for your business
//   KEEP        they have it and so do you                    → keep
//   CHECK       your page could not be read                   → nothing is claimed
//   OTHER       it serves another audience than your page     → not for this page
// "Most" = at least 2 and at least half of the systems or pages that were read. A small sample is a signal, not proof.
// "On your page" is decided by code on the page's own text (shared word stems); without the text nothing is claimed.
const { stems } = require('../prewrite-quality.cjs');

const arr = x => Array.isArray(x) ? x : [];
const clean = (s, n = 300) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
const bare = h => clean(h, 120).replace(/^www\./i, '');
const ORDER = { EDGE: 0, ADD: 1, STRENGTHEN: 2, OPTIONAL: 3, KEEP: 4, CHECK: 5, OTHER: 6 };

function share(a, b) { const x = [...a]; if (!x.length) return 0; return x.filter(w => b.has(w)).length / x.length; }
function coverage(point, ownStems, query) {
  if (!ownStems || !ownStems.size) return 'CHECK';
  const q = stems(query || ''), want = new Set([...stems(point)].filter(w => !q.has(w)));
  const all = want.size ? want : stems(point);
  if (!all.size) return 'CHECK';
  const s = share(all, ownStems);
  return s >= 0.6 ? 'ON_PAGE' : s <= 0.3 ? 'MISSING' : 'PARTLY';
}
const shared = (count, total) => count >= 2 && count >= total / 2;
function action(status, count, total) {
  if (status === 'CHECK') return 'CHECK';
  if (status === 'ON_PAGE') return 'KEEP';
  if (!shared(count, total)) return 'OPTIONAL';
  return status === 'PARTLY' ? 'STRENGTHEN' : 'ADD';
}

// The page's own sections, with what makes a section citable: words, a number, links to other sites, first sentence.
function ownSections(html, url) {
  const src = String(html || '').replace(/<(script|style|nav|footer|noscript|template|svg|form|aside)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ');
  let host = ''; try { host = new URL(url).hostname.replace(/^www\./, '') } catch (e) {}
  const parts = src.split(/(?=<h[1-4]\b)/i), out = [];
  for (const part of parts) {
    const m = /^<h([1-4])\b[^>]*>([\s\S]*?)<\/h\1\s*>/i.exec(part); if (!m) continue;
    const heading = clean(m[2].replace(/<[^>]+>/g, ' '), 200), body = part.slice(m[0].length);
    const text = clean(body.replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&[a-z]+;/gi, ' '), 6000);
    if (!heading) continue;
    const links = [...body.matchAll(/<a\b[^>]*href=["'](https?:\/\/[^"']+)["']/gi)].map(x => x[1]).filter(u => { try { return new URL(u).hostname.replace(/^www\./, '') !== host } catch (e) { return false } }).length;
    const words = text ? text.split(' ').length : 0, first = (text.split(/(?<=[.!?])\s/)[0] || '');
    out.push({ heading, level: Number(m[1]), text, words, number: /\d/.test(text), links, first_words: first ? first.split(' ').length : 0 });
  }
  return out;
}
function bestSection(sections, text, query) {
  const q = stems(query || ''), want = new Set([...stems(text)].filter(w => !q.has(w)));
  let best = null, top = 0;
  // The heading says what a section is about: it weighs twice the body text.
  for (const s of sections) { const v = 2 * share(want, stems(s.heading)) + share(want, stems(s.heading + ' ' + s.text)); if (v > top) { top = v; best = s; } }
  return best;
}
// Why a section that covers a point partly is weaker than theirs: only what is measured, nothing guessed.
function why(section, { theyHaveNumber = false, theyHaveSources = false } = {}) {
  if (!section) return [];
  const r = [];
  if (section.first_words > 30) r.push({ code: 'LONG_FIRST_SENTENCE', n: section.first_words });
  if (theyHaveNumber && !section.number) r.push({ code: 'NO_NUMBER' });
  if (theyHaveSources && !section.links) r.push({ code: 'NO_SOURCE' });
  if (section.words < 80) r.push({ code: 'SHORT', n: section.words });
  return r;
}

// Own sections that none of their points or topics match: your edge.
function edgeOf(sections, theirTexts, query) {
  const q = stems(query || '');
  const theirs = theirTexts.map(t => new Set([...stems(t)].filter(w => !q.has(w))));
  return sections.filter(s => s.level === 2 && s.words >= 40).filter(s => {
    const h = new Set([...stems(s.heading)].filter(w => !q.has(w)));
    return h.size && !theirs.some(t => share(h, t) >= 0.5);
  }).slice(0, 5).map(s => s.heading);
}

function aiRows(points, ownText, checked, { sections = [], query = '' } = {}) {
  const own = clean(ownText, 60000) ? stems(ownText) : null, total = Number(checked) || 0;
  return arr(points).filter(p => p && clean(p.point)).map(p => {
    const count = Number(p.count) || 0, status = coverage(p.point, own, query), systems = arr(p.systems);
    const sources = arr(p.links).slice(0, 3).map(l => ({ site: clean(l.host, 120), url: clean(l.url, 500) })).filter(s => /^https?:\/\//i.test(s.url));
    const act = action(status, count, total), sec = status === 'PARTLY' ? bestSection(sections, p.point, query) : null;
    return { point: clean(p.point), count, total, shown: count + '/' + total + (systems.length ? ' · ' + systems.join(', ') : ''),
      sources, status, action: act, ...(sec ? { yours: sec.heading, why: why(sec, { theyHaveNumber: /\d/.test(p.point), theyHaveSources: sources.length > 0 }) } : {}) };
  }).sort((a, b) => ORDER[a.action] - ORDER[b.action] || b.count - a.count);
}

const G_STATUS = { NO: 'MISSING', PARTLY: 'PARTLY', YES: 'ON_PAGE', UNKNOWN: 'CHECK' };
function googleRows(report, { sections = [], ownText = '', query = '', otherAudience = false, keepCandidates = false } = {}) {
  const ov = report && report.competitor_overview || {};
  const topics = arr(ov.topics);
  // Which Google results were read, with their position (owner 2026-12-20: "#1, #4 welke tot 10?").
  const pos = new Map();
  for (const p of arr(ov.ranking_pages)) { const site = bare(p && p.host); if (!site || pos.has(site)) continue;
    const n = Number(p.serp_position); pos.set(site, Number.isInteger(n) && n > 0 ? n : null); }
  const read = [...pos].map(([site, position]) => ({ site, position })).sort((a, b) => (a.position ?? 99) - (b.position ?? 99));
  const named = site => pos.get(site) ? site + ' #' + pos.get(site) : site;
  const allSites = new Set(topics.flatMap(t => arr(t && t.sections).map(s => bare(s && s.host))).filter(Boolean));
  const total = read.length || Number(ov.ranking_pages_read) || allSites.size;
  const q = stems(query || ''), ownStems = clean(ownText, 60000) ? stems(ownText) : null;
  const rows = topics.filter(t => t && clean(t.topic)).map(t => {
    const sites = [...new Set(arr(t.sections).map(s => bare(s && s.host)).filter(Boolean))].sort((a, b) => (pos.get(a) ?? 99) - (pos.get(b) ?? 99));
    const status = G_STATUS[t.this_page] || 'CHECK';
    let act = String(t.fits_search || '').toUpperCase() === 'NO' ? 'OTHER' : action(status, sites.length, total);
    // Google shows another audience than the page serves: a missing topic that shares no word with the page is theirs.
    // compare() keeps it when the AI systems give the same point for the question (then it is not only Google's audience).
    let otherCandidate = false;
    if (act !== 'OTHER' && otherAudience && status === 'MISSING' && ownStems) {
      const w = [...stems(t.topic)].filter(x => !q.has(x));
      if (w.length && !w.some(x => ownStems.has(x))) otherCandidate = true;
    }
    const sec = status === 'PARTLY' ? (sections.find(s => s.heading === t.this_page_heading) || bestSection(sections, t.topic, query)) : null;
    const theyHaveNumber = arr(t.sections).some(s => /\d/.test(String(s && s.excerpt || '')));
    return { topic: clean(t.topic, 160), count: sites.length, total, sites: sites.map(named), ours: t.this_page_heading ? clean(t.this_page_heading, 200) : null,
      status, action: act, ...(otherCandidate ? { other_candidate: true } : {}), ...(sec && act === 'STRENGTHEN' ? { why: why(sec, { theyHaveNumber }) } : {}) };
  }).sort((a, b) => ORDER[a.action] - ORDER[b.action] || b.count - a.count);
  if (!keepCandidates) for (const r of rows) if (r.other_candidate) { r.action = 'OTHER'; delete r.other_candidate; }
  // Our own H2 sections that no ranking-page topic matches: what only we have, the edge to keep.
  const used = new Set(topics.map(t => clean(t && t.this_page_heading).toLowerCase()).filter(Boolean));
  const h = report && report.page_content && report.page_content.headings || {};
  const ours_only = topics.length ? [...new Set(arr(h.h2).map(x => clean(x, 200)).filter(x => x && !used.has(x.toLowerCase())))].slice(0, 8) : [];
  return { rows: rows.filter(r => r.action !== 'OTHER').slice(0, 15), other: rows.filter(r => r.action === 'OTHER').slice(0, 10).map(r => r.topic), ours_only, read, total };
}

// AI + Google: a point both give is the strongest signal. Marked on both sides, and those rows sort first in their group.
function linkAiGoogle(ai, google, query) {
  const q = stems(query || ''), key = t => new Set([...stems(t)].filter(w => !q.has(w)));
  for (const a of ai) { const ka = key(a.point);
    for (const g of google) { const kg = key(g.topic); if (!ka.size || !kg.size) continue;
      const small = ka.size <= kg.size ? ka : kg, big = small === ka ? kg : ka;
      if (share(small, big) >= 0.5 && a.action !== 'OTHER' && g.action !== 'OTHER') { a.ai_google = true; g.ai_google = true; } } }
  const by = (x, y) => ORDER[x.action] - ORDER[y.action] || (y.ai_google ? 1 : 0) - (x.ai_google ? 1 : 0) || y.count - x.count;
  ai.sort(by); google.sort(by);
}

// Everything for the two tables in one call (GET /checks/:id/brief).
function compare({ points = [], checked = 0, report = null, ownHtml = '', ownText = '', ownUrl = '', query = '', otherAudience = false } = {}) {
  const sections = ownSections(ownHtml, ownUrl);
  const ai = aiRows(points, ownText, checked, { sections, query });
  const g = googleRows(report, { sections, ownText, query, otherAudience, keepCandidates: true });
  linkAiGoogle(ai, g.rows, query);
  // Another audience: only when the AI systems do not give the same point for the question.
  for (const r of g.rows) if (r.other_candidate) { if (!r.ai_google) { r.action = 'OTHER'; g.other.push(r.topic); } delete r.other_candidate; }
  g.rows = g.rows.filter(r => r.action !== 'OTHER');
  return { ai: { rows: ai, total: Number(checked) || 0, edge: sections.length ? edgeOf(sections, arr(points).map(p => p && p.point || ''), query) : [] }, google: g };
}

module.exports = { aiRows, googleRows, coverage, ownSections, why, compare, linkAiGoogle };
