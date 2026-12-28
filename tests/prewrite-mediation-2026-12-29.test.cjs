'use strict';
// Owner 2026-12-29 ("bouwen"), live brief "Wanneer kies je voor mediation bij een scheiding?" (NL, no website):
// Rijksoverheid.nl was Google #1 but no source; the list said "jou en je partner" in a "u" brief; "advocaat of mediator"
// rows counted as missing while the plan had "Mediation vs. advocaten"; the first FAQ repeated the direct answer.
const test = require('node:test'), assert = require('node:assert/strict');
const LS = require('../src/prewrite-list-section.cjs'), lab = require('../src/ai-writer-lab.cjs'), view = require('../src/prewrite-writer-view.cjs');
const RIJK = 'https://www.rijksoverheid.nl/onderwerpen/scheiden/vraag-en-antwoord/wat-zijn-de-voordelen-van-mediation-als-ik-ga-scheiden';

test('an official page that ranks for the question goes to every point, first; competitors never', () => {
  const ok = u => lab.isOfficialLink(u);
  const pts = LS.withOfficial([{ point: 'a', links: [{ url: 'https://www.government.nl/x' }] }, { point: 'b', links: [] }],
    [{ exact_url: RIJK }], ok, 5, 'nl', [RIJK, 'https://www.mediatorfederatie.example/x']);
  assert.deepEqual(pts.map(p => p.links.map(l => l.url)), [[RIJK, 'https://www.government.nl/x'], [RIJK]]);
  assert.deepEqual(LS.pagesToRead(pts), [RIJK, 'https://www.government.nl/x']);
  const src = require('fs').readFileSync(require.resolve('../src/index.js'), 'utf8');
  assert.match(src, /_edL\.isOfficialLink\(p\.url\)&&!_edSeen\.has\(p\.url\)&&p\.text\.trim\(\)\.length>=200\)\.slice\(0,3\)/, 'the final check gets the official top-10 pages already read');
});

test('the list prompt has the form of address of the brief', () => {
  const p = LS.prompt({ keyword: 'mediation bij scheiding', language: 'nl', points: [{ point: 'x', links: [], sources: [] }], pages: [] });
  assert.match(p, /FORM OF ADDRESS: address the reader formally and the same way everywhere: u\/uw \(never je, jij, jou, jouw\)\./);
  assert.doesNotMatch(LS.prompt({ keyword: 'k', language: 'en', points: [], pages: [] }), /FORM OF ADDRESS/);
});

test('top 10: a comparison matches in any of its words; a named thing must be in the plan', () => {
  const plan = [{ h2: 'Mediation vs. advocaten: een directe vergelijking', write: 'Vergelijkt mediation direct met het inschakelen van afzonderlijke advocaten.', cover: ['Kosten (mediation vs. twee advocaten)', 'Doorlooptijd'] },
    { h2: 'Wanneer is mediation de beste keuze?', write: 'Criteria om te bepalen of mediation geschikt is.', cover: ['Wens om de relatie werkbaar te houden (vooral bij kinderen)'] },
    { h2: 'Wat is mediation bij scheiding?', write: 'De rol van de mediator.', cover: ['Gezamenlijke afspraken over de scheiding'] }];
  assert.ok(view.coverIn('Verklaart het verschil tussen een advocaat en een mediator en wanneer u welke nodig heeft, inclusief de rol van de advocaat bij het indienen van het verzoek bij de rechtbank.', plan, true));
  assert.ok(view.coverIn('Stelt de vraag centraal of mediation of twee advocaten de juiste weg is, wat aangeeft dat de vergelijking een belangrijk aspect is voor zoekers.', plan, true));
  assert.equal(view.coverIn("Introduceert 'KIES Mediation', een specifieke vorm van mediation gericht op het betrekken van kinderen bij de scheiding.", plan, true), '');
  assert.equal(view.coverIn('Explains roof shingle colours, gutter cleaning schedules and chimney flashing repair costs.', plan, true), '');
});

test('a FAQ answer that repeats the direct answer goes; other answers stay', () => {
  const A = 'U kiest voor mediation bij een scheiding wanneer u en uw partner samen respectvol afspraken willen maken met professionele begeleiding.';
  const b = { language: 'nl', keyword: 'wanneer kies je voor mediation bij een scheiding', opening_passage: { direct_answer: A },
    paa_questions: [{ q: 'Wanneer kiest u voor mediation bij een scheiding?', a: A }, { q: 'Wat is het verschil tussen een mediator en een advocaat?', a: 'Een mediator is neutraal; een advocaat behartigt het belang van één partner.' }] };
  assert.deepEqual(view.build(b, { language: 'nl' }).faq.map(x => x.q), ['Wat is het verschil tussen een mediator en een advocaat?']);
});
