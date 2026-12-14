'use strict';
// Owner 2026-12-14, review of the brief "Doorzichtig en transparant zeil":
// - "Maten zonder bron … ERONDER LATEN VALLEN": measurements (mm, g/m², kg …) in the writer-facing copy need a source page,
//   like money amounts and percentages; "0,5 mm tot 1 mm aanbevolen" came only from AI answers. The frequently asked
//   questions are writer-facing copy too.
// - "EEN VORM, PROFESSIONEEL": one form of address, formal: u/uw in Dutch, usted in Spanish, Sie in German.
// - "De markt … zal waarschijnlijk blijven groeien": an opinion, stays (no change, no test).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const nc = require('../src/prewrite-numeric-claims.cjs');
const lang = require('../src/prewrite-language.cjs');
const brief = () => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'prewrite-brief-doorzichtig-zeil.json'), 'utf8'));

test('measurements without a source are found in quick facts, FAQ answers and hooks', () => {
  const left = nc.unverifiedNumbers(brief());
  const nums = left.map(x => x.number).sort();
  for (const n of ['0.3', '0.5', '0.75', '1']) assert.ok(nums.includes(n), n + ' in ' + nums.join(','));
  const fields = new Set(left.flatMap(x => x.fields));
  for (const f of ['quick_facts', 'paa_questions', 'citation_hook']) assert.ok(fields.has(f), f);
  const half = left.find(x => x.number === '0.5');
  assert.equal(half.unit, 'mm');
});

test('a measurement found next to its unit on a source page is verified; not found, the sentence leaves the copy', () => {
  const b = brief();
  const left = nc.unverifiedNumbers(b);
  const page = { url: 'https://www.dekzeilenshop.nl/nl/maatwerk/transparant-pvc-dekzeil/', title: 'Transparant PVC dekzeil', text: 'Transparant PVC dekzeil op maat, dikte 0,5 mm, gewicht 630 gr/m², met zeilogen. Ook leverbaar in 0,75mm.' };
  const res = nc.verifyOnPages(left, [page]);
  assert.deepEqual(res.verified.map(x => x.number).sort(), ['0.5', '0.75']);
  assert.ok(res.verified.every(x => x.kind === 'measurement' && /mm/.test(x.excerpt)));
  assert.equal(nc.verifyOnPages([{ number: '0.5', text: '0,5 mm', unit: 'mm', fields: ['quick_facts'] }], [{ url: 'x', text: 'Nu 0,5 korting op alles.' }]).verified.length, 0, 'the number without its unit is no source');
  const removed = nc.removeUnverified(b, res.left);
  assert.ok(removed.length > 0);
  const faq = b.paa_questions.find(x => /veranda/.test(x.q));
  assert.ok(faq && !/\b1 mm\b/.test(faq.a), 'the unverified size (1 mm) left the FAQ answer');
  assert.match(faq.a, /0,75 mm/, 'the verified size (0,75 mm) stays');
  assert.ok(!b.quick_facts.some(f => /0,3 mm - 1 mm/.test(f.value)), 'the quick fact without source is gone');
  assert.ok(b.paa_questions.every(x => x.q && x.a), 'an answer left empty takes its question with it');
});

test('the generator keeps verified measurements apart from prices', () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/index.js'), 'utf8');
  assert.match(src, /brief\.price_facts=_res\.verified\.filter\(x=>x\.kind!=='measurement'\)/);
  assert.match(src, /brief\.measurement_facts=_res\.verified\.filter\(x=>x\.kind==='measurement'\)/);
});

test('money and percentages are checked as before', () => {
  const b = { quick_facts: [{ label: 'Prijs', value: '€ 25 per m²' }], meta_package: {} };
  const left = nc.unverifiedNumbers(b);
  assert.ok(left.some(x => x.number === '25' && x.currency === 'EUR'));
});

