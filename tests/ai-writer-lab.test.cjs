'use strict';
// AI writing lab (owner 2026-12-25): one prompt for the automatic way and for an external AI, one reader, one check.
// All answers, pages and URLs below are TEST fixtures.
const test = require('node:test'), assert = require('node:assert/strict');
const L = require('../src/ai-writer-lab.cjs');

const Q = 'hoe optimaliseer ik voor AI Overviews';
const GOOGLE = 'https://developers.google.com/search/docs/fundamentals/ai-optimization-guide';
const BLOG = 'https://seo-blog.example/ai-overviews';
const RANKER = 'https://ranking-agency.example/ai-overview-tips';
const answer = (text, urls) => 'ANSWER:\n' + text + '\n\nRESOURCES:\n' + urls.join('\n');
const TEXTS = {
  google_aio: answer('Zorg dat je pagina geïndexeerd is en in aanmerking komt voor een tekstfragment. Beantwoord de vraag direct bovenaan.', [GOOGLE, BLOG]),
  chatgpt: answer('Beantwoord de vraag direct bovenaan de pagina. Volgens Google blijven de bestaande SEO-principes de basis.', [GOOGLE + '?utm_source=chatgpt.com']),
  perplexity: answer('Je pagina moet geïndexeerd zijn. Beantwoord de vraag direct onder een kop die de vraag stelt.', [GOOGLE, RANKER]),
  claude: '', copilot: 'Answer this exact customer question as an independent user would receive it: let its wording determine the intent'
};

test('the answers: valid ones are used, an empty one and the pasted prompt are reported, tracking is removed', () => {
  const { observations, report } = L.observationsOf(TEXTS, Q);
  assert.deepEqual(observations.map(o => o.engine), ['google', 'chatgpt', 'perplexity']);
  assert.deepEqual(report.map(r => [r.id, r.status]), [['google_aio', 'OK'], ['chatgpt', 'OK'], ['perplexity', 'OK'], ['claude', 'EMPTY'], ['copilot', 'INVALID']]);
  assert.deepEqual(observations[1].source_urls, [GOOGLE]);
});

test('the points: a passage must be in the answer; links are most cited first and never a site that ranks (unless official)', () => {
  const { observations } = L.observationsOf(TEXTS, Q);
  const proposed = { points: [
    { point: 'Beantwoord de vraag direct bovenaan', sources: [{ engine: 'google', excerpt: 'Beantwoord de vraag direct bovenaan.' }, { engine: 'chatgpt', excerpt: 'Beantwoord de vraag direct bovenaan de pagina.' }, { engine: 'perplexity', excerpt: 'Beantwoord de vraag direct onder een kop die de vraag stelt.' }] },
    { point: 'Zorg dat de pagina geïndexeerd is', sources: [{ engine: 'google', excerpt: 'Zorg dat je pagina geïndexeerd is' }, { engine: 'perplexity', excerpt: 'Je pagina moet geïndexeerd zijn.' }] },
    { point: 'Verzonnen punt', sources: [{ engine: 'chatgpt', excerpt: 'Dit staat in geen enkel antwoord.' }] }] };
  const points = L.pointsOf(proposed, observations, ['ranking-agency.example', 'developers.google.com']);
  assert.deepEqual(points.map(p => [p.id, p.point, p.count]), [[1, 'Beantwoord de vraag direct bovenaan', 3], [2, 'Zorg dat de pagina geïndexeerd is', 2]]);
  assert.deepEqual(points[0].links, [GOOGLE, BLOG], 'Google (official, cited by 3) first; the ranking agency is never offered');
  assert.deepEqual(points[0].systems, ['Google AI Overviews / Gemini', 'ChatGPT Search', 'Perplexity']);
  assert.match(L.pointsPrompt(Q, 'nl', observations), /Write each point in Dutch\./);
});

const POINTS = [
  { id: 1, point: 'Beantwoord de vraag direct bovenaan', count: 3, systems: ['ChatGPT Search', 'Perplexity', 'Google AI Overviews / Gemini'], said: [{ system: 'Perplexity', excerpt: 'Beantwoord de vraag direct onder een kop die de vraag stelt.' }], links: [GOOGLE] },
  { id: 2, point: 'Gebruik llms.txt', count: 1, systems: ['Claude'], said: [], links: [] }];

test('one prompt: automatic and external have the same rules, format and example; only how the pages are given differs', () => {
  const ext = L.writePrompt({ question: Q, language: 'nl', points: POINTS, checked: 5 });
  const auto = L.writePrompt({ question: Q, language: 'nl', points: POINTS, checked: 5, pages: [{ url: GOOGLE, text: 'Page text here.' }] });
  const head = s => s.slice(s.indexOf('RULES'), s.indexOf('POINTS\n'));
  assert.equal(head(auto), head(ext), 'rules, format and example are identical');
  assert.match(ext, /open every page in the lists yourself/); assert.doesNotMatch(ext, /^PAGE https/m);
  assert.match(auto, /^PAGE https:\/\/developers\.google\.com/m); assert.match(auto, /END PAGE$/);
  assert.match(ext, /Write everything in Dutch\./);
  assert.match(ext, /Bron: \[<site>\]\(<full URL>\)/);
  assert.match(ext, /1\. Beantwoord de vraag direct bovenaan — given by 3 of 5 AI systems/);
  assert.match(ext, /2\. Gebruik llms\.txt — given by 1 of 5[\s\S]*Pages you may use: none \(write NOT CONFIRMED for this point\)/);
  for (const rule of [/1\. Write one item per point/, /3\. Every fact must be on the page/, /5\. Heading: 3 to 8 words, starts with a verb/, /7\. Passage: copy one continuous passage of 8 to 25 words exactly/, /9\. NOT CONFIRMED only when you read every listed page/, /10\. Answer with the section in the format below/])
    assert.match(ext, rule);
  assert.match(ext, /EXAMPLE OF ONE ITEM/);
});

const PAGE = 'AI features in Google Search. To be eligible to be shown as a supporting link in AI Overviews, a page must be indexed and eligible to be shown in Google Search with a snippet. There are no additional technical requirements.';
// Different wording per point, so that items for different points are not duplicates of each other.
const VARIANT = { 2: 'Zonder indexering kan Google een pagina niet als ondersteunende link in AI Overviews tonen. De pagina moet ook met een fragment in de zoekresultaten kunnen verschijnen.',
  3: 'Voor AI Overviews gelden geen extra technische eisen bovenop de gewone zoekregels. Een geïndexeerde pagina met een fragment komt al in aanmerking.' };
const WRITTEN = `Hier is de sectie:
## Hoe optimaliseer ik voor AI Overviews?
Zorg dat je pagina geïndexeerd is en een tekstfragment kan tonen.

1. **Zorg dat Google je pagina kan indexeren**
Een pagina verschijnt alleen als bron in AI Overviews wanneer Google haar heeft geïndexeerd en een tekstfragment kan tonen. Er zijn daarvoor geen extra technische eisen.
Passage: "a page must be indexed and eligible to be shown in Google Search with a snippet"
Bron: [developers.google.com](${GOOGLE}?utm_source=chatgpt.com)

2. NOT CONFIRMED

CHECK
1. Confirmed by developers.google.com
2. NOT CONFIRMED`;

test('one reader: the section, its items with passage and source, NOT CONFIRMED, chatter around it ignored', () => {
  const d = L.parseWritten(WRITTEN);
  assert.equal(d.h2, 'Hoe optimaliseer ik voor AI Overviews?');
  assert.equal(d.intro, 'Zorg dat je pagina geïndexeerd is en een tekstfragment kan tonen.');
  assert.deepEqual(d.missing, [2]);
  assert.equal(d.items.length, 1);
  assert.equal(d.items[0].heading, 'Zorg dat Google je pagina kan indexeren');
  assert.equal(d.items[0].sentences.length, 2);
  assert.equal(d.items[0].sentences[0].source_url, GOOGLE, 'tracking removed');
  assert.equal(d.items[0].sentences[0].evidence, 'a page must be indexed and eligible to be shown in Google Search with a snippet');
  assert.deepEqual(L.namedPages(d), [GOOGLE]);
});

