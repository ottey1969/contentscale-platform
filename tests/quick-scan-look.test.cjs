'use strict';
// Owner 2026-12-04 on the Quick Scan page: email is needed for the manual 5-AI check (Ottmar emails URL + report);
// Ottmar's photo at "speak with a specialist"; animated Page B card; same principle as the CEO pages with its own
// accent; the 20-Page Audit step described in full. Renders the real page functions with a fake row.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const src=fs.readFileSync(path.resolve(__dirname,'../src/index.js'),'utf8');
function grab(name){const i=src.indexOf('function '+name+'(');assert(i>0,'missing '+name);const ls=src.lastIndexOf('\n',i)+1;const ind=src.slice(ls,i).match(/^[ \t]*/)[0];const end=src.indexOf('\n'+ind+'}',src.indexOf('{',src.indexOf(')',i)));return src.slice(i,end+ind.length+2);}
const ci=src.indexOf('const _PQS_ENGINES');const engines=src.slice(ci,src.indexOf(';\n',ci)+1);
let code=engines+'\n';
for(const f of ['_sitemapAlertHtml','_audit20Features','_audit20FeaturesHtml','_pqsQuickScanLook','_pqsLang3','_pqsHtml','_pqsNormalizeAiEvidence','_pqsServerFunnel','_pqsGscTabV396','_pqsServerFunnelV394','_pqsManualEmailV395','_pqsCompleteBannerV420','_prospectFooterMarkup','_pqsPublicPageV393'])code+=grab(f)+'\n';
const ctx={CONTENTSCALE_BUILD_ID:'test',console:{warn(){},log(){}},JSON,String,Array,Object,Number,Math,Date,URL,isFinite,encodeURIComponent};
vm.runInNewContext(code+'\nglobalThis.page=(r,l)=>_pqsQuickScanLook(_pqsPublicPageV393(r,l),r,l);',ctx);
const row=(lang,extra)=>Object.assign({token:'a'.repeat(64),language:lang,domain:'example.com',url:'https://example.com/',ceo_report_page_url:'https://example.com/a/',ceo_report_url:'/report/x',_ceo_comparison:{score:84},ai_evidence:{},ai_checked:0},extra||{});

test('email is asked for the manual 5-AI check, in EN/NL/ES',()=>{
 assert.match(ctx.page(row('en'),'en'),/We need your email if you want us to check 5 AI systems and see whether you are recommended or cited\. Ottmar does this manually\. When it is done, you get an email with the URL and your report\./);
 assert.match(ctx.page(row('nl'),'nl'),/We hebben je e-mailadres nodig als je wilt dat we 5 AI-systemen controleren/);
 assert.match(ctx.page(row('es'),'es'),/Necesitamos tu correo si quieres que revisemos 5 sistemas de IA/);
 assert.doesNotMatch(ctx.page(row('en'),'en'),/No email notification is set/);
});
test('specialist card shows Ottmar\'s photo',()=>{
 assert.match(ctx.page(row('en'),'en'),/<section class="cs-prospect-specialist"[^>]*><img src="\/blog\/images\/ottmar-francisca\.jpg" alt="Ottmar Francisca"/);
});
test('animated hero and waiting Page B card; finished Page B is not animated',()=>{
 const html=ctx.page(row('en'),'en');
 assert.match(html,/<header class="top qsx-hero">[\s\S]*?<div class="qsx-art"><svg/);
 assert.match(html,/<article class="qsx-wait"><span>B<\/span>/);
 assert.match(html,/prefers-reduced-motion:reduce/);
 const done=ctx.page(row('en',{url:'https://example.com/b/',scan_completed_at:'2026-12-04',scan_result:{score:70,metrics:{}}}),'en');
 assert.doesNotMatch(done,/class="qsx-wait"/);
});
test('the 20-Page Audit step lists everything it includes',()=>{
 const html=ctx.page(row('nl'),'nl');
 assert.match(html,/<div class="csAuditIncl"><b>Wat de 20-Page Audit omvat<\/b>/);
 for(const t of ['Interne-linkaudit en een linkplan','Google Search Console (optioneel)','Pre-Write Brief en Growth voor nieuwe of bestaande pagina’s','5 AI-systemen'])assert.ok(html.includes(t),t);
});
test('the live route applies the look',()=>{
 assert.match(src,/html=_pqsQuickScanLook\(_pqsPublicPageV393\(row,language\),row,language\);/);
});

