'use strict';
// A review of the brief before it is delivered (owner 2026-12-14, package "Kwaliteit + presentatie", after the review by
// the requester of the brief "Doorzichtig en transparant zeil"):
// - checks that flag what a reader would stumble over: an example marker without its example, a FAQ answer too thin to
//   answer, a section without content, a step that points to nothing, a guide for a buying search, a title that sells
//   while the H1 explains, the same gap for several ranking pages;
// - an optional AI pass that only flags statements that contradict each other (it adds no facts);
// - which domains each AI system cites, and a question when the research had no website: is one of these pages yours?
// - a ranking page's gap that repeats another page's gap is left out (nine times "mist een vergelijking PVC vs PE").

const langOf = b => { const l = String(b && b.language || '').slice(0, 2).toLowerCase(); return l === 'nl' || l === 'es' ? l : 'en'; };
const str = v => typeof v === 'string' ? v.trim() : '';
const arr = v => Array.isArray(v) ? v : [];
const SYSTEMS = { google_aio: 'Google AI Overview / Gemini', chatgpt: 'ChatGPT', perplexity: 'Perplexity', claude: 'Claude', copilot: 'Copilot' };
const hostOf = u => { try { return new URL(String(u)).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; } };

const TEXT = {
  en: {
    PLACEHOLDER: f => `An empty placeholder is left in ${f}.`,
    THIN_FAQ: q => `The FAQ answer to "${q}" is too short to answer the question.`,
    EMPTY_SECTION: h => `The section "${h}" has no points to cover.`,
    STEP_POINTS_TO_NOTHING: s => `Step ${s} points to something the brief does not contain.`,
    GUIDE_FOR_BUYING_SEARCH: 'People who search this want to buy, but the page is planned as a guide. Put the buying guide on your category page first.',
    TITLE_SELLS_H1_EXPLAINS: 'The SEO title sells ("buy") while the H1 explains (a guide). Make both promise the same page.',
    SAME_GAP: n => `For ${n} ranking page(s) the gap repeated a gap already given; those repeats are left out.`,
    NO_VERIFIED_NUMBERS: 'No number in this brief was found on a source page. Check every size, price and percentage before you publish it.',
    CONTRADICTION: (a, b) => `These two statements contradict each other: "${a}" and "${b}".`,
    HOOK_REPEATS_AI: (n, list) => `${n} citation hook(s) mostly repeat what the AI answers already say: ${list}. Add your practice knowledge or a point the AI answers miss.`,
    ownPage: 'Is one of these pages yours? Then start again with your website: the brief will advise expanding that page.',
    PAGE_OTHER_TOPIC: list => 'This question is about another topic than this page. Answering it here changes what the page is about and can weaken it for its own searches. ' +
      (list ? 'Better: run Growth with this question on ' + list + ', or answer it on a new page.' : 'Better: answer it on a new page and link to it from this one.'),
    DETECTION_BYPASS: q => `The brief suggests getting past AI detection ("${q}"). Google treats text made to evade detection as a spam risk, and it does not fit a quality brand: write for the reader, check the facts, and leave this out.`,
    HOMEPAGE_SPECIFIC_QUESTION: list => 'This specific question is planned on your homepage. A homepage carries your brand and main topic; a new H1 and sections for one question can weaken it. ' +
      (list ? 'Better: expand ' + list + ', or answer it on a new page.' : 'Better: answer it on a new page and link to it from the homepage.')
  },
  nl: {
    PLACEHOLDER: f => `Er staat een lege plek in ${f}.`,
    THIN_FAQ: q => `Het FAQ-antwoord op "${q}" is te kort om de vraag te beantwoorden.`,
    EMPTY_SECTION: h => `De sectie "${h}" heeft geen punten om te behandelen.`,
    STEP_POINTS_TO_NOTHING: s => `Stap ${s} verwijst naar iets wat niet in de brief staat.`,
    GUIDE_FOR_BUYING_SEARCH: 'Wie hierop zoekt wil kopen, maar de pagina is opgezet als gids. Zet de koopgids eerst op uw categoriepagina.',
    TITLE_SELLS_H1_EXPLAINS: 'De SEO-titel verkoopt ("kopen") terwijl de H1 uitlegt (een gids). Laat beide hetzelfde beloven.',
    SAME_GAP: n => `Bij ${n} pagina(’s) uit de ranking herhaalde het gat een eerder gat; die herhalingen zijn weggelaten.`,
    NO_VERIFIED_NUMBERS: 'Geen enkel getal in deze brief is op een bronpagina gevonden. Controleer elke maat, prijs en elk percentage voordat u het publiceert.',
    CONTRADICTION: (a, b) => `Deze twee uitspraken spreken elkaar tegen: "${a}" en "${b}".`,
    HOOK_REPEATS_AI: (n, list) => `${n} citation hooks herhalen vooral wat de AI-antwoorden al zeggen: ${list}. Voeg uw praktijkkennis toe of een punt dat de AI-antwoorden missen.`,
    ownPage: 'Is een van deze pagina’s van u? Begin dan opnieuw met uw website: de brief adviseert dan die pagina uit te breiden.',
    PAGE_OTHER_TOPIC: list => 'Deze vraag gaat over een ander onderwerp dan deze pagina. Hem hier beantwoorden verandert waar de pagina over gaat en kan haar verzwakken voor haar eigen zoekopdrachten. ' +
      (list ? 'Beter: draai Growth met deze vraag op ' + list + ', of beantwoord hem op een nieuwe pagina.' : 'Beter: beantwoord hem op een nieuwe pagina en link ernaar vanaf deze.'),
    DETECTION_BYPASS: q => `De brief stelt voor om AI-detectie te omzeilen ("${q}"). Google ziet tekst die detectie moet ontwijken als spamrisico, en het past niet bij een kwaliteitsmerk: schrijf voor de lezer, controleer de feiten en laat dit weg.`,
    HOMEPAGE_SPECIFIC_QUESTION: list => 'Deze specifieke vraag is gepland op uw homepage. Een homepage draagt uw merk en hoofdonderwerp; een nieuwe H1 en secties voor één vraag kunnen die verzwakken. ' +
      (list ? 'Beter: breid ' + list + ' uit, of beantwoord de vraag op een nieuwe pagina.' : 'Beter: beantwoord de vraag op een nieuwe pagina en link ernaar vanaf de homepage.')
  },
  es: {
    PLACEHOLDER: f => `Queda un hueco vacío en ${f}.`,
    THIN_FAQ: q => `La respuesta a "${q}" es demasiado corta para responder la pregunta.`,
    EMPTY_SECTION: h => `La sección "${h}" no tiene puntos que tratar.`,
    STEP_POINTS_TO_NOTHING: s => `El paso ${s} remite a algo que el brief no contiene.`,
    GUIDE_FOR_BUYING_SEARCH: 'Quien busca esto quiere comprar, pero la página está planteada como guía. Ponga primero la guía de compra en su página de categoría.',
    TITLE_SELLS_H1_EXPLAINS: 'El título SEO vende ("comprar") mientras el H1 explica (una guía). Haga que ambos prometan lo mismo.',
    SAME_GAP: n => `En ${n} página(s) del ranking la carencia repetía una ya indicada; esas repeticiones se han omitido.`,
    NO_VERIFIED_NUMBERS: 'Ninguna cifra de este brief se encontró en una página de origen. Compruebe cada medida, precio y porcentaje antes de publicarlo.',
    CONTRADICTION: (a, b) => `Estas dos afirmaciones se contradicen: "${a}" y "${b}".`,
    HOOK_REPEATS_AI: (n, list) => `${n} citation hooks repiten sobre todo lo que ya dicen las respuestas de IA: ${list}. Añada su conocimiento práctico o un punto que falte en las respuestas de IA.`,
    ownPage: '¿Alguna de estas páginas es suya? Empiece de nuevo con su sitio web: el brief le aconsejará ampliar esa página.',
    PAGE_OTHER_TOPIC: list => 'Esta pregunta trata de otro tema que esta página. Responderla aquí cambia de qué trata la página y puede debilitarla para sus propias búsquedas. ' +
      (list ? 'Mejor: ejecute Growth con esta pregunta en ' + list + ', o respóndala en una página nueva.' : 'Mejor: respóndala en una página nueva y enlácela desde esta.'),
    DETECTION_BYPASS: q => `El brief propone evitar la detección de IA ("${q}"). Google considera un riesgo de spam el texto hecho para eludir la detección, y no encaja con una marca de calidad: escriba para el lector, compruebe los datos y omita esto.`,
    HOMEPAGE_SPECIFIC_QUESTION: list => 'Esta pregunta específica está planificada en su página de inicio. La página de inicio lleva su marca y su tema principal; un nuevo H1 y secciones para una sola pregunta pueden debilitarla. ' +
      (list ? 'Mejor: amplíe ' + list + ', o responda la pregunta en una página nueva.' : 'Mejor: responda la pregunta en una página nueva y enlácela desde la página de inicio.')
  }
};
const FIELD_NAME = {
  en: { opening: 'the opening answer', outline: 'the page plan', faq: 'the FAQ', facts: 'the quick facts', meta: 'the meta data', takeaways: 'the key takeaways' },
  nl: { opening: 'het openingsantwoord', outline: 'het paginaplan', faq: 'de veelgestelde vragen', facts: 'de snelle feiten', meta: 'de metadata', takeaways: 'de kernpunten' },
  es: { opening: 'la respuesta inicial', outline: 'el plan de página', faq: 'las preguntas frecuentes', facts: 'los datos rápidos', meta: 'los metadatos', takeaways: 'los puntos clave' }
};

