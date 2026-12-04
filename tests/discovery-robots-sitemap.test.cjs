'use strict';
// Owner 2026-12-04: follow the "Sitemap:" line in robots.txt (sites that keep their sitemap elsewhere), follow nested
// sitemap indexes, never stall on a huge site, and say "at least N" when only part of a giant sitemap was read.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),http=require('node:http');
const src=fs.readFileSync(path.resolve(__dirname,'../src/index.js'),'utf8');
const a=src.indexOf('async function _audit20Discover('),b=src.indexOf('\n}\n',a)+3;
assert.ok(a>0&&b>a,'discovery moved');
const fa=src.indexOf('function _ceoSitemapFacts('),fb=src.indexOf("app.get('/api/ceo-report/progress/:id'",fa);

function serve(routes){return new Promise(r=>{const s=http.createServer((q,res)=>{const h=routes[q.url];if(h==null){res.statusCode=404;return res.end('')}res.setHeader('content-type',q.url.endsWith('.txt')?'text/plain':'application/xml');res.end(typeof h==='function'?h():h)}).listen(0,'127.0.0.1',()=>r(s))})}
function load(){
 const ctx={URL,Map,Set,Date,Number,String,Math,isFinite,AbortSignal,fetch,console:{warn(){},log(){}},
  _audit20NormalizeUrl:(u,base)=>{try{return new URL(u,base).href}catch(e){return ''}},
  _audit20SameHost:(x,y)=>{try{return new URL(x).host===new URL(y).host}catch(e){return false}},
  _audit20LooksUtility:()=>false,_audit20Classify:()=>'service',_audit20Priority:()=>1,
  _audit20FetchHtmlInternal:async()=>({ok:false}),_audit20ExtractLinks:()=>[],
  require:m=>m.includes('page-quality')?{checkPageContent:()=>({eligible:true})}:require(m)};
 vm.runInNewContext(src.slice(fa,fb)+'\n'+src.slice(a,b)+';globalThis.discover=_audit20Discover;',ctx);
 return ctx;
}
const urlset=(base,paths,lastmod)=>'<?xml version="1.0"?><urlset>'+paths.map(p=>'<url><loc>'+base+p+'</loc>'+(lastmod?'<lastmod>'+lastmod+'</lastmod>':'')+'</url>').join('')+'</urlset>';

