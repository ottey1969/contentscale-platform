'use strict';
// Owner 2026-12-18: "Holle taal": the direct answer said "the vibrant cultural capital … offers a rich tapestry of
// experiences … promises a captivating visit", and "What to do" said "Create comprehensive content", "Optimize meta tags".
// One list of hollow phrases (EN/NL/ES), a check that a plain rewrite adds nothing, and a test for generic steps.

const HOLLOW = {
  en: ['rich tapestry', 'tapestry', 'vibrant', 'captivating', 'soulful', 'immerse yourself', 'immersing yourself', 'unforgettable',
    'breathtaking', 'hidden gem', 'something for everyone', 'nestled', 'bustling', 'picturesque', 'stunning', 'charming',
    'world-class', 'delve', 'embark', 'plethora', 'myriad', 'a testament to', 'boasts', 'look no further', 'plenty to discover',
    'promises a', 'in the heart of', 'truly unique', 'second to none', 'must-see', 'enchanting', 'magical', 'lively', 'beautiful',
    // Marketing words (owner 2026-12-18, "content at scale": "Master content at scale with our comprehensive blueprint").
    'comprehensive', 'ultimate guide', 'unlock', 'unleash', 'seamless', 'seamlessly', 'cutting-edge', 'game-changer', 'game changer', 'revolutionize', 'supercharge', 'elevate your'],
  nl: ['bruisend', 'bruisende', 'onvergetelijk', 'onvergetelijke', 'adembenemend', 'adembenemende', 'verborgen parel', 'voor ieder wat wils',
    'een waar paradijs', 'betoverend', 'betoverende', 'sfeervol', 'sfeervolle', 'dompel je onder', 'laat je verrassen', 'uniek in zijn soort',
    'in het hart van', 'magisch', 'magische', 'levendig', 'levendige', 'prachtig', 'prachtige',
    'uitgebreide gids', 'ultieme gids', 'naadloos', 'naadloze', 'baanbrekend', 'baanbrekende', 'revolutionair', 'revolutionaire'],
  es: ['vibrante', 'inolvidable', 'impresionante', 'joya escondida', 'para todos los gustos', 'sumérgete', 'rico tapiz', 'cautivador',
    'cautivadora', 'encantador', 'encantadora', 'mágico', 'mágica', 'en el corazón de', 'sin igual', 'de ensueño', 'animado', 'animada', 'hermoso', 'hermosa', 'precioso', 'preciosa',
    'guía definitiva', 'guía completa', 'sin fisuras', 'revolucionario', 'revolucionaria', 'de vanguardia']
};

const fold = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// The hollow phrases a text uses, in the order of the list, without a shorter phrase inside a longer one.
function hollow(text, language) {
  const t = ' ' + fold(text).replace(/[^\p{L}\p{N}'-]+/gu, ' ') + ' ';
  const list = HOLLOW[String(language || 'en').slice(0, 2)] || HOLLOW.en;
  const found = [];
  for (const p of list) {
    if (!new RegExp(' ' + esc(fold(p)) + ' ').test(t)) continue;
    if (found.some(f => fold(f).includes(fold(p)))) continue;
    found.push(p);
  }
  return found;
}

const words = s => (String(s || '').match(/[\p{L}\p{N}]+/gu) || []);
const numbers = s => String(s || '').match(/\d+(?:[.,]\d+)?/g) || [];
// Names: capitalised words that are not the first word of a sentence.
function names(s) {
  const out = new Set();
  for (const sentence of String(s || '').split(/(?<=[.!?:;])\s+/)) {
    const w = sentence.match(/[\p{L}][\p{L}'-]*/gu) || [];
    w.slice(1).forEach(x => { if (/^\p{Lu}/u.test(x) && x.length >= 3) out.add(fold(x)); });
  }
  return out;
}

const rewritePrompt = ({ keyword, answer, found, language, keep }) =>
  'Rewrite this direct answer in plain words, in language "' + language + '". Keep every fact, place and name it states; add none. ' +
  (keep ? 'Keep this clause exactly as written: "' + keep + '". ' : '') +
  'Start with the main words of the question. Remove these hollow words and give the concrete thing instead: ' + found.join(', ') + '. ' +
  'At most 60 words. No numbers or names that are not in the answer. Return JSON {"answer":"..."}.\nQUESTION: ' + keyword + '\nANSWER: ' + answer;

// A rewrite is accepted only when it is plain and adds nothing: no hollow word, no new number or name, the names of the
// original mostly kept, at most 60 words, and the question's words still there.
function acceptRewrite({ original, rewritten, keyword, language, keep }) {
  const text = String(rewritten || '').replace(/\s+/g, ' ').trim();
  if (!text) return { ok: false, reason: 'empty' };
  // The source-backed addition of the opening (answer_basis) must survive word for word.
  if (keep && String(original).includes(keep) && !text.includes(keep)) return { ok: false, reason: 'lost_basis' };
  if (hollow(text, language).length) return { ok: false, reason: 'still_hollow' };
  const n = words(text).length;
  if (n < 20 || n > 60) return { ok: false, reason: 'length' };
  const known = new Set(numbers(original));
  if (numbers(text).some(x => !known.has(x))) return { ok: false, reason: 'new_number' };
  const before = names(original), after = names(text), q = new Set(words(keyword).map(fold));
  // A word the original already has, written lowercase or in markdown (*morna*), is no new name when capitalised.
  const originalWords = new Set(words(original).map(fold));
  if ([...after].some(x => !before.has(x) && !q.has(x) && !originalWords.has(x))) return { ok: false, reason: 'new_name' };
  if (before.size && [...before].filter(x => after.has(x)).length / before.size < 0.7) return { ok: false, reason: 'lost_names' };
  const key = words(keyword).map(fold).filter(w => w.length >= 4);
  const has = key.filter(w => fold(text).includes(w.slice(0, 5))).length, had = key.filter(w => fold(original).includes(w.slice(0, 5))).length;
  if (has < had) return { ok: false, reason: 'lost_question' };
  return { ok: true, text };
}

// A step that only repeats the job ("optimize meta tags", "ensure accuracy") and names nothing of this page.
const GENERIC_STEP = /\b(comprehensive|ensure|optimi[sz]e|review and refine|high[- ]quality|engaging|clarity|readability|best practices?|user intent|target keyword|factually accurate|verifiable|unique insights|citation potential|based on the (?:page )?blueprint|zorg (?:ervoor )?dat|optimaliseer|uitgebreide|asegura|optimiza|completo)\b/i;
function genericStep(step, specifics) {
  const s = fold(step);
  if (/\d/.test(s.replace(/\bh[1-6]\b/g, ''))) return false; // a number is specific; the tag names H1–H6 are not
  if ((specifics || []).some(x => { const f = fold(x); return f.length >= 4 && s.includes(f); })) return false;
  return GENERIC_STEP.test(step);
}

const instructions = `
Plain language: never use hollow words such as ${HOLLOW.en.slice(0, 16).join(', ')} (or their equivalents in the output language). Each sentence of the direct answer names a concrete place, action, time or fact. action_plan steps name the specific H2, entity, gap or fix they are about; never generic steps like "create comprehensive content" or "optimize meta tags".
`;

module.exports = { HOLLOW, hollow, rewritePrompt, acceptRewrite, genericStep, instructions };
