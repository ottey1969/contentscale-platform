'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const {audit} = require('../src/cro-audit.cjs');

test('inventory scope, registration advice and A4 output in all report languages', async t => {
  const result = await audit('example.org', async url => ({
    final_url: url,
    html: url.endsWith('/product-long-name-example-1')?
      '<script type="application/ld+json">{"@type":"Product","offers":{"lowPrice":"10.50","highPrice":"42","priceCurrency":"EUR"}}</script><main><x-variant-picker></x-variant-picker></main>':
      url.endsWith('/product-long-name-example-0')?'<main>Precio habitual €10,50 – €42 Final sale Envíos nacionales gratis (península) por cualquier compra de café superior a 30€<select><option>250 g</option><option>1 kg</option></select><select><option>Grano</option><option>Molido espresso</option></select><button>Add to cart</button></main>':
      url.endsWith('/blog/guide')?'<main><h1>Consultor GEO</h1><a href="#brief">Brief gratuito</a><a href="/services">Explore services</a></main>':
      '<a href="/blog/guide">Guide</a><h1>Example</h1><main><a href="https://join.example.org/' + 'a'.repeat(300) +
      '">Sign up</a><a href="https://scanner.example.org/">Scan een pagina gratis →</a><a href="/contact">Contact</a>' +
      (url.endsWith('contact') ? '<h1>Roofing contact</h1><p>Emergency or free estimate</p><a href="tel:123">Call</a><form><input type=email required></form>' :
        Array.from({length:22}, (_,i)=>'<a href="/product-long-name-example-'+i+'">Product</a>').join('')) + '</main>',
  }), 30);
  // Same destination, distinct actions. Keep these associated with their own sources.
  const target='https://example.org/contact';
  result.pages.find(p=>p.url.endsWith('/blog/guide')).actions.push({label:'Request estimate',href:target,region:'main',internal:true});
  const missing='https://example.org/request-missing';
  result.pages[0].actions.push({label:'Request demo',href:missing,internal:true});
  result.failed.push({url:missing,status:'HTTP_404'},
    {url:'https://example.org/slow',status:'FETCH_TIMEOUT'},
    {url:'https://example.org/es/other',status:'LANGUAGE_SCOPE'});
  const browser = await require('puppeteer').launch({
    executablePath: process.env.CHROME_BIN || '/usr/bin/google-chrome',
    args: ['--no-sandbox'],
  });
  t.after(()=>browser.close());
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(pathToFileURL(require.resolve('../src/cro-audit.html')).href);
  await page.select('#localeScope','en');
  await page.evaluate(()=>window.displayInventory({
    id:'inventory',start:'https://example.org/en/',validMaps:0,
    items:['en','ar','en/contact'].map(s=>({url:'https://example.org/'+s+'/',sources:['Link'],type:'Page',commercial:true})),
  }));
  assert.equal(await page.$eval('#localeScope',el=>el.value),'en');
  assert.deepEqual(await page.$$eval('#choices input:checked',els=>els.map(e=>e.getAttribute('aria-label'))),
    ['https://example.org/en/','https://example.org/en/contact/']);
  await page.evaluate(()=>{
    let step=0;
    window.fetch=async()=>({ok:true,json:async()=>++step===1?{id:'sample'}:
      window.finished?{state:'stopped',done:1}:{state:'running',total:2,done:1,failed:0}});
  });
  await page.click('#selectedRun');
  await page.waitForFunction(()=>document.querySelector('#selectedRun').textContent.includes('1 of 2'));
  const rotation=()=>page.$eval('#selectedRun',el=>getComputedStyle(el,'::before').transform);
  const before=await rotation();
  await page.waitForFunction(old=>getComputedStyle(document.querySelector('#selectedRun'),'::before').transform!==old,{timeout:4000},before);
  assert.equal(await page.$eval('#selectionProgress',p=>p.position),0.5);
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
  assert.equal(await rotation(),'none');
  await page.waitForFunction(()=>parseInt(document.querySelector('#elapsed').textContent,10)>=1,{timeout:4000});
  await page.evaluate(()=>{window.finished=true});
  await page.waitForFunction(()=>document.querySelector('#selectedRun').textContent==='Audit selection');
  assert.equal(await page.$eval('#selectionProgress',p=>p.hidden),true);
  await page.evaluate(r=>window.show({...r,omit:[]}),result);
  assert.equal((await page.$$('.landingChecks details')).length,6);
  await page.setViewport({width:390,height:844});
  await page.select('.landingChecks select','1');
  assert.ok(await page.$eval('.landingChecks',el=>el.scrollWidth<=el.clientWidth+1));
  await page.setViewport({width:800,height:600});
  assert.equal(await page.$eval('.landingChecks select',s=>s.selectedIndex),1);
  assert.equal(await page.$eval('.closer textarea',e=>e.value),'');
  assert.equal((await page.$$('.closer tbody tr')).length,6);
  await page.select('.closer select','0');
  assert.match(await page.$eval('.closer .clTotal',el=>el.textContent),/0 of 6/);
  await page.type('.closer textarea','No supporting evidence on the first screen');
  assert.match(await page.$eval('.closer .clTotal',el=>el.textContent),/1 of 6/);
  await page.evaluate(()=>{
    document.querySelectorAll('.closer tbody tr').forEach((tr,i)=>{
      if(!i)return;
      tr.querySelector('select').value='8';
      tr.querySelector('select').dispatchEvent(new Event('change'));
      const note=tr.querySelector('textarea');
      note.value='Evidence '+i;
      note.dispatchEvent(new Event('input'));
    });
  });
  assert.match(await page.$eval('.closer .clTotal',el=>el.textContent),/40 \/ 60/);
  await page.evaluate(()=>document.getElementById('save').click());
  await page.select('#lang','ES');
  await page.evaluate(()=>document.getElementById('open').click());
  assert.equal(await page.$eval('.closer select',el=>el.value),'0');
  assert.equal(await page.$eval('.closer .clShare',el=>el.checked),false);
  await page.emulateMediaType('print');
  assert.equal(await page.$eval('.clPrint',el=>el.hidden),true);
  await page.evaluate(()=>document.querySelector('.clShare').click());
  assert.match(await page.$eval('.clPrint',el=>el.innerText),/40 \/ 60/);
  await page.emulateMediaType('screen');
  await page.setViewport({width:710,height:1000});
  await page.emulateMediaType('print');
  for (const [lang,word] of [['EN','registration'],['ES','registro'],['NL','registratie']]) {
    await page.select('#lang',lang);
    assert.equal(await page.$eval('.landingChecks',e=>e.lang),lang.toLowerCase());
    await page.evaluate(()=>document.querySelector('.prepareReport').click());
    assert.ok((await page.$eval('.clientPreview',el=>el.textContent)).includes({NL:'Managementsamenvatting',ES:'Resumen ejecutivo',EN:'Executive summary'}[lang]));
    assert.equal(await page.$$eval('.clientPreview .clientPhase',rows=>rows.length),3);
    assert.equal(await page.$eval('.landingChecks',e=>getComputedStyle(e).display),'none');
    const text = await page.$eval('#report',e=>e.innerText);
    assert.ok(text.includes({NL:'taal van de scanner',EN:'scanner language',ES:'idioma del escáner'}[lang]));
    for(const phrase of {
      NL:['Knoptekst om te testen','Splits eerst de twee contactroutes','Bel bij spoed','Vraag een offerte aan','Ontvang mijn gratis brief','Voeg mijn keuze toe'],
      EN:['Button copy to test','Separate the two contact routes first','Call for urgent help','Request an estimate','Get my free brief','Add my selection'],
      ES:['Texto de botón para probar','Separa primero las dos vías','Llamar por una urgencia','Pedir presupuesto','Recibir mi brief gratuito','Añadir mi selección']
    }[lang]) assert.ok(text.includes(phrase),phrase);
    const plan=await page.$$eval('#report table',tables=>Array.from(tables[4].tBodies[0].rows,row=>Array.from(row.cells,c=>c.textContent)));
    for(const [event,path] of [['add_to_cart','example-0'],['brief_request','/blog/guide'],['generate_lead','/contact'],['phone_click','/contact']]){
      const rows=plan.filter(row=>row.includes(event));
      assert.equal(rows.length,1,event);
      assert.ok(rows[0].includes('#'+(1+result.pages.findIndex(p=>p.url.endsWith(path)))),event);
    }
    for(const id of ['scan_start','scan_result','form_start','sign_up']) assert.ok(plan.some(row=>row.includes(id)),id);
    assert.ok(!plan.some(row=>row.includes('purchase')));
    const tasks=await page.$$eval('#report table',tables=>Array.from(tables[5].tBodies[0].rows,r=>r.innerText));
    const repair=tasks.find(r=>r.includes('/request-missing'));
    assert.ok(repair && repair.includes('P1') && repair.includes('Request demo') && repair.includes('#1'),repair);
    assert.ok(repair.includes({NL:'zonder 404',EN:'without a 404',ES:'sin error 404'}[lang]));
    assert.ok(tasks.some(r=>r.includes({NL:'één event',EN:'one event',ES:'un evento'}[lang])));
    const removed=await page.$$eval('#report table',tables=>{
      const toggle=Array.from(tables[3].tBodies[0].rows).find(r=>r.innerText.includes('HTTP_404')).querySelector('input');
      toggle.click();
      const gone=!tables[5].textContent.includes('/request-missing');
      toggle.click();
      return gone && tables[5].textContent.includes('/request-missing');
    });
    assert.ok(removed);
    const issues=await page.$$eval('.findings tbody tr',rows=>rows.map(row=>row.innerText));
    const broken=issues.find(row=>row.includes('HTTP_404'));
    assert.ok(broken.includes('P1') && broken.includes('#1') && broken.includes('Request demo'),broken);
    assert.ok(issues.find(row=>row.includes('FETCH_TIMEOUT')).includes('P2'));
    assert.ok(issues.find(row=>row.includes('LANGUAGE_SCOPE')).includes('P3'));
    assert.ok(issues.every(row=>/P[123]/.test(row)));
    const routes=await page.$$eval('.routeCheck',nodes=>nodes.map(n=>n.closest('tr').innerText));
    const estimate=routes.find(r=>r.includes('Request estimate'));
    assert.ok(estimate && estimate.includes('HTML · main'));
    assert.ok(estimate.includes({EN:'form starts',NL:'gestarte formulieren',ES:'formularios iniciados'}[lang]));
    assert.ok(routes.some(r=>r.includes('Request demo') && r.includes('HTTP 404')));
    assert.ok(routes.some(r=>r.includes('scanner.example.org') && r.includes({EN:'scan starts',NL:'gestarte scans',ES:'escaneos iniciados'}[lang])));
    assert.ok(routes.some(r=>r.includes('Sign up') && !r.includes('HTTP 404')));
    const advice=await page.$$eval('.pageTest',rows=>rows.map(r=>[r.previousElementSibling.innerText,r.innerText]));
    assert.equal(advice.length,result.pages.length);
    const adviceFor=part=>advice.find(([url])=>url.includes(part))[1];
    assert.ok(adviceFor('/blog/guide').includes({NL:'Ontvang mijn gratis brief',EN:'Get my free brief',ES:'Recibir mi brief gratuito'}[lang]));
    assert.ok(adviceFor('/contact').includes({NL:'Bel bij spoed',EN:'Call for urgent help',ES:'Llamar por una urgencia'}[lang]));
    assert.ok(!adviceFor('/contact').includes('WhatsApp'));
    assert.ok(adviceFor('/product-long-name-example-0').includes({NL:'Voeg mijn keuze toe',EN:'Add my selection',ES:'Añadir mi selección'}[lang]));
    assert.ok(text.includes('JSON-LD ·') && text.includes(lang==='EN'?'10.50':'10,50'));
    assert.ok(text.includes({NL:'Mogelijke keuzestress',EN:'Possible choice overload',ES:'Posible exceso de opciones'}[lang]));
    assert.ok(text.includes({NL:'Koffieaankopen',EN:'Coffee purchases',ES:'Compras de café'}[lang]));
    assert.ok(text.includes('250 g / 1 kg') && text.includes('HTML ·') && text.includes({NL:'Spaans vasteland',EN:'Mainland Spain',ES:'Península'}[lang]));
    assert.ok(text.includes({NL:'Toon retourbeperkingen',EN:'Show return restrictions',ES:'Muestra las restricciones'}[lang]));
    assert.ok(text.includes({NL:'Toevoegen aan winkelwagen',EN:'Add to cart',ES:'Añadir al carrito'}[lang]));
    assert.ok(text.includes({NL:'Spoed en gepland werk',EN:'Emergency and planned work',ES:'Urgencias y trabajos programados'}[lang]));
    assert.ok(text.includes({NL:'Gratis brief aanvragen',EN:'Request a free brief',ES:'Solicitar un brief gratuito'}[lang]));
    assert.ok(text.includes('Explore services') && text.includes('HTML main'));
    assert.ok(text.includes(word) && text.includes('sign_up'));
    assert.ok(!text.includes('a'.repeat(100)));
    assert.deepEqual(await page.$$eval('.sheet table',els=>els.map(el=>el.scrollWidth<=el.parentElement.clientWidth+1)),Array(6).fill(true));
    assert.ok(await page.$$eval('.plan tbody td:nth-child(4)',cells=>cells.length>0 && cells.every(c=>getComputedStyle(c).overflowWrap==='normal')));
    const pdf = await page.pdf({preferCSSPageSize:true});
    assert.equal(Buffer.from(pdf).subarray(0,5).toString(),'%PDF-');
  }
  await page.emulateMediaType('screen');
  await page.evaluate(()=>{
    const t=document.querySelector('.pageTest').closest('table');
    t.querySelector('thead button').click();
    t.querySelector('thead button').click();
    t.querySelector('tbody input').click();
  });
  assert.ok(await page.$$eval('.pageTest',rows=>rows.every(r=>r.previousElementSibling.querySelector('input'))));
  await page.click('#report tbody input');
  await page.emulateMediaType('print');
  assert.equal(await page.$eval('#report tbody tr',e=>getComputedStyle(e).display),'none');
  assert.equal(await page.$eval('.pageTest',e=>getComputedStyle(e).display),'none');
  assert.deepEqual(errors,[]);
});

