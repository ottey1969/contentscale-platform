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
