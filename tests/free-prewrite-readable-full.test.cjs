'use strict';
// Owner 2026-11-29: "er staat niet in welke concurrenten, welke gaps ze hebben op hun page … zelfde voor AI-systemen,
// wat hebben ze, wat zou ik moeten hebben … mooi afgescheiden per onderwerp; een editor of wie dan ook heeft hier meer aan
// en begrijpt wat we doen, nu is het alleen voor een pro of AI." Step 1 shows the whole brief in plain words, one block
// per topic, before Copy brief and Download. Also: in the Tracker the competitor URL showed as "/^https:/".
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const express=require('express');
const {registerFreePrewrite}=require('../src/free-prewrite.cjs');
let chromium=null;try{({chromium}=require('playwright'))}catch{}

test('Tracker brief: the competitor and AI source URL checks survive the page template (no "/^https:/" link)',()=>{
 const src=fs.readFileSync(path.join(__dirname,'..','src','index.js'),'utf8');
 const start=src.indexOf('function renderPrewriteBrief(b) {');assert.ok(start>0);
 const body=src.slice(start,src.indexOf('\n}\n',start));
 // Inside the page template "\/\/" becomes "//", which turns the rest of the line into a comment.
 assert.doesNotMatch(body,/\/\^https:\\\/\\\//,'no /^https:\\/\\// regex inside the template');
 assert.match(body,/_safeCu=/);
});

const KEY='e'.repeat(64);
const BRIEF={language:'es',keyword:'cómo saber si chatgpt menciona mi empresa',
 content_decision:{recommended_treatment:'CREATE_NEW_PAGE',reason:'No page covers checking mentions yet.'},
 meta_package:{h1:'Cómo saber si ChatGPT menciona tu empresa',seo_title:'Saber si ChatGPT menciona tu empresa',meta_description:'Un método paso a paso para comprobar si ChatGPT menciona, cita o recomienda tu empresa.',url_slug:'/chatgpt-menciona-mi-empresa/'},
 search_intent:{primary:'informational'},
 opening_passage:{direct_answer:'Para saber si ChatGPT menciona tu empresa, haz las preguntas de un cliente en un chat nuevo.'},
 ai_answer:{key_takeaways:['Prueba en un chat nuevo.'],who_is_it_for:'Dueños de empresas.',why_it_matters:'Los clientes preguntan a la IA.'},
 quick_facts:[{label:'Bot de OpenAI',value:'OAI-SearchBot'}],
 definitive_outline:[{h2:'¿Por qué es importante saber si ChatGPT te menciona?',target_words:300,purpose:'Establecer la relevancia.',cover:['Importancia de la visibilidad en IA','Cambio en los hábitos de búsqueda'],citation_hook:'La forma más fiable es simular las consultas de un cliente.'}],
 competitor_table:[{rank:1,page_title:'Cómo aparecer en ChatGPT',domain:'tumarca.digital',exact_url:'https://tumarca.digital/como-aparecer-en-chatgpt/',what_they_have:'Explica que ChatGPT no indexa.',the_gap:'No da un método para saber si ya te menciona.',what_to_add:'Un método paso a paso de verificación.'}],
 ai_systems_analysis:{chatgpt:{checked:true,evidence_source:'manual',answer_summary:'ChatGPT recomienda hacer pruebas con prompts.',recommended_companies:['Brand X'],citation_sources:[{source_name:'enjoybedigital.com',exact_url:'https://www.enjoybedigital.com/como-saber/'}],domain_citations:['enjoybedigital.com'],exact_page_citations:[]},
  claude:{checked:false}},
 aio_citation_gap:'The AI Overview cites guides with a numbered method; add one.',
 internal_link_targets:[{anchor_text:'Visibilidad en IA',link_to:'https://es.contentscale.site/visibilidad-en-ia/',reason:'Same topic'}],
 external_link_targets:[{anchor_text:'Deep research in ChatGPT',exact_url:'https://chatgpt.com/features/deep-research/',supports_claim:'Cómo ChatGPT usa fuentes.'}],
 entity_strategy:{primary:['ChatGPT','Empresa'],secondary:['OAI-SearchBot'],supporting:['robots.txt'],relationships:[{subject:'OAI-SearchBot',relation:'rastrea',object:'tu web'}]},
 paa_questions:[{q:'¿Cómo saber si ChatGPT menciona mi empresa?',a:'Simula búsquedas de clientes.'}],
 faq_questions:['¿Es lo mismo una mención que una recomendación?'],
 evidence:{trust_signals:['Método paso a paso claro.'],experience_to_include:'Incluye las pruebas que hiciste.'},
 ai_source_leads:[{url:'https://relevantia.ai/como-saber/',system:'chatgpt'}],
 balance:{limitations:['Las respuestas varían entre sesiones.'],who_should_not_use_it:['Quien busca resultados garantizados.'],comparisons:[{a:'Verificar mención',b:'Intentar aparecer',why_it_matters:'Diagnóstico frente a estrategia.'}]},
 use_cases:[{audience:'Pequeña empresa local',scenario:'Quiere saber si aparece para fontanero en su ciudad.',benefit:'Sabrá si debe optimizar.'}],
 conclusion:{recap:'Saber si ChatGPT te menciona requiere pruebas.',outlook:'La visibilidad en IA evoluciona.',recommendation:'Aplica el método paso a paso.'},
 fact_safety:{verify_first:['El nombre exacto del bot.']},
 action_plan:[{step:1,action:'Crea la página con el H1.'}]};
function app(){const a=express();a.use(express.json());a.use(express.static(path.join(__dirname,'..','public')));registerFreePrewrite(a,{query:()=>{throw Error('no database')}});return a}

test('Step 1: the whole brief in plain words, one block per topic, before Copy brief',{skip:!chromium&&'Playwright not installed',timeout:60000},async()=>{
 const srv=app().listen(0),base='http://127.0.0.1:'+srv.address().port;
 const browser=await chromium.launch();
 try{
  const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/api/free-pre-write/result',r=>r.fulfill({contentType:'application/json',body:JSON.stringify({success:true,status:'open',language:'es',region:'es',
   website:'https://es.contentscale.site/',keyword:BRIEF.keyword,target:{mode:'CREATE',url:'https://es.contentscale.site/chatgpt-menciona-mi-empresa/'},instructions:'CREATE',brief:BRIEF})}));
  await page.route('**/api/free-pre-write/implementation-report',r=>r.fulfill({contentType:'application/json',body:JSON.stringify({success:true,history:[],editor_brief:{meta_package:BRIEF.meta_package}})}));
  // The reader picked English for a Spanish brief (rl=1; owner 2026-12-13: by default the report follows the brief).
  await page.goto(base+'/free-pre-write/r?lang=en&rl=1#'+KEY);
  const box=page.locator('#brief-readable');await box.waitFor({state:'visible'});
  assert.ok((await box.boundingBox()).y<(await page.locator('#copy-brief').boundingBox()).y);
  const headings=await box.locator('h3').allInnerTexts();
  const want=['What to do','Page','Start the page with this answer','Quick facts','Page plan: sections in this order','Competitors: what they have, what they miss, what you add',
   'AI systems: what they answer and cite','Link to these own pages','External sources (verified)','Entities','Questions to answer on the page','Evidence and trust (E-E-A-T)',
   'Balanced view','Use cases','Conclusion','Check before you write it down','Steps'];
  let at=-1;for(const h of want){const i=headings.indexOf(h);assert.ok(i>at,'"'+h+'" in order in '+JSON.stringify(headings));at=i;}
  const text=await box.innerText();
  for(const s of ['Cómo aparecer en ChatGPT','https://tumarca.digital/como-aparecer-en-chatgpt/','Explica que ChatGPT no indexa.','No da un método para saber si ya te menciona.','Un método paso a paso de verificación.',
   'ChatGPT Search','ChatGPT recomienda hacer pruebas con prompts.','https://www.enjoybedigital.com/como-saber/',/* new page (owner 2026-12-13): cannot be cited yet, not "Your site cited: no" */'New page: not published yet, so it cannot be cited yet.','Claude','not researched',
   'The AI Overview cites guides with a numbered method; add one.','Importancia de la visibilidad en IA','La forma más fiable es simular las consultas de un cliente.',
   'https://chatgpt.com/features/deep-research/','Cómo ChatGPT usa fuentes.','OAI-SearchBot → rastrea → tu web','Simula búsquedas de clientes.','¿Es lo mismo una mención que una recomendación?',
   'Método paso a paso claro.','Incluye las pruebas que hiciste.','https://relevantia.ai/como-saber/','Las respuestas varían entre sesiones.','Quien busca resultados garantizados.',
   'Verificar mención vs Intentar aparecer','Pequeña empresa local','Saber si ChatGPT te menciona requiere pruebas.','Aplica el método paso a paso.','Research only: never link to these pages.']) assert.ok(text.includes(s),s);
  assert.equal(await box.locator('a[href^="https://tumarca.digital"]').count(),0,'a competitor is never a link');
  assert.doesNotMatch(text,/[{}]|"\w+":/,'no JSON');
  assert.deepEqual(errors,[]);
 }finally{await browser.close();srv.close()}
});

