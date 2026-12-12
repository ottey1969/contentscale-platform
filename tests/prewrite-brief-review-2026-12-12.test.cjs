'use strict';
// Owner 2026-12-12: "ik wil de brief op alle punten werkend krijgen". Review of the Spanish brief "Chat IA para adultos":
// 1/2. The definition ("…para usuarios mayores de 18 años…"), the AEPD answer and a quick fact were removed as unsupported
//      quantified claims: an age limit is not a claim.
// 3.   AEPD (the Spanish data-protection authority) and regional governments were not official sources; the official-source
//      search used English words for a Spanish brief; the same AEPD PDF was listed four times with trk/utm parameters.
// 4.   "One brand dominates the SERP (chat)": four titles starting with the generic word "Chat" counted as one brand.
// 5.   Google/Gemini sources were vertexaisearch.cloud.google.com redirects, not the pages themselves.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const quality = require('../src/prewrite-quality.cjs');
const links = require('../src/prewrite-competitor-links.cjs');
const research = require('../src/prewrite-brief-research.cjs');
const lang = require('../src/prewrite-language.cjs');
const aiFetch = require('../src/prewrite-ai-fetch.cjs');
const src = fs.readFileSync(path.join(__dirname, '../src/index.js'), 'utf8');
function fromSource(name) {
  const a = src.indexOf('function ' + name + '('); let d = 0, i = src.indexOf('{', a);
  for (; i < src.length; i++) { if (src[i] === '{') d++; else if (src[i] === '}') { d--; if (!d) break; } }
  return src.slice(a, i + 1);
}

