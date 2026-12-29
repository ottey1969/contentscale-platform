'use strict';
// One language for the whole Pre-Write brief (owner 2026-12-12: "de brief zou niet gemengd moeten zijn"). A Spanish brief
// came back with English key takeaways, outline points, competitor gaps, citation needs, trust signals, limitations and
// action plan. Two parts: a contract in the prompt that names every readable Pre-Write field, and a check after
// generation that finds readable fields still in English and has them translated in one extra call (only when found).
// URLs, names, JSON keys, enum values, server diagnostics and verbatim quotes are never touched.

const NAMES = { en: 'English', nl: 'Dutch', es: 'Spanish', de: 'German', fr: 'French', it: 'Italian', pt: 'Portuguese', pl: 'Polish',
  sv: 'Swedish', da: 'Danish', no: 'Norwegian', fi: 'Finnish', tr: 'Turkish', ru: 'Russian', ar: 'Arabic', zh: 'Chinese (Simplified)',
  ja: 'Japanese', ko: 'Korean', id: 'Indonesian', th: 'Thai', vi: 'Vietnamese', hi: 'Hindi' };
function codeOf(input) {
  const raw = String(input || '').trim().toLowerCase();
  if (NAMES[raw]) return raw;
  const byName = Object.entries(NAMES).find(([, name]) => name.toLowerCase() === raw || name.toLowerCase().split(' ')[0] === raw);
  return byName ? byName[0] : raw.slice(0, 2);
}
const languageName = input => NAMES[codeOf(input)] || String(input || '').trim();
const isEnglish = input => !input || codeOf(input) === 'en';

// The readable fields the model writes. A leaf string is checked when its own key (or the key of the array it is in) is one
// of these; "q"/"a" only in paa_questions, "label"/"value" only in quick_facts.
const TEXT_KEYS = new Set(['direct_answer', 'why_it_wins', 'key_takeaways', 'who_is_it_for', 'why_it_matters', 'primary_question',
  'secondary_questions', 'recap', 'outlook', 'recommendation', 'h1', 'seo_title', 'meta_description', 'h2', 'purpose', 'cover',
  'citation_hook', 'what_they_have', 'the_gap', 'what_to_add', 'answer_summary', 'citation_needs', 'trust_signals',
  'experience_to_include', 'limitations', 'who_should_not_use_it', 'audience', 'scenario', 'benefit', 'action', 'verify_first']);
// Server diagnostics and evidence: never rewritten here.
const SKIP_ROOTS = new Set(['link_research', 'source_review', 'search_intent', 'intent_plan', 'gap_review', 'offer_research', 'seed_research',
  'content_decision', 'website_evidence', 'visibility_research', 'customer_question', 'missing_information', 'cannibalization_review',
  'metadata_review', 'schema_advice', 'generation_usage', 'language_review']);

const EN_WORDS = ['the', 'and', 'of', 'to', 'with', 'for', 'is', 'are', 'this', 'that', 'which', 'their', 'its', 'by', 'from', 'as', 'or', 'not',
  'be', 'such', 'how', 'what', 'should', 'can', 'does', 'they', 'these', 'than', 'into', 'about', 'on', 'your', 'you', 'a', 'an', 'in', 'it', 'must', 'beyond'];
// English words that are also ordinary words in the target language do not count.
const SHARED = { nl: ['is', 'in', 'of', 'an', 'as'], es: ['a'], de: ['in', 'an', 'as'], fr: ['a', 'on', 'as'], pt: ['a', 'as', 'on'], it: ['a', 'on'] };
const TARGET_WORDS = { es: ['el', 'la', 'los', 'las', 'de', 'del', 'y', 'en', 'que', 'para', 'con', 'por', 'una', 'un', 'es', 'se', 'su', 'sus', 'al'],
  nl: ['de', 'het', 'een', 'en', 'van', 'voor', 'met', 'op', 'te', 'dat', 'die', 'niet', 'zijn', 'je', 'uw'],
  de: ['der', 'die', 'das', 'und', 'mit', 'für', 'ist', 'von', 'zu', 'den', 'ein', 'eine', 'nicht'],
  fr: ['le', 'la', 'les', 'des', 'et', 'pour', 'avec', 'est', 'une', 'du', 'de', 'un', 'pas'],
  pt: ['o', 'os', 'de', 'e', 'para', 'com', 'uma', 'um', 'do', 'da', 'não', 'em'], it: ['il', 'la', 'le', 'di', 'e', 'per', 'con', 'una', 'un', 'che', 'non'] };
