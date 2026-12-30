'use strict';
// Owner 2026-12-20 ("brief bekijken en problemen oplossen"), research-only Dutch brief "hoe moet ik AI Overview optimalisatie
// voor moderne SEO" (/ai-overview-optimalisatie-moderne-seo/). What was wrong, each reproduced here with the brief's own text:
//  1. The ready list section held 1 item where "Zo schrijf je het" asks for 8: only 5 pages were requested (every point
//     lists the same top links, so two per point gave the same pages), and Dutch sentences were checked against English pages.
//  2. "Source:" in English inside a Dutch list section.
//  3. The internal-links notice in English ("No website was given…") in a Dutch report, and the research-only note twice.
//  4. A FAQ answer left as a dangling fragment ("Koppel dit aan organisch verkeer en conversies.") after a sentence that
//     named a competitor was removed.
//  5. "Top 10 en ons plan": a ranking page whose summary our plan covers across two sections (Blunt Answers in one,
//     E-E-A-T in another) was "Ontbreekt nog in ons plan".
//  6. "Onderzochte feiten" listed the model's own summaries without any source as "Nog controleren".
const test = require('node:test'), assert = require('node:assert/strict');
const LS = require('../src/prewrite-list-section.cjs');
const RO = require('../src/prewrite-research-only.cjs');
const Q = require('../src/prewrite-quality.cjs');
const V = require('../src/prewrite-writer-view.cjs');

const LINKS = ['https://developers.google.com/search/docs/fundamentals/ai-optimization-guide', 'https://seranking.com/blog/how-to-optimize-for-ai-overviews/',
  'https://www.heibrink.example/blog/ai-optimalisatie', 'https://a.example/1', 'https://b.example/2', 'https://c.example/3', 'https://d.example/4', 'https://e.example/5']
  .map(url => ({ url, host: new URL(url).hostname }));

test('1a. every point lists the same links: the pages to read are spread over the points, up to the maximum', () => {
  const points = Array.from({ length: 7 }, (_, i) => ({ point: 'Point ' + i, links: LINKS }));
  const urls = LS.pagesToRead(points);
  assert.equal(urls.length, LINKS.length, 'all 8 different pages, not the same 2 seven times');
  assert.equal(new Set(urls).size, urls.length);
  // Each point still gets its own first link before any point gets a second one.
  const many = Array.from({ length: 7 }, (_, i) => ({ point: 'P' + i, links: [{ url: 'https://p' + i + '.example/a' }, { url: 'https://p' + i + '.example/b' }] }));
  assert.deepEqual(LS.pagesToRead(many).slice(0, 7), many.map(p => p.links[0].url));
  assert.ok(LS.pagesToRead(many).length <= LS.MAX_PAGES);
});