test('1/2. an age limit is not a quantified claim; real counts still are', () => {
  for (const s of ['Un chat IA para adultos es una plataforma diseñada para usuarios mayores de 18 años, que permite conversaciones.',
    'Platforms designed for users 18+ for intimate/erotic/roleplay conversations.', 'Plataformas de IA para mayores de 18 años con conversaciones íntimas.',
    'Only for users over 18 years old.', 'Alleen voor mensen ouder dan 18 jaar.', 'Contenido +18 para adultos.', 'Requiere tener al menos 18 años.'])
    assert.equal(quality.metricRiskAnyLanguage(s), false, s);
  for (const s of ['Wij helpen 200+ klanten', 'Con 15 años de experiencia', 'Más de 500 clientes satisfechos', 'We completed 18 projects'])
    assert.equal(quality.metricRiskAnyLanguage(s), true, s);
  assert.equal(quality.withoutAgeLimits('para usuarios mayores de 18 años'), 'para usuarios ');
  // The generator's own English pattern ("18 years") reads the same text without age limits.
  assert.match(src, /const _pwbMetricRisk = function\(v\)\{\s*const s=_pwbQuality\.withoutAgeLimits\(String\(v\|\|''\)\);/);
});

test('3. data-protection authorities and regional governments are official sources; competitors are not', () => {
  for (const u of ['https://www.aepd.es/guias/recomendaciones-ia-aepd.pdf', 'https://www.euskadi.eus/gobierno-vasco/-/noticia/', 'https://autoriteitpersoonsgegevens.nl/themas',
    'https://ico.org.uk/for-organisations/', 'https://www.cnil.fr/fr/ia', 'https://www.bfdi.bund.de/', 'https://www.gencat.cat/ca/inici', 'https://www.edpb.europa.eu/'])
    assert.equal(links.isOfficial(u), true, u);
  for (const u of ['https://www.juicychat.ai/es', 'https://www.nastia.ai/es/ai-sex-chat', 'https://es.joi.com/']) assert.equal(links.isOfficial(u), false, u);
});

test('3. the same page with trk/utm parameters, an escaped & or a #page is one source', () => {
  const variants = ['https://www.aepd.es/guias/recomendaciones-ia-aepd.pdf?trk=article-ssr-frontend-pulse_little-text-block#page=2',
    'https://www.aepd.es/guias/recomendaciones-ia-aepd.pdf?trk=article-ssr-frontend-pulse_little-text-block\\&utm_source=chatgpt.com#page=2',
    'https://www.aepd.es/guias/recomendaciones-ia-aepd.pdf'];
  assert.deepEqual([...new Set(variants.map(research.stripTracking))], ['https://www.aepd.es/guias/recomendaciones-ia-aepd.pdf']);
  const extract = new Function('_prewriteBriefResearch', fromSource('_pwbExtractHttpsV506') + '; return _pwbExtractHttpsV506;')(research);
  const text = variants.join('\n') + '\nhttps://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHsJGn4fL0\nhttps://www.euskadi.eus/x/?utm_source=chatgpt.com';
  assert.deepEqual(extract(text), ['https://www.aepd.es/guias/recomendaciones-ia-aepd.pdf', 'https://www.euskadi.eus/x/']);
  assert.ok(research.NOT_A_SOURCE.test('https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHsJGn4fL0'));
});

test('3. the official-source search uses words in the language of the brief', () => {
  assert.equal(lang.officialSearchWords('es'), 'fuente oficial guía estadísticas');
  assert.equal(lang.officialSearchWords('nl'), 'officiële bron gids statistieken');
  assert.equal(lang.officialSearchWords('en'), 'official source research guide statistics');
  assert.equal(lang.officialSearchWords(''), 'official source research guide statistics');
  assert.match(src, /q:keyword\+' '\+_pwbLanguage\.officialSearchWords\(language\),num:10,hl:_pwbSerpMarket\.hl,gl:glParam/);
  assert.doesNotMatch(src, /q:keyword\+' official source research guide statistics'/);
});

test('4. a generic first word of the titles is no brand; a real brand still is', () => {
  const detect = new Function(fromSource('detectSearchIntent') + '; return detectSearchIntent;')();
  const generic = [['Chat & Ask AI | Tu chatbot de IA avanzado', 'https://askaichat.app/es'], ['Chat de IA de personajes NSFW - JuicyChat.AI', 'https://www.juicychat.ai/es'],
    ['Chat de Sexo IA Porno, XXX y Sin Censura', 'https://www.nastia.ai/es/ai-sex-chat'], ['Chat IA sin censura, Generador Imagen y Video', 'https://aichattings.com/es/'],
    ['Chat porno IA gratis', 'https://www.kupid.ai/es/free-ai-porn-chat']].map(([title, link]) => ({ title, link, snippet: '' }));
  const r = detect('chat ia para adultos', generic, [{}, {}, {}], null, []);
  assert.ok(!r.evidence.some(e => /One brand dominates/.test(e)), r.evidence.join(' | '));
  const brand = ['Amazon.com: Kindle', 'Amazon.com: Echo', 'Amazon Prime Video', 'Amazon.com: Books', 'Other result'].map((title, i) => ({ title, snippet: '',
    link: i < 4 ? 'https://www.amazon.com/p' + i : 'https://other.example/' }));
  assert.ok(detect('kindle', brand, [{}, {}, {}], null, []).evidence.some(e => /One brand dominates the SERP \("amazon/.test(e)));
});

test('5. Gemini sources are the real pages behind Google\'s grounding redirects; unresolved redirects are left out', async () => {
  const redirect = id => 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/' + id;
  const fetchImpl = async (url, opt = {}) => {
    if (url.includes('generativelanguage')) return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: 'ANSWER: Respuesta.' }] },
      groundingMetadata: { groundingChunks: [{ web: { uri: redirect('A'), title: 'aepd.es' } }, { web: { uri: redirect('B'), title: 'x.example' } }, { web: { uri: 'https://direct.example/page' } }] } }] }) };
    if (url === redirect('A')) { assert.equal(opt.redirect, 'manual'); return { status: 302, headers: { get: h => /location/i.test(h) ? 'https://www.aepd.es/guia.pdf?utm_source=x' : null } }; }
    if (url === redirect('B')) return { status: 500, headers: { get: () => null } };
    return { ok: true, json: async () => ({}) };
  };
  const out = await aiFetch.fetchAiAnswer('google_aio', 'chat ia para adultos', { env: { GEMINI_API_KEY: 'k' }, fetchImpl, language: 'es', country: 'es' });
  assert.equal(out.status, 'SUCCESS');
  assert.match(out.text, /RESOURCES:\nhttps:\/\/www\.aepd\.es\/guia\.pdf\nhttps:\/\/direct\.example\/page$/);
  assert.doesNotMatch(out.text, /vertexaisearch/);
});
