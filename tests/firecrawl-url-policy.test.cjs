'use strict';
// Owner 2026-12-03, after the Firecrawl logs showed credits spent on Google redirect links, YouTube videos, the owner's
// own tracker page and Chrome Web Store pages: one central rule, in the place every Firecrawl request passes, so those
// never cost a credit. A plain Google redirect (/url?q=https://…) is first turned into its real address.
const test=require('node:test'),assert=require('node:assert/strict');
const {firecrawlUrlDecision}=require('../src/firecrawl-url-policy.cjs');
const {createFirecrawlManager}=require('../src/firecrawl-manager.cjs');
const {createFreeGrowthFirecrawlReader}=require('../src/growth-free-firecrawl-reader.cjs');

test('which addresses may go to Firecrawl',()=>{
 const d=u=>firecrawlUrlDecision(u);
 assert.deepEqual(d('https://www.example.com/pricing/'),{url:'https://www.example.com/pricing/',skip:null});
 assert.deepEqual(d('https://www.google.com/url?q=https://shop.example/a/&sa=U'),{url:'https://shop.example/a/',skip:null});
 assert.deepEqual(d('https://www.google.nl/goto?url=https%3A%2F%2Fshop.example%2Fb%2F'),{url:'https://shop.example/b/',skip:null});
 assert.equal(d('https://www.google.com/goto?url=CAESrwEBxCJF1-vQ&gsessionid=x').skip,'GOOGLE_REDIRECT');
 assert.equal(d('https://www.google.com/url?q=https://www.youtube.com/watch?v=1').skip,'VIDEO','the real address is checked too');
 assert.equal(d('https://www.google.com/search?q=seo').skip,'SEARCH_ENGINE');
 for(const u of ['https://www.youtube.com/watch?v=Dz2bRAWiXXA','https://youtu.be/abc','https://m.youtube.com/watch?v=1','https://vimeo.com/123','https://www.tiktok.com/@x/video/1'])
  assert.equal(d(u).skip,'VIDEO',u);
 for(const u of ['https://app.contentscale.site/track/7b67/live','https://contentscale.site/','https://nl.contentscale.site/x/'])
  assert.equal(d(u).skip,'OWN_SITE',u);
 for(const u of ['https://chromewebstore.google.com/detail/website-seo-checker/nljc','https://chrome.google.com/webstore/detail/x'])
  assert.equal(d(u).skip,'APP_STORE',u);
 assert.equal(d('not a url').skip,'INVALID_URL');
 assert.equal(d('https://notcontentscale.site/').skip,null,'only the own domain and its subdomains');
});

test('the central manager refuses them before any quota or provider request',async()=>{
 const manager=createFirecrawlManager({fetchImpl:async()=>{throw Error('no provider call expected')}});
 const env={FIRECRAWL_API_KEY:'fc-test'};
 let loads=0;
 await assert.rejects(manager.read({env,url:'https://www.youtube.com/watch?v=1',load:async()=>{loads++;return {html:'x'}}}),
  e=>e.code==='FIRECRAWL_URL_SKIPPED'&&e.reason==='VIDEO');
 await assert.rejects(manager.read({env,url:'https://app.contentscale.site/track/abc/live',load:async()=>{loads++}}),e=>e.reason==='OWN_SITE');
 assert.equal(loads,0);
 assert.equal(manager.usage(env).daily_requests,0,'no request counted');
});

test('the shared reader keeps the normal result and spends nothing; a plain Google redirect is read at its real address',async()=>{
 const env={FREE_GROWTH_FIRECRAWL_ENABLED:'true',FIRECRAWL_API_KEY:'fc-test'};
 const firecrawl=[];
 const thin={status:200,html:'<html><body>tiny</body></html>',final_url:'x'};
 const page='<html><body>'+'<p>real readable content</p>'.repeat(60)+'</body></html>';
 const make=()=>createFreeGrowthFirecrawlReader({env,lookup:async()=>[{address:'93.184.216.34'}],original:async u=>({...thin,final_url:u}),
  manager:createFirecrawlManager({fetchImpl:async()=>({ok:false,status:500,json:async()=>({})})}),
  fetchImpl:async(url,init)=>{firecrawl.push(JSON.parse(init.body).url);return {ok:true,json:async()=>({success:true,data:{html:page,metadata:{sourceURL:JSON.parse(init.body).url}}})}}});
 const r=make();
 for(const u of ['https://www.youtube.com/watch?v=1','https://www.google.com/goto?url=CAES&gsessionid=x','https://app.contentscale.site/track/a/live','https://chromewebstore.google.com/detail/a/b']){
  const out=await r.reader(u);
  assert.equal(out.html,thin.html,u);
 }
 assert.deepEqual(firecrawl,[],'not one Firecrawl request');
 assert.equal(r.stats.attempted,0);
 assert.deepEqual(r.stats.pages.map(p=>p.status),['FIRECRAWL_SKIPPED','FIRECRAWL_SKIPPED','FIRECRAWL_SKIPPED','FIRECRAWL_SKIPPED']);
 const out=await r.reader('https://www.google.com/url?q=https://shop.example/a/&sa=U');
 assert.deepEqual(firecrawl,['https://shop.example/a/']);
 assert.equal(out.source,'FIRECRAWL_HOSTED_API');
});
