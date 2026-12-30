'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { finish, marks } = require('../src/prewrite-editorial.cjs');
const pages = [{url:'https://example.org/info',text:'Check availability before departure. Seats may be limited.'}];
const makeBrief = () => ({
  keyword:'reizen',
  opening_passage:{direct_answer:'Altijd plaats.'},
  ai_answer:{direct_answer:'Altijd plaats.',key_takeaways:['Geen reservering nodig.','U hebt gegarandeerd plaats.']},
  faq_questions:[],paa_questions:[]
});
const good = {id:1,reason:'certainty',text:'Houd rekening met beperkte beschikbaarheid.',source:2};
const bad = {id:2,reason:'unsupported',text:'Betaal 500 euro.',source:2};
test('a grounded repair survives an unrelated invalid repair only after independent recheck',async()=>{
  for(const failure of [bad,{...bad,source:99},{id:2,reason:'unsupported',source:null}]){
    const b=makeBrief(), trace=[], labels=[];
    const reason=await finish(b,'nl',pages,async(label,prompt)=>{
      labels.push(label);
      if(label==='quality_editor')return {edits:[]};
      if(label==='quality_editor_check')return {approved:false,issues:[good,failure]};
      assert.match(prompt,/Recheck only.*\[1\]/);
      assert.ok(!prompt.includes('Betaal 500 euro.'));
      assert.equal(b.ai_answer.key_takeaways[0],'Geen reservering nodig.');
      return {approved:true,issues:[]};
    },[],trace);
    assert.deepEqual(labels,['quality_editor','quality_editor_check','quality_editor_recheck']);
    assert.equal(reason,'partial_repair');
    assert.equal(b.editorial_status,'review_needed');
    assert.deepEqual(b.ai_answer.key_takeaways,[good.text,'U hebt gegarandeerd plaats.']);
    b.generation_usage={editorial_issues:trace};
    assert.deepEqual(marks(b).map(({kind,number,reason})=>({kind,number,reason})),[{kind:'summary',number:2,reason:'unsupported'}]);
  }
});
test('a failed or ambiguous recheck never releases staged partial corrections',async()=>{
  for(const verdict of [null,{approved:false,issues:[good]},{approved:true,issues:[good]},{approved:false,issues:[{id:2,reason:'unsupported'}]}]){
    const b=makeBrief(),original=structuredClone(b), trace=[];
    await finish(b,'nl',pages,async label=>label==='quality_editor'?{edits:[]}:
      label==='quality_editor_check'?{approved:false,issues:[good,bad]}:verdict,[],trace);
    assert.equal(b.editorial_status,'review_needed');
    assert.deepEqual(b.ai_answer,original.ai_answer);
  }
});
test('a rejected direct answer uses the opening card and a stable original reference',async()=>{
  const b=makeBrief(), trace=[];
  await finish(b,'nl',pages,async label=>label==='quality_editor'?{edits:[]}:
    {approved:false,issues:[{id:0,reason:'unsupported',source:null}]},[],trace);
  b.generation_usage={editorial_issues:trace};
  assert.deepEqual(marks(b),[{kind:'opening',number:1,reason:'unsupported',ref:'Altijd plaats.'}]);
});
const responses=()=>[{edits:[]},{approved:false,issues:[good,bad]},{approved:true,issues:[]}];
test('production generator saves partial repairs behind readiness and preserves unresolved red marks',async()=>{
  const src=require('node:fs').readFileSync(require.resolve('../src/index.js'),'utf8');
  const start=src.indexOf('// FREE Pre-Write only. The saved version');
  const code=src.slice(start,src.indexOf('delete brief.click_review;',start));
  for(const ready of [true,false]){
    const b={...makeBrief(),generation_usage:{},ai_quality_check:{ready_for_generation:true}};
    const replies=responses();
    const deps={brief:b,require:require('node:module').createRequire(require.resolve('../src/index.js')),
      publicBrief:{},editorialCitations:[],editorialPages:pages,_pwbOwnPages:[],language:'nl',keyword:b.keyword,
      geminiKey:'test',GEMINI_MODEL:'test',_pwbSkipForBudget:()=>false,_pwbUsageSnapshot:()=>({}),
      _pwbRecordUsage:()=>{},extractJsonFromText:JSON.parse,_pwbReadiness:()=>({ready_for_generation:ready}),
      callGeminiWithFallback:async()=>({ok:true,data:{candidates:[{content:{parts:[{text:JSON.stringify(replies.shift())}]}}]}})};
    await new (async()=>{}).constructor(...Object.keys(deps),code)(...Object.values(deps));
    assert.equal(b.editorial_status,'review_needed');
    assert.equal(b.generation_usage.editorial_reason,ready?'partial_repair':'readiness');
    assert.equal(b.ai_answer.key_takeaways[0],ready?good.text:'Geen reservering nodig.');
    assert.deepEqual(marks(b).map(x=>x.number),ready?[2]:[1,2]);
  }
});
test('replay saves only validated partial repair and keeps remaining failures retryable',async()=>{
  for(const ready of [true,false]){
    const b={...makeBrief(),editorial_status:'review_needed',ai_quality_check:{ready_for_generation:true},
      generation_usage:{snapshot:{version:1,pages,own:[],citations:[]},editorial_issues:[
        {kind:'summary',number:1,reason:'certainty',attempt:1},
        {kind:'summary',number:2,reason:'unsupported',attempt:1}]}};
    const replies=responses();
    const replay=require('../src/prewrite-replay.cjs');
    const result=await replay.rewrite(b,{keyword:b.keyword,language:'nl',readiness:()=>({ready_for_generation:ready}),ask:async()=>replies.shift()});
    assert.equal(result.editorial_status,'review_needed');
    assert.equal(result.generation_usage.editorial_reason,ready?'partial_repair':'readiness');
    assert.equal(result.ai_answer.key_takeaways[0],ready?good.text:'Geen reservering nodig.');
    assert.deepEqual(marks(result).map(x=>x.number),ready?[2]:[1,2]);
    if(ready)assert.equal(replay.available(result),true);
  }
});

