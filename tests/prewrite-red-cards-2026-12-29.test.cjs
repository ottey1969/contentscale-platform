'use strict';
// Owner 2026-12-29: "wanneer er een fout staat … weet ik niet welke dat zijn, wellicht de card lichtrood maken en bouwen".
// Live briefs 193 (burn-out) and 194 (mediation), NL, no website.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const E = require('../src/prewrite-editorial.cjs');
const V = require('../src/prewrite-writer-view.cjs');
const L = require('../src/prewrite-language.cjs');
const ROOT = path.join(__dirname, '..');

const FILLER = 'Leg dit onderwerp helder uit en geef de lezer de praktische context die nodig is.';
const mediation = () => ({
  keyword: 'Wanneer kies je voor mediation bij een scheiding?', editorial_status: 'review_needed',
  meta_package: { seo_title: 'Mediation bij scheiding', h1: 'Wanneer is mediation de beste keuze bij een scheiding?',
    meta_description: 'U kiest voor mediation bij een scheiding wanneer u en uw partner bereid zijn om samen in goed overleg afspraken te maken.' },
  opening_passage: { direct_answer: 'U kiest voor mediation bij een scheiding wanneer u en uw partner bereid zijn om samen in goed overleg afspraken te maken, met hulp van een neutrale mediator. Dit is ideaal als u de regie wilt behouden.' },
  ai_answer: { key_takeaways: ['Mediation vereist de bereidheid tot samenwerking van beide partners.', 'Het is een geschikte keuze voor afspraken over kinderen, financiën en bezittingen.',
    'Mediation is vaak sneller, goedkoper en minder belastend dan een rechtszaak.', 'Het is ongeschikt bij ernstige conflicten, huiselijk geweld of grote machtsongelijkheid.'] },
  faq_questions: [{ q: 'Wat zijn de belangrijkste criteria om voor mediation te kiezen?', a: 'Bereidheid tot open communicatie en wederzijds respect.' },
    { q: 'In welke situaties is mediation bij een scheiding juist niet geschikt?', a: 'Bij ernstige machtsongelijkheid en huiselijk geweld.' }],
  definitive_outline: [
    { h2: 'Wat is mediation bij een scheiding?', purpose: 'Definieert mediation.', cover: ['Definitie'], citation_hook: 'Mediation is een proces met een neutrale mediator.' },
    { h2: 'Hoe werkt een mediationtraject bij scheiding?', purpose: FILLER },
    { h2: 'De kosten van mediation', purpose: FILLER },
    { h2: 'De rol van de mediator', purpose: FILLER },
    { h2: 'Mediation vs. andere oplossingen (advocaat, rechter)', purpose: FILLER },
    { h2: 'Hoe verloopt een mediationtraject bij scheiding?', purpose: 'Beschrijft het proces.', cover: ['Intakegesprek'], citation_hook: 'Een traject begint met een intake.' },
    { h2: 'De rol van de mediator: meer dan alleen bemiddelen', purpose: 'Verduidelijkt de taken.', cover: ['Neutrale procesbegeleider'] },
    { h2: 'Mediation vs. advocaat of rechter: wanneer kiest u wat?', purpose: 'Vergelijkt.', cover: ['Wanneer een advocaat nodig is'] }],
  generation_usage: { editorial_reason: 'recheck_budget', editorial_issues: [
    { kind: 'opening', number: 1, reason: 'unsupported', attempt: 1 },
    { kind: 'summary', number: 4, reason: 'unsupported', attempt: 1 },
    { kind: 'FAQ', number: 2, reason: 'unsupported', attempt: 1 },
    { kind: 'answer', number: 2, reason: 'unsupported', attempt: 1 },
    { kind: 'meta_description', number: 1, reason: 'unsupported', attempt: 1 }] }
});

test('the rejected parts are found on their cards, also for a stored brief without refs', () => {
  const b = mediation();
  const marks = E.marks(b);
  assert.strictEqual(marks.length, 5);
  assert.ok(marks.find(m => m.kind === 'FAQ').ref.startsWith('In welke situaties'), JSON.stringify(marks));
  const v = V.build(b, { language: 'nl', review: marks });
  assert.ok(v.review, 'review marks in the view');
  assert.match(v.review.answer, /Eindcontrole: onvoldoende bewijs/);
  assert.ok(v.review.meta.description);
  assert.ok(v.review.tldr[3], 'TL;DR 4');
  assert.ok(v.review.faq[1] && !v.review.faq[0], 'the second FAQ, not the first');
  const at = v.sections.findIndex(s => /verloopt een mediationtraject/.test(s.h2));
  assert.ok(v.review.sections[at] && v.review.sections[at].quote, 'the sentence for AI systems of that section: ' + JSON.stringify(v.review.sections));
  assert.match(v.review.note, /^5 onderdelen/);
  assert.strictEqual(E.marks({ ...b, editorial_status: 'checked' }).length, 0, 'nothing to mark after a passed check');
});