test('one formal form of address: the contract asks for it and informal leftovers are rewritten', async () => {
  assert.match(lang.contract('nl'), /FORM OF ADDRESS: .*\bu\/uw\b.*never je, jij, jou, jouw/);
  assert.match(lang.contract('es'), /usted/);
  assert.equal(lang.addressRule('en'), '');
  const b = { language: 'nl', meta_package: { h1: 'Doorzichtig zeil: uw complete keuzegids' }, paa_questions: [{ q: 'Welke dikte heb ik nodig?', a: 'Dat hangt af van jouw veranda.' }],
    conclusion: { recommendation: 'Kies je zeil op basis van de toepassing.' }, ai_systems_analysis: { chatgpt: { answer_summary: 'Kies je zeil zorgvuldig.' } } };
  const found = lang.informalLeftovers(b, 'nl').map(x => x.path).sort();
  assert.deepEqual(found, ['conclusion.recommendation', 'paa_questions.0.a'], 'AI answers are quotes and stay as they are');
  let asked = null;
  const r = await lang.repairLanguage(b, 'nl', async (items, name, rule) => { asked = rule; return Object.fromEntries(items.map(x => [x.id, x.text.replace(/\bjouw\b/, 'uw').replace(/^Kies je/, 'Kies uw')])); });
  assert.match(asked, /u\/uw/);
  assert.equal(b.conclusion.recommendation, 'Kies uw zeil op basis van de toepassing.');
  assert.equal(b.paa_questions[0].a, 'Dat hangt af van uw veranda.');
  assert.equal(b.ai_systems_analysis.chatgpt.answer_summary, 'Kies je zeil zorgvuldig.');
  assert.equal(r.informal, 2);
  const src = fs.readFileSync(path.join(__dirname, '../src/index.js'), 'utf8');
  assert.match(src, /_pwbLanguage\.repairLanguage\(brief,language,async function\(items,name,addressRule\)\{/);
  assert.match(src, /\+\(addressRule\?' '\+addressRule:''\)\+/);
});

test('the Dutch Free Pre-Write screen uses the formal form too (u/uw)', () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/free-prewrite.cjs'), 'utf8');
  const hits = [...src.matchAll(/(?<![\p{L}])(?:je|jij|jou|jouw)(?![\p{L}])/giu)].map(m => src.slice(Math.max(0, m.index - 30), m.index + 30));
  assert.deepEqual(hits, []);
  assert.match(src, /Uw site wordt geciteerd, met een andere pagina/);
  assert.match(src, /Hebt u voor een nieuwe pagina/);
});

test('one formal form on the Spanish screen and on the Pre-Write and audit pages (owner: "Spaans en NL en Eng doen")', () => {
  const informalEs = /(?<![\p{L}])(?:tú|tu|tus|ti|TI|RECIBES|recibes|contigo|puedes|quieres|tienes|hiciste|elegiste|podrás|Pega|Escribe|Haz|Usa|Elige|Comprueba|Guarda|Recarga|Inténtalo|Pégalo|Empieza|Reserva|Solicita|Hablas)(?![\p{L}])/u;
  const informalNl = /(?<![\p{L}])(?:je|jij|jou|jouw|jezelf)(?![\p{L}])/iu; // also in capitals ("WAT JE ONTVANGT")
  const src = fs.readFileSync(path.join(__dirname, '../src/free-prewrite.cjs'), 'utf8');
  const esTexts = [...src.matchAll(/'((?:[^'\\]|\\.)*)'/g)].map(m => m[1]).filter(t => /\b(?:el|la|los|las|del|para|una|que|página|búsqueda)\b/.test(t));
  assert.deepEqual(esTexts.filter(t => informalEs.test(t)), []);
  for (const f of ['prewrite-process-page.cjs', 'audit-process-page.cjs']) {
    const COPY = require('../src/' + f).COPY;
    const nl = JSON.stringify(COPY.nl), es = JSON.stringify(COPY.es);
    assert.doesNotMatch(nl, informalNl, f + ' NL');
    assert.doesNotMatch(es, informalEs, f + ' ES');
  }
  assert.match(JSON.stringify(require('../src/prewrite-process-page.cjs').COPY['en-gb']), /price, percentage or measurement/);
  const idx = fs.readFileSync(path.join(__dirname, '../src/index.js'), 'utf8');
  assert.match(idx, /ni su propia oferta\. Compruebe si su sitio/);
});
