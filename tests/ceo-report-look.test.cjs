'use strict';
// Owner 2026-12-04: "pagina twee is nog oud" — the CEO Report gets the new look. Presentation only.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const src=fs.readFileSync(path.resolve(__dirname,'../src/index.js'),'utf8');
const a=src.indexOf('function _opportunityHtmlEscape('),b=src.indexOf('               // Owner 2026-12-04: "pagina twee is nog oud"'),c=src.indexOf('               function _renderOpportunityReportHtml(',b);
assert(a>0&&b>a&&c>b,'CEO report look moved');
const esc=src.slice(a,src.indexOf('\n               }',a))+'\n}';
const ctx={String,Array,Object,Number,Math,isFinite};const sa=src.indexOf('function _sitemapAlertHtml('),sb=src.indexOf('\n}\n',sa)+3;
vm.runInNewContext(esc+'\n'+src.slice(sa,sb)+'\n'+src.slice(b,c)+'\nglobalThis.look=_ceoReportLook;',ctx);
const base='<html><head></head><body><main><section class="hero"><div class="muted">ContentScale · first_contact_opportunity</div><h1>X</h1><div class="muted">u · Generated 2026-12-04T02:05:24.318Z</div></section>'
 +'<section class="box"><h2>Executive Opportunity Summary</h2><div class="grid">g</div></section><section class="box"><h2>Why This Page Was Selected</h2><p>w</p><div class="signal"><b>Why it matters</b><span>m</span></div></section>'
 +'<section class="box"><h2>Page Analysis</h2><table></table></section><section class="box"><h2>Priority Opportunities</h2><div class="opp"><div><b>Strengthen Real-World Proof</b></div></div></section>'
 +'<details class="graaf-page" open><summary><span class="graaf-count">7 validated recommendations</span></summary></details><section class="box"><h2>Evidence & Limitations</h2><p>e</p></section></main></body></html>';
const report=(lang,origin='ceo_public')=>({origin,report_language:lang,generated_at:'2026-12-04T02:05:24.318Z',company:{name:'Example Roofing'},summary:{pages_discovered:82},
 graaf:{page_recommendations:[{content_score:54}]},page_selection:{selected:{url:'https://x.example/gutters/'},candidates:[{url:'https://x.example/gutters/',issues:['no_schema']},{url:'https://x.example/roof/',issues:['no_schema','long_title']},{url:'https://x.example/',issues:[],content_score:95}]}});

test('CEO report: new hero with score ring and real numbers, duplicates removed, evidence folded',()=>{
 const out=ctx.look(base,report('nl'));
 assert.match(out,/class="csx-hero"/);assert.doesNotMatch(out,/first_contact_opportunity|T02:05:24/);
 assert.match(out,/Gescande pagina/);assert.match(out,/Deze pagina laat veel liggen\./);
 assert.match(out,/data-count="54"/);assert.match(out,/data-count="7"[^>]*>7<\/b><span>verbeterpunten op deze pagina/);
 assert.match(out,/data-count="2"[^>]*>2<\/b><span>andere pagina’s gecontroleerd/);assert.match(out,/data-count="2"[^>]*>2<\/b><span>verbeterpunten op die pagina’s/);
 assert.doesNotMatch(out,/Executive Opportunity Summary|<h2>Page Analysis|<h2>Priority Opportunities|Why it matters/);
 assert.match(out,/<details class="box csx-more"><summary>Bewijs &amp; beperkingen<\/summary><p>e<\/p><\/details>/);
 assert.match(out,/prefers-reduced-motion:reduce/);
});
test('Priority Opportunities is removed even when it has items (owner: "image 1 kan eruit")',()=>{
 assert.doesNotMatch(ctx.look(base,report('en')),/Priority Opportunities|Strengthen Real-World Proof/);
});
test('non-CEO reports are untouched; EN/ES copy',()=>{
 assert.equal(ctx.look(base,report('en','standalone')),base);
 assert.match(ctx.look(base,report('en')),/This page leaves a lot on the table\./);
 assert.match(ctx.look(base,report('es')),/Página analizada/);
});
test('the report route applies the look',()=>{
 assert.match(src,/_opportunityClarifyAiVerification\(_ceoReportLook\(_renderOpportunityReportHtml\(report\),report\),report\)/);
});
// Owner 2026-12-04: step 2 = you choose your own page; step 3 = what the 20-Page Audit includes (one shared list).
test('journey card describes the 20-Page Audit in EN/NL/ES from the shared list',()=>{
 const a=src.indexOf('function _opportunityClarifyAiVerification('),b=src.indexOf('function _opportunityInjectAiTeaser(',a);
 const fn=src.slice(a,b);
 for(const t of ['you choose your own page','je kiest zelf je pagina','eliges tu propia página'])assert.ok(fn.includes(t),t);
 assert.match(fn,/<\/article><\/div>'\+_audit20FeaturesHtml\(lang\)\+'/);
 const f0=src.indexOf('function _audit20Features('),f1=src.indexOf('function _pqsServerFunnel(',f0);
 const c={String};vm.runInNewContext(src.slice(f0,f1)+';globalThis.h=_audit20FeaturesHtml;',c);
 assert.match(c.h('en'),/Internal link audit and a linking plan/);assert.match(c.h('en'),/The chance to get cited in 5 AI systems/);
 assert.match(c.h('nl'),/Google Search Console \(optioneel\)/);assert.match(c.h('es'),/Pre-Write Brief y Growth para páginas nuevas o existentes/);
});

// Owner 2026-12-04: "deze 1 kaart naar beneden" and the broken-sitemap finding in the report.
test('selection card sits right after the GRAAF scan; a broken declared sitemap gets an alert card',()=>{
 const html='<html><head></head><body><section class="hero">h</section><section class="box"><h2>Why This Page Was Selected</h2><p>w</p></section><section class="box graaf-full"><h2>Validated GRAAF ContentScore Scan</h2><details class="graaf-page"><summary><span class="graaf-count">2 validated recommendations</span></summary></details></section><section class="box" id="csSiteFindings"><h2>F</h2></section></body></html>';
 const r=report('nl');r.page_selection.discovery={sitemap:{found:false,declared_broken:{url:'https://x.example/sitemap_index.xml',status:404}}};
 const out=ctx.look(html,r);
 const g=out.indexOf('graaf-full'),w=out.indexOf('Why This Page Was Selected'),f=out.indexOf('csSiteFindings');
 assert.ok(g>0&&w>g&&f>w,'order: GRAAF, selection, findings');
 assert.match(out,/<section class="box csx-alert" data-sitemap-alert="1"[^>]*><h2[^>]*>⚠️ Je sitemap laadt niet<\/h2><p[^>]*>Je robots\.txt verwijst naar <code[^>]*>https:\/\/x\.example\/sitemap_index\.xml<\/code>, maar die sitemap bestaat niet \(HTTP 404\)/);
 const r2=report('en');r2.page_selection.discovery={sitemap:{found:false,declared_broken:{url:'https://x.example/s.xml',status:403}}};
 assert.match(ctx.look(html,r2),/gave us an error \(HTTP 403\)/);
 assert.doesNotMatch(ctx.look(html,report("en")),/class="box csx-alert"/);
});
