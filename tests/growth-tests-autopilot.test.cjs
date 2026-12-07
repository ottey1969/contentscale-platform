'use strict';
// Core answers on autopilot (owner 2026-12-07): drafts from the page's own text, approval by the owner, publication in
// WordPress only on the owner's Publish after the baseline, reminder e-mails.
const test=require('node:test'),assert=require('node:assert/strict');
const DL=require('../src/growth-tests/drafts.cjs');
const WP=require('../src/growth-tests/wp-publish.cjs');

const BEFORE='Kort antwoord: AI-zoek begrijpt de betekenis en de bedoeling van een vraag in plaats van alleen woorden te vergelijken. Het zet tekst om in getallen (embeddings), zoekt met vector search passages met dezelfde betekenis.';
const PAGE=BEFORE+' Retrieval-Augmented Generation (RAG) haalt actuele bronnen op. Een taalmodel schrijft één antwoord met links naar de bronnen. In 2024 kwam AI Mode.';
const GOOD='AI-zoek werkt in vier stappen. Eerst zet het systeem je vraag en alle teksten om in getallen (embeddings). Daarna zoekt het met vector search de passages met dezelfde betekenis. Met RAG haalt het actuele bronnen op. Tot slot schrijft een taalmodel uit die passages één antwoord, met links naar de bronnen.';

test('the label of the current answer is kept (live 2026-12-07: saved without "Kort antwoord:")',()=>{
 assert.equal(DL.labelOf(BEFORE),'Kort antwoord:');
 assert.equal(DL.withLabel(BEFORE,GOOD),'Kort antwoord: '+GOOD);
 assert.equal(DL.withLabel(BEFORE,'Kort antwoord: '+GOOD),'Kort antwoord: '+GOOD,'not twice');
 assert.equal(DL.withLabel('Content scaling betekent iets.','Kort gezegd: Content scaling is iets.'),'Content scaling is iets.','no label where there was none');
});

test('draft problems: length, links, invented numbers, missing label, "this article"',()=>{
 const base={before:BEFORE,pageText:PAGE,question:'hoe ai zoek werkt'};
 assert.deepEqual(DL.issues({...base,after:'Kort antwoord: '+GOOD}),[]);
 assert.match(DL.issues({...base,after:GOOD}).join(),/must start with “Kort antwoord:”/);
 assert.match(DL.issues({...base,after:'Kort antwoord: te kort.'}).join(),/too short/);
 assert.match(DL.issues({...base,after:'Kort antwoord: '+GOOD+' Zie https://example.com.'}).join(),/link/);
 assert.match(DL.issues({...base,after:'Kort antwoord: '+GOOD+' Het kost 49 euro.'}).join(),/numbers that are not on the page: 49/);
 assert.doesNotMatch(DL.issues({...base,after:'Kort antwoord: '+GOOD+' Sinds 2024 bestaat AI Mode.'}).join(),/numbers/,'a number from the page is fine');
 assert.match(DL.issues({...base,after:'Kort antwoord: In dit artikel lees je hoe AI-zoek werkt. '+GOOD}).join(),/announces the article/);
});

test('a draft is asked again with its problems; the label is added; the page text is the only source',async()=>{
 const asked=[];
 const r=await DL.writeDraft({question:'hoe ai zoek werkt',before:BEFORE,pageText:PAGE,language:'nl'},{generate:async p=>{asked.push(p);
  return JSON.stringify({answer:asked.length===1?GOOD+' Het kost 49 euro.':GOOD})}});
 assert.equal(asked.length,2);assert.match(asked[1],/numbers that are not on the page: 49/);assert.match(asked[0],/Use ONLY facts that are in the page text/);
 assert.match(asked[0],/Start with exactly: "Kort antwoord:"/);
 assert.deepEqual(r,{draft:'Kort antwoord: '+GOOD,issues:[]});
 const bad=await DL.writeDraft({question:'q',before:BEFORE,pageText:PAGE},{generate:async()=>'no json'});
 assert.deepEqual(bad,{draft:'',issues:['no answer from the AI']});
});