test('the verified CTA and image brief are readable in EN, NL and ES', { skip: !chromium && 'Playwright not installed', timeout: 30000 }, async () => {
  const server = app().listen(0);
  let browser;
  try {
    browser = await chromium.launch();
    const origin = 'http://127.0.0.1:' + server.address().port;
    for (const [lang, label, imageHeading] of [
      ['en', 'Open the tool', 'Image brief'],
      ['nl', 'Open het hulpmiddel', 'Beeldbrief'],
      ['es', 'Abrir la herramienta', 'Guía de imágenes']
    ]) {
      const destination = 'https://app.customer.example/check?lang=' + lang;
      const brief = {
        ...BRIEF,
        offer_research: { state: 'relevant_offer_observed' },
        first_party_offers: [{ url: destination, heading: 'SEO checker', verification: 'page_observed' }],
        intent_plan: { primary_action: { url: destination } },
        image_brief: [{ filename: 'tool.webp', instructions: 'Use verified tool evidence.' }]
      };
      const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
      await page.route('**/api/free-pre-write/result', route => route.fulfill({ json: {
        status: 'open', language: lang, keyword: brief.keyword, brief, website: 'https://customer.example/',
        target: { mode: 'CREATE', url: 'https://customer.example/seo-checker/' }
      } }));
      await page.route('**/api/free-pre-write/implementation-report', route => route.fulfill({ json: { history: [], editor_brief: brief } }));
      await page.goto(origin + '/free-pre-write/r?lang=' + lang + '#' + KEY);
      const tool = page.getByRole('link', { name: label, exact: true });
      await tool.waitFor({ timeout: 5000 });
      assert.equal(await tool.getAttribute('href'), destination);
      assert.equal(await page.getByRole('heading', { name: imageHeading, exact: true }).count(), 1);
      await page.close();
    }
  } finally {
    await browser?.close();
    server.close();
  }
});

