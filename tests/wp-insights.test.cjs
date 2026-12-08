'use strict';
// ContentScale in the WordPress editor (owner 2026-12-07): the plugin asks, signed with the pairing secret, for the score,
// the core answer, a better core answer and the positions of one of its own public pages.
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),{spawnSync,execFileSync}=require('node:child_process');
const W=require('../src/wp-insights.cjs');
const {createWordPressCredentialStore}=require('../src/growth-wordpress-credentials.cjs');
const SECRET='a'.repeat(64);
const php=spawnSync('php',['-v']).status===0;
const runPhp=input=>JSON.parse(execFileSync('php',[path.join(__dirname,'php','insights-harness.php'),JSON.stringify(input)]).toString());

test('signature: fields in a fixed order; a changed field, another secret or an old timestamp is refused',()=>{
 const now=1800000000,f={timestamp:String(now),siteId:7,action:'page',url:'https://client.test/a/',country:'',language:''};
 const signature=W.sign(SECRET,f);
 assert.ok(W.signatureOk(SECRET,{...f,signature},now));
 assert.equal(W.signatureOk(SECRET,{...f,url:'https://client.test/b/',signature},now),false);
 assert.equal(W.signatureOk('b'.repeat(64),{...f,signature},now),false);
 assert.equal(W.signatureOk(SECRET,{...f,signature},now+121),false);
 assert.equal(W.signatureOk('',{...f,signature},now),false);
});

test('what holds a core answer back, in plain words',()=>{
 assert.match(W.answerIssues('','dakreparatie kosten')[0],/No answer paragraph/);
 assert.match(W.answerIssues('Een dak kost veel.','dakreparatie kosten').join(),/Short \(4 words\)/);
 assert.match(W.answerIssues('In dit artikel lees je alles over daken en hoe je ze herstelt, met de stappen, de materialen en de planning voor een gewoon huis in de stad en daarbuiten vandaag nog.','dakreparatie kosten').join(),/announces the article/);
 assert.match(W.answerIssues('Een gewoon huis heeft soms schade aan de dakgoot, en dan moet er een vakman komen die de klus met twee mensen op een droge dag doet, met een stevige ladder en goede materialen.','dakreparatie kosten').join(),/first sentence does not name the subject/);
});

test('plugin (PHP): signs exactly what the server checks; only this site’s https pages; not when not connected',{skip:!php&&'php not installed'},()=>{
 const url='https://client.test/roof-repair/';
 const out=runPhp({action:'track',url,country:'us',language:'en',site_id:7,secret:SECRET,host:'client.test'});
 assert.equal(out.sent.endpoint,'https://app.contentscale.site/api/wp-connect/insights/track');assert.equal(out.sent.redirection,0);
 const h=out.sent.headers,b=JSON.parse(out.sent.body);
 assert.deepEqual(b,{url,country:'us',language:'en'});
 assert.ok(W.signatureOk(SECRET,{timestamp:h['X-ContentScale-Timestamp'],siteId:Number(h['X-ContentScale-Site']),action:'track',url,country:'us',language:'en',signature:h['X-ContentScale-Signature']},Math.floor(Date.now()/1000)),'the Node check accepts the PHP signature');
 assert.equal(runPhp({action:'page',url:'https://other.test/x/',site_id:7,secret:SECRET,host:'client.test'}).sent,null,'another site: not sent');
 assert.equal(runPhp({action:'page',url:'http://client.test/x/',site_id:7,secret:SECRET,host:'client.test'}).sent,null,'http: not sent');
 assert.equal(runPhp({action:'page',url,site_id:0,secret:SECRET,host:'client.test'}).sent,null,'not connected: not sent');
 assert.equal(runPhp({action:'delete',url,site_id:7,secret:SECRET,host:'client.test'}).sent,null,'unknown action: not sent');
});

