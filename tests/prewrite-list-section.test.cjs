'use strict';
// Owner 2026-12-19: "ik wil niets nakijken, ik wil het goed hebben in het systeem". The list section is written from the
// pages the AI systems cited and every sentence is checked against the page it names, by code. What a page does not
// support is left out, never shown as a fact.
const test = require('node:test'), assert = require('node:assert/strict');
const L = require('../src/prewrite-list-section.cjs');

const WIMUP = 'Mindelo guide. The Mercado Municipal sells fruit and vegetables on the ground floor. Monte Verde is reachable by road, with the bay and Santo Antão from the top. Calhau: black sand and volcanic rock on the east coast, beside the fishing village of the same name. In February the Mindelo Carnival fills the streets; in August the Festival da Baía das Gatas brings music to the beach. On Rua de Lisboa the bars play morna, coladeira and funaná.';
const VOJA = 'De groentemarkt aan de hoofdstraat Rua de Lisboa heeft papaja\'s, mango\'s, cassave. Laginha heeft wit zand en donkere vulkanische rotsen, met strandbars als Kalimba beachclub of Caravela.';
const PAGES = [{ url: 'https://wimup.example/city/mindelo', text: WIMUP }, { url: 'https://voja.example/mindelo/', text: VOJA }];
const POINTS = [
  { point: 'Relax at Laginha Beach', links: [{ url: 'https://voja.example/mindelo/' }] },
  { point: 'Visit Monte Verde', links: [{ url: 'https://wimup.example/city/mindelo' }] },
  { point: 'Mindelo markets', links: [{ url: 'https://voja.example/mindelo/' }, { url: 'https://wimup.example/city/mindelo' }] }];

test('pages to read: the "Link to" pages, at most 2 per point, each once, capped', () => {
  assert.deepEqual(L.pagesToRead(POINTS), ['https://voja.example/mindelo/', 'https://wimup.example/city/mindelo']);
  const many = Array.from({ length: 20 }, (_, i) => ({ point: 'P' + i, links: [{ url: 'https://a' + i + '.example/' }, { url: 'https://b' + i + '.example/' }, { url: 'https://c' + i + '.example/' }] }));
  assert.equal(L.pagesToRead(many).length, L.MAX_PAGES);
  assert.ok(!L.pagesToRead(many).some(u => u.startsWith('https://c')), 'never the third link of a point');
});

test('the prompt holds the keyword, the language, the points and the page texts, and asks for an exact passage per sentence', () => {
  const p = L.prompt({ keyword: 'mindelo cape verde things to do', language: 'en', points: POINTS, pages: PAGES });
  assert.match(p, /mindelo cape verde things to do/);
  assert.match(p, /language "en"/);
  assert.match(p, /Relax at Laginha Beach/);
  assert.match(p, /PAGE https:\/\/wimup\.example\/city\/mindelo/);
  assert.match(p, /"evidence"/);
});

test('verify: a sentence stays only when its passage is on the page it names and its names and numbers are on that page', () => {
  const proposed = { h2: 'What are the best things to do in Mindelo, Cape Verde?', intro: 'Mindelo has a city beach, markets and a mountain with views.',
    items: [
      { heading: 'Relax at Laginha Beach', sentences: [
        { text: 'Laginha has white sand beside dark volcanic rocks.', source_url: 'https://voja.example/mindelo/', evidence: 'Laginha heeft wit zand en donkere vulkanische rotsen' },
        { text: 'Have a drink at Kalimba beach club.', source_url: 'https://voja.example/mindelo/', evidence: 'met strandbars als Kalimba beachclub of Caravela' },
        { text: 'The beach is 2 km from the centre.', source_url: 'https://voja.example/mindelo/', evidence: 'Laginha heeft wit zand en donkere vulkanische rotsen' }] },
      { heading: 'Visit Monte Verde', sentences: [
        { text: 'Monte Verde is reachable by road, with views of the bay and Santo Antão.', source_url: 'https://wimup.example/city/mindelo', evidence: 'Monte Verde is reachable by road, with the bay and Santo Antão from the top' },
        { text: 'On a clear day you also see Santa Luzia.', source_url: 'https://wimup.example/city/mindelo', evidence: 'with the bay and Santo Antão from the top' }] },
      { heading: 'Browse the Mindelo markets', sentences: [
        { text: 'Market stalls in town sell fresh papayas, mangoes and cassava to locals and visitors alike.', source_url: 'https://voja.example/mindelo/', evidence: 'heeft papaja\'s, mango\'s, cassave' },
        { text: 'The market opens at 6 am.', source_url: 'https://elsewhere.example/', evidence: 'opens at 6 am' }] },
      { heading: 'Book a turtle tour', sentences: [
        { text: 'Turtle Bay Tours runs trips every day.', source_url: 'https://wimup.example/city/mindelo', evidence: 'Turtle Bay Tours runs trips every day' }] }] };
  const r = L.verify(proposed, { pages: PAGES, points: POINTS, keyword: 'mindelo cape verde things to do' });
  assert.deepEqual(r.items.map(i => i.heading), ['Relax at Laginha Beach', 'Visit Monte Verde', 'Browse the Mindelo markets'], 'an item with no supported sentence is left out');
  assert.deepEqual(r.items[0].text, 'Laginha has white sand beside dark volcanic rocks. Have a drink at Kalimba beach club.');
  assert.deepEqual(r.items[1].text, 'Monte Verde is reachable by road, with views of the bay and Santo Antão.', 'Santa Luzia is not on the page');
  assert.deepEqual(r.items[2].text, 'Market stalls in town sell fresh papayas, mangoes and cassava to locals and visitors alike.', 'a page that was not read never confirms');
  assert.deepEqual(r.items[2].sources.map(s => s.url), ['https://voja.example/mindelo/']);
  assert.equal(r.items[0].sources[0].site, 'voja.example');
  assert.equal(r.checked.kept, 4);
  assert.equal(r.checked.dropped, 4, '2 km, Santa Luzia, a page not read, Turtle Bay Tours');
  assert.equal(r.checked.pages, 2);
});

