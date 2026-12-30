'use strict';
const ATTR = require('./competitor-attribution.cjs');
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

// Own facts (owner 2026-12-27: "maak dat sterker, los de problemen op"): what only the business knows — its prices, its
// way of working, its results. They are a source like a page: one item may rest on one fact, copied word for word.
// https://own.facts/ is no web page; it stands for the OWN FACTS block of the prompt and is never linked on the page.
const OWN_URL = 'https://own.facts/';
// A line with a gap still to fill ([price], <name>, …) is no fact yet (owner 2026-12-27: "het lijkt niet precies").
const UNFILLED = /\[[^\]]*\]|<[^>]*>|\.{3}|…|\bXX+\b|^(voorbeeld|example|ejemplo)\b|:\s*$/i;
const factsOf = t => [...new Set(String(t || '').replace(/\r/g, '').split('\n').map(x => clean(x.replace(/^\s*(?:[-*•]+|\d{1,2}[.)])\s+/, ''), 300)).filter(x => x.length >= 15 && !UNFILLED.test(x)))].slice(0, 20);
const ownPage = facts => arr(facts).length ? { url: OWN_URL, text: 'OWN FACTS. ' + arr(facts).map(f => /[.!?]$/.test(f) ? f : f + '.').join(' ') } : null;
// Who the page is for decides who is a competitor (owner 2026-12-26: "en een dak dekker"): for ContentScale an SEO tool,
// for a roofer another roofer. The presets of the owner's own sites; anything else is typed in.
const BUSINESSES = {
  contentscale: 'ContentScale: an SEO and GEO consultant and SEO/AI-visibility software (audits, content scoring, AI citation tracking)',
  roofing: 'Perfect Roofing Team: a roofing contractor in New Jersey (roof repair, replacement, inspections)',
  drain: 'New Jersey Drain Pro: a drain cleaning and sewer service in New Jersey',
  giethoorn: 'A private taxi and transfer service between Amsterdam, Schiphol and Giethoorn',
};
const businessOf = (key, text) => Object.hasOwn(BUSINESSES, String(key || '')) ? BUSINESSES[key] : clean(text, 300) || BUSINESSES.contentscale;
// Words that point at the page instead of saying the fact (live 2026-12-26: "The page describes a tool, AIclicks, …").
const META = /\b(the|this) (page|article|post|blog|source|guide) (says|states|describes|mentions|shows|notes|explains|lists)|\baccording to (the|this) (page|article|source)|\b(de|deze) (pagina|bron|blog) (zegt|noemt|beschrijft|laat zien|geeft aan)|\bvolgens (de|deze) (pagina|bron)|\b(la|esta) (página|fuente) (dice|indica|describe|menciona|señala)|\bseg[uú]n (la|esta) (página|fuente)/i;

// A whole documentation page, not its first 8,000 characters (owner 2026-12-25: the Spanish Google guide is ~25,000).
const PAGE_CHARS = 60000;
const arr = x => Array.isArray(x) ? x : [];
const clean = (s, n = 4000) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n);
const langOf = l => Object.hasOwn(LANGS, String(l || '').slice(0, 2).toLowerCase()) ? String(l).slice(0, 2).toLowerCase() : 'en';
const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, '') } catch (e) { return '' } };
// A trailing backslash ("…?hl=es\\" or its %5C) is markdown escaping, not another page (owner 2026-12-25).
// The text version of a Google docs page (…/ai-features.md, ….md.txt) is no page for a reader (owner 2026-12-27).
const canonical = u => { try { const x = new URL(u); if (/(^|\.)google\.com$/.test(x.hostname) && /\.md(\.txt)?$/i.test(x.pathname)) { x.pathname = x.pathname.replace(/\.md(\.txt)?$/i, ''); return x.href; } } catch (e) { /* as is */ } return u; };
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
    const urls = [...new Set(p.sources.map(stripTracking).filter(Boolean).map(canonical))];
    out.push({ engine: s.merge, checked: true, validation_status: 'valid', answer_excerpt: p.answer, source_urls: urls });
    report.push({ id: s.id, label: s.label, status: 'OK', words: p.answer.split(/\s+/).length, sources: urls.length });
  }
  return { observations: out, report };
}

// How many official pages the answers cite so far (owner 2026-12-26: "nu alle antwoorden gezocht wat tijd kost en toen
// external gedaan" — ten points, all NOT CONFIRMED). With "official only" on and no official page among the sources,
// no point will get a source: the owner should know that before pasting the other AI systems by hand. No AI call.
function sourceStats(observations) {
  const all = [...new Set(arr(observations).flatMap(o => arr(o.source_urls)))];
  const official = all.filter(u => isOfficial(u));
  const hosts = [...new Set(official.map(u => hostOf(u)).filter(Boolean))];
  return { answers: arr(observations).length, sources: all.length, official: official.length, other: all.length - official.length, official_hosts: hosts.slice(0, 5) };
}

