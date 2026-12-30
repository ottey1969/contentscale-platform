'use strict';
// Live 2026-12-30 (AI writer lab, Peru question): three of four approved items rested on a competitor page (aviiperu.com,
// leveluperu.com, seo.pe) without naming it, and two were written in the first person ("En mis proyectos evalúo…",
// "Compruebo que…") on that competitor's page. The prompt and the judge did not stop it, so code checks it now.
const test = require('node:test');
const assert = require('node:assert');
const A = require('../src/competitor-attribution.cjs');
const lab = require('../src/ai-writer-lab.cjs');
const LS = require('../src/prewrite-list-section.cjs');

test('a text names the competitor by name or domain, also with spaces and accents', () => {
  assert.ok(A.namesSource('Según Avii Perú, su servicio prepara la web para ChatGPT.', 'https://aviiperu.com/'));
  assert.ok(A.namesSource('LevelUp Perú indica que los datos deben ser coherentes.', 'https://leveluperu.com/blog/x'));
  assert.ok(A.namesSource('Según seo.pe, el Centro de empresas permite reclamar el perfil.', 'https://seo.pe/businesses/'));
  assert.ok(!A.namesSource('Varias agencias de marketing digital en Lima ayudan a las marcas.', 'https://aviiperu.com/'));
  assert.ok(!A.namesSource('El SEO ayuda a las empresas.', 'https://seo.pe/x'), 'a short stem is no name');
});

test('the words of the company name in the domain are allowed as a name', () => {
  const w = A.nameWord('https://aviiperu.com/');
  assert.ok(w('Avii') && w('Perú')); assert.ok(!w('Lima')); assert.ok(!A.nameWord('https://seo.pe/')('Seo'), 'a short stem names nothing');
});

test('first person is found in Spanish, Dutch and English', () => {
  for (const t of ['En mis proyectos evalúo cómo funciona.', 'Compruebo que la información es clara.', 'Ik controleer de pagina.', 'In mijn audits zie ik dit.', 'In my audits I check this.'])
    assert.ok(A.firstPerson(t), t);
  for (const t of ['Avii Perú indica que la web debe ser clara.', 'Mi empresa aparece en ChatGPT.'.replace('Mi empresa', 'La empresa')])
    assert.ok(!A.firstPerson(t), t);
});

test('the lab rejects an item on a competitor page that does not name it or speaks in the first person', () => {
  const url = 'https://aviiperu.com/';
  const text = 'Avii Perú prepara la web y la marca para que ChatGPT, AI Overviews y otros asistentes las encuentren y las citen en sus respuestas.';
  const pages = [{ url, text }];
  const points = [{ id: 1, point: 'Especialistas preparan la web para asistentes de IA', count: 3, links: [url], kinds: { [url]: 'competitor' } }];
  const item = sentences => ({ point_id: 1, heading: 'Preparación de la web para asistentes de IA', sentences: sentences.map(t => ({ text: t, source_url: url, evidence: 'prepara la web y la marca para que ChatGPT, AI Overviews y otros asistentes las encuentren' })) });
  const run = sentences => lab.check([{ items: [item(sentences)] }], { pages, points, question: '¿Quién ayuda?', language: 'es', checked: 5 }).items[0];
  const unnamed = run(['Varias agencias preparan la web y la marca para que los asistentes la encuentren.', 'Así los asistentes pueden citar la marca en sus respuestas.']);
  assert.strictEqual(unnamed.kept, false); assert.deepStrictEqual(unnamed.reasons, ['competitor_not_attributed']);
  const mine = run(['Avii Perú prepara la web y la marca para que los asistentes la encuentren.', 'En mis proyectos compruebo que los asistentes citan la marca.']);
  assert.strictEqual(mine.kept, false); assert.deepStrictEqual(mine.reasons, ['competitor_first_person']);
  assert.match(lab.FIX.competitor_not_attributed, /name/i);
  const named = run(['Según Avii Perú, prepara la web y la marca para que los asistentes la encuentren.', 'Así, según Avii Perú, los asistentes pueden citar la marca en sus respuestas.']);
  assert.ok(!named.reasons.some(r => /^competitor_/.test(r)), 'a named competitor passes this check: ' + named.reasons);
});

test('the Pre-Write list check drops an item on a competitor page that does not name it', () => {
  const url = 'https://aviiperu.com/';
  const reasons = [];
  const item = t => ({ point_id: 1, heading: 'Preparación de la web', sentences: t.map(x => ({ text: x, source_url: url, evidence: 'prepara la web' })) });
  const kept = LS.attributionCheck({ items: [item(['Varias agencias preparan la web.', 'Así la citan.']), item(['Avii Perú prepara la web.', 'Así la citan los asistentes.'])] }, [url], r => reasons.push(r));
  assert.strictEqual(kept.items.length, 1);
  assert.ok(reasons.includes('competitor_not_attributed'));
});

test('Pre-Write review: an approved item on a competitor page unnamed goes back to the writer with the reason', async () => {
  const url = 'https://aviiperu.com/servicios', evidence = 'Preparamos la web y la marca para que los asistentes de IA la encuentren y la citen.';
  const points = [{ point: 'Preparar la web para asistentes' }];
  const options = { keyword: 'chatgpt recomiende empresa peru', pages: [{ url, text: evidence }], points, publication: true, competitorUrls: [url] };
  const item = texts => ({ point_id: 1, heading: 'Prepara la web para los asistentes', sentences: texts.map(text => ({ text, evidence, source_url: url })) });
  const unnamed = await LS.review({ items: [item(['Las agencias preparan la web y la marca para los asistentes de IA.', 'Así los asistentes pueden encontrar y citar la marca.'])] }, options, async () => ({ approved: [1] }));
  assert.strictEqual(unnamed.items.length, 0);
  assert.strictEqual(unnamed.gaps[1], 'competitor_not_attributed');
  assert.ok(unnamed.feedback.some(f => f.point_id === 1 && f.rule === 'competitor_not_attributed'));
  const named = await LS.review({ items: [item(['Avii Perú prepara la web y la marca para los asistentes de IA.', 'Según Avii Perú, así los asistentes pueden encontrar y citar la marca.'])] }, options, async () => ({ approved: [1] }));
  assert.strictEqual(named.items.length, 1);
  const noRivals = await LS.review({ items: [item(['Las agencias preparan la web y la marca para los asistentes de IA.', 'Así los asistentes pueden encontrar y citar la marca.'])] }, { ...options, competitorUrls: [] }, async () => ({ approved: [1] }));
  assert.strictEqual(noRivals.items.length, 1, 'without competitor pages nothing changes');
});