test('CRO and Conversion Intelligence respect reduced motion and prevent duplicate actions', async t=>{
  const browser=await require('puppeteer').launch({
    executablePath:process.env.CHROME_BIN || '/usr/bin/google-chrome',
    args:['--no-sandbox'],
  });
  t.after(()=>browser.close());
  const page=await browser.newPage();
  await page.goto(pathToFileURL(require.resolve('../src/cro-audit.html')).href);
  await page.evaluate(()=>{
    window.fetch=()=>new Promise(resolve=>{window.complete=()=>resolve({ok:false,status:429})});
    document.querySelector('#url').value='https://example.org/';
    document.querySelector('#run').click();
  });
  const animation=selector=>page.$eval(selector,el=>getComputedStyle(el,'::before').animationName);
  assert.equal(await animation('#run'),'turn');
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
  assert.equal(await animation('#run'),'none');
  await page.evaluate(()=>window.complete());
  await page.waitForSelector('#run[data-state=error]:enabled');
  const key='b'.repeat(32), exp=String(Date.now()+60000);
  const app=require('express')();
  require('../src/owner-overview.cjs').registerOwnerOverview(app,{query:async()=>({rows:[]})},{adminKey:key});
  const response=await require('supertest')(app).get('/owner/metrics?days=7')
    .set('Cookie','gf_admin='+exp+'.'+require('../src/owner-session.cjs').sign(key,exp)).expect(200);
  await page.setRequestInterception(true);
  page.on('request',req=>req.respond({status:200,contentType:'text/html; charset=utf-8',
    headers:{'content-security-policy':response.headers['content-security-policy']},body:response.text}));
  await page.goto('https://example.org/owner/metrics');
  const clicks=await page.evaluate(()=>{
    const link=document.querySelector('a[href="?days=30"]');
    const blocked=[];
    document.addEventListener('click',e=>{blocked.push(e.defaultPrevented);e.preventDefault()});
    link.click();link.click();
    return blocked;
  });
  assert.deepEqual(clicks,[false,true]);
  assert.equal(await animation('.periods [aria-busy]'),'none');
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'no-preference'}]);
  assert.equal(await animation('.periods [aria-busy]'),'rotate');
  await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')));
  assert.equal(await page.$('.periods [aria-busy]'),null);
});