test('EXPAND: an existing page goes to Free Growth; the Pre-Write page shows no research, only where to go (owner 2026-12-20)', {
  skip: !chromium && 'Playwright not installed', timeout: 30000
}, async () => {
  const server = app().listen(0);
  let browser;
  try {
    browser = await chromium.launch();
    const origin = 'http://127.0.0.1:' + server.address().port;
    // Owner 2026-12-20: "als het een bestaande pagina is, dan moet er niet zoveel in komen … duidelijk aangeven om naar growth
    // te gaan". The research and the not-passed list are for Free Growth, where the writing brief for this page is.
    for (const [lang, button, why] of [
      ['en', 'Open in Free Growth', 'This page already exists. Improve it in Free Growth'],
      ['nl', 'Open in Free Growth', 'Deze pagina bestaat al. Verbeter hem in Free Growth'],
      ['es', 'Abrir en Free Growth', 'Esta página ya existe. Mejórala en Free Growth']
    ]) {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
      let implementationReads = 0;
      const url = 'https://customer.example/seo-checker-gratis/';
      const brief = { ...BRIEF, content_decision: {
        recommended_treatment: 'EXPAND_EXISTING_PAGE', closest_existing_url: url
      } };
      const growth = '/free-growth?' + new URLSearchParams({ url, query: brief.keyword, lang });
      await page.route('**/api/free-pre-write/result', route => route.fulfill({ json: {
        status: 'open', language: lang, keyword: brief.keyword, brief, website: 'https://customer.example/',
        target: { mode: 'EXPAND', url }, growth_url: growth, not_passed: { missing: ['paa_answers'], unanswered_questions: ['How much does it cost?'] }
      } }));
      await page.route('**/api/free-pre-write/implementation-report', route => {
        implementationReads++;
        return route.fulfill({ status: 409 });
      });
      await page.goto(origin + '/free-pre-write/r?lang=' + lang + '#' + KEY);
      const go = page.locator('#decision a.growth-go');
      await go.waitFor({ timeout: 4000 });
      assert.equal(await go.innerText(), button);
      assert.equal(await go.getAttribute('href'), growth + '#prewrite=' + KEY);
      assert.match(await page.locator('#decision').innerText(), new RegExp(why));
      assert.equal(await page.locator('#expand-reading').isVisible(), false, 'no research on this page');
      assert.equal(await page.getByText('No da un método para saber si ya te menciona.', { exact: true }).count(), 0);
      assert.equal(await page.locator('#not-passed').isVisible(), false, 'the open question is handled in Free Growth');
      // Owner 2026-12-20: "wat en waarom dan nog deze optie": no correction form; the AI answers go along to Free Growth.
      assert.equal(await page.locator('#intent-adjust').isVisible(), false, 'no correction form for an existing page');
      // Owner 2026-12-20 ("nog daar Proof & History"): no raw research JSON either; it goes to Free Growth with the brief.
      assert.equal(await page.locator('#history').isVisible(), false, 'no Proof & History for an existing page');
      assert.equal(await page.locator('#research').textContent(), '', 'the research JSON is not in the page');
      assert.equal(await page.locator('#implementation').isVisible(), false);
      assert.equal(await page.locator('#copy-brief').isVisible(), false);
      assert.equal(implementationReads, 0);
      await page.close();
    }
  } finally {
    await browser?.close();
    server.close();
  }
});

