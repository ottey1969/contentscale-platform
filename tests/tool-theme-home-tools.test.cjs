'use strict';
// Owner 2026-12-05: the free tools get one dark, animated look; the GSC Audit card linked to the WordPress home page
// instead of a contact option; a WP Connect card with contact was missing on the homepage tools grid (EN/NL/ES).
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');

test('the dark tool theme applies to every free tool page and nowhere else',()=>{
 const t=require('../src/tool-theme.cjs');
 for(const p of ['/free-growth','/free-growth/r/abc','/free-pre-write','/rank-tracker','/rank-tracker/x','/free-link-audit','/wp-connect','/gsc','/gsc/r/1'])assert.equal(t.shouldTheme(p),true,p);
 for(const p of ['/','/ceo','/quick-scan/abc','/audit-process/nl','/free-growthx','/api/free-growth','/gscx'])assert.equal(t.shouldTheme(p),false,p);
});

test('the theme adds the animated backdrop and styles once, inside head, without scripts',()=>{
 const t=require('../src/tool-theme.cjs');
 const html='<!doctype html><html><head><title>x</title></head><body class="a"><main><h1>Hi</h1></main></body></html>';
 const out=t.injectToolTheme(html);
 assert.match(out,/<style data-cs-tool-theme="1">[\s\S]*<\/style><\/head>/);
 assert.match(out,/<body class="a"><div class="cs-tt-bg" aria-hidden="true"><i><\/i><\/div><main>/);
 assert.equal(t.injectToolTheme(out),out,'idempotent');
 assert.doesNotMatch(t.CSS,/<script|javascript:|url\(/i,'pure CSS: tool pages forbid scripts and remote loads');
 assert.match(t.CSS,/prefers-reduced-motion:reduce/);
 assert.match(t.CSS,/@media print\{\.cs-tt-bg\{display:none/);
 assert.match(t.CSS,/@keyframes cs-tt-sheen/,'animated buttons');
 const bare='<html><body><p>x</p></body></html>';
 assert.match(t.injectToolTheme(bare),/<body><style data-cs-tool-theme="1">[\s\S]*<\/style><div class="cs-tt-bg"/);
 assert.equal(t.injectToolTheme('{"ok":true}'),'{"ok":true}');
});

test('index.js injects the theme in the shared HTML send hook',()=>{
 const src=fs.readFileSync(path.join(root,'src/index.js'),'utf8');
 assert.match(src,/_toolTheme\.shouldTheme\(req\.path\|\|''\)[^\n]*injectToolTheme\(body\)/);
});

for(const [file,lang] of [['public/index.html','en'],['public/nl/index.html','nl'],['public/es/index.html','es']]){
 test('homepage tools ('+lang+'): GSC Audit and WP Connect cards have a real contact button',()=>{
  const html=fs.readFileSync(path.join(root,file),'utf8');
  const sec=html.slice(html.indexOf('<section class="home-growth-tools"'),html.indexOf('</section>',html.indexOf('<section class="home-growth-tools"')));
  assert.ok(sec.length>100);
  assert.doesNotMatch(sec,/href="https:\/\/(?:nl\.|es\.)?contentscale\.site\/"/,'the WordPress home page is not a contact page');
  const cards=sec.split('<h3').slice(1);
  const gsc=cards.find(c=>/>GSC Audit</.test(c)),wp=cards.find(c=>/>WP Connect</.test(c));
  assert.ok(gsc,'GSC Audit card');assert.ok(wp,'WP Connect card');
  for(const c of [gsc,wp])assert.match(c,/href="https:\/\/wa\.me\/31628073996\?text=[^"]+"[^>]*target="_blank"[^>]*rel="noopener"/);
 });
}

test('rank tracker and pre-write start pages open with a localized hero (badge, lead, three benefits)',async()=>{
 const h=require('../src/tool-hero.cjs');
 for(const lang of ['en','nl','es']){
  const r=h.rankHero(lang,'LEAD <x>'),p=h.prewriteHero(lang);
  for(const html of [r,p]){
   assert.match(html,/^<div class="cs-hero"><p class="cs-hero-badge">/);
   assert.equal((html.match(/<li><svg /g)||[]).length,3);
   assert.doesNotMatch(html,/<script/i);
  }
  assert.match(r,/LEAD &lt;x&gt;/,'lead is escaped');
  assert.ok(r.includes(h.RANK[lang].badge)&&p.includes(h.PREWRITE[lang].badge));
 }
 assert.match(h.RANK.nl.badge,/Gratis/);assert.match(h.PREWRITE.es.lead,/Google/);
 const rank=fs.readFileSync(path.join(root,'src/rank-free/routes.cjs'),'utf8');
 assert.match(rank,/<h1>\$\{esc\(L\.title\)\}<\/h1>\$\{require\('\.\.\/tool-hero\.cjs'\)\.rankHero\(lang, L\.lead\)\}\n<form class="card" id="f">/);
 const pw=fs.readFileSync(path.join(root,'src/free-prewrite.cjs'),'utf8');
 assert.match(pw,/<h1>\$\{t\[0\]\}<\/h1>\$\{result \? "" : require\("\.\/tool-hero\.cjs"\)\.prewriteHero\(lang\)\}\$\{control\}/,'only on the start page, not on a report');
 assert.match(require('../src/tool-theme.cjs').CSS,/\.cs-hero-points/);
});

test('free link audit opens with the localized hero and its lead',()=>{
 const {page,TEXT}=require('../src/free-link-audit.cjs');
 const h=require('../src/tool-hero.cjs');
 for(const lang of ['en','nl','es']){
  const html=page(lang);
  assert.match(html,/<h1>[^<]+<\/h1>\n<div class="cs-hero"><p class="cs-hero-badge">/);
  assert.ok(html.includes(h.LINKAUDIT[lang].badge));
  assert.equal((html.split('<form id="fla-form"')[0].match(/<li><svg /g)||[]).length,3);
  assert.ok(html.includes(TEXT[lang].lead.replace(/'/g,'&#39;'))||html.includes(TEXT[lang].lead));
 }
 assert.match(require('../src/tool-theme.cjs').CSS,/#fla-form\)>button\{/);
});
