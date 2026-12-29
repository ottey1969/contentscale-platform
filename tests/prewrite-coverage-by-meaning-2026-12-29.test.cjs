'use strict';
// Owner 2026-12-29: top-10 coverage said "Ontbreekt nog in ons plan" for topics the plan covered in other words. The
// generator now names the H2 of its own plan that covers each page, judged by meaning, inside the existing call.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const V = require('../src/prewrite-writer-view.cjs');

const plan = [{ h2: 'Stap 2: rust nemen en prikkels verminderen', cover: ['Schermtijd'] }, { h2: 'Stap 3: professionele hulp zoeken', cover: ['Huisarts'] }];
const row = (rank, has, inPlan) => ({ rank, domain: 'x' + rank + '.nl', exact_url: 'https://x' + rank + '.nl/a', what_they_have: has, ...(inPlan !== undefined ? { in_our_plan: inPlan } : {}) });

test('a top-10 topic covered by meaning counts as in the plan; a named H2 that is not in the plan does not', () => {
  const b = { keyword: 'Hoe herstel je van een burn-out?', definitive_outline: plan, competitor_table: [
    row(5, "Legt burn-out uit als een 'hardwareprobleem' en benadrukt het rustig beginnen en eindigen van de dag.", 'Stap 2: rust nemen en prikkels verminderen'),
    row(8, 'Noemt cognitieve gedragstherapie en mindfulness als behandelingen.', ''),
    row(9, 'Noemt cognitieve gedragstherapie en mindfulness als behandelingen.', 'Stap 7: therapie'),
    row(10, 'Noemt cognitieve gedragstherapie en mindfulness als behandelingen.')] };
  const c = V.build(b, { language: 'nl' }).coverage;
  assert.deepStrictEqual(c.map(x => [x.rank, !!x.inPlan]), [[5, true], [8, false], [9, false], [10, false]]);
});

test('the generator is asked for in_our_plan and the field survives the rebuild of competitor rows', () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/index.js'), 'utf8');
  assert.ok(src.includes('- in_our_plan: the exact h2 from your definitive_outline that covers what_they_have, judged by meaning'));
  assert.ok(src.includes('competitor_insights: array of {rank, what_they_have, the_gap, what_to_add, in_our_plan}'));
  assert.ok(src.includes("...(typeof m.in_our_plan==='string'?{in_our_plan:m.in_our_plan.trim().slice(0,200)}:{})"));
  assert.ok(src.includes("...(typeof ins.in_our_plan==='string'?{in_our_plan:ins.in_our_plan.slice(0,200)}:{})"));
});

test('a title or H1 that is only the question is not sent to the evidence check; a claim is', () => {
  const E = require('../src/prewrite-editorial.cjs');
  const kinds = b => E.collect(b).fields.map(f => f.kind);
  const q = kinds({ meta_package: { seo_title: 'Hoe herstelt u van een burn-out?', h1: 'Hoe herstelt u van een burn-out?', meta_description: 'Herstel kost tijd en rust.' } });
  assert.deepStrictEqual(q, ['meta_description']);
  const c = kinds({ meta_package: { seo_title: 'Burn-out herstel in 3 maanden?', h1: 'Burn-out herstel: stappenplan en tips', meta_description: 'Herstel kost tijd.' } });
  assert.deepStrictEqual(c, ['seo_title', 'h1', 'meta_description']);
});

test('a heading named from the proposed plan still counts when the final plan renamed it (live brief 199)', () => {
  const final = ['Wat is een burn-out?', 'De fasen van burn-out herstel', 'Praktische stappen voor herstel', 'De rol van professionele hulp', 'Terugval preventie en duurzaam herstel'].map(h2 => ({ h2, cover: ['x'] }));
  const names = ['Stappenplan voor herstel', 'Praktische tips en adviezen', 'Zelfzorg en preventie', 'Leren anders denken en handelen', 'Stap 7: therapie'];
  const b = { keyword: 'Hoe herstel je van een burn-out?', definitive_outline: final,
    competitor_table: names.map((n, i) => ({ rank: i + 1, domain: 'p' + i + '.nl', exact_url: 'https://p' + i + '.nl/a', what_they_have: 'Iets over cognitieve gedragstherapie en mindfulness.', in_our_plan: n })) };
  assert.deepStrictEqual(V.build(b, { language: 'nl' }).coverage.map(x => !!x.inPlan), [true, true, true, false, false]);
});