test('long citation URLs stay inside Free Pre-Write cards at desktop and mobile widths', {
  skip: !chromium && 'Playwright not installed', timeout: 20000
}, async () => {
  const server = app().listen(0);
  let browser;
  try {
    browser = await chromium.launch();
    const origin = 'http://127.0.0.1:' + server.address().port;
    const sourceUrl = 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/' + 'A'.repeat(420);
    const brief = { ...BRIEF, ai_systems_analysis: {
      google_aio: { checked: true, citation_sources: [{ source_name: 'Google', exact_url: sourceUrl }] }
    } };
    const page = await browser.newPage();
    await page.route('**/api/free-pre-write/result', route => route.fulfill({ json: {
      status: 'open', language: 'es', keyword: brief.keyword, brief, website: 'https://customer.example/',
      target: { mode: 'CREATE', url: 'https://customer.example/checker/' }
    } }));
    await page.route('**/api/free-pre-write/implementation-report', route => route.fulfill({ json: { history: [], editor_brief: brief } }));
    await page.goto(origin + '/free-pre-write/r?lang=es#' + KEY);
    const citation = page.locator('#brief-readable li').filter({ hasText: sourceUrl });
    await citation.waitFor({ timeout: 5000 });
    for (const width of [1024, 320]) {
      await page.setViewportSize({ width, height: 900 });
      assert.ok(await citation.evaluate(el => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const right = el.closest('#brief-readable').getBoundingClientRect().right;
        return Array.from(range.getClientRects()).every(rect => rect.right <= right);
      }), 'citation fits its card at ' + width);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth === document.documentElement.clientWidth),
        'report fits the viewport at ' + width);
    }
    assert.ok((await citation.textContent()).includes(sourceUrl), 'the full source is retained');
  } finally {
    await browser?.close();
    server.close();
  }
});
