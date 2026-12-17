'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const {recoverExtraction, retrySearch, mergeAnswers, coverage}=require('../src/prewrite-recovery.cjs');
test('retry only failed searches once per category',async()=>{
  const calls=[];
  await retrySearch({statistics:{attempted:true,queries:['data']},expert_quotes:{attempted:true,successful:true,queries:['quote']}},(...args)=>calls.push(args));
  assert.deepEqual(calls,[['statistics','data']]);
});
test('keep guard and successes, retry failed extraction once',async()=>{
  let calls=0;
  const retry=async()=>{calls++;return {ok:true}};
  for(const result of [{ok:true},{ok:false,error:'cost guard'}])assert.equal(await recoverExtraction(result,retry),result);
  assert.equal((await recoverExtraction({ok:false,error:'invalid JSON'},retry)).ok,true);
  assert.equal(calls,1);
});
test('repair only requested questions with matching support, preserve originals',()=>{
  const old=[{q:'Where?',a:'Mindelo'}];
  const context='The market opens on Monday.';
  const rows=[{id:1,a:'On Monday.',support:context},{id:2,a:'In 2029.',support:context},{id:3,a:'April',support:'Invented'}];
  assert.deepEqual(mergeAnswers(old,['When?','Year?','Month?'],rows,context),[...old,{q:'When?',a:'On Monday.'}]);
});
test('coverage shows the exact remaining count, and accepts verified zero after complete research',()=>{
  assert.equal(coverage({successful:true},8,6,8,false),2);
  assert.equal(coverage({successful:true},8,8,8,false),0);
  assert.equal(coverage({successful:true},8,1,8,true),0);
});
test('one evidence notice and the precise unanswered question in three languages',()=>{
  const source=require('node:fs').readFileSync(__dirname+'/../public/free-prewrite.js','utf8');
  const notices=Function('return '+source.slice(source.indexOf('function qualityNotices('),source.indexOf('function plan(result)')))();
  for(const [lang,word] of [['nl','nog'],['en','more'],['es','más']]){
    const brief={ai_quality_check:{unanswered_questions:['When?']},evidence_research:{remaining:{statistics:2},statistics:{source_pages_checked:6}}};
    const result=notices({brief,not_passed:{missing:['evidence_research','evidence_quality','paa_answers']}},{names:{paa_answers:'FAQ'}},lang);
    assert.equal(result.length,2);
    assert.ok(result[0].includes(word));
    assert.match(result[1],/When\?/);
  }
});
