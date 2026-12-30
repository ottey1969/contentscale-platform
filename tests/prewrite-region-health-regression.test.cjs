'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const V=require('../src/prewrite-writer-view.cjs');
const LS=require('../src/prewrite-list-section.cjs');
test('Dutch source selection prefers Dutch and unmarked URLs over an explicitly English page on a Dutch domain',()=>{
  const en='https://www.kvk.nl/en/starting/';
  const nl='https://www.kvk.nl/starten/';
  const other='https://www.rijksoverheid.nl/onderwerpen/ondernemen';
  const out=LS.withOfficial([{point:'Start een bedrijf',links:[{url:en}]}],
    [en,nl,other].map(exact_url=>({exact_url})),()=>true,5,'nl',[en,nl],'nl');
  const urls=out[0].links.map(x=>x.url);
  assert.equal(urls[0],nl);
  assert.ok(urls.indexOf(other)>=0&&urls.indexOf(other)<urls.indexOf(en));
});
test('health section rationale without an official source is suppressed; non-health rationale is retained',()=>{
  const h2='Wat moet u weten?';
  const b={language:'nl',keyword:'Hoe herstelt u van een burn-out?',definitive_outline:[{h2,cover:['Onderwerp']}],
    section_basis:[{h2,why:'Een onbevestigde medische bewering.',kind:'observed',sources:[{url:'https://example.org/blog'}]}]};
  assert.equal(V.build(b,{language:'nl'}).sections[0].basis,null);
  const unquoted={...b,section_basis:[{...b.section_basis[0],sources:[{url:'https://www.thuisarts.nl/burn-out/ik-heb-burn-out-hoe-word-ik-beter'}]}]};
  assert.equal(V.build(unquoted,{language:'nl'}).sections[0].basis,null,'a bare URL does not ground a medical rationale');
  // A synthetic fixture for the verified-passage contract; not a medical claim.
  const confirmed={...b,section_basis:[{...b.section_basis[0],why:'De sectie bespreekt herstel.',sources:[{url:'https://www.thuisarts.nl/burn-out/ik-heb-burn-out-hoe-word-ik-beter',excerpt:'Een gecontroleerde bronpassage over het onderwerp.'}]}]};
  assert.ok(V.build(confirmed,{language:'nl'}).sections[0].basis);
  assert.ok(V.build({...b,keyword:'Hoe kiest u een SEO-consultant?'},{language:'nl'}).sections[0].basis);
});
test('all missing list points remain visibly marked even when no checked list can be rendered',()=>{
  const b={language:'nl',keyword:'mediation',ai_answer_merge:{checked:1,engines:[{engine:'perplexity',checked:true,shape:'list',items:2}],
    points:[{point:'Kies samen',engines:['perplexity']},{point:'Maak afspraken',engines:['perplexity']}]},
    list_section:{items:[],checked:{missing:[1,2],issue:'unavailable'}}};
  for(const lang of ['nl','en','es']){
    const ai=V.build({...b,language:lang},{language:lang}).ai;
    assert.ok(ai,'AI comparison exists');
    assert.equal(ai.ready,null);
    assert.deepEqual(ai.points.map(p=>p.unconfirmed),[true,true]);
  }
});
test('Dutch FAQ questions use the formal address without changing source matching',()=>{
  const b={language:'nl',keyword:'Mediation bij een scheiding',
    definitive_outline:[{h2:'Hoe kies je de juiste mediator?',cover:['Selectie']}],
    faq_questions:[{q:'Hoe kies je een mediator?',a:'Vergelijk de kwalificaties van de mediator.'}]};
  const v=V.build(b,{language:'nl'});
  assert.equal(v.sections[0].h2,'Hoe kiest u de juiste mediator?');
  assert.equal(v.faq[0].q,'Hoe kiest u een mediator?');
});

test('a classified neutral link is permitted, but a host not inspected by the classifier is not',()=>{
  const official='https://www.rijksoverheid.nl/onderwerpen/scheiden';
  const neutral='https://example.org/mediation';
  const unknown='https://unknown.example/mediation';
  const rival='https://rival.example/mediation';
  assert.deepEqual(LS.topSources([official,neutral,unknown,rival],{
    ok:true,neutral:['example.org'],competitors:['rival.example']
  }),[official,neutral]);
});