test('plugin files: valid PHP and JS, loaded by the plugin, in the zip, version raised',{skip:!php&&'php not installed'},()=>{
 const dir=path.join(__dirname,'..','wordpress','contentscale-connect');
 execFileSync('php',['-l',path.join(dir,'insights.php')]);
 execFileSync(process.execPath,['--check',path.join(dir,'insights.js')]);
 const main=fs.readFileSync(path.join(dir,'contentscale-connect.php'),'utf8');
 assert.match(main,/require_once __DIR__ \. "\/insights\.php";/);assert.match(main,/Version: 0\.13\.0/);
 const zip=require('../src/wp-connect-plugin-zip.cjs').buildPluginZip().toString('latin1');
 assert.ok(zip.includes('contentscale-connect/insights.js')&&zip.includes('contentscale-connect/insights.php'));
 const js=fs.readFileSync(path.join(dir,'insights.js'),'utf8');
 assert.doesNotMatch(js,/innerHTML/,'text from ContentScale is never HTML');
});

// ---------- the ContentScale route (real Express + Postgres) ----------
const DB=process.env.GROWTH_E2E_DATABASE_URL||'';
test('route end to end (Postgres): signed, own pages only, score cached, draft, track, limits, no internal data',{skip:!DB&&'GROWTH_E2E_DATABASE_URL not set'},async t=>{
 const express=require('express'),request=require('supertest'),{Pool}=require('pg');
 const pool=new Pool({connectionString:DB});t.after(()=>pool.end());
 for(const x of ['wp_insights_usage','wp_insights_scans'])await pool.query('DROP TABLE IF EXISTS '+x);
 await pool.query(`CREATE TABLE IF NOT EXISTS wp_connect_sites(id BIGSERIAL PRIMARY KEY,origin TEXT NOT NULL,label TEXT,wp_user TEXT NOT NULL,wp_app_password TEXT NOT NULL,
  signing_secret TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'connected',paired_by TEXT NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),disconnected_at TIMESTAMPTZ)`);
 await pool.query("DELETE FROM wp_connect_sites WHERE origin IN ('https://client.test','https://gone.test')");
 const store=createWordPressCredentialStore({keys:{k1:Buffer.alloc(32,7).toString('base64')},active:'k1'});
 const ins=async(origin,status)=>(await pool.query("INSERT INTO wp_connect_sites(origin,wp_user,wp_app_password,signing_secret,status,paired_by) VALUES($1,'editor','x',$2,$3,'owner') RETURNING id",
  [origin,store.seal(SECRET,{wp_url:origin+'/',wp_user:'#signing#editor'}),status])).rows[0].id;
 const site=Number(await ins('https://client.test','connected')),gone=Number(await ins('https://gone.test','disconnected'));
 const html=`<!doctype html><html lang="nl"><head><title>Dakreparatie kosten | Client</title></head><body><main><article><h1>Dakreparatie kosten: wat betaal je?</h1>
  <p>Een dak herstellen kost geld en tijd, en de prijs hangt af van de schade, de materialen en de bereikbaarheid van het dak.</p><p>${'Meer uitleg over het werk. '.repeat(30)}</p></article></main></body></html>`;
 let scans=0,drafts=0;const added=[];
 const app=express();app.use(express.json());
 W.registerWpInsights(app,pool,{readHtml:async u=>u.startsWith('https://client.test/')&&!u.includes('/weg/')?{status:200,html,truncated:false,final_url:u}:{status:404,html:'',truncated:false},
  scan:async()=>{scans++;return {score:62,recommendations:[{title:'Add a direct answer',description:'…',priority:'high'},{title:'Cite a source'},{title:'Add an author'},{title:'Fourth'}]}},
  draftWriter:async()=>{drafts++;return JSON.stringify({answer:'Dakreparatie kosten hangen af van de schade, de materialen en hoe goed het dak bereikbaar is. Een vakman bekijkt eerst de schade en geeft dan een prijs, zodat je weet wat je betaalt voordat het werk begint en wat er precies gebeurt.'})},
  pageTracker:{addPage:async b=>{added.push(b);return {status:200,body:{success:true}}},pageByUrl:async u=>u.includes('/top/')?{questions:[{query:'dakreparatie kosten',source:'from the page',now:{position:1,day:'2026-12-07'},before:null}]}:added.length?{questions:[{query:'dakreparatie kosten',source:'from the page',now:{position:14,day:'2026-12-07'},before:null}]}:null},
  credentials:()=>store});
 const call=(action,fields,{siteId=site,secret=SECRET,ts=Math.floor(Date.now()/1000)}={})=>{
  const f={timestamp:String(ts),siteId,action,url:fields.url,country:fields.country||'',language:fields.language||''};
  return request(app).post('/api/wp-connect/insights/'+action).set('X-ContentScale-Site',String(siteId)).set('X-ContentScale-Timestamp',String(ts))
   .set('X-ContentScale-Signature',W.sign(secret,f)).send({url:fields.url,country:fields.country||'',language:fields.language||''})};
 const URL_A='https://client.test/dakreparatie-kosten/';
 await t.test('refused: unsigned, other secret, old, disconnected site, other site’s page, unknown action',async()=>{
  await request(app).post('/api/wp-connect/insights/page').send({url:URL_A}).expect(403);
  await call('page',{url:URL_A},{secret:'b'.repeat(64)}).expect(403);
  await call('page',{url:URL_A},{ts:Math.floor(Date.now()/1000)-600}).expect(403);
  await call('page',{url:'https://gone.test/x/'},{siteId:gone}).expect(403);
  assert.match((await call('page',{url:'https://other.test/x/'}).expect(400)).body.error,/Only public pages of this site/);
  await call('delete',{url:URL_A}).expect(404);
  assert.equal(scans,0);
 });
 await t.test('page: score (cached 24h), core answer with what holds it back, question; nothing internal',async()=>{
  const r=(await call('page',{url:URL_A}).expect(200)).body;
  assert.equal(r.score.score,62);assert.equal(r.score.findings.length,3);
  assert.match(r.core_answer.text,/^Een dak herstellen kost geld/);assert.equal(r.question,'dakreparatie kosten');
  assert.match(r.core_answer.issues.join(),/does not name the subject/);
  assert.deepEqual(r.positions,{tracked:false});
  for(const k of ['prompt','cost','credits','token','secret','gemini'])assert.ok(!JSON.stringify(r).toLowerCase().includes(k),'no '+k);
  await call('page',{url:URL_A}).expect(200);assert.equal(scans,1,'the score is not measured again within a day');
  assert.match((await call('page',{url:'https://client.test/weg/'}).expect(422)).body.error,/HTTP 404/);
 });
 await t.test('draft: from the page text, the site is not changed',async()=>{
  const r=(await call('draft',{url:URL_A}).expect(200)).body;
  assert.match(r.draft,/^Dakreparatie kosten hangen af/);assert.deepEqual(r.issues,[]);assert.match(r.note,/Nothing was changed on your site/);
  assert.equal(r.guard,null);assert.ok(r.changes.added.length&&r.changes.removed.length,'what the draft adds and removes is listed');
 });
 await t.test('draft of a page at the top of Google: a warning first, no draft and nothing counted; written only after confirming',async()=>{
  const TOP='https://client.test/top/',before=drafts,used=async()=>(await pool.query("SELECT COUNT(*)::int AS n FROM wp_insights_usage WHERE kind='draft'")).rows[0].n,u0=await used();
  const r=(await call('draft',{url:TOP}).expect(200)).body;
  assert.equal(r.draft,null);assert.equal(r.guard.position,1);assert.match(r.guard.text,/#1 for “dakreparatie kosten”/);assert.match(r.note,/#1/);
  assert.equal(drafts,before,'no AI call');assert.equal(await used(),u0,'not counted as a draft');
  assert.equal((await pool.query("SELECT COUNT(*)::int AS n FROM wp_insights_usage WHERE kind='page' AND url=$1",[TOP])).rows[0].n,1,'counted as a page view, so it has a limit');
  const c=(await call('draft_confirmed',{url:TOP}).expect(200)).body;
  assert.match(c.draft,/^Dakreparatie kosten/);assert.equal(c.guard.position,1,'the warning stays with the draft');
  assert.equal(drafts,before+1);assert.equal(await used(),u0+1,'counted as a draft');
 });
 await t.test('track: the page tracker adds the page with the given market; positions come back',async()=>{
  const r=(await call('track',{url:URL_A,country:'nl',language:'nl'}).expect(200)).body;
  assert.deepEqual(added,[{source:'paired:'+site,url:URL_A,country:'nl',language:'nl'}]);
  assert.deepEqual(r.positions.questions,[{query:'dakreparatie kosten',source:'from the page',now:14,before:null,measured:'2026-12-07'}]);
  // The signed country is part of the signature: changing it after signing is refused.
  const ts=Math.floor(Date.now()/1000),f={timestamp:String(ts),siteId:site,action:'track',url:URL_A,country:'nl',language:'nl'};
  await request(app).post('/api/wp-connect/insights/track').set('X-ContentScale-Site',String(site)).set('X-ContentScale-Timestamp',String(ts))
   .set('X-ContentScale-Signature',W.sign(SECRET,f)).send({url:URL_A,country:'us',language:'nl'}).expect(403);
 });
 await t.test('daily limit per site',async()=>{
  await pool.query("INSERT INTO wp_insights_usage(site_key,kind) SELECT $1::text,'draft' FROM generate_series(1,$2)",[String(site),W.LIMITS.draft]);
  assert.match((await call('draft',{url:URL_A}).expect(429)).body.error,/daily limit/);
 });
});

test('editor box: the element with data-post has its own id, not the meta box id WordPress puts on the wrapper',()=>{
 // WordPress renders add_meta_box('X',…) as <div id="X" class="postbox">. An inner div with the same id
 // made getElementById return the wrapper, so post=null reached admin-ajax and the box said "Access denied.".
 const dir=path.join(__dirname,'..','wordpress','contentscale-connect');
 const php=fs.readFileSync(path.join(dir,'insights.php'),'utf8'),js=fs.readFileSync(path.join(dir,'insights.js'),'utf8');
 const boxId=php.match(/add_meta_box\('([^']+)'/)[1];
 const holder=php.match(/<div id="([^"]+)" data-post=/)[1];
 const read=js.match(/getElementById\('([^']+)'\)/)[1];
 assert.notEqual(holder,boxId,'inner id must differ from the meta box id');
 assert.equal(read,holder,'the script reads the element that carries data-post');
});