test('editor and independent verifier explicitly require original wording and preserve an identical literal question title and H1',async()=>{
  const b=makeBrief();
  b.keyword='Hoe vindt u beschikbare plaatsen?';
  b.meta_package={seo_title:b.keyword,h1:b.keyword};
  const labels=[];
  const reason=await finish(b,'nl',pages,async(label,prompt)=>{
    labels.push(label);
    assert.match(prompt,/ten consecutive words/i,'both calls know the deterministic copying constraint');
    return label==='quality_editor'?{edits:[]}:{approved:true,issues:[]};
  });
  assert.deepEqual(labels,['quality_editor','quality_editor_check']);
  assert.equal(reason,undefined);
  assert.equal(b.editorial_status,'checked');
  assert.equal(b.meta_package.h1,b.keyword);
});

test('the independent editor sees relevant passages late on a readable page, not only its first eighteen sentences',async()=>{
  const late='Rain gardens benefit from permeable soil that allows water to drain.';
  const page={url:'https://example.org/rain',text:Array.from({length:25},(_,i)=>'This introductory note concerns unrelated garden decoration number '+i+'.').join(' ')+' '+late};
  const b={keyword:'How do rain gardens drain?',opening_passage:{direct_answer:'Rain gardens use permeable soil to drain water.'}};
  const out=await finish(b,'en',[page],async(label,prompt)=>{
    const ctx=JSON.parse(prompt.split(' Input: ').at(-1));
    assert.ok(ctx.evidence.some(e=>e.url===page.url&&e.quote===late));
    assert.ok(ctx.evidence.length<=18,'respect the existing per-page cap');
    return label==='quality_editor'?{edits:[]}:{approved:true,issues:[]};
  });
  assert.equal(out,undefined);
  assert.equal(b.editorial_status,'checked');
});

test('the editor separates a topic or research instruction from factual claims without exempting facts in those slots',async()=>{
  const b={keyword:'Rain gardens',meta_package:{seo_title:'Rain gardens: a practical guide'},opening_passage:{direct_answer:'Rain gardens collect rainwater.'},definitive_outline:[{h2:'Soil types',purpose:'Explain what to verify about soil types.',cover:['Soil type comparison','Guaranteed drainage in 2 days']}]};
  const out=await finish(b,'en',pages,async(label,prompt)=>{
    assert.match(prompt,/claim-free topic labels and research instructions/i);
    assert.match(prompt,/every factual assertion in any slot still requires numbered evidence/i);
    return label==='quality_editor'?{edits:[]}:{approved:false,issues:[{id:3,reason:'unsupported',source:null}]};
  });
  assert.equal(out,'rejected');
  assert.equal(b.editorial_status,'review_needed');
});
