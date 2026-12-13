'use strict';
// Owner 2026-12-14 sent the Dutch research-only brief "Doorzichtig en transparant zeil" for a full review
// (tests/fixtures/prewrite-brief-doorzichtig-zeil.json is that brief, unchanged). Found:
// 1. Title Case left in Dutch: "uw complete Keuzegids", "Waar Let U Op Bij de Aankoop?", "Onderhoud en Levensduur".
// 2. The action plan named internal fields ('page_blueprint', 'quick_facts'), asked for external links while there were
//    none, named a 'use_cases' section that does not exist and gave the page another title than the H1.
// 3. The research-only reason was English in a Dutch brief.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const polish = require('../src/prewrite-brief-polish.cjs');
const brief = () => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'prewrite-brief-doorzichtig-zeil.json'), 'utf8'));

test('1. Dutch headings in sentence case; acronyms and names keep their capitals', () => {
  const b = polish.polishBrief(brief());
  assert.equal(b.meta_package.h1, 'Doorzichtig en transparant zeil: uw complete keuzegids');
  const h2 = b.page_blueprint.map(x => x.h2);
  assert.ok(h2.includes('Waar let u op bij de aankoop?'), h2.join(' | '));
  assert.ok(h2.includes('Onderhoud en levensduur'));
  assert.ok(h2.includes('Soorten transparante zeilen: PVC vs. PE en meer'), 'PVC and PE stay');
  assert.deepEqual(b.definitive_outline.map(x => x.h2), h2);
  assert.equal(polish.sentenceCase('Zeil kopen bij Praxis | ZeilShop', 'Te koop bij Praxis in de winkel.'), 'Zeil kopen bij Praxis | ZeilShop', 'a name and the brand part stay');
});

test('2. the action plan in plain words, without empty or missing sections, with the H1 as title', () => {
  const b = polish.polishBrief(brief());
  const steps = b.action_plan.map(a => a.action);
  assert.deepEqual(b.action_plan.map(a => a.step), steps.map((_, i) => i + 1), 'steps numbered again');
  for (const s of steps) assert.doesNotMatch(s, /\b[a-z]+_[a-z_]+\b|use_cases|'conclusion'/, s);
  assert.ok(!steps.some(s => /externe (links|bronnen)/i.test(s)), 'no external links step: there are none');
  assert.ok(steps.includes("Creëer een nieuwe pagina met de titel 'Doorzichtig en transparant zeil: uw complete keuzegids'."));
  assert.ok(steps.includes('Integreer het openingsantwoord, de snelle feiten en de veelgestelde vragen verbatim in de content.'));
  assert.ok(steps.includes('Schrijf de conclusie om de gebruiker te helpen bij de uiteindelijke beslissing.'));
  const again = polish.polishBrief(JSON.parse(JSON.stringify(b)));
  assert.deepEqual(again.action_plan, b.action_plan, 'safe to run twice');
});

test('3. the research-only reason is in the language of the brief', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'index.js'), 'utf8');
  const at = src.indexOf('if(_pwbResearchOnly){'), part = src.slice(at, at + 1200);
  assert.match(part, /nl:'Alleen onderzoek: er is geen website opgegeven/);
  assert.match(part, /es:'Solo investigación: no se indicó ningún sitio web/);
  assert.match(part, /\[String\(brief\.language\|\|language\|\|''\)\.slice\(0,2\)\.toLowerCase\(\)\]/);
});
