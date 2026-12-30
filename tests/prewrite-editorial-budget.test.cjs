'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const src=require('node:fs').readFileSync(require.resolve('../src/index.js'),'utf8');
const start=src.indexOf('const _pwbOptionalGeminiCall=');
const guard=Function('publicBrief','_pwbUsage','_pwbBudget',src.slice(start,src.indexOf('const _pwbSkipForBudget=',start))+'return _pwbBudgetReason');
function setup(n,request={researchOnly:true},limits={}){
  const usage={calls:Array.from({length:n},()=>({})),input_tokens:0,billable_output_tokens:0};
  const check=guard(request,usage,{max_calls:10,max_input_tokens:120000,max_billable_output_tokens:45000,...limits});
  return {usage,check};
}
test('FREE reserves editorial pair and keeps a complete first list pass',()=>{
  const {check,usage}=setup(5);
  for(const label of ['brief_review','paa_answers_retry','plain_opening','opening_evidence','quality_field_optional'])
    assert.ok(check(label),label);
  for(const label of ['prewrite_evidence','list_section','list_review','quality_editor','quality_editor_check']){
    if(label==='list_section')assert.ok(check('ai_merge_text'));
    if(label==='quality_editor')assert.ok(check('list_retry'));
    assert.equal(check(label),'',label);
    usage.calls.push({label});
  }
  assert.equal(usage.calls.length,10);
  assert.equal(check('quality_editor_check'),'max_calls');
});
test('do not start an unfunded pair or suppress core synthesis',()=>{
  assert.ok(setup(7).check('list_section'));
  assert.ok(setup(7).check('list_retry'));
  assert.equal(setup(6).check('list_retry'),'');
  assert.ok(setup(9).check('quality_editor'));
  assert.equal(setup(9).check('quality_editor_check'),'');
  assert.equal(setup(10).check('part1_decision_strategy'),'');
  assert.ok(setup(3,{}, {max_calls:5}).check('prewrite_evidence'));
});
test('soft token headroom is released to the editor without overriding configured limits',()=>{
  const {usage,check}=setup(2);
  usage.input_tokens=119999;
  assert.ok(check('list_retry'));
  usage.input_tokens=120000;
  assert.equal(check('quality_editor_check'),'max_input_tokens');
  usage.input_tokens=0;
  usage.billable_output_tokens=44900;
  assert.ok(check('brief_review'));
  usage.billable_output_tokens=45000;
  assert.equal(check('quality_editor_check'),'max_billable_output_tokens');
});
test('paid Prewrite and Free Growth retain existing call policy',()=>{
  for(const request of [null,{growthContext:{}}]){
    const {check}=setup(9,request);
    for(const label of ['list_retry','list_section','brief_review','quality_core'])assert.equal(check(label),'');
  }
});
test('an early polish pass leaves room for core evidence and list evidence',()=>{
  const {check}=setup(4);
  assert.ok(check('plain_opening'));
  assert.equal(check('evidence_quality_pass1'),'');
});
test('editor reserves the second call even when remaining output is tight',()=>{
  const {check,usage}=setup(8);
  usage.billable_output_tokens=45000-3072;
  assert.ok(check('quality_editor'));
  usage.billable_output_tokens=45000-3072-256;
  assert.equal(check('quality_editor'),'');
});
test('source pages still reach the editor when the list pair cannot be funded',async()=>{
  const start=src.indexOf("let _lsStage='points'");
  const code=src.slice(start,src.indexOf('// Owner',start));
  const url='https://example.org/page',text='Een leesbare pagina met een duidelijke titel. '.repeat(8);
  const brief={keyword:'Titel',language:'nl',ai_answer_merge:{checked:1,
    engines:[{engine:'google',checked:true,urls:[url]}],
    points:[{point:'Titel',engines:['google'],sources:[{engine:'google',excerpt:text}]}]}};
  const deps={brief,language:'nl',geminiKey:'test',editorialPages:[],
    require:require('node:module').createRequire(require.resolve('../src/index.js')),
    _pwbSkipForBudget:setup(7).check,readResearchPage:async()=>({text}),console:{warn(){}}};
  const pages=await new (async()=>{}).constructor(...Object.keys(deps),code+';return editorialPages;')(...Object.values(deps));
  assert.deepEqual(pages,[{url,text}]);
  // 2026-12-30 (owner): Pre-Write writes no list section; the source pages still reach the editor.
  assert.equal(brief.list_section,undefined);
});
test('a targeted recheck can use the last slot but cannot exceed the limit',()=>{
  assert.equal(setup(9).check('quality_editor_recheck'),'');
  assert.equal(setup(10).check('quality_editor_recheck'),'max_calls');
});

test('list verdict can finish when drafting crossed the soft input reserve',()=>{
  const {check,usage}=setup(6);
  usage.input_tokens=71000;
  assert.equal(check('list_section'),'');
  usage.calls.push({});
  usage.input_tokens+=9000;
  assert.equal(check('list_review'),'');
  assert.ok(check('list_retry'));
  usage.input_tokens=119999;
  assert.ok(check('list_review'));
  usage.input_tokens=120000;
  assert.equal(check('list_review'),'max_input_tokens');
  usage.input_tokens=0;
  usage.billable_output_tokens=45000-3328-8192;
  usage.calls.pop();
  assert.ok(check('list_section'),'reserve output for the verdict as well');
});

test('failed extraction can recover and still compare answers after optional polish is deferred',()=>{
 const {usage,check}=setup(5);
 usage.input_tokens=74000;
 assert.ok(check('brief_review'));
 assert.equal(check('evidence_quality_recovery'),'');
 usage.calls.push({});usage.input_tokens+=11000;
 assert.equal(check('prewrite_evidence'),'');
 usage.input_tokens=120000;
 assert.equal(check('prewrite_evidence'),'max_input_tokens');
 assert.equal(check('evidence_quality_recovery'),'max_input_tokens');
 assert.ok(setup(7).check('evidence_quality_recovery'));
 assert.ok(setup(6).check('prewrite_evidence_retry'));
});
test('a recovered FREE brief can still draft and verify its list within the ten-call limit',()=>{
 const {usage,check}=setup(5);
 usage.input_tokens=74000;
 for(const [label,tokens] of [['evidence_quality_recovery',11000],['prewrite_evidence',10000]]){
   assert.equal(check(label),'',label);
   usage.calls.push({label});
   usage.input_tokens+=tokens;

 }
 assert.ok(check('list_section'),'four slots must remain to start a checked list and editorial pair');
 const shorter=setup(6);
 shorter.usage.input_tokens=91000;
 assert.equal(shorter.check('list_section'),'');
 shorter.usage.calls.push({});
 shorter.usage.input_tokens+=7000;
 assert.equal(shorter.check('list_review'),'');
 shorter.usage.input_tokens=120000;
 assert.equal(shorter.check('list_review'),'max_input_tokens');
 assert.equal(shorter.check('evidence_quality_pass1'),'max_input_tokens');
});