test('one check: kept when the passage is on the page; dropped when it is not; the pasted section has no passages', () => {
  const d = L.parseWritten(WRITTEN);
  const ok = L.check(d, { pages: [{ url: GOOGLE, text: PAGE }], points: POINTS, question: Q, language: 'nl' });
  assert.equal(ok.section.items.length, 1, JSON.stringify(ok.reasons));
  assert.match(ok.markdown, /^## Hoe optimaliseer ik voor AI Overviews\?/);
  assert.match(ok.markdown, /Bron: \[developers\.google\.com\]/);
  assert.doesNotMatch(ok.markdown, /Passage/);
  assert.deepEqual(ok.missing, [2]);
  const wrongPage = L.check(d, { pages: [{ url: GOOGLE, text: 'A page about something else entirely, without that passage in it at all.' }], points: POINTS, question: Q, language: 'nl' });
  assert.equal(wrongPage.section.items.length, 0);
  assert.equal(wrongPage.items[0].kept, false);
  const unread = L.check(d, { pages: [], points: POINTS, question: Q, language: 'nl' });
  assert.equal(unread.items[0].read, false, 'a page that could not be read is said as such');
});

test('the pages for the automatic way are spread over the points', () => {
  const pts = [{ point: 'a', links: ['https://a.example/1', 'https://b.example/2'] }, { point: 'b', links: ['https://a.example/1', 'https://c.example/3'] }];
  assert.deepEqual(L.pagesFor(pts), ['https://a.example/1', 'https://c.example/3', 'https://b.example/2']);
});

// Found while building the lab: Google Search Central (developers.google.com/search/...) was dropped as a "Google search
// link" because every *.google.com path starting with /search counted as noise. Only google.com search pages are noise.
test('Google Search Central documentation is a source, a Google results page is not', () => {
  const { noiseUrl } = require('../src/growth-free/ai-answers.cjs');
  assert.equal(noiseUrl('https://developers.google.com/search/docs/fundamentals/ai-optimization-guide'), false);
  assert.equal(noiseUrl('https://www.google.com/search?q=ai+overviews'), true);
  assert.equal(noiseUrl('https://google.com/search/howsearchworks/'), true);
  assert.equal(noiseUrl('https://www.google.com/maps/place/x'), true);
});

// Owner 2026-12-25: "als ik een h1 invul dan zou het een vraag moeten maken ervan" (example: a Spanish H1).
test('an H1 becomes questions a searcher asks, in the language of the H1; only real questions are kept', () => {
  const H1 = 'Consultor GEO y experto en AI Overview para que la IA te cite';
  assert.equal(L.isQuestion(H1), false);
  assert.equal(L.isQuestion('¿Qué hace un consultor GEO?'), true);
  const p = L.questionPrompt(H1);
  assert.match(p, /written in the language of the heading/); assert.match(p, /Consultor GEO y experto en AI Overview/);
  assert.match(p, /Do not add facts, prices, years or brands/);
  const out = L.questionsOf(JSON.stringify({ language: 'es', questions: ['¿Qué hace un consultor GEO?', '¿Cómo consigo que la IA cite mi web?', 'Consultor GEO', '¿Qué es un experto en AI Overview?', '¿Otra más?'] }));
  assert.deepEqual(out, { language: 'es', questions: ['¿Qué hace un consultor GEO?', '¿Cómo consigo que la IA cite mi web?', '¿Qué es un experto en AI Overview?'] });
  assert.deepEqual(L.questionsOf('not json'), { language: '', questions: [] });
  assert.equal(L.questionsOf(JSON.stringify({ language: 'de', questions: ['Was ist GEO?'] })).language, '', 'only the three languages of the lab');
});

// Owner 2026-12-25: an external AI wrote 4 items numbered 1-4 for points 4, 6, 7 and 8 of 9, and a source list held
// "…ai-optimization-guide?hl=es%5C" next to "…?hl=es".
test('external answer: renumbered items go to the point they write about; a trailing backslash is no other page', () => {
  const lab = require('../src/ai-writer-lab.cjs');
  const G = 'https://developers.google.com/search/docs/fundamentals/ai-optimization-guide?hl=es';
  assert.equal(lab.stripTracking(G + '\\'), G);
  assert.equal(lab.stripTracking(G + '%5C'), G);
  const A = 'https://pamaemprende.com/blog/consultor-geo/', C = 'https://consultoresia.com/consultoria-geo/';
  const points = [
    { id: 1, point: 'Optimiza y crea contenidos claros, estructurados y respaldados por experiencia propia o datos precisos.', said: [{ excerpt: 'mejora las páginas para ofrecer respuestas claras y precisas' }], links: [A, C] },
    { id: 2, point: 'Mide y analiza la visibilidad, citas e impresiones en Search Console.', said: [{ excerpt: 'seguimiento de menciones, citas y tráfico' }], links: [A, C] },
    { id: 3, point: 'Trabaja la reputación, autoridad y coherencia de la marca en fuentes externas, portales y medios.', said: [{ excerpt: 'presencia de la marca en portales de terceros, medios y directorios' }, { excerpt: 'qué se dice de tu empresa en medios, directorios y foros' }], links: [A, C] },
    { id: 4, point: 'Implementa marcado de datos estructurados (Schema.org) para la interpretación de la entidad.', said: [{ excerpt: 'Datos estructurados: implementa Schema.org' }], links: [A, C] },
  ];
  const text = ['## ¿Qué hace un consultor GEO?', 'Intro.', '',
    '1. **Unifica la presencia de marca externa**', 'El consultor revisa los lugares donde se habla del negocio fuera de su web, como directorios y medios. La coherencia entre esas fuentes refuerza la marca.', 'Fuente: [pamaemprende.com](' + A + ')',
    '2. **Incorpora datos estructurados en la estrategia**', 'Entre los trabajos de una consultoría GEO figura el uso de datos estructurados. Ayudan a que los motores entiendan la marca.', 'Fuente: [consultoresia.com](' + C + ')'].join('\n');
  const d = lab.realign(lab.parseWritten(text), points);
  assert.deepEqual(d.items.map(i => i.point_id), [3, 4]);
  assert.deepEqual(d.missing, [1, 2], 'points without an item are reported, not silently skipped');
  // Numbers that fit stay as they are.
  const ok = lab.realign(lab.parseWritten(text.replace('1. **Unifica', '3. **Unifica').replace('2. **Incorpora', '4. **Incorpora')), points);
  assert.deepEqual(ok.items.map(i => i.point_id), [3, 4]);
});

// Owner 2026-12-25: "consultoresia.com is een competitor in spanje" — a GEO agency that did not rank in the top 10 for the
// exact question. By default the lab links only to official sources; the owner can turn that off.
test('only official sources as links by default; the check drops an item whose source is not a listed page', () => {
  const { observations } = L.observationsOf(TEXTS, Q);
  const proposed = { points: [{ point: 'Beantwoord de vraag direct bovenaan', sources: [{ engine: 'google', excerpt: 'Beantwoord de vraag direct bovenaan.' }, { engine: 'chatgpt', excerpt: 'Beantwoord de vraag direct bovenaan de pagina.' }] }] };
  const all = L.pointsOf(proposed, observations, []);
  assert.ok(all[0].links.includes(BLOG), 'without the option a non-ranking blog may be a link');
  const official = L.pointsOf(proposed, observations, [], { officialOnly: true });
  assert.deepEqual(official[0].links, [GOOGLE]);
  const draft = L.parseWritten(['## V?', 'Intro.', '1. **Beantwoord de vraag direct**', 'Zin een. Zin twee.', 'Passage: "x"', 'Bron: [blog](' + BLOG + ')'].join('\n'));
  const out = L.check(draft, { pages: [{ url: BLOG, text: 'Zin een. Zin twee.' }], points: official, question: 'V?', language: 'nl' });
  assert.equal(out.items[0].kept, false);
  assert.ok(out.reasons.includes('not_a_listed_page'));
});

// Owner 2026-12-25 (screenshot): Gemini's "Evitar prácticas masivas" (point 9) cited a page not listed for point 9, and
// the realign gave it point 1 (whose pages hold that URL), pushing "Crear contenido" (point 1) to 2; "Optimizar detalles
// locales" (point 10) was approved as point 7. The content decides the point; a page not listed for it is then dropped.
test('realign: the content decides the point, not where the cited page happens to be listed', () => {
  const lab = require('../src/ai-writer-lab.cjs');
  const G = 'https://developers.google.com/search/docs/fundamentals/ai-optimization-guide?hl=es', F = 'https://developers.google.com/search/docs/appearance/ai-features';
  const points = [
    { id: 1, point: 'Crea contenido útil, preciso y original respaldado por experiencia propia.', said: [{ excerpt: 'contenido original, útil y preciso' }], links: [G] },
    { id: 2, point: 'Analiza las consultas de los usuarios en Search Console.', said: [{ excerpt: 'informes de rendimiento' }], links: [G] },
    { id: 3, point: 'Evita tácticas de manipulación o generación masiva de contenido genérico.', said: [{ excerpt: 'producir grandes volúmenes de contenido genérico' }], links: [F] },
    { id: 4, point: 'Optimiza imágenes, vídeos e información de negocios locales y productos.', said: [{ excerpt: 'imágenes, vídeos y contenidos locales' }], links: [F] },
  ];
  const text = ['## ¿Qué hace un consultor GEO?', 'Intro.',
    '1. **Evitar prácticas masivas y no auténticas**', 'No conviene generar volúmenes masivos de contenido genérico para manipular resultados.', 'Fuente: [g](' + G + ')',
    '2. **Crear contenido valioso y no genérico**', 'El contenido debe ser original, útil y basado en experiencia propia.', 'Fuente: [g](' + G + ')',
    '3. **Optimizar detalles locales y de comercio**', 'Las respuestas pueden incluir información de negocios locales, productos, imágenes y vídeos.', 'Fuente: [g](' + G + ')'].join('\n');
  const d = lab.realign(lab.parseWritten(text), points);
  assert.deepEqual(d.items.map(i => i.point_id), [3, 1, 4]);
  const out = lab.check(lab.parseWritten(text), { pages: [{ url: G, text: 'x '.repeat(200) }], points, question: 'q', language: 'es' });
  assert.deepEqual(out.items.filter(i => i.id === 3 || i.id === 4).map(i => i.kept), [false, false], 'its page is not listed for that point');
});

// Owner 2026-12-25: "schrijf auto kan dat niet controleer zijn? … beide oplossen" and "herschrijf alleen de fouten".
// After the check only the rejected items go back, with the reason in words; what was approved stays.
test('repair: only the rejected points go back with their reason; an approved item is never replaced', () => {
  const P = [{ id: 1, point: 'Zorg dat de pagina geïndexeerd is', count: 2, systems: ['ChatGPT Search', 'Perplexity'], said: [], links: [GOOGLE] },
    { id: 2, point: 'Toon een tekstfragment in de zoekresultaten', count: 2, systems: ['ChatGPT Search', 'Perplexity'], said: [], links: [GOOGLE] }];
  const item = (n, passage) => [n + '. **Zorg dat Google je pagina kan indexeren**',
    VARIANT[n] || 'Een pagina verschijnt alleen als bron in AI Overviews wanneer Google haar heeft geïndexeerd en een tekstfragment kan tonen. Er zijn daarvoor geen extra technische eisen.',
    'Passage: "' + passage + '"', 'Bron: [developers.google.com](' + GOOGLE + ')'].join('\n');
  const GOOD = 'a page must be indexed and eligible to be shown in Google Search with a snippet', BAD = 'pages get a bonus when they use FAQ schema markup everywhere';
  const first = L.parseWritten(['## Hoe optimaliseer ik voor AI Overviews?', 'Intro.', '', item(1, BAD), '', item(2, GOOD)].join('\n'));
  const ctx = { pages: [{ url: GOOGLE, text: PAGE }], points: P, question: Q, language: 'nl' };
  const one = L.check(first, ctx);
  assert.deepEqual(one.items.map(i => [i.id, i.kept]), [[1, false], [2, true]]);
  assert.deepEqual(one.items.find(i => i.id === 1).reasons, ['quote']);
  const prompt = L.repairPrompt({ question: Q, language: 'nl', points: P, checked: 2, result: one });
  assert.match(prompt, /Rewrite only the points below/);
  assert.match(prompt, /^1\. Zorg dat de pagina geïndexeerd is — given by/m);
  assert.doesNotMatch(prompt, /^2\. Zorg dat de pagina geïndexeerd is en een fragment/m, 'an approved point is not sent back');
  assert.match(prompt, /REJECTED BEFORE: "Zorg dat Google je pagina kan indexeren" — the Passage is not word for word on the page/);
  // The answer to the repair prompt: point 1 fixed, and a worse point 2 that must not replace the approved one.
  const repair = L.parseWritten([item(1, GOOD), '', item(2, BAD)].join('\n'));
  const two = L.check([first, repair], ctx);
  assert.deepEqual(two.items.map(i => [i.id, i.kept]), [[1, true], [2, true]]);
  assert.equal(two.section.items.length, 2);
  assert.equal(two.section.h2, 'Hoe optimaliseer ik voor AI Overviews?', 'the heading of the first answer stays');
  assert.equal(L.repairPrompt({ question: Q, language: 'nl', points: P, checked: 2, result: two }), '', 'nothing left to repair');
  // Ready: every core point (given by at least half of the systems) approved and at least 3 items; 2 items is not ready.
  assert.deepEqual(two.core, [1, 2]); assert.equal(two.ready, false, 'only 2 items');
  assert.deepEqual(one.core_missing, [1]);
});

// Owner 2026-12-25: "afgekeurde punten van allemaal … er waren 4 goed, toen 2, nu 3, onthouden werkt niet". One pool:
// Gemini, the external AI and the repairs together; per point the first approved item counts and shows who wrote it.
// The language version of a listed page (?hl=es) is the same page. A point left NOT CONFIRMED can be tried again.
test('one pool: approved items of every writer stay, the language version of a listed page counts, skipped points go back', () => {
  const P = [{ id: 1, point: 'Zorg dat de pagina geïndexeerd is', count: 3, systems: ['ChatGPT Search'], said: [], links: [GOOGLE] },
    { id: 2, point: 'Toon een tekstfragment in de zoekresultaten', count: 3, systems: ['ChatGPT Search'], said: [], links: [GOOGLE] },
    { id: 3, point: 'Voeg afbeeldingen en video toe', count: 1, systems: ['Claude'], said: [], links: [GOOGLE] }];
  const item = (n, url, passage) => [n + '. **Zorg dat Google je pagina kan indexeren**',
    'Een pagina verschijnt alleen als bron in AI Overviews wanneer Google haar heeft geïndexeerd en een tekstfragment kan tonen. Er zijn daarvoor geen extra technische eisen.',
    'Passage: "' + passage + '"', 'Bron: [developers.google.com](' + url + ')'].join('\n');
  const GOOD = 'a page must be indexed and eligible to be shown in Google Search with a snippet', BAD = 'pages get a bonus when they use FAQ schema markup everywhere';
  const ES = GOOGLE + '?hl=es';
  const gemini = Object.assign(L.parseWritten(['## V?', 'Intro.', item(1, ES, GOOD), '', '2. NOT CONFIRMED', '', '3. NOT CONFIRMED'].join('\n')), { by: 'Gemini' });
  const external = Object.assign(L.parseWritten([item(1, GOOGLE, BAD), '', item(2, GOOGLE, BAD)].join('\n')), { by: 'Extern' });
  const ctx = { pages: [{ url: ES, text: PAGE }, { url: GOOGLE, text: PAGE }], points: P, question: Q, language: 'nl', checked: 5 };
  const r = L.check([gemini, external], ctx);
  assert.deepEqual(r.items.map(i => [i.id, i.kept, i.by]), [[1, true, 'Gemini'], [2, false, 'Extern']], '?hl=es is the listed page; Gemini\'s approved 1 stays');
  const fix = L.repairPrompt({ question: Q, language: 'nl', points: P, checked: 5, result: r });
  assert.match(fix, /^2\. .*\n[\s\S]*REJECTED BEFORE: /m);
  assert.match(fix, /^3\. Voeg afbeeldingen en video toe[\s\S]*NOT WRITTEN BEFORE: read the listed pages again/m, 'a skipped point is tried again');
  assert.doesNotMatch(fix, /^1\. Zorg dat de pagina geïndexeerd is —/m);
});

// Owner 2026-12-25, live run: Gemini quoted the Spanish guide word for word but named ai-features as the source, and
// copied "políticas de spam ." with the space a link leaves. The words are on a listed page that was read, so that page
// is the source; a space before a full stop is no other text. A quote on no listed page is still rejected.
test('a quote found word for word on another listed page that was read gets that page as source; " ." is "."', () => {
  const F = 'https://developers.google.com/search/docs/appearance/ai-features';
  const P = [{ id: 1, point: 'Zorg dat de pagina geïndexeerd is', count: 2, systems: [], said: [], links: [F, GOOGLE] }];
  const item = (url, passage) => L.parseWritten(['## V?', 'Intro.', '1. **Zorg dat Google je pagina kan indexeren**',
    'Een pagina verschijnt alleen als bron in AI Overviews wanneer Google haar heeft geïndexeerd en een tekstfragment kan tonen. Er zijn daarvoor geen extra technische eisen.',
    'Passage: "' + passage + '"', 'Bron: [d](' + url + ')'].join('\n'));
  const pages = [{ url: F, text: 'Images and videos can appear in AI features. Nothing about indexing here at all.' }, { url: GOOGLE, text: PAGE.replace('with a snippet.', 'with a snippet .') }];
  const ctx = { pages, points: P, question: Q, language: 'nl', checked: 2 };
  const moved = L.check(item(F, 'a page must be indexed and eligible to be shown in Google Search with a snippet.'), ctx);
  assert.deepEqual(moved.items.map(i => [i.kept, i.source]), [[true, GOOGLE]]);
  assert.match(moved.markdown, /ai-optimization-guide\)/);
  const none = L.check(item(F, 'every page gets a bonus for using FAQ schema markup on it'), ctx);
  assert.equal(none.items[0].kept, false);
});

