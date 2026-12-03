'use strict';
// Owner 2026-12-03: "de gratis openbare linkaudit als ingang, met een landingspagina per taal" (EN/NL/ES), with limits.
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path');
const express=require('express');
const request=require('supertest');
const {registerFreeLinkAudit}=require('../src/free-link-audit.cjs');
const {sign}=require('../src/owner-session.cjs');

function fakeLimit(){
 const used=[];let next=1;
 return {used,identity:()=>({ip:'x'}),limitMessage:()=>'Weekly limit reached.',
  reserve:async(_pool,{limit})=>used.filter(u=>u.counted).length>=limit?{ok:false,limit,retry_at:'2026-12-10T00:00:00Z'}:(used.push({id:next,counted:true}),{ok:true,usage_id:next++}),
  refund:async(_pool,id)=>{used.find(u=>u.id===id).counted=false}};
}
const REPORT={site:'https://shop.example',tier:'basic',priority:['https://shop.example/solar/'],limits:{pages:5,links:5},discovery_incomplete:false,
 pages:[{url:'https://shop.example/solar/',status:'checked',outgoing:[],incoming_from_audited_pages:[]}],
 proposals:[{source:'https://shop.example/a/',target:'https://shop.example/solar/',anchor:'solar panels',heading:'',paragraph:'Compare solar panels first.'}],
 outgoing_proposals:[{source:'https://shop.example/solar/',target:'https://shop.example/roof/',anchor:'roof check',heading:'',paragraph:'Book a roof check.'}]};
function app({audit=async()=>REPORT,limit=fakeLimit()}={}){
 const a=express();a.use(express.json());a.use(express.static(path.join(__dirname,'..','public')));
 registerFreeLinkAudit(a,{},{audit,perWeek:()=>1,limit});
 return {a,limit};
}

test('one landing page per language, with canonical, hreflang (x-default English), FAQ data and only our own links',async()=>{
 const {a}=app();
 const want={en:'Free internal link audit for WordPress',nl:'Gratis interne linkaudit voor WordPress',es:'Auditoría gratuita de enlaces internos para WordPress'};
 for(const [lang,h1] of Object.entries(want)){
  const html=(await request(a).get('/free-link-audit'+(lang==='en'?'':'?lang='+lang)).expect(200)).text;
  assert.match(html,new RegExp('<html lang="'+lang+'">'));
  assert.ok(html.includes('<h1>'+h1+'</h1>'),lang);
  assert.match(html,new RegExp('<link rel="canonical" href="https://app\\.contentscale\\.site/free-link-audit'+(lang==='en'?'':'\\?lang='+lang)+'">'));
  for(const l of ['en','nl','es'])assert.match(html,new RegExp('hreflang="'+l+'" href="https://app\\.contentscale\\.site/free-link-audit'+(l==='en'?'"':'\\?lang='+l+'"')));
  assert.match(html,/hreflang="x-default" href="https:\/\/app\.contentscale\.site\/free-link-audit"/);
  assert.match(html,/<meta name="description" content="[^"]{80,}">/);
  const ld=JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)[1]);
  assert.equal(ld['@type'],'FAQPage');assert.equal(ld.mainEntity.length,5);
  const hosts=new Set([...html.matchAll(/href="(https:\/\/[^"]+)"/g)].map(m=>new URL(m[1]).hostname));
  assert.deepEqual([...hosts].sort(),['app.contentscale.site','contentscale.site','www.fiverr.com'],'no links to other sites');
  assert.match(html,/fiverr\.com\/ottmar\/audit-your-wordpress-internal-links/);
  assert.match(html,/data-cs-chat="1"/);
  assert.doesNotMatch(html,/<script>(?!<\/script>)/,'no inline script');
 }
});

test('the API checks the address, counts one audit per week, gives a failed run back, and the owner is exempt',async()=>{
 const {a,limit}=app();
 assert.equal((await request(a).post('/api/free-link-audit').send({site:'http://shop.example/'}).expect(400)).body.issue,'INPUT');
 assert.equal((await request(a).post('/api/free-link-audit').send({site:'https://shop.example/',page:'https://other.example/x/'}).expect(400)).body.issue,'INPUT');
 const ok=(await request(a).post('/api/free-link-audit').send({site:'https://shop.example/',page:'https://shop.example/solar/'}).expect(200)).body;
 assert.deepEqual(ok.report.outgoing_proposals.map(p=>p.anchor),['roof check']);
 const limited=(await request(a).post('/api/free-link-audit').send({site:'https://shop.example/',lang:'nl'}).expect(429)).body;
 assert.equal(limited.issue,'LIMIT');
 const prev=process.env.GROWTH_FREE_ADMIN_KEY;process.env.GROWTH_FREE_ADMIN_KEY='k'.repeat(40);
 try{
  const exp=String(Date.now()+60000);
  await request(a).post('/api/free-link-audit').set('Cookie','gf_admin='+exp+'.'+sign('k'.repeat(40),exp)).send({site:'https://shop.example/'}).expect(200);
 }finally{if(prev===undefined)delete process.env.GROWTH_FREE_ADMIN_KEY;else process.env.GROWTH_FREE_ADMIN_KEY=prev}
 assert.equal(limit.used.length,1,'the owner did not use a free audit');
 // Not WordPress, or a failure on our side: explained, and not counted.
 const failing=app({audit:async()=>{throw Error('WORDPRESS_INVENTORY_READ_FAILED')}});
 const nw=(await request(failing.a).post('/api/free-link-audit').send({site:'https://shop.example/',lang:'es'}).expect(422)).body;
 assert.match(nw.message,/API REST pública de WordPress/);
 assert.equal(failing.limit.used.filter(u=>u.counted).length,0);
 let calls=0;
 const flaky=app({audit:async(input)=>{calls++;assert.deepEqual(input,{site:'https://shop.example',priority:['https://shop.example/'],tier:'basic'});throw Error('boom')}});
 await request(flaky.a).post('/api/free-link-audit').send({site:'https://shop.example/'}).expect(502);
 await request(flaky.a).post('/api/free-link-audit').send({site:'https://shop.example/'}).expect(502);
 assert.equal(calls,2,'a failed run does not use up the free audit');
});

let chromium=null;try{({chromium}=require('playwright'))}catch{}
test('browser: the Spanish page runs an audit and shows incoming and outgoing proposals',{skip:!chromium&&'Playwright not installed',timeout:60000},async()=>{
 const {a}=app();
 const srv=a.listen(0),base='http://127.0.0.1:'+srv.address().port;
 const browser=await chromium.launch();
 try{
  const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/chat-widget.js*',r=>r.fulfill({contentType:'text/javascript',body:''}));
  await page.goto(base+'/free-link-audit?lang=es');
  await page.fill('#fla-site','https://shop.example/');
  await page.fill('#fla-page','https://shop.example/solar/');
  await page.click('#fla-run');
  await page.locator('#fla-results mark').first().waitFor();
  const text=await page.locator('#fla-results').innerText();
  assert.match(text,/Enlaces propuestos hacia tu página[\s\S]*solar panels/);
  assert.match(text,/Enlaces propuestos desde tu página[\s\S]*roof check/);
  assert.match(text,/Páginas revisadas \(1\)/);
  await page.click('#fla-run');
  await page.locator('#fla-status').filter({hasText:'Weekly limit reached.'}).waitFor();
  assert.deepEqual(errors,[]);
 }finally{await browser.close();srv.close()}
});