test('owner can save a site goal and route without losing worksheet notes',async t=>{
  const browser=await require('puppeteer').launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',args:['--no-sandbox']});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  const app=require('express')(),key='g'.repeat(32),exp=String(Date.now()+60000);
  const cookie='gf_admin='+exp+'.'+require('../src/owner-session.cjs').sign(key,exp);
  require('../src/owner-metrics.cjs').register(app,{query:async()=>({rows:[]})},key);
  const path='/owner/metrics?site=nl.contentscale.site';
  const html=await require('supertest')(app).get(path).set('Cookie',cookie).expect(200);
  let sent;
  await page.setRequestInterception(true);
  page.on('request',req=>{
    if(req.method()==='POST'){
      sent=JSON.parse(req.postData());
      return req.respond({status:200,contentType:'application/json',body:'{"version":1}'});
    }
    return req.respond({status:200,contentType:'text/html; charset=utf-8',
      headers:{'content-security-policy':html.headers['content-security-policy']},body:html.text});
  });
  await page.goto('https://example.org'+path);
  await page.type('.case textarea','Bewijs');
  await page.type('#profile [name=primary]','Aanvraag');
  await page.type('#profile [name=funnel]','Bezoek\nAanvraag');
  await page.click('#profile button');
  await page.waitForFunction(()=>document.querySelector('#worksheetGoal').textContent==='Aanvraag');
  assert.equal(sent.site,'nl.contentscale.site');
  assert.equal(sent.profile.primary,'Aanvraag');
  assert.equal(await page.$eval('#profileRoute',el=>el.textContent),'Bezoek → Aanvraag');
  assert.equal(await page.$eval('.case textarea',el=>el.value),'Bewijs');
});

