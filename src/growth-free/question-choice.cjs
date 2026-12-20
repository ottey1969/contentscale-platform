'use strict';
// A more specific question for a Free Growth check (owner 2026-12-20: "ik heb mijn h1 genomen, maar kon de h1 van allemaal
// zijn, top 3 bijvoorbeeld en er een vraag van laten maken").
// A broad search term mixes audiences (for "content at scale": digital asset management, a software product, SEO), so
// "what they have together" says little. Candidate questions come from three places:
//   YOUR_H1  what your page answers            TOP3  what Google rewards now (titles of the top 3)
//   PAA      what searchers ask literally (People also ask, already found by the check)
// Each candidate is searched once in Google and labelled: FITS your page, PARTLY, or OTHER (another audience).
// The label is judged on what Google shows for that question, compared with your page's H1 and H2s. Without a model,
// shared words decide; a failed search is UNCHECKED, never guessed. Nothing here is invented: the titles are Google's,
// the questions are candidates for the owner to choose from.
const { stems } = require('../prewrite-quality.cjs');

const arr = x => Array.isArray(x) ? x : [];
const clean = (s, n = 300) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
// "What Is Content at Scale? | DAM Dictionary" → "What Is Content at Scale?"
const title = t => clean(String(t || '').split(/\s+[|·–—-]\s+/)[0], 160);
const FROM = new Set(['YOUR_H1', 'TOP3', 'PAA']), FIT = new Set(['FITS', 'PARTLY', 'OTHER']);
const isQuestion = t => /\?\s*$/.test(t) && t.length >= 12 && t.length <= 160;
const fold = t => clean(t).toLowerCase().replace(/[?!.]+$/, '');

function inputs(report) {
  const h = report && report.page_content && report.page_content.headings || {};
  const leads = arr(report && report.search_discovery && report.search_discovery.leads).filter(l => l && l.title)
    .sort((a, b) => (Number(a.serp_position) || 99) - (Number(b.serp_position) || 99));
  const cq = report && report.customer_question || {};
  const paa = [...new Set([cq.text, ...arr(cq.others).map(o => o && o.text)].map(x => clean(x, 160)).filter(Boolean))];
  return { own_h1: clean(arr(h.h1)[0], 200), own_h2: arr(h.h2).map(x => clean(x, 160)).filter(Boolean).slice(0, 20),
    top3: leads.slice(0, 3).map(l => title(l.title)).filter(Boolean), paa, used: clean(cq.text, 160) };
}

function suggestPrompt(i, query, language) {
  return ['Write candidate questions for a search check of ONE existing page. Return JSON only: {"questions":[{"text":"…?","from":"YOUR_H1|TOP3|PAA"}]}.',
    'Write exactly three questions a real searcher would type into Google, each ending with "?", in ' + (language || 'the language of the page') + '.',
    'One from each source: YOUR_H1 = turn the page H1 into the question it answers; TOP3 = the question the top 3 Google titles answer together; PAA = the People-also-ask question that is closest to the page.',
    'Be more specific than the broad search term. Do not repeat the search term alone. Do not invent facts, years or brands that are not in the input.',
    'Search term: ' + JSON.stringify(query), 'Page H1: ' + JSON.stringify(i.own_h1), 'Page H2s: ' + JSON.stringify(i.own_h2),
    'Top 3 Google titles: ' + JSON.stringify(i.top3), 'People also ask: ' + JSON.stringify(i.paa)].join('\n');
}
function labelPrompt(i, list) {
  return ['Label whether each question below serves the same audience as ONE page. Return JSON only: {"labels":[{"i":0,"fit":"FITS|PARTLY|OTHER","reason":"who Google shows, in a few words"}]}.',
    'Judge only on what Google shows for each question (the titles), compared with the page. FITS = the results are for the same reader and need as the page; PARTLY = some are; OTHER = another audience, product or field.',
    'Page H1: ' + JSON.stringify(i.own_h1), 'Page H2s: ' + JSON.stringify(i.own_h2),
    ...list.map((q, n) => 'Question ' + n + ': ' + JSON.stringify(q.text) + '\nGoogle titles: ' + JSON.stringify(q.titles))].join('\n');
}
const parse = t => { try { return JSON.parse(String(t || '').replace(/^```(?:json)?|```$/g, '').trim()) } catch (e) { return null } };

// Without a model: the People-also-ask questions and a question-shaped H1, labelled by shared words with the page.
function byWords(i, titles, query) {
  const q = stems(query || ''), own = new Set([...stems([i.own_h1, ...i.own_h2].join(' '))].filter(w => !q.has(w) && w.length >= 3));
  const hits = titles.filter(t => [...stems(t)].some(w => own.has(w))).length;
  return !titles.length ? 'UNCHECKED' : hits >= Math.ceil(titles.length / 2) ? 'FITS' : hits ? 'PARTLY' : 'OTHER';
}

async function choose({ report, query = '', search, model = null, language = '' }) {
  const i = inputs(report), skip = new Set([fold(query), fold(i.used)].filter(Boolean));
  let cands = [];
  if (model) {
    try { const j = parse(await model.call(suggestPrompt(i, query, language), { maxOutputTokens: 800 }));
      cands = arr(j && j.questions).map(q => ({ text: clean(q && q.text, 160), from: String(q && q.from || '').toUpperCase() })).filter(q => FROM.has(q.from) && isQuestion(q.text)); } catch (e) {}
  }
  if (!cands.length) cands = [...(isQuestion(i.own_h1) ? [{ text: i.own_h1, from: 'YOUR_H1' }] : []), ...i.paa.map(t => ({ text: t, from: 'PAA' }))];
  const seen = new Set(), list = [];
  for (const c of cands) { const k = fold(c.text); if (!k || skip.has(k) || seen.has(k)) continue; seen.add(k); list.push(c); if (list.length >= 3) break; }
  // One Google search per question: what Google shows decides the label.
  for (const c of list) {
    try { const r = await search(c.text); c.titles = arr(r && r.leads).slice(0, 5).map(l => title(l && l.title)).filter(Boolean); c.searched = true; }
    catch (e) { c.titles = []; c.searched = false; }
  }
  let labels = null;
  const checked = list.filter(c => c.searched && c.titles.length);
  if (model && checked.length) {
    try { const j = parse(await model.call(labelPrompt(i, checked), { maxOutputTokens: 600 }));
      labels = new Map(arr(j && j.labels).filter(l => l && FIT.has(String(l.fit).toUpperCase())).map(l => [Number(l.i), { fit: String(l.fit).toUpperCase(), reason: clean(l.reason, 160) }])); } catch (e) {}
  }
  const questions = list.map(c => {
    if (!c.searched || !c.titles.length) return { text: c.text, from: c.from, fit: 'UNCHECKED', titles: [] };
    const l = labels && labels.get(checked.indexOf(c));
    return { text: c.text, from: c.from, fit: l ? l.fit : byWords(i, c.titles, query), ...(l && l.reason ? { reason: l.reason } : {}), titles: c.titles.slice(0, 3) };
  });
  return { status: questions.length ? 'DONE' : 'NONE', questions, made_at: new Date().toISOString(), judged_by: labels ? 'MODEL' : 'WORDS' };
}

module.exports = { inputs, choose, title };
