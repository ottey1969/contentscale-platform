'use strict';
const { contains } = require('./prewrite-passage.cjs');
// Owner 2026-12-18: "als Perplexity 5 ingrediënten toont inclusief auteur, en Claude iets anders, 4 komen overeen … dan
// moeten we een tekst hebben dat alles samenvoegt." Per AI system: what it shows (the points), in which form (a list of
// five, prose, a table, steps), whether it names who said it, and how many sources it cites. Then one text in our own words
// that covers every point any system shows, with where it goes on the page.
//
// The model proposes points with passages; the code keeps a point only with a passage that appears word for word in that
// system's captured answer, and counts the systems from those passages. Form, length and source count come from the answer
// itself, never from the model. Never a claim about what an AI system "wants": only what it showed for this question.

const ENGINES = [
  { id: 'google', label: 'Google AI Overviews / Gemini' },
  { id: 'chatgpt', label: 'ChatGPT Search' },
  { id: 'perplexity', label: 'Perplexity' },
  { id: 'claude', label: 'Claude' },
  { id: 'copilot', label: 'Microsoft Copilot' }
];

const instructions = `
Also return top-level ai_answer_merge, built only from the observed AI answers above (never from what you expect a system to say):
{"points":[{"point":"one item or claim the answers show, in output language, max 120 characters","h2":"exact H2 from definitive_outline where it belongs, or \\"direct_answer\\"","sources":[{"engine":"google|chatgpt|perplexity|claude|copilot","excerpt":"exact passage copied from that system's answer"}]}],
 "attributions":[{"engine":"…","excerpt":"exact passage where that answer names who said it: an author, expert, organisation or publication"}],
 "merged_text":"one passage in output language and in your own words (no sentence copied from any answer) that combines EVERY point above, so a reader gets everything any system shows in one place; 60-160 words; no numbers, prices or names that are not in the answers",
 "place":"direct_answer or the exact H2 where merged_text goes"}
List up to 10 points, the point shown by the most systems first. Give one source per system that shows the point (up to 5). Copy every excerpt exactly (15-220 characters, no URLs). Systems without a captured answer are not mentioned.
`;

const clean = s => typeof s === 'string' ? s.replace(/\s+/g, ' ').trim() : '';
const fold = s => clean(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
const stems = s => [...new Set(fold(s).match(/[\p{L}\p{N}]{4,}/gu) || [])].map(w => w.slice(0, 6));
const label = id => (ENGINES.find(e => e.id === id) || {}).label || id;

function valid(observations) {
  const out = {};
  for (const o of Array.isArray(observations) ? observations : [])
    if (o && o.checked && o.validation_status === 'valid' && clean(o.answer_excerpt)) out[o.engine] = o;
  return out;
}

function passage(ref, answers) {
  const excerpt = clean(ref?.excerpt), row = answers[ref?.engine];
  if (!row || excerpt.length < 15 || excerpt.length > 220 || /https?:/i.test(excerpt)) return null;
  return contains(row.answer_excerpt, excerpt) ? { engine: row.engine, excerpt } : null;
}

// The form of an answer, measured from the answer itself.
function shapeOf(o) {
  const text = String(o?.answer_excerpt || '');
  const lines = text.split(/\n+/).map(x => x.trim()).filter(Boolean);
  const numbered = lines.filter(x => /^\d{1,2}[.)]\s+\S/.test(x)).length;
  const bullets = lines.filter(x => /^[-*•·]\s+\S/.test(x)).length;
  const table = lines.filter(x => (x.match(/\|/g) || []).length >= 2).length >= 3;
  const shape = table ? 'table' : numbered >= 3 ? 'steps' : bullets >= 3 ? 'list' : 'prose';
  return { shape, items: shape === 'steps' ? numbered : shape === 'list' ? bullets : 0,
    words: (clean(text).match(/[\p{L}\p{N}]+/gu) || []).length, numbers: /\d/.test(text.replace(/^\s*\d{1,2}[.)]/gm, '')),
    sources: Array.isArray(o?.source_urls) ? o.source_urls.length : 0, truncated: !!o?.answer_truncated };
}

