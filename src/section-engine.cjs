'use strict';
// One section engine for the AI Writer Lab and the Pre-Write list section (owner 2026-12-30: "de lab was een externe
// test, daar het beter is moeten we het toevoegen, maar ook toch parat laten in de ai schrijf lab … moet dat in een keer
// voor prewrite en lab gelden"). Same points, same pages, same prompt, same code check, same judge, same repair rounds.
// The caller passes the model call; Pre-Write passes one that keeps to its cost guard.
const lab = require('./ai-writer-lab.cjs');

const arr = x => Array.isArray(x) ? x : [];
const MAX_PASTE = 30000;
const str = (x, n) => String(x == null ? '' : x).slice(0, n);

// Judgments and duplicate groups are remembered per item text; bounded so a long-running server does not grow.
const JUDGED = new Map(), DEDUPED = new Map();
const remember = (map, k, v) => { if (map.size > 5000) map.clear(); map.set(k, v); };
const jkey = (points, i) => { const p = arr(points).find(x => x.id === i.id) || {}; return p.point + '|' + i.heading + '|' + arr(i.texts).join(' '); };

// The pages a check needs: the read pages plus the business's own facts as one page.
function withOwnPage(pages, facts) { const own = lab.ownPage(facts); return own ? arr(pages).filter(p => p.url !== lab.OWN_URL).concat([own]) : arr(pages); }

// The code check, then the judge: is every approved item about its point, does a sentence say more than its source,
// do two items say the same? An approved item needs a verdict whenever a judge is configured: when the call fails (or
// the cost guard refuses it), the item is not approved ("not_reviewed") and goes back to the writer.
// Naming the source is mechanical (live brief #222, 2026-12-30: one write, three competitor points rejected unnamed): an
// item that rests on a competitor page and does not name it gets "Según <site>," before its first sentence. A sentence in
// the first person on such a page is never repaired this way; the check sends it back.
const ATTR = require('./competitor-attribution.cjs');
const LEAD = { es: s => 'Según ' + s + ', ', nl: s => 'Volgens ' + s + ': ', en: s => 'According to ' + s + ', ' };
const siteOf = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };
// A competitor is a site, not one address (live brief #224: www, another page or a slash hid aviiperu.com).
const competitorSite = points => { const hosts = new Set(arr(points).flatMap(p => Object.entries(p && p.kinds || {}).filter(([, k]) => k === 'competitor').map(([u]) => siteOf(u))).filter(Boolean));
  return u => hosts.has(siteOf(u)); };
function attribute(drafts, ctx) {
  const lang = lab.langOf(ctx.language), lead = LEAD[lang] || LEAD.en;
  const kinds = competitorSite(ctx.points);
  const text = u => (arr(ctx.pages).find(p => p.url === u) || {}).text || '';
  return arr(drafts).map(d => !d || !Array.isArray(d.items) ? d : Object.assign({}, d, { items: d.items.map(it => {
    if (ATTR.itemIssue(it, kinds) !== 'competitor_not_attributed') return it;
    const ss = arr(it.sentences), first = ss[0] || {}, site = siteOf(first.source_url);
    if (!site || !kinds(first.source_url) || !first.text) return it;
    // A first word the page also writes in lower case loses its capital ("Las agencias" → "las agencias"); a name keeps it.
    const w = (String(first.text).match(/^\S+/) || [''])[0], page = ' ' + text(first.source_url).toLowerCase() + ' ';
    const body = w && page.includes(' ' + w.toLowerCase() + ' ') && w !== w.toUpperCase() ? w.charAt(0).toLowerCase() + String(first.text).slice(1) : String(first.text);
    return Object.assign({}, it, { sentences: [Object.assign({}, first, { text: lead(site) + body })].concat(ss.slice(1)) });
  }) }));
}

