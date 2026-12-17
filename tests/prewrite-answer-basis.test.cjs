const test=require('node:test'), assert=require('node:assert/strict');
const {resolve,instructions}=require('../src/prewrite-answer-basis.cjs');
const page={rank:1,url:'https://example.org/guide'};
const text='The market and the port are in the historic center.';
const answer='Try combining the market and port in one walk.';
const proposal={kind:'synthesis',addition:answer,why:'Plan a short visit.',sources:[{rank:1,excerpt:text}]};
const check=(p=proposal,url=page.url)=>resolve(p,answer,[{...page,url}],[{text}]);
test('keeps original application tied to a real captured passage',()=>{
 assert.equal(check().sources[0].url,page.url);
 assert.equal(check({...proposal,kind:'potential'}).kind,'potential');
 assert.match(instructions,/key_takeaways/);
});
test('rejects made-up proof, stale text and unsupported claims of exclusivity',()=>{
 for(const p of [{kind:'confirmed'},{addition:'No one else knows this.'},{sources:[{rank:2,excerpt:text}]},{sources:[{rank:1,excerpt:'The market is open every day.'}]}]) assert.equal(check({...proposal,...p}),null);
 assert.equal(check(proposal,'javascript:alert(1)'),null);
 assert.equal(check(proposal,'https://images.openai.com/static-rsc-4/x'),null);
});
const {recover}=require('../src/prewrite-answer-basis.cjs');
const sample='In Mindelo the fish market is near the Torre de Belém.';
const draft='Mindelo offers a rich tapestry of experiences.';
const request={keyword:'Mindelo things to do',answer:draft,pages:[page],scrapes:[{text:sample}]};
const reply={lead:'In Mindelo, explore the waterfront and visit the fish market near the Torre de Belém.',addition:'If you only have a short visit, combine the fish market and Torre de Belém in one walk before deciding whether to explore further along the waterfront.',why:'Groups nearby sights for a short visit.',ids:['G1.1']};
test('Mindelo missing rationale: reconstruct from server text, never a model URL',async()=>{
 const out=await recover(request,async prompt=>{assert.ok(prompt.includes(sample));return reply});
 assert.equal(out.answer,reply.lead+' '+reply.addition);
 assert.deepEqual(out.basis.sources,[{rank:1,url:page.url,excerpt:sample}]);
});
test('no fabricated evidence or unnecessary calls',async()=>{
 let calls=0;
 for(const bad of [null,{...reply,ids:['G4.2']},{...reply,addition:'Buy a ticket for $20.'},{...reply,lead:draft}])
 assert.equal(await recover(request,async()=>bad),null);
 assert.equal(await recover({...request,scrapes:[]},async()=>calls++),null);
 assert.equal(calls,0);
 assert.equal(await recover(request,async()=>{throw Error('unavailable')}),null);
});
test('retrieve beyond navigation, explain failed recovery without model data',async()=>{
 const later={...request,scrapes:[{text:'Newsletter navigation. '.repeat(100)+sample}]};
 const result=await recover(later,async()=>reply);
 assert.equal(result.basis.sources[0].excerpt,sample);
 const diagnostic={};
 await recover({...later,diagnostic},async()=>({...reply,ids:['missing']}));
 assert.equal(diagnostic.reason,'source');
});
