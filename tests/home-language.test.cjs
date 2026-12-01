'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const express=require('express'),request=require('supertest');
const {homeLanguage,homeRoute,hosts}=require('../src/home-language.cjs');
test('locale selection accepts only configured hosts',()=>{
 for(const [lang,host] of Object.entries(hosts)){
  assert.equal(homeLanguage(host),lang);
  assert.equal(homeLanguage(host.toUpperCase()+':443'),lang);
 }
 for(const host of ['nl.app.contentscale.site.evil.test','evil.test','nl.app.contentscale.site:bad','nl.app.contentscale.site:443:bad','',null])assert.equal(homeLanguage(host),null);
});
const urls={en:'https://app.contentscale.site/',nl:'https://app.contentscale.site/nl/',es:'https://app.contentscale.site/es/'};
function assertSearchMetadata(html,lang){
 assert.ok(html.includes('<link rel="canonical" href="'+urls[lang]+'">'));
 assert.doesNotMatch(html,/<meta[^>]+content="[^"]*noindex/i);
 for(const [code,url] of Object.entries({...urls,'x-default':urls.en})){
  assert.ok(html.includes('<link rel="alternate" hreflang="'+code+'" href="'+url+'">'));
 }
}
test('all three homes are indexable and have matching hreflang sets and self-canonicals',()=>{
 for(const lang of ['en','nl','es']){
  const html=fs.readFileSync(lang==='en'?'public/index.html':'public/'+lang+'/index.html','utf8');
  assert.ok(html.includes('<html lang="'+lang+'">'));
  assertSearchMetadata(html,lang);
  for(const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g))JSON.parse(m[1]);
 }
});
test('alternate hosts require opt-in while the English home always exposes hreflang',async()=>{
 const saved=process.env.LOCALIZED_HOME_ENABLED;
 const app=express();app.use(homeRoute);app.use((req,res)=>res.send('fallback'));
 try{
  delete process.env.LOCALIZED_HOME_ENABLED;
  assert.equal((await request(app).get('/').set('Host',hosts.nl)).text,'fallback');
  for(const flag of [undefined,'false']){
   if(flag===undefined)delete process.env.LOCALIZED_HOME_ENABLED;else process.env.LOCALIZED_HOME_ENABLED=flag;
   for(const url of ['/','/index.html']){
    const r=await request(app).get(url).set('Host',hosts.en);
    assert.equal(r.status,200);
    assert.match(r.text,/<html lang="en"/);
    assert.match(r.text,/<link rel="canonical" href="https:\/\/app\.contentscale\.site\/">/);
    assertSearchMetadata(r.text,'en');
    assert.match(r.text,/aria-label="Language"/);
    assert.match(r.text,/hreflang="nl" href="\/nl\/"/);
    assert.match(r.text,/hreflang="es" href="\/es\/"/);
    assert.doesNotMatch(r.text,/https:\/\/(nl|es)\.app\.contentscale\.site\//);
   }
  }
  process.env.LOCALIZED_HOME_ENABLED='true';
  for(const lang of ['nl','es']){
   const r=await request(app).get('/').set('Host',hosts[lang]);
   assert.equal(r.status,200);assert.equal(r.headers['content-language'],lang);
   assert.ok(r.text.includes('<html lang="'+lang+'">'));
  }
  assert.equal((await request(app).get('/').set('Host',hosts.en)).text,'fallback');
  assert.equal((await request(app).get('/api/scan').set('Host',hosts.nl)).text,'fallback');
  assert.equal((await request(app).post('/').set('Host',hosts.es)).text,'fallback');
 }finally{if(saved===undefined)delete process.env.LOCALIZED_HOME_ENABLED;else process.env.LOCALIZED_HOME_ENABLED=saved;}
});
