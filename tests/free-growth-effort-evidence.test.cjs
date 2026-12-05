'use strict';
// Owner 2026-12-05: Google's raters judge the effort behind the main content ("total human effort"), the 2024 leak names
// contentEffort, and copied text can be recognised ("wie knipt en plakt"). Free Growth shows countable evidence of effort
// on the page and how much of the text stands word for word on a ranking page. Copied text never gets "keep the text".
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ef=require('../src/growth-free/effort-evidence.cjs');
const nr=require('../src/growth-free/no-rewrite.cjs');
const routes=fs.readFileSync(path.join(__dirname,'../src/growth-free/routes.cjs'),'utf8');

const OWN='<html><head><meta name="author" content="Ottmar Francisca"><script type="application/ld+json">{"@type":"Article","author":{"@type":"Person","name":"Ottmar Francisca"},"datePublished":"2026-01-02","dateModified":"2026-11-30"}</script></head><body>'+
 '<nav><a href="https://other.example/">menu</a></nav><article><h1>Roof repair in Lodi</h1><p>We replaced 42 roofs in Lodi last year. Prices start at $250 according to <a href="https://www.nj.gov/dca/">the state</a> and <a href="https://example.com/prices/">our price list</a>.</p>'+
 '<img src="/uploads/2026/crew-on-roof.jpg" alt="crew"><img src="https://images.unsplash.com/photo-1.jpg" alt="stock"><img src="/wp-content/uploads/shutterstock_123.jpg" alt="stock2">'+
 '<form><input name="zip"><button>Get a quote</button></form></article><footer><a href="https://facebook.com/x">fb</a></footer></body></html>';

test('effort signals: only countable facts from the main content',()=>{
 const e=ef.effortSignals(OWN,'https://example.com/roof-repair/');
 assert.deepEqual(e.author,{found:true,name:'Ottmar Francisca'});
 assert.equal(e.external_sources,1,'links to other sites inside the main content only (not menu or footer)');
 assert.deepEqual(e.images,{own:1,stock:2});
 assert.deepEqual(e.dates,{published:'2026-01-02',modified:'2026-11-30'});
 assert.equal(e.interactive,1);
 const bare=ef.effortSignals('<html><body><main><p>Text only.</p></main></body></html>','https://example.com/x/');
 assert.deepEqual(bare,{author:{found:false,name:null},external_sources:0,images:{own:0,stock:0},dates:{published:null,modified:null},interactive:0});
});

const long=n=>Array.from({length:n},(_,i)=>'word'+i).join(' ');
test('copy overlap: the share of the page text that stands word for word on one ranking page',()=>{
 const own=long(200);
 const copied=ef.copyOverlap(own,['intro text '+long(120)+' outro','unrelated '+long(3).replace(/word/g,'other')]);
 assert.equal(copied.pages_compared,2);
 assert.ok(copied.max_share>0.55&&copied.max_share<0.62,String(copied.max_share));
 const own2=ef.copyOverlap(own,['nothing in common here at all for sure '.repeat(10)]);
 assert.equal(own2.max_share,0);
 assert.equal(ef.copyOverlap('too short to judge',['too short to judge']),null,'a page with too little text is not judged');
 assert.equal(ef.copyOverlap(own,[]),null,'nothing to compare with');
 assert.equal(ef.COPY_THRESHOLD,0.3);
});

test('copied text is never "keep the text", whatever the score',()=>{
 const links={status:'OBSERVED',proposals:[{}]};
 assert.equal(nr.decideNoRewrite({decision:'NO_CHANGE',links,quality:{score:90},copy:{max_share:0.31}}).verdict,'COPIED_TEXT');
 assert.equal(nr.decideNoRewrite({decision:'NO_CHANGE',links,quality:{score:90},copy:{max_share:0.29}}).verdict,'KEEP_TEXT_ADD_LINKS');
 assert.equal(nr.decideNoRewrite({decision:'NO_CHANGE',links,quality:{score:90},copy:null}).verdict,'KEEP_TEXT_ADD_LINKS');
 assert.equal(nr.decideNoRewrite({decision:'IMPROVE_EXISTING',links,copy:{max_share:0.9}}).verdict,'EXPAND_SAME_URL','the research decision stays first');
 assert.deepEqual(nr.decideNoRewrite({decision:'NO_CHANGE',links,quality:{score:90},copy:{max_share:0.5}}),{verdict:'COPIED_TEXT',first_action:'PREWRITE_IMPROVE',keeps_text:false});
});

