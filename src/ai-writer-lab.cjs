'use strict';
// AI writing lab (owner 2026-12-25): "ik wil het in owner, losstaand, met het plakken van 5 systemen, automatisch mits api
// bestaat knop … en ik wil een prompt voor ai die zo duidelijk moet zijn dat er geen misverstand kan ontstaan … de uitkomst
// moet eigenlijk automatisch en een prompt voor extern zelfde werken".
//
// One flow, owner only, apart from the client briefs:
//   1. the question and the answers of the five AI systems (pasted, or fetched where a provider API key exists);
//   2. the points: what the answers show, with which systems give each point and the pages they cite (code keeps a point
//      only with a passage that is word for word in that system's answer: prewrite-ai-merge.resolve);
//   3. ONE prompt to write the list section. The automatic way adds the text of the pages we read; the external way tells
//      the AI to open the pages itself. Rules, format and example are the same characters in both;
//   4. ONE reader for what comes back (from Gemini, Perplexity or an AI the owner pasted it into) and ONE check: every
//      sentence against the page it names (prewrite-list-section.verify). The pasted section never contains the passages.
// Nothing here is stored, and nothing reaches a client brief.
const merge = require('./prewrite-ai-merge.cjs');
const answers = require('./growth-free/ai-answers.cjs');
const LS = require('./prewrite-list-section.cjs');
const { isOfficial } = require('./prewrite-competitor-links.cjs');

// The five systems: the paste ids of the AI answers, the ids of the merge, their names.
const SYSTEMS = [
  { id: 'google_aio', merge: 'google', label: 'Google AI Overviews / Gemini' },
  { id: 'chatgpt', merge: 'chatgpt', label: 'ChatGPT Search' },
  { id: 'perplexity', merge: 'perplexity', label: 'Perplexity' },
  { id: 'claude', merge: 'claude', label: 'Claude' },
  { id: 'copilot', merge: 'copilot', label: 'Microsoft Copilot' }];
const LANGS = { en: 'English', nl: 'Dutch', es: 'Spanish' };
const SOURCE = { en: 'Source', nl: 'Bron', es: 'Fuente' };
const MAX_POINTS = 10, LINKS_PER_POINT = 4;

// A whole documentation page, not its first 8,000 characters (owner 2026-12-25: the Spanish Google guide is ~25,000).
const PAGE_CHARS = 60000;
const arr = x => Array.isArray(x) ? x : [];
const clean = (s, n = 4000) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n);
const langOf = l => Object.hasOwn(LANGS, String(l || '').slice(0, 2).toLowerCase()) ? String(l).slice(0, 2).toLowerCase() : 'en';
const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, '') } catch (e) { return '' } };
// A trailing backslash ("…?hl=es\\" or its %5C) is markdown escaping, not another page (owner 2026-12-25).
const stripTracking = u => { try { const x = new URL(String(u || '').trim().replace(/(?:\\|%5C)+$/i, '')); for (const k of [...x.searchParams.keys()]) if (/^utm_|^srsltid$|^authuser$/i.test(k)) x.searchParams.delete(k); return x.href.replace(/(?:\\|%5C)+$/i, '').replace(/\?$/, '') } catch (e) { return '' } };

// 1. The pasted (or fetched) answers as observations for the merge. An answer that is no real answer (the prompt pasted
// back, a placeholder) is reported and not used.
function observationsOf(texts, question) {
  const out = [], report = [];
  for (const s of SYSTEMS) {
    const raw = String(texts && texts[s.id] || '').trim();
    if (!raw) { report.push({ id: s.id, label: s.label, status: 'EMPTY' }); continue; }
    const p = answers.parseAiAnswer(raw, { query: question, question });
    if (p.validation_status !== 'valid') { report.push({ id: s.id, label: s.label, status: 'INVALID', reason: p.error_message || p.error_reason || '' }); continue; }
    const urls = [...new Set(p.sources.map(stripTracking).filter(Boolean))];
    out.push({ engine: s.merge, checked: true, validation_status: 'valid', answer_excerpt: p.answer, source_urls: urls });
    report.push({ id: s.id, label: s.label, status: 'OK', words: p.answer.split(/\s+/).length, sources: urls.length });
  }
  return { observations: out, report };
}

