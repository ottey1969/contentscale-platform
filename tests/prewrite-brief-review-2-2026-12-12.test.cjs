'use strict';
// Owner 2026-12-12: "kijk nog ondertussen even diep na of er geen andere problemen zijn" (Spanish brief "Chat IA para adultos").
// a. "Write the FAQ answers and ensure the opening passage is a direct answer" became "…and aims to support the opening
//    passage is…": the guarantee softening also rewrote instructions to the writer (action plan, section purpose).
// b. A research-only brief showed "Some site evidence is still missing" under "Relevant offers from your site".
// c. google.com/goto redirects were listed as sources.
// d. A competitor row whose "what to add" is "N/A, as this competitor serves a different intent" and a quick fact without a
//    value reached the writer.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '../src/index.js'), 'utf8');
const ui = fs.readFileSync(path.join(__dirname, '../public/free-prewrite.js'), 'utf8');
const research = require('../src/prewrite-brief-research.cjs');
const quality = require('../src/prewrite-quality.cjs');

test('a. instructions to the writer keep "ensure"; page text is still softened', () => {
  const def = src.match(/const _softenInstruction=function\(v\)\{[\s\S]*?\n {2}\};/);
  assert.ok(def, 'instruction softening defined');
  const soften = new Function('_txt', def[0] + '; return _softenInstruction;')(v => String(v || '').trim());
  assert.equal(soften('Write the FAQ answers and ensure the opening passage is a direct answer.'), 'Write the FAQ answers and ensure the opening passage is a direct answer.');
  assert.equal(soften('Our method guarantees first place.'), 'Our method can support first place.');
  assert.match(src, /return Object\.assign\(\{\},a,\{action:_softenInstruction\(raw\)\}\);/);
  assert.equal((src.match(/purpose:_softenInstruction\(x\.purpose\),citation_hook:_soften\(x\.citation_hook\)/g) || []).length, 2);
});

test('b. a research-only brief shows no "offers from your site" section', () => {
  assert.match(ui, /if \(offerText && !\(result && result\.research_only\) && b\.offer_research && Object\.hasOwn\(offerText, b\.offer_research\.state\)\)/);
});

test('c. Google redirect pages are no source', () => {
  assert.ok(research.NOT_A_SOURCE.test('https://www.google.com/goto?url=CAESgQEBxCJF1yHlV6grfhMbo6&gsessionid=pLFKW'));
  assert.ok(!research.NOT_A_SOURCE.test('https://help.openai.com/es-419/articles/12652064-age-prediction-in-chatgpt'));
});

test('d. the writer gets no competitor row without anything to add and no quick fact without a value', () => {
  const brief = { language: 'es', keyword: 'chat ia para adultos',
    quick_facts: [{ label: 'Audiencia Principal', value: 'Usuarios adultos (18+)' }, { label: 'Regulación Relevante (España)', value: '' }],
    competitor_table: [{ rank: 4, what_they_have: 'Ofrece chat.', the_gap: 'Sin privacidad.', what_to_add: 'Explica la privacidad.' },
      { rank: 8, what_they_have: 'Chatbot educativo.', the_gap: 'Otra intención.', what_to_add: 'N/A, as this competitor serves a different, non-erotic intent.' },
      { rank: 9, what_they_have: 'x', the_gap: 'y', what_to_add: 'No aplica.' }] };
  const writer = quality.writerBrief(brief);
  assert.deepEqual(writer.quick_facts.map(f => f.label), ['Audiencia Principal']);
  assert.deepEqual(writer.competition_gaps.map(g => g.position), [4]);
});

// Owner 2026-12-12, same brief: "niet relevant moet er niet in", fix the Title Case, and "is het beter: top 10 is toch
// gecheckt" (commercial intent from the live top 10 → the page helps choose).
const polish = require('../src/prewrite-brief-polish.cjs');
const CORPUS_BRIEF = { language: 'es', keyword: 'Chat IA para adultos',
  ai_system_evidence: { chatgpt: { text: 'En España, la AEPD recomienda revisar la privacidad y la tecnología de los chats para adultos con riesgos y un uso responsable.' } },
  search_intent: { primary: 'commercial' },
  meta_package: { h1: 'Chat IA para Adultos: Entendiendo la Tecnología, los Riesgos y el Uso Responsable', seo_title: 'Chat IA para Adultos en España: Guía Completa' },
  page_blueprint: [{ h2: '¿Qué es un Chat IA para Adultos?', purpose: 'Definir.', cover: [] }, { h2: 'Riesgos y Consideraciones de Seguridad', purpose: 'Riesgos.', cover: [] }],
  definitive_outline: [{ h2: '¿Qué es un Chat IA para Adultos?', purpose: 'Definir.', cover: [] }, { h2: 'Riesgos y Consideraciones de Seguridad', purpose: 'Riesgos.', cover: [] }],
  action_plan: [{ step: 7, action: 'Compile and integrate external links to official sources (AEPD, Pew Research, etc.) to support claims.' },
    { step: 8, action: 'Cite studies (Statista, Gartner).' }],
  link_research: { external_other_meaning: [{ url: 'https://www.pewresearch.org/short-reads/x', title: 'Pew Research' }] } };