// "(bv.)", "(e.g. )", "[...]", "<...>", "TBD", "insufficient_data" in text a reader or writer uses.
const PLACEHOLDER = /\(\s*(?:bv\.?|bijv\.?|e\.g\.?|p\.\s?ej\.?|z\.\s?b\.?)\s*\)|\[\s*(?:\.\.\.|…|x+|todo|tbd)\s*\]|<\s*[a-z _-]{3,40}\s*>|\binsufficient_data\b|\b(?:TBD|TODO|lorem ipsum)\b/i;
const BUY = /\b(?:kopen|bestellen|buy|order|shop|comprar|precio|prijs|price)\b/i;
const GUIDE = /\b(?:gids|guide|gu[ií]a|handleiding|uitleg|explained)\b/i;
const tokens = t => new Set(String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 3));
const similar = (a, b) => { const x = tokens(a), y = tokens(b); if (!x.size || !y.size) return false; let n = 0; for (const w of x) if (y.has(w)) n++; return n / Math.min(x.size, y.size) >= 0.6; };

// A gap that repeats one given for a higher ranking page is left out of that row; the row's own findings stay.
function dedupeGaps(table) {
  const rows = arr(table), seen = [];
  let repeats = 0;
  for (const r of rows) {
    if (!r || typeof r !== 'object') continue;
    const gap = str(r.the_gap) + ' ' + str(r.what_to_add);
    if (!gap.trim() || /^insufficient_data$/i.test(str(r.the_gap))) continue;
    if (seen.some(s => similar(s, gap))) { r.the_gap = ''; r.what_to_add = ''; r.gap_repeated = true; repeats++; }
    else seen.push(gap);
  }
  return repeats;
}

