'use strict';
// Owner 2026-12-12: "kijk nog ondertussen even diep na of er geen andere problemen zijn" (Spanish brief "Chat IA para adultos").
// a. "Write the FAQ answers and ensure the opening passage is a direct answer" became "…and aims to support the opening
//    passage is…": the guarantee softening also rewrote instructions to the writer (action plan, section purpose).
// b. A research-only brief showed "Some site evidence is still missing" under "Relevant offers from your site".
// c. google.com/goto redirects were listed as sources.
// d. A competitor row whose "what to add" is "N/A, as this competitor serves a different intent" and a quick fact without a
//    value reached the writer.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '../src/index.js'), 'utf8');
const ui = fs.readFileSync(path.join(__dirname, '../public/free-prewrite.js'), 'utf8');
const research = require('../src/prewrite-brief-research.cjs');
const quality = require('../src/prewrite-quality.cjs');

test('a. instructions to the writer keep "ensure"; page text is still softened', () => {
  const def = src.match(/const _softenInstruction=function\(v\)\{[\s\S]*?\n {2}\};/);
  assert.ok(def, 'instruction softening defined');
  const soften = new Function('_txt', def[0] + '; return _softenInstruction;')(v => String(v || '').trim());
  assert.equal(soften('Write the FAQ answers and ensure the opening passage is a direct answer.'), 'Write the FAQ answers and ensure the opening passage is a direct answer.');
  assert.equal(soften('Our method guarantees first place.'), 'Our method can support first place.');
  assert.match(src, /return Object\.assign\(\{\},a,\{action:_softenInstruction\(raw\)\}\);/);
  assert.equal((src.match(/purpose:_softenInstruction\(x\.purpose\),citation_hook:_soften\(x\.citation_hook\)/g) || []).length, 2);
});

test('b. a research-only brief shows no "offers from your site" section', () => {
  assert.match(ui, /if \(offerText && !\(result && result\.research_only\) && b\.offer_research && Object\.hasOwn\(offerText, b\.offer_research\.state\)\)/);
});

test('c. Google redirect pages are no source', () => {
  assert.ok(research.NOT_A_SOURCE.test('https://www.google.com/goto?url=CAESgQEBxCJF1yHlV6grfhMbo6&gsessionid=pLFKW'));
  assert.ok(!research.NOT_A_SOURCE.test('https://help.openai.com/es-419/articles/12652064-age-prediction-in-chatgpt'));
});

test('d. the writer gets no competitor row without anything to add and no quick fact without a value', () => {
  const brief = { language: 'es', keyword: 'chat ia para adultos',
    quick_facts: [{ label: 'Audiencia Principal', value: 'Usuarios adultos (18+)' }, { label: 'Regulación Relevante (España)', value: '' }],
    competitor_table: [{ rank: 4, what_they_have: 'Ofrece chat.', the_gap: 'Sin privacidad.', what_to_add: 'Explica la privacidad.' },
      { rank: 8, what_they_have: 'Chatbot educativo.', the_gap: 'Otra intención.', what_to_add: 'N/A, as this competitor serves a different, non-erotic intent.' },
      { rank: 9, what_they_have: 'x', the_gap: 'y', what_to_add: 'No aplica.' }] };
  const writer = quality.writerBrief(brief);
  assert.deepEqual(writer.quick_facts.map(f => f.label), ['Audiencia Principal']);
  assert.deepEqual(writer.competition_gaps.map(g => g.position), [4]);
});