test('owner dashboard, illustrated navigation, practice and two scan modes work together',async t=>{
  const browser=await require('puppeteer').launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',args:['--no-sandbox']});
  t.after(()=>browser.close());
  const page=await browser.newPage(), key='x'.repeat(32),exp=String(Date.now()+60000);
  const app=require('express')();
  require('../src/owner-overview.cjs').registerOwnerOverview(app,{query:async()=>({rows:[]})},{adminKey:key});
  const server=app.listen(0,'127.0.0.1');
  await require('node:events').once(server,'listening');
  t.after(()=>{server.close();server.closeAllConnections()});
  const host='http://127.0.0.1:'+server.address().port;
  await page.setCookie({url:host,name:'gf_admin',value:exp+'.'+require('../src/owner-session.cjs').sign(key,exp)});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.setViewport({width:1586,height:992});
  const art=page.waitForResponse(r=>r.url().endsWith('art.webp'));
  await page.goto(host+'/owner/cro/dashboard');
  assert.equal((await art).status(),200);
  assert.equal((await page.$$('.tile')).length,8);
  assert.ok(await page.$$eval('.tile',tiles=>tiles.every(el=>el.scrollHeight<=el.clientHeight+1)));
  await page.setViewport({width:390,height:844,isMobile:true});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await Promise.all([page.waitForNavigation(),page.click('.csFoot a')]);
  const checkChoice=async index=>{
    await page.click('[name=answer][value="'+index+'"]');
    await page.click('#practice form button');
    return page.$eval('#practice [role=status]',el=>el.textContent);
  };
  assert.match(await checkChoice(0),/revenue/i);
  assert.match(await checkChoice(2),/drop-off/i);
  assert.equal(await page.$eval('#practice progress',el=>el.value),0);
  await page.click('[name=answer][value="1"]');
  await page.click('#practice form button');
  await page.waitForSelector('#practice a:not([hidden])');
  assert.match(await page.$eval('#practice [role=status]',el=>el.textContent),/Why it works[\s\S]*How to check/);
  await page.click('#practice a');
  await page.waitForFunction(()=>document.querySelector('#practice h1').textContent==='Business Profile');
  await page.goto(host+'/owner/cro/practice#step-4');
  await page.waitForFunction(()=>document.querySelector('#practice h1').textContent==='Conversion Funnel');
  assert.match(await checkChoice(0),/60 ÷ 1,000 × 100 = 6%/);
  assert.match(await checkChoice(1),/540 ÷ 600 × 100 = 90%/);
  assert.equal(await page.$eval('#practice a',el=>el.hidden),true);
  const worked=await checkChoice(2);
  assert.match(worked,/60 ÷ 600 × 100 = 10%/);
  assert.match(worked,/1\. .*600[\s\S]*2\. .*60[\s\S]*3\. .*0\.10[\s\S]*4\. .*100/);
  assert.equal(await page.$eval('#practice progress',el=>el.value),2);
  await page.type('#fcCell0','15.000');
  await page.type('#fcCell1','8%');
  await page.type('#fcCell4','2000:10000x100');
  await page.click('#fcCheck');
  const results=()=>page.$$eval('#fcGrid output',els=>els.map(el=>el.textContent));
  assert.deepEqual(await results(),['Correct','Try again','','','Correct','','','','']);
  await page.click('#fcShow');
  assert.deepEqual(await results(),['15,000','40%','60%','8,000','20%','80%','23,000','8%','92%']);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.$eval('#fcStart',el=>{el.value='100';el.dispatchEvent(new Event('input',{bubbles:true}))});
  await page.click('#fcShow');
  assert.match(await page.$eval('#fcMessage',el=>el.textContent),/cannot exceed/);
  assert.ok((await results()).every(x=>!x));
  assert.equal(await page.$eval('#caseTopic',el=>el.value),'E-commerce');
  await page.click('#caseStudy button[data-choice="0"]');
  assert.match(await page.$eval('#caseFeedback',el=>el.textContent),/tracking/i);
  assert.equal(await page.$$eval('#caseFeedback li',els=>els.length),3);
  assert.equal(await page.$eval('#caseNext',el=>el.hidden),true);
  await page.click('#caseStudy button[data-choice="1"]');
  await page.click('#caseNext');
  assert.match(await page.$eval('#casePrompt',el=>el.textContent),/confirmed/);
  await page.select('#fcTemplate','ContentScale');
  assert.equal(await page.$eval('#caseTopic',el=>el.value),'ContentScale');
  assert.match(await page.$eval('#casePrompt',el=>el.textContent),/scan/i);
  await page.click('#caseStudy button[data-choice="0"]');
  await page.click('#caseStudy summary');
  assert.ok(await page.$eval('#caseStudy details',el=>el.open));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.select('#fcTemplate','Quick');
  assert.equal(await page.$eval('#fcStart',el=>el.value),'100');
  await page.goto(host+'/owner/cro?site=nl.contentscale.site');
  assert.equal(await page.$eval('#url',e=>e.value),'https://nl.contentscale.site/');
  await page.click('#mapMode');
  assert.equal(await page.$eval('#discover',e=>e.hidden),false);
  assert.equal(await page.$eval('#run',e=>e.hidden),true);
  await page.click('#fastMode');
  assert.equal(await page.$eval('#run',e=>e.hidden),false);
  await page.goto(host+'/owner/metrics?site=nl.contentscale.site#step-2');
  assert.ok(await page.$eval('#step-2',e=>e.open));
  assert.equal(await page.$eval('#fcTemplate',el=>el.value),'ContentScale');
  assert.equal((await page.$$('#fcSteps .fcName')).length,8);
  await page.click('#fcCompare');
  await page.evaluate(()=>{
    const set=(cls,values)=>document.querySelectorAll('#fcSteps '+cls).forEach((el,i)=>{
      el.value=values[i];el.dispatchEvent(new Event('input',{bubbles:true}));
    });
    set('.fcCount',[1000,800,600,450,400,200,100,48]);
    set('.fcPrevious',[1000,900,600,450,400,200,100,36]);
  });
  await page.click('#fcShow');
  assert.equal((await results()).length,24);
  assert.deepEqual((await results()).slice(-3),['952','4.8%','95.2%']);
  assert.match(await page.$eval('#fcGrid',el=>el.textContent),/−10 pp.*−11.11%/s);
  assert.match(await page.$eval('#fcGrid',el=>el.textContent),/\+1.2 pp.*\+33.33%/s);
  assert.match(await page.$eval('#fcAdvice',el=>el.textContent),/tracking/i);
  assert.ok(await page.$eval('#fcBox',el=>el.scrollWidth<=el.clientWidth));
  for(const [name,size] of [['E-commerce',5],['Lead generation',5],['SaaS',6],['Custom',2]]){
    await page.select('#fcTemplate',name);
    assert.equal((await page.$$('#fcSteps .fcName')).length,size);
  }
  await page.click('#fcAdd');
  assert.equal((await page.$$('#fcSteps .fcName')).length,3);
  await page.type('#fcSteps .fcName','<b>Trial</b>');
  assert.equal(await page.$('#fcGrid strong b'),null);
  assert.match(await page.$eval('#fcGrid strong',el=>el.textContent),/Trial/);
  await page.click('#fcSteps button');
  assert.equal((await page.$$('#fcSteps .fcName')).length,2);
  await page.select('#fcTemplate','Quick');
  assert.equal(await page.$eval('#fcCompare',el=>el.checked),false);
  assert.equal(await page.$eval('#fcStart',el=>el.value),'');
  await page.type('#fcStart','100');
  await page.type('#fcCart','0');
  await page.type('#fcBuy','0');
  assert.ok(await page.$eval('#fcBox',el=>el.scrollWidth<=el.clientWidth));
  await page.click('#fcShow');
  assert.deepEqual(await results(),['100','0%','100%','0','N/A','N/A','100','0%','100%']);
  assert.deepEqual(errors,[]);
});

