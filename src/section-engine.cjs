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
async function judgedCheck(drafts, ctx, call) {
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
async function write({ question, language, points, checked, pages, facts = [], business, nameCompetitors = true, voice = 'i', call, judge = call, pool = [], by = 'Gemini', readPages = true, morePages = null, rounds = 3 }) {
  const parse = x => Object.assign(lab.parseWritten(x.text), { by: x.by });
  const drafts = arr(pool).map(parse), added = [];
  let all = withOwnPage(pages, facts);
  const ctx = () => ({ pages: all, points, question, language, checked, business, nameCompetitors });
  let result = drafts.length ? await judgedCheck(drafts, ctx(), judge) : null, repairs = 0;
  for (let round = 0; round < rounds; round++) {
    const opts = { question, language, points, checked, pages: readPages ? all : null, voice, facts, business, nameCompetitors };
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

module.exports = { clearMemory, write, judgedCheck, toBrief, pointsFromBrief, withOwnPage, PAGE_CHARS: lab.PAGE_CHARS };
