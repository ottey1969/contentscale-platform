'use strict';
// Owner 2026-12-05 "Verbeteren zonder herschrijven": Free Growth gives one decision per page, its evidence and one
// measurable first action. When the research keeps the text, the first action is incoming internal links from existing
// pages of the same site; counts are honest (considered / read / not readable); a text fingerprint proves later that the
// page text stayed the same. An expansion or a new page goes to Free Pre-Write, prefilled.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const nr=require('../src/growth-free/no-rewrite.cjs');
const routes=fs.readFileSync(path.join(__dirname,'../src/growth-free/routes.cjs'),'utf8');

const T='https://example.com/roof-repair/';
const page=(body)=>'<!doctype html><html><head><title>x</title></head><body><nav><a href="/">Home</a></nav><article>'+body+'</article><footer>f</footer></body></html>';
const site={
 [T]:page('<h1>Roof repair</h1><p>We fix storm damage fast.</p><p>See <a href="/storm-damage/">storm damage</a>.</p><script>var x=1</script>'),
 'https://example.com/storm-damage/':page('<h2>After a storm</h2><p>Most homes need emergency roof repair after hail and wind.</p>'),
 'https://example.com/already/':page('<p>Read about <a href="https://example.com/roof-repair">our roof repair</a> today.</p>'),
 'https://example.com/blog/gutters/':page('<p>Clean gutters twice a year to avoid leaks.</p>'),
 'https://example.com/broken/':null
};
const readHtml=async url=>site[url]===null||site[url]===undefined?{status:404,final_url:url,html:''}:{status:200,final_url:url,html:site[url],truncated:false};

test('candidates: same site only, sitemap first then the pages the target links to, no files, no duplicates, not the target itself',()=>{
 const c=nr.candidatePages(T,{sitemapUrls:['https://example.com/already/','https://other.com/x/','https://example.com/sitemap.xml',
  'https://example.com/roof-repair','https://example.com/broken/','https://example.com/already/#top'],targetHtml:site[T]});
 assert.deepEqual(c,['https://example.com/already/','https://example.com/broken/','https://example.com/storm-damage/']);
});

test('incoming link evidence: honest counts, pages already linking (slash-insensitive), and a proposal in an existing paragraph',async()=>{
 const candidates=['https://example.com/already/','https://example.com/broken/','https://example.com/storm-damage/','https://example.com/blog/gutters/'];
 const r=await nr.inboundLinkEvidence({target:T,query:'emergency roof repair',candidates,readHtml});
 assert.equal(r.status,'OBSERVED');
 assert.equal(r.pages_considered,4);assert.equal(r.pages_read,3);assert.equal(r.pages_unavailable,1);
 assert.deepEqual(r.already_linking,['https://example.com/already/']);
 assert.equal(r.proposals.length,1);
 const p=r.proposals[0];
 assert.equal(p.source,'https://example.com/storm-damage/');assert.equal(p.target,T);
 assert.match(p.anchor,/roof repair/i);
 assert.ok(p.paragraph.includes(p.anchor),'the anchor is a phrase of the existing paragraph');
 assert.deepEqual(p.match_words,['emergency','roof','repair'],'why it fits: the words of the search term in the link text');
 assert.ok(!r.proposals.some(x=>x.source==='https://example.com/already/'),'a page that already links is never proposed');
});

test('at most 15 pages are read and at most 5 proposals are shown',async()=>{
 const many=Array.from({length:30},(_,i)=>'https://example.com/p'+i+'/');
 const html=page('<p>Fast emergency roof repair for every storm in town.</p>');
 const seen=[];
 const r=await nr.inboundLinkEvidence({target:T,query:'emergency roof repair',candidates:many,readHtml:async u=>{seen.push(u);return {status:200,final_url:u,html,truncated:false}}});
 assert.equal(seen.length,nr.MAX_PAGES);assert.equal(r.pages_considered,15);assert.equal(r.candidates_found,30);
 assert.ok(r.proposals.length<=nr.MAX_PROPOSALS&&r.proposals.length>0);
});