// Owner 2026-12-25, second live run: Gemini quoted whole paragraphs (quote_length) and used an official page of the
// analysis that was listed for another point (not_a_listed_page). A long quote that stands word for word on the page is
// cut to the sentences that back the item; any page of the analysis counts as source; a page outside it does not.
test('a long word-for-word quote is cut to its supporting sentences; any page of the analysis is a source', () => {
  const OTHER = 'https://developers.google.com/search/docs/appearance/ai-overviews';
  const P = [{ id: 1, point: 'Zorg dat de pagina geïndexeerd is', count: 2, systems: [], said: [], links: [OTHER] },
    { id: 2, point: 'Gebruik afbeeldingen', count: 1, systems: [], said: [], links: [GOOGLE] }];
  const long = 'AI features in Google Search. To be eligible to be shown as a supporting link in AI Overviews, a page must be indexed and eligible to be shown in Google Search with a snippet. There are no additional technical requirements. ' + 'More text on this page about many other things that do not matter here at all. '.repeat(3);
  const item = (url, passage) => L.parseWritten(['## V?', 'Intro.', '1. **Zorg dat Google je pagina kan indexeren**',
    'Een pagina verschijnt alleen als bron in AI Overviews wanneer Google haar heeft geïndexeerd en een tekstfragment kan tonen. Er zijn daarvoor geen extra technische eisen.',
    'Passage: "' + passage + '"', 'Bron: [d](' + url + ')'].join('\n'));
  const ctx = { pages: [{ url: GOOGLE, text: long }, { url: OTHER, text: 'Nothing relevant.' }], points: P, question: Q, language: 'nl', checked: 2 };
  const r = L.check(item(GOOGLE, long.trim()), ctx);
  assert.deepEqual(r.items.map(i => [i.id, i.kept, i.source]), [[1, true, GOOGLE]]);
  assert.ok(!/More text on this page/.test(r.markdown), 'the cut quote, not the paragraph');
  const outside = L.check(item('https://example.org/geo', 'a page must be indexed and eligible to be shown in Google Search with a snippet.'), Object.assign({}, ctx, { pages: ctx.pages.concat([{ url: 'https://example.org/geo', text: long }]) }));
  assert.equal(outside.items[0].kept, false);
  assert.deepEqual(outside.items[0].reasons, ['not_a_listed_page']);
});

// Owner 2026-12-25, live run: Gemini wrote point 2 without a Fuente line and the reason said not_a_listed_page. An item
// without a source says so, and the repair prompt asks for the Fuente line.
test('an item without a source line: the page of its quote, or no_source and a repair that asks for the line', () => {
  const P = [{ id: 1, point: 'Zorg dat de pagina geïndexeerd is', count: 3, systems: [], said: [], links: [GOOGLE] }];
  const item = passage => L.parseWritten(['## V?', 'Intro.', '1. **Zorg dat Google je pagina kan indexeren**',
    'Een pagina verschijnt alleen als bron in AI Overviews wanneer Google haar heeft geïndexeerd en een tekstfragment kan tonen. Er zijn daarvoor geen extra technische eisen.',
    'Passage: "' + passage + '"'].join('\n'));
  const ctx = { pages: [{ url: GOOGLE, text: PAGE }], points: P, question: Q, language: 'nl', checked: 3 };
  const found = L.check(item('a page must be indexed and eligible to be shown in Google Search with a snippet'), ctx);
  assert.deepEqual(found.items.map(i => [i.kept, i.source]), [[true, GOOGLE]], 'the quote stands on a listed page: that page');
  const r = L.check(item('every page gets a bonus for using FAQ schema markup on it'), ctx);
  assert.deepEqual(r.items.map(i => [i.kept, i.reasons]), [[false, ['no_source']]]);
  assert.match(L.repairPrompt({ question: Q, language: 'es', points: P, checked: 3, result: r }), /REJECTED BEFORE: .* — the item has no Fuente line/);
});