test('WordPress: only the answer paragraph changes; a <strong> label keeps its markup; typographic quotes match',()=>{
 const raw='<!-- wp:paragraph -->\n<p class="byline">Door Ottmar · 10 november 2026</p>\n<!-- /wp:paragraph -->\n\n<!-- wp:paragraph -->\n<p><strong>Kort antwoord:</strong> AI-zoek begrijpt de betekenis en de bedoeling van een vraag in plaats van alleen woorden te vergelijken. Het zet tekst om in getallen (embeddings), zoekt met vector search passages met dezelfde betekenis.</p>\n<!-- /wp:paragraph -->\n<p>Rest blijft.</p>';
 const out=WP.replaceAnswer(raw,BEFORE,'Kort antwoord: '+GOOD+' Een site & zijn pagina\'s.');
 assert.match(out,/<p><strong>Kort antwoord:<\/strong> AI-zoek werkt in vier stappen\./);
 assert.match(out,/Een site &amp; zijn pagina's\.<\/p>/);
 assert.equal(out.replace(/<p><strong>Kort antwoord:[\s\S]*?<\/p>/,'X'),raw.replace(/<p><strong>Kort antwoord:[\s\S]*?<\/p>/,'X'),'everything else is byte for byte the same');
 // The page shows ’ where the stored content has an apostrophe.
 const b2='Kort antwoord: Bij AI-content draait het om kwaliteit, niet om het gereedschap; maak niet veel pagina’s om te ranken.';
 const r2='<p>Kort antwoord: Bij AI-content draait het om kwaliteit, niet om het gereedschap; maak niet veel pagina\'s om te ranken.</p>';
 assert.match(WP.replaceAnswer(r2,b2,'Kort antwoord: Nieuw antwoord hier.'),/^<p>Kort antwoord: Nieuw antwoord hier\.<\/p>$/);
 assert.throws(()=>WP.replaceAnswer('<p>iets anders</p>',BEFORE,GOOD),/ANSWER_NOT_FOUND/);
 assert.throws(()=>WP.replaceAnswer(r2+r2,b2,'x'),/ANSWER_FOUND_TWICE/);
 assert.equal(WP.replaceAnswer('<p>Content scaling betekent iets.</p>','Content scaling betekent iets.','Content scaling is iets anders.'),'<p>Content scaling is iets anders.</p>');
});

test('WordPress credentials come only from the server environment, per site',()=>{
 const env={GROWTH_TESTS_WP_CREDENTIALS:JSON.stringify({'https://nl.contentscale.site':{user:'ottmar',app_password:'abcd efgh'}})};
 assert.deepEqual(WP.credentials('https://nl.contentscale.site',env),{user:'ottmar',password:'abcd efgh'});
 assert.equal(WP.credentials('https://es.contentscale.site',env),null);
 assert.equal(WP.credentials('https://nl.contentscale.site',{}),null);
});

// ---- End to end with Postgres: drafts, review, approval, reminder e-mails, Publish in WordPress with backup. ----
const DB=process.env.GROWTH_E2E_DATABASE_URL||'';
const KEY='growth-tests-secret-0123456789';
const {sign}=require('../src/owner-session.cjs');
const cookie=()=>{const exp=Date.now()+3600000;return 'gf_admin='+exp+'.'+sign(KEY,String(exp))};
test('core answers on autopilot end to end (Postgres)',{skip:!DB&&'GROWTH_E2E_DATABASE_URL not set'},async t=>{
 const express=require('express'),request=require('supertest'),{Pool}=require('pg');
 const pool=new Pool({connectionString:DB});t.after(()=>pool.end());
 for(const x of ['growth_test_backups','growth_test_settings','growth_test_ranks','growth_test_guards','growth_test_checks','growth_test_pages','growth_tests'])await pool.query('DROP TABLE IF EXISTS '+x);
 const {registerGrowthTests,ensure}=require('../src/growth-tests/routes.cjs');await ensure(pool);
 const start=Date.parse('2026-01-05T08:00:00Z');let clock=start;const DAY=86400000;
 const filler='<p>Meer uitleg over het werk, de materialen en de planning van een reparatie aan een gewoon huis, met de stappen die een vakman zet.</p>';
 const OLD_A='Kort antwoord: AI-zoek begrijpt de betekenis en de bedoeling van een vraag in plaats van alleen woorden te vergelijken. Het zet tekst om in getallen (embeddings).';
 const OLD_B='Content scaling betekent dat je team meer nuttige content publiceert en onderhoudt, zonder kwaliteitsverlies.';
 // One store for WordPress and the live site: what Publish saves is what the site shows (with ’ for ').
 const wpStore={'https://site.test/a/':`<p class="byline">Door Ottmar · 10 november 2026</p>\n<p><strong>Kort antwoord:</strong> AI-zoek begrijpt de betekenis en de bedoeling van een vraag in plaats van alleen woorden te vergelijken. Het zet tekst om in getallen (embeddings).</p>${filler}`,
  'https://site.test/b/':`<p>Content scaling betekent dat je team meer nuttige content publiceert en onderhoudt, zonder kwaliteitsverlies.</p>${filler}`,
  'https://site.test/c/':`<p>Een dakgoot vervangen is een klus voor een droge dag met een stevige ladder en twee mensen op de steiger.</p>${filler}`,
  'https://site.test/d/':`<p>Een schoorsteen vegen voorkomt brand en is in veel gemeenten elk jaar verplicht voor wie hout stookt.</p>${filler}`};
 const render=raw=>raw.replace(/'/g,'’');
 const readHtml=async url=>wpStore[url]?{status:200,final_url:url,truncated:false,html:`<!doctype html><html><head><title>T ${url}</title></head><body><main><article><h1>H ${url}</h1>${render(wpStore[url])}</article></main></body></html>`}:{status:404,html:'',truncated:false};
 const aio=async()=>({status:'OK',aio_present:true,aio_state:'NO_AIO',references:[]});
 const drafts={'https://site.test/a/':"AI-zoek werkt in vier stappen. Het systeem zet je vraag en alle teksten om in getallen (embeddings) en zoekt passages met dezelfde betekenis. Daarna haalt het bronnen op en schrijft een taalmodel uit die passages één antwoord, met links naar de bronnen die het gebruikte voor de lezer van de pagina's.",
  'https://site.test/b/':'Content scaling is meer nuttige content publiceren en bijhouden zonder dat de kwaliteit daalt, met 49 nieuwe pagina’s per maand en een vast proces: één lezersvraag per pagina, een vaste briefing, hergebruik van bronnen en een redacteur die vóór publicatie alles controleert en goedkeurt.'};
 let asked=0;const draftWriter=async p=>{asked++;return JSON.stringify({answer:/AI-zoek begrijpt/.test(p)?drafts['https://site.test/a/']:/Content scaling betekent/.test(p)?drafts['https://site.test/b/']:''})};
 const saves=[];let failSaveOf=null;const ids={};let nid=1;
 const wpFor=origin=>origin==='https://site.test'?{find:async url=>{ids[url]=ids[url]||nid++;return {type:'pages',id:ids[url],raw:wpStore[url],modified:'m'}},
  save:async(type,id,raw)=>{const url=Object.keys(ids).find(u=>ids[u]===id);if(url===failSaveOf)throw Error('WordPress HTTP 500');saves.push(url);wpStore[url]=raw;return {}}}:null;
 const mails=[];const sendMail=async m=>{mails.push(m);return true};
 const app=express();app.use(express.json());
 const {tick}=registerGrowthTests(app,pool,{adminKey:KEY,readHtml,aio,draftWriter,wpFor,sendMail,appUrl:'https://app.test',now:()=>new Date(clock),schedule:false});
 const api=(m,p,b)=>request(app)[m]('/api/owner/tests'+p).set('Cookie',cookie()).send(b);
 const id=(await api('post','',{type:'MICROSEMANTICS',name:'Core answers',country:'nl',language:'nl',device:'mobile',pages:[
  {url:'https://site.test/a/',role:'TREATED',query:'hoe werkt ai zoek',core_before:OLD_A},{url:'https://site.test/b/',role:'TREATED',query:'content scaling',core_before:OLD_B},
  {url:'https://site.test/c/',role:'CONTROL',query:'dakgoot vervangen'},{url:'https://site.test/d/',role:'CONTROL',query:'schoorsteen vegen'}]}).expect(200)).body.id;
 await api('post','/settings',{emails:'owner@example.com, nope'}).expect(400);
 await api('post','/settings',{emails:'owner@example.com'}).expect(200);

 await t.test('drafts are written from the page text, keep the label, and invented numbers are flagged; review mail goes once',async()=>{
  await tick();
  const r=(await api('get','/review').expect(200)).body;assert.equal(r.to_review,2);assert.deepEqual(r.emails,['owner@example.com']);
  const [a,b]=r.tests[0].pages;
  assert.match(a.core_draft,/^Kort antwoord: AI-zoek werkt in vier stappen\./);assert.deepEqual(a.draft_issues,[]);
  assert.match(b.draft_issues.join(),/numbers that are not on the page: 49/);
  assert.equal(mails.length,1);assert.match(mails[0].subject,/^To review: 2 new core answer/);assert.match(mails[0].html,/https:\/\/app\.test\/owner\/tests#review/);
  await tick();assert.equal(mails.length,1,'once');
  const n=asked;await tick();assert.equal(asked,n,'a page with a draft gets no new draft');
 });
 await t.test('approve: draft as it is, or the owner’s edit (label added); invented numbers and links are refused',async()=>{
  const r=(await api('get','/review')).body.tests[0];const [a,b]=r.pages;
  await api('post','/'+id+'/approve',{page_id:a.id}).expect(200);
  assert.match((await api('post','/'+id+'/approve',{page_id:b.id}).expect(400)).body.error,/numbers that are not on the page: 49/,'the AI draft may not bring numbers that are not on the page');
  assert.match((await api('post','/'+id+'/approve',{page_id:b.id,text:'Content scaling is meer content via https://x.test publiceren.'}).expect(400)).body.error,/link/);
  const edited='Content scaling is meer nuttige content publiceren en bijhouden zonder dat de kwaliteit daalt. Dat lukt met een vast proces: één lezersvraag per pagina, een vaste briefing, hergebruik van bestaande bronnen en een redacteur die vóór publicatie controleert of alles klopt.';
  const ok=(await api('post','/'+id+'/approve',{page_id:b.id,text:edited}).expect(200)).body.review;
  assert.ok(ok.approved);assert.equal(ok.can_publish,false,'not before the end of the baseline');
  assert.match((await api('post','/'+id+'/publish',{}).expect(409)).body.error,/^Available from 2026-01-19/);
  assert.deepEqual(saves,[],'nothing written before the baseline ends');
 });
 await t.test('baseline over: one e-mail; Publish writes all or nothing, with a backup',async()=>{
  clock=start+14*DAY+3600000;await tick();
  assert.equal(mails.length,2);assert.match(mails[1].subject,/^Baseline done: publish/);assert.match(mails[1].html,/All new core answers are approved/);
  await tick();assert.equal(mails.length,2,'once');
  const before={...wpStore};failSaveOf='https://site.test/b/';
  assert.match((await api('post','/'+id+'/publish',{}).expect(502)).body.error,/nothing was changed/);
  assert.deepEqual(wpStore,before,'the first page was put back');
  assert.equal((await pool.query('SELECT change_published_at FROM growth_tests WHERE id=$1',[id])).rows[0].change_published_at,null);
  failSaveOf=null;saves.length=0;
  const out=(await api('post','/'+id+'/publish',{}).expect(200)).body;
  assert.deepEqual(saves,['https://site.test/a/','https://site.test/b/']);
  assert.match(wpStore['https://site.test/a/'],/<p><strong>Kort antwoord:<\/strong> AI-zoek werkt in vier stappen\./);
  assert.match(wpStore['https://site.test/a/'],/^<p class="byline">Door Ottmar · 10 november 2026<\/p>/,'the rest of the content is untouched');
  assert.ok(out.test.change_live_at,'verified live although the site shows ’ where the answer has \'');
  assert.equal(out.execution.state,'CHANGE_VERIFIED');
  assert.equal((await pool.query('SELECT COUNT(*)::int AS n FROM growth_test_backups WHERE test_id=$1 AND restored_at IS NULL',[id])).rows[0].n,2);
  assert.equal((await api('post','/'+id+'/publish',{}).expect(409)).body.error.slice(0,17),'Already published');
 });
 await t.test('restore puts the backed-up content back',async()=>{
  await api('post','/'+id+'/restore',{}).expect(200);
  assert.match(wpStore['https://site.test/a/'],/AI-zoek begrijpt de betekenis/);
  await api('post','/'+id+'/restore',{}).expect(409);
 });
});
