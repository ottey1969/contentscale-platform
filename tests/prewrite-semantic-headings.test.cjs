'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const L=require('../src/prewrite-list-section.cjs');
for(const [language,heading,rewrite,a,b] of [
  ['nl','Geef direct antwoord','Begin met de oplossing','Geef meteen antwoord op de vraag van de lezer.','Leg daarna de stappen uit.'],
  ['en','Check your luggage allowance','Review baggage limits','Find out how many bags you may bring.','Read the weight restrictions before departure.'],
  ['es','Consulta el horario','Comprueba cuándo abren','Revisa las horas de apertura antes de salir.','Confirma los días de atención al público.']
]){
  const url='https://example.org/test';
  const options={language,semanticHeadings:true,publication:true,pages:[{url,text:a+' '+b}],points:[{point:a}]};
  const row={point_id:1,heading,sentences:[a,b].map((text,i)=>({text,evidence:'@P1.'+(i+1),source_url:''}))};
  const draft={items:[row]};
  test(language+' paraphrase requires approval of the exact copy',async()=>{
    const result=await L.review(draft,options,async()=>({approved:[1]}));
    assert.equal(L.verify(result,options).items[0]?.heading,heading);
    result.items[0].heading='Invent a new guarantee';
    assert.equal(L.verify(result,options).items.length,0);
    assert.equal((await L.review(draft,options,async()=>null)).items.length,0);
    assert.equal((await L.review({items:[{...row,heading:heading+' 900'}]},options,assert.fail)).items.length,0);
  });
  test(language+' retry changes only the rejected heading and reviews it again',async()=>{
    for(const accepted of [false,true]){
      const result=await L.review(draft,options,async()=>({approved:[],heading_only:[1]}));
      let calls=0;
      await L.retryMissing(result,options,async input=>{
        calls++;
        assert.ok(input.includes(rewrite) && input.includes(a) && !input.includes('changed body'));
        return {approved:accepted?[1]:[]};
      },async(ids,locked)=>{
        assert.equal(locked[0].heading,heading);
        return {items:[{point_id:1,heading:rewrite,sentences:[{text:'changed body'}]}]};
      });
      assert.equal(calls,1);
      assert.equal(L.verify(result,options).items.length,accepted?1:0);
    }
  });
}

test('Contradictory approval and rewrite requests fail closed',async()=>{
  const a='Geef meteen antwoord op de vraag van de lezer.', b='Leg daarna de stappen uit.';
  const options={publication:true,semanticHeadings:true,points:[{point:a}],
    pages:[{url:'https://example.org/test',text:a+' '+b}]};
  const row={point_id:1,heading:'Geef direct antwoord',sentences:[a,b].map((text,i)=>({text,source_url:'',evidence:'@P1.'+(i+1)}))};
  for(const heading_only of [[1],[2],['1'],{}]){
    const result=await L.review({items:[row]},options,async()=>({approved:[1],heading_only}));
    assert.equal(result.reason,'review_unavailable');
    assert.equal(result.items.length,0);
  }
});
