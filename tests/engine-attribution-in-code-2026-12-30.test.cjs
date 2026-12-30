'use strict';
// Live brief #222 (2026-12-30, after #941): Pre-Write's cost guard leaves one write for the list (list_retry skipped:
// editorial_reserve), and the three competitor points were all rejected "competitor_not_attributed". Naming the source is
// mechanical: code adds "Según <site>," to an item that rests on a competitor page and does not name it. A sentence in the
// first person is never repaired this way. And the brief proposed /quien-ayuda-chatgpt-recomendar-empresa-peru next to the
// existing /quien-ayuda-chatgpt-recomiende-empresa-peru/: the same address up to word endings is the same page.
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../src/section-engine.cjs');
const lab = require('../src/ai-writer-lab.cjs');
const X = require('../src/prewrite-existing-page.cjs');

const RIVAL = 'https://aviiperu.com/';
const TEXT = 'Avii Perú prepara la web y la marca para que ChatGPT, AI Overviews y otros asistentes las encuentren y las citen en sus respuestas. '.repeat(3);
const points = E.pointsFromBrief([{ point: 'Especialistas preparan la web para asistentes de IA', count: 3, by: ['a', 'b', 'c'], links: [{ url: RIVAL }] }], { isCompetitor: u => u === RIVAL });
const draft = first => '## ¿Quién ayuda?\nIntro.\n\n1. **Preparación de la web para asistentes de IA**\n' + first + ' Así los asistentes pueden citar la marca en sus respuestas.\nPassage: "prepara la web y la marca para que ChatGPT, AI Overviews y otros asistentes las encuentren"\nFuente: [aviiperu.com](' + RIVAL + ')';
const ctx = { pages: [{ url: RIVAL, text: TEXT }], points, question: '¿Quién ayuda a que ChatGPT recomiende mi empresa en Perú?', language: 'es', checked: 5, business: 'x', nameCompetitors: true };

test('an unnamed competitor source is named by code, in one round', async () => {
  E.clearMemory();
  const r = await E.judgedCheck([Object.assign(lab.parseWritten(draft('Las agencias preparan la web y la marca para los asistentes de IA.')), { by: 'Gemini' })], ctx, async () => '{}');
  const it = r.items.find(i => i.id === 1);
  assert.equal(it.kept, true, JSON.stringify(it.reasons));
  assert.match(it.texts[0], /^Según aviiperu\.com, las agencias preparan/);
});

test('a first-person sentence on a competitor page is never repaired: it goes back', async () => {
  E.clearMemory();
  const r = await E.judgedCheck([Object.assign(lab.parseWritten(draft('En mis proyectos preparo la web y la marca para los asistentes de IA.')), { by: 'Gemini' })], ctx, async () => '{}');
  const it = r.items.find(i => i.id === 1);
  assert.equal(it.kept, false);
  assert.deepEqual(it.reasons, ['competitor_first_person']);
});

test('a name the writer already gave stays as it is', async () => {
  E.clearMemory();
  const r = await E.judgedCheck([Object.assign(lab.parseWritten(draft('Avii Perú prepara la web y la marca para los asistentes de IA.')), { by: 'Gemini' })], ctx, async () => '{}');
  assert.match(r.items.find(i => i.id === 1).texts[0], /^Avii Perú prepara/);
});

test('the proposed address equal to an existing one up to word endings means: expand that page', () => {
  const PAGE = 'https://es.contentscale.site/quien-ayuda-chatgpt-recomiende-empresa-peru/';
  const b = { content_decision: { recommended_treatment: 'CREATE_NEW_PAGE' }, meta_package: { url_slug: 'quien-ayuda-chatgpt-recomendar-empresa-peru' } };
  X.applyExistingPageDecision(b, [{ url: PAGE, score: 0.7, full: false, market_match: true }], [PAGE]);
  assert.equal(b.content_decision.recommended_treatment, 'EXPAND_EXISTING_PAGE');
  assert.equal(b.content_decision.closest_existing_url, PAGE);
  const other = { content_decision: { recommended_treatment: 'CREATE_NEW_PAGE' }, meta_package: { url_slug: 'quien-ayuda-chatgpt-recomendar-empresa-mexico' } };
  X.applyExistingPageDecision(other, [], [PAGE]);
  assert.equal(other.content_decision.recommended_treatment, 'CREATE_NEW_PAGE', 'another country is another page');
  const shorter = { content_decision: { recommended_treatment: 'CREATE_NEW_PAGE' }, meta_package: { url_slug: 'chatgpt-empresa' } };
  X.applyExistingPageDecision(shorter, [], [PAGE]);
  assert.equal(shorter.content_decision.recommended_treatment, 'CREATE_NEW_PAGE', 'fewer words is no same address');
});

