'use strict';
// Owner 2026-12-05 "owner ook free growth admin": the owner overview and the Free Growth admin get the same dark
// animated look as the free tools; ghost buttons on the dark background stay readable.
const test=require('node:test');
const assert=require('node:assert/strict');
const t=require('../src/tool-theme.cjs');
test('owner overview and Free Growth admin are themed',()=>{
 for(const p of ['/owner','/owner/','/free-growth/admin'])assert.equal(t.shouldTheme(p),true,p);
 for(const p of ['/owners','/api/owner/overview','/admin'])assert.equal(t.shouldTheme(p),false,p);
 assert.match(t.CSS,/:is\(button,\.btn\)\.ghost:not\(/);
});