test('the research decision decides whether the text stays; links never overrule it',()=>{
 const found={status:'OBSERVED',proposals:[{}]},none={status:'OBSERVED',proposals:[]},good={score:70},weak={score:69};
 assert.deepEqual(nr.decideNoRewrite({decision:'NO_CHANGE',links:found,quality:good}),{verdict:'KEEP_TEXT_ADD_LINKS',first_action:'ADD_INCOMING_LINKS',keeps_text:true});
 assert.equal(nr.decideNoRewrite({decision:'NO_CHANGE',links:none,quality:good}).verdict,'KEEP_TEXT_NO_LINK_FOUND');
 assert.equal(nr.decideNoRewrite({decision:'NO_CHANGE',links:{status:'UNAVAILABLE'},quality:good}).verdict,'KEEP_TEXT_LINKS_UNKNOWN');
 // Owner 2026-12-05: a public tool must not tell a weak page to keep its text. "Keep the text" needs ContentScore >= 70.
 assert.equal(nr.QUALITY_THRESHOLD,70);
 assert.deepEqual(nr.decideNoRewrite({decision:'NO_CHANGE',links:found,quality:weak}),{verdict:'IMPROVE_CORE_ANSWERS',first_action:'PREWRITE_IMPROVE',keeps_text:false});
 assert.deepEqual(nr.decideNoRewrite({decision:'NO_CHANGE',links:found,quality:null}),{verdict:'QUALITY_NOT_ASSESSED',first_action:'RUN_SCAN',keeps_text:false});
 assert.deepEqual(nr.decideNoRewrite({decision:'IMPROVE_EXISTING',links:found}),{verdict:'EXPAND_SAME_URL',first_action:'PREWRITE_EXPAND',keeps_text:false});
 assert.equal(nr.decideNoRewrite({decision:'NEW_DISTINCT_PAGE',links:found}).first_action,'PREWRITE_NEW_PAGE');
 assert.deepEqual(nr.decideNoRewrite({decision:'DATA_BLOCKED',links:found}),{verdict:'UNDECIDED',first_action:'NONE',keeps_text:false});
});

test('text fingerprint: the main text only; markup, scripts and menus do not change it, a changed word does',()=>{
 const a=nr.textFingerprint(page('<h1>Roof repair</h1><p>We fix storm damage fast.</p><script>var x=1</script>'));
 const b=nr.textFingerprint('<html><body><nav>Other menu</nav><article><h1>Roof   repair</h1>\n<p><strong>We</strong> fix storm damage fast.</p><script>var y=2</script></article></body></html>');
 const c=nr.textFingerprint(page('<h1>Roof repair</h1><p>We fix hail damage fast.</p>'));
 assert.equal(a.sha256,b.sha256);assert.notEqual(a.sha256,c.sha256);assert.match(a.sha256,/^[0-9a-f]{64}$/);
});

test('Pre-Write link: expansion keeps the exact path, a new page does not, other verdicts have none',()=>{
 const e=new URL(nr.prewriteLink({target:T,query:'roof repair cost',verdict:'EXPAND_SAME_URL',lang:'nl'}),'https://app.test');
 assert.equal(e.pathname,'/free-pre-write');assert.equal(e.searchParams.get('lang'),'nl');
 assert.equal(e.searchParams.get('website'),'https://example.com/');assert.equal(e.searchParams.get('keyword'),'roof repair cost');assert.equal(e.searchParams.get('slug'),'/roof-repair/');
 const n=new URL(nr.prewriteLink({target:T,query:'q',verdict:'NEW_PAGE'}),'https://app.test');
 assert.equal(n.searchParams.get('slug'),null);
 assert.equal(nr.prewriteLink({target:T,query:'q',verdict:'KEEP_TEXT_ADD_LINKS'}),null);
 assert.equal(new URL(nr.prewriteLink({target:T,query:'q',verdict:'IMPROVE_CORE_ANSWERS'}),'https://app.test').searchParams.get('slug'),'/roof-repair/');
});