// 2. The model proposes the points with a passage per system; resolve() keeps only passages that are in the answer.
function pointsPrompt(question, language, observations) {
  const blocks = observations.map(o => '### ' + o.engine + '\n' + clean(o.answer_excerpt, 6000)).join('\n\n');
  return ['List the points that these AI answers give to the question ' + JSON.stringify(question) + '. Write each point in ' + LANGS[langOf(language)] + '.',
    'Return JSON only: {"points":[{"point":"one point, max 120 characters","sources":[{"engine":"google|chatgpt|perplexity|claude|copilot","excerpt":"exact passage from that answer, 15-220 characters, copied character for character"}]}]}',
    'Rules: up to ' + MAX_POINTS + ' points, the point given by the most answers first. Each point is a distinct topic: when two points say the same in other words, or describe the same step of a process (finding the pages and retrieving the passages are one step), make them one point with the sources of both. One source per answer that gives the point. Copy every excerpt exactly. Only points the answers below give; never what you expect a system to say.',
    '', blocks].join('\n');
}
// One call per analysis (owner 2026-12-27): which cited sites sell what this business sells (never a source, whether or
// not they rank), whether the question carries a brand name, and the next questions a searcher asks.
function classifyPrompt({ question, business, hosts, language }) {
  return ['The business that publishes the page: ' + clean(business, 300) + '. The question the page answers: ' + JSON.stringify(clean(question, 300)) + '.',
    'Sites the AI answers cite: ' + (arr(hosts).length ? arr(hosts).join(', ') : '(none)') + '.',
    'Return JSON only: {"fits":true,"neutral":["host"],"competitors":["host"],"brand":"","better_question":"","followups":["…?","…?","…?"],"questions":["…?","…?","…?"]}',
    '- fits: false when this business has nothing to do with the question (an SEO business answering a question about a quarrel at home), true otherwise.',
    '- neutral: the hosts above that do not sell what this business sells: official bodies, governments, standards, universities and research archives, encyclopedias, news media and trade press (also when they sell events or courses: Search Engine Land, Search Engine Journal, Frankwatching, Marketingfacts), manufacturers of materials, the platforms the question is about, and every site of another trade (for an SEO business, a psychology magazine or a church is neutral; for a roofer, a dentist is). A site that sells the same kind of product or service as this business to the same customers (an agency, a tool, software, a contractor, a booking platform of the same trade) is no neutral site, even when it writes guides. A site whose trade you cannot tell from its name is no neutral site.',
    '- competitors: every other host above.',
    '- brand: the name of a company, product or tool in the question that is not this business, or "" when there is none. better_question: the same question without that name, as a searcher asks it, or "".',
    '- followups: three questions a searcher asks next about this topic, in ' + LANGS[langOf(language)] + ', each 4 to 14 words, ending with a question mark; no brand names.',
    '- questions: three questions on the same topic, in ' + LANGS[langOf(language)] + ', whose answers explain how to do it or why, not which product to use: what a searcher asks who wants to understand or have it done. Never the words tool, software, app, platform, best, top, versus, alternative, compare, track or monitor (or the same words in that language); no brand names; each 5 to 16 words, ending with a question mark.'].join('\n');
}
function classifyOf(text, hosts) {
  const known = new Set(arr(hosts));
  try { const m = String(text || '').match(/\{[\s\S]*\}/), j = JSON.parse(m ? m[0] : 'x');
    // Neutral must be named; every other cited site counts as a competitor (live 2026-12-27: thestacc.com, an AI SEO
    // tool, passed as neutral). Older answers without "neutral" keep their list of competitors.
    const host = h => String(h).trim().toLowerCase().replace(/^www\./, '');
    const neutral = Array.isArray(j.neutral) ? new Set(j.neutral.map(host)) : null;
    return { ok: true, fits: j.fits !== false, competitors: neutral ? [...known].filter(h => !neutral.has(h)) : arr(j.competitors).map(host).filter(h => known.has(h)),
      brand: clean(j.brand, 80), better_question: clean(j.better_question, 200),
      followups: arr(j.followups).map(q => clean(q, 160)).filter(q => /\?\s*$/.test(q) && q.length >= 8).slice(0, 3),
      questions: arr(j.questions).map(q => clean(q, 160)).filter(q => /\?\s*$/.test(q) && q.length >= 8 && !TOOLISH.test(q)).slice(0, 3) }; }
  catch (e) { return { ok: false, competitors: [], brand: '', better_question: '', followups: [], questions: [] }; }
}
// Words that ask for a product instead of a way (owner 2026-12-27: "tools wil ik niet hebben").
const TOOLISH = /\b(tools?|software|apps?|platform\w*|plugins?|beste|best|top ?\d+|vs\.?|versus|alternatie\w*|alternativ\w*|vergelijk\w*|compar\w*|track\w*|monitor\w*|herramientas?|mejor(es)?)\b/i;
// Forums and social posts are no source (owner 2026-12-27: "doe erbij", after r/localseo carried all 8 points): anyone
// can write there, and a post is no fact. They are never a link, like a competitor.
const FORUM = /(^|\.)(reddit\.com|redd\.it|quora\.com|facebook\.com|fb\.com|x\.com|twitter\.com|linkedin\.com|instagram\.com|tiktok\.com|pinterest\.com|youtube\.com|youtu\.be|threads\.net|discord\.com|tripadvisor\.[a-z.]+)$|(^|\.)(forum|forums|community|discuss|discussion)\./i;
const isForum = u => FORUM.test(hostOf(u) || '');
// Employer rankings and job ads answer "which company to work for", not "which company to hire" (live 2026-12-30: Glassdoor
// and "Best Workplaces 2026" offered as sources for "¿Quién ayuda a que ChatGPT recomiende mi empresa en Perú?").
const EMPLOYER = /(^|\.)(glassdoor\.[a-z.]+|indeed\.[a-z.]+|computrabajo\.[a-z.]+|bumeran\.[a-z.]+|greatplacetowork\.[a-z.]+)$|best-?workplaces|mejores-(?:lugares|empresas)-para-trabajar|top-companies|empleos?\b|bolsa-de-trabajo/i;
const isEmployerRanking = u => { try { const x = new URL(u); return EMPLOYER.test(x.hostname.replace(/^www\./, '')) || EMPLOYER.test(x.pathname); } catch (e) { return false; } };
// A document (PDF, Word, …) is never read (it costs a credit per page), so a sentence on it can never be checked: no
// link (live 2026-12-27: four points on a WSU PDF all came back "page not read").
const isDocument = u => { try { return /\.(pdf|docx?|pptx?|xlsx?|odt|ods|odp|rtf|epub)$/i.test(new URL(u).pathname); } catch (e) { return false; } };
// How many cited pages belong to competitors. On SEO and GEO most pages are written by agencies and tools, so a high
// share alone says nothing (live 2026-12-27: 12 of 19 pages from competitors, yet all 8 points had a Google page). The
// question draws tools only when, without the competitors, fewer than two usable pages are left and there are no own facts.
function rivalShare(observations, competitors, { facts = [] } = {}) {
  const rival = arr(competitors), urls = [...new Set(arr(observations).flatMap(o => arr(o.source_urls)))];
  const hits = urls.filter(u => { const h = hostOf(u); return h && !isOfficial(u) && rival.some(r => h === r || h.endsWith('.' + r)); });
  const forums = urls.filter(u => !hits.includes(u) && (isForum(u) || isDocument(u))).length;
  const hosts = [...new Set(hits.map(hostOf))];
  const usable = urls.length - hits.length - forums;
  return { sources: urls.length, rivals: hits.length, usable, rival_hosts: hosts.slice(0, 8), tool_heavy: hits.length > 0 && hits.length * 2 >= urls.length && usable < 2 && !arr(facts).length };
}
// The cited hosts that are not official: the ones the classification decides on.
const citedHosts = observations => [...new Set(arr(observations).flatMap(o => arr(o.source_urls)).filter(u => !isOfficial(u) && !isForum(u) && !isDocument(u)).map(hostOf).filter(Boolean))].slice(0, 40);
function pointsOf(proposed, observations, rankingHosts = [], { officialOnly = false, competitors = null, nameCompetitors = false } = {}) {
  const m = merge.resolve(proposed, observations, []);
  const urlsOf = id => (observations.find(o => o.engine === id) || {}).source_urls || [];
  const ranking = new Set(arr(rankingHosts).map(h => String(h).replace(/^www\./, '').toLowerCase()));
  // No links to competitors (AGENTS.md): a page of a site that ranks in Google for the question is never a source here,
  // unless it is an official source (Google's own documentation, a government site).
  // Official only (default in the lab, owner 2026-12-25): an agency that does not rank in the top 10 for this exact
  // question is still a competitor (consultoresia.com for a Spanish GEO question).
  // A site that sells what this business sells is a competitor too (owner 2026-12-26): never a source.
  const rival = new Set(arr(competitors));
  // Owner decision 2026-12-30: competitors may be named and linked when it helps the reader; a claim that rests on their
  // page is attributed to them. With nameCompetitors a competitor page is a source, marked "competitor".
  const isRivalHost = u => { const h = hostOf(u); return !!h && ([...ranking].some(r => h === r || h.endsWith('.' + r)) || [...rival].some(r => h === r || h.endsWith('.' + r))); };
  const allowed = u => { const h = hostOf(u); return h && !isDocument(u) && !isEmployerRanking(u) && (isOfficial(u) || (!officialOnly && !isForum(u) && (nameCompetitors || !isRivalHost(u)))); };
  // Points that say the same are one point (owner 2026-12-25: two points both about Search Console).
  const merged = [];
  for (const p of m.points) {
    const w = words(p.point), same = merged.find(q => { const x = words(q.point); let n = 0; for (const t of w) if (x.has(t)) n++; return Math.min(w.size, x.size) >= 2 && n / Math.min(w.size, x.size) >= 0.6; });
    if (!same) { merged.push(Object.assign({}, p, { engines: [...p.engines], sources: [...p.sources] })); continue; }
    for (const e of p.engines) if (!same.engines.includes(e)) same.engines.push(e);
    for (const x of p.sources) if (!same.sources.some(y => y.engine === x.engine)) same.sources.push(x);
  }
  merged.sort((a, b) => b.engines.length - a.engines.length);
  return merged.slice(0, MAX_POINTS).map((p, i) => {
    const count = new Map();
    for (const e of p.engines) for (const u of urlsOf(e)) if (allowed(u)) count.set(u, (count.get(u) || 0) + 1);
    const links = [...count].sort((a, b) => b[1] - a[1]).slice(0, LINKS_PER_POINT).map(([url]) => url);
    return { id: i + 1, point: p.point, count: p.engines.length, kinds: Object.fromEntries(links.map(u => [u, isOfficial(u) ? 'official' : isRivalHost(u) ? 'competitor' : 'neutral'])), systems: p.engines.map(e => (SYSTEMS.find(s => s.merge === e) || {}).label || e),
      said: p.sources.map(s => ({ system: (SYSTEMS.find(x => x.merge === s.engine) || {}).label || s.engine, excerpt: clean(s.excerpt, 220) })), links };
  });
}

