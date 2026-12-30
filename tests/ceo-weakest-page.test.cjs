'use strict';
// Owner 2026-12-04: "nu kijkt het eerst naar een service page, eigenlijk de slechtste moet het zijn" and
// "we zouden meer moeten tonen zodat de gebruiker overrompeld is en wil inhuren".
// 1. The CEO selector picks the WEAKEST business page; the page type only breaks a tie.
// 2. The report shows what was found on the other pre-checked pages (facts from their HTML only).
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const src=fs.readFileSync(path.resolve(__dirname,'../src/index.js'),'utf8');
function segment(start,end,max){
 const a=src.indexOf(start),b=src.indexOf(end,a+start.length);
 assert(a>=0&&b>a&&b-a<max,'Changed canonical boundary: '+start);
 return src.slice(a,b);
}
const utility=segment('// Canonical utility-page exclusion for CEO page A, Quick Scan page B and Audit20 discovery.','function _audit20Classify(',3500);
const selector=segment('function _pqsSelectorText(','function _pqsSelectablePage(',21000);

const VOCAB='roof gutter flashing leak shingle inspection estimate owner county storm damage repair installation warranty material ventilation attic chimney drainage downspout insurance claim permit schedule crew safety ladder seal coating membrane slope valley ridge vent skylight siding fascia soffit moisture'.split(' ');
// Varied text (no repeated boilerplate), n words in short distinct sentences.
const body=n=>{let x=n*31+7;const w=[];for(let i=0;i<n;i++){x=(x*1103515245+12345)%2147483648;w.push(VOCAB[x%VOCAB.length]+(i%3===0?String(i):'')+(i%9===8?'.':''));}return '<p>'+w.join(' ')+'.</p>';};
const healthy=(t)=>'<html><head><title>'+t+' | Roofing Company Bergen County</title><meta name="description" content="A clear description of this service for homeowners in the county."><link rel="canonical" href="x"><script type="application/ld+json">{}</script></head><body><h1>'+t+'</h1><h2>What we do</h2>'+body(700)+'<h2>How it works</h2>'+body(200)+'</body></html>';
const weak=(t)=>'<html><head><title>'+t+'</title></head><body><h1>'+t+'</h1>'+body(180)+'</body></html>';

const home='https://client.example/';
const service='https://client.example/services/roof-repair/';
const other='https://client.example/gutters/';
const pages=new Map([
 [home,{url:home,html:healthy('Roofing Company')}],
 [service,{url:service,html:healthy('Roof Repair Service')}],
 [other,{url:other,html:weak('Gutters')}]
]);
function fixture(){
 const ctx={_productPage:require('../src/product-page.cjs'),URL,JSON,Date,console:{warn(){},log(){},error(){}},process:{env:{}},
  _pqsCleanUrl:v=>new URL(v).href,
  _audit20SameHost:(a,b)=>new URL(a).hostname===new URL(b).hostname,
  _audit20Classify:u=>/services/.test(u)?'service':u===home?'homepage':'other',
  _audit20Discover:async()=>({candidates:[
   {url:service,type:'service',source:'sitemap',priority:200},
   {url:other,type:'other',source:'navigation',priority:100},
   {url:home,type:'homepage',source:'navigation',priority:130}]}),
  _pqsFetchPublicEmailPage:async u=>pages.get(u)||null
 };
 vm.runInNewContext(utility+selector+'\nglobalThis.choose=_pqsSelectBestScanPage;',ctx,{timeout:10000});
 return ctx;
}

test('the weakest business page wins, even when a (healthier) service page exists',async()=>{
 const sel=await fixture().choose(home,{});
 assert.equal(sel.selected_url,other);
 assert.ok(sel.selected.issues.includes('no_meta_description'));
 assert.ok(sel.selected.issues.includes('thin_content'));
});

test('every pre-checked candidate keeps its observed issues for the report',async()=>{
 const sel=await fixture().choose(home,{});
 const byUrl=Object.fromEntries(sel.candidates.map(c=>[c.url,c]));
 assert.deepEqual(JSON.parse(JSON.stringify(byUrl[other].issues)).sort(),['few_h2','no_canonical','no_meta_description','no_schema','short_title','thin_content'].sort());
 assert.equal(byUrl[service].issues.length,0);
});

const renderSrc=segment('               // Owner 2026-12-04: "we zouden meer moeten tonen','               // Owner 2026-12-04: "pagina twee is nog oud"',12000);
const escSrc=segment('function _opportunityHtmlEscape(','\n               }',800)+'\n}';
function findings(report){
 const ctx={String,Array,Object};
 vm.runInNewContext('function '+escSrc.replace(/^function /,'')+'\n'+renderSrc+'\nglobalThis.f=_ceoSiteFindingsHtml;',ctx);
 return ctx.f(report);
}
const report=lang=>({report_language:lang,page_selection:{selected:{url:other},candidates:[
 {url:other,title:'Gutters',words:180,issues:['no_meta_description','thin_content']},
 {url:service,title:'Roof Repair',words:900,issues:['no_schema','long_title']},
 {url:home,title:'Home',words:900,issues:[]}]}});