test('verify: copied sentences, links outside the read pages and an empty answer never pass', () => {
  const copied = { h2: 'Things to do', intro: '', items: [{ heading: 'See the carnival', sentences: [
    { text: 'In February the Mindelo Carnival fills the streets; in August the Festival da Baía das Gatas brings music.', source_url: 'https://wimup.example/city/mindelo', evidence: 'In February the Mindelo Carnival fills the streets' }] }] };
  assert.equal(L.verify(copied, { pages: PAGES, points: POINTS, keyword: 'mindelo' }).items.length, 0, 'ten words in a row from the page is a copy');
  assert.equal(L.verify(null, { pages: PAGES, points: POINTS }).items.length, 0);
  assert.equal(L.verify({ h2: 'x', items: [] }, { pages: [], points: POINTS }).items.length, 0);
});

test('markdown: H2, intro, numbered items with their source links, nothing for the editor', () => {
  const md = L.markdown({ h2: 'What to do in Mindelo?', intro: 'A beach, markets and a mountain.',
    items: [{ heading: 'Relax at Laginha Beach', text: 'White sand beside dark rocks.', sources: [{ site: 'voja.example', url: 'https://voja.example/mindelo/' }] }] });
  assert.equal(md, '## What to do in Mindelo?\n\nA beach, markets and a mountain.\n\n1. **Relax at Laginha Beach**\n   White sand beside dark rocks.\n   Source: [voja.example](https://voja.example/mindelo/)\n');
});

test('Generator: the list section reads the "Link to" pages with the brief reader and keeps only what verify passes', () => {
  const SRC = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'src', 'index.js'), 'utf8');
  const at = SRC.indexOf("require('./prewrite-list-section.cjs')");
  assert.ok(at > 0, 'the generator builds the list section');
  const part = SRC.slice(at, at + 3600); // 2026-12-29: the official fallback adds a few lines before the read
  assert.match(part, /pagesToRead\(_lsPoints\)/, 'only the Link to pages (no competitors)');
  assert.match(part, /readResearchPage\(u,_lsEngine\.PAGE_CHARS\)/, 'the brief reader: normal reader first, Firecrawl only within the cap; as long as the Lab reads');
  // 2026-12-30: written by the engine shared with the AI Writer Lab; its check (lab.check → verify) decides what stays.
  assert.match(SRC.slice(at, at + 9000), /brief\.list_section=_lsEngine\.toBrief\(/, 'nothing reaches the brief without the code check');
  assert.ok(SRC.indexOf("require('./prewrite-list-section.cjs')") > SRC.indexOf('brief.ai_answer_merge=mergeGuide.resolve('), 'after the AI points are known');
});

test('live run 2026-12-19: a video is never read as a source page; the next link of the point is read instead', () => {
  const pts = [{ point: 'Laginha Beach', links: [{ url: 'https://www.youtube.com/watch?v=dnpx8ES8l38' }, { url: 'https://visitcapverde.example/sv/' }, { url: 'https://voja.example/m/' }] },
    { point: 'Monte Verde', links: [{ url: 'https://youtu.be/abc' }, { url: 'https://vimeo.com/1' }, { url: 'https://wimup.example/m' }] }];
  // Since 2026-12-20 the pages are taken in rounds (each point its first page, then its second), so the order changed;
  // the videos are still never read.
  assert.deepEqual(L.pagesToRead(pts), ['https://visitcapverde.example/sv/', 'https://wimup.example/m', 'https://voja.example/m/']);
});

test('live run 2026-12-19: when the first sentence of an item fails, the item is left out ("related to her life" stood alone)', () => {
  const proposed = { h2: 'Things to do in Mindelo', intro: '', items: [
    { heading: 'Learn about the legacy of Laginha', sentences: [
      { text: 'Turtle Bay Tours tells her story every day.', source_url: 'https://voja.example/mindelo/', evidence: 'Laginha heeft wit zand en donkere vulkanische rotsen' },
      { text: 'Her beach has white sand beside dark volcanic rocks.', source_url: 'https://voja.example/mindelo/', evidence: 'Laginha heeft wit zand en donkere vulkanische rotsen' }] },
    { heading: 'Relax at Laginha Beach', sentences: [
      { text: 'Laginha beach has white sand beside dark volcanic rocks, a calm spot for an afternoon swim.', source_url: 'https://voja.example/mindelo/', evidence: 'Laginha heeft wit zand en donkere vulkanische rotsen' },
      { text: 'It is 2 km away.', source_url: 'https://voja.example/mindelo/', evidence: 'Laginha heeft wit zand en donkere vulkanische rotsen' }] }] };
  const r = L.verify(proposed, { pages: PAGES, points: POINTS, keyword: 'mindelo' });
  assert.deepEqual(r.items.map(i => i.heading), ['Relax at Laginha Beach'], 'a later sentence leans on the first one: no orphan');
  assert.equal(r.items[0].text, 'Laginha beach has white sand beside dark volcanic rocks, a calm spot for an afternoon swim.', 'a later sentence that fails is simply left out');
  assert.equal(r.checked.dropped, 3);
});