// 2. The model proposes the points with a passage per system; resolve() keeps only passages that are in the answer.
function pointsPrompt(question, language, observations) {
  const blocks = observations.map(o => '### ' + o.engine + '\n' + clean(o.answer_excerpt, 6000)).join('\n\n');
  return ['List the points that these AI answers give to the question ' + JSON.stringify(question) + '. Write each point in ' + LANGS[langOf(language)] + '.',
    'Return JSON only: {"points":[{"point":"one point, max 120 characters","sources":[{"engine":"google|chatgpt|perplexity|claude|copilot","excerpt":"exact passage from that answer, 15-220 characters, copied character for character"}]}]}',
    'Rules: up to ' + MAX_POINTS + ' points, the point given by the most answers first. One source per answer that gives the point. Copy every excerpt exactly. Only points the answers below give; never what you expect a system to say.',
    '', blocks].join('\n');
}
function pointsOf(proposed, observations, rankingHosts = [], { officialOnly = false } = {}) {
  const m = merge.resolve(proposed, observations, []);
  const urlsOf = id => (observations.find(o => o.engine === id) || {}).source_urls || [];
  const ranking = new Set(arr(rankingHosts).map(h => String(h).replace(/^www\./, '').toLowerCase()));
  // No links to competitors (AGENTS.md): a page of a site that ranks in Google for the question is never a source here,
  // unless it is an official source (Google's own documentation, a government site).
  // Official only (default in the lab, owner 2026-12-25): an agency that does not rank in the top 10 for this exact
  // question is still a competitor (consultoresia.com for a Spanish GEO question).
  const allowed = u => { const h = hostOf(u); return h && (isOfficial(u) || (!officialOnly && ![...ranking].some(r => h === r || h.endsWith('.' + r)))); };
  return m.points.slice(0, MAX_POINTS).map((p, i) => {
    const count = new Map();
    for (const e of p.engines) for (const u of urlsOf(e)) if (allowed(u)) count.set(u, (count.get(u) || 0) + 1);
    const links = [...count].sort((a, b) => b[1] - a[1]).slice(0, LINKS_PER_POINT).map(([url]) => url);
    return { id: i + 1, point: p.point, count: p.engines.length, systems: p.engines.map(e => (SYSTEMS.find(s => s.merge === e) || {}).label || e),
      said: p.sources.map(s => ({ system: (SYSTEMS.find(x => x.merge === s.engine) || {}).label || s.engine, excerpt: clean(s.excerpt, 220) })), links };
  });
}

// 3. The prompt: the same rules, format and example for the automatic way and for an external AI.
function writePrompt({ question, language, points, checked, pages = null }) {
  const lang = langOf(language), L = LANGS[lang], src = SOURCE[lang];
  const list = arr(points).map(p => [p.id + '. ' + p.point + ' — given by ' + p.count + ' of ' + checked + ' AI systems (' + p.systems.join(', ') + ')',
    ...arr(p.said).map(s => '   ' + s.system + ' said: "' + s.excerpt + '"'),
    '   Pages you may use: ' + (p.links.length ? p.links.join(' , ') : 'none (write NOT CONFIRMED for this point)')].join('\n'));
  const how = pages
    ? ['- The text of each page, between PAGE and END PAGE below. Use only these texts; do not use anything you know or find elsewhere.']
    : ['- Before you write, open every page in the lists yourself and read it. Use only what is on those pages; do not use anything you know or find elsewhere.'];
  const out = [
    'TASK',
    'Write one list section for a web page. Write everything in ' + L + '. The question of the searcher: ' + JSON.stringify(clean(question, 300)) + '.',
    '',
    'WHAT YOU GET',
    '- ' + arr(points).length + ' points from the answers of ' + checked + ' AI systems. Per point: how many systems give it, what each system said, and the pages you may use as source.',
    ...how,
    '',
    'RULES (follow every rule; when you cannot meet a rule for a point, write NOT CONFIRMED for that point)',
    '1. Write one item per point, in the order and with the numbers given. Do not add, merge or skip points.',
    '2. Combine what the AI systems say: write what they agree on. A detail that only one system gives goes in only when a listed page states it.',
    '3. Every fact must be on the page you give as ' + src + ': no number, price, name, date, percentage or claim that is not on that page.',
    '4. Use only the pages listed for that point. Never another page, never a page you found yourself.',
    '5. Heading: 3 to 8 words, starts with a verb, says what to do.',
    '6. Text: 2 or 3 sentences in your own words. The first sentence states the point itself. Never copy a sentence from a page or from an AI answer.',
    '7. Passage: copy 8 to 40 words exactly as they stand on the ' + src.toLowerCase() + ' page, in the language of that page. Do not translate it, do not shorten words. It proves the item.',
    '8. ' + src + ': one page from the list of that point, as [site](full URL).',
    '9. When no listed page states the point: write only the number and NOT CONFIRMED for that item.',
    '10. Answer with the section in the format below and then the CHECK block. Nothing before it, nothing after it, no explanation.',
    '',
    'FORMAT (copy it exactly; replace each part between < and >)',
    '## <the question as a searcher asks it>',
    '<1 or 2 sentences that answer the question directly>',
    '',
    '1. **<heading>**',
    '<sentence 1> <sentence 2> <sentence 3>',
    'Passage: "<exact words from the ' + src.toLowerCase() + ' page>"',
    src + ': [<site>](<full URL>)',
    '',
    '2. NOT CONFIRMED',
    '',
    'CHECK',
    '1. Confirmed by <site>',
    '2. NOT CONFIRMED',
    '',
    'EXAMPLE OF ONE ITEM (only the form; another topic)',
    '1. **Clean the gutters twice a year**',
    'Blocked gutters let rain run down the wall. Cleaning them in spring and autumn keeps the water flowing to the drain.',
    'Passage: "Clean your gutters at least twice a year, in spring and in autumn."',
    src + ': [example.org](https://example.org/gutters)',
    '',
    'POINTS',
    ...list];
  if (pages) for (const p of arr(pages)) out.push('', 'PAGE ' + p.url, clean(p.text, PAGE_CHARS), 'END PAGE');
  return out.join('\n');
}