test('report lists the other pages with their problems and a total, never the scanned page again',()=>{
 const html=findings(report('en'));
 assert.match(html,/What I also found on your other pages/);
 assert.match(html,/I pre-checked 2 more pages with the same ContentScore engine and found <b>2 improvements<\/b>/,'counts every pre-checked page, honest plural');
 assert.match(html,/No structured data \(schema\)/);
 assert.match(html,/Page title too long/);
 assert.doesNotMatch(html,/gutters/i,'the page scanned in full is not repeated');
 assert.doesNotMatch(html,/>Home</,'a page without anything to improve is not listed');
});

test('findings follow the report language (NL/ES) and disappear when nothing else was found',()=>{
 assert.match(findings(report('nl')),/Wat ik ook vond op je andere pagina/);
 assert.match(findings(report('es')),/Lo que también encontré/);
 assert.equal(findings({page_selection:{selected:{url:other},candidates:[{url:other,issues:['no_schema']}]}}),'');
});

test('the renderer places the findings after the GRAAF scan and calls it the weakest pre-checked page',()=>{
 assert.match(src,/graafFullHtml\+siteFindingsHtml\+/);
 assert.match(src,/The weakest business page of the '\+esc\(checkedCount\)\+' pages I pre-checked\./);
 assert.match(src,/const weakestSelection=!!\(r\.page_selection&&r\.page_selection\.strategy==='multi_candidate_weakest_business_page'\);/,'older reports keep their original wording');
});

// Owner 2026-12-04 (second live report picked a 98/100 page): HTML signals cannot see content quality, so the
// real deterministic ContentScore engine ranks the candidates; the lowest score wins.
test('lowest real ContentScore wins over HTML signals; pre-check never logs to scan_log',async()=>{
 const ctx=fixture(),calls=[];
 ctx._canonicalContentScoreScan=async(input,opts)=>{calls.push(opts);return {success:true,score:input.url===service?41:input.url===other?77:88};};
 const sel=await ctx.choose(home,{});
 assert.equal(sel.selected_url,service,'the healthy-looking service page scores lowest and wins');
 assert.equal(sel.selected.content_score,41);
 assert.ok(calls.length>=3&&calls.every(o=>o.skipLog===true));
 const byUrl=Object.fromEntries(sel.candidates.map(c=>[c.url,c]));
 assert.equal(byUrl[other].content_score,77);
});
test('the paste scanner skips scan_log only for the pre-check flag',()=>{
 assert.match(src,/if \(pool && scanUrl !== 'pasted-html' && req\.body\.skip_log !== true\) \{/);
 assert.match(src,/\.\.\.\(opts\.skipLog \? \{skip_log:true\} : \{\}\)/);
});
// Owner 2026-12-04: "8 more pages with problems?" and "problems found niets te zien" — counts must be honest and the
// column shows what the ContentScore engine itself recommends for each page.
test('findings show the pre-check ContentScore and the engine\'s own recommendations; singular is singular',()=>{
 const html=findings({report_language:'en',page_selection:{selected:{url:other},candidates:[{url:other,issues:['no_schema'],content_score:40},
  {url:service,title:'Roof Repair',issues:[],findings:['Strengthen Real-World Proof'],content_score:62},{url:home,title:'Home',issues:[],findings:[],content_score:95}]}});
 assert.match(html,/Pre-check ContentScore/);assert.match(html,/62\/100/);
 assert.match(html,/<li>Strengthen Real-World Proof<\/li>/);
 assert.match(html,/I pre-checked 2 more pages with the same ContentScore engine and found <b>1 improvement<\/b>/);
 assert.doesNotMatch(html,/>Home</);
 assert.match(findings({report_language:'nl',page_selection:{selected:{url:other},candidates:[{url:other},{url:service,findings:['x']}]}}),/nog 1 pagina met dezelfde ContentScore-engine gecontroleerd en <b>1 verbeterpunt<\/b>/);
});
test('selector keeps the engine\'s top 4 recommendations per candidate, high priority first, no unproven FAQ claim',async()=>{
 const ctx=fixture();
 ctx._canonicalContentScoreScan=async(input)=>({success:true,score:input.url===service?41:70,content_stats:{hasFAQContent:false},recommendation_list:[
  {title:'Low one',priority:'low'},{title:'Add FAQ structured data',priority:'high'},{title:'High one',priority:'high'},{title:'Medium one',priority:'medium'},{title:'Critical one',priority:'critical'},{title:'Medium two',priority:'medium'}]});
 const sel=await ctx.choose(home,{});
 const c=sel.candidates.find(x=>x.url===other);
 assert.deepEqual(JSON.parse(JSON.stringify(c.findings)),['Critical one','High one','Medium one','Medium two']);
});
