'use strict';
// Final polish of a Pre-Write brief, run in the final publication pass (owner 2026-12-12, review of the Spanish brief
// "Chat IA para adultos"). Each step is deterministic and safe to run more than once.
// 1. Source names in the action plan that the research never found are left out ("niet relevant moet er niet in"):
//    "(AEPD, Pew Research, etc.)" → "(AEPD)".
// 2. Title Case headings become sentence case in languages that write titles that way. A word is lowered only when the
//    brief itself uses it in lower case, so names ("España", "Google") and acronyms keep their capitals.
// 3. A commercial intent (from the live top 10) gets a section that helps choose when the outline has none.

const SENTENCE_CASE = new Set(['es', 'nl', 'fr', 'it', 'pt']);
const langOf = b => String(b && b.language || '').trim().toLowerCase().slice(0, 2);

// The research the brief rests on; the model's own narrative is not proof that a source exists.
const EVIDENCE_KEYS = ['ai_system_evidence', 'ai_systems_analysis', 'evidence', 'competitor_table', 'external_link_targets', 'internal_link_targets',
  'visibility_research', 'website_evidence', 'customer_question', 'serp_results', 'ai_source_leads'];
function evidenceText(b) {
  return EVIDENCE_KEYS.map(k => b && b[k] != null ? JSON.stringify(b[k]) : '').join(' ').toLowerCase();
}
const ETC = /^(?:etc\.?|e\.g\.?|p\.\s?ej\.?|bijv\.?|o\.a\.?|and\s+others|y\s+otros|en\s+andere)$/i;
function dropUnknownSources(text, corpus) {
  return String(text || '').replace(/\s*\(([^()]{2,160})\)/g, (whole, inside) => {
    const items = inside.split(/\s*,\s*|\s+(?:and|y|en|und|et)\s+/).map(x => x.trim()).filter(Boolean);
    const names = items.filter(x => !ETC.test(x));
    // Only a list of names: every item starts with a capital ("(deletion, access)" is no source list).
    if (!names.length || !names.every(x => /^\p{Lu}/u.test(x))) return whole;
    const known = names.filter(x => corpus.includes(x.toLowerCase()));
    if (known.length === names.length && known.length === items.length) return whole;
    return known.length ? ' (' + known.join(', ') + ')' : '';
  }).replace(/\s+([.,;:!?])/g, '$1').replace(/\s{2,}/g, ' ').trim();
}

// The capitalised words of country names in the languages the briefs are written in (Intl region data, every country alike).
let COUNTRY_WORDS = null;
const COUNTRY_FULL = [];
function countryWords() {
  if (COUNTRY_WORDS) return COUNTRY_WORDS;
  const out = new Set();
  for (const lang of ['en', 'es', 'nl', 'fr', 'it', 'pt']) {
    let d = null; try { d = new Intl.DisplayNames([lang], { type: 'region', fallback: 'none' }); } catch (_e) { continue; }
    for (let a = 65; a <= 90; a++) for (let c = 65; c <= 90; c++) {
      let n = null; try { n = d.of(String.fromCharCode(a, c)); } catch (_e) { n = null; }
      if (n && n.length > 2) for (const w of n.split(/[\s()-]+/)) if (/^\p{Lu}\p{Ll}{2,}$/u.test(w)) out.add(w.toLowerCase());
      if (n && /\s/.test(n) && !/[()]/.test(n)) COUNTRY_FULL.push(n);
    }
  }
  // Ordinary words inside country names ("Central African Republic", "Corea del Norte") are no names on their own.
  for (const w of ['central', 'republic', 'república', 'republiek', 'république', 'repubblica', 'democratic', 'democrática', 'federal',
    'state', 'states', 'estados', 'united', 'unidos', 'unido', 'new', 'nueva', 'nuevo', 'nieuw', 'saint', 'santa', 'san', 'sint',
    'north', 'south', 'east', 'west', 'norte', 'sur', 'este', 'oeste', 'noord', 'zuid', 'oost', 'west', 'island', 'islands', 'isla',
    'islas', 'eiland', 'eilanden', 'îles', 'isole', 'ilhas', 'kingdom', 'reino', 'koninkrijk', 'países', 'bajos', 'city', 'ciudad',
    'territory', 'territorio', 'outlying', 'minor', 'and', 'the', 'del', 'las', 'los'])
    out.delete(w);
  COUNTRY_WORDS = out;
  return out;
}