// Owner 2026-12-25, final section: point 2 (brand authority on external sources) was "approved" with an item about a
// unique point of view, which belongs to point 1. An item must be about its own point: when it fits another point far
// better, it is off_point and the repair says to write about this point.
test('an item about another point is not approved for the open point (off_point)', () => {
  // As live: under point 2 an AI system said something about content, so the item stays on number 2.
  const P = [{ id: 1, point: 'Zorg dat Google de pagina kan indexeren', count: 5, systems: [], said: [], links: [GOOGLE] },
    { id: 2, point: 'Bouw merkautoriteit op met vermeldingen in externe media en portalen', count: 5, systems: [], said: [{ excerpt: 'Een pagina verschijnt alleen als bron wanneer Google haar heeft geïndexeerd en een tekstfragment kan tonen' }], links: [GOOGLE] }];
  const item = n => [n + '. **Zorg dat Google je pagina kan indexeren**',
    'Een pagina verschijnt alleen als bron in AI Overviews wanneer Google haar heeft geïndexerd en een tekstfragment kan tonen. Er zijn daarvoor geen extra technische eisen.'.replace('geïndexeerd', 'geïndexeerd'),
    'Passage: "a page must be indexed and eligible to be shown in Google Search with a snippet"', 'Bron: [g](' + GOOGLE + ')'].join('\n');
  const pool = Object.assign(L.parseWritten(['## V?', 'Intro.', item(1)].join('\n')), { by: 'Gemini' });
  const repair = Object.assign(L.parseWritten(item(2)), { by: 'Gemini herstel 1' });
  const ctx = { pages: [{ url: GOOGLE, text: PAGE }], points: P, question: Q, language: 'nl', checked: 5 };
  // The writer's number stays (owner 2026-12-25, later: an item about point 4 was moved to point 1), but the check sees
  // the item is about point 1 and rejects it for point 2.
  assert.deepEqual(L.realign(repair, P).items.map(i => i.point_id), [2]);
  const r = L.check([pool, repair], ctx);
  assert.deepEqual(r.items.map(i => [i.id, i.kept, i.reasons]), [[1, true, []], [2, false, ['off_point']]], 'point 2 is not approved with an item about point 1');
  // Two items about point 1 in one answer: the second lands on 2 and is off_point.
  const both = Object.assign(L.parseWritten([item(1), '', item(2)].join('\n')), { by: 'Extern' });
  const r2 = L.check([both], ctx);
  assert.deepEqual(r2.items.map(i => [i.id, i.kept, i.reasons]), [[1, true, []], [2, false, ['off_point']]]);
  assert.match(L.repairPrompt({ question: Q, language: 'nl', points: P, checked: 5, result: r2 }), /is about another point/);
});

// Owner 2026-12-25: "we moeten, als ik extern vergelijk, beide laten vergelijken; de beste moet op de pagina". Per point
// the best approved item goes on the page, not the first: 2 or 3 sentences, no long sentences, no filler, a heading that
// says what to do. The table says who wrote it and how many approved versions there were.
test('per point the best approved item goes on the page, not the first one', () => {
  const P = [{ id: 1, point: 'Zorg dat Google de pagina kan indexeren', count: 5, systems: [], said: [], links: [GOOGLE] }];
  const GOOD = 'a page must be indexed and eligible to be shown in Google Search with a snippet';
  const padded = Object.assign(L.parseWritten(['## V?', 'Intro.', '1. **Zorgen dat Google je pagina kan indexeren**',
    'Een pagina verschijnt alleen als bron in AI Overviews wanneer Google haar heeft geïndexeerd en daarbij ook nog eens een tekstfragment kan tonen aan de mensen die zoeken naar informatie over dit onderwerp. Bovendien is het daarnaast werkelijk van groot belang om te weten dat er daarvoor geen extra technische eisen zijn.',
    'Passage: "' + GOOD + '"', 'Bron: [g](' + GOOGLE + ')'].join('\n')), { by: 'Gemini' });
  const tight = Object.assign(L.parseWritten(['1. **Zorg dat Google je pagina kan indexeren**',
    'Een pagina verschijnt alleen als bron in AI Overviews wanneer Google haar heeft geïndexeerd en een tekstfragment kan tonen. Er zijn daarvoor geen extra technische eisen.',
    'Passage: "' + GOOD + '"', 'Bron: [g](' + GOOGLE + ')'].join('\n')), { by: 'Extern' });
  const ctx = { pages: [{ url: GOOGLE, text: PAGE }], points: P, question: Q, language: 'nl', checked: 5 };
  const r = L.check([padded, tight], ctx);
  assert.deepEqual(r.items.map(i => [i.id, i.kept, i.by, i.versions]), [[1, true, 'Extern', 2]]);
  assert.match(r.markdown, /Zorg dat Google je pagina kan indexeren/);
  assert.equal(r.section.h2, 'V?', 'the heading of the section stays');
});

// Owner 2026-12-25: "van 1 missing naar" 3 open. The pool had 18 answers and only the last 12 were checked, so the
// first external answer with three approved points fell out. The check says which answers supplied an approved item,
// so the pool keeps only those. An item a judge found to be about another point is off_point.
test('the check names the answers that supplied an approved item; a judged item about another point is off_point', () => {
  const P = [{ id: 1, point: 'Zorg dat de pagina geïndexeerd is', count: 3, systems: [], said: [], links: [GOOGLE] }];
  const item = passage => ['1. **Zorg dat Google je pagina kan indexeren**',
    'Een pagina verschijnt alleen als bron in AI Overviews wanneer Google haar heeft geïndexeerd en een tekstfragment kan tonen. Er zijn daarvoor geen extra technische eisen.',
    'Passage: "' + passage + '"', 'Bron: [g](' + GOOGLE + ')'].join('\n');
  const GOOD = 'a page must be indexed and eligible to be shown in Google Search with a snippet', BAD = 'every page gets a bonus for using FAQ schema markup on it';
  const drafts = [L.parseWritten(item(BAD)), L.parseWritten(item(GOOD)), L.parseWritten(item(BAD))];
  const ctx = { pages: [{ url: GOOGLE, text: PAGE }], points: P, question: Q, language: 'nl', checked: 3 };
  const r = L.check(drafts, ctx);
  assert.deepEqual(r.used, [1]);
  const judge = L.judgePrompt({ points: P, result: r, language: 'nl' });
  assert.match(judge, /^1\. POINT: Zorg dat de pagina geïndexeerd is\n   ITEM: \(H\) Zorg dat Google je pagina kan indexeren — /m);
  assert.deepEqual(L.judgeOf('{"answers":[{"id":1,"about_point":false,"better_point":2}]}'), [1], 'off only when another point is named');
  assert.deepEqual(L.judgeOf('nonsense'), []);
  const off = L.check(drafts, Object.assign({}, ctx, { judged: L.judgedKeys(r, [1]) }));
  assert.deepEqual(off.items.map(i => [i.id, i.kept, i.reasons]), [[1, false, ['off_point']]]);
});

// Owner 2026-12-25: "die twee waren er, dus waar zijn ze dan": the external item 4 "Diagnostica tu presencia en
// respuestas de IA" was moved to point 1 (content) because a few more words matched there, so point 4 looked open. The
// writer's own number stays unless the item fits another point more than twice as well.
test('realign keeps the writer\'s number unless the item clearly belongs to another point', () => {
  const P = [{ id: 1, point: 'Optimiza el contenido web para ofrecer respuestas claras, directas, precisas y útiles a las preguntas de los usuarios.', said: [{ excerpt: 'mejora las páginas para que respondan a las necesidades de los usuarios con contenido útil' }], links: [GOOGLE] },
    { id: 4, point: 'Audita y diagnostica la visibilidad actual de la marca y sus competidores en respuestas generadas por IA.', said: [{ excerpt: 'comprueba en qué búsquedas aparece una respuesta de IA y si se enlaza tu web' }], links: [GOOGLE] }];
  const d = L.parseWritten(['4. **Diagnostica tu presencia en respuestas de IA**',
    'Hay que comprobar con qué frecuencia las respuestas generativas enlazan tu sitio en los temas importantes para el negocio. Si la presencia es baja, se puede revisar el contenido o crear material que cubra las necesidades de los usuarios.',
    'Fuente: [g](' + GOOGLE + ')'].join('\n'));
  assert.deepEqual(L.realign(d, P).items.map(i => i.point_id), [4]);
});

// Owner 2026-12-25: points 2 and 4 never came back; with official sources only a point no Google page states can never
// be approved. A core point that both an automatic writer (Gemini) and an external AI tried does not block "Klaar": it is
// listed as no_official, to be written from own experience without a source link.
test('a core point both writers tried without an official source does not block ready', () => {
  const P = [1, 2, 3, 4].map(id => ({ id, point: id === 4 ? 'Bouw merkautoriteit op in externe media' : 'Zorg dat de pagina geïndexeerd is ' + id, count: 5, systems: [], said: [], links: [GOOGLE] }));
  const item = n => [n + '. **Zorg dat Google je pagina kan indexeren**',
    VARIANT[n] || 'Een pagina verschijnt alleen als bron in AI Overviews wanneer Google haar heeft geïndexeerd en een tekstfragment kan tonen. Er zijn daarvoor geen extra technische eisen.',
    'Passage: "a page must be indexed and eligible to be shown in Google Search with a snippet"', 'Bron: [g](' + GOOGLE + ')'].join('\n');
  const gemini = Object.assign(L.parseWritten(['## V?', 'Intro.', item(1), '', item(2), '', item(3), '', '4. NOT CONFIRMED'].join('\n')), { by: 'Gemini' });
  const ctx = { pages: [{ url: GOOGLE, text: PAGE }], points: P, question: Q, language: 'nl', checked: 5 };
  const one = L.check([gemini], ctx);
  assert.equal(one.ready, false, 'only Gemini tried point 4');
  assert.deepEqual(one.core_missing, [4]);
  const ext = Object.assign(L.parseWritten('4. NOT CONFIRMED'), { by: 'Extern herstel 1' });
  const both = L.check([gemini, ext], ctx);
  assert.deepEqual(both.no_official, [4]);
  assert.deepEqual(both.core_missing, []);
  assert.equal(both.ready, true);
});

