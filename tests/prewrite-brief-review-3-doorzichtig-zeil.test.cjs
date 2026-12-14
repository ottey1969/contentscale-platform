'use strict';
// Owner 2026-12-14, second review of the brief "Doorzichtig en transparant zeil" (made after #739, fixture = his copy):
// - "Dikte (vanaf 0.5mm voor buitengebruik)" and "0.5mm tot 1mm" stayed in the takeaways and FAQ: a size counted as
//   supported because the same number stood anywhere in the research (a competitor's product spec, "position: 1").
//   A measurement needs the number with its unit in verified evidence; a competitor's spec is no general standard.
// - The page plan listed "0.3mm … 1mm+" and "625 gr/m², 630 gr/m²" as points to cover: the writer copies those too.
// - Two H2s asked the same question: "Hoe kies je …" (empty, English filler "Explain … clearly") and "Hoe Kiest u …".
// - The action plan named an English "'balance' sectie".
// - SEO title "Transparant zeil kopen? PVC zeil op maat | Dikte": the last part was cut to one word.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const nc = require('../src/prewrite-numeric-claims.cjs');
const polish = require('../src/prewrite-brief-polish.cjs');
const brief = () => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'prewrite-brief-doorzichtig-zeil-3.json'), 'utf8'));

test('a measurement is not supported by a bare number or by a competitor product spec', () => {
  const b = brief();
  b.competitor_table = [{ position: 1, url: 'https://www.afdekzeilen.nl/x', has: 'Transparant PVC raamzeil, dikte 0.5mm, 625 gr/m², 1 rol' }];
  const left = nc.unverifiedNumbers(b);
  const mm = left.filter(x => x.unit === 'mm').map(x => x.number);
  assert.ok(mm.includes('0.5') && mm.includes('1'), 'still to verify: ' + mm.join(','));
  // A verified measurement fact with the same size and unit supports it.
  b.measurement_facts = [{ number: '0.5', measurement: '0,5 mm', evidence_text: 'dikte 0,5 mm', source_url: 'https://example.org' }];
  assert.ok(!nc.unverifiedNumbers(b).some(x => x.number === '0.5' && x.unit === 'mm'));
  // A money amount keeps the earlier rule: the captured competitor rows support it.
  const p = { ai_answer: { key_takeaways: ['Vanaf €25 per meter.'] }, competitor_table: [{ price: '€25' }] };
  assert.equal(nc.unverifiedNumbers(p).length, 0);
});

test('sizes in the page plan need a source too; without one the list leaves the point, the topic stays', () => {
  const b = brief();
  const left = nc.unverifiedNumbers(b);
  assert.ok(left.some(x => x.number === '625' && x.fields.includes('outline_cover')));
  nc.removeUnverified(b, left);
  for (const k of ['page_blueprint', 'definitive_outline']) {
    const sec = b[k].find(x => /eigenschappen/.test(x.h2));
    assert.deepEqual(sec.cover, ['Dikte (in mm) en hun toepassingen', 'Gewicht (in gr/m²) en wat dit zegt over stevigheid', 'UV-bestendigheid: belang voor buitengebruik, levensduur']);
  }
  assert.ok(!b.ai_answer.key_takeaways.some(x => /0\.5mm/.test(x)));
  assert.ok(!b.paa_questions.some(x => /\dmm/.test(x.a)));
});

test('the same question asked twice in the outline becomes one section, in formal Dutch, without English filler', () => {
  const b = brief();
  b.recommended_structure = { must_have_h2s: b.definitive_outline.map(x => x.h2), h2s: b.definitive_outline.map(x => x.h2) };
  polish.polishBrief(b);
  for (const k of ['page_blueprint', 'definitive_outline']) {
    const choose = b[k].filter(x => /kies/i.test(x.h2));
    assert.equal(choose.length, 1, k + ': ' + b[k].map(x => x.h2).join(' / '));
    assert.equal(choose[0].h2, 'Hoe kiest u het juiste transparante zeil?');
    assert.equal(choose[0].cover.length, 3, 'the section with content is kept');
    const i = b[k].indexOf(choose[0]);
    assert.ok(i < b[k].findIndex(x => /Veelgestelde/.test(x.h2)), 'at the place of the first one, before the FAQ');
    assert.ok(b[k].every(x => !/\b(je|jij|jouw)\b/i.test(x.h2)));
    assert.ok(b[k].every(x => !/^Explain /.test(x.purpose)));
  }
  assert.deepEqual(b.recommended_structure.must_have_h2s, b.definitive_outline.map(x => x.h2));
});

test('an empty section keeps a Dutch purpose, and the added choice section is formal', () => {
  const b = { language: 'nl', page_blueprint: [{ h2: 'Onderhoud', purpose: 'Explain Onderhoud clearly and give the reader the practical context needed for this section.', cover: [] }] };
  polish.polishBrief(b);
  assert.doesNotMatch(b.page_blueprint[0].purpose, /Explain|clearly/);
  assert.match(b.page_blueprint[0].purpose, /^Leg /);
  const c = { language: 'nl', search_intent: { primary: 'commercial' }, page_blueprint: [{ h2: 'Wat is zeil?' }, { h2: 'Onderhoud' }] };
  polish.ensureChoiceSection(c);
  assert.equal(c.page_blueprint[1].h2, 'Zo kiest u: criteria om de opties te vergelijken');
});

test('an English section name in a Dutch action step is left out', () => {
  const b = brief();
  polish.polishBrief(b);
  const step = b.action_plan.find(a => /beperkingen/.test(a.action));
  assert.equal(step.action, 'Zorg voor een duidelijke sectie met beperkingen en vergelijkingen om de geloofwaardigheid te verhogen.');
});

test('a shortened SEO title does not keep a part that was cut to its first word', () => {
  const SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'index.js'), 'utf8');
  const trimSrc = SRC.match(/  const _metaTrim=function\(v,max,prefer\)\{[\s\S]*?\n  \};/)[0];
  const ctx = {}; vm.runInNewContext('const _txt=v=>String(v==null?"":v).trim();' + trimSrc + ';this.trim=_metaTrim;', ctx);
  assert.equal(ctx.trim('Transparant zeil kopen? PVC zeil op maat | Dikte & UV-bestendig voor buiten', 60, 60), 'Transparant zeil kopen? PVC zeil op maat');
  // A part that fits whole stays.
  assert.equal(ctx.trim('Transparant zeil kopen | PVC zeil op maat | Dikte en UV voor veranda en bootkap', 60, 60), 'Transparant zeil kopen | PVC zeil op maat');
  assert.equal(ctx.trim('Transparant zeil op maat | ContentScale', 60, 60), 'Transparant zeil op maat | ContentScale');
});
