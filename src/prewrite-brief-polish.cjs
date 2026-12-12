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

function sentenceCase(title, corpus) {
  const text = String(title || '');
  const parts = text.split(/(\s+)/);
  const words = parts.filter(p => /\p{L}/u.test(p));
  const later = words.slice(1).map(w => w.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '')).filter(w => w.length > 3);
  const capital = later.filter(w => /^\p{Lu}\p{Ll}+$/u.test(w)).length;
  if (capital < 3 || capital / Math.max(1, later.length) < 0.6) return text;
  let first = true;
  return parts.map(part => {
    if (!/\p{L}/u.test(part)) return part;
    if (first) { first = false; return part; }
    const m = part.match(/^([^\p{L}]*)(\p{Lu}\p{Ll}+)([^\p{L}]*)$/u);
    if (!m) return part;
    const lower = m[2].toLowerCase();
    const seen = new RegExp('(?<![\\p{L}])' + lower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\p{L}])', 'u').test(corpus);
    return seen ? m[1] + lower + m[3] : part;
  }).join('');
}

const CHOICE = /(?<![\p{L}])(?:elegir|escoger|comparar|comparativa|comparaci[oó]n|mejor(?:es)?|alternativas?|choose|choosing|compare|comparison|best|alternatives?|kiezen|kies|vergelijk(?:en|ing)?|beste|choisir|comparatif|meilleur[es]*|scegliere|confronto|migliori|escolher|comparar|melhores|vs\.?|versus|criteri(?:a|os|en))(?![\p{L}])/iu;
const CHOICE_SECTION = {
  en: { h2: 'How to choose: criteria to compare the options', purpose: 'Help the reader compare the options and decide which one fits.',
    cover: ['Criteria that matter when choosing', 'Comparison of the main options', 'Which option fits which need'] },
  es: { h2: 'Cómo elegir: criterios para comparar las opciones', purpose: 'Ayudar al lector a comparar las opciones y decidir cuál le conviene.',
    cover: ['Criterios importantes al elegir', 'Comparación de las opciones principales', 'Qué opción conviene según cada necesidad'] },
  nl: { h2: 'Zo kies je: criteria om de opties te vergelijken', purpose: 'Help de lezer de opties te vergelijken en te kiezen wat past.',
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

function polishBrief(b) {
  if (!b || typeof b !== 'object') return b;
  const corpus = evidenceText(b);
  if (Array.isArray(b.action_plan)) b.action_plan = b.action_plan.map(a => a && typeof a === 'object' && typeof a.action === 'string'
    ? Object.assign({}, a, { action: dropUnknownSources(a.action, corpus) }) : a);
  if (SENTENCE_CASE.has(langOf(b))) {
    const all = JSON.stringify(b);
    const m = b.meta_package && typeof b.meta_package === 'object' ? b.meta_package : null;
    if (m) {
      for (const k of ['h1', 'seo_title']) if (typeof m[k] === 'string') m[k] = sentenceCase(m[k], all);
      const r = m.recommendations;
      for (const k of ['open_graph', 'twitter']) if (r && r[k] && typeof r[k].title === 'string') r[k].title = sentenceCase(r[k].title, all);
    }
    for (const k of ['page_blueprint', 'definitive_outline']) if (Array.isArray(b[k])) b[k].forEach(x => { if (x && typeof x.h2 === 'string') x.h2 = sentenceCase(x.h2, all); });
  }
  ensureChoiceSection(b);
  return b;
}

module.exports = { polishBrief, dropUnknownSources, sentenceCase, ensureChoiceSection };
