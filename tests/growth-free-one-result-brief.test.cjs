'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const ui=fs.readFileSync(path.join(__dirname,'../src/growth-free/routes.cjs'),'utf8');
const {ROWS}=require('../src/growth-free/ui-texts.cjs');
test('One compact Growth result gives one optional evidence-backed brief and one action',()=>{
 assert.match(ui,/function growthBriefHtml\(s,d\)/);
 assert.match(ui,/ONE RESEARCH · ONE RESULT/);
 assert.match(ui,/id="growthOneBrief"/);
 assert.match(ui,/id="growthBriefDetails"/);
 for(const heading of ['Instruction:','Placement:','Evidence behind this instruction:','Evaluation:'])assert.ok(ui.includes(heading),heading);
 assert.ok(!ui.includes("<strong>What:</strong>"));
 assert.match(ui,/Sources and details per topic/); // owner 2026-11-20: plain words, moved to the evidence at the bottom
 assert.doesNotMatch(ui,/What, where, how and why/);
 assert.match(ui,/h\+=growthBriefHtml\(s,d\)/);
 assert.match(ui,/cockpitInner\(NOW_CTX,chosen\)/);
 assert.match(ui,/if\(published\|\|hasConcepts\|\|\(chosen&&!blocker&&canWrite\)\)/);
});
test('Five system answers are consolidated and their detail collapsed unless explicitly opened',()=>{
 assert.match(ui,/id="freeAiResearch"/);
 assert.match(ui,/<details class="card growth-ai-prominent"/);
 assert.match(ui,/AI research · /);
 assert.match(ui,/\/5 saved answers/);
 assert.match(ui,/if\(el\.matches\('details'\)\)el\.open=true/);
 assert.match(ui,/if\(aiPanel\)aiPanel\.open=true/);
});
test('Brief only proposes evidence-supported topics, with source links and safe blocked-state messages',()=>{
 assert.match(ui,/x\.recommended&&x\.writable!==false/);
 assert.match(ui,/Do not publish new content based on these observations yet/);
 assert.match(ui,/Verified editorial priorities/);
 assert.match(ui,/Other observations for editorial review/);
 assert.match(ui,/Copy full editor \/ external AI brief/);
 assert.match(ui,/wireCompleteBrief\(s\.gaps,s,d\)/);
 assert.match(ui,/function gapBrief\(g,s,all(?:,d)?\)/); // d (saved check data) was added in #500
 assert.match(ui,/esc\(e\.url\)/);
 assert.match(ui,/No verified content improvement/);
 assert.match(ui,/The top Google pages do not agree, so there is no firm advice/); // plain-language outcome (owner 2026-11-20)
 assert.match(ui,/Keep the page unchanged for now/);
});
test('Result brief labels have EN/NL/ES translations',()=>{
 const keys=['ONE RESEARCH · ONE RESULT','Open the Growth brief','What, where, how and why','AI research'];
 for(const k of keys){const row=ROWS.find(r=>r[0]===k);assert.ok(row,k);assert.equal(row.length,3);assert.ok(row.slice(1).every(Boolean))}
});

test('an empty comparison reports missing evidence instead of Google disagreement',()=>{
 const start=ui.indexOf('function rankingEvidenceProblem(s)');
 const end=ui.indexOf('function prioritiesHtml',start);
 const outcome=new Function(ui.slice(start,end)+';return outcomeOf')();
 const check=(checked)=>outcome({decision:'DATA_BLOCKED',checked},{});
 assert.match(check({ranking_pages_read:0}).title,/No ranking pages/);
 assert.match(check({ranking_pages_read:0,google_lookup_status:'OPTIONAL_PROVIDER_UNAVAILABLE',google_lookup_error:'HTTP_429'}).line,/unavailable.*429/);
 assert.match(check({ranking_pages_read:0,google_lookup_status:'OPTIONAL_PROVIDER_UNAVAILABLE',google_lookup_error:'HTTP_400',google_lookup_failure:'CREDITS_EXHAUSTED'}).line,/insufficient search credits.*400/);
 assert.match(check({ranking_pages_read:0,ranking_results_considered:5}).line,/could be read/);
 assert.match(check({ranking_pages_read:1}).title,/Only one/);
 assert.match(check({ranking_pages_read:3}).title,/do not agree/);
});
