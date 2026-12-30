'use strict';
// Owner 2026-12-30: "als de pre write niet goed werkt dan wil ik dat uit pre write en growth hebben. dan hou ik lab en
// google apart". Live briefs #223-#225 kept 2, 2 and 0 list points; the AI Writer Lab approved 5 of 6. Pre-Write (and Free
// Growth, which runs the same generator) no longer write the list section; the brief keeps the AI points with their sources
// and the recipe, and is not marked "not passed" for a missing list.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'index.js'), 'utf8');
const start = src.indexOf("let _lsStage='points'");
const block = src.slice(start, src.indexOf('// Owner', start));

async function run(env) {
  const url = 'https://example.org/seo', evidence = 'De pagina heeft een duidelijke titel en goed leesbare tekst.';
  const calls = [], reads = [];
  const brief = { generation_usage: { calls: [] }, keyword: 'Titel', language: 'nl', ai_answer_merge: { checked: 1, engines: [{ engine: 'google', checked: true, urls: [url] }], points: [{ point: 'Titel', engines: ['google'], sources: [{ engine: 'google', excerpt: evidence }] }] } };
  const deps = { editorialPages: [], editorialCitations: [], brief, language: 'nl', keyword: 'Titel', geminiKey: 'test', GEMINI_MODEL: 'test', _pwbOwnOrigin: '', process: { env },
    require: require('node:module').createRequire(require.resolve('../src/index.js')), console: { warn() {} }, _langPrefix: () => '', extractJsonFromText: JSON.parse,
    _pwbRecordUsage: () => {}, _pwbSkipForBudget: () => '', readResearchPage: async u => { reads.push(u); return { text: (evidence + ' ').repeat(5) }; },
    callGeminiWithFallback: async () => { calls.push(1); return { ok: true, data: { candidates: [{ content: { parts: [{ text: '{}' }] } }] } }; } };
  const out = await new (async () => {}).constructor(...Object.keys(deps), block + '\nreturn editorialPages;')(...Object.values(deps));
  return { brief, calls, reads, editorialPages: out };
}

test('no written list: no model call for it, no list section, the pages are still read for the editor', async () => {
  const r = await run({});
  assert.equal(r.calls.length, 0, 'no list call');
  assert.equal(r.brief.list_section, undefined);
  assert.ok(r.reads.length >= 1, 'the cited pages are read');
  assert.ok(r.editorialPages.length >= 1, 'the editor keeps them');
  const ai = require('../src/prewrite-writer-view.cjs').build(r.brief, { language: 'nl' }).ai;
  assert.equal(ai.ready, null, 'no list to paste');
  assert.ok(ai.recipe, 'the AI points with their sources and the recipe stay');
  const replay = require('../src/prewrite-replay.cjs');
  const b = { ai_quality_check: { ready_for_generation: true, missing: [] } };
  replay.finalize(b);
  assert.equal(b.ai_quality_check.ready_for_generation, true, 'not "not passed" for a missing list');
});

test('PREWRITE_LIST_SECTION=1 turns the written list back on', async () => {
  const r = await run({ PREWRITE_LIST_SECTION: '1' });
  assert.ok(r.calls.length >= 1);
  assert.ok(r.brief.list_section, 'list section written');
});