test('official fallback selects different domains before repeating a domain',()=>{
  const a='https://www.rijksoverheid.nl/onderwerpen/scheiden';
  const b='https://www.rijksoverheid.nl/onderwerpen/mediation';
  const c='https://www.juridischloket.nl/familie-en-relatie/scheiden/';
  const out=LS.withOfficial([{point:'Mediation',links:[]}],
    [a,b,c].map(exact_url=>({exact_url})),()=>true,5,'nl',[a,b,c],'nl');
  assert.deepEqual(out[0].links.slice(0,2).map(x=>x.url),[a,c]);
});

test('informational lists are not forced into instructions for the reader',()=>{
  const p=LS.prompt({keyword:'How does a heat pump work?',language:'en',points:[],pages:[]});
  assert.match(p,/Explain processes, definitions and mechanisms when the question is informational/);
  assert.doesNotMatch(p,/Start each point with a concrete action for this reader/);
});

test('free Pre-Write does not spend a separate provider call on an unused combined passage',()=>{
  const src=require('node:fs').readFileSync(require.resolve('../src/index.js'),'utf8');
  const section=src.slice(src.indexOf('const freeComparison='),src.indexOf("let _lsStage='points'"));
  assert.match(section,/if\(!freeComparison&&brief\.ai_answer_merge\.points\.length/);
});


test('comparison retry reserves room for the mandatory classifier and checked-list/editorial pairs',()=>{
  const src=require('node:fs').readFileSync(require.resolve('../src/index.js'),'utf8');
  const start=src.indexOf('const _pwbOptionalGeminiCall=');
  const guard=Function('publicBrief','_pwbUsage','_pwbBudget',src.slice(start,src.indexOf('const _pwbSkipForBudget=',start))+'return _pwbBudgetReason');
  const budget={max_calls:10,max_input_tokens:120000,max_billable_output_tokens:45000};
  const usage={calls:Array.from({length:5},()=>({})),input_tokens:0,billable_output_tokens:0};
  const check=guard({},usage,budget);
  assert.equal(check('prewrite_evidence_retry'),'editorial_reserve');
  usage.calls.pop();
  assert.equal(check('prewrite_evidence_retry'),'');
});

test('readiness is recomputed after the final text cleanup, not inherited from an earlier draft',()=>{
  const src=require('node:fs').readFileSync(require.resolve('../src/index.js'),'utf8');
  const start=src.indexOf('delete brief.click_review;',src.indexOf('// FREE Pre-Write only. The saved version'));
  const code=src.slice(start,src.indexOf('if(!brief.ai_quality_check.ready_for_generation)',start));
  const brief={ai_quality_check:{ready_for_generation:true},opening_passage:{direct_answer:''}};
  Function('publicBrief','brief','keyword','clickReview','_pwbReadiness',code)({},brief,'test',null,b=>({ready_for_generation:!!b.opening_passage.direct_answer}));
  assert.equal(brief.ai_quality_check.ready_for_generation,false);
});

test('the exception to the cap applies only to the one check/recheck of an editor that actually ran',()=>{
  const src=require('node:fs').readFileSync(require.resolve('../src/index.js'),'utf8');
  const start=src.indexOf('const _pwbOptionalGeminiCall=');
  const guard=Function('publicBrief','_pwbUsage','_pwbBudget',src.slice(start,src.indexOf('const _pwbSkipForBudget=',start))+'return _pwbBudgetReason');
  const budget={max_calls:10,max_input_tokens:120000,max_billable_output_tokens:45000};
  const usage={calls:Array.from({length:9},()=>({label:'core'})),input_tokens:0,billable_output_tokens:0};
  usage.calls.push({label:'quality_editor'});
  const check=guard({},usage,budget);
  // A capped request may finish the already-started review, but never buy a
  // succession of more editor checks.
  assert.equal(check('quality_editor_check'),'');
  usage.calls.push({label:'quality_editor_check'});
  assert.equal(check('quality_editor_check'),'max_calls');
  assert.equal(check('quality_editor_recheck'),'max_calls');
  usage.calls.shift();
  assert.equal(check('quality_editor_recheck'),'');
  usage.calls.push({label:'quality_editor_recheck'});
  assert.equal(check('quality_editor_recheck'),'max_calls');
});

test('early list-read fallback tries unused eligible pages before the first draft, without reading a failed page twice',async()=>{
  const first='https://example.org/first', second='https://example.net/second', third='https://example.edu/third';
  const points=[{point:'Topic',links:[first,second,third].map(url=>({url}))}];
  const requested=[first,second],pages=[{url:first,text:'Readable source passage. '.repeat(15)}];
  const read=[];
  await LS.fillReadablePages({points,pages,requested,read:async url=>{read.push(url);return {text:'Another readable source passage. '.repeat(15)}}});
  assert.deepEqual(read,[third]);
  assert.deepEqual(pages.map(p=>p.url),[first,third]);
  assert.deepEqual(requested,[first,second,third]);
});

test('a description derived from a complete answer never ends halfway through a word or sentence',()=>{
  const answer='Herstellen van een burn-out is een proces dat tijd, geduld en een bewuste aanpak vereist. Het omvat het erkennen en accepteren van uw situatie, het verminderen van prikkels, het inschakelen van professionele hulp en het aanpakken van oorzaken.';
  const b={keyword:'Hoe herstel je van een burn-out?',language:'nl',meta_package:{
    seo_title:'Burn-out herstel: stappenplan, oorzaken en professionele',
    h1:'Hoe herstelt u van een burn-out?',meta_description:'Ontdek hoe u kunt herstellen van een burn-out.'},opening_passage:{direct_answer:answer}};
  const v=V.build(b,{language:'nl'});
  assert.equal(v.meta.description,answer.split('. ')[0]+'.');
  assert.doesNotMatch(v.meta.description,/…|\.\.\.$/);
  assert.equal(v.ready.find(x=>/Titel en beschrijving/.test(x.check)).status,'fix','the visibly incomplete title fails readiness');
});

test('one free draft completion request independently repairs missing required sections, preserving good metadata and target',async()=>{
  const C=require('../src/prewrite-free-completion.cjs');
  const b={keyword:'¿Cómo se forma el arcoíris?',language:'es',meta_package:{seo_title:'',h1:'',meta_description:'Explicación de la formación del arcoíris en la atmósfera.',url_slug:'/original/'},
    content_decision:{recommended_treatment:'CREATE_NEW_PAGE'},
    recommended_structure:{must_have_h2s:['Luz','Gotas','Colores','Observación','Preguntas']},
    definitive_outline:[{h2:'Luz',purpose:'Explicar la luz.'}],use_cases:[]};
  const validOutline=b.recommended_structure.must_have_h2s.map(h2=>({h2,purpose:'Explicar '+h2+'.',cover:[h2]}));
  const readiness=x=>({missing:[...(!x.meta_package.seo_title?['meta_package']:[]),...(x.definitive_outline.length<5?['definitive_outline']:[]),...(x.use_cases.length<2?['use_cases']:[])]});
  const calls=[];
  const result=await C.recoverDraft(b,{language:'es',readiness,ask:async prompt=>{
    calls.push(prompt);
    return {meta_package:{seo_title:'¿Cómo se forma el arcoíris?',h1:'¿Cómo se forma el arcoíris?',meta_description:'REPLACED',url_slug:'/wrong/'},definitive_outline:validOutline,use_cases:[],content_decision:{recommended_treatment:'EXPAND_EXISTING_PAGE'}};
  },research:'Observed source passage about light and water droplets.'});
  assert.equal(calls.length,1);
  assert.match(calls[0],/use_cases/);
  assert.deepEqual(result.applied,['meta_package','definitive_outline']);
  assert.deepEqual(result.remaining,['use_cases']);
  assert.equal(b.meta_package.meta_description,'Explicación de la formación del arcoíris en la atmósfera.');
  assert.equal(b.meta_package.url_slug,'/original/');
  assert.equal(b.content_decision.recommended_treatment,'CREATE_NEW_PAGE');
  assert.deepEqual(b.page_blueprint,validOutline);
});
test('mandatory PAA completion has a slot before the checked list and editorial pairs, even on an otherwise incomplete draft',()=>{
  const src=require('node:fs').readFileSync(require.resolve('../src/index.js'),'utf8');
  const start=src.indexOf('const _pwbOptionalGeminiCall=');
  const guard=Function('publicBrief','_pwbUsage','_pwbBudget',src.slice(start,src.indexOf('const _pwbSkipForBudget=',start))+'return _pwbBudgetReason');
  const usage={calls:Array.from({length:4},()=>({})),input_tokens:0,billable_output_tokens:0};
  const check=guard({},usage,{max_calls:10,max_input_tokens:120000,max_billable_output_tokens:45000});
  assert.equal(check('paa_answers_fill'),'');
  assert.ok(check('brief_review'));
  usage.calls.push({label:'paa_answers_fill'});
  assert.ok(check('paa_answers_retry'));
  for(const label of ['prewrite_evidence','list_section','list_review','quality_editor','quality_editor_check']){
    assert.equal(check(label),'',label);
    usage.calls.push({label});
  }
  assert.equal(usage.calls.length,10);
});
test('free draft completion is reserved and is run before fact safety, no fake readiness or global retry',()=>{
  const src=require('node:fs').readFileSync(require.resolve('../src/index.js'),'utf8');
  const start=src.indexOf('const _pwbOptionalGeminiCall=');
  const guard=Function('publicBrief','_pwbUsage','_pwbBudget',src.slice(start,src.indexOf('const _pwbSkipForBudget=',start))+'return _pwbBudgetReason');
  const usage={calls:[{label:'full_brief'}],input_tokens:0,billable_output_tokens:0};
  const check=guard({},usage,{max_calls:10,max_input_tokens:120000,max_billable_output_tokens:45000});
  assert.equal(check('quality_free_completion'),'');
  usage.calls.push({label:'language_repair'},{label:'opening_evidence'});
  assert.ok(check('quality_free_completion'),'reserve evidence, classification and both validation pairs');
  const at=src.indexOf('.recoverDraft(brief,');
  assert.ok(at>start&&at<src.indexOf('// ── EVIDENCE QUALITY LADDER',at));
});

test('final metadata recovery uses complete existing text, never extrapolates or changes a URL',()=>{
  const C=require('../src/prewrite-free-completion.cjs');
  const question='¿Cómo se forma el arcoíris?';
  const b={keyword:question,language:'es',meta_package:{seo_title:'El arcoíris: cómo se forma y',h1:question,meta_description:'La luz se refracta en las gotas de lluvia y…',url_slug:'/original/'},
    opening_passage:{direct_answer:'El arcoíris se forma cuando la luz interactúa con las gotas de agua. La observación depende de la posición de la luz.'}};
  C.completeMetadata(b,question,'es');
  assert.equal(b.meta_package.seo_title,question);
  assert.equal(b.meta_package.meta_description,'El arcoíris se forma cuando la luz interactúa con las gotas de agua.');
  assert.equal(b.meta_package.url_slug,'/original/');
  const noEvidence={keyword:'A detailed question',meta_package:{seo_title:'',meta_description:'',h1:''}};
  C.completeMetadata(noEvidence,noEvidence.keyword,'en');
  assert.equal(noEvidence.meta_package.meta_description,'');
});

test('the draft metadata reviewed by the editor is already an answer, not a teaser, when a full sentence is available',()=>{
  const C=require('../src/prewrite-free-completion.cjs');
  const answer='Condens op ramen vermindert door vochtige lucht af te voeren en de luchtvochtigheid te beperken.';
  const b={keyword:'Hoe voorkomt u condens op ramen?',meta_package:{h1:'Hoe voorkomt u condens op ramen?',seo_title:'Hoe voorkomt u condens op ramen?',meta_description:'Ontdek hoe u condens op ramen voorkomt en welke praktische stappen u thuis kunt toepassen.'},opening_passage:{direct_answer:answer}};
  C.completeMetadata(b,b.keyword,'Dutch');
  assert.equal(b.meta_package.meta_description,answer);
  assert.equal(C.completeDescription(answer,'nonsense language'),answer);
});

test('coverage displays the actual matched final heading, never boolean true, and keeps unmatched topics missing',()=>{
  const V=require('../src/prewrite-writer-view.cjs');
  const headings=['Waarom ontstaat mos op terrastegels?','Preventie met afwatering en zonlicht'];
  const b={keyword:'Hoe verwijdert u mos van terrastegels?',definitive_outline:headings.map(h2=>({h2,cover:['Terrastegels']})),competitor_table:[
    {rank:1,what_they_have:'Regenwater en schaduw in de tuin',in_our_plan:headings[1]},
    {rank:2,what_they_have:'Behandeling van een zeldzame plantenziekte',in_our_plan:'Andere plantenziekten'},
  ]};
  const view=V.build(b,{language:'nl'});
  assert.equal(view.coverage[0].inPlan,headings[1]);
  assert.equal(view.coverage[1].inPlan,'');
  assert.doesNotMatch(V.text(view),/→ true|"inPlan":true/);
});

test('when existing point links leave too few readable pages, unused eligible same-market research pages can fill the gap',async()=>{
  const LS=require('../src/prewrite-list-section.cjs');
  const own='https://neutral.example.nl/initial';
  const good=['https://www.rijksoverheid.nl/a','https://www.rivm.nl/b','https://www.kvk.nl/c'];
  const rival='https://competitor.example.nl/a';
  const cands=[...good,rival].map(exact_url=>({exact_url}));
  const points=LS.withOfficial([{point:'Voorbeeld',links:[{url:own}]}],cands,url=>good.includes(url),5,'NL',[],'nl');
  assert.deepEqual(points[0].links.map(l=>l.url),[own],'initial source order is preserved');
  const pages=[{url:own,text:'Readable passage. '.repeat(20)}],requested=[own],attempted=[];
  await LS.fillReadablePages({points,pages,requested,read:async url=>{attempted.push(url);return {text:'Readable eligible passage. '.repeat(20)}}});
  assert.ok(attempted.some(url=>good.includes(url)));
  assert.ok(!attempted.includes(rival)&&!attempted.includes(own));
  assert.ok(pages.every(p=>p.url===own||good.includes(p.url)));
});

test('every omitted PAA answer is recorded as no_answer, and a scoped retry never claims unrequested IDs were omitted',()=>{
  const recovery=require('../src/prewrite-recovery.cjs');
  const questions=['How does a dehumidifier collect water?','What size suits an apartment?','Where should it go?','How loud is it?'];
  const rejected=[];
  assert.deepEqual(recovery.mergeAnswers([],questions,[],'',{},'en',rejected),[]);
  assert.deepEqual(rejected,questions.map(q=>({q,reason:'no_answer'})));
  const retryRejected=[];
  assert.deepEqual(recovery.mergeAnswers([],questions,[],'',{},'en',retryRejected,[2,4]),[]);
  assert.deepEqual(retryRejected,[2,4].map(i=>({q:questions[i-1],reason:'no_answer'})));
});

test('a PAA omission can use the bounded retry when six calls remain, but cannot consume a required pair',()=>{
  const src=require('node:fs').readFileSync(require.resolve('../src/index.js'),'utf8');
  const start=src.indexOf('const _pwbOptionalGeminiCall=');
  const guard=Function('publicBrief','_pwbUsage','_pwbBudget',src.slice(start,src.indexOf('const _pwbSkipForBudget=',start))+'return _pwbBudgetReason');
  const usage={calls:Array.from({length:4},()=>({})),input_tokens:0,billable_output_tokens:0};
  const check=guard({},usage,{max_calls:10,max_input_tokens:120000,max_billable_output_tokens:45000});
  assert.equal(check('paa_answers_retry'),'');
  usage.calls.push({label:'paa_answers_retry'});
  assert.ok(check('paa_answers_retry'));
  for(const label of ['prewrite_evidence','list_section','list_review','quality_editor','quality_editor_check']){
    assert.equal(check(label),'',label);
    usage.calls.push({label});
  }
  assert.equal(usage.calls.length,10);
});

test('after language repair optional opening polish leaves room for a missing-list retry and its independent check',()=>{
  const src=require('node:fs').readFileSync(require.resolve('../src/index.js'),'utf8');
  const start=src.indexOf('const _pwbOptionalGeminiCall=');
  const guard=Function('publicBrief','_pwbUsage','_pwbBudget',src.slice(start,src.indexOf('const _pwbSkipForBudget=',start))+'return _pwbBudgetReason');
  const usage={calls:[{label:'full_brief'},{label:'language_repair'}],input_tokens:0,billable_output_tokens:0};
  const check=guard({},usage,{max_calls:10,max_input_tokens:120000,max_billable_output_tokens:45000});
  assert.ok(check('opening_evidence'),'leave time for checked list repair, not standalone opening polish');
  for(const label of ['evidence_quality_pass1','prewrite_evidence','list_section','list_review','list_retry','list_review','quality_editor','quality_editor_check']){
    assert.equal(check(label),'',label);
    usage.calls.push({label});
  }
  assert.equal(usage.calls.length,10);
  assert.equal(check('quality_editor_recheck'),'');
});