test('CRO assessment separates route findings and keeps practice offline',async t=>{
  const browser=await require('puppeteer').launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',args:['--no-sandbox']});
  t.after(()=>browser.close());
  const page=await browser.newPage(),key='t'.repeat(32),exp=String(Date.now()+60000);
  const app=require('express')();
  let calls=0;
  require('../src/cro-assessment.cjs').register(app,{query:async()=>{calls++;return {rows:[]}}},key);
  const server=app.listen(0,'127.0.0.1');
  await require('node:events').once(server,'listening');
  t.after(()=>{server.close();server.closeAllConnections()});
  const host='http://127.0.0.1:'+server.address().port;
  await page.setCookie({url:host,name:'gf_admin',value:exp+'.'+require('../src/owner-session.cjs').sign(key,exp)});
  await page.setViewport({width:390,height:844});
  const url=host+'/owner/cro/assessment?practice=1';
  await page.goto(host+'/owner/cro/assessment');
  await page.waitForSelector('#project:enabled');
  assert.equal(await page.$eval('#route',el=>el.options.length),2);
  calls=0;
  await page.goto(url);
  assert.equal((await page.$$('#phases button')).length,7);
  await page.type('[name=primary]','Test request');
  await page.click('#commercial summary');
  await page.select('.closer select','7');
  await page.type('.closer textarea','Evidence marker 765');
  await page.click('#phases button:nth-child(4)');
  assert.equal((await page.$$('#guide article')).length,6);
  await page.type('[name=findings]','Private finding EN 821');
  await page.select('#route','1');
  assert.equal(await page.$eval('.closer select',el=>el.value),'');
  assert.equal(await page.$eval('[name=findings]',el=>el.value),'');
  await page.click('#phases button:first-child');
  assert.equal(await page.$eval('[name=primary]',el=>el.value),'Test request');
  await page.click('#save');
  await page.reload();
  await page.select('#route','0');
  assert.equal(await page.$eval('.closer select',el=>el.value),'7');
  await page.click('#phases button:nth-child(4)');
  assert.equal(await page.$eval('[name=findings]',el=>el.value),'Private finding EN 821');
  await page.type("[name=summary]","Client summary EN 912");
  await page.click('#preview');
  assert.doesNotMatch(await page.$eval('#report',el=>el.textContent),/Private finding EN 821/);
  assert.match(await page.$eval('#report',el=>el.textContent),/Client summary EN 912/);
  assert.doesNotMatch(await page.$eval('#report',el=>el.textContent),/Evidence marker 765/);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.equal(calls,0);
});

test('authenticated Quick Audit previews input and only sends reviewed copy on request',async t=>{
  const app=require('express')(),key='t'.repeat(32),exp=String(Date.now()+120000);
  const read=async url=>({final_url:url,html:'<main><h1>Improve your workflow for teams</h1><button>Book demo</button></main>'});
  require('../src/cro-audit.cjs').register(app,key,read);
  require('../src/conversion-profile.cjs').register(app,{query:async()=>({rows:[{version:1,profile:{model:'Software',audience:'Teams',primary:'Demo'}}]})},key);
  const server=app.listen(0,'127.0.0.1');
  t.after(()=>server.close());
  const browser=await require('puppeteer').launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',args:['--no-sandbox']});
  t.after(()=>browser.close());
  const page=await browser.newPage(),origin='http://127.0.0.1:'+server.address().port;
  await page.setViewport({width:390,height:840});
  await page.setCookie({name:'gf_admin',value:exp+'.'+require('../src/owner-session.cjs').sign(key,exp),url:origin});
  await page.goto(origin+'/owner/cro');
  await page.evaluate(r=>window.show({...r,omit:[]}),await audit('nl.contentscale.site',read));
  let sent,central;
  await page.setRequestInterception(true);
  page.on('request',req=>{
    if(req.url().endsWith('/cro-experiments')){
      const input=JSON.parse(req.postData());
      if(input.op==='save')central=input.items;
      const data=input.op==='measure'?{before:'100',baseGoals:'2',after:'200',testGoals:'10'}:
        input.op==='save'?{version:1}:{items:central,version:1};
      return req.respond({contentType:'application/json',body:JSON.stringify(data)});
    }
    if(req.url().endsWith('/cro-priority')){
      return req.respond({contentType:'application/json',body:JSON.stringify({state:'ok',counts:[50,45,20]})});
    }
    if(req.url().endsWith('/cro-copy')&&JSON.parse(req.postData()).review){
      sent=JSON.parse(req.postData());
      return req.respond({contentType:'application/json',body:JSON.stringify({suggestions:[
        {kind:'cta',source:'Book demo',why:'Explain the next step',draft:'Schedule a demo',verify:'Check delivery'}]})});
    }
    return req.continue();
  });
  await page.click('.landingChecks button');
  await page.waitForSelector('.landingChecks textarea',{timeout:5000});
  assert.equal(sent,undefined);
  assert.equal(await page.$eval('.landingChecks input',e=>e.value),'Software');
  await page.type('.landingChecks textarea','Updated ');
  await page.click('.landingChecks button:not([hidden])');
  await page.waitForSelector('.landingChecks article',{timeout:5000});
  assert.match(sent.copy,/Updated/);
  assert.match(await page.$eval('.croMatrix',e=>e.innerText),/Schedule a demo/);
  await page.select('.croMatrix select','30');
  await page.waitForFunction(()=>document.querySelector('.croMatrix').innerText.includes('50 → 45 → 20'),{timeout:4000});
  const top=()=>page.$eval('.croMatrix strong',el=>el.innerText);
  assert.doesNotMatch(await top(),/Result/);
  await page.click('.croMatrix input:nth-of-type(1):not([disabled])');
  await page.evaluate(()=>document.querySelectorAll('.croMatrix input')[1].click());
  assert.match(await top(),/Result/);
  await page.select('[data-choice="impact5"]','1');
  assert.doesNotMatch(await top(),/Result/);
  await page.select('.closer select','1');
  await page.type('.closer textarea','Mobile evidence');
  assert.match(await top(),/Credibility/);
  await page.evaluate(()=>{const el=document.querySelector('.closer textarea');el.value='';el.dispatchEvent(new Event('input'))});
  assert.match(await page.$eval('.landingChecks article',e=>e.textContent),/Schedule a demo/);
  assert.ok(await page.$eval('.landingChecks',e=>e.scrollWidth<=e.clientWidth+1));
  assert.equal(await page.$eval('.closer textarea',e=>e.value),'');
  await page.click('.planExperiment');
  const sample={hypothesis:'Increase conversion by reducing friction',metric:'Orders per visit',from:'2026-01-01',to:'2026-01-07',start:'2026-01-08',end:'2026-01-14',before:'100',baseGoals:'4',after:'200',testGoals:'12',stage:'2',decision:'1'};
  await page.evaluate(values=>{
    for(const [key,v] of Object.entries(values)){
      const el=document.querySelector('.croExperiments [data-field="'+key+'"]');
      el.value=v;
      el.dispatchEvent(new Event('input'));
    }
  },sample);
  assert.match(await page.$eval('.croExperiments',el=>el.innerText),/4% → 6%.*2 percentage points.*50%/);
  assert.ok(await page.$eval('.croExperiments',el=>el.scrollWidth<=el.clientWidth+1));
  await page.reload();
  await page.evaluate(r=>window.show({...r,omit:[]}),await audit('example.org',read));
  assert.equal(await page.$('.croExperiments button'),null);
  await page.evaluate(r=>window.show({...r,omit:[]}),await audit('nl.contentscale.site',read));
  assert.match(await page.$eval('.croExperiments button',el=>el.innerText),/Evaluated.*2 pp.*Keep/);
  await page.click('.croExperiments button');
  assert.equal(await page.$eval('[data-field="metric"]',el=>el.value),sample.metric);
  await page.type('[data-field="notes"]','PRIVATE_EXPERIMENT_NOTE');
  await page.click('.clientBuilder .prepareReport');
  assert.equal(await page.$$('.clientPreview .clientResult').then(rows=>rows.length),0);
  await page.click('.clientBuilder .includeResult');
  const preview=await page.$eval('.clientPreview',el=>el.innerText);
  assert.match(preview,/4% → 6%/);
  assert.match(preview,/2 percentage points/);
  assert.match(preview,/30.*60.*90/s);
  assert.doesNotMatch(preview,/PRIVATE_EXPERIMENT_NOTE/);
  await page.evaluate(()=>{window.print=()=>{}});
  await page.click('.clientBuilder .printReport');
  await page.emulateMediaType('print');
  assert.equal(await page.$eval('body > main',el=>getComputedStyle(el).display),'none');
  assert.match(await page.$eval('body > .croClientPrint',el=>el.innerText),/4% → 6%/);
  assert.doesNotMatch(await page.$eval('body > .croClientPrint',el=>el.innerText),/PRIVATE_EXPERIMENT_NOTE/);
  const clientPDF=await page.pdf({format:'A4',preferCSSPageSize:true});
  assert.equal(Buffer.from(clientPDF).subarray(0,5).toString(),'%PDF-');
  await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
  assert.equal(await page.$('body > .croClientPrint'),null);
  await page.emulateMediaType('screen');
  await page.type('[data-field="notes"]','edited');
  assert.equal(await page.$('.clientPreview'),null);
  page.on('dialog',d=>d.accept());
  await page.click('.gaImport');
  await page.waitForFunction(()=>document.querySelector('[data-field="baseGoals"]').value==='2',{timeout:5000});
  assert.equal(await page.$eval('[data-field="decision"]',e=>e.value),'0');
  await page.click('.croSync button');
  await page.waitForFunction(()=>document.querySelector('.croSync').innerText.includes('1 ✓'),{timeout:5000});
  assert.equal(central[0].testGoals,'10');
  await page.evaluate(()=>localStorage.clear());
  await page.reload();
  await page.evaluate(r=>window.show({...r,omit:[]}),await audit('nl.contentscale.site',read));
  await page.evaluate(()=>document.querySelectorAll('.croSync button')[1].click());
  await page.waitForSelector('.croExperiments button',{timeout:5000});
  assert.match(await page.$eval('.croExperiments button',el=>el.innerText),/3 pp/);
  await page.emulateMediaType('print');
  assert.equal(await page.$eval('.landingChecks',e=>getComputedStyle(e).display),'none');
});