test('the prompt holds the parts of a long page that are about the points; the check reads the whole page', async () => {
  E.clearMemory();
  const url = 'https://www.gob.pe/x', far = 'El Indecopi vela por que la publicidad de las empresas sea veraz y no induzca a error.';
  const long = 'Menú principal y enlaces del portal del Estado. '.repeat(1500) + far + ' ' + 'Pie de página con datos del portal. '.repeat(300);
  const pts = E.pointsFromBrief([{ point: 'La publicidad de la empresa debe ser veraz', count: 2, by: ['a', 'b'], links: [{ url }] }]);
  const prompts = [];
  const call = async (prompt, o) => { prompts.push(prompt); return o.json ? '{}' : '## T\nIntro.\n\n1. **Publicidad veraz de las empresas en Perú**\nSegún el Indecopi, cada empresa tiene que cuidar que su publicidad sea veraz. Sus anuncios tampoco pueden inducir a error al público.\nPassage: "vela por que la publicidad de las empresas sea veraz y no induzca a error"\nFuente: [gob.pe](' + url + ')'; };
  const out = await E.write({ question: '¿Quién ayuda a que ChatGPT recomiende mi empresa en Perú?', language: 'es', points: pts, checked: 5, pages: [{ url, text: long }], business: 'x', voice: 'general', call, promptPageChars: 7000 });
  assert.ok(prompts[0].includes(far), 'the passage far down the page reaches the writer');
  assert.ok(prompts[0].length < long.length / 2, 'not the whole page: ' + prompts[0].length);
  assert.equal(out.result.items.find(i => i.id === 1).kept, true, 'the check finds the quote on the whole page');
});

test('Pre-Write sends whole pages like the Lab (owner 2026-12-30: "compleet hetzelfde"); the repair of a saved brief keeps small pages', () => {
  const src = require('node:fs').readFileSync(require.resolve('../src/index.js'), 'utf8');
  const at = src.indexOf("require('./section-engine.cjs')");
  const w = src.slice(at, at + 7000);
  assert.doesNotMatch(w.slice(w.indexOf('const out=await _lsEngine.write'), w.indexOf('const out=await _lsEngine.write') + 600), /promptPageChars/);
  const replay = require('node:fs').readFileSync(require.resolve('../src/prewrite-replay.cjs'), 'utf8');
  assert.match(replay, /promptPageChars:7000/, 'saved pages are 8000 characters; the repair shares the editor budget');
});

// Live brief #224 (2026-12-30): an approved item rested on aviiperu.com without naming it, while aviiperu.com was on the
// brief's competitor list: the check looked the source up by its exact address. A competitor is a site, not one address.
test('a competitor is recognised by its site: www, another page or a trailing slash do not hide it', async () => {
  E.clearMemory();
  const pts = E.pointsFromBrief([{ point: 'Especialistas preparan la web para asistentes de IA', count: 3, by: ['a', 'b', 'c'], links: [{ url: 'https://www.aviiperu.com/servicios/geo' }] }], { isCompetitor: u => /aviiperu\.com/.test(u) });
  const page = 'https://aviiperu.com/servicios/geo';
  const text = 'Avii Perú prepara la web y la marca para que ChatGPT, AI Overviews y otros asistentes las encuentren y las citen en sus respuestas. '.repeat(3);
  const d = '## ¿Quién ayuda?\nIntro.\n\n1. **Preparación de la web para asistentes de IA**\nLas agencias preparan la web y la marca para los asistentes de IA. Así los asistentes pueden citar la marca en sus respuestas.\nPassage: "prepara la web y la marca para que ChatGPT, AI Overviews y otros asistentes las encuentren"\nFuente: [aviiperu.com](' + page + ')';
  const r = await E.judgedCheck([Object.assign(lab.parseWritten(d), { by: 'Gemini' })], { pages: [{ url: page, text }, { url: 'https://www.aviiperu.com/', text }], points: pts, question: '¿Quién ayuda a que ChatGPT recomiende mi empresa en Perú?', language: 'es', checked: 5, business: 'x', nameCompetitors: true }, async () => '{}');
  const it = r.items.find(i => i.id === 1);
  assert.equal(it.kept, true, JSON.stringify(it.reasons));
  assert.match(it.texts[0], /^Según aviiperu\.com, /, 'named by code although the address differs (www)');
});

test('Pre-Write marks competitor pages by site from the brief competitor list', () => {
  const src = require('node:fs').readFileSync(require.resolve('../src/index.js'), 'utf8');
  assert.match(src, /const _lsRivalHosts=new Set\(/);
  assert.match(src, /isCompetitor:u=>_lsRivalHosts\.has\(_lsHost\(u\)\)/);
});