test('buildNoRewrite: one object with decision, evidence, text fingerprint and no promise',async()=>{
 const scanned=[];const scan=async u=>{scanned.push(u);return {url:u,score:82,quality:'good',scanned_at:'2026-12-05T00:00:00Z',recommendations:[{title:'Add a source',priority:'low',description:'d'}]}};
 const r=await nr.buildNoRewrite({target:T,query:'emergency roof repair',decision:'NO_CHANGE',sitemapUrls:['https://example.com/broken/','https://example.com/blog/gutters/'],readHtml,scan});
 assert.deepEqual(scanned,[T]);assert.equal(r.quality.score,82);assert.equal(r.quality.threshold,70);assert.equal(r.scan_result.score,82,'the scan is also kept for the GRAAF history');
 assert.equal(r.verdict,'KEEP_TEXT_ADD_LINKS');assert.equal(r.links.proposals[0].source,'https://example.com/storm-damage/');
 assert.equal(r.links.pages_unavailable,1);assert.match(r.text.sha256,/^[0-9a-f]{64}$/);assert.deepEqual(r.text_checks,[]);
 assert.match(r.note,/No ranking or traffic change is predicted/);
 const down=await nr.buildNoRewrite({target:T,query:'q',decision:'NO_CHANGE',readHtml:async()=>{throw Error('x')},scan:async()=>{throw Error('scan down')}});
 assert.equal(down.text,null);assert.equal(down.links.pages_considered,0);assert.equal(down.verdict,'QUALITY_NOT_ASSESSED');assert.equal(down.quality,null);
 const weak=await nr.buildNoRewrite({target:T,query:'emergency roof repair',decision:'NO_CHANGE',readHtml,scan:async u=>({url:u,score:41,scanned_at:'2026-12-05T00:00:00Z',
  recommendations:[{title:'Low',priority:'low',description:'a'},{title:'Vague claims',priority:'high',description:'b'},{title:'No sources',priority:'critical',description:'c'},{title:'Mid',priority:'medium',description:'e'},{title:'Mid2',priority:'medium',description:'f'}]})});
 assert.equal(weak.verdict,'IMPROVE_CORE_ANSWERS');assert.equal(weak.keeps_text,false);
 assert.deepEqual(weak.quality.weakest.map(x=>x.title),['No sources','Vague claims','Mid'],'the three most serious findings, most serious first');
 assert.match(weak.prewrite_url,/slug=%2Froof-repair%2F/);
 let asked=0;await nr.buildNoRewrite({target:T,query:'q',decision:'IMPROVE_EXISTING',readHtml,scan:async()=>{asked++;return null}});
 assert.equal(asked,0,'the scan only runs when the text could stay');
});

