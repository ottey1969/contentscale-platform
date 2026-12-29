'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {finish}=require('../src/prewrite-editorial.cjs');
const pages=[{url:'https://example.org/info',text:'Check availability before departure. Seats may be limited.'}];
const brief=()=>({keyword:'reizen',opening_passage:{direct_answer:'Altijd plaats.'},ai_answer:{direct_answer:'Altijd plaats.',key_takeaways:['Geen reservering nodig.']},faq_questions:[{q:'Plaats?',a:'Altijd.'}],schema_advice:{add:['FAQPage']},paa_questions:[{q:'Vooraf?',a:'Ja.'}],list_section:{items:[{heading:'Bekijk de reis',text:'Controleer de beschikbaarheid.',sources:[{url:pages[0].url}]}]}});
const change={id:0,text:'Controleer voor vertrek of er plaats is.',source:1};
test('editor checks top-three proposals against actual copy and stages separate metadata safely',async()=>{
  for(const approved of [false,true]){
    const b=brief();
    b.meta_package={seo_title:'Altijd plaats',h1:'Altijd plaats',meta_description:'Altijd plaats',url_slug:'/reis/'};
    b.competitor_table=[3,4,1].map(rank=>({rank,what_they_have:'Vervoer '+rank,the_gap:'Voor vertrek',what_to_add:'Toon beschikbaarheid '+rank}));
    const original=structuredClone(b.meta_package);
    const prompts=[];
    await finish(b,'nl',pages,async(label,prompt)=>{
      const data=JSON.parse(prompt.split(' Input: ').at(-1));
      prompts.push(data);
      if(label==='quality_editor')return {edits:[{...change,id:data.fields.find(f=>f.kind==='seo_title').id}]};
      return {approved};
    });
    assert.deepEqual(prompts[0].rivals.map(x=>x.rank),[1,3]);
    assert.equal(prompts[1].meta.seo_title,change.text);
    assert.deepEqual(b.meta_package,{...original,seo_title:approved?change.text:original.seo_title});
  }
});

test('duplicate heading and title hold back staged edits even when the model approves',async()=>{
  const b=brief();
  b.meta_package={seo_title:'Reisadvies',h1:'REISADVIES'};
  b.competitor_table=[1,2,3].map(rank=>({rank,what_they_have:'Reisinformatie'}));
  b.click_review={rows:[{rank:1,own:true,readable:true},{rank:2,readable:false},{rank:3,readable:true}]};
  let inputs=[];
  const result=await finish(b,'nl',pages,async(label,prompt)=>{
    inputs.push(JSON.parse(prompt.split(' Input: ').at(-1)));
    return label==='quality_editor'?{edits:[change]}:{approved:true};
  });
  assert.deepEqual(inputs[0].rivals.map(r=>r.rank),[3]);
  assert.equal(result,'rejected');
  assert.equal(b.opening_passage.direct_answer,'Altijd plaats.');
  assert.equal(b.editorial_status,'review_needed');
});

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
    if(mode!=='growth')assert.equal(b.generation_usage.editorial_reason,
      {ok:null,budget:'editor_budget',reject:'readiness',offline:'editor_unavailable'}[mode]);
    assert.deepEqual(calls,['ok','reject'].includes(mode)?['quality_editor','quality_editor_check']:[]);
  }
});

test('owner diagnosis uses recorded facts only and never echoes provider data',()=>{
  const {diagnosis}=require('../src/prewrite-editorial.cjs');
  const old=(calls=[],skipped_calls=[])=>({editorial_status:'review_needed',generation_usage:{calls,cost_guard:{skipped_calls}}});
  assert.match(diagnosis(old([],[{label:'quality_editor_check',reason:'max_calls'}])),/controle.*limiet/i);
  assert.match(diagnosis(old([{label:'quality_editor',finish_reason:'MAX_TOKENS'}])),/afgebroken/i);
  assert.match(diagnosis(old([{label:'quality_editor',finish_reason:'STOP'}])),/onbekend/i);
  assert.match(diagnosis(old()),/onbekend/i);
  assert.equal(diagnosis({}),null);
  assert.doesNotMatch(diagnosis({...old(),generation_usage:{editorial_reason:'PRIVATE'}}),/PRIVATE/);
});