async function judgedCheck(drafts, ctx, call) {
  drafts = attribute(drafts, ctx);
  let r = lab.check(drafts, ctx), judged = {};
  if (!call) return r;
  const unreviewed = new Set();
  for (let round = 0; round < 3; round++) {
    const kept = r.items.filter(i => i.kept), open = kept.filter(i => !JUDGED.has(jkey(ctx.points, i)) && !unreviewed.has(jkey(ctx.points, i)));
    if (open.length) {
      const prompt = lab.judgePrompt({ points: ctx.points, result: Object.assign({}, r, { items: open }), language: ctx.language, business: ctx.business, nameCompetitors: ctx.nameCompetitors !== false });
      let raw = null;
      try { raw = await call(prompt, { json: true, maxTokens: 1200, label: 'judge' }); } catch (e) { raw = null; }
      if (raw == null) for (const i of open) unreviewed.add(jkey(ctx.points, i));
      else {
        const j = lab.judgeAll(raw, ctx.points.map(p => p.id));
        for (const i of open) remember(JUDGED, jkey(ctx.points, i), { off: j.off.includes(i.id), drop: j.drop[i.id] || [], same: j.same[i.id] || 0 });
      }
    }
    const off = [], drop = {}, same = {};
    for (const i of kept) { const v = JUDGED.get(jkey(ctx.points, i)) || {}; if (v.off) off.push(i.id); else { if (arr(v.drop).length) drop[i.id] = v.drop; if (v.same && kept.some(k => k.id === v.same)) same[i.id] = v.same; } }
    if (!off.length && !Object.keys(drop).length && !Object.keys(same).length) break;
    judged = lab.judgedKeys(r, off, judged, drop, same);
    r = lab.check(drafts, Object.assign({}, ctx, { judged }));
  }
  // Then every approved item side by side (remembered per set): the best of each group stays.
  for (let round = 0; round < 2; round++) {
    const kept = r.items.filter(i => i.kept && !unreviewed.has(jkey(ctx.points, i))), sig = kept.map(i => i.id + '|' + i.heading).sort().join('\n');
    if (kept.length < 2) break;
    if (!DEDUPED.has(sig)) { let g = []; try { g = lab.dedupeOf(await call(lab.dedupePrompt({ result: r, language: ctx.language }), { json: true, maxTokens: 400, label: 'judge' }), kept.map(i => i.id)); } catch (e) { g = []; } remember(DEDUPED, sig, g); }
    const groups = DEDUPED.get(sig), same = {};
    const score = i => lab.quality({ heading: i.heading, sentences: arr(i.texts).map(t => ({ text: t })) }, ctx.language);
    for (const g of groups) { const items = g.map(id => kept.find(i => i.id === id)).filter(Boolean); if (items.length < 2) continue;
      const best = items.reduce((a, b) => score(b) > score(a) ? b : a); for (const i of items) if (i !== best) same[i.id] = best.id; }
    if (!Object.keys(same).length) break;
    judged = lab.judgedKeys(r, [], judged, {}, same);
    r = lab.check(drafts, Object.assign({}, ctx, { judged }));
  }
  if (unreviewed.size) {
    const off = r.items.filter(i => i.kept && unreviewed.has(jkey(ctx.points, i)) && !JUDGED.has(jkey(ctx.points, i))).map(i => i.id);
    if (off.length) {
      r = lab.check(drafts, Object.assign({}, ctx, { judged: lab.judgedKeys(r, off, judged, {}, {}) }));
      for (const i of r.items) if (off.includes(i.id) && !i.kept) i.reasons = ['not_reviewed'];
    }
  }
  return r;
}

// Write a section: the first round writes every point (or, with a pool, only the open ones), then up to two repair
// rounds for the points still open, each with the reason it was rejected. `call(prompt, {label})` is the model;
// `morePages(draft)` may read pages a writer named (Perplexity). Returns the check result and what was written.
// A long page in the prompt: the sentences about the points that link to it, in page order, up to `max` characters (the
// start of the page first when nothing matches). The check still reads the whole page.
const fold = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const wordsOf = t => new Set(fold(t).split(/[^a-z0-9]+/).filter(w => w.length >= 4).map(w => w.slice(0, 6)));
function focus(pages, points, max) {
  if (!max) return pages;
  return arr(pages).map(p => {
    const text = String(p && p.text || '');
    if (p.url === lab.OWN_URL || text.length <= max) return p;
    const want = wordsOf(arr(points).filter(q => arr(q.links).includes(p.url)).map(q => q.point + ' ' + arr(q.said).map(x => x.excerpt).join(' ')).join(' ') || arr(points).map(q => q.point).join(' '));
    const parts = text.split(/(?<=[.!?])\s+/);
    const scored = parts.map((t, i) => { let n = 0; for (const w of wordsOf(t)) if (want.has(w)) n++; return { i, n, t }; }).filter(x => x.n > 0).sort((a, b) => b.n - a.n || a.i - b.i);
    const keep = new Set(); let len = 0;
    for (const x of scored) { if (len + x.t.length + 1 > max) continue; keep.add(x.i); len += x.t.length + 1; }
    if (!keep.size) return Object.assign({}, p, { text: text.slice(0, max) });
    return Object.assign({}, p, { text: parts.filter((_, i) => keep.has(i)).join(' ') });
  });
}

