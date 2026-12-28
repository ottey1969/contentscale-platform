'use strict';
// Owner 2026-12-29 ("wat is dit als je zegt dat het werkt, ben je echt bezig? eerlijk?"): in a free brief without a website,
// competitors left out, the final editor had two pages and the second check called every one of 44 text parts
// "onvoldoende bewijs", shown to the owner as one long line.
const test = require('node:test'), assert = require('node:assert/strict');
const E = require('../src/prewrite-editorial.cjs');

test('the editor gets up to four more readable pages that are no competitor, forum or document', () => {
  const src = require('fs').readFileSync(require.resolve('../src/index.js'), 'utf8');
  const at = src.indexOf('let _edPages=editorialPages;'), call = src.indexOf('reason=await editor.finish(candidate,language,[..._edPages,..._pwbOwnPages],');
  assert.ok(at > 0 && call > at, 'before the final editor runs');
  const part = src.slice(at, call);
  assert.match(part, /if\(_edPages\.length<4\)/);
  assert.match(part, /!_edLab\.isForum\(u\)&&!_edLab\.isDocument\(u\)&&\(_edLab\.isOfficialLink\(u\)\|\|\(_edOk&&!_edRival\(u\)\)\)/, 'official, or neutral by the classification');
  assert.match(part, /readResearchPage\(u,8000\)/); assert.match(part, /\.slice\(0,4\)/);
  assert.match(src, /editorial_issues:editorialIssues,editorial_pages:_edPagesCount,/);
});

test('an all-unsupported rejection is one line with the cause; other rejections keep their details', () => {
  const issues = n => Array.from({ length: n }, (_, i) => ({ kind: 'summary', number: i + 1, attempt: 1, reason: 'unsupported' }));
  assert.equal(E.diagnosis({ editorial_status: 'review_needed', generation_usage: { editorial_reason: 'rejected', editorial_pages: 2, editorial_issues: issues(44) } }),
    "De tweede controle keurde de voorgestelde tekst af. Alle 44 tekstdelen hadden onvoldoende bewijs in de 2 gelezen bronpagina's: te weinig leesbare bronnen die geen concurrent zijn. De tekst van de brief is niet aangepast.");
  const mixed = E.diagnosis({ editorial_status: 'review_needed', generation_usage: { editorial_reason: 'rejected', editorial_issues: [...issues(4), { kind: 'summary', number: 5, attempt: 1, reason: 'certainty' }] } });
  assert.match(mixed, /^De tweede controle keurde de voorgestelde tekst af\. · /); assert.match(mixed, /te stellig/);
});