test('6. a source name in the action plan that the research never found is left out', () => {
  const b = JSON.parse(JSON.stringify(CORPUS_BRIEF));
  polish.polishBrief(b);
  assert.equal(b.action_plan[0].action, 'Compile and integrate external links to official sources (AEPD) to support claims.');
  assert.equal(b.action_plan[1].action, 'Cite studies.');
});

test('7. AI source leads from another country are left out', () => {
  const leads = ['https://www.aepd.es/infografias/x.pdf', 'https://www.euskadi.eus/noticia/', 'https://sinfully.ai/ai-girlfriend/spanish',
    'https://www2.camara.leg.br/atividade/x.pdf', 'https://www.pagina12.com.ar/2026/05/03/x/', 'https://apps.apple.com/do/app/adam/id1', 'https://apps.apple.com/es/app/b/id2',
    'https://play.google.com/store/apps/details?id=com.tranquilmind.mochi.chat&hl=en-US', 'https://maldita.es/x/', 'https://www.telemundo.com/x', 'https://edpb.europa.eu/x']
    .map(url => ({ url, system: 'x', status: 'not_verified' }));
  assert.deepEqual(research.leadsForMarket(leads, 'es').map(l => l.url), ['https://www.aepd.es/infografias/x.pdf', 'https://www.euskadi.eus/noticia/',
    'https://sinfully.ai/ai-girlfriend/spanish', 'https://apps.apple.com/es/app/b/id2', 'https://maldita.es/x/', 'https://www.telemundo.com/x', 'https://edpb.europa.eu/x']);
  assert.equal(research.leadsForMarket(leads, '').length, leads.length, 'no market: nothing left out');
  // Saved leads are filtered; all leads still keep AI-only URLs out of the official sources.
  assert.match(src, /brief\.ai_source_leads=_pwbAiSourceLeads;\n[\s\S]{0,250}brief\.ai_source_leads=_prewriteBriefResearch\.leadsForMarket\(brief\.ai_source_leads,_pwbSerpMarket&&_pwbSerpMarket\.gl\);/);
});

// Owner 2026-12-14 (Dutch brief "uw complete Keuzegids", "Waar Let U Op Bij de Aankoop?"): every Title Case word is lowered
// unless the brief writes it as a name mid-sentence; "Guía Completa" and "Consideraciones de Seguridad" were leftovers.
test('8. Title Case headings become sentence case in Spanish; names and acronyms keep their capitals', () => {
  const b = JSON.parse(JSON.stringify(CORPUS_BRIEF));
  polish.polishBrief(b);
  assert.equal(b.meta_package.h1, 'Chat IA para adultos: entendiendo la tecnología, los riesgos y el uso responsable');
  assert.equal(b.meta_package.seo_title, 'Chat IA para adultos en España: guía completa', 'España is a name in the text; guía completa is not');
  assert.equal(b.page_blueprint[0].h2, '¿Qué es un chat IA para adultos?', 'IA (acronym) keeps its capitals');
  assert.ok(b.page_blueprint.some(x => x.h2 === 'Riesgos y consideraciones de seguridad'));
  const en = { ...JSON.parse(JSON.stringify(CORPUS_BRIEF)), language: 'en' };
  polish.polishBrief(en);
  assert.equal(en.meta_package.h1, CORPUS_BRIEF.meta_package.h1, 'English titles keep Title Case');
});

test('5. a commercial intent gets a section that helps choose, once, in the brief language', () => {
  const b = JSON.parse(JSON.stringify(CORPUS_BRIEF));
  polish.polishBrief(b); polish.polishBrief(b);
  assert.deepEqual(b.page_blueprint.map(x => x.h2), ['¿Qué es un chat IA para adultos?', 'Cómo elegir: criterios para comparar las opciones', 'Riesgos y consideraciones de seguridad']);
  assert.deepEqual(b.definitive_outline.map(x => x.h2), b.page_blueprint.map(x => x.h2));
  assert.ok(b.page_blueprint[1].cover.length >= 3 && b.page_blueprint[1].purpose);
  const has = JSON.parse(JSON.stringify(CORPUS_BRIEF)); has.page_blueprint[1].h2 = has.definitive_outline[1].h2 = 'Los mejores chats IA para adultos';
  polish.polishBrief(has); assert.equal(has.page_blueprint.length, 2, 'already helps choose');
  const info = JSON.parse(JSON.stringify(CORPUS_BRIEF)); info.search_intent.primary = 'informational';
  polish.polishBrief(info); assert.equal(info.page_blueprint.length, 2, 'informational: unchanged');
  const nl = JSON.parse(JSON.stringify(CORPUS_BRIEF)); nl.language = 'nl'; polish.polishBrief(nl);
  assert.equal(nl.page_blueprint[1].h2, 'Zo kies je: criteria om de opties te vergelijken');
});

test('the polish runs in the final publication pass', () => {
  assert.match(src, /function _pwbFinalPublicationPass\(b\)\{[\s\S]{0,300}_pwbBriefPolish\.polishBrief\(b\);/);
});
