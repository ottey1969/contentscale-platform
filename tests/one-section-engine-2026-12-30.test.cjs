'use strict';
// Owner 2026-12-30: "er is een verschil tussen ai lab en prewrite … daar het beter is moeten we het toevoegen, maar ook
// toch parat laten in de ai schrijf lab … moet dat in een keer voor prewrite en lab gelden". Live the same day the Lab
// approved 5 of 6 points for the Peru question; Pre-Write kept 2 of 8 sentences (one item). One engine now writes both.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const E = require('../src/section-engine.cjs');

const RIVAL = 'https://aviiperu.com/', GOV = 'https://www.gob.pe/indecopi';
const RIVAL_TEXT = 'Avii Perú prepara la web y la marca para que ChatGPT, AI Overviews y otros asistentes las encuentren y las citen en sus respuestas. '.repeat(3);
const GOV_TEXT = 'El Indecopi protege a los consumidores y vela por que la publicidad de las empresas sea veraz y no induzca a error. '.repeat(3);
const briefPoints = [
  { point: 'Especialistas preparan la web para asistentes de IA', count: 3, by: ['ChatGPT Search', 'Claude', 'Microsoft Copilot'], sources: [{ label: 'Claude', excerpt: 'agencias y consultores' }], links: [{ url: RIVAL }] },
  { point: 'La publicidad de la empresa debe ser veraz', count: 2, by: ['Perplexity', 'Claude'], sources: [], links: [{ url: GOV, official: true }] }];

const item = (n, heading, sents, url, passage) => `${n}. **${heading}**\n${sents}\nPassage: "${passage}"\nFuente: [site](${url})`;
const WRITE = `## ¿Quién ayuda a que ChatGPT recomiende mi empresa en Perú?
Intro.

${item(1, 'Preparación de la web para asistentes de IA', 'En mis proyectos preparo la web y la marca para que los asistentes la encuentren. Así los asistentes pueden citar la marca en sus respuestas.', RIVAL, 'prepara la web y la marca para que ChatGPT, AI Overviews y otros asistentes las encuentren')}

${item(2, 'Publicidad veraz de las empresas en Perú', 'Según el Indecopi, cada empresa tiene que cuidar que su publicidad sea veraz. Sus anuncios tampoco pueden inducir a error al público.', GOV, 'vela por que la publicidad de las empresas sea veraz y no induzca a error')}`;
const REPAIR = `${item(1, 'Preparación de la web para asistentes de IA', 'Según Avii Perú, su equipo prepara la web y la marca para que los asistentes la encuentren. Así, según Avii Perú, los asistentes pueden citar la marca en sus respuestas.', RIVAL, 'prepara la web y la marca para que ChatGPT, AI Overviews y otros asistentes las encuentren')}`;

test('Pre-Write points become Lab points, competitor and official pages marked', () => {
  const pts = E.pointsFromBrief(briefPoints, { isCompetitor: u => u === RIVAL });
  assert.deepEqual(pts.map(p => p.id), [1, 2]);
  assert.deepEqual(pts[0].links, [RIVAL]);
  assert.equal(pts[0].kinds[RIVAL], 'competitor');
  assert.equal(pts[1].kinds[GOV], 'official');
  assert.deepEqual(pts[0].said, [{ system: 'Claude', excerpt: 'agencias y consultores' }]);
});