test('Quick Audit recognizes a purchase action inserted by JavaScript in a local document',async t=>{
  const browser=await require('puppeteer').launch({
    executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',args:['--no-sandbox']
  });
  t.after(()=>browser.close());
  const page=await browser.newPage();
  const html='<script type="application/ld+json">{"@type":"Product","offers":{"price":"25","priceCurrency":"EUR"}}</script>'+
    '<main>€25<x-variant-picker></x-variant-picker></main>'+
    '<script>document.querySelector("main").appendChild(document.createElement("button")).textContent="In winkelwagen"</script>';
  const result=await audit('example.org',async url=>({html,final_url:url}),4,'',async url=>{
    await page.setContent(html);
    return {status:'BROWSER_RENDERED_SAME_ORIGIN',live:{html:await page.content(),final_url:url}};
  });
  assert.equal(result.pages[0].strategy.primary,'addCart');
  assert.ok(result.pages[0].strategy.evidence.includes('renderedAction'));
});

test('local Business Profile uses only matching audit evidence and preserves owner input',async t=>{
  const browser=await require('puppeteer').launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',args:['--no-sandbox']});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  let html;
  require('../src/cro-workspace.cjs').register({get(path,guard,handler){
    if(path==='/owner/cro/dashboard')handler({}, {send:value=>html=value});
  }},()=>{});
  await page.setRequestInterception(true);
  page.on('request',req=>req.isNavigationRequest()?req.respond({contentType:'text/html',body:html}):req.abort());
  await page.goto('https://example.org/owner/cro/dashboard?site=example.org#step-1');
  await page.evaluate(()=>{
    localStorage['cro-domains']='["example.org"]';
    localStorage['cro-local-example.org-1']=JSON.stringify('Existing note');
    const audit=(host,model)=>({start:'https://'+host+'/',pages:[{url:'https://'+host+'/offer',strategy:{model,primary:'quote'}}]});
    localStorage['cs-cro-v1']=JSON.stringify([audit('shop.example.org','shop'),audit('example.org','local')]);
  });
  await page.reload();
  const value=id=>page.$eval('#'+id,e=>e.value);
  assert.equal(await value('profileModel'),'Local services');
  assert.ok((await page.$eval('#localCase',e=>e.innerText)).includes('https://example.org/offer'));
  assert.equal(await page.$eval('#localCase textarea',e=>e.value),'Existing note');
  assert.equal(await value('profileGoal'),'Qualified quote request received');
  await page.evaluate(()=>{
    const rows=JSON.parse(localStorage['cs-cro-v1']);
    rows[1].pages.push({url:'https://example.org/shop',strategy:{model:'shop',primary:'purchase'}});
    localStorage['cs-cro-v1']=JSON.stringify(rows);
  });
  await page.reload();
  assert.equal(await value('profileGoal'),'');
  assert.equal(await value('profileModel'),'');
  await page.type('#profileModel','Local services');
  await page.type('#profileGoal','Owner goal');
  await page.click('#localCase button');
  await page.evaluate(()=>localStorage.removeItem('cs-cro-v1'));
  await page.reload();
  assert.equal(await value('profileGoal'),'Owner goal');
  assert.equal(await value('profileModel'),'Local services');
});