// Every point may rest on an own fact as well as on its pages.
const withOwn = (points, facts) => arr(facts).length ? arr(points).map(p => Object.assign({}, p, { links: [...arr(p.links).filter(u => u !== OWN_URL), OWN_URL], kinds: Object.assign({}, p.kinds, { [OWN_URL]: 'own' }) })) : arr(points);

// 3. The prompt: the same rules, format and example for the automatic way and for an external AI.
// The voice of the text (owner 2026-12-25: "je hebt het probleem ik-schrijven niet zelf gezien" — the lab wrote "El
// consultor debe…" on the owner's own service page). First person by default; Google's facts stay Google's.
const VOICE = {
  i: {
    es: 'Write in the first person singular of the consultant who publishes the page ("reviso", "compruebo", "en mis auditorías"). What the page says stays attributed to Google ("Google indica que…"); never present your own practice as something Google says.',
    nl: 'Write in the first person singular of the consultant who publishes the page ("ik controleer", "in mijn audits"). What the page says stays attributed to Google ("Google geeft aan dat…"); never present your own practice as something Google says.',
    en: 'Write in the first person singular of the consultant who publishes the page ("I check", "in my audits"). What the page says stays attributed to Google ("Google says that…"); never present your own practice as something Google says.' },
  general: { es: 'Write in a neutral voice, as advice to the reader.', nl: 'Write in a neutral voice, as advice to the reader.', en: 'Write in a neutral voice, as advice to the reader.' },
};
// A question about what to do gets instructions as headings; a question about how something works gets headings that
// name the step or factor (live 2026-12-27: "Convert queries into numerical vector embeddings" for "How do LLMs select…").
const DO_Q = /(^|[^\p{L}])(i|my|we|our|ik|mijn|we|wij|onze|ons|yo|mi|mis|nuestr[oa]s?)([^\p{L}]|$)|^\s*¿?(how to|hoe kun je|hoe zorg je|hoe maak je|cómo (puedo|hacer|consigo|conseguir))\b/iu;
const isDoQuestion = q => DO_Q.test(String(q || ''));
function writePrompt({ question, language, points, checked, pages = null, repair = null, voice = 'i', facts = [], business = '', nameCompetitors = false }) {
  const doQ = isDoQuestion(question);
  const lang = langOf(language), L = LANGS[lang], src = SOURCE[lang];
  const list = arr(points).map(p => [p.id + '. ' + p.point + ' — given by ' + p.count + ' of ' + checked + ' AI systems (' + p.systems.join(', ') + ')',
    ...arr(p.said).map(s => '   ' + s.system + ' said: "' + s.excerpt + '"'),
    '   Pages you may use: ' + (p.links.length ? p.links.map(u => p.kinds && p.kinds[u] === 'competitor' ? u + ' (competitor page)' : u).join(' , ') : 'none (write NOT CONFIRMED for this point)'),
    ...(repair && repair[p.id] ? ['   ' + repair[p.id]] : [])].join('\n'));
  const how = pages
    ? ['- The text of each page, between PAGE and END PAGE below. Use only these texts; do not use anything you know or find elsewhere.']
    : ['- Before you write, open every page in the lists yourself and read it. Use only what is on those pages; do not use anything you know or find elsewhere.'];
  const own = arr(facts).length ? ['- OWN FACTS: what the business that publishes the page states about itself (block OWN FACTS below). ' + OWN_URL + ' in a list is no web page: it stands for that block. Do not try to open it.',
    '- Own facts make the page unique: the section uses at least one of them, in the item it fits best, and the short answer under the question may name one. A first-person sentence rests on an own fact or on the page of that item; never claim your own practice beyond the facts.',
    '- Use an own fact for a point when it adds what the pages do not (a price, a place, a time, a way of working, a result of this business). Then the Passage is that fact copied exactly and the ' + src + ' line is [own facts](' + OWN_URL + ').'] : [];
  const out = [
    'TASK',
    'Write one list section for a web page. Write everything in ' + L + '. The question of the searcher: ' + JSON.stringify(clean(question, 300)) + '.',
    ...(repair ? ['Rewrite only the points below; the other points of the section are already approved. Each point says why the earlier item was rejected or that it was not written: fix exactly that. Keep the numbers of the points as given. Leave out the ## heading, the intro and the CHECK block; start with the first item.'] : []),
    '',
    'WHAT YOU GET',
    '- ' + arr(points).length + ' points from the answers of ' + checked + ' AI systems. Per point: how many systems give it, what each system said, and the pages you may use as source.',
    '- The AI answers are research input, not evidence: agreement between systems does not make a claim true.',
    ...how,
    ...own,
    '',
    'RULES (follow every rule; when you cannot meet a rule for a point, write NOT CONFIRMED for that point)',
    '1. Write one item per point, in the order and with the numbers given. Do not add, merge or skip points.',
    '2. Keep the central recommendation the AI systems share when a listed page supports it. When the page supports the recommendation but not every detail, leave the unsupported details out and write the item: never NOT CONFIRMED because of a secondary detail. Never reject a point only because the page uses other words or another grammatical form.',
    '3. Every fact must be on the page you give as ' + src + ': no number, price, name, date, percentage or claim that is not on that page.',
    '4. Use only the pages listed for that point, never a page you found yourself. Per item one page: the one with the strongest evidence; every claim in heading and text is on that same page. Do not add recommendations that are on the page but not in the point.',
    doQ ? '5. Heading: 3 to 8 words, starts with a verb, says what to do. Build it from words that are on the ' + src.toLowerCase() + ' page; promise nothing the item does not say. Use the imperative: in Spanish the tú form ("Crea", "Mide", not "Crear"), in Dutch the stem ("Maak", not "Maken").'
      : '5. Heading: 3 to 8 words that name the step, factor or fact the item explains (a noun phrase or a short statement), not an instruction: the searcher asks how something works, not what to do. Build it from words that are on the ' + src.toLowerCase() + ' page; promise nothing the item does not say.',
    '6. Text: 2 or 3 sentences in your own words. The first sentence states the point itself. Never copy a sentence from a page or from an AI answer. No filler words (asimismo, además, cabe destacar, bovendien, daarnaast, furthermore). ' + VOICE[voice === 'general' ? 'general' : 'i'][lang],
    '7. Passage: copy one continuous passage of 8 to 25 words exactly as it stands on the ' + src.toLowerCase() + ' page, in the language of that page. Do not translate, combine fragments or insert ellipses. It proves the item.',
    '8. ' + src + ': one page from the list of that point, as [site](full URL).',
    '9. NOT CONFIRMED only when you read every listed page and none supports the point. When you could not open a listed page and no page you could read supports it, write SOURCE UNAVAILABLE. Never invent a passage or claim to have read a page you could not open.',
    '10. Answer with the section in the format below and then the CHECK block. Nothing before it, nothing after it, no explanation.',
    '11. Before you answer, check every item: number kept; heading of 3 to 8 words' + (doQ ? ' starting with the imperative' : ' that names the step or factor') + '; 2 or 3 sentences; every claim on the source page; passage exact and continuous; source from the list; the earlier reason fixed. Fix an item before you reject it.',
    (nameCompetitors
      ? '12. You may name a company, agency, tool or product that sells what this business sells' + (business ? ' (' + clean(business, 200) + ')' : '') + ' when it helps the reader. A fact from a "(competitor page)" is that company\'s own statement: attribute it to the company by name ("<company> indica que…", "según <company>…"), never present it as a general fact. Never rank companies or call one the best, and never put this business first. A link to a competitor page gets rel="nofollow". Never write'
      : '12. Never name a company, agency, tool or product that sells what this business sells' + (business ? ' (' + clean(business, 200) + ')' : '') + ', even when the page names it. Never write') + ' that "the page", "the article" or "the source" says something: state the fact itself; name the organisation only when it is official (Google, a government, a standards body).',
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
    '3. SOURCE UNAVAILABLE',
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
  if (arr(facts).length) out.push('', 'OWN FACTS (' + OWN_URL + ')', ...arr(facts).map(f => '- ' + f), 'END OWN FACTS');
  if (pages) for (const p of arr(pages)) if (p.url !== OWN_URL) out.push('', 'PAGE ' + p.url, clean(p.text, PAGE_CHARS), 'END PAGE');
  return out.join('\n');
}

// 4a. One reader for every answer to that prompt: Gemini, Perplexity or an AI the owner pasted it into.
function parseWritten(text) {
  const t = String(text || '').replace(/\r/g, '').replace(/^```[a-z]*\n?|```\s*$/gm, '');
  const body = t.split(/^\s*CHECK\s*$/m)[0];
  const h2 = clean((/^\s*##\s+(.+)$/m.exec(body) || [])[1], 200);
  const starts = [...body.matchAll(/^\s*(\d{1,2})\.\s+(.*)$/gm)];
  const intro = clean(body.slice(body.indexOf(h2) + h2.length, starts.length ? starts[0].index : undefined).replace(/^#+.*$/m, ''), 500);
  const items = [], missing = [], unavailable = [];
  starts.forEach((m, i) => {
    const id = Number(m[1]), first = m[2].trim();
    const block = body.slice(m.index + m[0].length, i + 1 < starts.length ? starts[i + 1].index : undefined);
    // SOURCE UNAVAILABLE: a listed page could not be opened; not the same as no page stating it (owner 2026-12-25).
    if (/^(SOURCE UNAVAILABLE|FUENTE NO DISPONIBLE|BRON NIET BESCHIKBAAR)\b/i.test(first)) { unavailable.push(id); return; }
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
  return { h2, intro, items, missing, unavailable };
}

// Word overlap of an item with a point: words many points share say little; a long point does not win by its length.
function scorers(ps) {
  const mk = f => {
    const pw = new Map(ps.map(p => [p.id, words(f(p))]));
    const df = new Map(); for (const q of pw.values()) for (const x of q) df.set(x, (df.get(x) || 0) + 1);
    return (item, p) => { const w = words([item.heading, ...item.sentences.map(s => s.text)].join(' ')), q = pw.get(p.id) || new Set(); let n = 0; for (const x of w) if (q.has(x)) n += 1 / (df.get(x) || 1); return q.size ? n / Math.sqrt(q.size) : 0; };
  };
  return { topic: mk(p => p.point), said: mk(p => arr(p.said).map(s => s.excerpt).join(' ')) };
}
// An item about another point is not approved for this one: it fits another point's own words far better.
function offPoint(d, points) {
  const ps = arr(points); if (ps.length < 2) return false;
  const t = scorers(ps).topic, own = ps.find(p => p.id === d.point_id); if (!own) return false;
  const mine = t(d, own), best = Math.max(...ps.filter(p => p !== own).map(p => t(d, p)));
  return best > 0 && mine < 0.5 * best;
}
// 4a. An external AI may number its items 1, 2, 3… while they are about points 4, 6, 7 (owner 2026-12-25). Each item goes
// to the point it writes about: the one with the most words in common.
// A number that fits as well as any other stays. Points without an item are reported as missing.
// Content words, cut to a stem of 6 letters so 'comprobar'/'comprueba' and 'enlaza'/'enlazan' match; common words out
// (owner 2026-12-25: 'para' and 'usuarios' pulled an item onto the wrong point).
const STOP = new Set('para como sobre esta este estos estas pero porque cuando donde desde hasta entre tambien puede pueden debe deben hace hacer tiene tienen todo todos toda todas otros otras otro otra mucho muchos cada sitio sitios pagina paginas usuario usuarios contenido contenidos web with that this from your have will they their about into more than which when what voor deze door zijn wordt worden heeft hebben naar ook maar omdat waar alle over onder meer veel jouw website paginas gebruikers inhoud'.split(' '));
const words = t => new Set((String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[a-z0-9]{4,}/g) || []).filter(w => !STOP.has(w)).map(w => w.slice(0, 6)));
function realign(draft, points) {
  const ps = arr(points); if (!ps.length) return draft;
  // What the point itself says weighs more than what one AI system said under it (owner 2026-12-25: a Copilot sentence
  // about content under the brand point pulled a content item onto it).
  const sc = scorers(ps), score = (item, p) => sc.topic(item, p) + 0.5 * sc.said(item, p);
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
    // The writer's own number stays unless the item fits another point more than twice as well (owner 2026-12-25: an item
    // numbered 4 about point 4 was moved to point 1 because a few more words matched there).
    const id = own && !used.has(own.id) && (!best || own.s * 2 >= best.s) ? own.id : best ? best.id : pl.item.point_id;
    used.add(id); out[pl.i] = Object.assign({}, pl.item, { point_id: id });
  }
  const items = out.filter(Boolean);
  const missing = ps.map(p => p.id).filter(id => !items.some(i => i.point_id === id));
  return Object.assign({}, draft, { items, missing, by: draft.by });
}

// A judge (owner 2026-12-25: an item about a unique point of view was approved for the brand point; word overlap is too
// weak). One question per approved item: is it about its point?
function judgePrompt({ points, result, language, business = '', nameCompetitors = false }) {
  const kept = arr(result && result.items).filter(i => i.kept), sec = arr(result && result.section && result.section.items);
  if (!kept.length) return '';
  // The judge sees the item's sentences (numbered) and its Passage (owner 2026-12-25: it saw only the heading).
  const lines = kept.map(i => { const p = arr(points).find(x => x.id === i.id) || {}, s = sec.find(x => x.heading === i.heading) || {};
    const texts = arr(i.texts).length ? i.texts : String(s.text || '').split(/(?<=[.!?])\s+/).filter(Boolean);
    return i.id + '. POINT: ' + clean(p.point, 200) + '\n   ITEM: (H) ' + clean(i.heading, 120) + ' — ' + texts.map((t, k) => '(' + (k + 1) + ') ' + clean(t, 300)).join(' ')
      + (i.passage ? '\n   PASSAGE: ' + JSON.stringify(clean(i.passage, 400)) : ''); });
  const all = arr(points).map(p => 'P' + p.id + ': ' + clean(p.point, 160));
  return ['For each numbered pair: is the ITEM about its POINT, or about something else? Judge the topic only, not the quality.',
    'An item is about its point when it explains, gives the action or covers part of that point. Answer about_point false only when the item is mainly about ANOTHER point of the list below, and name that point in better_point.',
    'When an ITEM says the same as another ITEM in this list (only other words), give that other number in same_as.',
    'Also list in unsupported the numbers of sentences (and "H" for the heading) that promises a result, generalises beyond Google or contradicts the PASSAGE (for example a ranking effect, all search engines instead of Google, a guarantee, or the opposite of what it says). List a sentence not because a detail is missing from the PASSAGE: the rest of the page is checked separately.',
    ...(business ? [nameCompetitors
      ? 'A company that sells what this business sells (' + clean(business, 200) + ') may be named. Also list in unsupported every sentence (and "H") that states a fact from a competitor page as a general fact instead of attributing it to that company, or that ranks companies or calls one the best.'
      : 'Also list in unsupported every sentence (and "H") that names a company, agency, tool or product that sells what this business sells: ' + clean(business, 200) + '.'] : []),
    'Return JSON only: {"answers":[{"id":1,"about_point":true,"unsupported":[]},{"id":2,"about_point":false,"better_point":5,"unsupported":[3]},{"id":3,"about_point":true,"same_as":1}]} with one answer per number.',
    '', 'ALL POINTS', ...all, '', 'PAIRS', ...lines].join('\n');
}
// Off only when the judge names another existing point (owner 2026-12-25: a Search Console item was judged off its
// Search Console point).
function judgeOf(text, ids = null) {
  try { const m = String(text || '').match(/\{[\s\S]*\}/); const j = JSON.parse(m ? m[0] : 'x');
    return arr(j.answers).filter(a => a && a.about_point === false && Number.isInteger(Number(a.id)) && Number.isInteger(Number(a.better_point))
      && Number(a.better_point) !== Number(a.id) && (!ids || ids.includes(Number(a.better_point)))).map(a => Number(a.id)); } catch (e) { return []; }
}
function judgeAll(text, ids = null) {
  const off = judgeOf(text, ids), drop = {}, same = {};
  try { const m = String(text || '').match(/\{[\s\S]*\}/); const j = JSON.parse(m ? m[0] : 'x');
    for (const a of arr(j.answers)) { if (!a || !Number.isInteger(Number(a.id))) continue; const id = Number(a.id);
      const n = arr(a.unsupported).map(x => /^h$/i.test(String(x)) ? 0 : Number(x)).filter(x => Number.isInteger(x) && x >= 0); if (n.length) drop[id] = n;
      const sa = Number(a.same_as); if (Number.isInteger(sa) && sa !== id && (!ids || ids.includes(sa))) same[id] = sa; } } catch (e) { /* none */ }
  return { off, drop, same };
}
// A verdict belongs to one written version: point, heading and sentences (2026-12-30: a repair with the same heading but
// new sentences was rejected again by the verdict on the earlier version).
const judgedKey = d => d.point_id + '|' + d.heading + '|' + arr(d.sentences).map(x => x && x.text).join(' ');
const judgedKeys = (result, offIds, prev = {}, drop = {}, same = {}) => Object.assign({}, prev,
  Object.fromEntries(arr(result && result.items).filter(i => i.kept && (arr(offIds).includes(i.id) || drop[i.id] || same[i.id]))
    .map(i => { const k = i.key || i.id + '|' + i.heading, was = prev[k] && typeof prev[k] === 'object' ? prev[k] : {};
      return [k, arr(offIds).includes(i.id) ? false : { drop: drop[i.id] || was.drop || [], same: same[i.id] || was.same || 0 }]; })));
// Form only, never content (owner 2026-12-25: "Monitorizar", "Cumplir", "Asimismo, …"): a Spanish infinitive heading
// becomes the tú imperative, filler at the start of a sentence goes.
const IMP_ES = { medir: 'mide', pedir: 'pide', seguir: 'sigue', conseguir: 'consigue', elegir: 'elige', repetir: 'repite', servir: 'sirve',
  mantener: 'mantén', obtener: 'obtén', contener: 'contén', tener: 'ten', poner: 'pon', hacer: 'haz', decir: 'di', salir: 'sal', venir: 'ven', ir: 've', ser: 'sé',
  mostrar: 'muestra', encontrar: 'encuentra', probar: 'prueba', comprobar: 'comprueba', recordar: 'recuerda', mover: 'mueve', resolver: 'resuelve',
  volver: 'vuelve', devolver: 'devuelve', demostrar: 'demuestra', entender: 'entiende', atender: 'atiende', defender: 'defiende', extender: 'extiende',
  pensar: 'piensa', empezar: 'empieza', comenzar: 'comienza', cerrar: 'cierra', recomendar: 'recomienda', invertir: 'invierte', convertir: 'convierte',
  preferir: 'prefiere', sugerir: 'sugiere', adquirir: 'adquiere', construir: 'construye', incluir: 'incluye', distribuir: 'distribuye', contribuir: 'contribuye' };
const FILLER_START = /^(asimismo|adem[aá]s|adicionalmente|por otro lado|cabe destacar que|por (lo )?tanto|bovendien|daarnaast|verder|furthermore|moreover|additionally)\s*,?\s+/i;
function tidyItem(d, language) {
  const lang = langOf(language), cap = t => t.charAt(0).toUpperCase() + t.slice(1);
  let heading = String(d.heading || '');
  if (lang === 'es') heading = heading.replace(/^([A-Za-zÁÉÍÓÚáéíóúÑñ]+)/, w => { const l = w.toLowerCase();
    const imp = IMP_ES[l] || (/^[a-zñ]{3,}(ar|er|ir)$/.test(l) ? l.slice(0, -2) + (l.endsWith('ar') ? 'a' : 'e') : null); return imp ? cap(imp) : w; });
  const sentences = arr(d.sentences).map(x => Object.assign({}, x, { text: cap(String(x.text || '').replace(FILLER_START, '')) }));
  return Object.assign({}, d, { heading, sentences });
}
// Every approved item side by side (owner 2026-12-25: items approved in different rounds were never compared, so two
// items about Search Console and two about unique content both stayed).
function dedupePrompt({ result, language }) {
  const kept = arr(result && result.items).filter(i => i.kept);
  if (kept.length < 2) return '';
  return ['Below are the approved items of one section of a web page. Which items say the same thing in other words (the same advice, the same tool, the same action)? Items that are about different actions are not the same, even when they share words.',
    'Return JSON only: {"groups":[[2,5],[1,8]]} with one group per set of items that say the same; leave out items that are unique. Write in ' + LANGS[langOf(language)] + ' nothing: numbers only.',
    '', ...kept.map(i => i.id + '. ' + clean(i.heading, 120) + ' — ' + clean(arr(i.texts).join(' '), 500))].join('\n');
}
function dedupeOf(text, keptIds) {
  try { const m = String(text || '').match(/\{[\s\S]*\}/); const j = JSON.parse(m ? m[0] : 'x');
    return arr(j.groups).map(g => [...new Set(arr(g).map(Number).filter(n => arr(keptIds).includes(n)))]).filter(g => g.length >= 2); } catch (e) { return []; }
}
// How well an approved item reads (owner 2026-12-25: "de beste moet op de pagina"): 2 or 3 sentences, no sentence over
// 25 words, no filler, a heading that says what to do (not an infinitive in Spanish or Dutch).
const FILLER = /\b(asimismo|además|resulta indispensable|verdaderamente|cabe destacar|es importante|bovendien|daarnaast|werkelijk|van groot belang|furthermore|moreover|it is important|truly)\b/gi;
function quality(d, language) {
  const ss = d.sentences.map(x => x.text), n = ss.length;
  let q = n >= 2 && n <= 3 ? 2 : 0;
  for (const t of ss) { const w = t.split(/\s+/).filter(Boolean).length; if (w > 25) q -= 1 + Math.floor((w - 25) / 10); }
  q -= (ss.join(' ').match(FILLER) || []).length;
  const first = String(d.heading || '').trim().split(/\s+/)[0] || '', lang = langOf(language);
  if ((lang === 'es' && /(ar|er|ir)$/i.test(first)) || (lang === 'nl' && /en$/i.test(first) && first.length > 4)) q -= 1;
  return q;
}
// 4b. One check: code compares every sentence with the page it names (the page must have been read).
// Why an item was rejected, in words for the writer (owner 2026-12-25: "herschrijf alleen de fouten").
const FIX = {
  quote: 'the Passage is not word for word on the page; copy 8 to 40 words exactly as they stand on that page, never from an AI answer',
  quote_length: 'the Passage is too short or too long; copy 8 to 40 words (one or two sentences, not a paragraph) exactly as they stand on the page',
  page: 'the page could not be read; use another page listed for this point',
  heading_overclaim: 'the heading says more than the page, or the opposite of it; build the heading from what the page says',
  off_point: 'the item is about another point; write about this point itself, or NOT CONFIRMED when no listed page states it',
  not_a_listed_page: 'the page is not listed for this point; use only a page listed for this point',
  heading_support: 'the heading promises something the item and its page do not say; build the heading from words on the page',
  heading_term: 'the heading uses a word that is not on the page; build the heading from words on the page',
  heading_short: 'the heading is too short; 3 to 8 words',
  term: 'a sentence uses a term that is not on the page; use only terms that are on the page',
  necessity: 'a sentence is not backed by the Passage; every sentence must follow from the Passage',
  quantity: 'a number is not in the Passage; copy numbers exactly as in the Passage',
  copied: 'a sentence copies the page; write it in your own words',
  meta: 'a sentence says what "the page" or "the article" says; state the fact itself',
  competitor_not_attributed: 'the page belongs to a competitor; name that company or its site in the item ("según <company>…", "<company> indica que…") or use another page',
  competitor_first_person: 'the page belongs to a competitor; never write its claims as your own practice (no I, my, we, our); attribute them to that company',
  not_reviewed: 'the item could not be reviewed; write it again from the listed pages',
  own_fact: 'the Passage is not one of the OWN FACTS word for word; copy one own fact exactly',
  short: 'the item is too short; write 2 or 3 full sentences', too_few: 'the item is too short; write 2 or 3 full sentences',
  length: 'a sentence is too long; split it', copy_format: 'a sentence holds a link or markup; plain sentences only', sentence_count: 'write one sentence per sentence',
};
// The same page in another language (?hl=es) or with a trailing slash is the same page (owner 2026-12-25: Gemini cited
// ai-features?hl=es where ai-features was listed).
const pageKey = u => { try { const x = new URL(u); x.searchParams.delete('hl'); x.hash = ''; return (x.host.replace(/^www\./, '') + x.pathname.replace(/\/+$/, '') + (x.search === '?' ? '' : x.search)).toLowerCase(); } catch (e) { return String(u || ''); } };
const listedFor = (p, u) => arr(p && p.links).some(l => pageKey(l) === pageKey(u));
// A space before punctuation ("spam .", left by a link) is no other text (owner 2026-12-25).
const tidy = t => String(t || '').replace(/\s+([.,;:!?)\]])/g, '$1');
const low = t => tidy(t).replace(/\s+/g, ' ').trim().toLowerCase();
// The quote is word for word on another listed page that was read: that page is the source (owner 2026-12-25, live run:
// Gemini quoted the guide and named ai-features).
// Any page of the analysis is a source: all of them are official (or not ranking) pages the AI systems cited (owner
// 2026-12-25: Gemini used an official page that was listed for another point).
const listedAny = (points, u) => arr(points).some(p => listedFor(p, u));
// A quote longer than the check allows that stands word for word on the page: cut it to the run of whole sentences that
// shares the most words with the item (owner 2026-12-25: Gemini quoted whole paragraphs).
function cutQuote(d, pages) {
  const ev = tidy((d.sentences[0] || {}).evidence).trim(), u = (d.sentences[0] || {}).source_url || '';
  const pg = arr(pages).find(x => x.url === u);
  if (ev.length <= 300 || !pg || !low(pg.text).includes(low(ev))) return d;
  const parts = ev.split(/(?<=[.!?])\s+/).filter(Boolean), iw = words([d.heading, ...d.sentences.map(x => x.text)].join(' '));
  let best = null;
  for (let i = 0; i < parts.length; i++) for (let j = i; j < parts.length; j++) {
    const q = parts.slice(i, j + 1).join(' ');
    if (q.length > 300) break;
    if (q.length < 15) continue;
    let n = 0; for (const w of words(q)) if (iw.has(w)) n++;
    if (!best || n > best.n || (n === best.n && q.length < best.q.length)) best = { q, n };
  }
  return best ? Object.assign({}, d, { sentences: d.sentences.map(x => Object.assign({}, x, { evidence: best.q })) }) : d;
}
function sourceOfQuote(d, p, pages, points) {
  const u = (d.sentences[0] || {}).source_url || '', ev = low((d.sentences[0] || {}).evidence);
  if (!ev || ev.length < 20) return d;
  const has = url => { const pg = arr(pages).find(x => x.url === url); return pg && low(pg.text).includes(ev); };
  if (has(u)) return d;
  const other = arr(pages).find(x => x.url !== u && listedFor(p, x.url) && has(x.url)) || arr(pages).find(x => x.url !== u && listedAny(points, x.url) && has(x.url));
  return other ? Object.assign({}, d, { sentences: d.sentences.map(x => Object.assign({}, x, { source_url: other.url })) }) : d;
}
// One item on its own: kept, and if not, why.
function itemCheck(d, { pages, points, question, judged }) {
  const p = arr(points).find(x => x.id === d.point_id), u = (d.sentences[0] || {}).source_url || '';
  // A verdict on one version; a verdict given for point and heading (older keys) holds for every version.
  const jv = judged && (Object.hasOwn(judged, judgedKey(d)) ? judged[judgedKey(d)] : judged[d.point_id + '|' + d.heading]);
  if (jv === false) return { d, kept: false, reasons: ['off_point'] };
  // Sentences the judge found to say more than the source go; too little left (or the first one) and the item goes.
  if (jv && arr(jv.drop).includes(0)) return { d, kept: false, reasons: ['heading_overclaim'] };
  if (jv && arr(jv.drop).length) { const keep = d.sentences.filter((x, k) => !jv.drop.includes(k + 1));
    if (jv.drop.includes(1) || keep.length < 2) return { d, kept: false, reasons: ['overclaim'] };
    d = Object.assign({}, d, { sentences: keep }); }
  d = Object.assign({}, d, { sentences: d.sentences.map(x => Object.assign({}, x, { evidence: tidy(x.evidence) })) });
  // A sentence about "the page" instead of the fact goes; without the first one, or under two, the item goes.
  if (META.test(d.heading)) return { d, kept: false, reasons: ['meta'] };
  if (d.sentences.some(x => META.test(x.text))) { const keep = d.sentences.filter(x => !META.test(x.text));
    if (META.test((d.sentences[0] || {}).text || '') || keep.length < 2) return { d, kept: false, reasons: ['meta'] };
    d = Object.assign({}, d, { sentences: keep }); }
  // An item on an own fact: its passage must be one of the facts, word for word.
  if (((d.sentences[0] || {}).source_url || '') === OWN_URL) { const own = arr(pages).find(x => x.url === OWN_URL), ev = low((d.sentences[0] || {}).evidence);
    if (!own || !ev || !low(own.text).includes(ev)) return { d, kept: false, reasons: ['own_fact'] }; }
  if (p) d = sourceOfQuote(d, p, pages, points);
  const src = (d.sentences[0] || {}).source_url || u;
  if (!src) return { d, kept: false, reasons: ['no_source'] };
  if (p && !listedFor(p, src) && !listedAny(points, src)) return { d, kept: false, reasons: ['not_a_listed_page'] };
  d = cutQuote(d, pages);
  if (offPoint(d, points)) return { d, kept: false, reasons: ['off_point'] };
  // A competitor page is named, never written as our practice (owner 2026-12-30, live run: aviiperu.com unnamed, "En mis
  // proyectos evalúo…" on leveluperu.com).
  // By site, not by exact address (live brief #224).
  const rivalHosts = new Set(arr(points).flatMap(q => Object.entries(q && q.kinds || {}).filter(([, k]) => k === 'competitor').map(([u]) => hostOf(u).replace(/^www\./, ''))));
  const rival = ATTR.itemIssue(d, x => rivalHosts.has(hostOf(x).replace(/^www\./, '')));
  if (rival) return { d, kept: false, reasons: [rival] };
  const reasons = [];
  const out = LS.verify({ items: [d] }, { pages, points, keyword: question }, issue => reasons.push(issue));
  return { d, kept: out.items.length > 0, reasons: [...new Set(reasons)] };
}
// 4b. One check: code compares every sentence with the page it names (the page must have been read). Several answers
// (the first and its repairs): per point the first approved item counts, so an approved item is never replaced.
function check(drafts, { pages, points, question, language, checked = 0, judged = null }) {
  const raw = (Array.isArray(drafts) ? drafts : [drafts]).filter(Boolean);
  // Which points each writer tried: an item or an explicit NOT CONFIRMED (automatic = Gemini/Perplexity, external = Extern).
  const tried = { auto: new Set(), ext: new Set() };
  const list = raw.map(d => { const r = realign(d, points), k = /^Extern/i.test(d.by || '') ? 'ext' : 'auto';
    for (const id of [...arr(d.missing), ...r.items.map(i => i.point_id)]) tried[k].add(id); return r; });
  pages = arr(pages).map(p => Object.assign({}, p, { text: tidy(p.text) }));
  const ctx = { pages, points, question, judged };
  // Only the points of the analysis (owner 2026-12-25: items for points 8 and 9 of an older analysis showed up).
  const ids = arr(points).length ? arr(points).map(p => p.id) : [...new Set(list.flatMap(d => d.items.map(i => i.point_id)))];
  const chosen = [], items = [], used = new Set();
  for (const id of ids) {
    const cands = list.flatMap((d, ix) => d.items.filter(i => i.point_id === id).map(i => ({ i, by: d.by || '', ix }))).map(c => Object.assign({ by: c.by, ix: c.ix, key: judgedKey(c.i) }, itemCheck(c.i, ctx)));
    if (!cands.length) continue;
    // Of the approved versions the best one; of equals the first (an approved item is never replaced by a worse one).
    const ok = cands.filter(c => c.kept);
    const pick = ok.length ? ok.reduce((a, b) => quality(b.d, language) > quality(a.d, language) ? b : a) : cands[cands.length - 1];
    if (pick.kept) { pick.d = tidyItem(pick.d, language); chosen.push(pick.d); used.add(pick.ix); }
    const u = (pick.d.sentences[0] || {}).source_url || '';
    items.push({ key: pick.key, id, own: ((pick.d.sentences[0] || {}).source_url || '') === OWN_URL, by: pick.by, versions: ok.length, heading: pick.d.heading, texts: pick.d.sentences.map(x => x.text), passage: (pick.d.sentences[0] || {}).evidence || '', kept: pick.kept, source: u, read: arr(pages).some(p => p.url === u), reasons: pick.reasons });
  }
  // Two approved items that say the same (owner 2026-12-25: points 2 and 3 both about Search Console): the better one
  // stays, the other point is covered by it.
  const duplicates = [], sim = (a, b) => { const x = words([a.heading, ...a.sentences.map(t => t.text)].join(' ')), y = words([b.heading, ...b.sentences.map(t => t.text)].join(' '));
    let n = 0; for (const w of x) if (y.has(w)) n++; return n / Math.max(1, Math.min(x.size, y.size)); };
  for (let a = 0; a < chosen.length; a++) for (let b = a + 1; b < chosen.length; b++) {
    const jsame = (x, y) => { const pre = x.point_id + '|' + x.heading; return !!judged && Object.entries(judged).some(([k, v]) => (k === pre || k.startsWith(pre + '|')) && v && v.same === y.point_id); };
    if (!chosen[a] || !chosen[b] || (sim(chosen[a], chosen[b]) < 0.7 && !jsame(chosen[a], chosen[b]) && !jsame(chosen[b], chosen[a]))) continue;
    const [keepI, dropI] = quality(chosen[b], language) > quality(chosen[a], language) ? [b, a] : [a, b];
    const gone = items.find(i => i.kept && i.heading === chosen[dropI].heading && i.id === chosen[dropI].point_id), stay = chosen[keepI];
    if (gone) { gone.kept = false; gone.reasons = ['duplicate']; gone.covered_by = stay.point_id; duplicates.push([gone.id, stay.point_id]); }
    chosen[dropI] = null;
  }
  for (let k = chosen.length - 1; k >= 0; k--) if (!chosen[k]) chosen.splice(k, 1);
  const head = list.find(d => d.h2) || list[0] || {};
  const section = LS.verify({ h2: head.h2, intro: head.intro, items: chosen }, { pages, points, keyword: question }, () => {});
  const missing = arr(points).map(p => p.id).filter(id => !items.some(i => i.id === id));
  const reasons = [...new Set(items.filter(i => !i.kept).flatMap(i => i.reasons))];
  // Ready to publish (owner 2026-12-25: "hoeveel moeten er zijn om te weten dat het ermee door kan?"): every core point
  // (given by at least half of the AI systems) approved, and at least 3 items.
  const most = Math.max(...arr(points).map(p => Number(p.count) || 0), 0);
  const n = Number(checked) || most;
  const core = arr(points).filter(p => (Number(p.count) || 0) >= 2 && (Number(p.count) || 0) * 2 >= n).map(p => p.id);
  // A point that says the same as an approved point is covered by it (owner 2026-12-25: point 3 'Monitoriza la
  // visibilidad en Search Console' next to approved point 2 about the same).
  const topicW = new Map(arr(points).map(p => [p.id, words(p.point)]));
  const samePoint = (a, b) => { const x = topicW.get(a) || new Set(), y = topicW.get(b) || new Set(); let n = 0; for (const w of x) if (y.has(w)) n++; return Math.min(x.size, y.size) >= 2 && n / Math.min(x.size, y.size) >= 0.6; };
  for (const p of arr(points)) {
    if (items.some(i => i.id === p.id && (i.kept || i.covered_by))) continue;
    const by = items.find(i => i.kept && i.id !== p.id && samePoint(p.id, i.id));
    if (!by) continue;
    const it = items.find(i => i.id === p.id);
    if (it) Object.assign(it, { covered_by: by.id, reasons: ['duplicate'] }); else items.push({ id: p.id, by: '', heading: '', kept: false, covered_by: by.id, reasons: ['duplicate'], source: '', read: true });
  }
  items.sort((a, b) => a.id - b.id);
  const kept = items.filter(i => i.kept || i.covered_by).map(i => i.id);
  // A core point both kinds of writer tried, still without an approved item: no official page states it. It does not block
  // "Klaar"; write it from own experience without a source link (owner 2026-12-25).
  // off_point too: when both writers wrote about something else, no listed page covers the point (owner 2026-12-25).
  const SOURCE = new Set(['quote', 'quote_length', 'page', 'not_a_listed_page', 'no_source', 'off_point']);
  const sourceProblem = id => { const it = items.find(i => i.id === id); return !it || arr(it.reasons).every(r => SOURCE.has(r)); };
  const no_official = core.filter(id => !kept.includes(id) && tried.auto.has(id) && tried.ext.has(id) && sourceProblem(id));
  const core_missing = core.filter(id => !kept.includes(id) && !no_official.includes(id));
  const ready = section.items.length >= 3 && !core_missing.length;
  // An own fact is the business itself: no link on the page (owner 2026-12-27).
  const ownLine = /\n[ \t]*(?:Source|Bron|Fuente): \[own\.facts\]\(https:\/\/own\.facts\/\)[ \t]*(?=\n|$)/g;
  const markdown = section.items.length ? LS.markdown(section, langOf(language)).replace(/ · \[own\.facts\]\(https:\/\/own\.facts\/\)/g, '').replace(ownLine, '') : '';
  const parts = markdown.split(/\n(?=\d+\.\s+\*\*)/), headMd = (parts.shift() || '').trim();
  const blocks = parts.map((md, i) => ({ id: (section.items[i] || {}).point_id || (chosen[i] || {}).point_id, md: md.trim() }));
  return { section, markdown, head: headMd, blocks, items, missing, reasons, core, core_missing, no_official, duplicates, ready, chosen: chosen.map(d => ({ point_id: d.point_id, heading: d.heading, sentences: d.sentences })), used: [...used].sort((a, b) => a - b) };
}
// The prompt for only the rejected items, each with its reason. Empty when nothing is left to fix.
function repairPrompt({ question, language, points, checked, result, pages = null, voice = 'i', facts = [], business = '', nameCompetitors = false }) {
  // Every point not approved yet: rejected (with the reason) or not written at all (NOT CONFIRMED, skipped), when it has a
  // listed page (owner 2026-12-25: "afgekeurde punten van allemaal").
  const items = arr(result && result.items), kept = new Set(items.filter(i => i.kept || i.covered_by).map(i => i.id));
  const subset = arr(points).filter(p => !kept.has(p.id) && arr(p.links).length);
  if (!subset.length) return '';
  const repair = Object.fromEntries(subset.map(p => { const i = items.find(x => x.id === p.id);
    return [p.id, i ? 'REJECTED BEFORE: ' + JSON.stringify(i.heading) + ' — ' + (arr(i.reasons).map(r => r === 'no_source' ? 'the item has no ' + SOURCE[langOf(language)] + ' line; end every item with ' + SOURCE[langOf(language)] + ': [site](full URL)' : FIX[r] || r).join('; ') || 'it did not pass the check')
      : 'NOT WRITTEN BEFORE: read the listed pages again; write NOT CONFIRMED only when none of them states the point']; }));
  return writePrompt({ question, language, points: subset, checked, pages, repair, voice, facts, business, nameCompetitors });
}
// The pages a written answer names, for the check of an external or Perplexity answer.
const namedPages = draft => [...new Set(arr(draft.items).map(i => (i.sentences[0] || {}).source_url).filter(u => /^https?:\/\//.test(u) && u !== OWN_URL))].slice(0, LS.MAX_PAGES);
// The pages to read for the automatic way: spread over the points (prewrite-list-section.pagesToRead).
const pagesFor = points => LS.pagesToRead(arr(points).map(p => ({ point: p.point, links: p.links.filter(u => u !== OWN_URL).map(url => ({ url })) })));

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

// A core point no official page states: an own-experience proposal for the owner to adjust (owner 2026-12-25: "als iets
// niet klopt moet het systeem werken"). No source, no numbers, no names: the owner's own practice.
function ownPrompt({ question, language, points, ids, facts = [], business = '' }) {
  const L = LANGS[langOf(language)], ps = arr(points).filter(p => arr(ids).includes(p.id));
  if (!ps.length) return '';
  return ['Write one list item per point below for a web page that answers: ' + JSON.stringify(clean(question, 300)) + '. Write in ' + L + '.',
    'No official page states these points, so write them as the own practice of the consultant who publishes the page, in the first person singular ("En mis auditorías…", "Reviso…").',
    ...(arr(facts).length ? ['The business states these OWN FACTS about itself; use them where they fit, copied exactly. They are the only numbers, prices and names you may use:', ...arr(facts).map(f => '- ' + f)] : []),
    'Rules: heading of 3 to 8 words in the imperative; 2 or 3 short sentences; no source, no links, no numbers, no percentages, no prices, no names of tools, brands or companies' + (arr(facts).length ? ' other than in the OWN FACTS' : '') + (business ? ' (never a competitor of ' + clean(business, 160) + ')' : '') + ', no promises of results; no filler words. Do not claim what Google or any AI system does.',
    'Format, nothing else:', 'N. **<heading>**', '<sentence 1> <sentence 2> <sentence 3>', '',
    ...ps.map(p => p.id + '. ' + clean(p.point, 200) + (arr(p.said).length ? ' (AI systems said: ' + arr(p.said).slice(0, 3).map(s => JSON.stringify(clean(s.excerpt, 160))).join('; ') + ')' : ''))].join('\n');
}
function ownOf(text) {
  const out = []; let cur = null;
  for (const line of String(text || '').replace(/\r/g, '').split('\n')) {
    const m = /^\s*(\d+)\.\s+\*\*(.+?)\*\*\s*$/.exec(line);
    if (m) { cur = { id: Number(m[1]), heading: clean(m[2], 120), text: '' }; out.push(cur); continue; }
    if (!cur || !line.trim() || /^\s*(Fuente|Bron|Source|Passage)\s*:/i.test(line) || /^\s*(CHECK|##)/.test(line)) continue;
    cur.text = (cur.text + ' ' + line.trim()).trim();
  }
  return out.filter(x => x.text);
}
// The section in point order, numbered 1…N: approved items and own-experience items.
function compose({ head, blocks }, own = []) {
  const all = [...arr(blocks).map(b => ({ id: b.id, md: String(b.md || '').trim() })),
    ...arr(own).filter(o => o && o.text).map(o => ({ id: o.id, md: '1. **' + o.heading + '**\n   ' + o.text }))].sort((a, b) => a.id - b.id);
  return [String(head || '').trim(), all.map((b, i) => b.md.replace(/^\d+\./, (i + 1) + '.')).join('\n')].filter(Boolean).join('\n\n');
}
// One site behind most points is a weak section, even when it is neutral (owner 2026-12-27).
function oneSite(points) {
  const hosts = arr(points).map(p => arr(p.links).filter(u => u !== OWN_URL).map(hostOf)).filter(h => h.length);
  if (hosts.length < 2) return null;
  const only = {}; for (const hs of hosts) if (new Set(hs).size === 1) only[hs[0]] = (only[hs[0]] || 0) + 1;
  const [host, n] = Object.entries(only).sort((a, b) => b[1] - a[1])[0] || [];
  return host && n * 2 > hosts.length ? { host, points: n, sourced: hosts.length } : null;
}
// A brief without a website (owner 2026-12-29): someone who starts a site on this topic. Every site that sells a product
// or service on the topic competes with it; information sites without a sale stay neutral.
const NEW_SITE_BUSINESS = 'A new website that will publish its own answer to this question and may later offer services on this topic. Every site that sells a product or service on this topic competes with it (practitioners, agencies, coaches, training companies, tools, shops, booking sites); official bodies, research, news, encyclopedias and information sites that sell nothing on the topic do not.';
module.exports = { FIX, NEW_SITE_BUSINESS, isOfficialLink: u => isOfficial(u), isDocument, isForum, isEmployerRanking, oneSite, isDoQuestion, canonical, TOOLISH, rivalShare, OWN_URL, factsOf, ownPage, withOwn, BUSINESSES, businessOf, classifyPrompt, classifyOf, citedHosts, META, sourceStats, dedupePrompt, dedupeOf, tidyItem, judgeAll, ownPrompt, ownOf, compose,  judgePrompt, judgeOf, judgedKeys, quality, repairPrompt, PAGE_CHARS, stripTracking, realign, isQuestion, questionPrompt, questionsOf, SYSTEMS, LANGS, observationsOf, pointsPrompt, pointsOf, writePrompt, parseWritten, check, namedPages, pagesFor, langOf };