test('the engine writes, rejects the first-person item on the competitor page, repairs it, and gives a brief section', async () => {
  const points = E.pointsFromBrief(briefPoints, { isCompetitor: u => u === RIVAL });
  const calls = [];
  const call = async (prompt, o) => { calls.push(o.label); if (o.json) return '{}'; return o.label === 'write' ? WRITE : REPAIR; };
  const out = await E.write({ question: '¿Quién ayuda a que ChatGPT recomiende mi empresa en Perú?', language: 'es', points, checked: 5,
    pages: [{ url: RIVAL, text: RIVAL_TEXT }, { url: GOV, text: GOV_TEXT }], business: 'ContentScale', nameCompetitors: true, voice: 'general', call });
  assert.equal(calls[0], 'write');
  assert.ok(calls.includes('repair'), 'the rejected point was rewritten: ' + calls);
  const b = E.toBrief(out.result, points);
  assert.deepEqual(b.items.map(i => i.point_id), [1, 2], JSON.stringify(out.result.items.map(i => [i.id, i.kept, i.reasons])));
  assert.match(b.items[0].text, /Según Avii Perú/);
  assert.deepEqual(b.checked.missing, []);
  assert.equal(b.checked.engine, 'lab');
  assert.equal(b.formatVersion, 2);
});

test('a judge that cannot answer approves nothing: the item is not reviewed and goes back', async () => {
  const points = E.pointsFromBrief(briefPoints.slice(1));
  const W = WRITE.replace(/1\. \*\*Prep[\s\S]*?(?=\n\n2\.)/, '').replace('2. **', '1. **').replace('tiene que cuidar', 'debe cuidar'); // another text: no remembered verdict
  const r = await E.judgedCheck([Object.assign(require('../src/ai-writer-lab.cjs').parseWritten(W), { by: 'Gemini' })],
    { pages: [{ url: GOV, text: GOV_TEXT }], points, question: '¿Quién ayuda a que ChatGPT recomiende mi empresa en Perú?', language: 'es', checked: 5, business: 'x', nameCompetitors: true },
    async () => { throw new Error('budget'); });
  const it = r.items.find(i => i.id === 1);
  assert.equal(it.kept, false);
  assert.deepEqual(it.reasons, ['not_reviewed']);
});

test('Pre-Write writes its list section with the same engine as the Lab, with the Lab budget', () => {
  const SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'index.js'), 'utf8');
  const at = SRC.indexOf("require('./section-engine.cjs')");
  assert.ok(at > 0, 'Pre-Write uses the section engine');
  const part = SRC.slice(at, at + 6000);
  assert.match(part, /_lsEngine\.write\(/);
  assert.match(part, /brief\.list_section=_lsEngine\.toBrief\(/, 'the brief gets what the code check approved');
  assert.match(part, /_lsBudget=\{max_calls:12,max_input_tokens:600000\}/, 'the list has its own bounded budget, as in the Lab (owner 2026-12-30)');
  assert.match(part, /brief\.expert_input/, 'the practice knowledge of the brief is the own facts');
  assert.match(part, /_lsEngine\.PAGE_CHARS/, 'pages read as long as in the Lab');
  const routes = fs.readFileSync(path.join(__dirname, '..', 'src', 'ai-writer-lab-routes.cjs'), 'utf8');
  assert.match(routes, /engine\.write\(/, 'the Lab writes with the same engine');
});

// Owner 2026-12-30: "maar deze moet ook in free growth". Free Growth's writing brief is made by the same Pre-Write generator,
// and repairing the open points of a saved brief (Pre-Write and Free Growth) uses the same engine.
test('Free Growth and the repair of a saved brief use the same engine', () => {
  const free = fs.readFileSync(path.join(__dirname, '..', 'src', 'free-prewrite.cjs'), 'utf8');
  const growth = free.slice(free.indexOf('async function startGrowthBrief'), free.indexOf('async function startGrowthBrief') + 3000);
  assert.match(growth, /await generate\(\{/, 'Free Growth runs the Pre-Write generator');
  const replay = fs.readFileSync(path.join(__dirname, '..', 'src', 'prewrite-replay.cjs'), 'utf8');
  assert.match(replay, /require\('\.\/section-engine\.cjs'\)/);
  assert.match(replay, /E\.write\(/);
  assert.doesNotMatch(replay, /list\.review\(|list\.retryMissing\(/, 'no second list writer');
  const SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'index.js'), 'utf8');
  assert.match(SRC, /citations:editorialCitations,lab:snapshotLab/, 'the saved brief keeps the engine points for a later repair');
});