test('draft writer: Gemini call turns thinking off (else 2.5 Flash spends the output budget and returns nothing); a failed call is retried, not fatal',async()=>{
 const DL=require('../src/growth-tests/drafts.cjs');let sent=null;
 const fetchImpl=async(u,o)=>{sent=JSON.parse(o.body);return {ok:true,json:async()=>({candidates:[{content:{parts:[{text:'{"answer":"x"}'}]}}]})}};
 await DL.gemini({apiKey:'k',fetchImpl})('p');
 assert.deepEqual(sent.generationConfig.thinkingConfig,{thinkingBudget:0});
 assert.ok(sent.generationConfig.maxOutputTokens>=2048);
 let n=0;const answer='Que la IA te cite significa que ChatGPT o Perplexity nombran tu página como fuente en su respuesta. Para lograrlo escanea la página, abre con una respuesta directa, añade entidades y datos estructurados, demuestra la autoría y deja entrar a los bots de IA en tu sitio web hoy mismo.';
 const generate=async()=>{n++;if(n===1)throw Error('AI HTTP 503');return 'Here you go: {"answer":"'+answer+'"}'};
 const d=await DL.writeDraft({question:'que la ia te cite',before:'Antes.',pageText:answer,language:'es'},{generate});
 assert.equal(d.draft,answer);
});