// Which domains each AI system cites, most systems first.
function citationOverlap(b) {
  const by = new Map();
  for (const [key, x] of Object.entries(b && b.ai_systems_analysis || {})) {
    if (!x || typeof x !== 'object' || !x.checked || !SYSTEMS[key]) continue;
    const urls = [...arr(x.citation_sources).map(s => s && s.exact_url), ...arr(x.exact_page_citations), ...arr(x.domain_citations).map(d => /^https?:/i.test(d) ? d : 'https://' + d)];
    for (const u of urls) {
      const d = hostOf(u);
      if (!d) continue;
      const e = by.get(d) || { domain: d, systems: [], pages: new Set() };
      if (!e.systems.includes(key)) e.systems.push(key);
      e.pages.add(String(u));
      by.set(d, e);
    }
  }
  return [...by.values()].map(e => ({ domain: e.domain, systems: e.systems, system_names: e.systems.map(k => SYSTEMS[k]), pages: e.pages.size }))
    .sort((a, b) => b.systems.length - a.systems.length || b.pages - a.pages || a.domain.localeCompare(b.domain)).slice(0, 12);
}

function checks(b) {
  const l = langOf(b), T = TEXT[l], F = FIELD_NAME[l], flags = [];
  const add = (code, message, field) => flags.push({ code, field, message });
  const places = [
    ['opening', [str(b.opening_passage && b.opening_passage.direct_answer), str(b.ai_answer && b.ai_answer.direct_answer)]],
    ['takeaways', arr(b.ai_answer && b.ai_answer.key_takeaways)],
    ['outline', [].concat(arr(b.definitive_outline).length ? arr(b.definitive_outline) : arr(b.page_blueprint)).flatMap(s => s ? [s.h2, s.citation_hook, ...arr(s.cover)] : [])],
    ['faq', arr(b.paa_questions).flatMap(x => x ? [x.q, x.a] : [])],
    ['facts', arr(b.quick_facts).map(f => f && (f.label + ': ' + f.value))],
    ['meta', [b.meta_package && b.meta_package.seo_title, b.meta_package && b.meta_package.meta_description, b.meta_package && b.meta_package.h1]]
  ];
  for (const [k, list] of places) if (list.some(x => typeof x === 'string' && PLACEHOLDER.test(x))) add('PLACEHOLDER', T.PLACEHOLDER(F[k]), k);
  for (const x of arr(b.paa_questions)) if (x && str(x.q) && str(x.a).split(/\s+/).filter(Boolean).length < 12) add('THIN_FAQ', T.THIN_FAQ(str(x.q)), 'paa_questions');
  for (const s of arr(b.definitive_outline).length ? arr(b.definitive_outline) : arr(b.page_blueprint))
    if (s && str(s.h2) && !arr(s.cover).length && !str(s.citation_hook) && !/veelgestelde|frequently|preguntas/i.test(s.h2)) add('EMPTY_SECTION', T.EMPTY_SECTION(str(s.h2)), 'definitive_outline');
  for (const a of arr(b.action_plan)) {
    const t = str(a && a.action);
    if (!t) continue;
    const linksMissing = /\b(?:externe links?|external links?|enlaces externos|autoriteitsbronnen|authority sources)\b/i.test(t) && !arr(b.external_link_targets).length && /\b(?:opgegeven|given|specified|indicad[ao]s)\b/i.test(t);
    const bare = /\b(?:de|the|la)\s+(?:sectie|section|sección)\b(?=\s*(?:in\b|aan\b|with\b|con\b|met\b|[,.;]|$))/i.test(t);
    if (linksMissing || bare || /\b[a-z]+_[a-z_]+\b/.test(t)) add('STEP_POINTS_TO_NOTHING', T.STEP_POINTS_TO_NOTHING(a.step || ''), 'action_plan');
  }
  const intent = String(b.search_intent && (b.search_intent.primary || b.search_intent.auto_detected) || '').toLowerCase();
  const treatment = String(b.content_decision && b.content_decision.recommended_treatment || '').toUpperCase();
  const m = b.meta_package || {};
  const guide = GUIDE.test(str(m.h1) + ' ' + str(m.url_slug));
  if (/^(?:commercial|transactional)$/.test(intent) && treatment === 'CREATE_NEW_PAGE' && guide && !(b.content_decision && b.content_decision.placement === 'CATEGORY_PAGE_FIRST'))
    add('GUIDE_FOR_BUYING_SEARCH', T.GUIDE_FOR_BUYING_SEARCH, 'content_decision');
  if (BUY.test(str(m.seo_title)) && GUIDE.test(str(m.h1)) && !BUY.test(str(m.h1))) add('TITLE_SELLS_H1_EXPLAINS', T.TITLE_SELLS_H1_EXPLAINS, 'meta_package');
  // A citation hook that mostly repeats the AI answers gives an AI no reason to cite this page (owner 2026-12-14).
  const repeating = require('./prewrite-expert-input.cjs').hooksRepeatingAi(b);
  if (repeating.length) add('HOOK_REPEATS_AI', T.HOOK_REPEATS_AI(repeating.length, repeating.map(x => '"' + x.h2 + '"').join(', ')), 'definitive_outline');
  // Advice to get past AI detection (owner 2026-12-16): flagged, never silently kept. Explaining detectors is fine.
  const BYPASS = /\b(?:bypass(?:es|ed|ing)?|evad(?:e|es|ing)|avoid(?:s|ing)?|beat(?:s|ing)?|pass(?:es|ing)?|trick(?:s|ing)?|fool(?:s|ing)?)\s+(?:the\s+)?(?:ai[-\s]?)?detect(?:ion|ors?)\b|\bundetectable\b|\b(?:ai-?)?detectie\s+(?:te\s+)?(?:omzeilen|ontwijken|misleiden)\b|\b(?:evitar|eludir|burlar|enga[ñn]ar)\s+(?:la\s+|los\s+)?detec(?:ci[oó]n|tores)\b/i;
  const allText = [...places.flatMap(([, list]) => list), ...arr(b.definitive_outline).concat(arr(b.page_blueprint)).flatMap(s => s ? [s.purpose] : []), ...arr(b.action_plan).map(a => a && a.action)]
    .filter(x => typeof x === 'string');
  const bypass = allText.find(x => BYPASS.test(x));
  if (bypass) add('DETECTION_BYPASS', T.DETECTION_BYPASS((bypass.match(BYPASS) || [''])[0]), 'definitive_outline');
  // Free Growth: a specific question planned on the homepage, with the own pages that fit it better (owner 2026-12-16).
  const fit = b.growth_context && b.growth_context.target_fit;
  if (fit && (fit.state === 'homepage_specific_question' || fit.state === 'page_other_topic')) {
    const cited = { en: 'cited by', nl: 'geciteerd door', es: 'citada por' }[l] || 'cited by';
    const list = arr(fit.better_pages).filter(p => p && p.url).map(p => p.url + (arr(p.cited_by).length ? ' (' + cited + ' ' + p.cited_by.join(', ') + ')' : '')).join('; ');
    if (fit.state === 'homepage_specific_question') add('HOMEPAGE_SPECIFIC_QUESTION', T.HOMEPAGE_SPECIFIC_QUESTION(list), 'content_decision');
    else add('PAGE_OTHER_TOPIC', T.PAGE_OTHER_TOPIC(list), 'content_decision');
  }
  const fs = b.fact_safety || {}, ov = fs.output_validation || {};
  if (ov.passed === false && !arr(b.price_facts).length && !arr(b.measurement_facts).length) add('NO_VERIFIED_NUMBERS', T.NO_VERIFIED_NUMBERS, 'fact_safety');
  return flags;
}

