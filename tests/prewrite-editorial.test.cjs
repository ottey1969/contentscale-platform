'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {finish}=require('../src/prewrite-editorial.cjs');
const pages=[{url:'https://example.org/info',text:'Check availability before departure. Seats may be limited.'}];
const brief=()=>({keyword:'reizen',opening_passage:{direct_answer:'Altijd plaats.'},ai_answer:{direct_answer:'Altijd plaats.',key_takeaways:['Geen reservering nodig.']},faq_questions:[{q:'Plaats?',a:'Altijd.'}],schema_advice:{add:['FAQPage']},paa_questions:[{q:'Vooraf?',a:'Ja.'}],list_section:{items:[{heading:'Bekijk de reis',text:'Controleer de beschikbaarheid.',sources:[{url:pages[0].url}]}]}});
const change={id:0,text:'Controleer voor vertrek of er plaats is.',source:1};
test('review sees list, schema and FAQ and checks exact edit before release',async()=>{
  const b=brief();
  await finish(b,'nl',pages,async(label,prompt)=>{
    assert.match(prompt,/FAQPage/);assert.match(prompt,/Bekijk de reis/);assert.match(prompt,/Plaats\?/);
    if(label==='quality_editor')return {edits:[change]};
    assert.ok(prompt.includes(change.text));assert.equal(b.ai_answer.direct_answer,'Altijd plaats.');
    return {approved:true};
  });
  assert.equal(b.opening_passage.direct_answer,change.text);
  assert.equal(b.ai_answer.direct_answer,change.text);
  assert.equal(b.editorial_status,'revised');
});
test('no partial edits when rejected, budget exhausted or proposal invalid',async()=>{
  for(const edit of [change,{...change,text:'Betaal 500 euro.'},{...change,source:99},{...change,id:-1},{...change,text:'Bezoek https://example.org'}]){
    const b=brief();
    await finish(b,'nl',pages,async label=>label==='quality_editor'?{edits:[edit]}:edit===change?{approved:false}:{approved:true});
    assert.equal(b.ai_answer.direct_answer,'Altijd plaats.');
    assert.equal(b.editorial_status,'review_needed');
  }
  for(const response of [null,{}, {approved:'true'}]){
    const b=brief();await finish(b,'nl',pages,async label=>label==='quality_editor'?{edits:[change]}:response);
    assert.equal(b.editorial_status,'review_needed');
  }
});
test('ranking competitor cannot support edits',async()=>{
  const b=brief();b.competitor_table=[{domain:'example.org',exact_url:pages[0].url}];
  await finish(b,'nl',pages,async label=>label==='quality_editor'?{edits:[change]}:{approved:true});
  assert.equal(b.editorial_status,'review_needed');
});

test('incomplete review is visible to writers in each language',()=>{
  const view=require('../src/prewrite-writer-view.cjs');
  for(const [language,match] of [['nl',/Eindcontrole/],['en',/Final review/],['es',/Revisión final/]]){
    const b={...brief(),language,editorial_status:'review_needed'};
    assert.match(view.text(view.build(b,{language})),match);
  }
});
test('editorial instructions cover actionable advice and source conflicts in list generation',()=>{
  const prompt=require('../src/prewrite-list-section.cjs').prompt({points:[],pages:[]});
  assert.match(prompt,/current primary/i);
  assert.match(prompt,/concrete action/i);
});

test('production FREE path rechecks readiness, respects budget and leaves Growth alone',async()=>{
  const src=require('node:fs').readFileSync(require.resolve('../src/index.js'),'utf8');
  const start=src.indexOf('// FREE Pre-Write only. The saved version');
  assert.ok(start>0);
  const code=src.slice(start,src.indexOf('delete brief.click_review;',start));
  for(const mode of ['ok','budget','reject','growth','offline']){
    const b={...brief(),generation_usage:{},ai_quality_check:{ready_for_generation:true}};
    const calls=[];
    const deps={brief:b,require:require('node:module').createRequire(require.resolve('../src/index.js')),
      publicBrief:{growthContext:mode==='growth'},editorialCitations:[],editorialPages:pages,_pwbOwnPages:[],language:'nl',keyword:b.keyword,
      geminiKey:'test',GEMINI_MODEL:'test',_pwbSkipForBudget:()=>mode==='budget',_pwbUsageSnapshot:()=>({}),
      _pwbRecordUsage:label=>calls.push(label),extractJsonFromText:JSON.parse,
      _pwbReadiness:()=>({ready_for_generation:mode!=='reject'}),
      callGeminiWithFallback:async()=>{
        if(mode==='offline')throw Error('unavailable');
        const text=JSON.stringify(calls.length?{approved:true}:{edits:[change]});
        return {ok:true,data:{candidates:[{content:{parts:[{text}]}}]}};
      }};
    await new (async()=>{}).constructor(...Object.keys(deps),code)(...Object.values(deps));
    assert.equal(b.editorial_status,mode==='growth'?undefined:mode==='ok'?'revised':'review_needed');
    assert.equal(b.opening_passage.direct_answer,mode==='ok'?change.text:'Altijd plaats.');
    assert.deepEqual(calls,['ok','reject'].includes(mode)?['quality_editor','quality_editor_check']:[]);
  }
});
