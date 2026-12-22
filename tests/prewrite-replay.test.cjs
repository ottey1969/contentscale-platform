'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const evidence=require('../src/prewrite-evidence-call.cjs');
test('five long answers and late top-three evidence reach the comparison',()=>{
 const query='seo content optimalisatie';
 const engines=['google_aio','chatgpt','perplexity','claude','copilot'];
 const answers=engines.map(engine=>({engine,answer:'SEO content optimalisatie helpt lezers door inhoud helder uit te leggen. '.repeat(160)+'slot-'+engine}));
 const {research:{observations}}=require('../src/prewrite-brief-research.cjs').researchForRequest({keyword:query,googleSource:'gemini',manualAi:{fullAnswers:true,...Object.fromEntries(answers.map(a=>[a.engine,a.answer]))},perplexityEvidenceText:answers[2].answer,language:'Dutch',region:'nl'});
 const prompt=evidence.buildPrompt({keyword:query,observations,top10:[{rank:3}],scrapes:[{text:'tekst '.repeat(2600)+'slot-rank'}]});
 for(const e of engines)assert.ok(prompt.includes('slot-'+e),e);
 assert.ok(prompt.includes('slot-rank'));
});
test('navigation does not count as main content, refusals stay final',async()=>{
 const {createFallbackReader}=require('../src/growth-free-firecrawl-reader.cjs');
 const html='<nav>'+'links '.repeat(120)+'</nav><main>loading</main>';
 const read=createFallbackReader({env:{FIRECRAWL_API_KEY:'test'},original:async url=>({status:url.endsWith('blocked')?403:200,html}),lookup:async()=>{throw Error('offline')},fetchImpl:async()=>{throw Error('offline')}});
 await read('https://example.org/blocked');
 await read('https://example.org/thin');
 assert.equal(read.stats.attempted,1);
 assert.equal(read.stats.pages[0].method,'refused');
 assert.equal(read.stats.pages[1].reason,'THIN_TEXT');
});
test('three rewrites keep approvals and never replace research',async()=>{
 const {rewrite}=require('../src/prewrite-replay.cjs');
 const item={point_id:1,heading:'vast',text:'vast'};
 const original={generation_usage:{snapshot:{points:[{},{}],pages:[],own:[],citations:[]}},ai_answer_merge:{points:[1,2]},list_section:{items:[item],checked:{missing:[2]}},editorial_status:'checked'};
 let brief=original;
 for(let i=0;i<3;i++){
   brief=await rewrite(brief,{ask:async()=>null});
   assert.deepEqual(brief.ai_answer_merge,original.ai_answer_merge);
   assert.deepEqual(brief.list_section,original.list_section);
   assert.notEqual(brief,original);
 }
});
test('a replay can repair an opening but cannot silently replace the approved summary',async()=>{
 const b={keyword:'reizen',opening_passage:{direct_answer:'Altijd plaats.'},ai_answer:{direct_answer:'Altijd plaats.',key_takeaways:['Controleer beschikbaarheid.']},
  editorial_status:'review_needed',generation_usage:{editorial_issues:[{kind:'opening',number:1}],snapshot:{pages:[{url:'https://example.org/info',text:'Check availability before departure. Seats may be limited.'}],own:[],citations:[]}}};
 const text='Controleer voor vertrek of er plaats is.';
 const result=await require('../src/prewrite-replay.cjs').rewrite(b,{keyword:b.keyword,language:'nl',readiness:()=>({ready_for_generation:true}),
   ask:async label=>label==='quality_editor'?{edits:[0,1].map(id=>({id,text,source:1}))}:{approved:true,issues:[]}});
 assert.equal(result.opening_passage.direct_answer,text);
 assert.deepEqual(result.ai_answer.key_takeaways,b.ai_answer.key_takeaways);
});
test('a generic heading does not cover an unanswered question',()=>{
 const v=require('../src/prewrite-writer-view.cjs').build({coverage_version:2,language:'nl',keyword:'overviews',page_blueprint:[{h2:'Google Overviews',purpose:'Korte introductie',cover:['Geschiedenis']}],
 competitor_table:[{rank:1,what_they_have:'Google Overviews implementatie foutdiagnose indexering praktijkvoorbeeld'}]});
 assert.equal(v.coverage[0].inPlan,'');
});
test('replay only asks for missing IDs, reviews additions, rejects changes to locked IDs',async()=>{
 const url='https://example.org', evidence='De pagina heeft een duidelijke titel en goed leesbare tekst.';
 const points=['Inhoud','Titel'].map(point=>({point}));
 const item={heading:'Controleer de duidelijke titel',sentences:['Geef de pagina een duidelijke titel voor de bezoeker.', 'Zorg dat de tekst goed leesbaar is.'].map(text=>({text,evidence,source_url:url}))};
 const approved={point_id:1,text:'vaste tekst'};
 const b={ai_quality_check:{ready_for_generation:false,missing:['list_section']},generation_usage:{snapshot:{points,pages:[{url,text:evidence}],own:[],citations:[]}},
  list_section:{items:[approved],checked:{missing:[2],kept:2}},editorial_status:'checked'};
 const result=await require('../src/prewrite-replay.cjs').rewrite(b,{keyword:'titel',language:'nl',readiness:()=>({ready_for_generation:true,missing:[]}),ask:async label=>label==='list_retry'?{items:[{...item,point_id:1},{...item,point_id:2}]}:{approved:[2]}});
 assert.equal(result.ai_quality_check.ready_for_generation,true);
 assert.deepEqual(result.list_section.items[0],approved);
 assert.deepEqual(result.list_section.checked.missing,[]);
 assert.equal(result.list_section.items.length,2);
});
test('compact planning includes every valid system within the character budget',()=>{
 const observations=['google','chatgpt','perplexity','claude','copilot'].map(engine=>({engine,checked:true,validation_status:'valid',answer_excerpt:'test '.repeat(2200)}));
 const prompt=require('../src/prewrite-brief-research.cjs').compact({observations},'long '.repeat(5000),7000);
 for(const {engine} of observations)assert.ok(prompt.includes(engine));
 assert.ok(prompt.length<=7000);
});