// Owner 2026-12-25: "Geen officiële bron voor punt 2, 3 … klopt dit?" Point 3 (measure with Search Console) was judged
// off_point although the item is about exactly that, and then called "no official source". A judge must name the other
// point an item is about; partial coverage counts as about the point. "No official source" only when the source is the
// problem (NOT CONFIRMED, the quote, no or an unlisted page), not for a heading or topic rejection.
test('the judge must name another point; no_official only for a source problem', () => {
  assert.deepEqual(L.judgeOf('{"answers":[{"id":3,"about_point":false}]}'), [], 'no other point named: about its point');
  assert.deepEqual(L.judgeOf('{"answers":[{"id":3,"about_point":false,"better_point":3}]}'), [], 'its own point');
  assert.deepEqual(L.judgeOf('{"answers":[{"id":2,"about_point":false,"better_point":1}]}', [1, 2, 3]), [2]);
  assert.deepEqual(L.judgeOf('{"answers":[{"id":2,"about_point":false,"better_point":9}]}', [1, 2, 3]), [], 'a point that does not exist');
  assert.match(L.judgePrompt({ points: [{ id: 1, point: 'x' }], result: { items: [{ id: 1, kept: true, heading: 'h' }], section: { items: [] } }, language: 'es' }), /better_point/);
  const NAMES = { 1: 'Zorg dat de pagina geïndexeerd is', 2: 'Toon een tekstfragment in de zoekresultaten', 3: 'Voldoe aan de technische eisen van Google' };
  const P = [1, 2, 3].map(id => ({ id, point: NAMES[id], count: 5, systems: [], said: [], links: [GOOGLE] }));
  const item = n => [n + '. **Zorg dat Google je pagina kan indexeren**',
    VARIANT[n] || 'Een pagina verschijnt alleen als bron in AI Overviews wanneer Google haar heeft geïndexeerd en een tekstfragment kan tonen. Er zijn daarvoor geen extra technische eisen.',
    'Passage: "a page must be indexed and eligible to be shown in Google Search with a snippet"', 'Bron: [g](' + GOOGLE + ')'].join('\n');
  const g = Object.assign(L.parseWritten(['## V?', 'Intro.', item(1), '', item(2), '', item(3)].join('\n')), { by: 'Gemini' });
  const e = Object.assign(L.parseWritten(item(3)), { by: 'Extern' });
  const ctx = { pages: [{ url: GOOGLE, text: PAGE }], points: P, question: Q, language: 'nl', checked: 5 };
  const r = L.check([g, e], Object.assign({}, ctx, { judged: { '3|Zorg dat Google je pagina kan indexeren': false } }));
  assert.deepEqual(r.items.find(i => i.id === 3).reasons, ['off_point']);
  // Changed 2026-12-25 (later): when both writers' items are about another point, no listed page covers this one, so it
  // is "no official source". A wrong off_point verdict is prevented by the judge having to name the other point (#889).
  assert.deepEqual(r.no_official, [3], 'both writers off the point: no official source');
  assert.deepEqual(r.core_missing, []);
});

// Owner 2026-12-25: after a new analysis (7 points instead of 10) the pool still held items written for the old 10, so
// items for points 8 and 9 showed up and numbers were mixed. Only points of the analysis count.
test('items for points that are not in the analysis do not count', () => {
  const P = [{ id: 1, point: 'Zorg dat de pagina geïndexeerd is', count: 3, systems: [], said: [], links: [GOOGLE] }];
  const item = n => [n + '. **Zorg dat Google je pagina kan indexeren**',
    'Een pagina verschijnt alleen als bron in AI Overviews wanneer Google haar heeft geïndexeerd en een tekstfragment kan tonen. Er zijn daarvoor geen extra technische eisen.',
    'Passage: "a page must be indexed and eligible to be shown in Google Search with a snippet"', 'Bron: [g](' + GOOGLE + ')'].join('\n');
  const r = L.check([L.parseWritten(['## V?', 'Intro.', item(1), '', item(8), '', item(9)].join('\n'))], { pages: [{ url: GOOGLE, text: PAGE }], points: P, question: Q, language: 'nl', checked: 3 });
  assert.deepEqual(r.items.map(i => i.id), [1]);
});

// Owner 2026-12-25: "als iets niet klopt moet het systeem werken". What was done by hand goes into the lab: headings in
// the imperative and no filler are rules of the prompt; a core point without an official source gets an own-experience
// proposal (no source, no numbers), and the section is put together in point order with the numbers right.
test('prompt rules for the imperative and no filler; own-experience prompt; the section in point order', () => {
  const P = [{ id: 1, point: 'Crea contenido útil', count: 5, systems: [], said: [], links: [GOOGLE] }, { id: 4, point: 'Gestiona la autoridad de la marca en fuentes externas', count: 5, systems: [], said: [{ excerpt: 'presencia de la marca en directorios y medios' }], links: [] }];
  const w = L.writePrompt({ question: '¿Qué hace un consultor GEO?', language: 'es', points: P, checked: 5 });
  // A question about what something is or does: headings name the step, no instruction (owner 2026-12-27).
  assert.doesNotMatch(w, /starts with a verb/); assert.match(w, /name the step, factor or fact the item explains/); assert.match(w, /no filler/i);
  const d = L.writePrompt({ question: '¿Cómo puedo aparecer en ChatGPT?', language: 'es', points: P, checked: 5 });
  assert.match(d, /imperative/); assert.match(d, /starts with a verb/);
  const own = L.ownPrompt({ question: '¿Qué hace un consultor GEO?', language: 'es', points: P, ids: [4] });
  assert.match(own, /Spanish/); assert.match(own, /^4\. Gestiona la autoridad de la marca/m);
  assert.match(own, /no source/i); assert.match(own, /no numbers/i); assert.doesNotMatch(own, /^1\. Crea contenido/m);
  assert.deepEqual(L.ownOf('4. **Unifica tu marca fuera de tu web**\nRevisamos los directorios. Corregimos lo que no encaja.\nFuente: [x](https://x.com)'), [{ id: 4, heading: 'Unifica tu marca fuera de tu web', text: 'Revisamos los directorios. Corregimos lo que no encaja.' }], 'a source line is dropped');
  const md = L.compose({ head: '## V?\n\nIntro.', blocks: [{ id: 1, md: '9. **Crea contenido útil**\n   Texto.\n   Fuente: [g](' + GOOGLE + ')' }, { id: 5, md: '3. **Usa datos**\n   Texto.' }] }, [{ id: 4, heading: 'Unifica tu marca', text: 'Revisamos. Corregimos.' }]);
  assert.equal(md, '## V?\n\nIntro.\n\n1. **Crea contenido útil**\n   Texto.\n   Fuente: [g](' + GOOGLE + ')\n2. **Unifica tu marca**\n   Revisamos. Corregimos.\n3. **Usa datos**\n   Texto.');
});

