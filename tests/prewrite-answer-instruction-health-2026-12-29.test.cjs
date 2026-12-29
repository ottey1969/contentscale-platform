'use strict';
// Live check after PR #925 (2026-12-29), burn-out and mediation (NL, no website). Owner: "als niet klopt automatisch repareren".
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const P = require('../src/prewrite-plain-language.cjs');
const A = require('../src/prewrite-answer-basis.cjs');
const V = require('../src/prewrite-writer-view.cjs');

const ANSWER = 'Herstellen van een burn-out vereist tijd, rust en een zorgvuldige aanpak, omdat u zowel fysiek als mentaal uitgeput bent. Het proces verloopt in verschillende fasen en vraagt om bewuste veranderingen in gedrag en leefstijl. Overweeg om de ondersteunende werking van medicijnen bij het herstel toe te lichten, zoals genoemd in een van de bronnen.';

test('a sentence that instructs the writer is no part of the direct answer', () => {
  assert.ok(P.isInstruction('Overweeg om de ondersteunende werking van medicijnen bij het herstel toe te lichten, zoals genoemd in een van de bronnen.'));
  assert.ok(P.isInstruction('Consider explaining the role of medication.'));
  assert.ok(!P.isInstruction('Rust en structuur helpen bij herstel.'));
  assert.ok(!P.isInstruction('Een bedrijfsarts licht de opbouw van werk toe.'), 'a fact with "licht … toe" in the middle stays');
  assert.strictEqual(P.dropInstructions(ANSWER), ANSWER.replace(/ Overweeg.*$/, ''));
  const v = V.build({ keyword: 'Hoe herstel je van een burn-out?', opening_passage: { direct_answer: ANSWER } }, { language: 'nl' });
  assert.ok(!/Overweeg/.test(v.answer.text), v.answer.text);
  const addition = 'Overweeg om de ondersteunende werking van medicijnen bij het herstel toe te lichten, zoals genoemd in een van de bronnen.';
  assert.strictEqual(A.resolve({ kind: 'potential', addition, why: 'Dit voegt een belangrijk aspect toe.', sources: [] }, ANSWER, [], []), null);
  const src = fs.readFileSync(path.join(__dirname, '../src/index.js'), 'utf8');
  assert.ok(src.includes("_pl.dropInstructions(brief.opening_passage.direct_answer)"));
});

test('on a health topic, what we add needs an official source', () => {
  const b = { keyword: 'Hoe herstel je van een burn-out?', schema_advice: { add: ['MedicalWebPage'] },
    definitive_outline: [{ h2: 'De rol van professionele hulp', cover: ['Huisarts'] }, { h2: 'Gezonde leefstijl tijdens herstel: voeding en beweging', cover: ['Voeding'] }],
    opportunities: [
      { saw: 'Beknopte melding van medicatie.', add: 'Kritische toelichting op medicatie versus kruidige alternatieven zoals passiebloem of rozenwortel.', why: 'Inzicht.', h2: 'De rol van professionele hulp', kind: 'original', sources: [{ rank: 3, url: 'https://supplementen.example/burnout' }] },
      { saw: 'Voeding oppervlakkig.', add: 'Overzicht van magnesium en B-vitamines voor ontregelde bijnieren.', why: 'Cortisol.', h2: 'Gezonde leefstijl tijdens herstel: voeding en beweging', kind: 'confirmed', sources: [{ rank: 2, url: 'https://voedingscoach.example/x' }] },
      { saw: 'Rollen verspreid.', add: 'Overzicht van huisarts, POH-GGZ en bedrijfsarts.', why: 'Duidelijk.', h2: 'De rol van professionele hulp', kind: 'confirmed', sources: [{ rank: 1, url: 'https://www.thuisarts.nl/burn-out' }] }] };
  const v = V.build(b, { language: 'nl' });
  const all = JSON.stringify(v);
  assert.ok(!/passiebloem|bijnieren/.test(all), 'no unofficial health claims as our added value');
  assert.deepStrictEqual(v.opportunities.map(o => o.add), ['Overzicht van huisarts, POH-GGZ en bedrijfsarts.']);
  assert.strictEqual(v.decision.conclusions.find(c => c.label === 'Waarmee we ons onderscheiden').text, 'Overzicht van huisarts, POH-GGZ en bedrijfsarts.');
  const notHealth = V.build({ ...b, keyword: 'Wanneer kies je voor mediation bij een scheiding?', schema_advice: {} }, { language: 'nl' });
  assert.strictEqual(notHealth.opportunities.length, 3, 'other topics keep the old rule');
});

test('a new sentence after a question mark in a heading starts with a capital', () => {
  const v = V.build({ keyword: 'Wanneer kies je voor mediation bij een scheiding?',
    definitive_outline: [{ h2: 'Wanneer is mediation minder geschikt? de grenzen van het proces', cover: ['Machtsongelijkheid'] }] }, { language: 'nl' });
  assert.strictEqual(v.sections[0].h2, 'Wanneer is mediation minder geschikt? De grenzen van het proces');
});