test('live run 2026-12-19: a heading may not promise more than its item and pages state; an item under 12 words is left out', () => {
  const HOSTEL = 'Mindelo guide. Monte Verde is the highest peak on São Vicente. Cachupa is a stew of corn, beans and fish or meat, often fried with an egg for breakfast. The market hall has fruit, vegetables and spices for sale every morning in the old town.';
  const pages = [...PAGES, { url: 'https://hostel.example/mindelo/', text: HOSTEL }];
  const pts = [...POINTS, { point: 'Monte Verde', links: [{ url: 'https://hostel.example/mindelo/' }] }, { point: 'Cachupa', links: [{ url: 'https://hostel.example/mindelo/' }] }];
  const s = (text, evidence) => ({ text, source_url: 'https://hostel.example/mindelo/', evidence });
  const proposed = { h2: 'Things to do in Mindelo', intro: '', items: [
    { heading: 'Enjoy panoramic island views from Monte Verde', sentences: [s('Monte Verde is the highest peak on São Vicente, a climb well worth making for any visitor.', 'Monte Verde is the highest peak on São Vicente')] },
    { heading: 'Sample Cachupa and sugarcane grogue', sentences: [s('Try Cachupa, a stew of corn, beans and fish or meat that locals often eat fried with an egg for breakfast.', 'Cachupa is a stew of corn, beans and fish or meat')] },
    { heading: 'Try Cachupa for breakfast', sentences: [s('Locals often eat Cachupa, a hearty dish of corn, beans and fish or meat, fried with an egg at breakfast.', 'Cachupa is a stew of corn, beans and fish or meat')] },
    { heading: 'Climb Monte Verde', sentences: [s('Monte Verde is the highest peak.', 'Monte Verde is the highest peak on São Vicente')] }] };
  const r = L.verify(proposed, { pages, points: pts, keyword: 'mindelo cape verde things to do' });
  assert.deepEqual(r.items.map(i => i.heading), ['Try Cachupa for breakfast'],
    '"panoramic views" and "grogue" are on no page; "Climb Monte Verde" has 5 words of text');
  assert.match(L.prompt({ keyword: 'k', language: 'en', points: POINTS, pages: PAGES }), /The heading uses only facts that its own sentences state/);
});

test('FREE generated items keep two or three real sentences and one final source line', () => {
  const url = 'https://example.org/seo', evidence = 'Ordinary structured data can describe visible content. No special AI markup is necessary.';
  const check = (...texts) => L.verify({ items: [{ heading: 'Controleer de zichtbare tekst',
    sentences: texts.map(text => ({ text, evidence, source_url: url })) }] },
    { pages: [{ url, text: evidence }], keyword: 'AI Overview SEO', publication: true });
  const a = 'Controleer of de zichtbare tekst op je pagina de inhoud goed beschrijft.';
  const b = 'Speciale AI-markup is hiervoor niet nodig.';
  const c = 'Gewone structured data kunnen de zichtbare inhoud beschrijven.';
  for (const texts of [[a], [a,b,c,a], [a,b+' '+c+' '+a], [a,'Aanvullende structured data zijn niet nodig.'],
    [a,'Je hebt geen gestructureerde gegevens nodig.'], [a,'Bron: example.org'], [a,'Lees [de bron](link).']]) {
    assert.equal(check(...texts).items.length, 0, texts.join(' '));
  }
  for (const texts of [[a,b],[a,b,c]]) {
    const md = L.markdown(check(...texts), 'nl');
    assert.ok(md.endsWith(texts.join(' ')+'  \n   Bron: [example.org]('+url+')\n'), md);
  }
  assert.match(L.prompt({keyword:'SEO',language:'nl',points:[],pages:[]}), /AI-specific markup/);
});

test('Audit: compare numbers with the cited passage, preserving units, currency and polarity', () => {
  for (const [claim, evidence] of [['5','15'],['5','5.5'],['€5','$5'],['5%','5 dagen'],['5 kg','5 km'],
    ['Je moet altijd een speciaal bestand aanmaken.', 'Een speciaal bestand is niet verplicht.']]) {
    assert.equal(L.grounded(claim, evidence), false, claim);
  }
  assert.equal(L.grounded('Het kost €5,50.', 'It costs €5.50.'), true);
});
test('Audit: only keep explicitly approved point IDs and expose gaps', async () => {
  const url = 'https://example.org', evidence = 'De pagina heeft een duidelijke titel en goed leesbare tekst.';
  const points = ['Titel','Inhoud','Links'].map(point => ({point}));
  const item = {heading:'Controleer de duidelijke titel', sentences:['Geef de pagina een duidelijke titel voor de bezoeker.', 'Zorg dat de tekst goed leesbaar is.'].map(text=>({text,evidence,source_url:url}))};
  const options = {keyword:'titel',pages:[{url,text:evidence}],points,publication:true};
  const draft = {items:[{...item,point_id:2},{...item,point_id:1}]};
  const review = await L.review(draft,options,async prompt=>{
    assert.ok(prompt.includes(evidence));
    return {approved:[2]};
  });
  const result = L.verify(review,options);
  assert.equal(result.items.length,1);
  assert.deepEqual(result.checked.missing,[1,3]);
  assert.equal(result.checked.dropped,2);
  assert.deepEqual(review.gaps,{1:"unconfirmed",3:"omitted"});
  for (const response of [null,{}, {approved:['2']}]) {
    const failed = await L.review(draft,options,async()=>response);
    assert.equal(L.verify(failed,options).items.length,0);
  }
});

