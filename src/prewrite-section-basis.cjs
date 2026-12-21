'use strict';
const { contains } = require('./prewrite-passage.cjs');
// Owner 2026-12-18 ("Research extensively. Show selectively. Write specifically. Prove every recommendation."): why each
// H2 and each top opportunity beats what Google and the AI systems show, with passages the owner can check. Like the
// opening's answer_basis, a passage counts only when it appears word for word in the captured ranking page or AI answer;
// what cannot be found stays visible as a hypothesis, never as proof.

const instructions = `
Also return top-level section_basis for up to 6 H2s of definitive_outline (the ones where research shows a clear reason):
[{"h2":"exact H2 from definitive_outline","kind":"observed|potential|original","why":"one sentence in output language: what this section adds for the reader compared with the observed material","sources":[{"rank":1,"excerpt":"exact passage copied from that ranking page"},{"engine":"claude","excerpt":"exact passage copied from that observed AI answer"}]}]
kind observed: the section covers what rank 1 or the AI answers show, made more usable. potential: information that seems missing from the observed excerpts; say why. original: a new combination or application of the verified information (a route, a decision table, a checklist), never new facts.
Also return top-level opportunities: the 3 to 5 most important ways to beat the existing results, most important first:
[{"saw":"what the observed results offer","add":"what our page adds","why":"the reader benefit in one sentence","h2":"exact H2 where it goes","kind":"confirmed|potential|original","sources":[same shape as above]}]
Use at most 2 sources per item. Copy every excerpt exactly (20-220 characters, no URLs). Never invent sources. An item without a matching passage is allowed: give "sources":[] and it is shown as a hypothesis.
`;

const clean = s => typeof s === 'string' ? s.replace(/\s+/g, ' ').trim() : '';
const stems = s => [...new Set(clean(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').match(/[a-z0-9]{5,}/g) || [])];

// Only passages that actually appear in what was captured: a ranking page's text or a valid AI answer.
function checkRefs(refs, pages, scrapes, observations) {
  const out = [];
  for (const ref of (Array.isArray(refs) ? refs : []).slice(0, 2)) {
    const excerpt = clean(ref?.excerpt);
    if (excerpt.length < 20 || excerpt.length > 220 || /https?:/i.test(excerpt)) continue;
    if (ref.engine) {
      const row = Array.isArray(observations) && observations.find(x => x?.engine === ref.engine && x.checked && x.validation_status === 'valid');
      if (row && contains(row.answer_excerpt, excerpt)) out.push({ engine: row.engine, excerpt });
      continue;
    }
    const i = (Array.isArray(pages) ? pages : []).findIndex(p => Number(p?.rank) === Number(ref.rank));
    if (i < 0 || !contains(scrapes?.[i]?.text?.slice(0, Number(pages[i]?.rank ?? i+1)<=3 ? 24000 : 6000), excerpt)) continue;
    try {
      const url = new URL(pages[i].url);
      if (/^https?:$/.test(url.protocol) && url.hostname !== 'images.openai.com' && !url.username && !url.password)
        out.push({ rank: Number(pages[i].rank), url: url.href, excerpt });
    } catch {}
  }
  return out;
}

// "Confirmed gap" is a strong claim: only when at least three ranking pages were readable and none of them contains most
// of what we add. Otherwise it stays a potential gap.
function absentFromRanking(add, scrapes) {
  const words = stems(add);
  const read = (Array.isArray(scrapes) ? scrapes : []).map(s => clean(s?.text).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')).filter(t => t.length > 400);
  if (read.length < 3 || words.length < 2) return false;
  return read.every(text => words.filter(w => text.includes(w)).length / words.length < 0.6);
}

function resolveSections(input, outline, pages, scrapes, observations) {
  const h2s = (Array.isArray(outline) ? outline : []).map(x => clean(x?.h2)).filter(Boolean);
  const seen = new Set(), out = [];
  for (const row of (Array.isArray(input) ? input : []).slice(0, 8)) {
    const h2 = clean(row?.h2), why = clean(row?.why);
    if (!h2s.includes(h2) || seen.has(h2) || !why || why.length > 320 || /https?:/i.test(why)) continue;
    let kind = ['observed', 'potential', 'original'].includes(row.kind) ? row.kind : 'potential';
    const sources = checkRefs(row.sources, pages, scrapes, observations);
    // "Observed" needs something observed; without a matching passage it is a hypothesis.
    if (kind === 'observed' && !sources.length) kind = 'potential';
    seen.add(h2);
    out.push({ h2, kind, why, sources });
    if (out.length === 6) break;
  }
  return out;
}

function resolveOpportunities(input, outline, pages, scrapes, observations) {
  const h2s = (Array.isArray(outline) ? outline : []).map(x => clean(x?.h2)).filter(Boolean);
  const out = [];
  for (const row of (Array.isArray(input) ? input : []).slice(0, 8)) {
    const saw = clean(row?.saw), add = clean(row?.add), why = clean(row?.why);
    if (!saw || !add || !why || [saw, add, why].some(x => x.length > 320 || /https?:/i.test(x))) continue;
    if (out.some(x => x.add.toLowerCase() === add.toLowerCase())) continue;
    let kind = ['confirmed', 'potential', 'original'].includes(row.kind) ? row.kind : 'potential';
    if (kind === 'confirmed' && !absentFromRanking(add, scrapes)) kind = 'potential';
    const h2 = h2s.includes(clean(row.h2)) ? clean(row.h2) : '';
    out.push({ saw, add, why, h2, kind, sources: checkRefs(row.sources, pages, scrapes, observations) });
    if (out.length === 5) break;
  }
  return out;
}

module.exports = { instructions, checkRefs, resolveSections, resolveOpportunities, absentFromRanking };