// Every later word that starts with a capital is lowered, unless the brief writes it with a capital in the middle of a
// sentence of its own text (a name: "En España", "bij Praxis"). The proof comes from the body of the brief, not from its titles or links (owner
// 2026-12-14: "uw complete Keuzegids", "Waar Let U Op Bij de Aankoop?", "Onderhoud en Levensduur"). Acronyms ("PVC",
// "IA") and a brand after " | " keep their capitals.
function sentenceCase(title, body) {
  const text = String(title || '');
  const bar = text.lastIndexOf(' | ');
  const head = bar > 0 ? text.slice(0, bar) : text, tail = bar > 0 ? text.slice(bar) : '';
  const plain = String(body || '').replace(/https?:\/\/\S+|[\w.-]+\.(?:com|nl|es|be|de|fr|eu|org|net|site)\b\S*/gi, ' ');
  const esc = w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let first = true;
  countryWords();
  const out = head.split(/(\s+)/).map(part => {
    if (!/\p{L}/u.test(part)) return part;
    if (first) { first = false; return part; }
    const m = part.match(/^([^\p{L}]*)(\p{Lu}\p{Ll}*)([^\p{L}]*)$/u);
    if (!m) return part;
    const lower = m[2].toLowerCase();
    // A country name keeps its capital (owner 2026-12-29: "Expertos en perú").
    if (countryWords().has(lower)) return part;
    // A capital in the middle of a sentence proves a name, even when a search query in the brief wrote it in lower case
    // ("…empresa perú" next to "su empresa en Perú").
    if (new RegExp('\\p{Ll}[,;:)]?\\s+' + esc(m[2]) + '(?![\\p{L}])', 'u').test(plain)) return part;
    if (new RegExp('(?<![\\p{L}])' + esc(lower) + '(?![\\p{L}])', 'u').test(plain)) return m[1] + lower + m[3];
    return m[1] + lower + m[3];
  }).join('');
  // A country name of several words keeps all its capitals ("Estados Unidos", "Países Bajos").
  const named = /\p{Lu}/u.test(head) ? COUNTRY_FULL.reduce((t, n) => {
    const i = head.indexOf(n); if (i < 0) return t;
    return t.slice(0, i) + n + t.slice(i + n.length);
  }, out) : out;
  return named + tail;
}

// The text of the brief without its titles, headings and action plan: where a name shows how it is written.
function bodyText(b) {
  const copy = JSON.parse(JSON.stringify(b || {}));
  delete copy.meta_package; delete copy.action_plan; delete copy.recommended_structure; delete copy.structure_contract;
  for (const k of ['page_blueprint', 'definitive_outline']) if (Array.isArray(copy[k])) copy[k].forEach(x => { if (x) delete x.h2; });
  const out = [];
  (function walk(v) { if (typeof v === 'string') out.push(v); else if (v && typeof v === 'object') Object.values(v).forEach(walk); })(copy);
  return out.join(' .\n');
}