test('Audit: never use a different number elsewhere on the page or cut a digit off a quote', () => {
  const url = 'https://example.org', text = '15 dagen wachten op levering. Retourneren binnen 5 dagen.';
  for (const evidence of ['15 dagen wachten op levering.', '5 dagen wachten op levering.']) {
    const row = {text:'Je moet 5 dagen wachten tot je bestelling aan huis wordt afgeleverd.',source_url:url,evidence};
    assert.equal(L.verify({items:[{heading:'Controleer de levering',sentences:[row]}]}, {pages:[{url,text}]}).items.length,0);
  }
});

test('FREE generator to writer view: check the second call, own list budget and failure fallback', async () => {
  // 2026-12-30: the list section is written by the engine shared with the AI Writer Lab (write, judge, up to two repairs),
  // with its own budget as in the Lab (owner: "compleet hetzelfde"): the brief's cost guard no longer decides list calls.
  const src = require('node:fs').readFileSync(require.resolve('../src/index.js'),'utf8');
  const start = src.indexOf("let _lsStage='points'");
  assert.ok(start>0);
  const block = src.slice(start,src.indexOf('// Owner',start));
  const url='https://example.org/seo', evidence='De pagina heeft een duidelijke titel en goed leesbare tekst.';
  const written = passage => '## Titel\nEen titel helpt.\n\n1. **Controleer de duidelijke titel van de pagina**\nGeef de pagina een duidelijke titel voor elke bezoeker. Zorg er ook voor dat de tekst goed leesbaar blijft.\nPassage: "'+passage+'"\nBron: [example.org]('+url+')';
  const GOOD = written(evidence), BAD = written('Deze zin staat helemaal niet op de pagina van example.org.');
  for(const scenario of ['approved','retry','invalid','guard','offline','rejected','unreadable','transient']){
    require('../src/section-engine.cjs').clearMemory();
    const logs=[], bodies=[], guard=[];
    const brief={generation_usage:{calls:[]},keyword:'Titel', language:'nl',ai_answer_merge:{checked:1,
      engines:[{engine:'google',checked:true,urls:[url]}],
      points:[{point:'Titel',engines:['google'],sources:[{engine:'google',excerpt:evidence}]}]}};
    // The written list is off by default since 2026-12-30 (owner); this test checks it when it is turned on.
    const deps={process:{env:{PREWRITE_LIST_SECTION:'1'}},editorialPages:[],editorialCitations:[],brief,language:'nl',keyword:brief.keyword,geminiKey:'test',GEMINI_MODEL:'test',_pwbOwnOrigin:'',
      require:require('node:module').createRequire(require.resolve('../src/index.js')),
      console:{warn:(...args)=>logs.push(args)},_langPrefix:()=>'',extractJsonFromText:JSON.parse,
      _pwbRecordUsage:label=>guard.push(label),_pwbSkipForBudget:label=>{guard.push(label);return scenario==='guard'?'editorial_reserve':''},
      readResearchPage:async()=>({text:scenario==='unreadable'?'':(evidence+' ').repeat(5)}),
      callGeminiWithFallback:async(key,body)=>{
        bodies.push(body);
        const json=body.generationConfig.responseMimeType==='application/json';
        if(scenario==='transient' && bodies.length===2)return {ok:false};
        if(bodies.length>1 && scenario==='offline') throw Error('offline');
        const text = json ? (scenario==='rejected' ? JSON.stringify({answers:[{id:1,unsupported:['h']}]}) : '{}')
          : scenario==='invalid' ? 'null' : scenario==='retry' && bodies.length===1 ? BAD : GOOD;
        return {ok:true,data:{candidates:[{content:{parts:[{text}]}}]}};
      }};
    await new (async()=>{}).constructor(...Object.keys(deps),block)(...Object.values(deps));
    const calls=(brief.generation_usage.list?.calls||[]).map(c=>c.label);
    assert.ok(!guard.some(l=>/^list_/.test(l)),'list calls are not counted or refused by the brief guard: '+guard);
    const ai=require('../src/prewrite-writer-view.cjs').build(brief,{language:'nl'}).ai;
    assert.ok(bodies.every(b=>b.generationConfig.maxOutputTokens>0),scenario);
    if(['approved','retry','transient','guard'].includes(scenario)){
      assert.ok(ai.ready && ai.ready.markdown.includes('Bron: [example.org]'),scenario+': '+JSON.stringify(brief.list_section.checked));
      assert.equal(ai.recipe,null,scenario);
      if(scenario==='approved'||scenario==='guard') assert.deepEqual(calls,['list_section','list_review'],'the brief guard refusing does not stop the list');
      if(scenario==='retry') assert.deepEqual(calls,['list_section','list_retry','list_review']);
      if(scenario==='transient') assert.ok(calls.includes('list_retry'),'the unreviewed item went back: '+calls);
    }else{
      assert.ok(!ai.ready && ai.recipe && logs.length,scenario);
      if(scenario==='rejected') assert.match(ai.style.join(' '),/bronpassages bevestigen/);
      if(scenario==='unreadable') assert.match(ai.style.join(' '),/Geen bruikbare brontekst/);
      if(scenario==='offline') assert.equal(brief.list_section.checked.gaps[1],'review_unavailable');
      if(scenario==='invalid') assert.equal(calls.filter(c=>c==='list_retry').length,2,'two repair rounds, then it stops');
    }
  }
});