test('editorial stops distinguish invalid proposals, review refusal and missing evidence',async()=>{
  for(const [proposal,verdict,reason] of [
    [{},null,'invalid_proposal'],
    [{edits:[{...change,source:73}]},null,'invalid_source'],
    [{edits:[change]},{approved:false},'rejected'],
    [{edits:[change]},{approved:'true'},'invalid_verdict'],
    [{edits:[change]},null,'check_unavailable']
  ]){
    const b=brief();
    assert.equal(await finish(b,'nl',pages,async label=>label==='quality_editor'?proposal:verdict),reason);
    assert.equal(b.ai_answer.direct_answer,'Altijd plaats.');
  }
  assert.equal(await finish(brief(),'nl',[],assert.fail),'no_evidence');
});

const problem={id:1,reason:'certainty',text:'Houd rekening met beperkte beschikbaarheid.',source:2};
test('targeted revision keeps accepted edits and independently checks only the replacement',async()=>{
  const b=brief(),trace=[],labels=[];
  const responses=[{edits:[change]},{approved:false,issues:[problem]},{approved:true,issues:[]}];
  await finish(b,'nl',pages,async(label,prompt)=>{
    labels.push(label);
    if(labels.length===3){
      assert.equal(b.ai_answer.direct_answer,'Altijd plaats.');
      assert.ok(prompt.includes(problem.text));
      assert.ok(prompt.includes(change.text));
      assert.match(prompt,/Recheck only.*\[1\]/);
    }
    return responses.shift();
  },[],trace);
  assert.deepEqual(labels,['quality_editor','quality_editor_check','quality_editor_recheck']);
  assert.equal(b.ai_answer.direct_answer,change.text);
  assert.equal(b.ai_answer.key_takeaways[0],problem.text);
  assert.equal(b.faq_questions[0].a,'Altijd.');
  assert.deepEqual(trace,[{kind:'summary',number:1,reason:'certainty',attempt:1,ref:'Geen reservering nodig.'}]);
});
test('ambiguous, unsafe or repeatedly rejected repairs never reach copy',async()=>{
  for(const issues of [[problem,problem],[{...problem,id:100}],[{...problem,source:20}],
    [{...problem,reason:'PRIVATE'}],[{...problem,text:'Betaal 500 euro.'}],[problem]]){
    const b=brief(),trace=[];
    let calls=0;
    await finish(b,'nl',pages,async()=>{
      calls++;
      return calls===1?{edits:[change]}:{approved:false,issues};
    },[],trace);
    assert.equal(calls,issues.length===1&&issues[0]===problem?3:2);
    assert.equal(b.editorial_status,'review_needed');
    assert.equal(b.ai_answer.direct_answer,'Altijd plaats.');
    assert.equal(b.ai_answer.key_takeaways[0],'Geen reservering nodig.');
    assert.doesNotMatch(JSON.stringify(trace),/PRIVATE|500|beschikbaarheid/);
  }
});
test('contradictory approval cannot authorize a patch',async()=>{
  const b=brief();
  assert.equal(await finish(b,'nl',pages,async label=>label==='quality_editor'?{edits:[change]}:{approved:true,issues:[problem]}),'invalid_verdict');
  assert.equal(b.editorial_status,'review_needed');
});

