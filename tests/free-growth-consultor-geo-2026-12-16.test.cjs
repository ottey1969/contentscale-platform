'use strict';
// Owner 2026-12-16, Growth brief for es.contentscale.site/consultor-geo/ (search term "¿Qué es un especialista en
// posicionamiento en IA, consultor GEO o especialista SEO para IA?"):
// 1. "Qué entrega un proyecto de 90 días" and "Trabajar conmigo: control sin complicaciones" were advised to shorten.
//    They describe the owner's own offer on a service page; the English and Dutch wording of such sections was already
//    protected, the Spanish (and Dutch "werken met mij", "wat levert") was not.
// 2. "Estudios y formación para ser especialista en SEO y GEO" (from a careers portal) was content advice. Someone who
//    wants to become a specialist is a different searcher than someone who wants to hire one: research only, unless the
//    search itself is about studies, careers or salary.
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildContentPriorities } = require('../src/growth-free/content-priorities.cjs');

const QUERY = '¿Qué es un especialista en posicionamiento en IA, consultor GEO o especialista SEO para IA?';
const ex = (site, heading) => ({ site, url: 'https://' + site + '/p', heading, excerpt: heading + ' explica con detalle qué hace el profesional, cómo trabaja y qué debe pedir el cliente antes de decidir.' });
function summary(query = QUERY) {
  return { decision: 'IMPROVE_EXISTING', query, gaps: { status: 'OBSERVED', items: [
    { id: 't-study', group: 'MISSING_TOPIC', writable: true, recommended: true, title: 'Estudios y formación para ser especialista en SEO y GEO', coverage: 'MISSING',
      confidence: 'AI_GROUPED', priority: { sources: 2, competitor_text_fragments: 2, search_relevance: 'SHARES_WORDS_WITH_SEARCH_TERM' },
      examples: [ex('educaweb.com', 'Estudios para ser Especialista en marketing digital'), ex('klawter.com', 'Formación de un especialista SEO')] },
    { id: 't-need', group: 'PARTIAL_TOPIC', writable: true, recommended: true, title: '¿Necesita tu negocio GEO?', coverage: 'PARTIAL',
      confidence: 'AI_GROUPED', priority: { sources: 4, competitor_text_fragments: 3, search_relevance: 'SHARES_WORDS_WITH_SEARCH_TERM' },
      examples: [ex('ctorres.es', '¿Necesita tu negocio GEO?'), ex('joseredondo.es', 'Quién necesita GEO'), ex('meteoria.ai', 'Cuándo contratar')] }
  ], unique_content: [] } };
}
const report = { competitor_overview: { status: 'OBSERVED', query: QUERY,
  topics: [{ topic: 'Qué es GEO', this_page: 'YES', this_page_heading: '¿Qué es Generative Engine Optimization (GEO)?' }],
  this_page_sections: [
    { heading: 'Consultor GEO y experto en AI Overview para que la IA te cite', words: 200, furniture: false },
    { heading: '¿Qué es Generative Engine Optimization (GEO)?', words: 150, furniture: false },
    { heading: 'Qué entrega un proyecto de 90 días', words: 173, furniture: false },
    { heading: 'Trabajar conmigo: control sin complicaciones', words: 47, furniture: false },
    { heading: 'Wat levert een traject van 90 dagen', words: 120, furniture: false },
    { heading: 'Werken met mij', words: 60, furniture: false },
    { heading: 'Historia del ajedrez en Ámsterdam', words: 300, furniture: false }
  ] } };

test('sections about the owner\'s own offer are never advised to shorten (Spanish and Dutch wording too)', () => {
  const p = buildContentPriorities({ summary: summary(), aiGap: null, report });
  const heads = p.trim.map(t => t.heading);
  for (const h of ['Qué entrega un proyecto de 90 días', 'Trabajar conmigo: control sin complicaciones', 'Wat levert een traject van 90 dagen', 'Werken met mij'])
    assert.ok(!heads.includes(h), 'own offer proposed to shorten: ' + h);
  // A truly unrelated section is still proposed.
  assert.ok(heads.includes('Historia del ajedrez en Ámsterdam'));
});

test('a topic about studying or a career is research only when the search is about hiring or what the profession is', () => {
  const p = buildContentPriorities({ summary: summary(), aiGap: null, report });
  assert.ok(!p.items.some(x => /Estudios y formación/.test(x.title)), 'not content advice');
  const obs = p.observations.find(x => /Estudios y formación/.test(x.title));
  assert.ok(obs, 'still visible as a research observation');
  assert.match(obs.reason, /different searcher|becoming/i);
  assert.ok(p.items.some(x => x.title === '¿Necesita tu negocio GEO?'), 'other topics stay advice');
});

test('when the search itself is about studies or a career, the same topic stays content advice', () => {
  const p = buildContentPriorities({ summary: summary('qué estudiar para ser especialista seo'), aiGap: null, report });
  assert.ok(p.items.some(x => /Estudios y formación/.test(x.title)));
});