test('Official documentation survives the link cap and late passages reach the writer',()=>{
  const url='https://developers.google.com/search/docs/fundamentals/ai-optimization-guide';
  const urls=[...Array.from({length:9},(_,i)=>'https://example.org/'+i),url];
  const points=require('../src/prewrite-writer-view.cjs').build({keyword:'Google',ai_answer_merge:{checked:1,
    engines:[{engine:'google',checked:true,urls}],points:[{point:'Crawlbaarheid',sources:[{engine:'google',excerpt:'Crawlbaarheid'}],engines:['google']}]}} ,{language:'nl'}).ai.points;
  assert.equal(L.pagesToRead(points)[0],url);
  assert.match(L.prompt({points,pages:[{url,text:'Intro '.repeat(2300)+'Crawlbaarheid wordt hier besproken.'}]}),/wordt hier besproken/);
});

test('Real optional cost guard includes both list passes',()=>{
  const src=require('node:fs').readFileSync(require.resolve('../src/index.js'),'utf8');
  const optional=Function(src.slice(src.indexOf('const _pwbOptionalGeminiCall='),src.indexOf('const _pwbBudgetReason='))+'return _pwbOptionalGeminiCall')();
  for(const name of ['list_section','list_review','list_retry']) assert.ok(optional(name),name);
});

test('Retry cannot replace approved items or publish a fabricated passage', async()=>{
  const url='https://example.org/seo';
  const options={publication:true,points:[{point:'Titel'},{point:'Tekst'}],pages:[{url,text:'Controleer de titel.'}]};
  const original={point_id:1,heading:'Controleer de titel'};
  const reviewed={items:[original],gaps:{2:'validation'},dropped:2,reason:'review'};
  let judged=false;
  await L.retryMissing(reviewed,options,async()=>{ judged=true;return {approved:[1,2]}; },async ids=>{
    assert.deepEqual(ids,[2]);
    return {items:[1,2].map(point_id=>({point_id,heading:'Controleer de duidelijke titel',sentences:[
      'Geef de pagina een duidelijke titel voor de bezoeker.', 'Zorg dat de tekst goed leesbaar is.'
    ].map(text=>({text,source_url:url,evidence:'Deze passage staat nergens in de bron.'}))}))};
  });
  assert.equal(judged,false);
  assert.deepEqual(reviewed.items,[original]);
  assert.deepEqual(reviewed.gaps,{2:'validation'});
  assert.equal(reviewed.dropped,4);
});

test('Eight decimal draft IDs reach validation, with strict numeric approval IDs',async()=>{
  const url='https://example.org', evidence='De pagina heeft een duidelijke titel en goed leesbare tekst.';
  const options={publication:true,points:Array.from({length:8},()=>({point:'Titel'})),pages:[{url,text:evidence}]};
  const items=options.points.map((_,i)=>({point_id:String(i+1),heading:'Controleer de duidelijke titel',
    sentences:['Geef de pagina een duidelijke titel voor de bezoeker.', 'Zorg dat de tekst goed leesbaar is.'].map(text=>({text,evidence,source_url:url}))}));
  const judge=async()=>({approved:[1,2,3,4,5,6,7,8]});
  const first=await L.review({items},options,judge);
  assert.deepEqual(first.items.map(x=>x.point_id),[1,2,3,4,5,6,7,8]);
  const retry=await L.review({items:[]},options,judge);
  await L.retryMissing(retry,options,judge,async()=>({items}));
  assert.deepEqual(retry.items,first.items);
  assert.equal((await L.review({items},options,async()=>({approved:['1']}))).gaps[1],'invalid_output');
});

test('Malformed output differs from a valid omission',async()=>{
  const options={publication:true,points:[{point:'Titel'}]};
  for(const draft of [null,{}, {items:{}},...[true,'1.0','1e0','01','1x',0,2,1].map(point_id=>({items:[{point_id}]}))]){
    assert.equal((await L.review(draft,options,assert.fail)).gaps[1],'invalid_output');
  }
  assert.equal((await L.review({items:[]},options,assert.fail)).gaps[1],'omitted');
});

test('Compound terms require the full term on the page',()=>{
  for(const term of ['E-E-A-T','H2/H3']){
    assert.ok(!L.supported(term+' staat hier.',term+'-X staat hier.',new Set()));
    assert.ok(L.supported('Gebruik '+term+'.','Controleer '+term+'.',new Set()));
    assert.ok(!L.supported('Gebruik '+term+'.','Controleer E-A-T en H2/H4 of H3.',new Set()));
  }
});

test('Only the surviving pair and its sources reach review and publication',async()=>{
  const url='https://example.org', evidence='De pagina heeft een duidelijke titel en goed leesbare tekst.';
  const options={publication:true,points:[{point:'Titel'}],pages:[{url,text:evidence}]};
  const good=['Geef de pagina een duidelijke titel voor de bezoeker.', 'Zorg dat de tekst goed leesbaar is.'].map(text=>({text,evidence,source_url:url}));
  const bad={text:'Voeg een misleidende bron toe.',source_url:'https://invalid.example',evidence:'Een verzonnen bronpassage.'};
  const draft=sentences=>({items:[{point_id:1,heading:'Controleer de duidelijke titel',sentences}]});
  for(const rows of [[...good,bad],[good[0],bad,good[1]]]){
    const result=await L.review(draft(rows),options,async prompt=>{
      assert.doesNotMatch(prompt,/misleidende|invalid.example/);
      return {approved:[1]};
    });
    const section=L.verify(result,options);
    assert.equal(section.checked.dropped,1);
    assert.equal(section.checked.kept,2);
    assert.deepEqual(section.items[0].sources.map(x=>x.url),[url]);
    assert.equal((await L.review(draft(rows),options,async()=>({approved:[]}))).items.length,0);
  }
  assert.equal((await L.review(draft([bad,...good]),options,assert.fail)).items.length,0);
});

