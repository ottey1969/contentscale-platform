'use strict';
// Owner 2026-12-16, EXPAND brief "consultor geo" (es.contentscale.site/consultor-geo/):
// 1. "Aún no es suficiente: los pasos". The clean-up merged the generator's new-page steps into one "expand" step and
//    dropped steps about empty sections, which left two steps; the quality gate needs three, so a good brief failed.
// 2. A citation hook with template placeholders: "una auditoría puede costar entre X y Y, mientras que un
//    acompañamiento mensual puede oscilar entre Z y W."
const test = require('node:test');
const assert = require('node:assert/strict');
const { polishBrief } = require('../src/prewrite-brief-polish.cjs');

const URL = 'https://es.contentscale.site/consultor-geo/';
const brief = () => ({
  language: 'es',
  keyword: 'consultor geo',
  content_decision: { recommended_treatment: 'EXPAND_EXISTING_PAGE', closest_existing_url: URL },
  action_plan: [
    { action: 'Amplía la página existente ' + URL + ' con las secciones del blueprint; no crees una URL nueva.' },
    { step: 2, action: 'Integrar la experiencia del propietario sobre la confusión del mercado GEO y la diferencia entre mención/cita en las secciones correspondientes.', priority: 'high' }
  ],
  paa_questions: [{ q: '¿Qué hace un consultor GEO?', a: 'Audita la visibilidad en IA y optimiza el contenido.' }],
  fact_safety: { verify_first: ['El 90% del "GEO" es SEO con nombre nuevo.'] },
  internal_link_targets: [{ anchor_text: 'AEO vs GEO vs SEO', link_to: 'https://es.contentscale.site/aeo-vs-geo-vs-seo/' }],
  definitive_outline: [
    { h2: '¿Cuánto cuesta un consultor GEO?', purpose: 'Dar una estimación realista de los costes.', cover: ['Factores que influyen en el precio'],
      citation_hook: 'La inversión en un consultor GEO varía según el alcance. Una auditoría puede costar entre X y Y, mientras que un acompañamiento mensual puede oscilar entre Z y W.' },
    { h2: '¿Qué es un consultor GEO?', purpose: 'Definir el rol.', cover: ['Definición'],
      citation_hook: 'Un consultor GEO consigue que las IA como X (antes Twitter) o ChatGPT citen tu marca.' }
  ]
});

test('a brief whose clean-up left two steps gets steps from its own content, so it is not failed for "los pasos"', () => {
  const b = polishBrief(brief());
  const steps = b.action_plan.map(a => a.action);
  assert.ok(steps.length >= 3, 'at least three steps: ' + JSON.stringify(steps));
  assert.match(steps[0], /^Amplía la página existente/);
  assert.match(steps[1], /^Integrar la experiencia del propietario/);
  // Added steps point to what this brief has (verify list, FAQ, internal links) and are written in Spanish.
  const added = steps.slice(2).join(' ');
  assert.match(added, /Compruebe esto antes de escribirlo|preguntas frecuentes|páginas propias/);
  assert.doesNotMatch(added, /\b(?:the|and|page|check)\b/i, 'no English in a Spanish brief');
  assert.deepEqual(b.action_plan.map(a => a.step), b.action_plan.map((_, i) => i + 1));
});

test('no step is invented for content the brief does not have', () => {
  const b = brief();
  delete b.paa_questions; delete b.fact_safety; delete b.internal_link_targets;
  polishBrief(b);
  const added = b.action_plan.slice(2).map(a => a.action).join(' ');
  assert.doesNotMatch(added, /preguntas frecuentes|Compruebe esto|páginas propias/);
  // The baseline step always applies: measure before and after publication.
  assert.match(added, /línea de base/);
  assert.equal(b.action_plan.length, 3);
});

test('a brief that already has three steps keeps them unchanged', () => {
  const b = brief();
  b.action_plan.push({ action: 'Añade una tabla de precios con fuente.' });
  const before = JSON.stringify(b.action_plan.map(a => a.action));
  polishBrief(b);
  assert.equal(JSON.stringify(b.action_plan.map(a => a.action)), before);
});

test('a citation hook with template placeholders loses that sentence; a real "X" (the network) stays', () => {
  const b = polishBrief(brief());
  const [cost, what] = b.definitive_outline;
  assert.equal(cost.citation_hook, 'La inversión en un consultor GEO varía según el alcance.');
  assert.match(what.citation_hook, /X \(antes Twitter\)/);
});

test('a hook that is only a placeholder sentence is removed', () => {
  const b = brief();
  b.definitive_outline[0].citation_hook = 'Una auditoría cuesta entre X y Y euros.';
  polishBrief(b);
  assert.equal(b.definitive_outline[0].citation_hook, undefined);
});