const CHOICE = /(?<![\p{L}])(?:elegir|escoger|comparar|comparativa|comparaci[oó]n|mejor(?:es)?|alternativas?|choose|choosing|compare|comparison|best|alternatives?|kiezen|kies|vergelijk(?:en|ing)?|beste|choisir|comparatif|meilleur[es]*|scegliere|confronto|migliori|escolher|comparar|melhores|vs\.?|versus|criteri(?:a|os|en))(?![\p{L}])/iu;
const CHOICE_SECTION = {
  en: { h2: 'How to choose: criteria to compare the options', purpose: 'Help the reader compare the options and decide which one fits.',
    cover: ['Criteria that matter when choosing', 'Comparison of the main options', 'Which option fits which need'] },
  es: { h2: 'Cómo elegir: criterios para comparar las opciones', purpose: 'Ayudar al lector a comparar las opciones y decidir cuál le conviene.',
    cover: ['Criterios importantes al elegir', 'Comparación de las opciones principales', 'Qué opción conviene según cada necesidad'] },
  nl: { h2: 'Zo kiest u: criteria om de opties te vergelijken', purpose: 'Help de lezer de opties te vergelijken en te kiezen wat past.',
    cover: ['Criteria die tellen bij het kiezen', 'Vergelijking van de belangrijkste opties', 'Welke optie past bij welke behoefte'] }
};
function ensureChoiceSection(b) {
  if (String(b && b.search_intent && b.search_intent.primary || '').toLowerCase() !== 'commercial') return;
  const outlines = ['page_blueprint', 'definitive_outline'].filter(k => Array.isArray(b[k]) && b[k].length);
  if (!outlines.length) return;
  if (outlines.some(k => b[k].some(x => x && CHOICE.test(String(x.h2 || ''))))) return;
  const t = CHOICE_SECTION[langOf(b)] || CHOICE_SECTION.en;
  for (const k of outlines) b[k].splice(Math.min(1, b[k].length), 0, { h2: t.h2, purpose: t.purpose, cover: t.cover.slice(), target_words: 300, citation_hook: '' });
}