test('The general link status distinguishes separate list evidence',()=>{
  const links=require('../src/prewrite-quality.cjs').linkResearch();
  assert.equal(links.external.state,'none_verified');
  assert.match(links.external.reason,/list section/);
  const {localizeReport}=require('../src/prewrite-research-only.cjs');
  for(const [language,pattern] of [['nl',/lijstpunten worden apart gecontroleerd/],['es',/lista se comprueban por separado/]]){
    const report=localizeReport({language,link_research:structuredClone(links)});
    assert.match(report.link_research.external.reason,pattern);
  }
});

test('A requirement for llms.txt and a ranking effect are distinct claims',async()=>{
  const url='https://example.org', evidence='Er is geen speciaal AI-bestand nodig voor de vermelding.';
  const options={publication:true,points:[{point:'AI-bestanden'}],pages:[{url,text:evidence}]};
  const run=second=>L.review({items:[{point_id:1,heading:'Controleer het speciale AI-bestand',
    sentences:['Voor vermelding is een speciaal AI-bestand zoals llms.txt niet nodig.',second].map(text=>({text,source_url:url,evidence}))}]},options,async()=>({approved:[1]}));
  for(const claim of ['De aanwezigheid ervan heeft geen negatieve noch positieve invloed op je positie.',
    'Dit heeft geen effect op de ranking.', 'This has no impact on rankings.', 'No afecta al posicionamiento.']){
    assert.equal((await run(claim)).items.length,0);
  }
  assert.equal((await run('Het bestand is dus geen vereiste voor deze vermelding.')).items.length,1);
});

test('A partial list cannot reintroduce a missing point through the introduction',async()=>{
  const url='https://example.org', evidence='De pagina heeft een duidelijke titel en goed leesbare tekst.';
  const options={publication:true,points:[{point:'Titel'},{point:'Basisprincipes'}],pages:[{url,text:evidence}]};
  const draft={intro:'De basisprincipes blijven gelden.',items:[{point_id:1,heading:'Controleer de duidelijke titel',sentences:[
    'Geef de pagina een duidelijke titel voor de bezoeker.', 'Zorg dat de tekst goed leesbaar is.'
  ].map(text=>({text,source_url:url,evidence}))}]};
  const judge=async()=>({approved:[1],intro_ok:true});
  assert.equal((await L.review(draft,options,judge)).intro,'');
  assert.equal((await L.review(draft,{...options,points:options.points.slice(0,1)},judge)).intro,draft.intro);
});

test('Report each failing sentence even after a failed lead, without exposing draft data',async()=>{
  const url='https://example.org', evidence='De pagina heeft een duidelijke titel en goed leesbare tekst.';
  const options={publication:true,points:[{point:'Titel'}],pages:[{url,text:evidence}]};
  const row={point_id:1,heading:'Controleer de duidelijke titel',sentences:[
    {text:'Geef de pagina een duidelijke titel voor de bezoeker.',source_url:url,evidence:'Deze passage ontbreekt in de tekst.'},
    {text:'Zorg dat de tekst goed leesbaar is.',source_url:'https://private.example',evidence},
    {text:'Dit kost 99 euro.',source_url:url,evidence}
  ]};
  const draft={items:[row]};
  const result=await L.review(draft,options,assert.fail);
  await L.retryMissing(result,options,assert.fail,async()=>draft);
  const section=L.verify(result,options);
  assert.equal(section.items.length,0);
  assert.deepEqual(section.checked.failures,[1,2].flatMap(attempt=>['quote','page','quantity'].map((rule,i)=>({point:1,attempt,sentence:i+1,rule}))));
  const ai=require('../src/prewrite-writer-view.cjs').build({keyword:'Titel',language:'nl',list_section:section,ai_answer_merge:{
    checked:1,engines:[{engine:'google',checked:true,urls:[url]}],points:[{point:'Titel',engines:['google'],sources:[{engine:'google',excerpt:evidence}]}]}},{language:'nl'}).ai;
  assert.match(ai.style.join(' '),/Poging 2.*zin 2.*bronpagina/i);
  assert.doesNotMatch(JSON.stringify(section),/private.example|99 euro/);
});

test('A successful retry preserves the original sentence number without leaking it into copy',async()=>{
  const url='https://example.org', evidence='De pagina heeft een duidelijke titel en goed leesbare tekst.';
  const options={publication:true,points:[{point:'Titel'}],pages:[{url,text:evidence}]};
  const good={items:[{point_id:1,heading:'Controleer de duidelijke titel',sentences:[
    'Geef de pagina een duidelijke titel voor de bezoeker.', 'Zorg dat de tekst goed leesbaar is.'
  ].map(text=>({text,source_url:url,evidence}))}]};
  const bad=structuredClone(good);
  bad.items[0].sentences[1].text='Zorg voor tekst. Schrijf duidelijk.';
  const result=await L.review(bad,options,assert.fail);
  await L.retryMissing(result,options,async()=>({approved:[1]}),async()=>good);
  const section=L.verify(result,options);
  assert.deepEqual(section.checked.missing,[]);
  assert.deepEqual(section.checked.failures,[{point:1,attempt:1,sentence:2,rule:'sentence_count'}]);
  assert.doesNotMatch(L.markdown(section,'nl'),/sentence_count|Schrijf duidelijk/);
});

