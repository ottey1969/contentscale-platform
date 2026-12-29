'use strict';
// Live brief 217 (owner 2026-12-29, Peru): three empty H2s ("Explique este tema con claridad…", nothing to cover), "tu empresa"
// and "ayudarte" in headings of a page that says "su empresa", and a meta description that ended on "…".
const test = require('node:test');
const assert = require('node:assert');
const { formalAddress } = require('../src/prewrite-language.cjs');
const { polishBrief } = require('../src/prewrite-brief-polish.cjs');
const completion = require('../src/prewrite-free-completion.cjs');

test('Spanish headings use the formal address of the page', () => {
  assert.strictEqual(formalAddress('¿Por qué es importante que ChatGPT recomiende tu empresa en Perú?', 'es'), '¿Por qué es importante que ChatGPT recomiende su empresa en Perú?');
  assert.strictEqual(formalAddress('¿Quiénes pueden ayudarte a aparecer en ChatGPT?', 'es'), '¿Quiénes pueden ayudarle a aparecer en ChatGPT?');
  assert.strictEqual(formalAddress('Lo que puedes hacer y lo que te conviene', 'es'), 'Lo que puede hacer y lo que le conviene');
  assert.strictEqual(formalAddress('Tus clientes y tú', 'es'), 'Sus clientes y usted');
  // Nouns that end like an enclitic stay.
  assert.strictEqual(formalAddress('Una parte fuerte de la suerte', 'es'), 'Una parte fuerte de la suerte');
  // Dutch keeps its own rule.
  assert.strictEqual(formalAddress('Hoe herstel je van een burn-out?'), 'Hoe herstelt u van een burn-out?');
});

test('an H2 with nothing to cover and only the standard instruction leaves the outline', () => {
  const full = h2 => ({ h2, purpose: 'Detallar las acciones concretas.', cover: ['a', 'b', 'c'], citation_hook: 'Frase.' });
  const empty = h2 => ({ h2, purpose: 'Explique este tema con claridad y dé al lector el contexto práctico necesario.', cover: [] });
  const outline = () => [full('¿Por qué es importante?'), empty('¿Qué servicios ofrecen las agencias y consultores GEO/AEO?'),
    empty('Criterios para elegir al profesional o agencia adecuada en Perú'), empty('Casos de éxito y ejemplos prácticos'),
    full('¿Quiénes pueden ayudarle en Perú?'), full('Servicios clave que ofrecen los expertos en GEO/AEO'), full('Cómo elegir la agencia o consultor adecuado en Perú')];
  const b = { language: 'es', keyword: 'chatgpt perú', definitive_outline: outline(), page_blueprint: outline(), recommended_structure: { must_have_h2s: [] } };
  polishBrief(b);
  const h2s = b.definitive_outline.map(x => x.h2);
  assert.deepStrictEqual(h2s, ['¿Por qué es importante?', '¿Quiénes pueden ayudarle en Perú?', 'Servicios clave que ofrecen los expertos en GEO/AEO', 'Cómo elegir la agencia o consultor adecuado en Perú']);
  assert.deepStrictEqual(b.page_blueprint.map(x => x.h2), h2s);
  assert.deepStrictEqual(b.recommended_structure.must_have_h2s, h2s);
});

test('an outline that would keep fewer than three sections keeps its empty ones', () => {
  const b = { language: 'es', definitive_outline: [{ h2: 'Uno', cover: ['a'] }, { h2: 'Dos', purpose: 'Explique este tema con claridad.', cover: [] }] };
  polishBrief(b);
  assert.strictEqual(b.definitive_outline.length, 2);
});

test('a cut-off meta description is rewritten once, and only an answer-bound complete text is accepted', async () => {
  const answer = 'Para que ChatGPT recomiende su empresa en Perú, no existe un servicio oficial directo, pero agencias de marketing digital y consultores especializados en GEO/AEO pueden ayudar. Estas firmas optimizan su presencia digital para que la IA la encuentre, entienda y considere confiable.';
  const brief = () => ({ keyword: '¿Quién puede ayudar a que ChatGPT recomiende mi empresa en Perú?', opening_passage: { direct_answer: answer },
    meta_package: { seo_title: '¿Quién ayuda a que ChatGPT recomiende su empresa en Perú?', meta_description: '¿Necesita que ChatGPT recomiende su empresa en Perú? Descubra qué agencias y consultores especializados en GEO/AEO pueden ayudarle a optimizar su presencia…' } });
  const good = 'Para que ChatGPT recomiende su empresa en Perú no hay un servicio oficial: consultores y agencias de GEO optimizan su presencia digital para la IA.';
  let b = brief(), asked = '';
  assert.strictEqual(await completion.repairDescription(b, { language: 'es', ask: async p => { asked = p; return { meta_description: good }; } }), true);
  assert.strictEqual(b.meta_package.meta_description, good);
  assert.ok(asked.includes(answer) && /160/.test(asked));
  for (const bad of ['Descubra cómo lograrlo…', good.replace('.', ' y aumente sus ventas un 40%.'), 'x'.repeat(170) + '.', 'Contrate hoy el mejor servicio de marketing con resultados garantizados para todos.']) {
    b = brief();
    assert.strictEqual(await completion.repairDescription(b, { language: 'es', ask: async () => ({ meta_description: bad }) }), false, bad);
    assert.ok(b.meta_package.meta_description.endsWith('…'));
  }
  b = brief(); b.meta_package.meta_description = good;
  let calls = 0;
  assert.strictEqual(await completion.repairDescription(b, { language: 'es', ask: async () => { calls++; return null; } }), false);
  assert.strictEqual(calls, 0, 'a complete description is not sent to the model');
});

test('the writer view makes Spanish headings formal only when the direct answer is formal', () => {
  const view = require('../src/prewrite-writer-view.cjs');
  const brief = answer => ({ language: 'es', keyword: 'chatgpt perú', opening_passage: { direct_answer: answer },
    meta_package: { h1: '¿Quién puede ayudar a que ChatGPT recomiende mi empresa en Perú?', seo_title: '¿Quién ayuda a que ChatGPT recomiende su empresa en Perú?' },
    definitive_outline: [{ h2: '¿Por qué es importante que ChatGPT recomiende tu empresa en Perú?', purpose: 'Explicar el valor.', cover: ['a', 'b'] },
      { h2: '¿Quiénes pueden ayudarte a aparecer en ChatGPT en Perú?', purpose: 'Describir perfiles.', cover: ['c'] }] });
  const formal = view.text(view.build(brief('Para que ChatGPT recomiende su empresa en Perú, necesita especialistas que optimicen su presencia.'), { language: 'es', targetUrl: 'https://es.contentscale.site/' }));
  assert.ok(formal.includes('recomiende su empresa en Perú?') && formal.includes('ayudarle a aparecer'), formal);
  assert.ok(!/recomiende tu empresa|ayudarte/.test(formal));
  const informal = view.text(view.build(brief('Para que ChatGPT recomiende tu empresa en Perú, necesitas especialistas.'), { language: 'es', targetUrl: 'https://es.contentscale.site/' }));
  assert.ok(informal.includes('recomiende tu empresa en Perú?') && informal.includes('Para que ChatGPT recomiende tu empresa en Perú, necesitas especialistas.'), informal);
});