// The deterministic review; AI flags found earlier (contradictions) are kept.
function reviewBrief(b) {
  if (!b || typeof b !== 'object') return b;
  const l = langOf(b), prev = b.brief_review && typeof b.brief_review === 'object' ? b.brief_review : {};
  const repeats = dedupeGaps(b.competitor_table) + (Number(prev.repeated_gaps) || 0);
  const flags = checks(b);
  if (repeats) flags.push({ code: 'SAME_GAP', field: 'competition_gaps', message: TEXT[l].SAME_GAP(repeats) });
  const overlap = citationOverlap(b);
  b.citation_overlap = overlap;
  b.brief_review = { flags: flags.concat(arr(prev.ai_flags)), ai_flags: arr(prev.ai_flags), repeated_gaps: repeats,
    own_page_question: !!b.research_only && overlap.some(e => e.systems.length >= 2) ? TEXT[l].ownPage : '' };
  return b;
}

// Statements a reader or writer uses, for the AI check.
function statements(b) {
  const out = [];
  const push = (field, t) => { if (typeof t === 'string' && t.trim().length > 20) out.push({ field, text: t.trim().slice(0, 400) }); };
  push('opening', b.opening_passage && b.opening_passage.direct_answer);
  arr(b.ai_answer && b.ai_answer.key_takeaways).forEach(t => push('takeaways', t));
  arr(b.paa_questions).forEach(x => x && push('faq', x.a));
  for (const s of arr(b.definitive_outline)) if (s) { push('outline', s.citation_hook); arr(s.cover).forEach(c => push('outline', c)); }
  arr(b.quick_facts).forEach(f => f && push('facts', f.label + ': ' + f.value));
  push('conclusion', b.conclusion && b.conclusion.recap);
  return out.slice(0, 60);
}
// critic(prompt) returns parsed JSON or null. Only pairs whose quotes are literally in the brief are kept.
async function aiContradictions(b, critic) {
  if (typeof critic !== 'function') return [];
  const items = statements(b);
  if (items.length < 2) return [];
  const prompt = 'You check a content brief. Find statements below that CONTRADICT each other: two statements that cannot both be true '
    + '(for example one says a material is tear-resistant and another says it is less durable for the same use). Do not judge style, '
    + 'do not add facts, do not report statements that merely differ in detail. Return ONLY JSON: {"contradictions":[{"a":"<exact quote>","b":"<exact quote>"}]} '
    + 'with at most 5 items, quotes copied exactly (max 120 characters each) from the statements. Return {"contradictions":[]} when there are none.\n\n'
    + items.map((x, i) => (i + 1) + '. ' + x.text).join('\n');
  let res = null;
  try { res = await critic(prompt); } catch { res = null; }
  const all = items.map(x => x.text).join('\n');
  const T = TEXT[langOf(b)];
  return arr(res && res.contradictions).filter(c => c && str(c.a).length > 8 && str(c.b).length > 8 && all.includes(str(c.a)) && all.includes(str(c.b)) && str(c.a) !== str(c.b))
    .slice(0, 5).map(c => ({ code: 'CONTRADICTION', field: 'brief', message: T.CONTRADICTION(str(c.a), str(c.b)), a: str(c.a), b: str(c.b) }));
}
async function addAiReview(b, critic) {
  const found = await aiContradictions(b, critic);
  b.brief_review = Object.assign({}, b.brief_review, { ai_flags: found });
  return reviewBrief(b);
}

module.exports = { reviewBrief, addAiReview, aiContradictions, citationOverlap, dedupeGaps, statements };