test('connected Business Profile previews same-site suggestions and fills only empty fields on request',async t=>{
  const browser=await require('puppeteer').launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',args:['--no-sandbox']});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  const profile=require('../src/conversion-profile.cjs');
  const html=require('../src/cro-workspace.cjs').shell('metrics')+
    profile.render({version:3,profile:{audience:'Owners'}},'nl.contentscale.site','',s=>s)+
    '<script>window.addEventListener("DOMContentLoaded",'+profile.bindProfile.toString()+')</script>';
  await page.setRequestInterception(true);
  page.on('request',req=>req.isNavigationRequest()?req.respond({contentType:'text/html',body:html}):req.abort());
  await page.evaluateOnNewDocument(()=>{
    const scan=(host,model,primary)=>({start:'https://'+host+'/',pages:[{url:'https://'+host+'/offer',strategy:{model,primary}}]});
    localStorage['cs-cro-v1']=JSON.stringify([scan('contentscale.site','shop','purchase'),scan('nl.contentscale.site','saas','activation')]);
  });
  await page.goto('https://example.org/owner/metrics?site=nl.contentscale.site#step-1');
  const values=()=>page.$eval('#profile',f=>[f.elements.model.value,f.elements.primary.value,f.elements.audience.value,f.dataset.version]);
  assert.deepEqual(await values(),['','','Owners','3']);
  assert.match(await page.$eval('#profileSuggestion',e=>e.textContent),/nl\.contentscale\.site\/offer/);
  await page.type('#profile [name=model]','Owner model');
  await page.click('#profileSuggestion button');
  assert.deepEqual(await values(),['Owner model','Trial account activated','Owners','3']);
});

test('Tracking Health distinguishes missing, repeated and invalid events for both project types',async t=>{
  const browser=await require('puppeteer').launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',args:['--no-sandbox']});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  const workspace=require('../src/cro-workspace.cjs');
  let dashboard;
  workspace.register({get(path,guard,handler){
    if(path==='/owner/cro/dashboard')handler({}, {send:value=>dashboard=value});
  }},()=>{});
  await page.evaluateOnNewDocument(()=>localStorage['cro-domains']='["example.org"]');
  await page.setRequestInterception(true);
  page.on('request',req=>req.isNavigationRequest()?req.respond({contentType:'text/html',body:req.url().includes('/metrics')?
    workspace.shell('metrics')+'<details id="step-2"><summary>Tracking</summary></details>':dashboard}):req.abort());
  for(const path of ['metrics?site=contentscale.site','cro/dashboard?site=example.org']){
    await page.goto('https://example.org/owner/'+path+'#step-2');
    const check=(...counts)=>page.$eval('#trackingTest',(panel,values)=>{
      panel.querySelectorAll('input').forEach((el,i)=>{el.value=values[i]??'';el.dispatchEvent(new Event('input'));});
      return panel.querySelector('output').textContent;
    },counts);
    assert.match(await check(1,1),/incomplete/i);
    assert.match(await check(1,2,0),/duplicate/i);
    assert.match(await check(1,0,0),/missing/i);
    assert.match(await check(0,1,0),/no confirmed/i);
    assert.match(await check(2,2,1),/duplicate.*duplicate.*failed attempt/i);
    assert.match(await check(1,1,0),/match for this test/i);
    assert.match(await check(1,-1,0),/whole numbers/i);
  }
});

test('Testing and Proof distinguishes before/after from randomised comparisons and rejects invalid counts',async t=>{
  const browser=await require('puppeteer').launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',args:['--no-sandbox']});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  const workspace=require('../src/cro-workspace.cjs');
  let dashboard;
  workspace.register({get(path,guard,handler){
    if(path==='/owner/cro/dashboard')handler({}, {send:value=>dashboard=value});
  }},()=>{});
  await page.evaluateOnNewDocument(()=>localStorage['cro-domains']='["example.org"]');
  await page.setRequestInterception(true);
  page.on('request',req=>req.isNavigationRequest()?req.respond({contentType:'text/html',body:req.url().includes('/metrics')?
    workspace.shell('metrics')+'<h3 id="step-7">Testing</h3>':dashboard}):req.abort());
  for(const path of ['metrics?site=contentscale.site','cro/dashboard?site=example.org']){
    await page.goto('https://example.org/owner/'+path+'#step-7');
    const check=(...args)=>page.$eval('#proofTest',(panel,[mode,...counts])=>{
      panel.querySelector('select').value=mode;
      panel.querySelectorAll('input').forEach((el,i)=>{el.value=counts[i]??'';el.dispatchEvent(new Event('input'));});
      return panel.querySelector('output').textContent;
    },args);
    assert.match(await check('before',100,2,200,10),/2%.*5%.*3 percentage points.*caus/i);
    assert.match(await check('ab',100,2,100,3),/95%.*inconclusive/i);
    assert.match(await check('ab',1000,100,1000,200),/6[.]89.*higher/i);
    assert.match(await check('ab',1000,200,1000,100),/lower/i);
    assert.match(await check('ab',100,0,100,0),/inconclusive/i);
    assert.match(await check('ab',10,11,20,1),/cannot exceed/i);
    assert.match(await check('ab',0,0,1,0),/positive/i);
    assert.match(await check('ab',20,0,30),/enter/i);
  }
});

test('Share with AI selects reviewed sections and revokes links after reload',async t=>{
  const browser=await require('puppeteer').launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',args:['--no-sandbox']});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  const workspace=require('../src/cro-workspace.cjs');
  let dashboard,active={},created;
  workspace.register({get(path,guard,handler){
    if(path==='/owner/cro/dashboard')handler({}, {send:value=>dashboard=value});
  }},()=>{});
  await page.evaluateOnNewDocument(()=>{
    localStorage['cro-domains']='["example.org"]';
    localStorage['cro-local-example.org-2']=JSON.stringify('Private note');
    localStorage['cro-profile-v1-example.org']=JSON.stringify({Model:'Online store',Goal:'Order confirmed'});
  });
  await page.setRequestInterception(true);
  page.on('request',req=>{
    if(req.isNavigationRequest())return req.respond({contentType:'text/html',body:dashboard});
    if(!req.url().endsWith('/api/owner/cro-share'))return req.abort();
    const data=JSON.parse(req.postData());
    if(data.op==='create'){
      created=data;
      active={digest:'a'.repeat(64),expires:new Date(Date.now()+50000)};
    }
    if(data.op==='revoke'&&data.digest===active.digest)active={};
    return req.respond({contentType:'application/json',body:JSON.stringify(data.op==='create'?{...active,path:'/cro-share/test'}:active)});
  });
  await page.goto('https://example.org/owner/cro/dashboard?site=example.org#step-1');
  await page.click('#croShare');
  await page.click('#sharePart1');
  const preview=await page.$eval('#sharePreview',el=>el.value);
  assert.match(preview,/Order confirmed/);
  assert.doesNotMatch(preview,/Private note/);
  assert.equal(created,undefined);
  await page.type('#sharePreview',' reviewed');
  await page.click('#shareConfirm');
  await page.click('#shareCreate');
  await page.waitForSelector('#shareURL:not([hidden])',{timeout:2500});
  assert.equal(created.text,await page.$eval('#sharePreview',el=>el.value));
  await page.reload();
  await page.click('#croShare');
  await page.waitForSelector('#shareRevoke:not([hidden])',{timeout:2500});
  await page.click('#shareRevoke');
  await page.waitForFunction(()=>document.querySelector('#shareRevoke').hidden,{timeout:2500});
  assert.deepEqual(active,{});
});