// The pages an answer cites, as the system returned them (not verified): http(s) only, no duplicates (owner 2026-12-19:
// "Link the original sources" needs the sources next to each point).
function cited(o) {
  const out = [];
  for (const raw of Array.isArray(o?.source_urls) ? o.source_urls : []) {
    const url = clean(raw);
    try { if (!/^https?:$/.test(new URL(url).protocol)) continue; } catch { continue; }
    if (!out.includes(url)) out.push(url);
    if (out.length === 8) break;
  }
  return out;
}

// Our own words: no run of 10 words that appears in one of the answers.
function copied(text, answers) {
  const w = fold(text).match(/[\p{L}\p{N}]+/gu) || [];
  const bodies = Object.values(answers).map(o => ' ' + (fold(o.answer_excerpt).match(/[\p{L}\p{N}]+/gu) || []).join(' ') + ' ');
  for (let i = 0; i + 10 <= w.length; i++) {
    const run = ' ' + w.slice(i, i + 10).join(' ') + ' ';
    if (bodies.some(b => b.includes(run))) return true;
  }
  return false;
}

function covers(text, point) {
  const t = fold(text), s = stems(point);
  return s.length > 0 && s.filter(x => t.includes(x)).length / s.length >= 0.5;
}

function resolve(proposed, observations, outline) {
  const answers = valid(observations);
  const h2s = (Array.isArray(outline) ? outline : []).map(x => clean(x?.h2)).filter(Boolean);
  const placeOf = h => h2s.includes(clean(h)) ? clean(h) : 'direct_answer';
  const engines = ENGINES.map(e => {
    const o = answers[e.id];
    return o ? { engine: e.id, label: e.label, checked: true, ...shapeOf(o), urls: cited(o) } : { engine: e.id, label: e.label, checked: false };
  });
  const p = proposed && typeof proposed === 'object' ? proposed : {};
  const points = [];
  for (const row of (Array.isArray(p.points) ? p.points : []).slice(0, 14)) {
    const point = clean(row?.point);
    if (!point || point.length > 160 || /https?:/i.test(point)) continue;
    if (points.some(x => fold(x.point) === fold(point))) continue;
    const sources = [];
    for (const ref of Array.isArray(row.sources) ? row.sources.slice(0, 6) : []) {
      const hit = passage(ref, answers);
      if (hit && !sources.some(s => s.engine === hit.engine)) sources.push(hit);
    }
    if (!sources.length) continue; // a point no captured answer shows is not an AI observation
    points.push({ point, h2: placeOf(row.h2), engines: sources.map(s => s.engine), sources });
  }
  points.sort((a, b) => b.engines.length - a.engines.length);
  points.splice(10);
  const attributions = [];
  for (const ref of Array.isArray(p.attributions) ? p.attributions.slice(0, 8) : []) {
    const hit = passage(ref, answers);
    if (hit && !attributions.some(a => a.engine === hit.engine)) attributions.push(hit);
  }
  for (const e of engines) if (e.checked) e.attribution = (attributions.find(a => a.engine === e.engine) || {}).excerpt || '';
  let text = clean(p.merged_text);
  if (text.length > 1400 || /https?:/i.test(text) || copied(text, answers)) text = '';
  const merged = text ? { text, place: placeOf(p.place),
    covered: points.filter(x => covers(text, x.point)).length,
    missing: points.filter(x => !covers(text, x.point)).map(x => x.point) } : null;
  return { checked: engines.filter(e => e.checked).length, engines, points: points.length ? points : [], merged: points.length ? merged : null };
}

module.exports = { ENGINES, instructions, resolve, shapeOf, copied, cited, label };