// Owner 2026-12-04: the CEO Report's sitemap finding also shows on the Quick Scan page.
test('Quick Scan shows the broken-sitemap card under the hero when the CEO run found one',()=>{
 const sel={discovery:{sitemap:{found:false,declared_broken:{url:'https://example.com/sitemap_index.xml',status:403}}}};
 for(const ps of [sel,JSON.stringify(sel)]){
  const html=ctx.page(row('nl',{page_selection:ps}),'nl');
  const h=html.indexOf('qsx-hero'),c=html.indexOf('data-sitemap-alert="1"');
  assert.ok(h>0&&c>h,'card after hero');
  assert.match(html,/Je sitemap laadt niet/);assert.match(html,/foutmelding \(HTTP 403\)/);
 }
 assert.doesNotMatch(ctx.page(row('nl'),'nl'),/data-sitemap-alert/);
});
// Owner 2026-12-04 (Quick Scan feedback): step 3 opens a popup with the audit contents; the 0/5 box goes; the step-3
// card asks about AI citations and sits above the specialist card; no tracking parameters in the page cards.
test('step 3 opens the 20-Page Audit popup; 0/5 box removed; AI-citation question; clean URLs',()=>{
 const done=r=>ctx.page(row('nl',Object.assign({url:'https://example.com/en/reit/?_gl=1*abc*_ga*XYZ',scan_completed_at:'2026-12-04',scan_result:{score:72,metrics:{}}},r||{})),'nl');
 const html=done();
 assert.doesNotMatch(html,/class="pqs391ai"/);
 assert.match(html,/<article class="[^"]*qsx-step3" role="button" tabindex="0" aria-haspopup="dialog" aria-controls="qsxAuditModal"/);
 assert.match(html,/<div class="qsx-modal" id="qsxAuditModal" role="dialog" aria-modal="true"[^>]*hidden><div class="qsx-modal-card"><div class="csAuditIncl"><b>Wat de 20-Page Audit omvat<\/b>/);
 const f=html.indexOf('id="pqs391Funnel"'),fEnd=html.indexOf('</section>',f);
 assert.ok(html.slice(f,fEnd).indexOf('csAuditIncl')<0,'no inline list in the funnel');
 assert.match(html,/<div class="pqs391next"><h3>Stap 3 · Ga verder dan twee pagina’s<\/h3>/,'step 3 keeps its original text (owner)');assert.doesNotMatch(html,/Wil je weten of je geciteerd wordt/);
 assert.match(html,/mn\.appendChild\(n\)/,'moved above the specialist card at load');
 assert.match(html,/<small>https:\/\/example\.com\/en\/reit\/<\/small>/);assert.doesNotMatch(html,/<small>[^<]*_gl=/);
 assert.match(ctx.page(row('es',{url:'https://e.com/b/',scan_completed_at:'x',scan_result:{score:1,metrics:{}}}),'es'),/<h3>Paso 3 · Continuar más allá de dos páginas<\/h3>/);
});
let chromium=null;try{({chromium}=require('playwright'))}catch{}
test('browser: popup opens and closes, AI-citation card ends up right above the specialist card',{skip:!chromium&&'playwright not installed'},async()=>{
 const html=ctx.page(row('en',{url:'https://example.com/b/',scan_completed_at:'2026-12-04',scan_result:{score:72,metrics:{}}}),'en');
 const b=await chromium.launch();const pg=await b.newPage();const errs=[];pg.on('pageerror',e=>errs.push(String(e)));
 await pg.route('http://qs.test/',r=>r.fulfill({contentType:'text/html',body:html}));await pg.route('**/*',r=>r.request().url()==='http://qs.test/'?r.fallback():r.abort());
 await pg.goto('http://qs.test/');
 assert.equal(await pg.evaluate(()=>{const n=document.querySelector('.qsx-cited');return !!n&&n.parentElement.tagName==='MAIN'&&n===document.querySelector('main').lastElementChild&&document.querySelector('main').nextElementSibling.matches('[data-cs-prospect-footer]')}),true);
 assert.equal(await pg.isVisible('#qsxAuditModal'),false);await pg.click('.qsx-step3');assert.equal(await pg.isVisible('#qsxAuditModal'),true);
 await pg.keyboard.press('Escape');assert.equal(await pg.isVisible('#qsxAuditModal'),false);
 await pg.focus('.qsx-step3');await pg.keyboard.press('Enter');assert.equal(await pg.isVisible('#qsxAuditModal'),true);await pg.click('.qsx-close');assert.equal(await pg.isVisible('#qsxAuditModal'),false);
 assert.deepEqual(errs,[]);await b.close();
});