// The action plan in plain words (owner 2026-12-14, brief "doorzichtig en transparant zeil": steps named 'page_blueprint',
// 'quick_facts' and 'external_link_targets', asked to add external links when there were none, named a 'use_cases' section
// that does not exist, and gave the page another title than the H1).
const SECTION_NAMES = {
  page_blueprint: ['the page plan', 'het paginaplan', 'el plan de página'], definitive_outline: ['the page plan', 'het paginaplan', 'el plan de página'],
  ai_answer: ['the opening answer', 'het openingsantwoord', 'la respuesta inicial'], opening_passage: ['the opening answer', 'het openingsantwoord', 'la respuesta inicial'],
  quick_facts: ['the quick facts', 'de snelle feiten', 'los datos rápidos'], paa_questions: ['the frequently asked questions', 'de veelgestelde vragen', 'las preguntas frecuentes'],
  external_link_targets: ['the external sources', 'de externe bronnen', 'las fuentes externas'], internal_link_targets: ['the internal links', 'de interne links', 'los enlaces internos'],
  entity_strategy: ['the entities', 'de entiteiten', 'las entidades'], conclusion: ['the conclusion', 'de conclusie', 'la conclusión'],
  competition_gaps: ['the competitor gaps', 'de gaten bij concurrenten', 'las carencias de la competencia'], key_takeaways: ['the key takeaways', 'de kernpunten', 'los puntos clave'],
  schema_advice: ['the schema advice', 'het schema-advies', 'el consejo de schema'], meta_package: ['the meta data', 'de metadata', 'los metadatos']
};
const filled = v => Array.isArray(v) ? v.length > 0 : v && typeof v === 'object' ? Object.values(v).some(x => x != null && x !== '' && !(Array.isArray(x) && !x.length)) : typeof v === 'string' ? v.trim() !== '' : v != null;
const EXTERNAL_LINKS = /\b(?:externe\s+links?|external\s+links?|enlaces\s+externos?|autoriteitsbronnen|authority\s+sources?|fuentes\s+de\s+autoridad|bronnen\s+van\s+autoriteit)\b/i;
const GIVEN_SOURCES = /\b(?:opgegeven|gespecificeerde?|genoemde|aanbevolen|given|specified|provided|listed|recommended|indicad[ao]s|recomendad[ao]s|propuest[ao]s)\b/i;
const SECTION_WORD = "(?:\\s+(?:secties|sectie|sections?|secciones|sección))?";
// "vul de sectie in", "fill in the section", "complete la sección": a section without a name.
const BARE_SECTION = /\b(?:de|the|la)\s+(?:sectie|section|sección)\b(?=\s*(?:in\b|aan\b|with\b|con\b|met\b|[,.;]|$))/i;
function readableActionPlan(b) {
  if (!Array.isArray(b.action_plan)) return;
  const li = { en: 0, nl: 1, es: 2 }[langOf(b)] ?? 0;
  const h1 = String(b.meta_package && b.meta_package.h1 || '').trim();
  const has = key => key === 'ai_answer' ? filled(b.ai_answer) || filled(b.opening_passage) : filled(b[key]) || (key === 'key_takeaways' && filled(b.ai_answer && b.ai_answer.key_takeaways));
  const out = [];
  for (const a of b.action_plan) {
    if (!a || typeof a !== 'object' || typeof a.action !== 'string') { out.push(a); continue; }
    let t = a.action;
    // A section name written with spaces is the same section: "'quick facts'" → quick_facts.
    for (const k of Object.keys(SECTION_NAMES)) t = t.replace(new RegExp("(['‘’\"“”`])" + k.replace(/_/g, ' ') + "(['‘’\"“”`])", 'gi'), '$1' + k + '$2');
    // A count of questions goes stale when a question without a source leaves the FAQ: "de 5 PAA-vragen" → "de veelgestelde vragen".
    t = t.replace(/\bde\s+\d+\s+(?:PAA[- ]?vragen|veelgestelde\s+vragen)\b/gi, 'de veelgestelde vragen')
      .replace(/\bthe\s+\d+\s+(?:PAA\s+questions|frequently\s+asked\s+questions|FAQs?)\b/gi, 'the frequently asked questions')
      .replace(/\blas\s+\d+\s+(?:preguntas\s+(?:PAA|frecuentes))\b/gi, 'las preguntas frecuentes');
    // Field names: any snake_case word, and a quoted single word that is a section of the brief ('conclusion').
    const keys = [...t.matchAll(/\b([a-z]+(?:_[a-z]+)+)\b/g), ...t.matchAll(/['‘’"“”`]([a-z]+)['‘’"“”`]/g)].map(m => m[1]);
    const mentioned = [...new Set(keys.filter(k => SECTION_NAMES[k] || /_/.test(k)))];
    // A step only about sections that are empty or do not exist is left out.
    if (mentioned.length && mentioned.every(k => !SECTION_NAMES[k] || !has(k))) continue;
    // A step about the brief's external links when it has none (owner 2026-12-14: "link naar de opgegeven
    // autoriteitsbronnen"). A step that names its own source ("official sources (AEPD)") stays.
    if (!filled(b.external_link_targets) && EXTERNAL_LINKS.test(t) && (GIVEN_SOURCES.test(t) || !/\b[A-Z]{2,}\b/.test(t.replace(/\b(?:PAA|FAQ|SEO|AI|URL|H[1-6])\b/g, '')))) continue;
    // A clause only about sections that do not exist goes; the rest of the step stays: "Schrijf de 'conclusion' en
    // 'first_hand' secties, en vul de 'trust_signals' sectie in …" → "Schrijf de 'conclusion' en 'first_hand' secties".
    const missing = k => !SECTION_NAMES[k] || !has(k);
    if (mentioned.some(missing)) {
      const parts = t.split(/(,\s*(?:en|and|y)\s+|;\s*)/);
      const kept = [];
      for (let i = 0; i < parts.length; i += 2) {
        const ks = mentioned.filter(k => new RegExp("['‘’\"“”`]?\\b" + k + "\\b['‘’\"“”`]?").test(parts[i]));
        if (ks.length && ks.every(missing)) continue;
        kept.push(kept.length ? parts[i - 1] + parts[i] : parts[i]);
      }
      if (!kept.length) continue;
      t = kept.join('');
    }
    // Missing names first, with the word "section(s)" after them; then the readable names.
    for (const k of mentioned.filter(missing).concat(mentioned.filter(k => !missing(k)))) {
      const q = "['‘’\"“”`]?" + k + "['‘’\"“”`]?";
      if (SECTION_NAMES[k] && has(k)) t = t.replace(new RegExp(q + '(?:\\s+(?:secties|sectie|sections?|secciones|sección))?', 'g'), SECTION_NAMES[k][li]);
      else t = t.replace(new RegExp('\\s*(?:,|\\ben\\b|\\band\\b|\\by\\b)\\s*' + q + SECTION_WORD + '|' + q + SECTION_WORD + '\\s*(?:,|\\ben\\b|\\band\\b|\\by\\b)\\s*', 'g'), ' ').replace(new RegExp(q + SECTION_WORD, 'g'), '');
    }
    // An English name of a section that is no part of the brief: "een duidelijke 'balance' sectie" → "een duidelijke sectie".
    if (li) t = t.replace(/['‘’"“”`]([a-z]+(?:[ -][a-z]+)?)['‘’"“”`]\s+(?=(?:sectie|secties|sección|secciones)\b)/g, (m, k) => SECTION_NAMES[k] ? m : '');
    // A section word left without its name, as in steps already stored that way: "de conclusie en secties, en vul de sectie
    // in met …" → "de conclusie".
    t = t.replace(/\s+(?:en|and|y)\s+(?:secties|sections|secciones)\b/gi, '');
    t = t.split(/(,\s*(?:en|and|y)\s+|;\s*)/).filter((c, i, all) => !(i % 2 === 0 && i > 0 && BARE_SECTION.test(c)) && !(i % 2 === 1 && BARE_SECTION.test(all[i + 1] || ''))).join('');
    if (!/\p{L}{3}/u.test(t.replace(/\b(?:de|het|the|la|el)\b/gi, ''))) continue;
    if (!/[.!?]$/.test(t.trim())) t = t.trim() + '.';
    // "de het paginaplan" → "het paginaplan"; doubled spaces; "secties"/"sections" after a readable name stays readable.
    t = t.replace(/\b(?:de|het|the|la|el|los|las)\s+(?=(?:de|het|the|la|el|los|las)\s)/gi, '').replace(/\s{2,}/g, ' ').replace(/\s+([,.;:])/g, '$1').trim();
    // The page title in a step is the H1.
    if (h1 && /\b(?:titel|title|t[ií]tulo)\b/i.test(t)) t = t.replace(/(['‘“"])([^'’”"]{12,})(['’”"])/, (m, o, inner, c) => inner.trim() === h1 ? m : o + h1 + c);
    out.push(Object.assign({}, a, { action: t }));
  }
  b.action_plan = out.map((a, i) => a && typeof a === 'object' && 'step' in a ? Object.assign({}, a, { step: i + 1 }) : a);
}

// One question, one section (owner 2026-12-14: "Hoe kies je het juiste transparante zeil?" without content and with the
// English filler "Explain … clearly", next to "Hoe Kiest u het juiste transparante zeil?" with three points). Headings
// that differ only in the form of address or a verb ending are the same section: the one with content is kept, at the
// place of the first. An English filler purpose in a Dutch or Spanish brief is written in the brief's language.
const PRONOUN = /^(?:je|jij|jou|jouw|u|uw|you|your|tu|tú|tus|usted|su|sus)$/;
const headingKey = h => String(h || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^\p{L}\p{N}]+/u)
  .filter(w => w && !PRONOUN.test(w)).map(w => w.length > 4 ? w.replace(/t$/, '') : w).join(' ');
const FILLER = /^Explain\s.+?\sclearly(?:\s+and\s+cover\s+(.+?))?(?:\s+and give the reader the practical context needed for this section)?\.?$/;
const FILLER_TEXT = {
  nl: c => c ? 'Leg dit onderwerp helder uit en behandel: ' + c + '.' : 'Leg dit onderwerp helder uit en geef de lezer de praktische context die nodig is.',
  es: c => c ? 'Explique este tema con claridad y trate: ' + c + '.' : 'Explique este tema con claridad y dé al lector el contexto práctico necesario.'
};
const STANDARD = /^(?:Leg dit onderwerp helder uit|Explain this topic clearly|Explique este tema con claridad)/i;
const weight = x => (Array.isArray(x.cover) ? x.cover.length : 0) * 2 + (String(x.citation_hook || '').trim() ? 1 : 0) + (FILLER.test(String(x.purpose || '').trim()) ? 0 : 1);
function mergeOutline(b) {
  const fill = FILLER_TEXT[langOf(b)];
  for (const k of ['page_blueprint', 'definitive_outline']) {
    if (!Array.isArray(b[k])) continue;
    const out = [], at = new Map();
    for (const x of b[k]) {
      if (!x || typeof x !== 'object') { out.push(x); continue; }
      const key = headingKey(x.h2);
      if (!key || !at.has(key)) { if (key) at.set(key, out.length); out.push(x); continue; }
      const i = at.get(key), prev = out[i];
      if (weight(x) > weight(prev)) out[i] = x;
    }
    if (fill) for (const x of out) { const m = x && String(x.purpose || '').trim().match(FILLER); if (m) x.purpose = fill(m[1] || ''); }
    // A section with nothing to cover, no sentence for AI systems and only the standard instruction gives the writer
    // nothing to write (owner 2026-12-29, Peru: three such H2s next to full ones on the same subjects). It goes, as long as
    // three sections stay.
    const empty = x => x && typeof x === 'object' && !(Array.isArray(x.cover) && x.cover.some(c => String(c && (c.text || c) || '').trim()))
      && !String(x.citation_hook || '').trim() && (!String(x.purpose || '').trim() || FILLER.test(String(x.purpose).trim()) || STANDARD.test(String(x.purpose).trim()));
    const kept = out.filter(x => !empty(x));
    b[k] = kept.length >= 3 ? kept : out;
  }
}

// Template placeholders left by the generator (owner 2026-12-16, "consultor geo": "una auditoría puede costar entre X y Y,
// mientras que un acompañamiento mensual puede oscilar entre Z y W"). A sentence with two or more stand-alone X/Y/Z/W/N
// letters is a template, not a claim, and goes; one letter alone ("X (antes Twitter)") is a name and stays.
const PLACEHOLDER = /(?<![\p{L}\p{N}])[XYZWN](?![\p{L}\p{N}])/gu;
const isTemplate = t => (String(t).match(PLACEHOLDER) || []).length >= 2;
function dropPlaceholderSentences(text) {
  const parts = String(text || '').match(/[^.!?]+[.!?]*\s*/g) || [];
  return parts.filter(x => !isTemplate(x)).join('').trim();
}
function dropPlaceholders(b) {
  for (const k of ['page_blueprint', 'definitive_outline']) {
    if (!Array.isArray(b[k])) continue;
    for (const x of b[k]) {
      if (!x || typeof x !== 'object') continue;
      for (const f of ['citation_hook', 'purpose']) {
        if (typeof x[f] !== 'string' || !isTemplate(x[f])) continue;
        const t = dropPlaceholderSentences(x[f]);
        if (t) x[f] = t; else delete x[f];
      }
      if (Array.isArray(x.cover)) x.cover = x.cover.filter(c => typeof c !== 'string' || !isTemplate(c));
    }
  }
}

// At least three steps (owner 2026-12-16, "Aún no es suficiente: los pasos"). The clean-up above and the EXPAND alignment
// can merge or drop steps, and the quality gate needs three. Steps are added only for what this brief has, in its
// language; the baseline measurement always applies. A plan with three or more steps is left as it is.
const STEP_TEXT = {
  es: { verify: 'Comprueba en una página de origen cada punto de «Compruebe esto antes de escribirlo»; lo que no tenga fuente se queda fuera.',
        faq: 'Añade las preguntas frecuentes del brief con sus respuestas en una sección de preguntas frecuentes.',
        links: 'Enlaza las páginas propias que indica el brief.',
        measure: 'Guarda hoy la posición, los clics y las citas de IA como línea de base y vuelve a medir con las mismas preguntas después de publicar.' },
  nl: { verify: 'Controleer elk punt onder «Controleer dit voordat u het opschrijft» op een bronpagina; wat geen bron heeft, blijft weg.',
        faq: 'Voeg de veelgestelde vragen uit de brief met hun antwoorden toe in een sectie met veelgestelde vragen.',
        links: 'Link naar de eigen pagina’s die de brief noemt.',
        measure: 'Leg vandaag de positie, de klikken en de AI-citaten vast als nulmeting en meet na publicatie opnieuw met dezelfde vragen.' },
  en: { verify: 'Check every item under "Check before you write it down" on a source page; anything without a source stays out.',
        faq: 'Add the brief’s frequently asked questions with their answers in an FAQ section.',
        links: 'Link to the site’s own pages the brief lists.',
        measure: 'Record today’s position, clicks and AI citations as a baseline and measure again with the same questions after publishing.' }
};
function topUpActionPlan(b) {
  if (!Array.isArray(b.action_plan)) return;
  const real = b.action_plan.filter(a => a && typeof a === 'object' && typeof a.action === 'string' && a.action.trim());
  if (!real.length || real.length >= 3) return;
  const t = STEP_TEXT[langOf(b)] || STEP_TEXT.en;
  const candidates = [];
  if (filled(b.fact_safety && b.fact_safety.verify_first)) candidates.push(t.verify);
  if (filled(b.paa_questions)) candidates.push(t.faq);
  if (filled(b.internal_link_targets)) candidates.push(t.links);
  candidates.push(t.measure);
  const have = b.action_plan.map(a => String(a && a.action || ''));
  for (const c of candidates) {
    if (b.action_plan.filter(a => a && typeof a.action === 'string' && a.action.trim()).length >= 3) break;
    if (!have.includes(c)) b.action_plan.push({ action: c, priority: 'medium', added_by: 'brief_polish' });
  }
  b.action_plan = b.action_plan.map((a, i) => a && typeof a === 'object' ? Object.assign({}, a, { step: i + 1 }) : a);
}

// AGENTS.md: no invented data and no competitors (owner 2026-12-29, Peru brief: "Crear un caso de estudio hipotético",
// "Investigar y listar agencias y consultores"). An instruction to make up a case, example, client or testimonial, or to list
// or name competing agencies and consultants, leaves the brief; the page sells the client's own service.
const INVENTED = /(?<![\p{L}])(?:hipot[eé]tic\p{L}*|hypothetic\p{L}*|hypothetisch\p{L}*|fictici\p{L}*|fictie\p{L}*|fictief\p{L}*|fictional|fictitious|imaginari\p{L}*|inventad\p{L}*|verzonnen|made[- ]up)(?![\p{L}])/iu;
const RIVAL_LIST = /(?<![\p{L}])(?:list\p{L}*|enumer\p{L}*|nombr\p{L}*|noem\p{L}*|overzicht|opsom\p{L}*|ranking|directori\p{L}*)(?![\p{L}])[^.]{0,60}?(?<![\p{L}])(?:agenc\p{L}*|bureau\p{L}*|consultor\p{L}*|consultant\p{L}*|consultora\p{L}*|proveedor\p{L}*|provider\p{L}*|aanbieder\p{L}*|competidor\p{L}*|competitor\p{L}*|concurrent\p{L}*)/iu;
// Contacting competitors is no step of writing a page (live 2026-12-30: "Investigar y contactar a los consultores y agencias GEO/AEO").
const CONTACT_RIVALS = /(?<![\p{L}])(?:contact\p{L}*|reach out|neem contact|ponerse en contacto)(?![\p{L}])[^.]{0,60}?(?<![\p{L}])(?:agenc\p{L}*|bureau\p{L}*|consultor\p{L}*|consultant\p{L}*|consultora\p{L}*|proveedor\p{L}*|provider\p{L}*|aanbieder\p{L}*|competidor\p{L}*|competitor\p{L}*|concurrent\p{L}*)/iu;
const forbiddenAsk = (v, nameRivals) => { const t = typeof v === 'string' ? v : v && typeof v === 'object' ? Object.values(v).filter(x => typeof x === 'string').join(' ') : '';
  // Owner decision 2026-12-30: a brief that may name competitors keeps a list of them; one that may not, drops it.
  return INVENTED.test(t) || CONTACT_RIVALS.test(t) || (!nameRivals && RIVAL_LIST.test(t)); };
function dropForbiddenAsks(b) {
  const nameRivals = b && b.competitor_mode === 'name';
  const keep = list => Array.isArray(list) ? list.filter(x => !forbiddenAsk(x, nameRivals)) : list;
  if (Array.isArray(b.action_plan)) b.action_plan = keep(b.action_plan);
  if (Array.isArray(b.beat_number1_instructions)) b.beat_number1_instructions = keep(b.beat_number1_instructions);
  for (const k of ['page_blueprint', 'definitive_outline']) if (Array.isArray(b[k])) b[k].forEach(x => { if (x && Array.isArray(x.cover)) x.cover = keep(x.cover); });
  const sys = b.ai_systems_analysis;
  if (sys && typeof sys === 'object') for (const k of Object.keys(sys)) if (sys[k] && Array.isArray(sys[k].citation_needs)) sys[k].citation_needs = keep(sys[k].citation_needs);
}

function polishBrief(b) {
  if (!b || typeof b !== 'object') return b;
  const corpus = evidenceText(b);
  if (Array.isArray(b.action_plan)) b.action_plan = b.action_plan.map(a => a && typeof a === 'object' && typeof a.action === 'string'
    ? Object.assign({}, a, { action: dropUnknownSources(a.action, corpus) }) : a);
  if (SENTENCE_CASE.has(langOf(b))) {
    const all = bodyText(b);
    const m = b.meta_package && typeof b.meta_package === 'object' ? b.meta_package : null;
    if (m) {
      for (const k of ['h1', 'seo_title']) if (typeof m[k] === 'string') m[k] = sentenceCase(m[k], all);
      const r = m.recommendations;
      for (const k of ['open_graph', 'twitter']) if (r && r[k] && typeof r[k].title === 'string') r[k].title = sentenceCase(r[k].title, all);
    }
    for (const k of ['page_blueprint', 'definitive_outline']) if (Array.isArray(b[k])) b[k].forEach(x => { if (x && typeof x.h2 === 'string') x.h2 = sentenceCase(x.h2, all); });
  }
  dropForbiddenAsks(b);
  readableActionPlan(b);
  mergeOutline(b);
  // The heading list mirrors the outline.
  if (Array.isArray(b.definitive_outline) && b.recommended_structure && typeof b.recommended_structure === 'object') {
    for (const k of ['must_have_h2s', 'h2s']) if (Array.isArray(b.recommended_structure[k])) b.recommended_structure[k] = b.definitive_outline.map(x => x && x.h2).filter(Boolean);
  }
  ensureChoiceSection(b);
  dropPlaceholders(b);
  topUpActionPlan(b);
  return b;
}

module.exports = { countryWords, dropForbiddenAsks, polishBrief, dropUnknownSources, sentenceCase, ensureChoiceSection, bodyText, readableActionPlan, topUpActionPlan, dropPlaceholders };
