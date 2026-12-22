'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const source=()=>require('../src/prewrite-source-extraction.cjs');
const corpus=Array.from({length:13},(_,i)=>({url:'https://example.org/'+i,title:'Example',text:'Evidence from page '+i,authority:{authority_class:'primary'}}));
const candidate=(obj,finishReason='STOP')=>({finishReason,content:{parts:[{text:typeof obj==='string'?obj:JSON.stringify(obj)}]}});
const empty={statistics:[],expert_quotes:[],expert_insights:[]};
test('a broken first response triggers one smaller structured retry on the same 13 sources',async()=>{
 const {request,decode}=source();
 const first=request(corpus,'pass1','test',2000);
 const retry=request(corpus,'recovery','test',2000);
 for(const row of corpus)assert.ok(retry.prompt.includes(row.text));
 assert.ok(retry.schema.properties.statistics.maxItems<first.schema.properties.statistics.maxItems);
 const bad=decode(candidate('{"statistics":['),corpus);
 assert.equal(bad.ok,false);
 let calls=0;
 const result=await require('../src/prewrite-recovery.cjs').recoverExtraction(bad,async()=>{
  calls++;
  return decode(candidate({...empty,statistics:[{source_id:13,evidence_text:'Evidence from page 12',supports:'test'}]}),corpus);
 });
 assert.equal(calls,1);
 assert.equal(result.obj.statistics[0].source_url,corpus[12].url);
});
test('only explicit complete results count, never truncated JSON, missing arrays or foreign references',()=>{
 const {decode}=source();
 assert.ok(decode(candidate(empty),corpus).ok);
 assert.equal(decode(candidate(empty,'MAX_TOKENS'),corpus).ok,false);
 for(const obj of [{}, {...empty,expert_quotes:null}, {...empty,statistics:[{source_id:14,evidence_text:'test',supports:'t'}]}])
  assert.equal(decode(candidate(obj),corpus).ok,false);
});
test('a tight comparison prompt retains every complete answer before distributing space by rank',()=>{
 const observations=['google','chatgpt','perplexity','claude','copilot'].map(engine=>({engine,checked:true,validation_status:'valid',answer_excerpt:'text '.repeat(700)+engine}));
 const top10=Array.from({length:10},(_,i)=>({rank:i+1}));
 const prompt=require('../src/prewrite-evidence-call.cjs').buildPrompt({observations,top10,scrapes:top10.map(()=>({text:'page '.repeat(5000)})),maxChars:44000});
 assert.ok(prompt.length<=44000);
 for(const o of observations)assert.ok(prompt.includes(o.answer_excerpt));
 for(const r of top10)assert.ok(prompt.includes('[rank '+r.rank+']'));
});
test('the comparison must have a complete answer structure to count as answered',()=>{
 const {complete}=require('../src/prewrite-evidence-call.cjs');
 const valid=JSON.stringify({section_basis:[],opportunities:[],ai_answer_merge:{points:[]}});
 assert.ok(complete(valid,'STOP'));
 for(const invalid of ['{}',valid.slice(0,-1),'null'])assert.equal(complete(invalid,'STOP'),null);
 assert.equal(complete(valid,'MAX_TOKENS'),null);
});
test('live generator path retries incomplete comparisons once, keeps the five answers and records failed attempts',async()=>{
 const fs=require('node:fs');
 const src=fs.readFileSync(require.resolve('../src/index.js'),'utf8');
 const start=src.indexOf("let _ev={},_evCall='skipped'");
 const code=src.slice(start,src.indexOf('const _evSections=',start));
 const observations=['google','chatgpt','perplexity','claude','copilot'].map(engine=>({engine,checked:true,validation_status:'valid',answer_excerpt:'text '.repeat(700)+engine}));
 const top10=Array.from({length:10},(_,i)=>({rank:i+1}));
 const valid={section_basis:[],opportunities:[],ai_answer_merge:{points:[]}};
 const calls=[],usage=[];
 const budget=src.slice(src.indexOf('const _pwbOptionalGeminiCall='),src.indexOf('const _pwbSkipForBudget='));
 const counters={input_tokens:74000,billable_output_tokens:9000,calls:[{},{}],attempted_calls:2};
 const limits={max_input_tokens:120000,max_billable_output_tokens:45000,max_calls:10};
 const guard=Function('publicBrief','_pwbUsage','_pwbBudget',budget+'return _pwbBudgetReason;')({researchOnly:true},counters,limits);
 const deps={require:require('node:module').createRequire(require.resolve('../src/index.js')),
  publicBrief:{researchOnly:true},geminiKey:'test',_pwbSkipForBudget:guard,_pwbBudget:limits,
  _pwbUsage:counters,_sbOutline:[],_langPrefix:()=>'',language:'nl',keyword:'test',brief:{},
  _pwbAiResearch:{observations},top10,compScrapes:top10.map(()=>({text:'page '.repeat(5000)})),GEMINI_MODEL:'test',
  _pwbRecordUsage:label=>{usage.push(label);counters.calls.push({label});counters.input_tokens+=11000;counters.billable_output_tokens+=6000;},
  callGeminiWithFallback:async(key,body)=>{
    calls.push(body.contents[0].parts[0].text);
    return {ok:true,data:{candidates:[candidate(valid,calls.length===1?'MAX_TOKENS':'STOP')]}};
  }};
 const run=new (async()=>{}).constructor(...Object.keys(deps),code+';return _evCall;');
 assert.equal(await run(...Object.values(deps)),'answered');
 assert.deepEqual(usage,['prewrite_evidence','prewrite_evidence_retry']);
 for(const prompt of calls){
  for(const row of observations)assert.ok(prompt.includes(row.answer_excerpt));
  for(const row of top10)assert.ok(prompt.includes('[rank '+row.rank+']'));
 }
});
test('FREE server sends the response schema on both passes and verifies only a complete extraction',async()=>{
 const src=require('node:fs').readFileSync(require.resolve('../src/index.js'),'utf8');
 const first=src.indexOf('const _pwbExtractEvidence=async');
 const run=src.indexOf('let _pwbEvidenceExtraction=await');
 const code=src.slice(first,src.indexOf('const _pwbVerifiedStats=',first))+
   src.slice(run,src.indexOf('// If direct expert evidence',run));
 const requests=[],verified=[],labels=[];
 const deps={require:require('node:module').createRequire(require.resolve('../src/index.js')),
  publicBrief:{researchOnly:true},keyword:'test',language:'nl',geminiKey:'test',_langPrefix:()=>'',
  _pwbCompactCall:null,_pwbCorpusMap:new Map(corpus.map(p=>[p.url,p])),_pwbUsage:{attempted_calls:0},
  _pwbBriefPrimary:'test',_pwbBriefFallback:'test',_pwbSkipForBudget:()=>'',_pwbRecordUsage:label=>labels.push(label),
  recovery:require('../src/prewrite-recovery.cjs'),_pwbVerifyExtraction:x=>verified.push(x),
  callGeminiWithFallback:async(key,body)=>{
   requests.push(body);
   return {ok:true,data:{candidates:[candidate(requests.length===1?'{"statistics":[':empty)]}};
  }};
 await new (async()=>{}).constructor(...Object.keys(deps),code)(...Object.values(deps));
 assert.deepEqual(labels,['evidence_quality_pass1','evidence_quality_recovery']);
 assert.deepEqual(verified,[{ok:true,error:'',obj:empty}]);
 assert.deepEqual(requests.map(r=>r.generationConfig.responseSchema.properties.statistics.maxItems),[5,2]);
});