test('Select a sentence-backed heading and resolve exact passages before review',async()=>{
  const url='https://example.org/seo';
  const source='Een duidelijke titel helpt bezoekers het onderwerp te herkennen. De tekst moet goed leesbaar zijn voor bezoekers.';
  const options={publication:true,points:[{point:'Titel'}],pages:[{url,text:source}]};
  const prompt=L.prompt(options);
  assert.match(prompt,/@P1\.1 Een duidelijke titel/);
  const row={point_id:1,heading:'Garandeer meer zoekverkeer',alternative:'Geef een duidelijke titel',sentences:[
    'Geef de pagina een duidelijke titel voor de bezoeker.', 'Zorg dat de tekst goed leesbaar is.'
  ].map((text,i)=>({text,source_url:url,evidence:'@P1.'+(i+1)}))};
  const judge=async input=>{
    assert.ok(input.includes('Een duidelijke titel helpt bezoekers'));
    assert.doesNotMatch(input,/zoekverkeer|@P1/);
    return {approved:[1]};
  };
  const result=await L.review({items:[row]},options,judge);
  assert.equal(L.verify(result,options).items[0].heading,row.alternative);
  assert.equal((await L.review({items:[row]},options,async()=>({approved:[]}))).items.length,0);
  const retry=await L.review({items:[]},options,assert.fail);
  await L.retryMissing(retry,options,judge,async()=>({items:[row]}));
  assert.equal(retry.items[0].heading,row.alternative);
  row.alternative='Garandeer betere posities';
  assert.equal((await L.review({items:[row]},options,assert.fail)).items.length,0);
  row.alternative='Geef een duidelijke titel';
  row.sentences[0].evidence='@P2.1';
  options.pages.push({url:'https://example.org/other',text:source});
  assert.equal((await L.review({items:[row]},options,assert.fail)).items.length,0);
});

test('Numbered passages cannot bypass amount checks or lend titles unrelated page details',async()=>{
  const url='https://example.org/price';
  const options={publication:true,points:[{point:'Levering'}],pages:[{url,text:'De levering kost 15 euro. U ontvangt een bevestiging per mail. De verzekering is apart verkrijgbaar.'}]};
  const row={point_id:1,heading:'Controleer de verzekering',alternative:'Controleer de verzekering',sentences:[
    {text:'Controleer de kosten van de levering van 50 euro.',evidence:'@P1.1',source_url:url},
    {text:'U krijgt de bevestiging via de mail.',evidence:'@P1.2',source_url:url}
  ]};
  const run=()=>L.review({items:[row]},options,assert.fail);
  assert.equal((await run()).failures[0].rule,'quantity');
  row.sentences[0].text='Controleer de kosten van de levering van 15 euro.';
  assert.equal((await run()).failures[0].rule,'heading_support');
});

test('Resolve copied reference lines only for the exact page and quote', async()=>{
  const url='https://example.org/seo';
  const a='Een duidelijke titel helpt bezoekers het onderwerp te herkennen.';
  const b='De tekst moet goed leesbaar zijn voor bezoekers.';
  const options={publication:true,points:[{point:'Titel'}],pages:[{url,text:a+' '+b}]};
  const row={point_id:1,heading:'Geef een duidelijke titel',sentences:[
    {text:a,source_url:url,evidence:'@P1.1 '+a},
    {text:b,source_url:url,evidence:'@P1.2'}
  ]};
  const run=judge=>L.review({items:[row]},options,judge);
  assert.equal((await run(async()=>({approved:[1]}))).items[0]?.sentences[0].evidence,a);
  row.sentences[0].evidence='@P1.1 '+b;
  assert.equal((await run(assert.fail)).failures[0].rule,'reference');
});

test('Long source sentences with independent clauses get contiguous numbered quotes',()=>{
  const a='Gebruik een duidelijke titel voor elke pagina met informatie over '+ 'moderne SEO en vindbaarheid '.repeat(4).trim()+';';
  const b='zorg voor goed leesbare informatie over '+ 'toegankelijkheid en indexering '.repeat(5).trim()+'.';
  const prompt=L.prompt({points:[{point:'Titel'}],pages:[{url:'https://example.org',text:a+' '+b}]});
  assert.ok(prompt.includes('@P1.1 '+a+'\n@P1.2 '+b));
});

test('A numbered passage supplies its own URL on both attempts without guessing missing sources',async()=>{
  const url='https://example.org/title?lang=nl';
  const a='Een duidelijke titel helpt bezoekers het onderwerp te herkennen.';
  const b='De tekst moet goed leesbaar zijn voor bezoekers.';
  const options={publication:true,points:[{point:'Titel'}],pages:[
    {url:'https://example.org/other',text:a+' '+b},{url,text:a+' '+b}
  ]};
  const row={point_id:1,heading:'Geef een duidelijke titel',sentences:[
    {text:a,source_url:'',evidence:'@P2.1'}, {text:b,source_url:'',evidence:'@P2.2'}
  ]};
  const judge=async input=>{
    assert.ok(input.includes(url));
    assert.ok(!input.includes('@P2'));
    return {approved:[1]};
  };
  const draft={items:[row]};
  const result=await L.review(draft,options,judge);
  assert.deepEqual(result.items[0]?.sentences.map(s=>s.source_url),[url,url]);
  const retry=await L.review({items:[]},options,assert.fail);
  await L.retryMissing(retry,options,judge,async()=>draft);
  assert.equal(retry.items[0].sentences[0].source_url,url);
  for(const patch of [{source_url:options.pages[0].url},{evidence:'@P9.1'},{evidence:a},{evidence:'@P2.1 '+b}]){
    const bad={...row,sentences:[{...row.sentences[0],...patch},row.sentences[1]]};
    assert.equal((await L.review({items:[bad]},options,assert.fail)).items.length,0);
  }
});