test('the check stores the decision with the summary, and a failure never fails the check',()=>{
 assert.match(routes,/try\{summary\.no_rewrite=await buildNoRewrite\(\{target:job\.url,query:summary\.checked&&summary\.checked\.search_term\|\|job\.query,decision:summary\.decision,sitemapUrls:job\.sitemap\?\.urls\|\|\[\],readHtml:engineDeps\.fetchLive\|\|fetchPublicGrowthHtml,scan:engineDeps\.contentScan\|\|defaultContentScan\}\);/);
 assert.match(routes,/catch\(e\)\{summary\.no_rewrite=\{status:'UNAVAILABLE'\}\}/);
 assert.match(routes,/delete summary\.no_rewrite\.scan_result/,'the raw scan is not stored twice');
 assert.match(routes,/if\(noRewriteScan\)await storage\.appendContentScore\(pool,\{checkId:job\.id,result:noRewriteScan\}\)/,'and becomes the first GRAAF measurement');
 const at=routes.indexOf('summary.no_rewrite=await buildNoRewrite'),done=routes.indexOf("await storage.setStatus(pool,job.id,{status:'DONE',decision:summary.decision,summary,report:out.report})");
 assert.ok(at>0&&at<done,'computed before the result is stored');
});

test('text check: re-reads the page, compares the fingerprint and keeps every check',async()=>{
 assert.match(routes,/app\.post\(apiPath\+'\/checks\/:id\/text-check'/);
 assert.match(routes,/unchanged:fp\.sha256===nr\.text\.sha256/);
 delete require.cache[require.resolve('../src/growth-free/store.cjs')];
 const store=require('../src/growth-free/store.cjs'),seen=[];
 const pool={query:async(sql,args)=>{seen.push([String(sql),args]);return {rows:[{checks:[{unchanged:true}]}]}}};
 const out=await store.recordNoRewriteTextCheck(pool,9,{checked_at:'2026-12-05T00:00:00Z',sha256:'a'.repeat(64),chars:10,unchanged:true});
 assert.deepEqual(out,[{unchanged:true}]);
 assert.match(seen[0][0],/jsonb_set\(summary,'\{no_rewrite,text_checks\}'/);
 assert.equal(seen[0][1][0],9);assert.equal(JSON.parse(seen[0][1][1]).length,1);
});

const visible=h=>h.replace(/<[^>]+>/g,'').replace(/\s+/g,' ');
function renderer(){
 const start=routes.indexOf('function noRewriteHtml(s){'),end=routes.indexOf('/*noRewriteEnd*/');
 assert.ok(start>0&&end>start,'renderer present');
 const ctx={esc:t=>String(t==null?'':t).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])),PAGE_LANG:'nl',URL,location:{origin:'https://app.test'}};
 vm.runInNewContext(routes.slice(start,end),ctx);
 return ctx.noRewriteHtml;
}
test('result page: the decision first, then the evidence counts, the proposals and one action',()=>{
 const html=renderer()({no_rewrite:{verdict:'KEEP_TEXT_ADD_LINKS',first_action:'ADD_INCOMING_LINKS',keeps_text:true,target:T,
  links:{status:'OBSERVED',pages_considered:15,pages_read:13,pages_unavailable:2,candidates_found:40,already_linking:[],
   proposals:[{source:'https://example.com/storm-damage/',target:T,anchor:'emergency roof repair',heading:'After a storm',paragraph:'Most homes need emergency roof repair after hail.',match_words:['roof','repair']}]},
  quality:{score:78,threshold:70,scanned_at:'2026-12-05T00:00:00Z',weakest:[]},text:{sha256:'b'.repeat(64),chars:120},text_checks:[],link_checks:[{index:0,checked_at:'2026-12-01T00:00:00Z',live:false},{index:0,checked_at:'2026-12-03T00:00:00Z',live:true},{index:0,checked_at:'2026-12-04T00:00:00Z',live:true}],note:'No ranking or traffic change is predicted. Nothing was changed on the website.'}});
 assert.match(html,/id="noRewrite"/);
 assert.match(visible(html),/Keep the text\. Add incoming links from these 1 existing page\(s\)\./);
 assert.match(visible(html),/No incoming links found in 13 pages read\. We tried to read 15 of the 40 known pages of this site\. 2 could not be read\./);
 assert.match(visible(html),/Link text contains these words of the search term: roof, repair/);
 assert.match(html,/class="ghost nrLinkCheck" data-i="0"/);
 assert.match(visible(html),/ContentScore 78\/100\. From 70 the text can stay\./);
 const weakHtml=renderer()({no_rewrite:{verdict:'IMPROVE_CORE_ANSWERS',keeps_text:false,target:T,prewrite_url:'/free-pre-write?lang=en&slug=%2Froof-repair%2F',
  quality:{score:41,threshold:70,weakest:[{title:'No sources',description:'Add sources'}]},links:{status:'OBSERVED',pages_considered:2,pages_read:2,pages_unavailable:0,candidates_found:2,already_linking:[],
  proposals:[{source:'https://example.com/a/',anchor:'roof repair',paragraph:'roof repair',match_words:['roof']}]},text_checks:[]}});
 const wv=visible(weakHtml);
 assert.match(wv,/Improve the core answers first: ContentScore 41\/100, below the 70 needed to keep the text\./);
 assert.match(wv,/Weakest points from the scan:.*No sources/);
 assert.match(wv,/After that: incoming links/);assert.doesNotMatch(weakHtml,/id="nrTextCheck"/,'no text proof when the text is meant to change');assert.doesNotMatch(wv,/The research found that this page already fits/);
 assert.match(weakHtml,/href="\/free-pre-write\?lang=nl&amp;slug=/);
 const na=visible(renderer()({no_rewrite:{verdict:'QUALITY_NOT_ASSESSED',keeps_text:false,target:T,quality:null,links:{status:'UNAVAILABLE'},text_checks:[]}}));
 assert.match(na,/No topic is missing, but the quality of the text could not be assessed\./);assert.match(na,/Run the ContentScore scan on this page: from 70\/100 the text can stay\./);
 assert.match(html,/emergency roof repair/);assert.match(html,/After a storm/);
 assert.match(html,/id="nrTextCheck"/);
 assert.doesNotMatch(html,/<a [^>]*href="https:\/\/(?!example\.com)/,'no links to other sites');
 const keep=renderer()({no_rewrite:{verdict:'KEEP_TEXT_NO_LINK_FOUND',first_action:'LEAVE_AND_MEASURE',keeps_text:true,target:T,
  links:{status:'OBSERVED',pages_considered:3,pages_read:3,pages_unavailable:0,candidates_found:3,already_linking:['https://example.com/a/','https://example.com/b/'],proposals:[]},text:null,text_checks:[]}});
 assert.match(visible(keep),/2 incoming links found in 3 pages read\. We tried to read 3 of the 3 known pages of this site\./);
 assert.doesNotMatch(visible(keep),/could not be read/);assert.match(visible(keep),/No new place for a link was found/);
 const exp=renderer()({no_rewrite:{verdict:'EXPAND_SAME_URL',first_action:'PREWRITE_EXPAND',keeps_text:false,target:T,prewrite_url:'/free-pre-write?lang=en&website=https%3A%2F%2Fexample.com%2F&slug=%2Froof-repair%2F',links:{status:'UNAVAILABLE'},text_checks:[]}});
 assert.match(exp,/href="\/free-pre-write\?lang=nl&amp;website=/,'Pre-Write opens in the language of this page');
 assert.equal(renderer()({}),'','nothing for older checks');
});

test('NL and ES translations exist for every sentence of the block',()=>{
 const rows=JSON.stringify(require('../src/growth-free/ui-texts.cjs'));
 for(const s of ['Improve without rewriting','Keep the text. Add incoming links from these {n} existing page(s).',
  '{n} incoming links found in {n} pages read.',
  'No new place for a link was found in the pages read.','Check that the text stayed the same','Text unchanged since the check',
  'Text changed since the check','The page needs a missing answer: plan the expansion of this same page in Free Pre-Write',
  'This search needs its own page: make a brief for a new page in Free Pre-Write','Undecided: not enough reliable evidence for a decision.',
  'Keep the text. Leave the page as it is and measure.','Incoming links could not be checked for this page.',
  'No incoming links found in {n} pages read.','We tried to read {n} of the {n} known pages of this site.','{n} could not be read.',
  'Link text contains these words of the search term:','Check that this link is live','Link live since','Link not found on the page yet',
  'ContentScore {n}/{n}. From {n} the text can stay.','Improve the core answers first: ContentScore {n}/{n}, below the {n} needed to keep the text.',
  'No topic is missing compared with the ranking pages, but the text itself scores too low. Make the core answers precise: which product or service, which property, which value and under which conditions.',
  'Weakest points from the scan:','After that: incoming links','No topic is missing, but the quality of the text could not be assessed.',
  'Run the ContentScore scan on this page: from {n}/{n} the text can stay.','Improve the core answers in Free Pre-Write'])
  assert.ok(rows.includes(JSON.stringify(s).slice(1,-1)),s);
 assert.ok(rows.includes('Verbeteren zonder herschrijven')&&rows.includes('Mejorar sin reescribir'));
});

test('Free Pre-Write takes the prefilled site, question and path from the link',()=>{
 const pw=fs.readFileSync(path.join(__dirname,'../src/free-prewrite.cjs'),'utf8');
 assert.match(pw,/function prefillOf\(query = \{\}\)/);
 const {prefillOf}=require('../src/free-prewrite.cjs');
 assert.deepEqual(prefillOf({website:'https://example.com/',keyword:'roof repair cost',slug:'/roof-repair/'}),{website:'https://example.com/',keyword:'roof repair cost',slug:'/roof-repair/'});
 assert.deepEqual(prefillOf({website:'javascript:alert(1)',keyword:'x'.repeat(400),slug:'nope'}),{website:'',keyword:'x'.repeat(300),slug:''});
});

const DB=process.env.GROWTH_E2E_DATABASE_URL||'';
const localDb=/^postgres(?:ql)?:\/\/[^@]+@(?:127\.0\.0\.1|localhost)(?::\d+)?\//.test(DB);
test('PostgreSQL: a real check stores the decision; the text check proves "unchanged", then "changed"',
 {skip:!localDb?'isolated PostgreSQL database not configured':false,timeout:60000},async t=>{
 const pg=require('pg'),express=require('express');
 const {registerFreeGrowth,freeGrowthConfig}=require('../src/growth-free/routes.cjs');
 const pool=new pg.Pool({connectionString:DB});t.after(()=>pool.end());
 const live={...site};
 const fetchLive=async url=>live[url]?{status:200,final_url:url,html:live[url],truncated:false}:{status:404,final_url:url,html:''};
 const a=express();a.use(express.json());
 registerFreeGrowth(a,pool,{config:{...freeGrowthConfig({GROWTH_FREE_ACCESS_KEYS:'nr-key-12345'}),perIp:50,daily:50,perEmail:50,adminKey:'synthetic-owner-admin-key-nr'},
  engine:async()=>({statusCode:200,report:{editorial_decision_gate:{decision:'NO_CHANGE',focus_query:'emergency roof repair'},search_discovery:{}}}),
  engineDeps:{fetchLive,contentScan:async u=>({url:u,score:82,quality:'good',scanned_at:new Date().toISOString(),recommendations:[]}),questionFetch:async()=>({ok:false,json:async()=>({})}),answerFetch:async()=>({ok:false,json:async()=>({})})}});
 const srv=a.listen(0);t.after(()=>srv.close());const base='http://127.0.0.1:'+srv.address().port;
 const r=await (await fetch(base+'/api/free-growth/admin/run',{method:'POST',headers:{'Content-Type':'application/json','x-admin-key':'synthetic-owner-admin-key-nr'},
  body:JSON.stringify({url:T,query:'emergency roof repair'})})).json();
 assert.ok(r.success,JSON.stringify(r));
 const q=new URL(r.result_url||r.url||'',base);const id=q.pathname.split('/').pop(),k=q.searchParams.get('k');
 let d;for(let i=0;i<60;i++){d=await (await fetch(base+'/api/free-growth/checks/'+id+'?k='+k)).json();if(d.status==='DONE'||d.status==='FAILED')break;await new Promise(res=>setTimeout(res,250))}
 assert.equal(d.status,'DONE',JSON.stringify(d).slice(0,300));
 const n=d.summary.no_rewrite;
 assert.equal(n.verdict,'KEEP_TEXT_ADD_LINKS');assert.equal(n.links.proposals[0].source,'https://example.com/storm-damage/');assert.match(n.text.sha256,/^[0-9a-f]{64}$/);
 assert.equal(n.quality.score,82);assert.equal(n.scan_result,undefined,'the raw scan is not in the summary');
 assert.equal(d.contentscore_history.length,1,'the deciding scan is the first GRAAF measurement');assert.equal(d.contentscore_history[0].score,82);
 const check=async()=>(await fetch(base+'/api/free-growth/checks/'+id+'/text-check?k='+k,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).json();
 const one=await check();assert.equal(one.success,true);assert.equal(one.check.unchanged,true);
 live[T]=live[T].replace('storm damage fast','hail damage fast');
 const two=await check();assert.equal(two.check.unchanged,false);
 assert.deepEqual(two.text_checks.map(c=>c.unchanged),[true,false],'every check is kept in order');
 const again=(await (await fetch(base+'/api/free-growth/checks/'+id+'?k='+k)).json()).summary.no_rewrite.text_checks;
 assert.equal(again.length,2,'stored with the result');
 const link=async()=>(await fetch(base+'/api/free-growth/checks/'+id+'/link-check?k='+k,{method:'POST',headers:{'Content-Type':'application/json'},body:'{"index":0}'})).json();
 const before=await link();assert.equal(before.live,false,'not placed yet');
 live['https://example.com/storm-damage/']=live['https://example.com/storm-damage/'].replace('emergency roof repair','<a href="'+T+'">emergency roof repair</a>');
 const after=await link();assert.equal(after.live,true);
 assert.deepEqual(after.link_checks.map(c=>[c.index,c.live]),[[0,false],[0,true]]);
 assert.equal((await (await fetch(base+'/api/free-growth/checks/'+id+'/link-check?k='+k,{method:'POST',headers:{'Content-Type':'application/json'},body:'{"index":9}'})).json()).success,false);
 await pool.query('DELETE FROM growth_free_checks WHERE public_id=$1',[id]);
});

test('rendered live-link history: the first successful check is the "live since" date',()=>{
 const html=renderer()({no_rewrite:{verdict:'KEEP_TEXT_ADD_LINKS',keeps_text:true,target:T,links:{status:'OBSERVED',pages_considered:1,pages_read:1,pages_unavailable:0,candidates_found:1,already_linking:[],
  proposals:[{source:'https://example.com/a/',anchor:'roof repair',paragraph:'x roof repair y',match_words:['roof','repair']},{source:'https://example.com/b/',anchor:'roof repair now',paragraph:'roof repair now',match_words:[]}]},
  link_checks:[{index:0,checked_at:'2026-12-01T00:00:00Z',live:false},{index:0,checked_at:'2026-12-03T00:00:00Z',live:true},{index:0,checked_at:'2026-12-04T00:00:00Z',live:false},{index:1,checked_at:'2026-12-02T00:00:00Z',live:false}],text_checks:[]}});
 const v=visible(html);
 assert.match(v,/Link live since 2026-12-03/);assert.match(v,/Link not found on the page yet 2026-12-02/);
});

test('link check: reads the chosen source page publicly, records live or not, keeps the first live date',async()=>{
 assert.match(routes,/app\.post\(apiPath\+'\/checks\/:id\/link-check'/);
 const r=await nr.linkLive({source:'https://example.com/already/',target:T,readHtml});
 assert.equal(r.live,true);
 const no=await nr.linkLive({source:'https://example.com/storm-damage/',target:T,readHtml});
 assert.equal(no.live,false);
 const err=await nr.linkLive({source:'https://example.com/broken/',target:T,readHtml});
 assert.equal(err.live,null,'an unreadable page is not "not live"');
 delete require.cache[require.resolve('../src/growth-free/store.cjs')];
 const store=require('../src/growth-free/store.cjs'),seen=[];
 await store.recordNoRewriteLinkCheck({query:async(sql,args)=>{seen.push([String(sql),args]);return {rows:[{checks:[]}]}}},4,{index:0,live:true});
 assert.match(seen[0][0],/jsonb_set\(summary,'\{no_rewrite,link_checks\}'/);
});