async function write({ question, language, points, checked, pages, facts = [], business, nameCompetitors = true, voice = 'i', call, judge = call, pool = [], by = 'Gemini', readPages = true, morePages = null, rounds = 3, promptPageChars = 0 }) {
  const parse = x => Object.assign(lab.parseWritten(x.text), { by: x.by });
  const drafts = arr(pool).map(parse), added = [];
  let all = withOwnPage(pages, facts);
  const ctx = () => ({ pages: all, points, question, language, checked, business, nameCompetitors });
  let result = drafts.length ? await judgedCheck(drafts, ctx(), judge) : null, repairs = 0;
  for (let round = 0; round < rounds; round++) {
    const opts = { question, language, points, checked, pages: readPages ? focus(all, points, promptPageChars) : null, voice, facts, business, nameCompetitors };
    const prompt = !result ? lab.writePrompt(opts) : lab.repairPrompt(Object.assign({ result }, opts));
    if (!prompt) break;
    let raw;
    try { raw = await call(prompt, { maxTokens: 8192, label: round || result ? 'repair' : 'write' }); } catch (e) { break; }
    if (raw == null) break;
    const label = by + (round ? ' herstel ' + round : '');
    added.push({ by: label, text: str(raw, MAX_PASTE) }); drafts.push(parse({ by: label, text: raw }));
    if (round) repairs++;
    if (morePages) all = all.concat(arr(await morePages(drafts[drafts.length - 1], all)));
    result = await judgedCheck(drafts, ctx(), judge);
  }
  return { result, added, rounds: repairs, pages: all };
}

// The Lab result as the list section of a brief: the approved items with their point, the open points, and why.
// Own facts are the business itself: no link to them.
function toBrief(result, points) {
  const r = result || {}, sec = r.section || { items: [], checked: {} }, chosen = arr(r.chosen);
  const items = arr(sec.items).map((it, k) => {
    const c = chosen.find(x => String(x.heading || '').trim() === it.heading) || chosen[k] || {};
    return Object.assign({}, it, { point_id: c.point_id, sources: arr(it.sources).filter(s => s && s.url !== lab.OWN_URL) });
  });
  const done = new Set(arr(r.items).filter(i => i.kept || i.covered_by).map(i => i.id));
  const missing = arr(points).map(p => p.id).filter(id => !done.has(id));
  // In the words the brief already uses for an open point (writer view), with each check that failed as a detail.
  const UNCONFIRMED = new Set(['off_point', 'heading_overclaim', 'overclaim']);
  const gapOf = i => !i ? 'omitted' : arr(i.reasons).includes('not_reviewed') ? 'review_unavailable' : arr(i.reasons).some(x => UNCONFIRMED.has(x)) ? 'unconfirmed' : 'validation';
  const gaps = Object.fromEntries(missing.map(id => [id, gapOf(arr(r.items).find(x => x.id === id))]));
  const failures = missing.flatMap(id => { const i = arr(r.items).find(x => x.id === id); return arr(i && i.reasons).map(rule => ({ point: id, attempt: 1, sentence: 0, rule })); });
  const out = { h2: sec.h2 || '', intro: missing.length ? '' : (sec.intro || ''), items, formatVersion: 2,
    checked: Object.assign({}, sec.checked, { missing, gaps, engine: 'lab' }, failures.length ? { failures } : {}, missing.length ? { reason: 'validation' } : {}) };
  if (arr(r.duplicates).length) out.checked.duplicates = r.duplicates;
  return out;
}

// Pre-Write's points (writer view: point, count, by, sources with excerpts, links {url}) as Lab points, each page
// marked official, competitor or neutral.
function pointsFromBrief(list, { isCompetitor = () => false } = {}) {
  return arr(list).filter(p => p && p.point).slice(0, 10).map((p, i) => {
    const links = [...new Set(arr(p.links).map(l => typeof l === 'string' ? l : l && l.url).filter(u => /^https?:\/\//.test(String(u || ''))))].slice(0, 5);
    return { id: i + 1, point: String(p.point).slice(0, 160), count: Math.max(0, Math.min(5, Number(p.count) || 0)),
      systems: arr(p.by || p.systems).slice(0, 5).map(s => String(s).slice(0, 40)),
      said: arr(p.sources).filter(s => s && s.excerpt).slice(0, 5).map(s => ({ system: String(s.label || '').slice(0, 40), excerpt: String(s.excerpt).slice(0, 220) })),
      links, kinds: Object.fromEntries(links.map(u => [u, lab.isOfficialLink(u) ? 'official' : isCompetitor(u) ? 'competitor' : 'neutral'])) };
  });
}

// Tests start from a clean memory.
const clearMemory = () => { JUDGED.clear(); DEDUPED.clear(); };

module.exports = { competitorSite, clearMemory, write, judgedCheck, toBrief, pointsFromBrief, withOwnPage, PAGE_CHARS: lab.PAGE_CHARS };