// Owner 2026-12-25: "ik was blij Klaar groen te zien en dan is het nog niet goed". Green has to mean good:
// 1. Spanish infinitive headings become the imperative and filler at the start of a sentence goes (form only).
// 2. Two approved items that say the same: the best stays, the other point is covered by it.
// 3. The judge sees the item's text and Passage, and a sentence that says more than the source is dropped (or the item,
//    when too little is left).
test('green means good: style, duplicates, sentences that say more than the source', () => {
  const t = (h, s) => L.tidyItem({ heading: h, sentences: s.map(x => ({ text: x })) }, 'es');
  assert.equal(t('Monitorizar la visibilidad en Search Console', []).heading, 'Monitoriza la visibilidad en Search Console');
  assert.equal(t('Cumplir los requisitos técnicos', []).heading, 'Cumple los requisitos técnicos');
  assert.equal(t('Medir el tráfico', []).heading, 'Mide el tráfico');
  assert.equal(t('Mantener la web rápida', []).heading, 'Mantén la web rápida');
  assert.equal(t('Crea contenido', []).heading, 'Crea contenido', 'already the imperative');
  assert.deepEqual(t('Crea contenido', ['Asimismo, es necesario mantener los datos.', 'Adicionalmente conviene revisar.']).sentences.map(x => x.text), ['Es necesario mantener los datos.', 'Conviene revisar.']);
  assert.equal(L.tidyItem({ heading: 'Maken van content', sentences: [] }, 'nl').heading, 'Maken van content', 'Dutch is left as is');

  const P = [{ id: 1, point: 'Zorg dat de pagina geïndexeerd is', count: 5, systems: [], said: [], links: [GOOGLE] },
    { id: 2, point: 'Laat Google de pagina indexeren', count: 5, systems: [], said: [], links: [GOOGLE] }];
  const item = (n, extra) => [n + '. **Zorg dat Google je pagina kan indexeren**',
    'Een pagina verschijnt alleen als bron in AI Overviews wanneer Google haar heeft geïndexeerd en een tekstfragment kan tonen. Er zijn daarvoor geen extra technische eisen.' + (extra || ''),
    'Passage: "a page must be indexed and eligible to be shown in Google Search with a snippet"', 'Bron: [g](' + GOOGLE + ')'].join('\n');
  const ctx = { pages: [{ url: GOOGLE, text: PAGE }], points: P, question: Q, language: 'nl', checked: 5 };
  const r = L.check([L.parseWritten(['## V?', 'Intro.', item(1), '', item(2)].join('\n'))], ctx);
  assert.deepEqual(r.items.map(i => [i.id, i.kept, i.reasons, i.covered_by || 0]), [[1, true, [], 0], [2, false, ['duplicate'], 1]]);
  assert.deepEqual(r.duplicates, [[2, 1]]);
  assert.equal(r.section.items.length, 1, 'said once');
  assert.deepEqual(r.core_missing, [], 'a duplicate point is covered');

  const one = L.check([L.parseWritten(['## V?', 'Intro.', item(1, ' Dit verbetert ook je ranking in alle zoekmachines.')].join('\n'))], { pages: ctx.pages, points: [P[0]], question: Q, language: 'nl', checked: 5 });
  const jp = L.judgePrompt({ points: [P[0]], result: one, language: 'nl' });
  assert.match(jp, /ITEM: \(H\) Zorg dat Google je pagina kan indexeren — \(1\) Een pagina verschijnt/);
  assert.match(jp, /PASSAGE: "a page must be indexed/);
  assert.match(jp, /unsupported/);
  const j = L.judgeAll('{"answers":[{"id":1,"about_point":true,"unsupported":[3]}]}', [1]);
  assert.deepEqual(j, { off: [], drop: { 1: [3] }, same: {} });
  // The judge also says when an item repeats another (the owner's points 2 and 3, both about Search Console).
  assert.deepEqual(L.judgeAll('{"answers":[{"id":1,"about_point":true},{"id":2,"about_point":true,"same_as":1}]}', [1, 2]).same, { 2: 1 });
  const P2 = [P[0], { id: 2, point: 'Meet je zichtbaarheid', count: 5, systems: [], said: [], links: [GOOGLE] }];
  const two = ['## V?', 'Intro.', item(1), '', '2. **Laat Google je pagina indexeren**', VARIANT[2], 'Passage: "a page must be indexed and eligible to be shown in Google Search with a snippet"', 'Bron: [g](' + GOOGLE + ')'].join('\n');
  const plain = L.check([L.parseWritten(two)], { pages: ctx.pages, points: P2, question: Q, language: 'nl', checked: 5 });
  assert.deepEqual(plain.items.map(i => i.kept), [true, true], 'words alone do not see it');
  const same = L.check([L.parseWritten(two)], { pages: ctx.pages, points: P2, question: Q, language: 'nl', checked: 5, judged: L.judgedKeys(plain, [], {}, {}, { 2: 1 }) });
  assert.deepEqual(same.items.map(i => [i.id, i.kept, i.covered_by || 0]), [[1, true, 0], [2, false, 1]]);
  const fixed = L.check([L.parseWritten(['## V?', 'Intro.', item(1, ' Dit verbetert ook je ranking in alle zoekmachines.')].join('\n'))], { pages: ctx.pages, points: [P[0]], question: Q, language: 'nl', checked: 5, judged: L.judgedKeys(one, [], {}, j.drop) });
  assert.ok(fixed.items[0].kept);
  assert.doesNotMatch(fixed.markdown, /alle zoekmachines/);
});

// Owner 2026-12-25: 9 of 10, point 3 open; ChatGPT wrote NOT CONFIRMED twice "zonder iets te doen" and proposed a better
// prompt. (1) A point that says the same as an approved point is covered by it. (2) SOURCE UNAVAILABLE (a page could not
// be opened) is not "no official source". (3) The better parts of that prompt. (4) The judge also checks the heading.
test('covered points, SOURCE UNAVAILABLE, prompt v2, the heading in the judge', () => {
  const P = [{ id: 1, point: 'Zorg dat de pagina geïndexeerd is', count: 5, systems: [], said: [], links: [GOOGLE] },
    { id: 2, point: 'Zorg dat de pagina geïndexeerd wordt', count: 5, systems: [], said: [], links: [GOOGLE] },
    { id: 3, point: 'Voeg afbeeldingen en video toe', count: 1, systems: [], said: [], links: [GOOGLE] }];
  const item = ['1. **Zorg dat Google je pagina kan indexeren**',
    'Een pagina verschijnt alleen als bron in AI Overviews wanneer Google haar heeft geïndexeerd en een tekstfragment kan tonen. Er zijn daarvoor geen extra technische eisen.',
    'Passage: "a page must be indexed and eligible to be shown in Google Search with a snippet"', 'Bron: [g](' + GOOGLE + ')'].join('\n');
  const ctx = { pages: [{ url: GOOGLE, text: PAGE }], points: P, question: Q, language: 'nl', checked: 5 };
  const g = Object.assign(L.parseWritten(['## V?', 'Intro.', item, '', '2. NOT CONFIRMED'].join('\n')), { by: 'Gemini' });
  const r = L.check([g], ctx);
  assert.deepEqual(r.items.find(i => i.id === 2) && [r.items.find(i => i.id === 2).covered_by], [1], 'point 2 says the same as approved point 1');
  assert.deepEqual(r.core_missing, []);
  assert.equal(L.repairPrompt({ question: Q, language: 'nl', points: P, checked: 5, result: r }).includes('2. Zorg dat de pagina geïndexeerd wordt'), false, 'a covered point is not sent back');

  const u = L.parseWritten(['1. SOURCE UNAVAILABLE', '', '3. NOT CONFIRMED'].join('\n'));
  assert.deepEqual([u.unavailable, u.missing], [[1], [3]]);
  const P4 = [P[0], { id: 4, point: 'Bouw merkautoriteit op', count: 5, systems: [], said: [], links: [GOOGLE] }];
  const nc = L.check([Object.assign(L.parseWritten('## V?\nIntro.\n' + item + '\n\n4. NOT CONFIRMED'), { by: 'Gemini' }), Object.assign(L.parseWritten('4. SOURCE UNAVAILABLE'), { by: 'Extern' })], Object.assign({}, ctx, { points: P4 }));
  assert.deepEqual([nc.no_official, nc.core_missing], [[], [4]], 'the external AI could not open the page: not tried');

  const w = L.writePrompt({ question: Q, language: 'es', points: P, checked: 5 });
  assert.match(w, /research input, not evidence/);
  assert.match(w, /leave the unsupported details out/);
  assert.match(w, /SOURCE UNAVAILABLE/);
  assert.match(w, /8 to 25 words/);
  assert.match(w, /other words or another grammatical form/);
  assert.match(w, /Before you answer, check every item/);

  const jp = L.judgePrompt({ points: [P[0]], result: L.check([g], Object.assign({}, ctx, { points: [P[0]] })), language: 'nl' });
  assert.match(jp, /\(H\) Zorg dat Google je pagina kan indexeren/);
  const j = L.judgeAll('{"answers":[{"id":1,"about_point":true,"unsupported":["H"]}]}', [1]);
  assert.deepEqual(j.drop, { 1: [0] }, 'the heading is sentence 0');
  const bad = L.check([g], Object.assign({}, ctx, { points: [P[0]], judged: L.judgedKeys(L.check([g], Object.assign({}, ctx, { points: [P[0]] })), [], {}, j.drop) }));
  assert.deepEqual(bad.items.map(i => [i.kept, i.reasons]), [[false, ['heading_overclaim']]]);
});

// Owner 2026-12-25: "hoe kan het dat twee punten over hetzelfde gaan, dat moet het systeem toch oplossen". The analysis
// asks for distinct points, and points that still say the same are merged (systems, excerpts and pages together).
test('the analysis merges points that say the same', () => {
  const { observations } = L.observationsOf(TEXTS, Q);
  const proposed = { points: [
    { point: 'Zorg dat de pagina geïndexeerd is', sources: [{ engine: 'google', excerpt: 'Zorg dat je pagina geïndexeerd is' }] },
    { point: 'Zorg dat je pagina geïndexeerd wordt', sources: [{ engine: 'perplexity', excerpt: 'Je pagina moet geïndexeerd zijn.' }] }] };
  const pts = L.pointsOf(proposed, observations, []);
  assert.equal(pts.length, 1);
  assert.equal(pts[0].count, 2);
  assert.deepEqual(pts[0].said.map(s => s.system).sort(), ['Google AI Overviews / Gemini', 'Perplexity']);
  assert.match(L.pointsPrompt(Q, 'nl', observations), /distinct topic/);
});

// Owner 2026-12-25, ChatGPT's repair: item 7 was rejected as overclaim because its second sentence (structured data are
// not required) is on the page but not in the 20-word Passage; the judge may only flag promises, generalisations beyond
// Google and contradictions. Point 2 was off_point for both writers: no official page covers it, so it is "no official
// source" and does not block Klaar.
test('the judge flags promises, generalisations and contradictions only; off_point by both writers is no official source', () => {
  const jp = L.judgePrompt({ points: [{ id: 1, point: 'x' }], result: { items: [{ id: 1, kept: true, heading: 'h', texts: ['a.'] }], section: { items: [] } }, language: 'es' });
  assert.match(jp, /promises a result, generalises beyond Google or contradicts/);
  assert.match(jp, /not because a detail is missing from the PASSAGE/);
  const P = [{ id: 1, point: 'Zorg dat de pagina geïndexeerd is', count: 5, systems: [], said: [], links: [GOOGLE] },
    { id: 2, point: 'Audit concurrenten in AI-antwoorden', count: 5, systems: [], said: [], links: [GOOGLE] }];
  const item = n => [n + '. **Zorg dat Google je pagina kan indexeren**',
    'Een pagina verschijnt alleen als bron in AI Overviews wanneer Google haar heeft geïndexeerd en een tekstfragment kan tonen. Er zijn daarvoor geen extra technische eisen.',
    'Passage: "a page must be indexed and eligible to be shown in Google Search with a snippet"', 'Bron: [g](' + GOOGLE + ')'].join('\n');
  const g = Object.assign(L.parseWritten(['## V?', 'Intro.', item(1), '', '2. **Meet je zichtbaarheid**', VARIANT[3], 'Passage: "a page must be indexed and eligible to be shown in Google Search with a snippet"', 'Bron: [g](' + GOOGLE + ')'].join('\n')), { by: 'Gemini' });
  const e = Object.assign(L.parseWritten(['2. **Controleer je vindbaarheid**', VARIANT[2], 'Passage: "a page must be indexed and eligible to be shown in Google Search with a snippet"', 'Bron: [g](' + GOOGLE + ')'].join('\n')), { by: 'Extern herstel 1' });
  const ctx = { pages: [{ url: GOOGLE, text: PAGE }], points: P, question: Q, language: 'nl', checked: 5 };
  const r = L.check([g, e], Object.assign({}, ctx, { judged: { '2|Meet je zichtbaarheid': false, '2|Controleer je vindbaarheid': false } }));
  assert.deepEqual(r.items.find(i => i.id === 2).reasons, ['off_point']);
  assert.deepEqual([r.no_official, r.core_missing, r.ready], [[2], [], false], 'not ready: fewer than 3 items, but point 2 no longer blocks');
});

// Owner 2026-12-25 (final section): items 2 and 5 (both Search Console) and 1 and 8 (both unique content) were both
// approved: each was judged in its own round and never compared with the other. One prompt lists every approved item and
// asks which say the same; its answer is parsed into groups.
test('one prompt compares every approved item; groups of items that say the same', () => {
  const r = { items: [{ id: 1, kept: true, heading: 'Crea contenido único', texts: ['a.'] }, { id: 2, kept: true, heading: 'Mide en Search Console', texts: ['b.'] },
    { id: 5, kept: true, heading: 'Analiza el rendimiento en Search Console', texts: ['c.'] }, { id: 8, kept: true, heading: 'Publica contenido no genérico', texts: ['d.'] }, { id: 9, kept: false, heading: 'x' }], section: { items: [] } };
  const p = L.dedupePrompt({ result: r, language: 'es' });
  assert.match(p, /^1\. Crea contenido único — a\.$/m); assert.match(p, /^5\. Analiza el rendimiento en Search Console — c\.$/m);
  assert.doesNotMatch(p, /^9\./m, 'only approved items');
  assert.deepEqual(L.dedupeOf('{"groups":[[2,5],[1,8],[3]]}', [1, 2, 5, 8]), [[2, 5], [1, 8]], 'groups of two or more, approved items only');
  assert.deepEqual(L.dedupeOf('x', [1]), []);
  assert.equal(L.dedupePrompt({ result: { items: [r.items[0]] }, language: 'es' }), '', 'one item: nothing to compare');
  const k = L.judgedKeys(r, [], L.judgedKeys(r, [], {}, { 5: [3] }), {}, { 5: 2 });
  assert.deepEqual(k['5|Analiza el rendimiento en Search Console'], { drop: [3], same: 2 }, 'a later verdict keeps the earlier one');
});

// Owner 2026-12-25: "je hebt het probleem ik-schrijven niet zelf gezien". The lab wrote "El consultor debe…" on the
// owner's own service page. The first person of the consultant is the default; what Google says stays Google's; the
// own practice is never presented as a Google fact. 'general' keeps the neutral voice.
test('voice: first person by default, Google attributed, general on request', () => {
  const P = [{ id: 1, point: 'Mide en Search Console', count: 5, systems: [], said: [], links: [GOOGLE] }];
  const i = L.writePrompt({ question: '¿Qué hace un consultor GEO?', language: 'es', points: P, checked: 5 });
  assert.match(i, /first person singular of the consultant who publishes the page/);
  assert.match(i, /"reviso", "compruebo", "en mis auditorías"/);
  assert.match(i, /Google indica que/);
  assert.match(i, /never present your own practice as something Google says/i);
  const g = L.writePrompt({ question: '¿Qué hace un consultor GEO?', language: 'es', points: P, checked: 5, voice: 'general' });
  assert.doesNotMatch(g, /first person singular/); assert.match(g, /neutral/);
  assert.match(L.writePrompt({ question: 'Wat doet een GEO-consultant?', language: 'nl', points: P, checked: 5 }), /"ik controleer", "in mijn audits"/);
  const r = L.repairPrompt({ question: 'q', language: 'es', points: P, checked: 5, result: { items: [] } });
  assert.match(r, /first person singular/, 'the repair prompt keeps the voice');
  assert.match(L.ownPrompt({ question: 'q', language: 'es', points: P, ids: [1] }), /"En mis auditorías…", "Reviso…"/);
});

// Owner 2026-12-26: ten points, all NOT CONFIRMED, after all answers were gathered by hand. The official pages among the
// sources are counted first, for free, so the owner knows before pasting the other AI systems.
test('sourceStats: official pages among the sources, once each, tracking removed', () => {
  const { observations } = L.observationsOf(TEXTS, Q);
  assert.deepEqual(L.sourceStats(observations), { answers: 3, sources: 3, official: 1, other: 2, official_hosts: ['developers.google.com'] });
  const tools = L.observationsOf({ chatgpt: answer('Gebruik een tool die je zichtbaarheid in AI-antwoorden meet.', [BLOG, RANKER]) }, Q).observations;
  assert.deepEqual(L.sourceStats(tools), { answers: 1, sources: 2, official: 0, other: 2, official_hosts: [] });
  assert.deepEqual(L.sourceStats([]), { answers: 0, sources: 0, official: 0, other: 0, official_hosts: [] });
});

// Owner 2026-12-27 ("dus maak dat sterker, los de problemen op"): own facts, competitors per business, no meta-language.
test('own facts: one per line, real lines only; an own page; every point may rest on one', () => {
  assert.deepEqual(L.factsOf('- Return trip €339 incl. 5 hours waiting\n• 1. Drop-off at Binnenpad Giethoorn\n2) pick-up at Schiphol arrivals\nx\n- Return trip €339 incl. 5 hours waiting'),
    ['Return trip €339 incl. 5 hours waiting', '1. Drop-off at Binnenpad Giethoorn', 'pick-up at Schiphol arrivals']);
  assert.equal(L.ownPage([]), null);
  assert.deepEqual(L.ownPage(['Return trip €339']), { url: L.OWN_URL, text: 'OWN FACTS. Return trip €339.' });
  const pts = L.withOwn([{ id: 1, point: 'p', links: [GOOGLE], kinds: { [GOOGLE]: 'official' } }], ['f is a fact of ours']);
  assert.deepEqual(pts[0].links, [GOOGLE, L.OWN_URL]); assert.equal(pts[0].kinds[L.OWN_URL], 'own');
  assert.deepEqual(L.withOwn(pts, []), pts, 'no facts: unchanged');
  assert.deepEqual(L.withOwn(pts, ['f is a fact of ours'])[0].links, [GOOGLE, L.OWN_URL], 'never twice');
});

test('the prompt: own facts block, no page block for them, the competitor rule names the business', () => {
  const points = L.withOwn([{ id: 1, point: 'Zorg dat de pagina geïndexeerd is', count: 2, systems: ['Google'], said: [], links: [GOOGLE] }], ['Ik controleer de indexering van elke pagina in Search Console.']);
  const pr = L.writePrompt({ question: Q + '?', language: 'nl', points, checked: 2, pages: [{ url: GOOGLE, text: 'x' }, L.ownPage(['Ik controleer de indexering van elke pagina in Search Console.'])], facts: ['Ik controleer de indexering van elke pagina in Search Console.'], business: L.businessOf('roofing') });
  assert.match(pr, /OWN FACTS \(https:\/\/own\.facts\/\)\n- Ik controleer de indexering/);
  assert.match(pr, /Bron line is \[own facts\]\(https:\/\/own\.facts\/\)/);
  assert.match(pr, /12\. Never name a company, agency, tool or product that sells what this business sells \(Perfect Roofing Team: a roofing contractor/);
  assert.match(pr, /Never write that "the page"/);
  assert.match(pr, /PAGE https:\/\/developers/); assert.doesNotMatch(pr, /PAGE https:\/\/own\.facts/);
  assert.doesNotMatch(L.writePrompt({ question: Q + '?', language: 'nl', points, checked: 2 }), /OWN FACTS/, 'no facts: no block');
  assert.equal(L.businessOf('other', 'Kapsalon in Utrecht'), 'Kapsalon in Utrecht');
  assert.equal(L.businessOf('nope', ''), L.BUSINESSES.contentscale);
  assert.match(L.judgePrompt({ points, result: { items: [{ id: 1, kept: true, heading: 'Zorg voor indexering', texts: ['Zin een.', 'Zin twee.'] }] }, language: 'nl', business: 'Kapsalon in Utrecht' }), /names a company, agency, tool or product that sells what this business sells: Kapsalon in Utrecht/);
  assert.match(L.ownPrompt({ question: 'q', language: 'nl', points, ids: [1], facts: ['Ik werk alleen in Utrecht.'] }), /OWN FACTS[\s\S]*- Ik werk alleen in Utrecht\.[\s\S]*other than in the OWN FACTS/);
});

test('competitors: never a link, ranking or not; the classification keeps only cited hosts; bad JSON fails strict', () => {
  const { observations } = L.observationsOf(TEXTS, Q);
  assert.deepEqual(L.citedHosts(observations), ['seo-blog.example', 'ranking-agency.example']);
  const proposed = { points: [{ point: 'Zorg dat de pagina geïndexeerd is', sources: [{ engine: 'google', excerpt: 'Zorg dat je pagina geïndexeerd is' }, { engine: 'perplexity', excerpt: 'Je pagina moet geïndexeerd zijn.' }] }] };
  assert.deepEqual(L.pointsOf(proposed, observations, [])[0].links, [GOOGLE, BLOG, RANKER], 'nothing known: all');
  const p = L.pointsOf(proposed, observations, [], { competitors: ['seo-blog.example'] })[0];
  assert.deepEqual(p.links, [GOOGLE, RANKER]); assert.deepEqual(p.kinds, { [GOOGLE]: 'official', [RANKER]: 'neutral' });
  const c = L.classifyOf('Sure: {"competitors":["seo-blog.example","www.other.example","SEO-BLOG.example"],"brand":"Content at Scale","better_question":"hoe meet ik AI-zichtbaarheid?","followups":["welke tools?","nope","hoe vaak meet ik dat?"]}', ['seo-blog.example']);
  assert.deepEqual(c, { ok: true, fits: true, competitors: ['seo-blog.example', 'seo-blog.example'], brand: 'Content at Scale', better_question: 'hoe meet ik AI-zichtbaarheid?', followups: ['welke tools?', 'hoe vaak meet ik dat?'], questions: [] });
  assert.equal(L.classifyOf('no json', []).ok, false);
  assert.match(L.classifyPrompt({ question: 'q?', business: 'B', hosts: ['a.example'], language: 'es' }), /in Spanish/);
});

test('the check: an item on an own fact is kept without a link; a passage that is no fact is not; meta-language goes', () => {
  const FACT = 'The return trip costs €339 including five hours of waiting in Giethoorn.';
  const pages = [L.ownPage([FACT]), { url: GOOGLE, text: 'To be eligible to be shown as a supporting link in AI Overviews, a page must be indexed and eligible to be shown in Google Search with a snippet. There are no additional technical requirements.' }];
  const points = L.withOwn([{ id: 1, point: 'Book a return trip with waiting time', count: 3, systems: [], said: [], links: [] }, { id: 2, point: 'Make sure the page is indexed', count: 3, systems: [], said: [], links: [GOOGLE] }], [FACT]);
  const item = (n, h, t, pass, url) => n + '. **' + h + '**\n' + t + '\nPassage: "' + pass + '"\nSource: [x](' + url + ')\n';
  const run = txt => L.check([Object.assign(L.parseWritten('## How much is a taxi from Amsterdam to Giethoorn?\nA fixed trip is simplest.\n\n' + txt), { by: 'Gemini' })], { pages, points, question: 'How much is a taxi from Amsterdam to Giethoorn?', language: 'en', checked: 3 });
  const ok = run(item(1, 'Choose the return trip with waiting time', 'The return trip costs €339 and includes five hours of waiting in Giethoorn. That waiting time is part of the price of the return trip.', FACT, L.OWN_URL));
  assert.equal(ok.items[0].kept, true); assert.equal(ok.items[0].own, true);
  assert.doesNotMatch(ok.markdown, /own\.facts|Source/);
  const bad = run(item(1, 'Choose the return trip with waiting time', 'The return trip costs €339 and includes five hours of waiting in Giethoorn. That waiting time is part of the price.', 'The return trip costs €300 including waiting in Giethoorn.', L.OWN_URL));
  assert.deepEqual(bad.items[0].reasons, ['own_fact'], 'a price that is no own fact');
  const meta = run(item(2, 'Make sure Google can index the page', 'The page says a page must be indexed and eligible for a snippet. Google lists no extra technical requirements for this.', 'a page must be indexed and eligible to be shown in Google Search with a snippet', GOOGLE));
  assert.deepEqual(meta.items[0].reasons, ['meta']);
  assert.ok(L.META.test('Volgens de pagina is dat genoeg.') && L.META.test('Según la página es suficiente.') && !L.META.test('A page must be indexed.'));
});

test('tool questions: half the cited pages of competitors; no tool words in a better question', () => {
  const obs = [{ source_urls: [GOOGLE, BLOG] }, { source_urls: [RANKER, 'https://www.seo-blog.example/x'] }];
  assert.deepEqual(L.rivalShare(obs, ['seo-blog.example']), { sources: 4, rivals: 2, usable: 2, rival_hosts: ['seo-blog.example'], tool_heavy: false }, 'two usable pages left: no tool question');
  assert.equal(L.rivalShare([{ source_urls: [BLOG, 'https://www.seo-blog.example/x', GOOGLE] }], ['seo-blog.example']).tool_heavy, true, 'one usable page left');
  assert.equal(L.rivalShare([{ source_urls: [BLOG, 'https://www.seo-blog.example/x', GOOGLE] }], ['seo-blog.example'], { facts: ['an own fact of ours'] }).tool_heavy, false, 'own facts are a source');
  assert.equal(L.rivalShare(obs, []).tool_heavy, false);
  assert.equal(L.rivalShare([{ source_urls: [GOOGLE] }], ['developers.google.com']).rivals, 0, 'official is never a competitor');
  for (const q of ['welke tool is het beste?', 'beste software voor SEO?', 'Ahrefs vs Semrush?', 'cómo hago tracking de mis citas?', 'welk alternatief voor X?', '¿cuál es la mejor herramienta?']) assert.ok(L.TOOLISH.test(q), q);
  for (const q of ['hoe zorg ik dat AI mijn website als bron noemt?', 'waarom citeert ChatGPT mijn pagina niet?', '¿cómo consigo que la IA cite mi web?']) assert.ok(!L.TOOLISH.test(q), q);
  const c = L.classifyOf('{"competitors":[],"questions":["welke tool is het beste?","hoe zorg ik dat AI mijn website noemt?","kort?"]}', []);
  assert.deepEqual(c.questions, ['hoe zorg ik dat AI mijn website noemt?']);
  assert.match(L.classifyPrompt({ question: 'q?', business: 'B', hosts: [], language: 'nl' }), /- questions: three questions on the same topic, in Dutch, whose answers explain how to do it or why/);
});

test('own facts: a line with a gap still to fill is no fact', () => {
  assert.deepEqual(L.factsOf('Voorbeeld (vul in, of wis):\nEen optimalisatie kost vanaf €[prijs] per pagina.\nIk werk voor <klant> sinds 2020.\nResults since … are good.\nXXX clients served so far here\nIk meet citaties per AI-systeem, vóór en na een aanpassing.'),
    ['Ik meet citaties per AI-systeem, vóór en na een aanpassing.'], 'the example heading and every line with a gap stay out');
});

test('sources and headings: neutral must be named, Google text versions, do or explain, one site, one step is one point', () => {
  assert.equal(L.canonical('https://developers.google.com/search/docs/fundamentals/gen-ai-attribution-factuality.md.txt'), 'https://developers.google.com/search/docs/fundamentals/gen-ai-attribution-factuality');
  assert.equal(L.canonical('https://example.org/readme.md'), 'https://example.org/readme.md', 'only Google pages');
  const c = L.classifyOf('{"neutral":["arxiv.org","WWW.SEROUNDTABLE.COM"],"competitors":[]}', ['thestacc.com', 'arxiv.org', 'seroundtable.com', 'unknown.example']);
  assert.deepEqual(c.competitors, ['thestacc.com', 'unknown.example'], 'a site that is not named neutral is a competitor (live: thestacc.com)');
  const cp = L.classifyPrompt({ question: 'q?', business: 'B', hosts: ['a.example'], language: 'en' });
  assert.match(cp, /A site whose trade you cannot tell from its name is no neutral site/); assert.match(cp, /even when it writes guides/);
  for (const q of ['How do I get my website cited in AI answers?', 'hoe optimaliseer ik voor AI Overviews?', '¿Cómo puedo aparecer en ChatGPT?', 'How to get cited by Perplexity?']) assert.equal(L.isDoQuestion(q), true, q);
  for (const q of ['How do large language models select websites to cite?', 'Hoe werkt AI Overviews?', '¿Qué hace un consultor GEO?']) assert.equal(L.isDoQuestion(q), false, q);
  assert.deepEqual(L.oneSite([{ links: ['https://a.com/1'] }, { links: ['https://a.com/2', L.OWN_URL] }, { links: ['https://b.com'] }, { links: [] }]), { host: 'a.com', points: 2, sourced: 3 });
  assert.equal(L.oneSite([{ links: ['https://a.com/1'] }, { links: ['https://b.com'] }]), null, 'half is not most');
  assert.equal(L.oneSite([{ links: ['https://a.com/1', 'https://c.com'] }, { links: ['https://a.com/2', 'https://d.com'] }, { links: ['https://b.com'] }]), null, 'other sites too');
  assert.match(L.pointsPrompt('q', 'en', []), /describe the same step of a process/);
  const w = L.writePrompt({ question: 'q?', language: 'en', points: [{ id: 1, point: 'p', count: 1, systems: [], said: [], links: [L.OWN_URL] }], checked: 1, facts: ['A fact of our own here.'] });
  assert.match(w, /the section uses at least one of them/); assert.match(w, /never claim your own practice beyond the facts/);
});

test('forums and social posts are no source (owner 2026-12-27, after r/localseo carried all points)', () => {
  for (const u of ['https://www.reddit.com/r/localseo/comments/1', 'https://quora.com/q', 'https://www.linkedin.com/posts/x', 'https://youtu.be/x', 'https://forum.example.com/t/1', 'https://community.example.org/x']) assert.equal(L.isForum(u), true, u);
  for (const u of [GOOGLE, 'https://seroundtable.com/x', 'https://arxiv.org/abs/1', 'https://en.wikipedia.org/wiki/X']) assert.equal(L.isForum(u), false, u);
  const obs = [{ engine: 'google', source_urls: [GOOGLE, 'https://www.reddit.com/r/localseo/comments/1'] }];
  assert.deepEqual(L.citedHosts(obs), [], 'a forum is not even classified');
  assert.deepEqual(L.rivalShare([{ source_urls: ['https://www.reddit.com/r/a', 'https://www.reddit.com/r/b', BLOG] }], ['seo-blog.example']), { sources: 3, rivals: 1, usable: 0, rival_hosts: ['seo-blog.example'], tool_heavy: false }, 'forums are no usable page; under half from competitors');
  const proposed = { points: [{ point: 'Zorg dat de pagina geïndexeerd is', sources: [{ engine: 'google', excerpt: 'Zorg dat je pagina geïndexeerd is' }] }] };
  const { observations } = L.observationsOf({ google_aio: 'Zorg dat je pagina geïndexeerd is.\n\nSources:\n' + GOOGLE + '\nhttps://www.reddit.com/r/localseo/comments/1' }, Q);
  assert.deepEqual(L.pointsOf(proposed, observations, [], { competitors: [] })[0].links, [GOOGLE], 'never a link to a forum');
});

test('documents are never a link; neutral is decided by trade (live 2026-12-27)', () => {
  const PDF = 'https://s3.wp.wsu.edu/uploads/sites/2070/2020/12/10-WSU-Conflict-Resolution-Techniques.pdf';
  for (const u of [PDF, 'https://x.example/a.DOCX', 'https://x.example/b.pptx']) assert.equal(L.isDocument(u), true, u);
  for (const u of [GOOGLE, 'https://x.example/pdf-guide/', 'https://x.example/page.html']) assert.equal(L.isDocument(u), false, u);
  const proposed = { points: [{ point: 'Zorg dat de pagina geïndexeerd is', sources: [{ engine: 'google', excerpt: 'Zorg dat je pagina geïndexeerd is' }] }] };
  const { observations } = L.observationsOf({ google_aio: 'Zorg dat je pagina geïndexeerd is.\n\nSources:\n' + PDF + '\n' + GOOGLE }, Q);
  assert.deepEqual(L.pointsOf(proposed, observations, [], { competitors: [] })[0].links, [GOOGLE], 'a PDF cannot be read, so no link');
  assert.deepEqual(L.citedHosts(observations), [], 'a document is not even classified');
  const cp = L.classifyPrompt({ question: 'q?', business: 'B', hosts: ['psychologytoday.com'], language: 'nl' });
  assert.match(cp, /every site of another trade \(for an SEO business, a psychology magazine or a church is neutral/);
  assert.match(cp, /A site whose trade you cannot tell from its name is no neutral site/);
});

test('fits: false only when the business has nothing to do with the question', () => {
  assert.equal(L.classifyOf('{"fits":false,"neutral":[]}', []).fits, false);
  assert.equal(L.classifyOf('{"neutral":[]}', []).fits, true, 'not said: it fits');
  assert.match(L.classifyPrompt({ question: 'q?', business: 'B', hosts: [], language: 'nl' }), /- fits: false when this business has nothing to do with the question/);
});