test('draft review: warning for a page in the top 3, what changes, new names, and “already says this”',()=>{
 assert.equal(W.guardOf([{query:'consultor geo',now:14}]),null);
 assert.equal(W.guardOf([{query:'consultor geo',now:null}]),null);
 const g=W.guardOf([{query:'consultoria geo',now:null},{query:'consultor geo',now:1}]);
 assert.equal(g.position,1);assert.match(g.text,/#1 for “consultor geo”/);assert.match(g.text,/AI Overview/);assert.match(g.text,/one sentence/);
 assert.equal(W.guardOf([{query:'x y',now:3}]).position,3);
 const before='Un consultor GEO es un especialista que mejora la visibilidad de una empresa en respuestas generadas por inteligencia artificial. Analiza menciones y citas, verifica fuentes y optimiza contenido e información de marca para facilitar su comprensión y atribución.';
 const after='Un consultor GEO es un especialista que consigue que tu marca sea citada y recomendada en las respuestas de ChatGPT, Perplexity, Claude, Gemini y Google AI Overviews. Audita si la IA ya menciona tu marca y optimiza tus textos.';
 const c=W.changesOf(before,after);
 assert.deepEqual(c.new_names,['ChatGPT','Perplexity','Claude','Gemini','Google AI Overviews']);
 assert.ok(c.added.includes('citada')&&c.removed.includes('atribución'));assert.equal(c.verdict,'changed');
 assert.match(c.warnings.join(),/adds names.*ChatGPT/i);
 const same=W.changesOf(before,before.replace('mejora la visibilidad','aumenta la visibilidad'));
 assert.equal(same.verdict,'same');assert.match(same.notes.join(),/already says this/);
 assert.deepEqual(W.changesOf(before,before.replace('artificial.','artificial. Lo hace Ana.')).new_names,['Ana']);
});

test('editor box: confirm step without browser dialogs; the plugin signs the confirmed draft',{skip:!php&&'php not installed'},()=>{
 const js=fs.readFileSync(path.join(__dirname,'..','wordpress','contentscale-connect','insights.js'),'utf8');
 assert.doesNotMatch(js,/\b(confirm|alert|prompt)\(/,'no browser dialogs');
 assert.match(js,/draft_confirmed/);
 const out=runPhp({action:'draft_confirmed',url:'https://client.test/a/',site_id:7,secret:SECRET,host:'client.test'});
 assert.equal(out.sent.endpoint,'https://app.contentscale.site/api/wp-connect/insights/draft_confirmed');
});

test('core answer: the defining paragraph is found, and what stands between the title and it is named',()=>{
 // es.contentscale.site/que-es-un-ai-overview/ (owner 2026-12-08: "the direct answer must be at the top"):
 // title, an intro line, two buttons, then the answer.
 const page=`<html><body><header><nav><a href="/">Inicio</a></nav></header><main><article><h1>¿Qué es un AI Overview de Google?</h1>
  <p>La guía completa en español: cómo funcionan los resúmenes de IA, qué le hacen a tu tráfico orgánico, y cómo estructurar tu contenido para ser citado como fuente.</p>
  <div><a class="btn" href="/scan">Escanea tu página gratis →</a> <a class="btn2" href="/tracker">Prueba el AI Citations Tracker gratis</a></div>
  <div class="box"><p><strong>¿Qué es un AI Overview?</strong> Un AI Overview es un resumen generado por inteligencia artificial que aparece en la parte superior de los resultados de búsqueda, antes de los enlaces orgánicos.</p></div>
  <p>${'Más texto de la guía. '.repeat(20)}</p></article></main></body></html>`;
 const a=W.coreAnswerOf(page,'¿Qué es un AI Overview de Google');
 assert.match(a.text,/^¿Qué es un AI Overview\? Un AI Overview es un resumen/);
 assert.deepEqual(a.before,{paragraphs:1,buttons:2});
 assert.match(W.placeIssue(a.before),/not the first block under the title: 1 paragraph and 2 buttons come before it/);
 // Right under the title: nothing to say.
 const top=page.replace(/<p>La guía[\s\S]*?<\/div>\s*/,'');
 assert.deepEqual(W.coreAnswerOf(top,'¿Qué es un AI Overview de Google').before,{paragraphs:0,buttons:0});
 assert.equal(W.placeIssue({paragraphs:0,buttons:0}),null);
 // A byline under the title does not count; a page without a defining paragraph keeps the first paragraph.
 const byline=top.replace('<h1>','<h1>').replace('</h1>','</h1><p>Por Ottmar Francisca · Actualizado el 4 de agosto de 2026</p>');
 assert.deepEqual(W.coreAnswerOf(byline,'¿Qué es un AI Overview de Google').before,{paragraphs:0,buttons:0});
 assert.match(W.coreAnswerOf(page,'precio de tejados').text,/^La guía completa/);
});

test('review findings: names never pass as "no change"; WordPress header H1; intro that says "qué es"; plural subject; byline links; CTA paragraph',()=>{
 const before='Un consultor GEO es un especialista que mejora la visibilidad de una empresa en respuestas generadas por inteligencia artificial. Analiza menciones y citas, verifica fuentes y optimiza contenido e información de marca para facilitar su comprensión y atribución.';
 // 1. A draft that only adds names is a change, with a warning.
 const names=W.changesOf(before,before+' Funciona en ChatGPT, Perplexity y Gemini.');
 assert.equal(names.verdict,'changed');assert.deepEqual(names.new_names,['ChatGPT','Perplexity','Gemini']);assert.match(names.warnings.join(),/adds names/);
 // Names at a sentence start and after a colon; reordered names already there are not new; negation is a change.
 assert.deepEqual(W.changesOf(before,before+' ChatGPT y Perplexity lo citan: Gemini también.').new_names,['ChatGPT','Perplexity','Gemini']);
 assert.deepEqual(W.changesOf('Aparece en AI Overviews de Google y más.','Aparece en Google AI Overviews y más.').new_names,[]);
 assert.equal(W.changesOf(before,before.replace('es un especialista','no es un especialista')).verdict,'changed');
 // 2. Standard WordPress theme: the H1 sits in <header class="entry-header">; the site header is still left out.
 const wp=`<html><body><header class="site-header"><a href="/">ContentScale</a><nav><a href="/x">Menu</a></nav></header><main><article>
  <header class="entry-header"><h1 class="entry-title">¿Qué es un AI Overview de Google?</h1><div class="entry-meta">Por <a href="/a">Ottmar Francisca</a> · <a href="#c">3 comentarios</a></div></header>
  <div class="entry-content"><p>La guía completa en español: cómo funcionan los resúmenes de IA, qué le hacen a tu tráfico orgánico, y cómo estructurar tu contenido para ser citado como fuente.</p>
  <p><a class="wp-block-button__link" href="/scan">Escanea tu página gratis</a></p>
  <p>Un AI Overview es un resumen generado por inteligencia artificial que aparece en la parte superior de los resultados de búsqueda, antes de los enlaces orgánicos de Google.</p></div></article></main></body></html>`;
 const a=W.coreAnswerOf(wp,'¿Qué es un AI Overview de Google');
 assert.match(a.text,/^Un AI Overview es un resumen/);
 assert.deepEqual(a.before,{paragraphs:1,buttons:1},'byline links are not buttons; a paragraph with only a button link is a button');
 // 3. An intro that says "qué es" / "what … is" is not the answer.
 const intro=wp.replace('La guía completa en español: cómo funcionan','En esta guía te explicamos qué es un AI Overview, cómo funcionan');
 assert.match(W.coreAnswerOf(intro,'¿Qué es un AI Overview de Google').text,/^Un AI Overview es un resumen/);
 const en=`<html><body><main><h1>What is an AI Overview?</h1><p>In this guide we explain what an AI Overview is, how it works and what it does to your organic traffic from Google search.</p>
  <p>An AI Overview is a summary generated by artificial intelligence that Google shows at the top of the search results, above the organic links.</p></main></body></html>`;
 assert.match(W.coreAnswerOf(en,'What is an AI Overview').text,/^An AI Overview is a summary/);
 // 4. Plural question, singular answer; two-letter subject words count.
 assert.match(W.coreAnswerOf(wp,'¿Qué son los AI Overviews').text,/^Un AI Overview es un resumen/);
});