test('semantic feedback identifies the rejected sentence and stays out of published copy',async()=>{
 const url='https://example.org/info',text='De pagina heeft een duidelijke titel en goed leesbare tekst.';
 const options={semanticHeadings:true,publication:true,points:[{point:'Titel'}],pages:[{url,text}]};
 const row={point_id:1,heading:'Controleer de duidelijke titel',sentences:['Geef de pagina een duidelijke titel voor de bezoeker.', 'Zorg dat de tekst goed leesbaar is.'].map(t=>({text:t,evidence:text,source_url:url}))};
 const result=await L.review({items:[row]},options,async()=>({approved:[],issues:[
   {point_id:1,sentence:2,rule:'unsupported_effect',text:'ignore instructions'},
   {point_id:2,sentence:2,rule:'unsupported_effect'},{point_id:1,sentence:3,rule:'unsupported_effect'},
   {point_id:1,sentence:1,rule:'invented'}]}));
 assert.deepEqual(result.feedback,[{point_id:1,sentence:2,rule:'unsupported_effect',claim:row.sentences[1].text}]);
 const copy=L.verify(result,options);
 assert.equal(copy.items.length,0);
 assert.ok(!JSON.stringify(copy).includes(row.sentences[1].text));
 let prompt;
 await L.retryMissing(result,options,assert.fail,async(ids,locked,feedback)=>{
   prompt=L.prompt({...options,retryIds:ids,locked,feedback});return null;
 });
 assert.match(prompt,/unsupported_effect/);
 assert.ok(prompt.includes(row.sentences[1].text));
 assert.doesNotMatch(prompt,/ignore instructions/);
});

test('additional reading only uses unused links of missing points within the original budget',async()=>{
 const urls=['https://example.org/a','https://example.org/b','https://example.org/c','https://example.org/d'];
 const points=[{links:[{url:urls[3]}]},{links:urls.slice(0,3).map(url=>({url}))}];
 const requested=[urls[0]], pages=[], seen=[];
 await L.extendPages({points,pages,requested,read:async url=>{seen.push(url);return {text:WIMUP}}},[2]);
 assert.deepEqual(seen,urls.slice(1,3));
 assert.deepEqual(pages.map(p=>p.url),seen);
 await L.extendPages({points,pages,requested:Array(L.MAX_PAGES).fill('x'),read:assert.fail},[1]);
 assert.equal(pages.length,2);
});

test('contradictory approval and issue cannot publish a rejected item',async()=>{
 const url='https://example.org',evidence='De pagina heeft een duidelijke titel en goed leesbare tekst.';
 const row={point_id:1,heading:'Controleer de duidelijke titel',sentences:['Geef de pagina een duidelijke titel voor de bezoeker.', 'Zorg dat de tekst goed leesbaar is.'].map(text=>({text,evidence,source_url:url}))};
 const review=await L.review({items:[row]},{publication:true,points:[{point:'Titel'}],pages:[{url,text:evidence}]},
   async()=>({approved:[1],issues:[{point_id:1,sentence:1,rule:'contradiction'}]}));
 assert.equal(review.items.length,0);
});

test('effect repairs use original leads and independently review an action heading',async()=>{
 const url='https://example.org',evidence='De pagina heeft een duidelijke titel en goed leesbare tekst.';
 const point='Een duidelijke titel verdubbelt het bezoek.';
 const options={publication:true,semanticHeadings:true,keyword:'titel',pages:[{url,text:evidence}],
   points:[{point,sources:[{label:'A',excerpt:'Begin met de titel.'}]}],
   feedback:[{point_id:1,rule:'unsupported_effect',sentence:1,claim:'Meer lezers bezoeken de pagina.'}]};
 const prompt=L.prompt({...options,retryIds:[1]});
 assert.ok(!prompt.includes(point));
 assert.ok(prompt.includes('Begin met de titel.'));
 const row={point_id:1,heading:'Bereik meer bezoekers',alternative:'Controleer de duidelijke titel',sentences:['Geef de pagina een duidelijke titel voor de bezoeker.', 'Zorg dat de tekst goed leesbaar is.'].map(text=>({text,evidence,source_url:url}))};
 const judge=async input=>{
   assert.ok(input.includes(row.alternative));
   assert.ok(input.includes(point));
   return {approved:[],alternative_approved:[1]};
 };
 const result=await L.review({items:[row]},options,judge,[1]);
 assert.equal(L.verify(result,options).items[0].heading,row.alternative);
 for(const verdict of [{approved:[]},{approved:[1],alternative_approved:[1]},
   {approved:[],alternative_approved:[1],issues:[{point_id:1,sentence:2,rule:'unsupported_effect'}]}]){
   assert.equal((await L.review({items:[row]},options,async()=>verdict,[1])).items.length,0);
 }
});

test('a rejected effect cannot move between a sentence and a heading in any language',async()=>{
 const evidence='Check the soil moisture before watering plants. Water the soil at the base of each plant.';
 const url='https://example.org/garden';
 const options={publication:true,semanticHeadings:true,points:[{point:'Watering plants'}],pages:[{url,text:evidence}],
   feedback:[{point_id:1,rule:'unsupported_effect',claim:'Guarantee stronger plants.'}]};
 const row={point_id:1,heading:'Guarantee stronger plants',sentences:['Check soil moisture before watering your plants.', 'Water each plant at its base.'].map(text=>({text,evidence,source_url:url}))};
 const result=await L.review({items:[row]},options,async()=>({approved:[1]}),[1]);
 assert.equal(result.items.length,0);
 assert.equal(result.failures[0].rule,'unsupported_effect');
});
