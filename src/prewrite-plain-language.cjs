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

// A title whose hollow words sit in a tail after a colon, dash or pipe loses that tail (owner 2026-12-29: the brief
// proposed "Get Your Website Cited in AI Answers: The Ultimate Guide" and its own check then called it hollow). Hollow
// words in the main part stay, so the check still marks them; the tail is only dropped when the rest is 3 words or more.
// A question ends a title or H1 (live 2026-12-29: "…conflict? stappenplan", "Hoe herstelt u van een burn-out? een gids voor
// duurzaam herstel"). A short question with a real subtitle stays ("Wat is GEO? Uitleg en voorbeelden").
function endAtQuestion(text) {
  const t = String(text || '').trim(), q = t.match(/^(.{12,}?\?)\s+[^?]+$/);
  return q ? q[1] : t;
}
const TAIL_SMALL = new Set('the a an your our to for and of in de het een je jouw en van voor el la los las un una tu su y para del'.split(' '));
function plainTitle(title, language) {
  title = endAtQuestion(title);
  const t = String(title || '').trim(), m = t.match(/^(.*?\S)\s*(?::|\s[-–—|]\s)\s*(.+)$/);
  if (!m || !hollow(m[2], language).length || hollow(m[1], language).length) return t;
  // Only a tail with nothing else in it ("The Ultimate Guide"); "guía definitiva y precios" keeps its "precios".
  let rest = ' ' + fold(m[2]).replace(/[^\p{L}\p{N}'-]+/gu, ' ') + ' ';
  for (const h of hollow(m[2], language)) rest = rest.split(' ' + fold(h) + ' ').join(' ');
  if (rest.split(' ').filter(w => w && !TAIL_SMALL.has(w)).length) return t;
  return m[1].split(/\s+/).length >= 3 ? m[1].replace(/[\s:–—|-]+$/, '') : t;
}
// A sentence that says again what an earlier one said goes (owner 2026-12-29: "Build off-page authority through mentions on
// trusted third-party platforms. Consider building off-page authority by getting mentioned on trusted third-party platforms").
// Said again in other words (live 2026-12-29, NL: "…pas vervolgens uw titels en meta-omschrijvingen aan. Optimaliseer uw
// titels en meta-omschrijvingen, zoals beschreven…"): a later sentence that shares a run of three words with an earlier
// one and whose content words are mostly said already (matched on their first six letters).
const SMALL6 = new Set('their there these those which while about would could should other after before under within'.split(' '));
function restates(earlier, sentence) {
  if (!earlier.length) return false;
  const toks = t => fold(t).replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean);
  const content = t => [...new Set(toks(t).filter(w => w.length >= 5 && !SMALL6.has(w)).map(w => w.slice(0, 6)))];
  const grams = t => { const w = toks(t), out = new Set(); for (let i = 0; i + 2 < w.length; i++) if ([w[i], w[i + 1], w[i + 2]].some(x => x.length >= 5)) out.add(w.slice(i, i + 3).join(' ')); return out; };
  const g = grams(sentence);
  if (!earlier.some(e => [...grams(e)].some(x => g.has(x)))) return false;
  const said = new Set(earlier.flatMap(content)), mine = content(sentence);
  return mine.length > 0 && mine.filter(w => said.has(w)).length / mine.length >= 0.5;
}
function dropRepeats(text, similar) {
  const parts = String(text || '').match(/[^.!?]+[.!?]+(?=\s|$)|[^.!?]+$/g) || [];
  const kept = [];
  for (const p of parts.map(x => x.trim()).filter(Boolean)) if (!kept.some(k => similar(k, p)) && !restates(kept, p)) kept.push(p);
  return kept.join(' ');
}
// A reason that only says the addition helps tells the reader nothing ("This suggestion helps by emphasizing …").
const FILLER_WHY = /^\s*(?:this|the)\s+(?:suggestion|answer|addition|change|text|insight)\s+(?:helps|is better|improves|adds value|works)\b|^\s*(?:deze|dit)\s+(?:suggestie|toevoeging|antwoord)\s+(?:helpt|is beter)\b|^\s*(?:esta|este)\s+(?:sugerencia|respuesta|adición)\s+(?:ayuda|es mejor|mejora)\b/i;
const fillerWhy = text => FILLER_WHY.test(String(text || ''));
// A sentence that tells the writer what to do is no answer (live 2026-12-29, burn-out: the direct answer ended with
// "Overweeg om de ondersteunende werking van medicijnen bij het herstel toe te lichten, zoals genoemd in een van de bronnen.").
const INSTRUCTION = /^(?:overweeg|voeg\b|licht\b|beschrijf|leg\s+uit|benoem|vermeld|noem\b|consider|add\b|explain|describe|mention|include|considere|añada|explique|describa|mencione|incluya)|\b(?:toe\s+te\s+lichten|uit\s+te\s+leggen|te\s+vermelden|te\s+benoemen|zoals\s+genoemd\s+in\s+(?:een\s+van\s+)?de\s+bron(?:nen)?|as\s+mentioned\s+in\s+(?:one\s+of\s+)?the\s+sources?|como\s+se\s+menciona\s+en\s+(?:una\s+de\s+)?las\s+fuentes?)\b/i;
const isInstruction = sentence => INSTRUCTION.test(String(sentence || '').trim());
function dropInstructions(text) {
  const parts = String(text || '').match(/[^.!?]+[.!?]*\s*/g) || [];
  const kept = parts.filter(x => !isInstruction(x));
  return kept.length ? kept.join('').trim() : String(text || '').trim();
}
module.exports = { isInstruction, dropInstructions, endAtQuestion, plainTitle, dropRepeats, fillerWhy, HOLLOW, hollow, rewritePrompt, acceptRewrite, genericStep, instructions };