test('buildNoRewrite reads at most five ranking pages the research already read, and keeps the evidence',async()=>{
 const T='https://example.com/roof-repair/';
 const own='<html><body><article><p>'+long(200)+'</p></article></body></html>';
 const pages={[T]:own,'https://rank1.example/a':'<html><body><article><p>'+long(150)+'</p></article></body></html>','https://rank2.example/b':'<html><body><main><p>different text</p></main></body></html>'};
 const read=[];const readHtml=async u=>{read.push(u);return pages[u]?{status:200,final_url:u,html:pages[u],truncated:false}:{status:404,final_url:u,html:''}};
 const r=await nr.buildNoRewrite({target:T,query:'q',decision:'NO_CHANGE',readHtml,scan:async u=>({url:u,score:95,recommendations:[]}),
  competitorUrls:['https://rank1.example/a','https://rank2.example/b','https://x.example/1','https://x.example/2','https://x.example/3','https://x.example/4']});
 assert.equal(r.verdict,'COPIED_TEXT');
 assert.equal(r.copy.pages_compared,2,'unreadable pages are not counted');
 assert.ok(r.copy.max_share>0.7);
 assert.equal(read.filter(u=>!u.startsWith('https://example.com')).length,5,'at most five ranking pages');
 assert.equal(r.effort.author.found,false);
 assert.equal(JSON.stringify(r).includes('rank1.example'),false,'ranking pages are research only: not stored, never shown');
});

test('the check passes the ranking pages the research read',()=>{
 assert.match(routes,/competitorUrls:\(out\.report\.search_discovery&&out\.report\.search_discovery\.competitor_fetch_log\|\|\[\]\)\.filter\(x=>\['READ','USED','READABLE'\]\.includes\(x\.outcome\)\)\.map\(x=>x\.url\)/);
});

function renderer(){
 const start=routes.indexOf('function noRewriteHtml(s){'),end=routes.indexOf('/*noRewriteEnd*/');
 const ctx={esc:t=>String(t==null?'':t).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])),PAGE_LANG:'en',URL,location:{origin:'https://app.test'}};
 vm.runInNewContext(routes.slice(start,end),ctx);return ctx.noRewriteHtml;
}
const visible=h=>h.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');
test('result page: the copy verdict and the effort checklist',()=>{
 const html=renderer()({no_rewrite:{verdict:'COPIED_TEXT',keeps_text:false,target:'https://example.com/x/',quality:{score:88,threshold:70,weakest:[]},
  copy:{pages_compared:3,max_share:0.42},effort:{author:{found:true,name:'Ann'},external_sources:0,images:{own:1,stock:2},dates:{published:null,modified:'2026-11-30'},interactive:0},
  links:{status:'UNAVAILABLE'},text_checks:[]}});
 const v=visible(html);
 assert.match(v,/Write the text in your own words first: 42% of it stands word for word on a ranking page\./);
 assert.match(v,/Evidence of effort on the page/);
 assert.match(v,/Author named: Ann/);assert.match(v,/Links to sources on other sites: 0/);
 assert.match(v,/Own images: 1 · stock photos recognised: 2/);assert.match(v,/Last updated: 2026-11-30/);
 assert.match(v,/Interactive parts \(calculator, form\): 0/);
 assert.match(v,/Compared with 3 ranking pages: at most 42% of the text is the same word for word\./);
 const none=visible(renderer()({no_rewrite:{verdict:'KEEP_TEXT_NO_LINK_FOUND',keeps_text:true,target:'https://example.com/x/',quality:{score:80,threshold:70},copy:null,
  effort:{author:{found:false,name:null},external_sources:2,images:{own:0,stock:0},dates:{published:null,modified:null},interactive:0},links:{status:'UNAVAILABLE'},text_checks:[]}}));
 assert.match(none,/No author named/);assert.match(none,/No date shown/);assert.match(none,/Copied text could not be compared/);
});

test('NL and ES for every new sentence',()=>{
 const rows=JSON.stringify(require('../src/growth-free/ui-texts.cjs'));
 for(const s of ['Write the text in your own words first: {n}% of it stands word for word on a ranking page.','Evidence of effort on the page',
  'Author named:','No author named','Links to sources on other sites: {n}','Own images: {n} · stock photos recognised: {n}','Last updated:','Published:','No date shown',
  'Interactive parts (calculator, form): {n}','Compared with {n} ranking pages: at most {n}% of the text is the same word for word.','Copied text could not be compared with ranking pages.',
  'Google’s quality raters judge the effort behind the main content. These are the countable signs of it on this page.'])
  assert.ok(rows.includes(JSON.stringify(s).slice(1,-1)),s);
});
