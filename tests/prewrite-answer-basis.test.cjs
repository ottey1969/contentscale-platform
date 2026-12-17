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