const database=process.env.PREWRITE_E2E_DATABASE_URL||'';
test('private revision uses the database snapshot only for an identical query and never sends it to the browser',
 {skip:!/^postgres(?:ql)?:\/\/[^@]+@(?:127\.0\.0\.1|localhost)(?::\d+)?\//.test(database)&&'Requires disposable PostgreSQL'},async()=>{
 const {Pool}=require('pg'),express=require('express'),request=require('supertest');
 const crypto=require('node:crypto'),key=()=>crypto.randomBytes(32).toString('hex');
 const schema='replay_'+key().slice(0,10);
 const pool=new Pool({connectionString:database,options:'-c search_path='+schema});
 const app=express(),previous=key(),keyword='seo content optimalisatie';
 const calls=[];
 try{
  await pool.query('CREATE SCHEMA '+schema);
  await pool.query(`CREATE TABLE prewrite_briefs (id SERIAL PRIMARY KEY,client_id INT,status TEXT,keyword TEXT,language TEXT,region TEXT,
     brief_json JSONB,published_url TEXT,created_at TIMESTAMP DEFAULT NOW(),public_site TEXT,public_access_hash TEXT UNIQUE,implementation_reports JSONB DEFAULT '[]')`);
  const brief={keyword,research_only:true,ai_quality_check:{ready_for_generation:true},editorial_status:'review_needed',
    generation_usage:{snapshot:{version:1,pages:[{text:'private passage'}],urls:[]}}};
  await pool.query("INSERT INTO prewrite_briefs(status,keyword,language,region,brief_json,public_access_hash) VALUES('open',$1,'nl','nl',$2,$3)",[keyword,brief,crypto.createHash('sha256').update(previous).digest('hex')]);
  app.use(express.json());
  require('../src/free-prewrite.cjs').registerFreePrewrite(app,pool,{perWeek:0,generate:async ctx=>{
   calls.push(ctx);
   await pool.query("UPDATE prewrite_briefs SET status='open',brief_json=$2 WHERE id=$1",[ctx.id,ctx.replay.brief_json]);
  }});
  const response=await request(app).get('/api/free-pre-write/result').set('Authorization','Bearer '+previous).expect(200);
  assert.equal(response.body.can_rewrite,true);
  assert.ok(!response.text.includes('private passage'));
  const post=q=>request(app).post('/api/free-pre-write').set('Authorization','Bearer '+key()).send({keyword:q,region:'nl',language:'nl',reuseResearch:true,revisionOf:previous});
  await post('andere vraag').expect(400);
  await post(keyword).expect(202);
  for(let i=0;i<100&&!calls.length;i++)await new Promise(r=>setTimeout(r,25));
  assert.equal(calls.length,1);
  assert.deepEqual(calls[0].replay.brief_json,brief);
 }finally{
  await pool.query('DROP SCHEMA '+schema+' CASCADE');
  await pool.end();
 }
});

