'use strict';
// Owner 2026-12-12: "eerst alles invullen, dan knoppen om te scannen, nu zie ik eerst de knop, maar heb nog niet alles in
// kunnen vullen" + animations on the buttons. The /audit form reads top-down: 1 basics, 2 data, 3 start (run, save, reset).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '../src/index.js'), 'utf8');
const a = src.indexOf("app.get('/audit', (req, res)");
const page = src.slice(a, src.indexOf('<div class="results" id="results">', a));

test('the buttons come after every input: basics, then data (keywords, source, GSC, AI), then start', () => {
  const pos = id => { const i = page.indexOf('id="' + id + '"'); assert.ok(i > 0, id + ' exists'); return i; };
  const lastInput = Math.max(pos('url'), pos('mode'), pos('auditKeywords'), pos('sourceHtml'), pos('gscUrls'), pos('auditAnswer2'), pos('aiAnswers'));
  for (const id of ['run', 'saveAuditBtn', 'resetBtn', 'forceFresh']) assert.ok(pos(id) > lastInput, id + ' comes after all inputs');
  assert.ok(pos('auditStartBar') > pos('auditEvidenceInputs'));
  assert.match(page, /Stap 1 · Basis/); assert.match(page, /Stap 2 · /); assert.match(page, /Stap 3 · Audit starten/);
  assert.match(page, /<details open>\s*<summary[^>]*>Stap 2 · /, 'step 2 is open so the fields are seen before starting');
});

test('the start bar shows what is filled in and the run button comes alive when the URL is there', () => {
  assert.match(page, /id="auditReadyList"/);
  assert.match(page, /function _auditReadyUpdate\(/);
  assert.match(page, /#run\.ready\{[^}]*animation:auditReady/);
  assert.match(page, /@keyframes auditReady/);
  assert.match(page, /prefers-reduced-motion:reduce/);
});
