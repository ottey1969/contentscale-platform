'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createReview}=require('../src/prewrite-click-review.cjs');
const page=(rank,title='Coffee guide')=>({rank,title,snippet:'Delivery options',domain:'shop'+rank+'.example',url:'https://shop'+rank+'.example/'});
const read={status:200,fullHtml:'<title>Beans &amp; prices</title><meta content="Choose your grind" name="Description"><h1>Beans</h1><h2>Prices</h2>',text:'Prices and costs. '.repeat(22)};
const brief={meta_package:{seo_title:'Coffee guide',meta_description:'Choose your grind'},opening_passage:{direct_answer:'Compare beans.'},ai_systems_analysis:{chatgpt:{checked:true,answer_summary:'For example, compare prices.'},claude:{checked:false,answer_summary:'Examples'}}};
test('preserves actual rank, HTML and SERP independently, distinguishes missing and unavailable',()=>{
 const c=createReview(),items=Array.from({length:11},(_,i)=>page(i+1));
 c.search(items,[items[1],items[2],items[3]],[read,{status:200,fullHtml:'<title>Only</title>'},{status:200,fullHtml:'<title>Just a moment...</title>'}],'');
 const r=c.report(null,brief);
 assert.equal(r.rows.length,10);
 assert.equal(r.rows[0].html,null);
 assert.equal(r.rows[1].html.title,'Beans & prices');
 assert.equal(r.rows[1].html.description,'Choose your grind');
 assert.equal(r.rows[1].snippet,'Delivery options');
 assert.equal(r.rows[2].html.description,'');
 assert.equal(r.rows[3].html,null);
 assert.equal(r.own,null);
 assert.ok(r.titleMatches.includes(1));
 assert.ok(r.descriptionMatches.includes(2));
 assert.ok(r.systems.chatgpt.includes('price'));
 assert.equal(r.systems.claude,undefined);
 assert.match(c.prompt(),/Choose your grind/);
});
test('new draft and own result never masquerade as competitor evidence',()=>{
 const c=createReview(),own=page(1);
 c.own(own.url,'<title>Existing</title><h2>Costs</h2>');
 c.search([own,page(3)],[own,page(3)],[read,read],own.url);
 const r=c.report(null,brief);
 assert.equal(r.own,null);
 assert.equal(r.rows[0].own,true);
 assert.deepEqual(r.titleMatches,[3]);
 assert.equal(c.report(own.url,brief).own.title,'Existing');
 assert.equal(r.rows[1].rank,3);
});
test('Growth uses only exact page-query data, including a genuine zero',()=>{
 const {verifiedPerformance}=require('../src/prewrite-click-review.cjs');
 const row={status:'VERIFIED_FOR_PAGE',search_term_row:{query:'Coffee',impressions:78,clicks:0,position:3.4}};
 assert.deepEqual(verifiedPerformance(row,'coffee'),{impressions:78,clicks:0,position:3.4});
 assert.equal(verifiedPerformance({...row,status:'PAGE_TOTALS_ONLY'},'Coffee'),null);
 assert.equal(verifiedPerformance(row,'coffee beans'),null);
 assert.equal(verifiedPerformance({...row,search_term_row:{...row.search_term_row,clicks:null}},'coffee'),null);
});
test('sister sites, sparse ranks and irrelevant lists cannot become #1 gaps',()=>{
 const r=createReview(),sister={...page(1),url:'https://es.example.org/coffee'};
 r.search([page(6),sister,page(6),page(12)],[sister,page(6)],[read,read],'https://www.example.org/');
 const result=r.report(null,brief);
 assert.deepEqual(result.rows.map(x=>x.rank),[1,6]);
 assert.equal(result.rows[0].own,true);
 assert.deepEqual(result.patterns.find(p=>p.key==='price').ranks,[]);
});
test('rank one angles are separate from body signals, unchecked AI and title repetition',()=>{
 const r=createReview();
 r.search([page(1,'Compare prices')],[page(1)],[read],'');
 const result=r.report(null,brief);
 assert.deepEqual(result.leader,['price','compare']);
 assert.deepEqual(result.draft,['compare']);
 assert.equal(result.rows[0].readable,true);
 assert.match(r.prompt(),/never copy/i);
});
test('keeps actual descriptions in research only and leaves first-party text out of new pages',()=>{
 const r=createReview(),item=page(1);
 r.own('https://mine.test/','<h1>Existing page</h1>');
 r.search([item],[item],[read],'https://mine.test/');
 const data=r.report(null,brief);
 const editor=require('../src/prewrite-quality.cjs').writerBrief({...brief,click_review:data,competitor_table:[]});
 assert.ok(!Object.hasOwn(editor,'click_review'));
 assert.equal(data.own,null);
 assert.ok(!r.prompt().includes('Existing page'));
});
test('invalid or absent metrics never imply zero clicks',()=>{
 const {verifiedPerformance}=require('../src/prewrite-click-review.cjs');
 assert.equal(verifiedPerformance(null,'tea'),null);
 const latest={status:'VERIFIED_FOR_PAGE',period:{start:'2026-01-01',end:'2026-01-31'},search_term_row:{query:'tea',impressions:20,clicks:4}};
 assert.equal(verifiedPerformance(latest,'tea').period,'2026-01-01 – 2026-01-31');
 latest.search_term_row.impressions=0;
 assert.equal(verifiedPerformance(latest,'tea'),null);
});
test('Mindelo: editorial evidence excludes signup and follower headings',()=>{
 const c=createReview(),item=page(1,'Exploring Mindelo');
 c.search([item],[item],[{...read,fullHtml:'<h1>Mindelo</h1><h2>Join my Behind the Scenes newsletter</h2><h2>Join 51,795 followers…</h2><h2>Fish market</h2>'}],'');
 assert.deepEqual(c.report(null,brief).rows[0].html.headings,['Fish market']);
 assert.match(c.prompt(),/reader decision/i);
 assert.match(c.prompt(),/when/i);
});
test('top three compare actual headings and require each readable rival even if lower ranks answered',()=>{
 const c=createReview(),items=[3,1,4,2].map(n=>page(n));
 c.search(items,items,items.map(()=>read),'');
 const observations=JSON.parse(c.prompt().split('\n')[2]);
 assert.deepEqual(observations.results.map(x=>x.h1),['Beans','Beans','Beans',undefined]);
 const table=[1,1,3,4].map(rank=>({rank,what_they_have:'Maalgraad per zetmethode'}));
 assert.deepEqual(c.missingRanks(table,Boolean),[2]);
 assert.equal(c.needsResearch(table,Boolean),true);
 table.push({rank:2,what_they_have:'Bewaren van koffie'});
 assert.deepEqual(c.missingRanks(table,Boolean),[]);
 assert.equal(c.needsResearch(table,Boolean),false);
 assert.match(c.handoff(table),/Bewaren van koffie/);
});
test('only readable rivals inform the implementation, no fabricated gap required',()=>{
 const c=createReview(),items=[1,2,3,4].map(n=>page(n));
 c.search(items,items,[read,{...read,truncated:true},read,read],items[0].url);
 const table=items.map(({rank})=>({rank,what_they_have:'Dakinspectie '+rank,what_to_add:'Controleer aansluiting '+rank}));
 assert.deepEqual(c.missingRanks([],Boolean),[3]);
 assert.doesNotMatch(c.handoff(table),/Dakinspectie [124]/);
 assert.match(c.handoff(table),/Controleer aansluiting 3/);
});
test('bounded body evidence keeps #3 and lower ranks despite long snippets, without own or blocked text',()=>{
 const c=createReview(),items=Array.from({length:10},(_,i)=>({...page(i+1),snippet:'s'.repeat(2000)}));
 const reads=items.map(x=>({...read,text:'Onderwerp '+x.rank+' '+('a'.repeat(5000))}));
 reads[4].truncated=true;
 c.search(items,items,reads,items[7].url);
 const data=c.excerpts(5000);
 assert.ok(data.length<=5000);
 assert.match(data,/RANK 3: .*\n  Body excerpt: Onderwerp 3 a{600}/);
 assert.match(data,/RANK 10: .*\n  Body excerpt: Onderwerp 10/);
 assert.doesNotMatch(data,/Onderwerp [58]/);
 assert.doesNotMatch(JSON.stringify(c.report(null,brief)),/Onderwerp 3/);
});
test('drafting distinguishes how-to steps and title roles before the final review',()=>{
 const prompt=createReview().prompt();
 assert.match(prompt,/first executable step/i);
 assert.match(prompt,/appending the keyword/i);
});