test('partial lists block readiness, retain retry and refresh rejection details',async()=>{
 const replay=require('../src/prewrite-replay.cjs');
 const b={ai_quality_check:{ready_for_generation:true,missing:[],readiness_score:100},
  generation_usage:{snapshot:{version:1,points:[{point:'prijs'},{point:'levering'}],pages:[{url:'https://example.org',text:'Levering aan huis.'}],citations:[]}},
  list_section:{items:[{point_id:1}],checked:{missing:[2],gaps:{2:'unconfirmed'}}}};
 const result=await replay.rewrite(b,{keyword:'bezorging',language:'nl',ask:async()=>({items:[]})});
 assert.equal(result.ai_quality_check.ready_for_generation,false);
 assert.deepEqual(result.ai_quality_check.missing,['list_section']);
 assert.equal(result.list_section.checked.gaps[2],'omitted');
 assert.ok(replay.available(result));
 assert.equal(b.ai_quality_check.ready_for_generation,true);
 result.ai_quality_check.missing.push('paa_answers');
 assert.equal(replay.available(result),false);
});
test('legacy research reports with missing points show a quality warning',()=>{
 const b={content_decision:{},keyword:'tuin',ai_quality_check:{ready_for_generation:true},list_section:{checked:{missing:[1,3]}}};
 const result=require('../src/free-prewrite.cjs').__test.view({status:'open',language:'nl',keyword:'tuin',public_site:null,brief_json:b},x=>x);
 assert.deepEqual(result.not_passed?.missing,['list_section']);
 assert.equal(result.brief.ai_quality_check.ready_for_generation,false);
});

test('legacy replay narrows a rejected effect once and rechecks the correction without touching approved points',async()=>{
 const url='https://example.org',evidence='De pagina heeft een duidelijke titel en goed leesbare tekst.';
 const row={point_id:2,heading:'Controleer de duidelijke titel',sentences:['Geef de pagina een duidelijke titel voor de bezoeker.', 'Zorg dat de tekst goed leesbaar is.'].map(text=>({text,evidence,source_url:url}))};
 const fixed={point_id:1,text:'vast'};
 const b={editorial_status:'checked',list_section:{items:[fixed],checked:{missing:[2],kept:2}},
 generation_usage:{snapshot:{points:[{point:'Inhoud'},{point:'Titel'}],pages:[{url,text:evidence}],citations:[]}}};
 let reviews=0;const prompts=[];
 const result=await require('../src/prewrite-replay.cjs').rewrite(b,{keyword:'titel',language:'nl',ask:async(label,prompt)=>{
  if(label==='list_retry'){
   prompts.push(prompt);
   const draft=structuredClone(row);
   if(prompts.length===1)draft.sentences[1].text='Een duidelijke titel verhoogt de kans op meer bezoekers.';
   return {items:[draft]};
  }
  return ++reviews===1?{approved:[],issues:[{point_id:2,sentence:2,rule:'unsupported_effect'}]}:{approved:[2]};
 }});
 assert.equal(reviews,2);
 assert.match(prompts[1],/unsupported_effect/);
 assert.doesNotMatch(prompts[1],/1\. Inhoud/);
 assert.deepEqual(result.list_section.items[0],fixed);
 assert.deepEqual(result.list_section.checked.missing,[]);
 assert.ok(!JSON.stringify(result).includes('meer bezoekers'));
});

test('saved effect rejection survives a different issue on the next draft',async()=>{
 const url='https://example.org/info',evidence='De pagina heeft een duidelijke titel en goed leesbare tekst.';
 const row={point_id:1,heading:'Controleer de duidelijke titel',alternative:'Geef een duidelijke titel',sentences:['Geef de pagina een duidelijke titel voor de bezoeker.', 'Zorg dat de tekst goed leesbaar is.'].map(text=>({text,evidence,source_url:url}))};
 const point='Een duidelijke titel verdubbelt het bezoek.';
 const snapshot={points:[{point,sources:[{excerpt:'Begin met de titel.'}]}],pages:[{url,text:evidence}],citations:[],
   listFeedback:[{point_id:1,sentence:0,rule:'unsupported_effect',claim:'Verdubbel het bezoek'}]};
 const b={editorial_status:'checked',list_section:{items:[],checked:{missing:[1],kept:0}},generation_usage:{snapshot}};
 const prompts=[];let reviews=0;
 const result=await require('../src/prewrite-replay.cjs').rewrite(b,{language:'nl',keyword:'titel',ask:async(label,input)=>{
   if(label==='list_retry'){prompts.push(input);return {items:[row]};}
   return ++reviews===1?{approved:[],issues:[{point_id:1,sentence:2,rule:'vague_action'}]}:{approved:[],alternative_approved:[1]};
 }});
 assert.equal(prompts.length,2);
 for(const prompt of prompts){assert.ok(!prompt.includes(point));assert.match(prompt,/unsupported_effect/);}
 assert.deepEqual(result.list_section.checked.missing,[]);
 assert.equal(result.list_section.items[0].heading,row.alternative);
 assert.deepEqual(result.generation_usage.snapshot.listFeedback,[]);
});
