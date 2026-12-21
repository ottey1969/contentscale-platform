'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../src/prewrite-list-section.cjs');

// Topics from the seven gaps after #852. Synthetic copy, test evidence
// and a controlled reviewer isolate routing. No live draft or verdict replay.
const cases = [
  ['Bestaande SEO-basisprincipes blijven het fundament voor AI Overviews.',
    'Volg de bestaande SEO-principes', 'Volg de gewone SEO-regels',
    'Volg de gewone SEO-regels voor deze pagina.', 'Controleer of de belangrijkste tekst vindbaar is.'],
  ["Hanteer een direct 'answer-first' principe met korte feitelijke antwoorden bovenaan.",
    'Geef direct een antwoord', 'Geef meteen een antwoord',
    'Geef meteen een antwoord op de vraag.', 'Licht het daarna toe met een kort voorbeeld.'],
  ['Er zijn geen speciale technische AI-markup of speciale bestanden vereist.',
    'Vermijd overbodige AI-markup', 'Controleer de technische eisen',
    'Controleer de technische eisen voor de pagina.', 'Speciale AI-markup is niet vereist.'],
  ['Zorg voor een strakke paginastructuur met koppen, lijsten en gestructureerde data.',
    null, 'Gebruik koppen en lijsten',
    'Gebruik koppen en lijsten op de pagina.', 'Maak de belangrijkste onderdelen makkelijk te vinden.'],
  ['Focus op E-E-A-T, unieke data en aantoonbare autoriteit.',
    'Toon je ervaring', 'Beschrijf je eigen praktijk',
    'Beschrijf je eigen praktijk met voorbeelden.', 'Leg uit hoe je de gegevens hebt verzameld.'],
  ["Zorg dat pagina's goed te crawlen en te indexeren zijn.",
    'Controleer de bereikbaarheid', 'Controleer de toegang',
    'Controleer de toegang voor de zoekmachine.', 'Ga na of die de pagina kan indexeren.'],
  ['Houd rekening met query fan-out en speel in op gerelateerde deelvragen.',
    null, 'Behandel de deelvragen',
    'Behandel de deelvragen in aparte onderdelen.', 'Geef bij elk onderdeel een duidelijk antwoord.']
];

for (const [point, rejected, title, first, second] of cases) {
  test(point, async()=>{
    const url='https://example.org/fixture';
    const options={publication:true,points:[{point}],pages:[{url,text:first+' '+second}]};
    const draft=(heading,alternative=heading)=>({items:[{point_id:1,heading,alternative,
      sentences:[first,second].map((text,i)=>({text,source_url:'',evidence:'@P1.'+(i+1)}))}]});
    if (rejected) {
      const blocked=await L.review(draft(rejected),options,assert.fail);
      assert.equal(blocked.failures[0]?.rule,'heading_support');
    }
    const candidate=draft(rejected || title,title);
    const declined=await L.review(candidate,options,async()=>({approved:[]}));
    assert.equal(declined.gaps[1],'unconfirmed');
    assert.equal(L.verify(declined,options).items.length,0);
    const accepted=await L.review(candidate,options,async input=>{
      assert.ok(input.includes(title));
      return {approved:[1]};
    });
    assert.equal(L.verify(accepted,options).items[0]?.heading,title);
  });
}

// Characterize the lexical gate separately from the semantic reviewer.
for (const [index, heading] of [
  [5,'Controleer de indexeerbaarheid'],
  [2,'Speciale AI-markup is vereist'],
  [1,'Vermijd meteen een antwoord']
]) {
  test('Semantic review still needed: '+heading,async()=>{
    const [point,,,a,b]=cases[index];
    const url='https://example.org/fixture';
    const options={publication:true,points:[{point}],pages:[{url,text:a+' '+b}]};
    const row={point_id:1,heading,sentences:[a,b].map(text=>({text,evidence:text,source_url:url}))};
    const result=await L.review({items:[row]},options,async()=>({approved:[]}));
    assert.equal(result.gaps[1],'unconfirmed');
    assert.equal(result.items.length,0);
  });
}

for (const [point,original,title,a,b] of cases) {
  test('Semantic route: '+point,async()=>{
    const options={publication:true,semanticHeadings:true,points:[{point}],
      pages:[{url:'https://example.org/fixture',text:a+' '+b}]};
    const heading=original || title;
    const row={point_id:1,heading,sentences:[a,b].map((text,i)=>({text,source_url:'',evidence:'@P1.'+(i+1)}))};
    const result=await L.review({items:[row]},options,async input=>{
      assert.ok(input.includes(heading));
      return {approved:[],heading_only:original?[1]:[]};
    });
    assert.equal(result.gaps[1],'unconfirmed');
    assert.equal(result.items.length,0);
    if(original) {
      await L.retryMissing(result,options,async()=>({approved:[1],heading_only:[]}),
        async()=>({items:[{...row,heading:title}]}));
      assert.equal(L.verify(result,options).items[0]?.heading,title);
    }
  });
}
