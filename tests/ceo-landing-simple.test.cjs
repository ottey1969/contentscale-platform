'use strict';
// Owner 2026-12-04: the CEO start page must be simpler and nicer with animation; the video goes out and an
// interesting image replaces it. Renders the real /ceo route (with the runtime form patches) per language.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
let src=fs.readFileSync(path.resolve(__dirname,'../src/index.js'),'utf8');
src=require('../scripts/fix-ceo-form-validation.cjs').patch(require('../scripts/fix-ceo-domain-validation.cjs').patch(src));
const a=src.indexOf("app.get(['/quick-scan/start','/ceo'"),b=src.indexOf("res.type('html').send(localizedMeta",a),e=src.indexOf('});',b)+3;
assert(a>0&&b>a,'CEO landing route moved');
let handler;
vm.runInNewContext(src.slice(a,e),{app:{get:(p,h)=>{handler=h}},pool:{query:async()=>({rows:[]})},_pqsEnsureCampaignLinks:async()=>{},_pqsResolveLanguage:l=>l==='auto'?'en':l,console:{warn(){}},URL,JSON,String,encodeURIComponent});
function page(lang){let out='';handler({path:'/ceo',headers:{},query:{lang}},{type(){return this},send(h){out=h}});return out;}

test('no video; an animated scan image instead, with reduced-motion respected',()=>{
 for(const lang of ['en','nl','es']){
  const html=page(lang);
  assert.doesNotMatch(html,/youtube|<iframe|<video/i,lang);
  assert.doesNotMatch(html,/in the video|in de video|del video/i,lang);
  assert.match(html,/<div class="ceo-art[^"]*"[^>]*><svg viewBox/,lang);
  assert.match(html,/@keyframes ceoscan/);
  assert.match(html,/prefers-reduced-motion:reduce/);
 }
});

test('the form keeps every field and the same submit flow',()=>{
 const html=page('en');
 for(const id of ['biz','url','contactName','email','emailHelp','updates','go','status'])assert.match(html,new RegExp('id="'+id+'"'),id);
 assert.match(html,/fetch\('\/api\/ceo-report\/start'/);
 assert.match(html,/isCeoDomainInput\(urlEl\.value\)/);
 assert.match(html,/<details class="ceo-opt">/,'optional contact details are tucked away');
});

test('copy says the weakest page is scanned, in all three languages',()=>{
 assert.match(page('en'),/Your weakest page/);
 assert.match(page('nl'),/Je zwakste pagina/);
 assert.match(page('es'),/Tu página más débil/);
 assert.match(page('nl'),/AI-citaties/);
});
// Owner 2026-12-05: domain from the WordPress popup arrives pre-filled on /ceo; unsafe input is dropped.
test('?url= pre-fills the domain field safely',()=>{
 const val=q=>{let out='';handler({path:'/ceo',headers:{},query:Object.assign({lang:'en'},q)},{type(){return this},send(h){out=h}});return (out.match(/id="url" inputmode="url" autocomplete="url" value="([^"]*)"/)||[])[1];};
 assert.equal(val({url:'https://www.Derayah.com/en/'}),'derayah.com');assert.equal(val({url:'example.nl'}),'example.nl');
 assert.equal(val({url:'"><script>alert(1)</script>'}),'');assert.equal(val({url:'javascript:alert(1)'}),'');assert.equal(val({}),'');assert.equal(val({url:'localhost'}),'');
});

test('shared links and landing content use distinct localized images under 100 KB',()=>{
 for(const lang of ['en','nl','es']){
  const html=page(lang);
  const origin='https://app.contentscale.site';
  const social='/ceo-assets/share-'+lang+'.jpg';
  const content='/ceo-assets/overview-'+lang+'.webp';
  assert.ok(html.includes('property="og:image" content="'+origin+social+'"'),lang);
  assert.ok(html.includes('name="twitter:image" content="'+origin+social+'"'),lang);
  assert.ok(html.includes('property="og:url" content="'+origin+'/ceo?lang='+lang+'"'),lang);
  assert.ok(html.includes('src="'+content+'"'),lang);
  for(const asset of [social,content]){
   const size=fs.statSync(path.resolve(__dirname,'../public'+asset)).size;
   assert.ok(size>0&&size<=100000,asset+' is '+size+' bytes');
  }
 }
});
