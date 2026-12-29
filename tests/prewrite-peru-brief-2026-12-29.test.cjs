'use strict';
// Live brief 216 (owner 2026-12-29, Peru): no Peru in the country list, "Expertos en perú" in the title, H1 and H2s, a title cut
// off at "…que ChatGPT recomiende", and instructions for a hypothetical case study and a list of competing agencies.
const test = require('node:test');
const assert = require('node:assert');
const { PREWRITE_REGIONS } = require('../src/growth-search-locale.cjs');
const { countryLanguage } = require('../src/country-language.cjs');
const { sentenceCase, polishBrief } = require('../src/prewrite-brief-polish.cjs');
const Q = require('../src/prewrite-quality.cjs');

test('Spanish-speaking Latin American countries are in the Pre-Write country list, searched in Spanish', () => {
  const codes = PREWRITE_REGIONS.map(x => x.split(' — ')[0]);
  for (const c of ['pe', 'ec', 'bo', 'py', 'uy', 've', 'cr', 'pa', 'gt', 'hn', 'sv', 'ni', 'do', 'pr']) {
    assert.ok(codes.includes(c), c + ' missing');
    assert.strictEqual(countryLanguage(c), 'es', c);
  }
});

test('a country the text writes with a capital stays capitalised even when a search query wrote it in lower case', () => {
  const body = 'Para que ChatGPT recomiende su empresa en Perú, necesita ayuda. Las pymes en Perú buscan visibilidad. "ayudar a chatgpt recomiende empresa perú" experto';
  assert.strictEqual(sentenceCase('Expertos En Perú: ¿Quién Puede Ayudar?', body), 'Expertos en Perú: ¿quién puede ayudar?');
  assert.strictEqual(sentenceCase('Servicios Clave En Perú', body), 'Servicios clave en Perú');
});

test('a country name stays capitalised in a heading without proof in the text', () => {
  assert.strictEqual(sentenceCase('Casos De Éxito En Perú', 'texto sin el nombre del país; consulta: empresa perú'), 'Casos de éxito en Perú');
  assert.strictEqual(sentenceCase('Hulp In Nederland', 'zoekvraag: hulp nederland'), 'Hulp in Nederland');
});

test('a title with an opening ¿ and no closing ? is cut off', () => {
  assert.ok(Q.metadataIssues({ seo_title: 'Expertos en Perú: ¿quién ayuda a que ChatGPT recomiende', meta_description: 'Para que ChatGPT recomiende su empresa en Perú necesita especialistas en optimización para motores de IA.' }, 'chatgpt perú', 2026).includes('seo_title_incomplete'));
  assert.ok(!Q.metadataIssues({ seo_title: 'Expertos en Perú: ¿quién ayuda con ChatGPT?', meta_description: 'Para que ChatGPT recomiende su empresa en Perú necesita especialistas en optimización para motores de IA.' }, 'chatgpt perú', 2026).includes('seo_title_incomplete'));
});

test('no instruction for an invented case study or a list of competing agencies survives the polish', () => {
  const b = { language: 'es', keyword: 'chatgpt perú',
    action_plan: [{ action: 'Investigar y listar agencias y consultores especializados en GEO/SEO para IA con presencia en Perú.' },
      { action: 'Desarrollar contenido detallado para la sección de servicios clave.' },
      { action: 'Crear un caso de estudio hipotético o basado en información pública de una empresa peruana.' },
      { action: 'Elaborar una guía clara sobre cómo elegir al especialista adecuado.' },
      { action: 'Añadir enlaces internos relevantes a contenido existente sobre SEO.' }],
    page_blueprint: [{ h2: 'Casos de éxito', cover: ['Ejemplos hipotéticos o reales de empresas peruanas', 'Métricas clave de visibilidad'] }],
    ai_systems_analysis: { google_aio: { citation_needs: ['Presentar un listado de agencias y consultores especializados en Perú', 'Explicar qué es GEO'] },
      perplexity: { citation_needs: ['Proporcionar un caso de estudio real (hipotético o basado en experiencia) de una empresa peruana', 'Detallar métricas'] } } };
  polishBrief(b);
  const all = JSON.stringify(b);
  assert.ok(!/hipot[eé]tic|listar agencias|listado de agencias/i.test(all), all);
  assert.ok(all.includes('cómo elegir al especialista'));
  assert.ok(all.includes('Métricas clave de visibilidad'));
  assert.ok(all.includes('Explicar qué es GEO'));
});
