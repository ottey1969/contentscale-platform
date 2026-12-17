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
const { extendStats, questionSources }=require('../src/prewrite-recovery.cjs');
const questions=['What should I be careful of in Cape Verde?','How safe is Mindelo Cape Verde?','Which is the nicest Cape Verde island?'];
test('Mindelo 7/8: read a new page before counting it, never count failed or duplicate URLs',async()=>{
  const urls=new Set(Array.from({length:8},(_,i)=>'https://example.org/'+i));
  const corpus=new Map([...urls].slice(0,7).map(url=>[url,{url}]));
  const search=async()=>[...urls,'https://example.org/8','https://example.org/9'];
  await extendStats(urls,corpus,new Set(urls),search,async url=>url.endsWith('/9')?{url}:null);
  assert.equal(corpus.size,8);
  assert.ok(urls.has('https://example.org/9'));
  await extendStats(urls,corpus,new Set(),()=>assert.fail(),()=>assert.fail());
});
test('Mindelo: safety requires official text, shared pages read once, no answer based on a snippet',async()=>{
  const gov='https://www.gov.uk/travel', blog='https://blog.example/safe';
  let reads=0;
  const pages=await questionSources(questions,async()=>[blog,gov],async url=>{
    reads++; return url===gov?{url,text:'Mindelo Cape Verde safety advice for visitors.'}:null;
  });
  assert.equal(reads,2);
  assert.equal(pages[0].url,gov);
  assert.equal(pages[1].url,gov);
  const rows=[{id:1,a:'A claim',support:'A generic description'},{id:2,a:'Check the advice.',support:'Mindelo Cape Verde safety advice'}];
  assert.deepEqual(mergeAnswers([],questions,rows,'A generic description',pages).map(x=>x.q),[questions[1]]);
});
test('country advice alone cannot justify a city-level safety claim',()=>{
  const support='Cape Verde has national guidance for visitors.';
  const rows=[{id:1,a:'Mindelo is safe.',support}];
  const pages={0:{url:'https://www.gov.uk/travel',text:support}};
  assert.deepEqual(mergeAnswers([],[questions[1]],rows,'',pages),[]);
});
test('prefer local guidance over the first nationwide result for Mindelo',async()=>{
  const national='https://www.gov.uk/travel',local='https://travel.gc.ca/destinations/cabo-verde';
  const pages=await questionSources([questions[1]],async()=>[national,local],async url=>({url,text:url===national?'Cape Verde travel guidance':'Mindelo markets in Cape Verde'}));
  assert.equal(pages[0].url,local);
});
test('Mindelo preference keeps two options with separate source passages and rejects mismatched support',async()=>{
  const q=questions[2], urls=['https://example.org/a','https://example.org/b'];
  const texts=['São Vicente in Cape Verde is known for music.','Santo Antão is a Cape Verde island for hiking.'];
  const sources=await questionSources([q],async()=>urls,async url=>({url,text:texts[urls.indexOf(url)]}));
  const choices=[{name:'São Vicente',interest:'music',support:texts[0]},{name:'Santo Antão',interest:'hiking',support:texts[1]}];
  const answer=()=>mergeAnswers([],[q],[{id:1,choices}],'',sources);
  assert.match(answer()[0].a,/São Vicente.*music.*Santo Antão.*hiking/);
  assert.deepEqual(answer()[0].references.map(r=>r.url),urls);
  choices[1].support=texts[0];
  assert.deepEqual(answer(),[]);
  choices[1].support=texts[1];
  assert.deepEqual(mergeAnswers([],['Which is the safest island?'],[{id:1,choices}],'',sources),[]);
  assert.deepEqual(mergeAnswers([],[q],[{id:1,a:'Sal is the nicest island.',support:texts[0]}],'',sources),[]);
});
test('4/8: continue beyond four blocked URLs, without counting them or repeating attempts',async()=>{
  const original=Array.from({length:8},(_,i)=>'https://example.org/'+i);
  const candidates=new Set(original), attempted=new Set(original);
  const corpus=new Map(original.slice(0,4).map(url=>[url,{url}]));
  const extra=original.map(url=>url+'-extra');
  const seen=[];
  await extendStats(candidates,corpus,attempted,async()=>extra,async url=>{
    seen.push(url);
    return extra.indexOf(url)>=4 ? {url} : null;
  });
  assert.equal(corpus.size,8);
  assert.deepEqual(seen,extra);
});
test('official safety passage supports precautions even when the answer call is skipped',async()=>{
  const {travelPrecautions}=require('../src/prewrite-recovery.cjs');
  const url='https://www.gov.uk/foreign-travel-advice/cape-verde/safety-and-security';
  const text='The crime rate in Cape Verde is generally low, but can include pickpocketing, bag snatching, burglary and muggings. You can protect yourself by keeping your belongings in sight at bars and restaurants.';
  const answer=await travelPrecautions(questions[0],'en',async u=>({url:u,text}));
  assert.equal(answer.url,url);
  assert.match(answer.a,/pickpocketing/);
  assert.match(answer.a,/belongings/);
  assert.ok(text.includes(answer.excerpt));
  for(const invalid of [null,{url,text:'No recent cases of pickpocketing in Cape Verde.'},{url,text:text.replace('Cape Verde','Greece')},{url:'https://example.org',text}]){
    assert.equal(await travelPrecautions(questions[0],'en',async()=>invalid),null);
  }
  assert.equal(await travelPrecautions(questions[1],'en',async()=>({url,text})),null);
});
test('a second statistics query can complete a short batch without rereading failed URLs',async()=>{
  const urls=Array.from({length:8},(_,i)=>'https://example.org/'+i);
  const candidates=new Set(urls), tried=new Set(urls), corpus=new Map(urls.slice(0,4).map(url=>[url,{url}]));
  const calls=[];
  await extendStats(candidates,corpus,tried,async round=>{
    calls.push(round);
    return round===0?['https://example.org/blocked']:urls.map(url=>url+'/stats');
  },async url=>url.endsWith('/stats')?{url}:null);
  assert.deepEqual(calls,[0,1]);
  assert.equal(corpus.size,8);
});
test('verified precautions survive a second answer and its completion log',async()=>{
  const fs=require('node:fs');
  const src=fs.readFileSync(__dirname+'/../src/index.js','utf8');
  const start=src.indexOf('const _pk=',src.indexOf('// Try verified travel precautions'));
  const block=src.slice(start,src.indexOf('}catch(_pe)',start));
  const brief={people_also_ask:[questions[0],'When?'],opening_passage:{direct_answer:'The market opens on Monday.'}};
  const text='Crime in Cape Verde can include pickpocketing. Protect yourself by leaving valuables somewhere secure.';
  const reply={paa_questions:[{id:1,a:'On Monday.',support:'The market opens on Monday.'}]};
  const env={
    brief,recovery:require('../src/prewrite-recovery.cjs'),keyword:'Mindelo',language:'English',geminiKey:'test',
    _pwbQuality:{cleanPaa:rows=>rows||[],softenPromise:a=>a},_pwbSerpMarket:{hl:'en'},_pwbCorpusMap:new Map(),
    _pwbMetaForUrl:()=>({}),_pwbFetchEvidencePage:async url=>({url,text}),recoverySearch:async()=>[],
    _langPrefix:()=>'',_pwbSkipForBudget:()=>false,_pwbRecordUsage:()=>{},extractJsonFromText:JSON.parse,
    callGeminiWithFallback:async()=>({ok:true,data:{candidates:[{content:{parts:[{text:JSON.stringify(reply)}]}}]}})
  };
  await Function(...Object.keys(env),'return (async()=>{'+block+'})()')(...Object.values(env));
  assert.deepEqual(brief.paa_questions.map(x=>x.q),brief.people_also_ask);
  assert.ok(text.includes(brief.paa_source_review[0].excerpt));
});
test('a single supported preference is a useful conditional answer without a universal ranking',()=>{
  const support='São Vicente is a place filled with history, great music, and unforgettable natural beauty';
  const page={url:'https://example.org/travel',text:support};
  const choices=[{name:'São Vicente',interest:'music',support}];
  const answer=mergeAnswers([],[questions[2]],[{id:1,choices}],'',{0:page})[0];
  assert.match(answer.a,/music.*São Vicente|São Vicente.*music/);
  assert.equal(answer.references[0].excerpt,support);
  choices[0].interest='diving';
  assert.deepEqual(mergeAnswers([],[questions[2]],[{id:1,choices}],'',{0:page}),[]);
});
test('Mindelo: only incidental destination preferences become optional after recovery',()=>{
  const {classifyQuestions}=require('../src/prewrite-recovery.cjs');
  const seed='mindelo cape verde things to do',q=questions[2];
  const required=[...questions.slice(0,2),'Which is the nicest Cape Verde island for safety?','How much is the ferry?'];
  const result=classifyQuestions([...required,q],seed,{});
  assert.deepEqual(result.required,required);
  assert.deepEqual(result.optional,[q]);
  for(const term of [q,'best Cape Verde island','', 'things to do on the nicest island']){
    assert.deepEqual(classifyQuestions([q],term,{}).required,[q]);
  }
  assert.deepEqual(classifyQuestions([q],seed,{customer_question:{text:q}}).required,[q]);
});
test('travel recommendation uses only a verified official passage and skips qualified questions',async()=>{
  const {islandAdvice}=require('../src/prewrite-recovery.cjs');
  const text='São Vicente is a place filled with history, great music, and unforgettable natural beauty';
  const answer=await islandAdvice(questions[2],'en',async url=>({url,text}));
  assert.match(answer.a,/music.*São Vicente/);
  assert.ok(text.includes(answer.excerpt));
  assert.equal(await islandAdvice(questions[2],'en',async url=>({url,text:'Music in an unrelated place.'})),null);
  assert.equal(await islandAdvice('Which is the nicest Cape Verde island for beaches?','en',async()=>assert.fail()),null);
});
test('readiness first attempts all answers and then only exempts a secondary preference',()=>{
  const src=require('node:fs').readFileSync(__dirname+'/../src/index.js','utf8');
  const start=src.indexOf('function _pwbReadiness(');
  const gate=Function('require','_pwbAiEvidenceStateV506','_pwbInternalDestinationStateV506',
    'return '+src.slice(start,src.indexOf('\n}',start)+2))(require('node:module').createRequire(__dirname+'/../src/index.js'),
    ()=>({required:0,missing:[],complete:true}),()=>({required:false,complete:true}));
  const b={people_also_ask:[questions[2]],paa_questions:[]};
  assert.equal(gate(b,null).paa_answers,false);
  const result=gate(b,'mindelo cape verde things to do');
  assert.ok(!result.missing.includes('paa_answers'));
  assert.ok(result.missing.includes('evidence_research'));
  assert.deepEqual(result.optional_questions,[questions[2]]);
  assert.ok(gate(b,'Which Cape Verde island is best?').missing.includes('paa_answers'));
  b.people_also_ask.push(questions[1]);
  assert.deepEqual(gate(b,'things to do in Mindelo').unanswered_questions,[questions[1]]);
});
test('city safety uses a contiguous local advisory, never a distant mention',async()=>{
 const {travelPrecautions}=require('../src/prewrite-recovery.cjs');
 const text='Petty crime, such as pickpocketing and bag snatching, occurs frequently. Theft notably occurs in crowded public areas such as: festivals and street fairs beaches outdoor markets, especially: on the island of São Vicente, including in Mindelo on the island of Santiago, including in Praia During your trip: keep your personal belongings, including your passport and other travel documents, in a secure place';
 const get=t=>travelPrecautions(questions[1],'en',async url=>({url,text:t}));
 const answer=await get(text);
 assert.match(answer.a,/Mindelo/);
 assert.ok(text.includes(answer.excerpt));
 assert.match(answer.excerpt,/including in Mindelo/);
 assert.equal(await get(text.replace('Mindelo','Porto Novo')+' Medical facilities in Mindelo'),null);
});
test('things to do is planning unless explicit commercial signals prevail',()=>{
 const {activityIntent}=require('../src/prewrite-recovery.cjs');
 const intent={primary:'commercial',evidence:[]};
 const kw='mindelo cape verde things to do';
 assert.equal(activityIntent(kw,intent,{}).primary,'informational');
 assert.equal(activityIntent(kw+' tickets',intent,{}).primary,'commercial');
 assert.equal(activityIntent(kw,intent,{shop_count:5,rows_seen:8}).primary,'commercial');
});