// English word endings; left out where the target language has the same ending.
const EN_ENDINGS = { default: /(?:ing|tion|tions|ities|ity|ness)$/, nl: /(?:tion|tions|ities|ity|ness)$/, de: /(?:ities|ity|ness)$/, fr: /(?:ities|ity|ness|ing)$/ };

function counts(text, target) {
  const unquoted = String(text || '').replace(/'[^']*'|"[^"]*"|‘[^’]*’|“[^”]*”|«[^»]*»/g, ' ');
  const words = unquoted.toLowerCase().match(/[\p{L}']+/gu) || [];
  const shared = new Set(SHARED[target] || []), english = new Set(EN_WORDS.filter(w => !shared.has(w)));
  const own = new Set(TARGET_WORDS[target] || []), ending = EN_ENDINGS[target] || EN_ENDINGS.default;
  let en = 0, mine = 0;
  for (const word of words) {
    if (own.has(word)) mine++;
    else if (english.has(word) || (word.length > 5 && ending.test(word))) en++;
  }
  return { words: words.length, en, mine };
}
function looksEnglish(text, target) {
  // A heading quoted inside a sentence ("Develop the '¿Qué es…?' section") does not make the sentence that language.
  const { words, en, mine } = counts(text, target);
  if (words < 2) return false;
  return en >= 1 && en > mine && en / words >= 0.1;
}

function englishLeftovers(brief, language) {
  if (isEnglish(language) || !brief || typeof brief !== 'object') return [];
  const target = codeOf(language), out = [], candidates = [];
  const walk = (node, path, key) => {
    if (typeof node === 'string') {
      const root = path[0];
      if (SKIP_ROOTS.has(root) || (root === 'fact_safety' && path[1] !== 'verify_first')) return;
      const ok = TEXT_KEYS.has(key) || (root === 'paa_questions' && (key === 'q' || key === 'a')) || (root === 'quick_facts' && (key === 'label' || key === 'value'));
      if (!ok || !node.trim() || /^https?:\/\//i.test(node.trim())) return;
      if (/^\d+$/.test(path[path.length - 1])) candidates.push({ path: path.join('.'), text: node });
      if (looksEnglish(node, target)) out.push({ path: path.join('.'), text: node });
      return;
    }
    if (Array.isArray(node)) return node.forEach((item, i) => walk(item, path.concat(String(i)), key));
    if (node && typeof node === 'object') for (const [k, v] of Object.entries(node)) walk(v, path.concat(k), k);
  };
  walk(brief, [], '');
  // A short list item without English function words ("GDPR compliance requirements") counts as English when at least half
  // of the items of the same kind (every "cover" list of the outline) is English and it has no word of the target language.
  const byList = new Map();
  for (const item of candidates) { const kind = item.path.replace(/\.\d+(?=\.|$)/g, '.*'); if (!byList.has(kind)) byList.set(kind, []); byList.get(kind).push(item); }
  const found = new Set(out.map(x => x.path));
  for (const items of byList.values()) {
    if (items.length < 2 || items.filter(x => found.has(x.path)).length * 2 < items.length) continue;
    for (const item of items) if (!found.has(item.path) && counts(item.text, target).mine === 0) { out.push(item); found.add(item.path); }
  }
  return out;
}

// One formal form of address (owner 2026-12-14: "één vorm, professioneel": the Dutch brief mixed u/uw with je/jouw).
const FORMAL = { nl: 'u/uw (never je, jij, jou, jouw)', es: 'usted (never tú, tu, tus)', de: 'Sie/Ihr (never du, dich, dir, dein)', fr: 'vous/votre (never tu, toi, ton, ta, tes)' };
const INFORMAL = { nl: /(?<![\p{L}])(?:je|jij|jou|jouw|jullie)(?![\p{L}])/iu, es: /(?<![\p{L}])(?:tú|tu|tus|contigo)(?![\p{L}])/iu,
  de: /(?<![\p{L}])(?:du|dich|dir|dein|deine|deinen|deinem|deiner|deines)(?![\p{L}])/iu, fr: /(?<![\p{L}])(?:tu|toi|ton|tes)(?![\p{L}])/iu };
function addressRule(language) {
  const f = FORMAL[codeOf(language)];
  return f ? 'FORM OF ADDRESS: address the reader formally and the same way everywhere: ' + f + '.' : '';
}
// Readable text the brief writes itself that still uses the informal form. The AI answers are quotes and stay as they are.
function informalLeftovers(brief, language) {
  const re = INFORMAL[codeOf(language)], out = [];
  if (!re || !brief || typeof brief !== 'object') return out;
  const walk = (node, path, key) => {
    if (typeof node === 'string') {
      const root = path[0];
      if (SKIP_ROOTS.has(root) || root === 'ai_systems_analysis' || root === 'ai_system_evidence' || (root === 'fact_safety' && path[1] !== 'verify_first')) return;
      const ok = TEXT_KEYS.has(key) || (root === 'paa_questions' && (key === 'q' || key === 'a')) || (root === 'quick_facts' && (key === 'label' || key === 'value'));
      if (ok && re.test(node)) out.push({ path: path.join('.'), text: node });
      return;
    }
    if (Array.isArray(node)) return node.forEach((item, i) => walk(item, path.concat(String(i)), key));
    if (node && typeof node === 'object') for (const [k, v] of Object.entries(node)) walk(v, path.concat(k), k);
  };
  walk(brief, [], '');
  return out;
}

function setAt(brief, dotted, value) {
  const keys = dotted.split('.');
  let node = brief;
  for (const k of keys.slice(0, -1)) { if (node == null || typeof node !== 'object') return false; node = node[k]; }
  const last = keys[keys.length - 1];
  if (node == null || typeof node !== 'object' || typeof node[last] !== 'string') return false;
  node[last] = value;
  return true;
}

// translate(items, languageName, addressRule) → { id: translatedText }. One call for all leftovers (at most 150, the rest
// stays): English text, and text in the brief language with the informal form of address.
async function repairLanguage(brief, language, translate) {
  const english = englishLeftovers(brief, language), seen = new Set(english.map(x => x.path));
  const informal = informalLeftovers(brief, language).filter(x => !seen.has(x.path));
  const leftovers = english.concat(informal);
  const result = { language: codeOf(language), found: leftovers.length, translated: 0, informal: informal.length };
  if (!leftovers.length) return result;
  const items = leftovers.slice(0, 150).map((x, i) => ({ id: String(i), path: x.path, text: x.text.slice(0, 1500) }));
  let answer = null;
  try { answer = await translate(items.map(({ id, text }) => ({ id, text })), languageName(language), addressRule(language)); } catch { return result; }
  if (!answer || typeof answer !== 'object') return result;
  for (const item of items) {
    const value = answer[item.id];
    if (typeof value === 'string' && value.trim() && setAt(brief, item.path, value.trim())) result.translated++;
  }
  return result;
}

function contract(language) {
  if (isEnglish(language)) return '';
  const name = languageName(language);
  return 'PRE-WRITE LANGUAGE CONTRACT: the whole brief is in ' + name + '. Write every readable text value in ' + name + ', including short list items: '
    + 'ai_answer (direct_answer, key_takeaways, who_is_it_for, why_it_matters, primary_question, secondary_questions), opening_passage, meta_package (h1, seo_title, meta_description), '
    + 'page_blueprint and definitive_outline (h2, purpose, cover, citation_hook), competitor_table (what_they_have, the_gap, what_to_add), '
    + 'ai_systems_analysis (answer_summary, citation_needs), evidence (trust_signals, experience_to_include), balance (limitations, who_should_not_use_it, comparisons), '
    + 'use_cases, action_plan, quick_facts, paa_questions, conclusion and fact_safety.verify_first. Do not mix languages: no English sentences or list items in a '
    + name + ' brief. Only JSON keys, enum values, URLs and proper names (companies, products) stay as they are.'
    + (addressRule(language) ? ' ' + addressRule(language) : '') + '\n\n';
}

// The words added to the topic for the official-source search, in the language of the brief (owner 2026-12-12: a Spanish
// brief searched "… official source research guide statistics").
const OFFICIAL_WORDS = { en: 'official source research guide statistics', es: 'fuente oficial guía estadísticas', nl: 'officiële bron gids statistieken',
  de: 'offizielle Quelle Leitfaden Statistik', fr: 'source officielle guide statistiques', pt: 'fonte oficial guia estatísticas', it: 'fonte ufficiale guida statistiche' };
function officialSearchWords(language) { return OFFICIAL_WORDS[codeOf(language)] || OFFICIAL_WORDS.en; }

// Dutch formal questions put the verb before "u" and give it a -t (owner 2026-12-29: the brief proposed "Hoe kies u voor
// verzoening in een conflict?"). Only at the start of a sentence or after a question word, so "zodat u kiest" is untouched.
const U_IRREGULAR = { kan: 'kunt', kun: 'kunt', wil: 'wilt', ben: 'bent', heb: 'hebt', zal: 'zult', zou: 'zou', mag: 'mag', hoef: 'hoeft' };
function formalVerbs(text) {
  return String(text || '').replace(/(^|[.?!]\s+|\b(?:[Hh]oe|[Ww]at|[Ww]anneer|[Ww]aarom|[Ww]aar|[Ww]elke?|[Hh]oeveel|[Ww]aarmee|[Ww]aarvoor)\s+)([A-Za-zÀ-ÿ]+)(\s+u\b)/g, (m, pre, verb, rest) => {
    const low = verb.toLowerCase(), cap = verb[0] !== low[0];
    if (/^(?:hoe|wat|wanneer|waarom|waar|welke?|hoeveel|u|uw|de|het|een|en|of|dat|die|dit|deze)$/.test(low)) return m;
    let out = U_IRREGULAR[low] || (/[td]t$|t$/.test(low) ? low : /d$/.test(low) ? low + 't' : low + 't');
    if (/^(?:ga|sta|doe|zie|sla|sta)$/.test(low)) out = low + 't';
    return pre + (cap ? out[0].toUpperCase() + out.slice(1) : out) + rest;
  });
}
// The informal question form in a heading becomes the formal one (owner 2026-12-29: the H1 "Hoe herstel je van een burn-out?"
// on a page that says "u" everywhere else). Only the subject after the verb at the start or after a question word, and
// "jouw"; a "je" elsewhere ("als je …") is left alone, because it cannot be told from a possessive without parsing.
const QWORD = '(?:[Hh]oe|[Ww]at|[Ww]anneer|[Ww]aarom|[Ww]aar|[Ww]elke?|[Hh]oeveel|[Ww]aarmee|[Ww]aarvoor)';
// Spanish (owner 2026-12-29, Peru: "recomiende tu empresa", "ayudarte" on a page that says "su empresa"): tú → usted.
const ES_VERBS = { puedes: 'puede', tienes: 'tiene', necesitas: 'necesita', quieres: 'quiere', debes: 'debe', sabes: 'sabe', eres: 'es',
  estás: 'está', haces: 'hace', buscas: 'busca', conoces: 'conoce', ofreces: 'ofrece', vendes: 'vende', deseas: 'desea',
  prefieres: 'prefiere', inviertes: 'invierte', eliges: 'elige', consigues: 'consigue', logras: 'logra', ves: 've', vas: 'va' };
const ES_NOT_ENCLITIC = new Set(['parte', 'aparte', 'comparte', 'reparte', 'contraparte', 'arte', 'baluarte', 'estandarte', 'descarte',
  'suerte', 'fuerte', 'muerte', 'inerte', 'marte', 'esparte']);
function formalAddressEs(text) {
  const keepCase = (from, to) => from[0] !== from[0].toLowerCase() ? to[0].toUpperCase() + to.slice(1) : to;
  return String(text || '')
    .replace(/(?<![\p{L}])(\p{L}{3,}(?:ar|er|ir|ándo|iéndo|yéndo))te(?![\p{L}])/giu, (m, stem) =>
      ES_NOT_ENCLITIC.has(m.toLowerCase()) ? m : stem + 'le')
    .replace(/(?<![\p{L}])(tus|tu|tú|ti|te|contigo)(?![\p{L}])/giu, m => keepCase(m,
      ({ tus: 'sus', tu: 'su', 'tú': 'usted', ti: 'usted', te: 'le', contigo: 'con usted' })[m.toLowerCase()]))
    .replace(/(?<![\p{L}])(\p{L}+)(?![\p{L}])/gu, m => ES_VERBS[m.toLowerCase()] ? keepCase(m, ES_VERBS[m.toLowerCase()]) : m);
}
function formalAddress(text, language) {
  if (codeOf(language || 'nl') === 'es') return formalAddressEs(text);
  return formalVerbs(String(text || '')
    .replace(new RegExp('(^|[.?!]\\s+|\\b' + QWORD + '\\s+)([A-Za-zÀ-ÿ]+)\\s+(?:je|jij)(?![\\p{L}])(\\s+je(?=\\s+\\p{L}))?', 'gu'),
      (m, pre, verb, own) => /^(?:hoe|wat|wanneer|waarom|waar|welke?|hoeveel|als|dat|of|en)$/i.test(verb) ? m : pre + verb + ' u' + (own ? ' uw' : ''))
    .replace(/(?<![\p{L}])([Jj])ouw(?![\p{L}])/gu, (m, j) => j === 'J' ? 'Uw' : 'uw'));
}
module.exports = { formalAddress, formalVerbs, officialSearchWords, languageName, codeOf, looksEnglish, englishLeftovers, informalLeftovers, addressRule, repairLanguage, contract };