// 4a. One reader for every answer to that prompt: Gemini, Perplexity or an AI the owner pasted it into.
function parseWritten(text) {
  const t = String(text || '').replace(/\r/g, '').replace(/^```[a-z]*\n?|```\s*$/gm, '');
  const body = t.split(/^\s*CHECK\s*$/m)[0];
  const h2 = clean((/^\s*##\s+(.+)$/m.exec(body) || [])[1], 200);
  const starts = [...body.matchAll(/^\s*(\d{1,2})\.\s+(.*)$/gm)];
  const intro = clean(body.slice(body.indexOf(h2) + h2.length, starts.length ? starts[0].index : undefined).replace(/^#+.*$/m, ''), 500);
  const items = [], missing = [];
  starts.forEach((m, i) => {
    const id = Number(m[1]), first = m[2].trim();
    const block = body.slice(m.index + m[0].length, i + 1 < starts.length ? starts[i + 1].index : undefined);
    if (/^NOT CONFIRMED\b/i.test(first) || /NIET BEVESTIGD|NO CONFIRMADO/i.test(first)) { missing.push(id); return; }
    const heading = clean(first.replace(/^\*\*|\*\*$/g, ''), 200);
    const lines = block.split('\n').map(x => x.trim()).filter(Boolean);
    const passage = clean(((lines.find(l => /^passage\s*:/i.test(l)) || '').replace(/^passage\s*:\s*/i, '')).replace(/^["“”']+|["“”']+$/g, ''), 600);
    const srcLine = lines.find(l => /^(source|bron|fuente)\s*:/i.test(l)) || '';
    const url = stripTracking(((/\((https?:\/\/[^)\s]+)\)/.exec(srcLine) || /(https?:\/\/\S+)/.exec(srcLine) || [])[1]) || '');
    const prose = clean(lines.filter(l => !/^(passage|source|bron|fuente)\s*:/i.test(l)).join(' '), 1500);
    const sentences = prose.split(/(?<=[.!?])\s+(?=[\p{Lu}0-9"“])/u).map(x => x.trim()).filter(Boolean)
      .map(s => ({ text: s, source_url: url, evidence: passage }));
    items.push({ point_id: id, heading, sentences });
  });
  return { h2, intro, items, missing };
}

// 4a. An external AI may number its items 1, 2, 3… while they are about points 4, 6, 7 (owner 2026-12-25). Each item goes
// to the point it writes about: the one with the most words in common.
// A number that fits as well as any other stays. Points without an item are reported as missing.
const words = t => new Set(String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[a-z0-9]{4,}/g) || []);
function realign(draft, points) {
  const ps = arr(points); if (!ps.length) return draft;
  const pw = new Map(ps.map(p => [p.id, words([p.point, ...arr(p.said).map(s => s.excerpt)].join(' '))]));
  // A word many points share says little; a long point does not win by its length.
  const df = new Map(); for (const q of pw.values()) for (const x of q) df.set(x, (df.get(x) || 0) + 1);
  const score = (item, p) => { const w = words([item.heading, ...item.sentences.map(s => s.text)].join(' ')), q = pw.get(p.id); let n = 0; for (const x of w) if (q.has(x)) n += 1 / (df.get(x) || 1); return q.size ? n / Math.sqrt(q.size) : 0; };
  const used = new Set(), out = [];
  const plans = draft.items.map((item, i) => {
    const url = (item.sentences[0] || {}).source_url || '';
    // The content decides; a listed page only breaks a tie (owner 2026-12-25: an item about point 9 that cited a page of
    // point 1 was given point 1). An item on a page not listed for its point is dropped by the check afterwards.
    const scored = ps.map(p => ({ id: p.id, s: score(item, p) + (url && arr(p.links).includes(url) ? 0.001 : 0) })).sort((a, b) => b.s - a.s);
    return { i, item, scored };
  }).sort((a, b) => (b.scored[0] || { s: 0 }).s - (a.scored[0] || { s: 0 }).s);
  for (const pl of plans) {
    const own = pl.scored.find(x => x.id === pl.item.point_id);
    const best = pl.scored.find(x => !used.has(x.id));
    const id = own && !used.has(own.id) && (!best || own.s >= best.s) ? own.id : best ? best.id : pl.item.point_id;
    used.add(id); out[pl.i] = Object.assign({}, pl.item, { point_id: id });
  }
  const items = out.filter(Boolean);
  const missing = ps.map(p => p.id).filter(id => !items.some(i => i.point_id === id));
  return Object.assign({}, draft, { items, missing });
}

// 4b. One check: code compares every sentence with the page it names (the page must have been read).
function check(draft, { pages, points, question, language }) {
  draft = realign(draft, points);
  const reasons = [];
  const out = LS.verify({ h2: draft.h2, intro: draft.intro, items: draft.items }, { pages, points, keyword: question }, (issue, n) => reasons.push(issue));
  // Rule 4 of the prompt: only a page listed for that point (an external AI may use another one).
  const listed = d => { const p = arr(points).find(x => x.id === d.point_id); const u = (d.sentences[0] || {}).source_url || ''; return !p || arr(p.links).includes(u); };
  if (draft.items.some(d => !listed(d))) reasons.push('not_a_listed_page');
  const kept = new Set(out.items.filter(x => { const d = draft.items.find(i => i.heading === x.heading); return !d || listed(d); }).map(x => x.heading));
  const items = draft.items.map(d => ({ id: d.point_id, heading: d.heading, kept: kept.has(d.heading),
    source: (d.sentences[0] || {}).source_url || '', read: pages.some(p => p.url === (d.sentences[0] || {}).source_url) }));
  const section = Object.assign({}, out, { items: out.items.filter(x => kept.has(x.heading)) });
  return { section, markdown: section.items.length ? LS.markdown(section, langOf(language)) : '', items, missing: draft.missing, reasons: [...new Set(reasons)] };
}
// The pages a written answer names, for the check of an external or Perplexity answer.
const namedPages = draft => [...new Set(arr(draft.items).map(i => (i.sentences[0] || {}).source_url).filter(u => /^https?:\/\//.test(u)))].slice(0, LS.MAX_PAGES);
// The pages to read for the automatic way: spread over the points (prewrite-list-section.pagesToRead).
const pagesFor = points => LS.pagesToRead(arr(points).map(p => ({ point: p.point, links: p.links.map(url => ({ url })) })));

// An H1 is no question (owner 2026-12-25: "als ik een h1 invul dan zou het een vraag moeten maken ervan"). Three questions
// a searcher types into Google that the heading answers, in the language of the heading; the owner picks one.
const isQuestion = t => /\?\s*$/.test(clean(t)) && clean(t).length >= 8;
function questionPrompt(heading) {
  return ['Turn this page heading into the questions a real searcher types into Google, that this page answers.',
    'Heading: ' + JSON.stringify(clean(heading, 300)),
    'Return JSON only: {"language":"en|nl|es","questions":["…?","…?","…?"]}',
    'Rules: exactly three questions, written in the language of the heading; each ends with a question mark (Spanish starts with ¿); 4 to 14 words;',
    'the most searched and most specific first; keep the topic of the heading. Do not add facts, prices, years or brands that are not in the heading.'].join('\n');
}
function questionsOf(text) {
  let j = null; try { j = JSON.parse(String(text || '').replace(/^```(?:json)?|```$/g, '').trim()) } catch (e) {}
  const qs = [...new Set(arr(j && j.questions).map(q => clean(q, 160)).filter(q => isQuestion(q) && q.split(/\s+/).length >= 3))].slice(0, 3);
  return { language: j && Object.hasOwn(LANGS, j.language) ? j.language : '', questions: qs };
}

module.exports = { PAGE_CHARS, stripTracking, realign, isQuestion, questionPrompt, questionsOf, SYSTEMS, LANGS, observationsOf, pointsPrompt, pointsOf, writePrompt, parseWritten, check, namedPages, pagesFor, langOf };
