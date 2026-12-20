'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../src/growth-free/routes.cjs'),'utf8');
test('Free Growth does not call saved AI answers independent engine checks or rankings',()=>{
 assert.match(source,/of 5 stored answers/);
 // Owner 2026-12-20: the long provenance paragraph is internal and goes; the two claims that matter stay on the page:
 // the numbers are source counts, not ranking positions, and only supplied answers count as checked.
 assert.doesNotMatch(source,/AI answer provenance/);
 assert.match(source,/Not a ranking position/);
 assert.match(source,/are only marked checked when their actual responses are supplied/);
 assert.doesNotMatch(source,/of 5 checked'\+\(x\.checked===5\?' · complete'/);
});
