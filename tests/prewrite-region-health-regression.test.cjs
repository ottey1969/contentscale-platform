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