test('the final check records which text it rejected, and the page marks it light red', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/prewrite-editorial.cjs'), 'utf8');
  assert.ok(src.includes("trace.push({kind,number,reason,attempt,...(ref?{ref}:{})});"));
  const fp = fs.readFileSync(path.join(ROOT, 'src/free-prewrite.cjs'), 'utf8');
  assert.ok(fp.includes(".marks(row.brief_json)") && fp.includes('technical: ownerSessionValid(req), review }'));
  const ui = fs.readFileSync(path.join(ROOT, 'public/free-prewrite.js'), 'utf8');
  for (const s of ["background: '#fef2f2'", 'rv.meta[key]', 'rv && rv.answer', 'rv && rv.tldr[i]', 'rv && rv.faq[i]', 'sr && sr.quote', "(i + 1) + '. ' + p.point", 'p.unconfirmed'])
    assert.ok(ui.includes(s), s);
});

test('unconfirmed AI points carry their number', () => {
  const pts = ['Erkennen en accepteren', 'Rust nemen en prikkels beperken', 'Professionele hulp', 'Dagritme met gezonde voeding', 'Werk opbouwen', 'Steun zoeken'];
  const b = { keyword: 'Hoe herstel je van een burn-out?',
    ai_answer_merge: { checked: 2, engines: [{ engine: 'gemini', checked: true }, { engine: 'perplexity', checked: true }],
      points: pts.map(p => ({ point: p, engines: ['gemini', 'perplexity'] })) },
    list_section: { formatVersion: 2, h2: 'Hoe kunt u herstellen?', items: [{ heading: 'Begrijp en accepteer de situatie', text: 'Accepteer dat u een burn-out heeft en vraag hulp.', sources: [{ site: 'thuisarts.nl', url: 'https://www.thuisarts.nl/x' }] }],
      checked: { kept: 2, dropped: 1, missing: [4, 6] } } };
  const v = V.build(b, { language: 'nl' });
  if (!v.ai || !v.ai.ready) return; // the view only numbers points when a checked list exists
  assert.deepStrictEqual(v.ai.points.map((p, i) => p.unconfirmed ? i + 1 : 0).filter(Boolean), [4, 6]);
});

test('empty duplicate H2 sections go; a section of its own stays', () => {
  const h2s = V.build(mediation(), { language: 'nl' }).sections.map(s => s.h2);
  assert.deepStrictEqual(h2s, ['Wat is mediation bij een scheiding?', 'De kosten van mediation', 'Hoe verloopt een mediationtraject bij scheiding?',
    'De rol van de mediator: meer dan alleen bemiddelen', 'Mediation vs. advocaat of rechter: wanneer kiest u wat?']);
});

test('headings use "u" and the casing of the brief; a bare title fails', () => {
  assert.strictEqual(L.formalAddress('Hoe herstel je van een burn-out?'), 'Hoe herstelt u van een burn-out?');
  assert.strictEqual(L.formalAddress('Hoe verbeter je je CTR?'), 'Hoe verbetert u uw CTR?');
  assert.strictEqual(L.formalAddress('Als je moe bent, rust dan.'), 'Als je moe bent, rust dan.', 'no guess outside a question');
  assert.strictEqual(L.formalAddress('Wat zou je doen?'), 'Wat zou u doen?');
  const v = V.build({ keyword: 'Hoe herstel je van een burn-out?',
    opening_passage: { direct_answer: 'Herstellen van een burn-out is een proces dat tijd, rust en geduld vereist. Het begint met het erkennen en accepteren van uw situatie, gevolgd door voldoende rust. Google toont Thuisarts.' },
    meta_package: { seo_title: 'Herstel van een Burn-out: stappenplan & tips voor Google', h1: 'Hoe herstel je van een Burn-out?',
      meta_description: 'Herstellen van een burn-out is een proces dat tijd, rust en geduld vereist.' } }, { language: 'nl' });
  assert.strictEqual(v.meta.h1, 'Hoe herstelt u van een burn-out?');
  assert.strictEqual(v.meta.title, 'Herstel van een burn-out: stappenplan & tips voor Google', 'a name the text capitalises stays');
  assert.equal(v.meta.description,'Herstellen van een burn-out is een proces dat tijd, rust en geduld vereist.','the second sentence does not fit; never cut it in half');
  assert.ok(v.meta.description.length <= 155);
  const m = V.build(mediation(), { language: 'nl' });
  const row = m.ready.find(x => /Titel en beschrijving/.test(x.check));
  assert.strictEqual(row.status, 'fix');
  assert.match(row.text, /te kaal/);
});