test('appointment route distinguishes clicks, confirmed bookings and business goals',async t=>{
  const result=await audit('example.org',async url=>({final_url:url,html:'<main><h1>Software development services</h1><a href="https://tidycal.com/team/intro">Schedule a call</a></main>'}));
  const browser=await require('puppeteer').launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',args:['--no-sandbox']});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  await page.goto(pathToFileURL(require.resolve('../src/cro-audit.html')).href);
  await page.evaluate(r=>window.show({...r,omit:[]}),result);
  for(const [lang,term] of [['EN','Qualified opportunity'],['NL','Gekwalificeerde verkoopkans'],['ES','Oportunidad cualificada']]){
    await page.select('#lang',lang);
    const report=await page.$eval('#report',e=>e.innerText);
    for(const phrase of [term,'TidyCal','booking_click','booking_confirmed'])assert.ok(report.includes(phrase),phrase);
    assert.doesNotMatch(report,/Identify registration links|sign_up/);
  }
});

test('booking visibility checks rendered position and other choices per viewport',async t=>{
  const browser=await require('puppeteer').launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',args:['--no-sandbox']});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  const url='https://example.org/',href='https://calendar.example.org/';
  const html='<style>main{height:1200px}@media(min-width:800px){footer{position:fixed;top:80px}}</style>'+
    '<main><a href="#team">Meet us</a> <a href="/work">View our work</a><a hidden>Hidden</a></main>'+
    '<footer><a href="'+href+'">Schedule a call</a></footer>';
  await page.setContent('<base href="'+url+'">'+html);
  const {inspectPlacement}=require('../src/cro-placement.cjs');
  const view=await inspectPlacement(page,[href]);
  assert.equal(view.mobile.state,'below');
  assert.equal(view.desktop.state,'visible');
  assert.deepEqual(view.mobile.choices,['Meet us','View our work']);
  assert.equal(view.mobile.routes[0].kind,'anchor');
  assert.equal(view.mobile.routes[1].href,url+'work');
  await page.addStyleTag({content:'body:after{content:"";position:fixed;inset:0;z-index:10;background:white}'});
  assert.equal((await inspectPlacement(page,[href])).desktop.state,'obscured');
  const r=await audit(url,async u=>({final_url:u,html}),4,'',async (u,opts)=>{
    assert.deepEqual(opts.bookingTargets,[href]);
    return {status:'BROWSER_RENDERED_SAME_ORIGIN',live:{final_url:u,html,placement:view}};
  });
  assert.equal(r.pages[0].placement.mobile.state,'below');
  await page.goto(pathToFileURL(require.resolve('../src/cro-audit.html')).href);
  await page.evaluate(r=>window.show({...r,omit:[]}),r);
  await page.select('#lang','EN');
  const report=await page.$eval('#report',e=>e.innerText);
  assert.match(report,/390 × 844.*Below/i);
  assert.match(report,/1440 × 900.*Visible/i);
  assert.match(report,/Meet us.*View our work/);
  assert.match(report,/confirmed bookings per visitor/i);
  assert.match(report,/View our work.*#2.*Schedule a call/i);
  assert.doesNotMatch(report,/Guided route/);
  r.pages[0].placement.mobile.choices=["I'd like to...",'Co-create with AI','Expert review'];
  await page.evaluate(r=>window.show({...r,omit:[]}),r);
  const guided=await page.$eval('#report',e=>e.innerText);
  assert.match(guided,/Guided route.*I'd like to.*solution/i);
  assert.match(guided,/Direct route.*Schedule a call/i);
  assert.match(guided,/confirmed bookings per visitor/i);
});

test('booking visibility opens offline disclosures without selecting, submitting or guessing',async t=>{
  const browser=await require('puppeteer').launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',args:['--no-sandbox']});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  await page.setContent(`<main>
    <button aria-haspopup="listbox" aria-expanded="false" onclick="box.hidden=!box.hidden;this.setAttribute('aria-expanded',String(!box.hidden))">I'd like to...</button>
    <div id="box" role="listbox" hidden><div role="option" onclick="window.bad=true">Improve design</div>
    <div role="option">name@example.org</div><div role="option">Build software</div></div>
    <form><button aria-haspopup="listbox" aria-expanded="false" onclick="window.bad=true">Send</button></form>
    <button type="button" aria-controls="info" aria-expanded="false" onclick="info.hidden=!info.hidden;this.setAttribute('aria-expanded',String(!info.hidden))">Explore services</button>
    <div hidden id="info"><a href="https://cal.com/demo">Book a call</a></div>
  </main>`);
  const {inspectPlacement,probeChoices}=require('../src/cro-placement.cjs');
  const view=await inspectPlacement(page,['https://cal.com/demo']);
  await probeChoices(page,view);
  for(const device of [view.mobile,view.desktop]){
    assert.deepEqual(device.routes[0].revealed,['Improve design','Build software']);
    assert.equal(device.routes[1].revealed,undefined);
    assert.deepEqual(device.routes[2].revealed,['Book a call']);
  }
  assert.equal(await page.evaluate(()=>!window.bad&&box.hidden&&info.hidden),true);
  const report=await audit('example.org',async url=>({final_url:url,html:'<a href="https://cal.com/demo">Book a call</a>'}),
    4,'',async url=>({status:'BROWSER_RENDERED_SAME_ORIGIN',live:{final_url:url,placement:view}}));
  const output=await browser.newPage();
  await output.goto(pathToFileURL(require.resolve('../src/cro-audit.html')).href);
  await output.evaluate(r=>window.show({...r,omit:[]}),report);
  await output.select('#lang','EN');
  const content=await output.$eval('#report',e=>e.innerText);
  assert.match(content,/Opened offline.*Improve design.*Build software/);
  assert.doesNotMatch(content,/name@example.org/);
});