test('1b. a Dutch section from English pages: the passage stays in the page language, the sentence in Dutch', () => {
  const p = LS.prompt({ keyword: 'AI Overview optimalisatie', language: 'nl', points: [{ point: 'Query fan-out' }], pages: [{ url: LINKS[0].url, text: 'Query fan-out issues multiple related searches.' }] });
  assert.match(p, /evidence.*in the page's own language.*never translated/i);
  assert.match(p, /sentences in language "nl"/i);
  // A Dutch sentence with an English evidence passage that is on the page is kept.
  const page = 'AI Mode and AI Overviews may use a query fan-out technique, issuing multiple related searches across subtopics and data sources to develop a response.';
  const out = LS.verify({ h2: 'Hoe optimaliseer ik voor AI Overviews?', items: [{ heading: 'Speel in op deelonderwerpen via query fan-out',
    sentences: [{ text: 'AI Overviews gebruiken query fan-out: ze zoeken tegelijk naar verwante deelonderwerpen en bronnen om een antwoord op te bouwen.', source_url: LINKS[0].url,
      evidence: 'issuing multiple related searches across subtopics and data sources' }] }] }, { pages: [{ url: LINKS[0].url, text: page }], points: [{ point: 'query fan-out' }], keyword: 'AI Overview optimalisatie' });
  assert.equal(out.items.length, 1, JSON.stringify(out.checked));
});

test('2. the list section says "Bron" in Dutch and "Fuente" in Spanish', () => {
  const section = { h2: 'Vraag?', items: [{ heading: 'Doe dit', text: 'Tekst.', sources: [{ site: 'developers.google.com', url: LINKS[0].url }] }] };
  assert.match(LS.markdown(section, 'nl'), /\n {3}Bron: \[developers\.google\.com\]/);
  assert.match(LS.markdown(section, 'es'), /\n {3}Fuente: /);
  assert.match(LS.markdown(section), /\n {3}Source: /, 'English stays the default');
  const v = V.build({ language: 'nl', keyword: 'x', list_section: { ...section, checked: { pages: 1, kept: 1, dropped: 0 } },
    ai_answer_merge: { checked: 1, engines: [{ engine: 'claude', label: 'Claude', checked: true }], points: [{ point: 'Doe dit goed', engines: ['claude'], sources: [{ engine: 'claude', excerpt: 'Doe dit goed' }] }] } }, { language: 'nl' });
  assert.match(v.ai.ready.markdown, /Bron: \[developers\.google\.com\]/, 'the brief\'s own list section in Dutch');
});

test('3a. research only: the internal-links notice is in the report language, also when the language is set later', () => {
  const b = { research_only: true, link_research: { internal: { reason: '' } }, content_decision: {} };
  RO.serpPlacement(b, 'nl');
  assert.equal(b.link_research.internal.reason, 'Er is geen website opgegeven, dus interne links zijn niet gezocht. Voeg ze zelf toe.');
  // A brief saved before the fix (English notice, Dutch report) is shown in Dutch.
  const old = { research_only: true, language: 'nl', link_research: { internal: { reason: 'No website was given, so internal links were not searched. Add them by hand.' } } };
  RO.localizeLinkNotice(old, 'nl');
  assert.match(old.link_research.internal.reason, /^Er is geen website opgegeven/);
});

test('4. a sentence that leans on a removed sentence goes with it; the answer keeps what stands on its own', () => {
  const brands = [{ name: 'Semrush', re: /semrush/i }];
  const brief = { paa_questions: [{ q: 'Hoe kan ik meten of mijn AI Overview-optimalisatie succesvol is?',
    a: 'Volg in Semrush welke zoekwoorden een AI Overview tonen. Koppel dit aan organisch verkeer en conversies. Search Console toont vertoningen en klikken van AI-functies samen met de gewone resultaten.' }] };
  Q.scrubCompetitorSentences(brief, brands);
  assert.equal(brief.paa_questions[0].a, 'Search Console toont vertoningen en klikken van AI-functies samen met de gewone resultaten.');
  const only = { paa_questions: [{ q: 'Hoe meet ik het?', a: 'Gebruik Semrush voor AI-zichtbaarheid. Koppel dit aan organisch verkeer en conversies.' }] };
  Q.scrubCompetitorSentences(only, brands);
  assert.equal(only.paa_questions[0].a, '', 'nothing that stands on its own is left: no answer, not a fragment');
});

const SECTIONS = [
  { h2: 'De strategie achter AI Overview-Optimalisatie', purpose: 'Schetst de overkoepelende strategie voor AI Overview-optimalisatie, met nadruk op het doel om als betrouwbare bron geciteerd te worden.', cover: ['Het primaire doel: geciteerd worden, niet alleen ranken', 'Waarom traditionele SEO de basis blijft', 'Het belang van autoriteit en betrouwbaarheid'] },
  { h2: 'Creëren van unieke, citeerbare content voor AI', purpose: 'Geeft praktische richtlijnen voor het schrijven van content die uniek, feitelijk en diepgaand is.', cover: ['Focus op klantvragen en onderwerpen, niet op losse zoekwoorden', "Directe antwoorden aan het begin van secties ('Blunt Answers')", "Gebruik van korte alinea's, opsommingen en tabellen voor scanbaarheid"] },
  { h2: 'E-E-A-T: bouwen aan expertise en betrouwbaarheid', purpose: 'Legt uit hoe E-E-A-T essentieel is voor AI-citatie.', cover: ['Auteursvermeldingen met aantoonbare expertise', 'Integreren van eigen praktijkervaring en casestudies'] },
  { h2: 'Technische fundamenten voor AI-Citatie', purpose: 'Beschrijft de essentiële technische SEO-vereisten.', cover: ['Indexeerbaarheid en crawlbaarheid', 'Gestructureerde data (Schema Markup)'] }];

test('5. a ranking page that our plan covers across two sections is in the plan; one about tools is not', () => {
  const brief = { language: 'nl', keyword: 'AI Overview optimalisatie', page_blueprint: SECTIONS, competitor_table: [
    { rank: 3, what_they_have: 'Een analyse van hoe AI-zoekmachines SEO fundamenteel veranderen, met nadruk op het belang van semantische relevantie, directe antwoordpassages (Blunt Answers) en het versterken van E-E-A-T.' },
    { rank: 2, what_they_have: 'Een focus op de synergie tussen SEO en AI, met nadruk op het combineren van tools voor keyword research en contentcreatie, en het belang van menselijke controle.' }] };
  const v = V.build(brief, { language: 'nl' });
  const r3 = v.coverage.find(c => c.rank === 3), r2 = v.coverage.find(c => c.rank === 2);
  assert.match(r3.inPlan, /Creëren van unieke, citeerbare content voor AI/);
  assert.ok(r3.inPlan.split(' + ').length <= 2, 'named by at most two sections');
  assert.equal(r2.inPlan, '', 'tools and human control are not in the plan');
});

test('6. researched facts only with a source page: the model\'s own summaries without a source are left out', () => {
  const brief = { language: 'nl', keyword: 'x', page_blueprint: SECTIONS, quick_facts: [
    { label: 'Kern van AI Overview-optimalisatie', value: 'Strategische inrichting van website voor citatie door AI-systemen.' },
    { label: 'Google Search Central', value: 'Optimizing for generative AI search is optimizing for the search experience.', source_url: 'https://developers.google.com/search/docs/fundamentals/ai-optimization-guide' }] };
  const v = V.build(brief, { language: 'nl' });
  assert.deepEqual(v.facts.map(f => f.status), ['verified']);
  assert.ok(!v.facts.some(f => /Kern van AI Overview/.test(f.text)));
});

// Revision of the same brief (owner 2026-12-20, after #837): "niet geslaagd" — no H1, no SEO title, no direct answer.
// The competitor scrub removed 35 sentences: keyword.com was one of the AI sources, so the ordinary word "keyword" counted
// as a competitor name (15 times in the research fields, 0 left in the reader text). A domain whose name the brief itself
// uses as an ordinary word (lowercase, inside a sentence) only counts when written as the domain, as for the research text.
test('7. keyword.com among the sources: "keyword" in the brief\'s own sentences is an ordinary word, Semrush still a name', () => {
  const briefText = 'Begin met keyword research en zoek welke vragen mensen stellen. Gebruik het keyword in de eerste zin.';
  const brands = Q.competitorBrands({ aiLeads: ['https://keyword.com/blog/x', 'https://www.semrush.com/blog/'], ordinaryText: 'Dit is een pagina zonder dat woord.', briefText });
  const brief = { meta_package: { h1: 'AI Overview-optimalisatie: van keyword naar citatie', seo_title: 'AI Overview-optimalisatie: van keyword naar citatie' },
    opening_passage: { direct_answer: 'Begin bij de vraag achter het keyword. Semrush toont de zoekvolumes. Gebruik dit om te prioriteren.' } };
  Q.scrubCompetitorSentences(brief, brands);
  assert.equal(brief.meta_package.h1, 'AI Overview-optimalisatie: van keyword naar citatie');
  assert.equal(brief.opening_passage.direct_answer, 'Begin bij de vraag achter het keyword.', 'Semrush goes, and "Gebruik dit" leans on it');
  assert.deepEqual(Q.namedCompetitors('Kijk op keyword.com.', brands), ['keyword'], 'written as the domain it is still the site');
  // The generator gives the brief's own text to the scrub's brand list.
  const src = require('node:fs').readFileSync(require.resolve('../src/index.js'), 'utf8');
  assert.match(src, /competitorBrands\(\{serpUrls,aiLeads:_pwbAiSourceLeads,competitorTable:brief\.competitor_table\|\|\[\][^}]*briefText:/);
});

test('8. "Zorg dat…" after a removed sentence is not a back-reference; "Dat helpt…" is', () => {
  const brands = [{ name: 'semrush', re: /semrush/ }];
  const b = { ai_answer: { direct_answer: 'Semrush meet dit. Zorg dat elke sectie een direct antwoord geeft. Dat helpt AI-systemen.' } };
  Q.scrubCompetitorSentences(b, brands);
  assert.equal(b.ai_answer.direct_answer, 'Zorg dat elke sectie een direct antwoord geeft. Dat helpt AI-systemen.');
  const c = { ai_answer: { direct_answer: 'Semrush meet dit. Dat helpt AI-systemen.' } };
  Q.scrubCompetitorSentences(c, brands);
  assert.equal(c.ai_answer.direct_answer, '');
});

test('9. a list item needs a heading of at least three words ("Beantwoord" alone is no heading)', () => {
  const page = 'Place the answer to the main question at the start of the page or section so it can be extracted easily by AI systems and search engines.';
  const s = { text: 'Plaats het antwoord op de hoofdvraag aan het begin van de pagina, zodat AI-systemen en zoekmachines het makkelijk kunnen overnemen.', source_url: LINKS[0].url, evidence: 'Place the answer to the main question at the start of the page' };
  const one = LS.verify({ h2: 'Vraag?', items: [{ heading: 'Beantwoord', sentences: [s] }] }, { pages: [{ url: LINKS[0].url, text: page }], points: [], keyword: 'AI Overview' });
  assert.equal(one.items.length, 0);
  const three = LS.verify({ h2: 'Vraag?', items: [{ heading: 'Plaats het antwoord aan het begin', sentences: [s] }] }, { pages: [{ url: LINKS[0].url, text: page }], points: [], keyword: 'AI Overview' });
  // "AI-systemen" in a Dutch sentence from an English page: the abbreviation AI is on the page, the Dutch word after it
  // cannot be (it is not a name). Before, such a sentence was dropped as an unknown name.
  assert.equal(three.items.length, 1, JSON.stringify(three.checked));
  assert.match(LS.prompt({ keyword: 'x', language: 'nl', points: [], pages: [] }), /heading.*3-8 words/i);
});

// Second live revision (owner 2026-12-20, after #838): again "niet geslaagd", 20 sentences removed. An AI system cited
// developers.google.cn (Google Search Central's China mirror); google.cn was no official source, so "google" became a
// competitor name and every sentence with "Google" went, the H1 too. The list section had 0 sentences from 9 pages:
// 3000 output tokens were too few once more pages were read, so the JSON was cut off.
test('10. Google on a country domain is the official vendor, never a competitor name', () => {
  const { isOfficial } = require('../src/prewrite-competitor-links.cjs');
  for (const u of ['https://developers.google.cn/search/docs/appearance/ai-features', 'https://www.google.nl/search?q=x', 'https://www.google.co.uk/', 'https://www.bing.co.uk/'])
    assert.equal(isOfficial(u), true, u);
  const brands = Q.competitorBrands({ aiLeads: ['https://developers.google.cn/search/docs/x', 'https://www.semrush.com/blog/'], serpUrls: ['https://googleanalyticsguide.example/x'] });
  assert.deepEqual(Q.namedCompetitors('AI Overview-optimalisatie: zo citeert Google je pagina', brands), []);
  assert.deepEqual(Q.namedCompetitors('Semrush meet het.', brands), ['semrush']);
});

test('11. the list section has room for every item: enough output tokens for 8 items with passages', () => {
  const src = require('node:fs').readFileSync(require.resolve('../src/index.js'), 'utf8');
  // 2026-12-30: the engine shared with the AI Writer Lab asks 8192 tokens for every write; Pre-Write passes them on.
  const at = src.indexOf("require('./section-engine.cjs')"), part = src.slice(at, at + 6000);
  assert.match(part, /max=o\.maxTokens\|\|8192/);
  assert.match(part, /maxOutputTokens:max/);
  const engine = require('node:fs').readFileSync(require.resolve('../src/section-engine.cjs'), 'utf8');
  const n = Number((/call\(prompt, \{ maxTokens: (\d+)/.exec(engine) || [])[1]);
  assert.ok(n >= 8000, 'maxOutputTokens ' + n);
});