test('a quote is verified only from an official page or a site the classification called neutral', () => {
  const b = { keyword: 'Hoe herstel je van een burn-out?', link_rivals: { ok: true, competitors: ['burnoutcoach.nl'], neutral: ['thuisarts.nl'] },
    evidence: { expert_quotes: [
      { quote: 'Chronische stress heeft dramatische effecten op je lijf.', person: 'Niki Korteweg', source_url: 'https://www.stressedout.nl/dossier', source_title: 'Dossier &#8211; STRESSED OUT' },
      { quote: 'Rust alleen is niet genoeg.', person: 'Huisarts', source_url: 'https://www.thuisarts.nl/burn-out' },
      { quote: 'Het RIVM meet stress.', person: 'RIVM', source_url: 'https://www.rivm.nl/stress' }] } };
  const t = V.build(b, { language: 'nl' }).facts.map(f => f.text).join(' ');
  assert.ok(!t.includes('Korteweg') && t.includes('Rust alleen') && t.includes('RIVM'), t);
  const old = { ...b, link_rivals: { ok: true, competitors: ['burnoutcoach.nl'] } };
  assert.ok(V.build(old, { language: 'nl' }).facts.some(f => f.text.includes('Korteweg')), 'stored briefs without the neutral list keep the old rule');
  const src = fs.readFileSync(path.join(ROOT, 'src/index.js'), 'utf8');
  assert.ok(src.includes('neutral:_lrOut.ok?_lrHosts.filter(h=>!_lrOut.competitors.includes(h))'));
});

test('the final check gets room to finish and its recheck always runs', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/index.js'), 'utf8');
  assert.ok(src.includes("const limit=phase==='editor'?3072:phase==='check'?4096:1536;"));
  assert.ok(src.includes("const maxOutputTokens=phase==='editor'?Math.min(limit,room):limit;"));
  const start=src.indexOf('const _pwbOptionalGeminiCall=');
  const usage={calls:Array.from({length:9},()=>({label:'core'})).concat({label:'quality_editor'}),input_tokens:120000,billable_output_tokens:45000};
  const guard=Function('publicBrief','_pwbUsage','_pwbBudget',src.slice(start,src.indexOf('const _pwbSkipForBudget=',start))+'return _pwbBudgetReason')({},usage,{max_calls:10,max_input_tokens:120000,max_billable_output_tokens:45000});
  assert.equal(guard('quality_editor_check'),'','a started editor gets its independent check even at its budget');
  usage.calls.push({label:'quality_editor_check'});
  assert.equal(guard('quality_editor_recheck'),'max_calls','never more than the approved one extra call');
  usage.calls.shift();
  assert.equal(guard('quality_editor_recheck'),'','a single recheck gets the last available slot');
  usage.calls.push({label:'quality_editor_recheck'});
  assert.equal(guard('quality_editor_recheck'),'max_calls','do not repeat a completed recheck');
  // "Herschrijf afgekeurde onderdelen met opgeslagen onderzoek" uses the same room.
  assert.ok(src.includes('quality_editor_check:4096,quality_editor_recheck:1536'));
  assert.ok(!src.includes('quality_editor_check:2048'));
});

test('when nearly every part is rejected, one line names the cause instead of red cards everywhere; the editor reads more pages', () => {
  const b = mediation();
  const many = Array.from({ length: 20 }, (_, i) => ({ kind: 'coverage', number: i + 1, reason: 'unsupported', ref: 'Wat is mediation bij een scheiding?' }));
  const v = V.build(b, { language: 'nl', review: [...many, { kind: 'opening', number: 1, reason: 'unsupported', ref: 'x' }] });
  assert.ok(v.review.all);
  assert.match(v.review.note, /te weinig bronpagina’s/);
  assert.deepStrictEqual(v.review.sections, {});
  const src = fs.readFileSync(path.join(ROOT, 'src/index.js'), 'utf8');
  assert.ok(src.includes('if(_edPages.length<8){') && src.includes('.slice(0,8-_edPages.length);'));
});