test('FREE generator saves approved repairs or reports an unfunded recheck only to the owner',async()=>{
  const src=require('node:fs').readFileSync(require.resolve('../src/index.js'),'utf8');
  const start=src.indexOf('// FREE Pre-Write only. The saved version');
  const code=src.slice(start,src.indexOf('delete brief.click_review;',start));
  for(const budget of [false,true]){
    const b={...brief(),generation_usage:{},ai_quality_check:{ready_for_generation:true}};
    const responses=[{edits:[change]},{approved:false,issues:[problem]},{approved:true,issues:[]}];
    const deps={brief:b,require:require('node:module').createRequire(require.resolve('../src/index.js')),
      publicBrief:{},editorialCitations:[],editorialPages:pages,_pwbOwnPages:[],language:'nl',keyword:b.keyword,
      geminiKey:'test',GEMINI_MODEL:'test',_pwbSkipForBudget:label=>budget&&label==='quality_editor_recheck',
      _pwbUsageSnapshot:()=>({}),_pwbRecordUsage:()=>{},extractJsonFromText:JSON.parse,
      _pwbReadiness:()=>({ready_for_generation:true}),
      callGeminiWithFallback:async(key,body)=>{
        if(responses.length<3)assert.ok(body.generationConfig.responseSchema.properties.issues);
        return {ok:true,data:{candidates:[{content:{parts:[{text:JSON.stringify(responses.shift())}]}}]}};
      }};
    await new (async()=>{}).constructor(...Object.keys(deps),code)(...Object.values(deps));
    assert.equal(b.editorial_status,budget?'review_needed':'revised');
    assert.equal(b.ai_answer.key_takeaways[0],budget?'Geen reservering nodig.':problem.text);
    const note=require('../src/prewrite-editorial.cjs').diagnosis(b);
    if(budget)assert.match(note,/Hercontrole.*limiet.*Samenvatting 1.*te stellig/);
    else assert.equal(note,null);
    assert.doesNotMatch(JSON.stringify(b.generation_usage),/beschikbaarheid/);
  }
});

test('a bad proposal leaves its original text for independent review alongside valid edits',async()=>{
  for(const approved of [true,false]){
    const b=brief();
    let checked;
    await finish(b,'nl',pages,async(label,prompt)=>{
      if(label==='quality_editor')return {edits:[{id:1,text:'Reserveer bij SuperTravelBrand.',source:1},change]};
      checked=JSON.parse(prompt.split(' Input: ').at(-1));
      return {approved};
    });
    assert.equal(checked.fields[0].text,change.text);
    assert.equal(checked.fields[1].text,'Geen reservering nodig.');
    assert.equal(b.opening_passage.direct_answer,approved?change.text:'Altijd plaats.');
    assert.equal(b.ai_answer.key_takeaways[0],'Geen reservering nodig.');
  }
});

test('even a single unsupported name can be replaced after checking the original and rechecking the correction',async()=>{
  const b=brief(),calls=[];
  const replies=[{edits:[{...change,text:'Reserveer bij SuperTravelBrand.'}]},
    {approved:false,issues:[{...change,reason:'certainty'}]},{approved:true,issues:[]}];
  await finish(b,'nl',pages,async(label,prompt)=>{
    calls.push(prompt);
    return replies.shift();
  });
  assert.equal(calls.length,3);
  assert.ok(!calls[1].includes('SuperTravelBrand'));
  assert.ok(calls[2].includes(change.text));
  assert.equal(b.ai_answer.direct_answer,change.text);
});

test('production response schemas bound source IDs to the passages of this request',async()=>{
  const calls=[];
  const b=brief();
  await finish(b,'nl',pages,async(label,prompt,schema)=>{
    const data=JSON.parse(prompt.split(' Input: ').at(-1));
    calls.push({schema,size:data.evidence.length});
    return label==='quality_editor'?{edits:[]}:{approved:true,issues:[]};
  });
  assert.equal(calls.length,2);
  for(const [i,{schema,size}] of calls.entries()){
    const item=schema.properties[i?'issues':'edits'].items;
    assert.equal(item.properties.source.minimum,1);
    assert.equal(item.properties.source.maximum,size);
    assert.ok(item.required.includes('source'));
    if(i)assert.equal(item.properties.source.nullable,true);
  }
  assert.equal(require('../src/prewrite-editorial.cjs').schemas.editor.properties.edits.items.properties.source.maximum,undefined);
});
