'use strict';
// Owner 2026-12-13: the pasted Gemini answer (doorzichtig zeil, 9 sources) was used, yet the report showed
// "Google AI Overview / Gemini · NIET GECONTROLEERD". The generator copied "not checked" from its template and the language
// pass made it Dutch; only the English "not checked" was replaced by the real answer. A checked system now shows its answer
// whenever the generator's summary is a status in any language instead of a summary.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'index.js'), 'utf8');
const fn = name => { const i = SRC.indexOf('function ' + name + '('); assert.ok(i > 0, name); let d = 0; const j = SRC.indexOf('{', i); for (let k = j; k < SRC.length; k++) { if (SRC[k] === '{') d++; else if (SRC[k] === '}' && --d === 0) return SRC.slice(i, k + 1); } throw Error(name); };
const ctx = { _prewriteBriefResearch: { isValidAnswer: () => true }, _PWB_AI_ENGINES_V506: ['google_aio', 'chatgpt', 'perplexity', 'claude', 'copilot'] };
const helper = SRC.match(/const _PWB_NOT_CHECKED_TEXT_V506=[^\n]+/);
vm.runInNewContext([helper ? helper[0] : '', fn('_pwbBriefQueryV506'), fn('_pwbAiEvidenceStateV506'), fn('_pwbExtractHttpsV506'), fn('_pwbCanonicalizeAiAnalysisV506'), 'this.canon=_pwbCanonicalizeAiAnalysisV506;'].join('\n'), ctx);

const ANSWER = 'ANSWER:\nDoorzichtig zeil is een flexibel, waterdicht materiaal dat licht doorlaat.\n\nRESOURCES:\nhttps://www.afdekzeilwinkel.nl/zeildoek/transparant-pvc-raamzeil/\nhttps://verandazeil.com/doorzichtig-zeil-voor-je-overkapping/';
const run = summary => { const b = { keyword: 'doorzichtig zeil', ai_system_evidence: { google_aio: { checked: true, source: 'manual', text: ANSWER, google_source: 'gemini' } }, ai_systems_analysis: { google_aio: { answer_summary: summary } } }; ctx.canon(b); return b.ai_systems_analysis.google_aio; };

test('a "not checked" status in any language is replaced by the pasted answer', () => {
  for (const s of ['NIET GECONTROLEERD', 'Niet onderzocht', 'NOT CHECKED', 'Not checked.', 'No comprobado', 'NO INVESTIGADO', 'Nicht geprüft', 'Non vérifié', 'n/a', '-', '']) {
    const g = run(s);
    assert.equal(g.answer_summary, 'Doorzichtig zeil is een flexibel, waterdicht materiaal dat licht doorlaat.', JSON.stringify(s));
    assert.equal(g.citation_sources.length, 2);
  }
});

test('a real summary from the generator is kept', () => {
  assert.equal(run('Gemini legt uit wat doorzichtig zeil is en waar je het gebruikt.').answer_summary, 'Gemini legt uit wat doorzichtig zeil is en waar je het gebruikt.');
});

test('a system without an answer stays "not checked"', () => {
  const b = { keyword: 'k', ai_system_evidence: {}, ai_systems_analysis: { claude: { answer_summary: 'Invented.' } } }; ctx.canon(b);
  assert.equal(b.ai_systems_analysis.claude.checked, false);
  assert.equal(b.ai_systems_analysis.claude.answer_summary, 'NOT CHECKED');
});
