'use strict';
// One dark, animated look for the free tools (owner 2026-12-05: "mooier, professioneel, animatie … donkere background
// animatie voor knoppen"). Pure CSS — several tool pages forbid scripts in their Content-Security-Policy but allow inline
// styles. The page keeps its own cards and colours (reports stay readable); the theme adds the dark animated backdrop,
// light text outside the cards, glowing cards that rise in, and animated buttons. Screen only: printing stays as it was.
const TOOL_PATH=/^\/(?:free-growth|free-pre-write|rank-tracker|free-link-audit|wp-connect|gsc|owner)(?:\/|$)/i;
// Elements that draw their own (light or dark) surface: text inside them keeps the page's own colours.
const SURFACE=':is(#ownerGuide,form,section,.card,details,fieldset,.kpi,.readable,#progress,.steps>*,.journey-section,.growth-brief,.free-ai-input,table,.blk,.cards,[role=tabpanel],.not-passed,.err,dialog)';
const OUTSIDE=':not('+SURFACE+'):not('+SURFACE+' *)';
const TEXT=':is(h1,h2,h3,h4,p,li,label,small,summary,legend,dt,dd,strong,b,em,span,.lead,.muted,.note,.eyebrow,.kicker,footer)';
const CARD=':is(body,main,.wrap,.container,header+div)>:is(form,section,.card,details,.journey-section)';
const PRIMARY=':is(button[type=submit],input[type=submit],.btn.big,.btn.primary,button.primary,.growth-next-btn,.cta .btn,#intake>button,#reopen>button,#fla-form>button)';
const CSS=`@media screen{
html{background:#050816!important}
body{background:transparent!important;position:relative;min-height:100vh}
.cs-tt-bg{position:fixed;inset:0;z-index:-1;pointer-events:none;overflow:hidden;background:radial-gradient(1100px 620px at 8% -12%,#1e1b4b 0,transparent 62%),radial-gradient(900px 560px at 108% 8%,#0c3b5e 0,transparent 58%),linear-gradient(180deg,#050816 0,#0a1028 100%)}
.cs-tt-bg::before,.cs-tt-bg::after{content:"";position:absolute;width:58vmax;height:58vmax;border-radius:50%;filter:blur(90px);opacity:.33;animation:cs-tt-drift 26s ease-in-out infinite alternate}
.cs-tt-bg::before{background:#6d28d9;top:-22vmax;left:-16vmax}
.cs-tt-bg::after{background:#0891b2;bottom:-26vmax;right:-18vmax;animation-delay:-13s}
.cs-tt-bg i{position:absolute;inset:0;background-image:linear-gradient(rgba(148,163,184,.07) 1px,transparent 1px),linear-gradient(90deg,rgba(148,163,184,.07) 1px,transparent 1px);background-size:56px 56px;-webkit-mask-image:radial-gradient(ellipse at 50% 0,#000 0,transparent 72%);mask-image:radial-gradient(ellipse at 50% 0,#000 0,transparent 72%);animation:cs-tt-grid 30s linear infinite}
@keyframes cs-tt-drift{0%{transform:translate(0,0) scale(1)}100%{transform:translate(9vmax,6vmax) scale(1.18)}}
@keyframes cs-tt-grid{to{background-position:0 56px,56px 0}}
${TEXT}${OUTSIDE}{color:#dfe6ff!important}
:is(.lead,.muted,.note,small,footer,p)${OUTSIDE}{color:#aab6d3!important}
:is(.eyebrow,.kicker)${OUTSIDE}{color:#a5b4fc!important;letter-spacing:.08em}
a${OUTSIDE}:not(.btn):not(button){color:#a5b4fc!important}
a${OUTSIDE}:not(.btn):hover{color:#e0e7ff!important}
h1${OUTSIDE}{background:linear-gradient(90deg,#fff 0,#c7d2fe 35%,#67e8f9 65%,#fff 100%);background-size:300% 100%;-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;animation:cs-tt-shine 9s ease-in-out infinite}
@keyframes cs-tt-shine{0%,100%{background-position:0 0}50%{background-position:100% 0}}
header:not(${SURFACE} *){background:rgba(8,12,30,.62)!important;border-color:rgba(148,163,184,.16)!important;-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px)}
header:not(${SURFACE} *) :is(a,button,[role=tab]){color:#c7d2fe!important}
header:not(${SURFACE} *) .brand{color:#fff!important}
:is(button,.btn).ghost${OUTSIDE}{color:#e0e7ff!important;border-color:rgba(165,180,252,.5)!important;background-color:rgba(99,102,241,.12)!important}
header:not(${SURFACE} *) :is([aria-selected=true],[aria-current],.active){color:#fff!important}
${CARD}{box-shadow:0 24px 70px -28px rgba(0,0,0,.75),0 0 0 1px rgba(165,180,252,.14)!important;animation:cs-tt-rise .6s cubic-bezier(.2,.7,.2,1) both}
${CARD}:nth-child(2){animation-delay:.06s}${CARD}:nth-child(3){animation-delay:.12s}${CARD}:nth-child(n+4){animation-delay:.18s}
@keyframes cs-tt-rise{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
:is(button,.btn,input[type=submit]):not(:disabled){transition:transform .16s ease,box-shadow .25s ease,filter .25s ease}
:is(button,.btn,input[type=submit]):not(:disabled):hover{transform:translateY(-2px);box-shadow:0 10px 28px -8px rgba(99,102,241,.65),0 0 0 3px rgba(129,140,248,.22);filter:brightness(1.07)}
:is(button,.btn,input[type=submit]):not(:disabled):active{transform:translateY(0) scale(.97);box-shadow:none}
:is(button,.btn,input[type=submit]):focus-visible{outline:2px solid #a5b4fc;outline-offset:3px}
${PRIMARY}:not(:disabled){background-image:linear-gradient(110deg,transparent 0,transparent 38%,rgba(255,255,255,.34) 50%,transparent 62%,transparent 100%)!important;background-size:250% 100%!important;background-repeat:no-repeat!important;animation:cs-tt-sheen 3.6s ease-in-out infinite}
.cs-hero{margin:6px 0 22px;animation:cs-tt-rise .6s cubic-bezier(.2,.7,.2,1) both}
.cs-hero p.cs-hero-badge{display:inline-flex;align-items:center;gap:8px;margin:0 0 12px;padding:6px 14px;border-radius:999px;border:1px solid rgba(165,180,252,.35);background:rgba(99,102,241,.16);color:#e0e7ff!important;font-size:13px;font-weight:700;letter-spacing:.02em}
.cs-hero-badge span{width:8px;height:8px;border-radius:50%;background:#34d399;box-shadow:0 0 0 0 rgba(52,211,153,.6);animation:cs-tt-ping 2s ease-out infinite}
@keyframes cs-tt-ping{0%{box-shadow:0 0 0 0 rgba(52,211,153,.6)}80%,100%{box-shadow:0 0 0 10px rgba(52,211,153,0)}}
.cs-hero p.cs-hero-lead{margin:0 0 18px;font-size:1.08rem;line-height:1.65;color:#c3cdea!important;max-width:62ch}
.cs-hero-points{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px}
.cs-hero-points li{display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:14px;border:1px solid rgba(165,180,252,.18);background:rgba(15,23,42,.55);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);color:#e5eaff!important;font-size:14.5px;font-weight:600;line-height:1.35;transition:transform .2s ease,border-color .2s ease}
.cs-hero-points li:hover{transform:translateY(-2px);border-color:rgba(165,180,252,.45)}
.cs-hero-points li span{color:#e5eaff!important}
.cs-hero-points svg{flex:none;box-sizing:border-box;width:40px;height:40px;padding:9px;border-radius:10px;color:#fff;background:linear-gradient(135deg,#7c3aed,#0891b2);box-shadow:0 6px 18px -6px rgba(124,58,237,.7)}
:is(#intake,#reopen,#f,#fla-form)>button{font-size:16px!important;font-weight:700!important;padding:13px 26px!important;border-radius:12px!important;min-height:48px;background-color:#4f46e5!important;color:#fff!important;border:0!important;margin-top:8px}
@keyframes cs-tt-sheen{0%{background-position:160% 0}55%,100%{background-position:-60% 0}}
}
@media screen and (prefers-reduced-motion:reduce){.cs-hero,.cs-hero-badge span,.cs-tt-bg::before,.cs-tt-bg::after,.cs-tt-bg i,h1,${CARD},${PRIMARY}{animation:none!important}:is(button,.btn,input[type=submit]):hover{transform:none!important}}
@media print{.cs-tt-bg{display:none!important}}`;
const STYLE_TAG='<style data-cs-tool-theme="1">'+CSS+'</style>';
const BG_TAG='<div class="cs-tt-bg" aria-hidden="true"><i></i></div>';
function shouldTheme(path){return TOOL_PATH.test(String(path||''))}
function injectToolTheme(body){
 if(typeof body!=='string'||body.includes('data-cs-tool-theme="1"'))return body;
 const open=/<body\b[^>]*>/i.exec(body);
 if(!open)return body;
 let out=body.slice(0,open.index+open[0].length)+BG_TAG+body.slice(open.index+open[0].length);
 const head=out.search(/<\/head>/i);
 return head>=0&&head<open.index?out.slice(0,head)+STYLE_TAG+out.slice(head):out.replace(BG_TAG,STYLE_TAG+BG_TAG);
}
module.exports={TOOL_PATH,shouldTheme,injectToolTheme,CSS};
