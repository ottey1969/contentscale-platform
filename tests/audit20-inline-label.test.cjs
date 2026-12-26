'use strict';
const assert=require('node:assert/strict');
const {patch}=require('../scripts/fix-audit20-inline-label.cjs');
const broken=String.raw`'<button id="audit20-interest-btn">Yes — I\\'m interested in the 20-Page Audit</button>';`;
const source='const html='+broken+'\nconst other='+broken;
assert.throws(()=>new Function(source),SyntaxError);
const fixed=patch(source);
assert.equal((fixed.match(/Yes — Interested in the 20-Page Audit/g)||[]).length,2);
assert(!fixed.includes("I\\'m interested"));
assert.doesNotThrow(()=>new Function(fixed));
assert.throws(()=>patch('no such button'));
// Owner source already repaired (#728): the safe label stays, nothing to patch, no error.
const repaired='<button id="audit20-interest-btn">Yes — Interested in the 20-Page Audit</button>';
assert.equal(patch(repaired),repaired);
assert.throws(()=>patch('<button id="audit20-interest-btn">Something else</button>'));
console.log('PASS: both injected Audit 20 CTA templates repaired, browser JavaScript parse valid');