test('robots.txt Sitemap line is followed, through a nested index, and reported in progress',async()=>{
 let base;const routes={};const srv=await serve(routes);base='http://127.0.0.1:'+srv.address().port;
 routes['/robots.txt']='User-agent: *\nDisallow:\nSitemap: '+base+'/cms/maps/index.xml\n';
 routes['/cms/maps/index.xml']='<sitemapindex><sitemap><loc>'+base+'/cms/maps/sub-index.xml</loc></sitemap><sitemap><loc>'+base+'/cms/maps/pages.xml</loc></sitemap></sitemapindex>';
 routes['/cms/maps/sub-index.xml']='<sitemapindex><sitemap><loc>'+base+'/cms/maps/blog.xml</loc></sitemap></sitemapindex>';
 routes['/cms/maps/pages.xml']=urlset(base,['/services/a','/services/b'],'2026-11-01');
 routes['/cms/maps/blog.xml']=urlset(base,['/blog/1','/blog/2','/blog/3'],'2023-01-01');
 const ctx=load();const seen=[];
 const d=await ctx.discover({_ceoProgress:p=>seen.push(JSON.parse(JSON.stringify(p)))},base+'/',20);
 srv.close();
 assert.equal(d.sitemap.found,true);assert.equal(d.sitemap.source,'robots');assert.equal(d.sitemap.url,base+'/cms/maps/index.xml');
 assert.equal(d.sitemap.urls_discovered,5);
 const crawl=seen.find(x=>x.stage==='crawling');
 assert.equal(crawl.facts.sitemap_source,'robots');assert.equal(crawl.facts.sitemap_partial,false);
 assert.equal(crawl.facts.sitemap.urls,5);assert.equal(crawl.facts.sitemap.not_updated_12m,3);
});
test('without robots.txt the common locations still work, including /wp-sitemap.xml',async()=>{
 const routes={};const srv=await serve(routes);const base='http://127.0.0.1:'+srv.address().port;
 routes['/wp-sitemap.xml']=urlset(base,['/x','/y']);
 const d=await load().discover({},base+'/',20);srv.close();
 assert.equal(d.sitemap.found,true);assert.equal(d.sitemap.source,'default');assert.equal(d.sitemap.url,base+'/wp-sitemap.xml');assert.equal(d.sitemap.urls_discovered,2);
});
test('a giant index is read partly (max 20 child sitemaps) and flagged as partial',async()=>{
 const routes={};const srv=await serve(routes);const base='http://127.0.0.1:'+srv.address().port;
 routes['/sitemap.xml']='<sitemapindex>'+[...Array(30)].map((_,i)=>'<sitemap><loc>'+base+'/s'+i+'.xml</loc></sitemap>').join('')+'</sitemapindex>';
 for(let i=0;i<30;i++)routes['/s'+i+'.xml']=urlset(base,['/p'+i+'-1','/p'+i+'-2']);
 const seen=[];const d=await load().discover({_ceoProgress:p=>seen.push(JSON.parse(JSON.stringify(p)))},base+'/',20);srv.close();
 assert.equal(d.sitemap.child_sitemaps,30);assert.equal(d.sitemap.child_sitemaps_read,20);assert.equal(d.sitemap.urls_discovered,40);
 assert.equal(seen.find(x=>x.stage==='crawling').facts.sitemap_partial,true);
});
test('a foreign-host sitemap in robots.txt is ignored',async()=>{
 const routes={};const srv=await serve(routes);const base='http://127.0.0.1:'+srv.address().port;
 routes['/robots.txt']='Sitemap: https://evil.example/sitemap.xml\n';routes['/sitemap.xml']=urlset(base,['/a']);
 const d=await load().discover({},base+'/',20);srv.close();
 assert.equal(d.sitemap.source,'default');assert.equal(d.sitemap.url,base+'/sitemap.xml');
});
test('waiting screen says "at least" for partial sitemaps and mentions robots.txt (EN/NL/ES)',()=>{
 for(const t of ['Your sitemap lists at least {n} URLs','Je sitemap bevat minstens {n} URL’s','Tu sitemap contiene al menos {n} URLs','Sitemap gevonden via je robots.txt.'])assert.ok(src.includes(t),t);
 assert.match(src,/out\.push\(tpl\(f\.sitemap_partial\?'sitemapMin':'sitemap'/);
});
// Owner 2026-12-04 (Derayah): robots.txt pointed to a sitemap that did not load — report it, never get around it.
test('a sitemap declared in robots.txt that fails is reported with its HTTP status',async()=>{
 for(const code of [404,403]){
  const routes={};const srv=await serve(routes);const base='http://127.0.0.1:'+srv.address().port;
  routes['/robots.txt']='Sitemap: '+base+'/sitemap_index.xml\n';
  const orig=srv.listeners('request')[0];srv.removeAllListeners('request');
  srv.on('request',(q,res)=>{if(q.url==='/sitemap_index.xml'){res.statusCode=code;return res.end('blocked')}orig(q,res)});
  const seen=[];const d=await load().discover({_ceoProgress:p=>seen.push(JSON.parse(JSON.stringify(p)))},base+'/',20);srv.close();
  assert.equal(d.sitemap.found,false);
  assert.deepEqual(JSON.parse(JSON.stringify(d.sitemap.declared_broken)),{url:base+'/sitemap_index.xml',status:code});
  assert.equal(seen.find(x=>x.stage==='crawling').facts.sitemap_declared_broken.status,code);
 }
});
test('waiting screen explains a broken declared sitemap (EN/NL/ES)',()=>{
 for(const t of ['but that sitemap does not exist (HTTP 404)','maar die gaf ons een foutmelding (HTTP {c})','pero no respondió a tiempo','ContentScale volgt daarom je navigatie en interne links.'])assert.ok(src.includes(t),t);
 assert.match(src,/out\.push\(bd\.status===404\?tpl\('broken404'/);
});
