'use strict';
// Free public Growth check, separate from the Tracker: own pages, own API, own
// tables, own settings (GROWTH_FREE_* environment variables). It can be mounted
// in the main app or run on its own domain with server.cjs.
const crypto=require('node:crypto');
const path=require('node:path');
const DEFAULT_AUTHOR_IMAGE='/blog/images/ottmar-francisca.jpg';
const store=require('./store.cjs');
const {runFreeGrowthResearch,validatePublicUrl,engineVersion}=require('./engine.cjs');
const {groundedGeminiAnswer}=require('./auto-ai-answers.cjs');
const {validCountries,validLanguage,PREWRITE_REGIONS,PREWRITE_LANGUAGES}=require('../growth-search-locale.cjs');
const {statesIn,US:US_STATES}=require('../growth-serp-quality.cjs');
const {summarizeFreeGrowth,BLOCKER_TEXT,searchDiagnostics}=require('./summary.cjs');
const ai=require('./ai-answers.cjs');
const aiGap=require('./ai-gap.cjs');
const contacts=require('./contacts.cjs');
const {FORM_TEXTS,FORM_LANGS,formLang}=require('./form-texts.cjs');
const {translateError}=require('./error-texts.cjs');
const weeklyLimit=require('../free-weekly-limit.cjs');
const {ownerSessionValid}=require('../owner-session.cjs');
const {readSearchLocation,locationError}=require('./search-location.cjs');
const uiTexts=require('./ui-texts.cjs');
const {buildContentPriorities}=require('./content-priorities.cjs');
const completeBriefMod=require('./complete-brief.cjs');
const schemaHelp=require('./schema-help.cjs');
// Tips by e-mail (owner 2026-11-12): on by default, announced at sign-up, with "Don't send me tips" to opt out
// (soft opt-in). Older forms still send marketing_consent (ticked = yes).
const tipsOf=b=>b&&b.no_tips!==undefined?b.no_tips!==true:!!(b&&b.marketing_consent===true);
const {writeForSelection,planBatch,pageFingerprint,headingsStillPresent,headingsMessage,explainWriterFailure,MAX_ITEMS:MAX_WRITE_ITEMS}=require('../growth-selected-writing.cjs');
const {mergeWritten,viewOf}=require('./written.cjs');
const {generateGrowthEditorDraft,sourceFacts,styleIssues}=require('../growth-source-grounded-editor.cjs');
const styleFix=require('../growth-style-fix.cjs');
const {fetchPublicGrowthHtml}=require('../growth-public-html-reader.cjs');
const {ownerGuide}=require('./owner-guide.cjs');
const {buildNoRewrite,textFingerprint,pageKey:noRewriteKey,linkLive:noRewriteLinkLive}=require('./no-rewrite.cjs');
const gscExport=require('./gsc-export.cjs');
const {importSitemap}=require('./sitemap-import.cjs');
const {trackerSitemapFallback}=require('../tracker-growth-automatic-routes.cjs');
const cmsPackage=require('./cms-package.cjs');
const {resolveFreeCmsLink,verifyFreeCmsSuggestions}=require('./internal-links.cjs');
const reminders=require('./reminders.cjs');
const topicLang=require('./topic-lang.cjs');
const {discoverCustomerQuestions,aiQuestionForTerm}=require('../growth-customer-questions.cjs');
const {filterTreated,questionKey}=require('./treated-questions.cjs');

const int=(v,d)=>{const n=Number.parseInt(v,10);return Number.isFinite(n)&&n>=0?n:d};
// Access keys decide where the free check may be used. GROWTH_FREE_ACCESS_KEYS is
// either "key1,key2" or JSON: [{"key":"...","label":"partner-site","origins":["https://site.com"],
// "daily":20,"per_email":3,"brand":"...","contact_url":"https://...","service_text":"..."}].
// Keys are public identifiers (they appear in the link); limits and allowed sites are the protection.
function parseAccessKeys(raw,defaults){
 const text=String(raw||'').trim();
 if(!text)return [];
 let list;
 if(text.startsWith('[')){
  try{list=JSON.parse(text)}catch{console.warn('[free-growth] GROWTH_FREE_ACCESS_KEYS is not valid JSON; no keys active');return []}
 }else list=text.split(',').map(key=>({key:key.trim()}));
 if(!Array.isArray(list))return [];
 return list.filter(x=>x&&/^[A-Za-z0-9_-]{8,80}$/.test(String(x.key||''))).map(x=>{
  const origins=(Array.isArray(x.origins)?x.origins:x.origins?String(x.origins).split(/[\s,]+/):[]).map(o=>{
   try{const u=new URL(o);return u.protocol==='https:'||u.hostname==='localhost'?u.origin:null}catch{return null}
  }).filter(Boolean);
  // hosts: domains where this key applies without ?key= in the link (e.g. your own site).
  const hosts=(Array.isArray(x.hosts)?x.hosts:x.hosts?String(x.hosts).split(/[\s,]+/):[])
   .map(h=>String(h).trim().toLowerCase().replace(/^https?:\/\//,'').replace(/[/:].*$/,'').replace(/^www\./,'')).filter(h=>/^[a-z0-9.-]+\.[a-z]{2,}$/.test(h));
  return {key:String(x.key),label:clean(x.label,60)||String(x.key).slice(0,6),origins,hosts,
   daily:int(x.daily,defaults.daily),perEmail:int(x.per_email,defaults.perEmail),
   brand:x.brand?clean(x.brand,80):defaults.brand,
   contactUrl:/^https:\/\//.test(x.contact_url||'')?x.contact_url:defaults.contactUrl,
   serviceText:x.service_text?clean(x.service_text,600):defaults.serviceText,
   // A key with its own brand never shows the owner's photo or name unless it brings its own.
   authorName:x.author_name?clean(x.author_name,80):x.brand?'':defaults.authorName,
   authorImage:/^https:\/\//.test(x.author_image||'')?x.author_image:x.brand?'':defaults.authorImage};
 });
}
function freeGrowthConfig(env=process.env){
 const base=freeGrowthDefaults(env);
 return {...base,accessKeys:parseAccessKeys(env.GROWTH_FREE_ACCESS_KEYS,base)};
}
function freeGrowthDefaults(env){
 return {
  enabled:env.GROWTH_FREE_ENABLED!=='false',
  // Disabled until dedicated subscription authorization and revocation tests are verified.
  reminderCalendarEnabled:env.GROWTH_FREE_CALENDAR_ENABLED==='true',
  // Enable only after the WordPress application form is live and mail tested.
  // Existing result links continue to work; new check creation needs owner access or an invite.
  approvalRequired:env.GROWTH_FREE_APPROVAL_REQUIRED==='true',
  brand:env.GROWTH_FREE_BRAND||'ContentScale',
  // Owner 2026-11-20: the paid card says "I", so it shows who that is.
  authorName:env.GROWTH_FREE_AUTHOR_NAME||'Ottmar J.G. Francisca',
  authorImage:/^https:\/\//.test(env.GROWTH_FREE_AUTHOR_IMAGE||'')?env.GROWTH_FREE_AUTHOR_IMAGE:DEFAULT_AUTHOR_IMAGE,
  perEmail:int(env.GROWTH_FREE_PER_EMAIL_PER_DAY,3),
  perIp:int(env.GROWTH_FREE_PER_IP_PER_DAY,3),
  // Owner 2026-11-28: free checks per person per week (same e-mail, browser or IP); 0 = off. The owner is not limited.
  perWeek:weeklyLimit.perWeek('FREE_GROWTH',env),
  daily:int(env.GROWTH_FREE_DAILY_LIMIT,50),
  concurrency:Math.max(1,int(env.GROWTH_FREE_CONCURRENCY,2)),
  // Admin needs a long secret; a short one keeps the admin switched off.
  adminKey:String(env.GROWTH_FREE_ADMIN_KEY||'').length>=16?String(env.GROWTH_FREE_ADMIN_KEY):'',
  ipSalt:env.GROWTH_FREE_IP_SALT||env.SESSION_SECRET||'growth-free-check',
  contactUrl:/^https:\/\//.test(env.GROWTH_FREE_CONTACT_URL||'')?env.GROWTH_FREE_CONTACT_URL:'',
  privacyUrl:/^https?:\/\//.test(env.GROWTH_FREE_PRIVACY_URL||'')?env.GROWTH_FREE_PRIVACY_URL:'',
  hireWebhook:/^https:\/\//.test(env.GROWTH_FREE_HIRE_WEBHOOK_URL||'')?env.GROWTH_FREE_HIRE_WEBHOOK_URL:'',
  // Writing concepts for a selection costs an AI call: off | admin (only you) | invited (you + invited people) | all.
  // Default all (owner 2026-11-07: "in Free Growth AI must fill in what is needed"); limited per check by writeLimit.
  writing:['off','admin','invited','all'].includes(String(env.GROWTH_FREE_WRITING||'').toLowerCase())?String(env.GROWTH_FREE_WRITING).toLowerCase():'all',
  writeLimit:Math.max(1,int(env.GROWTH_FREE_WRITES_PER_CHECK,3)),
  writesPerDay:Math.max(0,int(env.GROWTH_FREE_WRITES_PER_DAY,40)),
  serviceText:env.GROWTH_FREE_SERVICE_TEXT||'What: I write the missing sections in your voice and check every fact with you.\nWhy: your page answers what Google and AI look for; after 28 days I measure the result.'
 };
}

// Values embedded in <script>: JSON with '<' escaped, so no value can close the script tag.
const js=x=>JSON.stringify(x).replace(/</g,'\\u003c');
const safeToken=x=>/^[A-Za-z0-9_-]{1,60}$/.test(String(x||''))?String(x):'';
const esc=x=>String(x==null?'':x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const EMAIL=/^[^\s@<>()[\]\\,;:"]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i;
// One to five addresses, separated by commas, semicolons or spaces; the first counts for the daily limits.
function readEmails(raw){
 const list=[...new Set(String(raw==null?'':raw).toLowerCase().split(/[\s,;]+/).map(x=>x.trim()).filter(Boolean))];
 if(!list.length||list.some(x=>x.length>200||!EMAIL.test(x)))return {error:'Enter a valid email address (up to 5, separated by commas)'};
 if(list.length>5)return {error:'Enter at most 5 email addresses'};
 return {email:list[0],emails:list};
}
const clean=(x,n)=>String(x==null?'':x).replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,n);

function page(title,body,cfg){
 return `<!doctype html><html lang="${esc(cfg&&cfg.htmlLang||'en')}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><link rel="icon" href="data:,"><meta name="robots" content="${cfg?.indexable===true?'index,follow':'noindex'}">${cfg?.metaDescription?'<meta name="description" content="'+esc(cfg.metaDescription)+'">':''}<style>
:root{--bg:#f6f8fc;--card:#fff;--ink:#172337;--muted:#5b6b82;--line:#d9e0eb;--accent:#2563eb;--accent-ink:#fff;--done:#15803d;--blocked:#b42318;--pending:#64748b;--warn:#fff7ed;--warn-line:#fed7aa}
@media (prefers-color-scheme:dark){:root{--bg:#0f1622;--card:#172131;--ink:#e6edf7;--muted:#9fb0c7;--line:#2a374b;--accent:#60a5fa;--accent-ink:#0b1220;--done:#4ade80;--blocked:#fb7185;--pending:#9fb0c7;--warn:#2a2116;--warn-line:#6b4a1f}}
.growth-priorities{border-left:4px solid #15803d}.journey-head{display:flex;align-items:center;gap:12px;padding:18px 16px;border-bottom:1px solid var(--line);background:var(--bg)}.journey-head strong{display:block;font-size:17px}.journey-head small{display:block;color:var(--muted);font-weight:400}.journey-static{border:2px solid #2563eb}.growth-brief-jump{margin:0 0 14px}.growth-brief-jump a{font-weight:700;text-decoration:none}.card.hire-prominent{border:2px solid #2563eb;border-left-width:8px;box-shadow:0 8px 24px rgba(37,99,235,.22)}.card.hire-prominent .kicker{color:#2563eb;font-weight:800;letter-spacing:.04em}.card.hire-prominent h2{font-size:1.5em;margin-bottom:2px}.hire-who{display:flex;gap:14px;align-items:center}.hire-who img{width:64px;height:64px;border-radius:50%;object-fit:cover;border:2px solid #2563eb;flex-shrink:0}.hire-name{margin:0;color:var(--muted);font-size:14px}.prio-list{padding-left:22px;margin:10px 0}.prio-item{margin:0 0 14px;padding:12px 14px;border:1px solid var(--line);border-radius:12px;background:var(--bg)}.prio-item p{margin:6px 0}.prio-head{display:flex;flex-wrap:wrap;gap:6px 8px;align-items:baseline}.prio-tier,.prio-action{font-size:12px;font-weight:700;border-radius:999px;padding:2px 9px;background:var(--card);border:1px solid var(--line)}.prio-most_important .prio-tier{background:#dcfce7;color:#14532d;border-color:#86efac}.prio-important .prio-tier{background:#dbeafe;color:#1e3a8a;border-color:#93c5fd}.prio-fact{color:var(--blocked)}.prio-item details>summary{cursor:pointer;font-size:14px;color:var(--muted)}
.growth-brief{border:1px solid var(--line);border-left:4px solid #2563eb;background:var(--card);border-radius:16px;padding:22px;margin:16px 0;box-shadow:0 12px 35px rgba(15,23,42,.07)}.growth-brief-head{display:grid;gap:8px}.growth-brief-head>p{max-width:75ch}.growth-brief-head button{min-height:42px}.growth-brief-item{border:1px solid var(--line);background:var(--bg);border-radius:12px;padding:16px;margin:12px 0}.growth-brief-item h3{margin:0 0 10px}.growth-brief-body>h3{font-size:17px;margin-top:18px}.growth-brief-body details.research-details{border-radius:10px;padding:10px;margin-top:10px}@media(max-width:620px){.growth-brief{padding:14px}.growth-brief-head h2{font-size:20px}.growth-brief-head button{width:100%;margin:4px 0}}
.growth-brief-head>small{font-weight:700;letter-spacing:.06em;color:var(--muted)}.growth-brief-head h2{margin:.45em 0;font-size:22px}.growth-brief-head p{margin:.45em 0}.growth-brief-meta{font-size:13px;color:var(--muted)}.growth-brief details>summary{cursor:pointer}.growth-brief #growthBriefDetails{border-top:1px solid var(--line);margin-top:14px;padding-top:12px}.growth-brief-body{padding:12px 2px}.growth-brief-item{border-top:1px solid var(--line);padding:8px 0}.growth-brief-item p{margin:6px 0}.growth-brief-body h3{margin:12px 0 3px}.growth-ai-prominent>summary{font-weight:700;color:#1e40af;cursor:pointer}.growth-ai-prominent:not([open]){padding:14px 20px}.growth-ai-prominent:not([open])>summary small{font-weight:400}\n*{box-sizing:border-box}body{font:16px/1.55 system-ui,-apple-system,Segoe UI,sans-serif;background:var(--bg);color:var(--ink);margin:0}
main{max-width:860px;margin:0 auto;padding:24px 16px 60px}h1{font-size:30px;line-height:1.2;margin:.4em 0}h2{font-size:21px;margin:1.6em 0 .5em}
#out{overflow-wrap:anywhere}.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:20px;margin:16px 0}.lead{font-size:18px;color:var(--muted)}
.wp-connect-open{margin:10px 0}
label{display:block;margin:12px 0 4px;font-weight:600}input,textarea{width:100%;padding:11px;border:1px solid var(--line);border-radius:8px;font:inherit;background:var(--bg);color:var(--ink)}
.free-simple-start{border:2px solid #2563eb}.free-simple-start #freePrimaryRun:disabled{background:#cbd5e1;color:#475569;opacity:1;cursor:not-allowed}.free-simple-locale{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:0 16px}.free-simple-optional{margin:18px 0;padding:12px 14px;border:1px solid var(--line);border-radius:10px}.free-simple-optional summary{cursor:pointer}.free-simple-optional summary small{display:inline-block;margin-left:6px}.free-sitemap-actions{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:8px 0}.free-sitemap-actions button{width:auto}.check{display:flex;gap:8px;align-items:flex-start;font-weight:400}.check input{width:auto;margin-top:5px}
button,.btn{display:inline-block;background:var(--accent);color:var(--accent-ink);border:0;border-radius:9px;padding:12px 18px;font:inherit;font-weight:700;cursor:pointer;text-decoration:none}
#pkgLinkWrap[hidden]{display:none!important}button:disabled{opacity:.65;cursor:not-allowed}.cms-action-unavailable,.cms-action-unavailable:disabled{background:var(--bg)!important;border:1px solid var(--line)!important;color:var(--muted)!important;opacity:1!important;box-shadow:none!important;cursor:not-allowed!important;animation:none!important}.cms-action-ready{background:var(--accent)!important;border:1px solid var(--accent)!important;color:var(--accent-ink)!important}.cms-action-complete,.cms-action-complete:disabled{background:var(--done)!important;border:1px solid var(--done)!important;color:#fff!important;opacity:1!important;box-shadow:none!important;cursor:default!important}.cms-status{display:block;margin-top:8px;font-size:13px;color:var(--muted)}.cms-status.done{color:var(--done)}.cms-button-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}@media(prefers-reduced-motion:reduce){.cms-action-complete{animation:none!important}}button:focus-visible{outline:3px solid var(--accent);outline-offset:3px}.free-research-steps{list-style:none;padding:0;margin:18px 0 8px;display:grid;gap:11px}.free-research-steps li{display:flex;gap:11px;align-items:center;color:var(--muted);font-size:14px}.free-research-steps li.active{color:var(--ink);font-weight:750}.free-research-steps li.complete{color:var(--done)}.free-step-dot{display:inline-flex;align-items:center;justify-content:center;width:23px;height:23px;border-radius:50%;border:1px solid currentColor;flex:0 0 23px}.free-research-steps li.active .free-step-dot{animation:freeResearchPulse 1.5s ease-in-out infinite}@keyframes freeResearchPulse{50%{box-shadow:0 0 0 5px rgba(37,99,235,.14)}}@media(prefers-reduced-motion:reduce){.free-research-steps li.active .free-step-dot{animation:none!important}}.research-progress{height:5px;border-radius:99px;background:var(--line);overflow:hidden;margin:12px 0}.research-progress::after{content:'';display:block;width:35%;height:100%;background:var(--accent);border-radius:99px;animation:freeResearch 1.6s ease-in-out infinite alternate}@keyframes freeResearch{from{transform:translateX(-90%)}to{transform:translateX(280%)}}@media(prefers-reduced-motion:reduce){.research-progress::after{animation:none;width:100%}}.is-saving{pointer-events:none}.is-saving::after{content:'';display:inline-block;width:12px;height:12px;margin-left:8px;border:2px solid currentColor;border-top-color:transparent;border-radius:50%;animation:freeSpin .8s linear infinite}.action-done{background:var(--done)!important;color:#fff!important;animation:freeDone .35s ease-out}.action-failed{background:var(--blocked)!important;color:#fff!important;animation:freeAlert .25s ease-out}@media(prefers-reduced-motion:reduce){.is-saving::after{animation:none;border-top-color:currentColor}}button{transition:background-color .18s ease,transform .18s ease,box-shadow .18s ease}button:not(:disabled):active{transform:scale(.98)}.is-working{position:relative;pointer-events:none}.is-working::before{content:'';display:inline-block;vertical-align:-2px;width:13px;height:13px;margin-right:9px;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;animation:freeSpin .8s linear infinite}.step-chip.done{animation:freeDone .35s ease-out}.step-chip.blocked{animation:freeAlert .25s ease-out}.action-green{animation:freeDone .35s ease-out}.action-red{animation:freeAlert .25s ease-out}@keyframes freeSpin{to{transform:rotate(360deg)}}@keyframes freeDone{0%{transform:translateY(3px);opacity:.7}100%{transform:translateY(0);opacity:1}}@keyframes freeAlert{0%,100%{transform:translateX(0)}30%{transform:translateX(-3px)}70%{transform:translateX(3px)}}@media(prefers-reduced-motion:reduce){button,.step-chip{transition:none!important;animation:none!important}.is-working::before{animation:none!important;border-right-color:currentColor}}.step-strip{display:grid;gap:8px;margin:16px 0}.step-chip{display:flex;gap:10px;align-items:center;padding:11px 14px;border:1px solid var(--line);border-radius:10px;font-size:14px;font-weight:650;background:var(--card);color:var(--pending)}.step-chip.done{border-color:var(--done);color:var(--done)}.step-chip.current{border-color:var(--accent);color:var(--accent);box-shadow:inset 3px 0 var(--accent)}.step-chip.blocked{border-color:var(--blocked);color:var(--blocked)}.step-chip .symbol{font-size:18px}.action-blue{background:var(--accent);color:var(--accent-ink)}.action-green{background:var(--done);color:#fff}.action-muted{background:transparent;color:var(--muted);border:1px solid var(--line)}.action-red{background:var(--blocked);color:#fff}a.step-chip{text-decoration:none}#ownerBox>summary.owner-sum{list-style:none;cursor:pointer}#ownerBox>summary.owner-sum::-webkit-details-marker{display:none}.owner-btn{display:inline-block;padding:9px 16px;border:1px solid var(--accent);border-radius:10px;color:var(--accent);font-weight:700;margin-right:8px}#ownerBox[open] .owner-btn{background:var(--accent);color:var(--accent-ink)}.step-help{color:var(--muted);font-size:13px;margin:4px 0 16px}.ghost{background:transparent;color:var(--accent);border:1px solid var(--accent)}
small,.muted{color:var(--muted)}a{color:var(--accent);overflow-wrap:anywhere}.note{background:var(--warn);border:1px solid var(--warn-line);border-radius:10px;padding:12px 14px}
.kicker{text-transform:uppercase;font-size:13px;font-weight:700;color:var(--accent);letter-spacing:.03em;margin:0}
blockquote{margin:8px 0;padding:8px 12px;border-left:3px solid var(--line);color:var(--muted)}ol li,ul li{margin:6px 0}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,170px),1fr));gap:10px}.grid div{border:1px solid var(--line);border-radius:10px;padding:10px}
.grid strong{display:block;font-size:18px}.grid.two{grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr))}.grid.two a{font-size:14px}
.grid.five{grid-template-columns:repeat(auto-fit,minmax(min(100%,130px),1fr))}.eng{text-align:center}.eng small{display:block}.eng strong{font-size:26px}.eng.yes{border-color:var(--accent)}.eng.no{border-color:#c2410c}
select{width:100%;padding:11px;border:1px solid var(--line);border-radius:8px;font:inherit;background:var(--bg);color:var(--ink)}h3{font-size:17px;margin:1.2em 0 .4em}.error{color:#c2410c}
.now-bar{position:fixed;left:0;right:0;bottom:0;z-index:50;display:flex;gap:12px;align-items:center;justify-content:center;flex-wrap:wrap;padding:12px 16px;background:#0f3d3e;color:#fff;box-shadow:0 -6px 20px rgba(0,0,0,.18)}.now-bar[hidden]{display:none}.now-bar small{display:block;color:#cde7e4;font-size:12px}.now-bar strong{font-size:15px}.now-bar .btn{background:#fff;color:#0b2252;padding:9px 14px}.now-bar .now-top{color:#cde7e4;font-size:13px}
.rtabs{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0 12px}.rtabs button{background:var(--bg);color:var(--ink);border:1px solid var(--line);padding:8px 14px;font-weight:600}.rtabs button[aria-selected="true"]{background:var(--accent);color:var(--accent-ink);border-color:var(--accent)}
.chip{display:inline-block;font-size:12px;font-weight:700;border-radius:999px;padding:2px 8px;margin:0 4px 0 0;border:1px solid var(--line);color:var(--muted);vertical-align:middle}.chip.rec{background:#fef08a;border-color:#facc15;color:#713f12}.chip.ai{border-color:#7c3aed;color:#6d28d9}.chip.g{border-color:#2563eb;color:#1d4ed8}
.gap .why{margin-top:4px}.gap .why summary{font-size:13px;color:var(--accent);cursor:pointer}.self li{list-style:none;margin:8px 0}.self label{font-weight:400;margin:0}.found li{margin:4px 0}.step-done{color:#15803d;font-weight:700}
#stepResearch>summary{font-weight:700;cursor:pointer;padding:6px 0}
.growth-cockpit{position:relative;overflow:hidden;background:linear-gradient(135deg,#0b2252 0%,#153d7d 55%,#2054ac 100%);color:white;border-radius:18px;padding:24px;margin:18px 0 22px;box-shadow:0 12px 32px rgba(14,44,100,.18);animation:cockpitEnter .5s ease-out}.growth-cockpit::before{content:'';position:absolute;width:260px;height:260px;border:1px solid rgba(255,255,255,.16);border-radius:50%;right:-100px;top:-140px;pointer-events:none}.growth-cockpit .kicker{color:#bfdbfe}.growth-cockpit h2{font-size:24px;line-height:1.22;color:#fff;margin:8px 0}.growth-cockpit p{color:#e0edff}.growth-cockpit .growth-eyebrow{display:inline-block;color:#dbeafe;background:rgba(255,255,255,.13);padding:5px 11px;border-radius:999px;font-size:12px;font-weight:750}.growth-cockpit .growth-next-btn{display:inline-flex;align-items:center;gap:10px;justify-content:center;min-height:46px;background:white;color:#153d7d;text-decoration:none;border-radius:10px;font-weight:800;padding:12px 18px;margin-top:6px;transition:transform .18s ease,box-shadow .18s ease;box-shadow:0 3px 8px rgba(0,0,0,.1)}.growth-next-btn:hover{transform:translateY(-2px);box-shadow:0 8px 18px rgba(0,0,0,.2)}.growth-next-btn:active{transform:scale(.97)}.growth-cockpit .growth-next-btn:focus-visible{outline:3px solid #fbbf24;outline-offset:3px}.growth-cockpit .growth-subline{font-size:13px;color:#c7d8f6;margin-top:12px}.growth-flow{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px;margin:15px 0 4px}.growth-flow a{color:inherit;text-decoration:none;display:block}.growth-flow span{border:1px solid rgba(255,255,255,.26);padding:8px 5px;text-align:center;border-radius:8px;color:#dbeafe;font-size:12px;font-weight:650}.growth-flow span.complete{background:rgba(74,222,128,.2);border-color:#86efac;color:#e6ffef}.growth-flow span.active{background:rgba(255,255,255,.22);border-color:white;color:white;animation:flowPulse 1.8s ease-in-out infinite}.growth-decision-tag{display:inline-block;background:rgba(255,255,255,.17);font-size:13px;color:white;padding:4px 10px;border-radius:6px}.growth-cockpit.needs-evidence{background:linear-gradient(135deg,#26334b,#475569)}.growth-cockpit.no-change{background:linear-gradient(135deg,#134e4a,#115e59)}@keyframes cockpitEnter{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:translateY(0)}}@keyframes flowPulse{50%{box-shadow:inset 0 0 0 1px rgba(255,255,255,.6)}}@media(max-width:540px){.growth-flow{grid-template-columns:repeat(2,minmax(0,1fr))}.growth-cockpit{padding:18px}.growth-cockpit h2{font-size:21px}}@media(prefers-reduced-motion:reduce){.growth-cockpit,.growth-flow span.active{animation:none!important}.growth-cockpit .growth-next-btn{transition:none!important}} .journey-section{border:1px solid var(--line);border-radius:14px;margin:12px 0;background:var(--card);overflow:hidden}.journey-section>summary{display:flex;align-items:center;gap:12px;cursor:pointer;padding:18px 16px;list-style:none;user-select:none}.journey-section>summary::-webkit-details-marker{display:none}.journey-section>summary:focus-visible,.research-details>summary:focus-visible{outline:3px solid var(--accent);outline-offset:-3px}.journey-section>summary strong{display:block;font-size:17px}.journey-section>summary small{display:block;color:var(--muted);font-weight:400}.journey-num{display:grid;place-items:center;flex:0 0 36px;height:36px;background:#2563eb;color:#fff;border-radius:9px;font-weight:800}.journey-arrow{margin-left:auto;color:var(--accent);font-size:20px;transition:transform .18s}.journey-section[open]>.journey-arrow,.journey-section[open]>summary .journey-arrow{transform:rotate(180deg)}.journey-section[open]>summary{border-bottom:1px solid var(--line);background:var(--bg)}.journey-body{padding:18px;animation:journeyEnter .24s ease-out}.journey-body>h2:first-child{margin-top:0}.research-details{border:1px solid var(--line);border-radius:10px;margin:12px 0;padding:10px 14px}.research-details>summary{cursor:pointer;font-weight:650}.research-details[open]>summary{margin-bottom:12px}.journey-status{font-size:12px;font-weight:650;color:var(--done)}.journey-warning{color:var(--blocked)}@keyframes journeyEnter{from{opacity:.7;transform:translateY(-4px)}to{opacity:1;transform:translateY(0)}}@media(prefers-reduced-motion:reduce){.journey-body{animation:none!important}.journey-arrow{transition:none!important}}.growth-result-intro{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:center;padding:12px 16px;border:1px solid var(--line);border-radius:12px;background:var(--card);font-size:14px}.growth-result-intro strong{color:var(--accent)}.growth-result-intro span{color:var(--muted);font-size:12px}.free-ai-input{margin:14px 0;padding:18px;border:1px solid var(--line);background:var(--card);border-radius:12px}.free-ai-input h3{margin:0 0 6px;color:var(--ink)}.free-ai-answer-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.free-ai-answer-fields label{margin:0}.free-ai-answer-fields textarea{min-height:110px;resize:vertical}.free-extra-accordion{background:var(--card)}.free-extra-accordion>summary{font-weight:700}@media(max-width:650px){.free-ai-answer-fields{grid-template-columns:1fr}.free-ai-input{padding:12px}}.complete-brief{border:2px solid #4338ca}.complete-brief .readable{overflow-wrap:anywhere;margin-top:12px}.complete-brief .readable h3{margin:18px 0 6px;font-size:15px;padding-top:12px;border-top:1px solid #e2e8f0}.complete-brief .readable h4{margin:10px 0 2px;font-size:14px}.complete-brief .readable-table{max-width:100%;overflow-x:auto}.complete-brief .readable table{width:100%;min-width:34rem;border-collapse:collapse;font-size:13px}.complete-brief .readable td,.complete-brief .readable th{border:1px solid #e2e8f0;padding:6px;vertical-align:top;text-align:left}.complete-brief .readable .url{word-break:break-all;color:#475569}.complete-brief .readable dl{display:grid;grid-template-columns:minmax(0,max-content) minmax(0,1fr);gap:4px 12px;margin:6px 0}.complete-brief .readable dt{font-weight:600}.complete-brief .readable dd{margin:0}@media(max-width:540px){.complete-brief .readable dl{grid-template-columns:minmax(0,1fr)}}.complete-brief .not-passed{background:#fff7ed;border:1px solid #fed7aa;border-left:4px solid #c2410c;border-radius:10px;padding:12px 16px;margin:12px 0;color:#431407}.complete-brief .readable .note{background:none;border:0;padding:0;margin:2px 0 8px;color:#475569;font-size:14px}.complete-brief .actions{display:flex;flex-wrap:wrap;gap:10px;align-items:center}.complete-brief [hidden]{display:none!important}.complete-brief .pulse{display:flex;gap:8px;height:18px;align-items:center}.complete-brief .pulse span{width:12px;height:12px;border-radius:50%;background:#4338ca;animation:cbBounce 1.2s ease-in-out infinite}.complete-brief .pulse span:nth-child(2){animation-delay:.15s}.complete-brief .pulse span:nth-child(3){animation-delay:.3s}@keyframes cbBounce{0%,80%,100%{transform:scale(.6);opacity:.4}40%{transform:scale(1);opacity:1}}@keyframes cbFade{0%,100%{opacity:.35}50%{opacity:1}}@media(prefers-reduced-motion:reduce){.complete-brief .pulse span{animation:cbFade 1.6s ease-in-out infinite;transform:none}}.complete-brief .cb-bar{height:8px;border-radius:999px;background:#e2e8f0;overflow:hidden;margin:10px 0}.complete-brief .cb-bar span{display:block;height:100%;background:#4f46e5;transition:width .6s ease}.complete-brief #cbSteps{margin:8px 0 6px;padding-left:22px}.complete-brief #cbSteps li{opacity:.6;margin:3px 0}.complete-brief #cbSteps li.done{opacity:1;color:#15803d}.complete-brief #cbSteps li.done::marker{content:'✓  '}.complete-brief #cbSteps li.current{opacity:1;font-weight:700}</style></head><body><main>${body}<p class="muted" style="margin-top:40px">${esc(cfg.brand)} · ${esc(({nl:'Gratis Growth-check',es:'Análisis Growth gratuito'})[cfg&&cfg.htmlLang]||'Free Growth check')}${cfg.privacyUrl?` · <a href="${esc(cfg.privacyUrl)}">Privacy</a>`:''}</p></main>${cfg&&cfg.ownerGuide||''}</body></html>`;
}

// Manual answer collection remains an optional fallback. Approved users get Gemini grounding automatically.
// The AI check is offered before the start: the prompt is built from the search term as it is typed, and the answers
// pasted here are stored with the check (same validation as pasting them on the result page).
function aiStartBlock(automatic=false,t=FORM_TEXTS.en,inline=false){
 // The visitor form shows this content directly once the parent Advanced section opens.
 // The admin fallback keeps its original collapsed editor and both share answer handling.
 const content=`
 ${automatic?'<p>Growth automatically requests a Gemini answer grounded in live Google Search when the provider is configured. This is not a Google AI Overview. Other AI services are not marked as checked unless their actual answers are supplied.</p>':''}
 <ol><li>${t.aiStep1}</li><li>${t.aiStep2}</li><li>${t.aiStep3}</li></ol>
 <label for="aiStartPrompt">${esc(t.aiPrompt)}</label><textarea id="aiStartPrompt" rows="6" readonly></textarea><p><button type="button" class="ghost" id="aiStartCopy">${esc(t.aiCopy)}</button></p>
 <div class="free-ai-answer-fields">${ai.ENGINES.map(e=>`<label>${esc(t.aiAnswer.replace('§',e.label))}<textarea data-engine="${esc(e.id)}" rows="3" maxlength="${ai.MAX_PASTE}" placeholder="${esc(t.aiPh)}"></textarea></label>`).join('')}</div>`;
 return inline?`<section class="free-ai-input" id="aiStart" aria-label="${esc(t.optionalAi)}"><h3>${esc(t.optionalAi)}</h3><p class="muted">${esc(t.aiLater)}</p>${content}</section>`:
 `<details class="card" id="aiStart"><summary><strong>${automatic?'AI answers — automatic, plus your own (optional)':t.aiSummary}</strong> <small class="muted">${automatic?'Gemini with Google Search is checked automatically.':t.aiLater}</small></summary>${content}</details>`;
}
function aiStartScript(t=FORM_TEXTS.en){
 return `(function(){var LINES=${js(ai.DIRECT_PROMPT_LINES)},SLOT=${js(ai.QUERY_SLOT)},q=document.querySelector('[name=query]'),p=document.getElementById('aiStartPrompt');if(!q||!p)return;
 var upd=function(){var t=q.value.trim();p.value=t?LINES.map(function(l){return l===SLOT?t:l}).join(String.fromCharCode(10,10)):${js(t.aiPromptEmpty)};document.getElementById('aiStartCopy').disabled=!t};
 q.addEventListener('input',upd);upd();
 document.getElementById('aiStartCopy').onclick=function(){p.select();if(navigator.clipboard)navigator.clipboard.writeText(p.value);this.textContent=${js(t.aiCopied)}}})();
function aiStartAnswers(){return Array.prototype.slice.call(document.querySelectorAll('textarea[data-engine]')).filter(function(t){return t.value.trim()}).map(function(t){return {engine:t.getAttribute('data-engine'),text:t.value}})}`;
}

// Market and language names in the visitor's language ("es — España", "español"); the server reads all three languages.
function regionLabel(entry,lang){const code=String(entry).slice(0,2);if(lang==='en')return entry;try{const n=new Intl.DisplayNames([lang],{type:'region'}).of(code.toUpperCase());return n&&n!==code.toUpperCase()?code+' — '+n:entry}catch(e){return entry}}
function languageLabel(name,lang){if(lang==='en')return name;const code=validLanguage(name);if(!code||/[(—]/.test(name))return name;try{const n=new Intl.DisplayNames([lang],{type:'language'}).of(code);return n&&n!==code?n:name}catch(e){return name}}
function formPage(cfg,api,base,accessKey,invite=null,owner={available:false,signedIn:false},lang='en',existing=null,audit=null){
 const t=FORM_TEXTS[lang]||FORM_TEXTS.en;
 // The owner sign-in in the form language (owner 2026-11-28: it was English on the Dutch and Spanish form).
 const o=({nl:{mode:'Eigenaarsmodus',signed:'Ingelogd met je beheerderssleutel: geen daglimiet, en AI schrijft de gekozen H2’s in je checks',off:' (schrijven met AI staat uit op de server: GROWTH_FREE_WRITING=off)',visitors:'Bezoekers houden hun normale limieten.',out:'Uitloggen',ask:'🔑 Eigenaar? Log in',perks:'geen daglimiet, schrijven met AI aan',key:'Beheerderssleutel (GROWTH_FREE_ADMIN_KEY in Railway)',in:'Inloggen als eigenaar'},
  es:{mode:'Modo propietario',signed:'Sesión iniciada con tu clave de administrador: sin límite diario, y la IA escribe los H2 elegidos en tus análisis',off:' (la escritura con IA está desactivada en el servidor: GROWTH_FREE_WRITING=off)',visitors:'Los visitantes mantienen sus límites normales.',out:'Cerrar sesión',ask:'🔑 ¿Propietario? Inicia sesión',perks:'sin límite diario, escritura con IA activada',key:'Clave de administrador (GROWTH_FREE_ADMIN_KEY en Railway)',in:'Iniciar sesión como propietario'}})[lang]||
  {mode:'Owner mode',signed:'Signed in with your admin key: no daily limit, and AI writes the chosen H2s in your checks',off:' (AI writing is switched off on the server: GROWTH_FREE_WRITING=off)',visitors:'Visitors keep their normal limits.',out:'Sign out',ask:'🔑 Owner? Sign in',perks:'no daily limit, AI writing on',key:'Admin key (GROWTH_FREE_ADMIN_KEY in Railway)',in:'Sign in as owner'};
 return page(t.title,`
<p class="kicker">${esc(t.kicker)}</p>
<h1>${esc(t.h1)}</h1>
${existing?`<div class="card" id="existingResult"><strong>${esc(t.existingTitle)}</strong>${existing.finished_at?`<p class="muted">${esc(t.existingWhen.replace('{d}',fmtDay(existing.finished_at)))}</p>`:''}<p><a class="btn" href="${esc(existing.url+'&lang='+lang)}">${esc(t.existingOpen)}</a></p><p class="muted">${esc(t.existingAgain)}</p></div>`:`<div class="card" id="existingLocal" hidden><strong>${esc(t.existingTitle)}</strong><p><a class="btn" id="existingLocalLink" href="#">${esc(t.existingOpen)}</a></p><p class="muted">${esc(t.existingAgain)}</p></div>`}<p class="muted">${esc(t.simpleIntro)}</p>
<p class="lead">${esc(t.lead)}</p>
${invite?`<p class="note"><strong>${esc(t.invite)}${invite.label?' — '+esc(invite.label):''}.</strong> ${esc(t.inviteLeft.replace('§1',invite.left).replace('§2',invite.max).replace('§3',invite.expires))}${invite.email_hint?' '+esc(t.inviteEmail.replace('§',invite.email_hint)):''}</p>`:''}
<form id="f" class="card free-simple-start" novalidate><p class="kicker">${esc(t.simpleStart)}</p>
 <label for="url"><strong>1. ${esc(t.url)}</strong></label><input id="url" name="url" type="text" inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false" required placeholder="${esc(t.urlPh)}" maxlength="500"><small id="freeUrlStatus" role="status">${esc(t.simpleUrlStatus)}</small>
 <label for="query"><strong>2. ${esc(t.query)}</strong></label><textarea id="query" name="query" maxlength="300" rows="2" style="width:100%;resize:vertical" placeholder="${esc(t.queryPh)}"></textarea>
 ${owner.signedIn||invite?`<p><button type="button" id="cqFind" class="ghost">Find customer questions</button> <small role="status" id="cqStatus">Automatic customer question discovery is available with approved access.</small></p><div id="cqList"></div>`:''}
 <small>${esc(t.queryHelp)}</small>
 <input type="hidden" id="topic" name="topic"><input type="hidden" id="rt" name="rt"><p class="note" id="topicNote" hidden></p>
 <div class="free-simple-locale"><label for="market"><strong>3. ${esc(t.market)}</strong></label><input id="market" name="market" list="marketRegions" maxlength="200" placeholder="${esc(t.marketPh)}">
 <label for="language">${esc(t.language)}</label><input id="language" name="language" list="marketLanguages" maxlength="40" placeholder="${esc(t.languagePh)}">
 <small>${esc(t.marketHelp)}</small></div>
 <label for="search_location"><strong>${esc(t.searchLocation)}</strong></label><input id="search_location" name="search_location" list="freeSearchLocationChoices" maxlength="120" autocomplete="off" placeholder="${esc(t.searchLocationPh)}">
 <datalist id="freeSearchLocationChoices"><option value="New Jersey, United States"></option><option value="Newark, New Jersey, United States"></option><option value="Jersey City, New Jersey, United States"></option><option value="Paterson, New Jersey, United States"></option></datalist>
 <small>${esc(t.searchLocationHelp)}</small>
 <datalist id="marketRegions">${PREWRITE_REGIONS.map(x=>'<option value="'+esc(regionLabel(x,lang))+'">').join('')}</datalist><datalist id="marketLanguages">${PREWRITE_LANGUAGES.map(x=>'<option value="'+esc(languageLabel(x,lang))+'">').join('')}</datalist>
<details class="free-simple-optional" id="freeExtraSources"><summary><strong>${esc(t.simpleOptional)}</strong> <small class="muted">${esc(t.simpleOptionalHint)}</small></summary>
 ${aiStartBlock(!!owner.signedIn||!!invite,t,true)}
 <details class="research-details free-extra-accordion" id="freeSitemapSection"><summary>${esc(t.optionalSitemap)}</summary>
 <p class="muted">${esc(t.simpleSitemapInfo)}</p>
 <label for="freeSitemapUrl">${esc(t.simpleSitemap)}</label>
 <input id="freeSitemapUrl" type="url" inputmode="url" maxlength="500" placeholder="https://www.example.com/sitemap.xml">
 <div class="free-sitemap-actions"><button type="button" class="ghost" id="freeSitemapOpen" disabled>${esc(t.simpleSitemapOpen)}</button><small id="freeSitemapStatus" role="status"></small></div>
 <label for="freeSitemapFile">${esc(t.simpleSitemapImport)}</label><input id="freeSitemapFile" name="sitemapFile" type="file" accept=".xml,text/xml,application/xml"><small>${esc(t.simpleSitemapUploadHelp)}</small>
 </details>
 <details class="research-details free-extra-accordion" id="freeGscSection"><summary>${esc(t.optionalGsc)}</summary>
 <label for="gscFile">${esc(t.gsc)}</label><input id="gscFile" name="gscFile" type="file" accept=".zip,.csv,text/csv,application/zip">
 <small>${esc(t.gscHelp)}</small>
 </details>
 </details>
 ${audit?`<p class="note" id="auditGscAvailable"><strong>${esc({nl:"GSC-data uit Audit beschikbaar",es:"Datos GSC disponibles del informe",en:"GSC data available from Audit"}[lang])}</strong> · ${esc(audit.fileName)}${audit.upload.period?` · ${esc(audit.upload.period.start)} – ${esc(audit.upload.period.end)}`:""}<br>${esc({nl:"Opnieuw uploaden is niet nodig. De cijfers gelden voor deze pagina.",es:"No es necesario volver a subir los datos de esta página.",en:"No need to upload the data for this page again."}[lang])}</p>`:""}
 <label class="check" for="noGsc"><input type="checkbox" id="noGsc" name="no_gsc"> <span>${esc(t.noGsc)}</span></label>
 <label for="email">${esc(t.email)}</label><input id="email" name="email" type="email" multiple required maxlength="1100" placeholder="${esc(t.emailPh)}"><small>${esc(t.emailHelp)}</small>
 <label class="check"><input type="checkbox" id="consent" name="consent" required> <span>${esc(t.consent)}${invite?'':` ${owner.signedIn?' Owner mode: no daily limit.':' '+esc(cfg.perWeek===1&&t.perWeek?t.perWeek:t.perDay.replace('§',cfg.perEmail))}`}</span></label>
 <div id="tipsBox"><p class="muted" style="font-size:14px;margin:10px 0 2px">${esc(t.tips)}</p>
 <label class="check"><input type="checkbox" name="notips"> <span>${esc(t.noTips)}</span></label></div>
 ${owner.signedIn?'<label class="check"><input type="checkbox" name="fresh"> <span><strong>Research again</strong>: ignore a stored result of today for the same page and question (uses 1–2 Serper searches)</span></label>':''}
 <input type="hidden" name="lang" value="${esc(lang)}"><p class="muted" id="freeStartMissing" role="status" aria-live="polite"></p><p><button type="submit" id="freePrimaryRun" disabled>${esc(t.simpleChooseUrl)}</button> <small id="s" role="status"></small></p>
</form>
${owner.signedIn?`<div class="card" id="ownerBox"><strong>${esc(o.mode)}</strong><p class="muted">${esc(o.signed)}${cfg.writing==='off'?esc(o.off):''}. ${esc(o.visitors)}</p><p><button type="button" class="ghost" id="ownerOut">${esc(o.out)}</button></p></div>`:owner.available?`<details class="card" id="ownerBox"><summary class="owner-sum"><span class="owner-btn">${esc(o.ask)}</span> <small class="muted">${esc(o.perks)}</small></summary><form id="ownerIn" autocomplete="off"><label for="ownerKey">${esc(o.key)}</label><input id="ownerKey" type="password" autocomplete="current-password" required minlength="16"><p><button type="submit">${esc(o.in)}</button> <small id="ownerSt" role="status"></small></p></form></details>`:''}
<details class="card free-simple-details"><summary><strong>${esc(t.getTitle)}</strong></summary><ul>
<li>${t.get1}</li>
<li>${esc(t.get2)}</li>
<li>${esc(t.get3)}</li>
<li>${esc(t.get4)}</li></ul>
<p class="muted">${esc(t.getNote)}</p></details>
<script>
var FT=${js(t)};
var AUDIT_PAGE=${js(audit?audit.pageUrl:null)},AUDIT_TOKEN=${js(audit?audit.token:null)};
function auditMatches(){try{return !!AUDIT_PAGE&&new URL(document.getElementById('url').value).href===new URL(AUDIT_PAGE).href}catch(e){return false}}

${aiStartScript(t)}
(function(){
 var u=document.getElementById('url'),btn=document.getElementById('freePrimaryRun'),st=document.getElementById('freeUrlStatus'),
  s=document.getElementById('freeSitemapUrl'),open=document.getElementById('freeSitemapOpen'),note=document.getElementById('freeSitemapStatus');
 if(!u||!btn)return;
 function normalized(){
  try{var raw=u.value.trim(),p=new URL(raw.includes('://')?raw:'https://'+raw);
   return /^https?:$/.test(p.protocol)&&p.hostname.includes('.')&&!p.username&&!p.password&&raw.indexOf(' ')<0?p:null;
  }catch(e){return null}
 }
 function sync(){
  var valid=!!normalized();
  // Owner 2026-11-19: the research starts only when everything it needs is entered, so the brief is complete in one run.
  var val=function(id){var el=document.getElementById(id);return el?String(el.value||'').trim():''};
  var gscFile=document.getElementById('gscFile'),noGsc=document.getElementById('noGsc'),consent=document.getElementById('consent');
  var missing=[];
  if(!valid)missing.push(FT.needUrl);
  if(!val('query')&&!val('topic'))missing.push(FT.needQuery);
  if(!val('market'))missing.push(FT.needMarket);
  if(!/^[^\\s@,]+@[^\\s@,]+\\.[^\\s@,]+/.test(val('email')))missing.push(FT.needEmail);
  if(consent&&!consent.checked)missing.push(FT.needConsent);
  if(!(typeof auditMatches==='function'&&auditMatches())&&!(gscFile&&gscFile.files&&gscFile.files.length)&&!(noGsc&&noGsc.checked))missing.push(FT.needGsc);
  var auditNote=document.getElementById('auditGscAvailable');if(auditNote)auditNote.hidden=!(typeof auditMatches==='function'&&auditMatches());
  var ready=!missing.length;btn.disabled=!ready;
  btn.textContent=ready?(typeof OWNER!=='undefined'&&OWNER?'Run the check (owner)':FT.submit):!valid?FT.simpleChooseUrl:FT.needButton;
  var need=document.getElementById('freeStartMissing');if(need)need.textContent=ready?'':FT.needPrefix+' '+missing.join(' · ');
  if(noGsc&&gscFile){if((typeof auditMatches==='function'&&auditMatches())||(gscFile.files&&gscFile.files.length)){noGsc.checked=false;noGsc.disabled=true}else noGsc.disabled=false}
  st.textContent=valid?FT.simpleUrlReady:FT.simpleUrlStatus;
  if(open)open.disabled=!((s&&s.value.trim())||valid);
 }
 if(open)open.addEventListener('click',function(){
  var target=null;
  try{
   if(s&&s.value.trim()){var u=new URL(s.value.trim());if(u.protocol==='https:'&&!u.username&&!u.password)target=u.href}
   else{var p=normalized();if(p)target=p.origin+'/sitemap.xml'}
  }catch(e){}
  if(!target){note.textContent=FT.simpleSitemapInvalid;return}
  note.textContent=FT.simpleSitemapUnverified;
  window.open(target,'_blank','noopener,noreferrer');
 });
 if(s)s.addEventListener('input',sync);
 u.addEventListener('input',sync);u.addEventListener('change',sync);
 var form=document.getElementById('f');if(form){form.addEventListener('input',sync);form.addEventListener('change',sync)}
 document.addEventListener('DOMContentLoaded',sync);
 setTimeout(sync,0);sync();
})();
// A "new check for this page" link fills in the page, search term, market and language; the visitor can change them.
(function(){try{var q=new URLSearchParams(location.search);var fresh=document.querySelector('input[name="fresh"]');if(fresh&&q.get('fresh')==='1')fresh.checked=true;['url','query','market','language','search_location','topic','rt'].forEach(function(k){var v=q.get(k),el=document.getElementById(k);if(v&&el&&!el.value)el.value=v.slice(0,k==='rt'?420:300)})}catch(e){}})();
// A market or language filled in from a link ("es — Spain", "Spanish") is shown in the visitor's language.
(function(){var L=${js(lang)};if(L==='en'||!window.Intl||!Intl.DisplayNames)return;try{var R=new Intl.DisplayNames([L],{type:'region'}),N=new Intl.DisplayNames([L],{type:'language'}),E=new Intl.DisplayNames(['en'],{type:'language'});
 var m=document.getElementById('market');if(m&&m.value)m.value=m.value.split(/\s*,\s*/).map(function(x){var c=(x.match(/^([a-z]{2})\s*[—–-]/i)||[])[1];return c?c.toLowerCase()+' — '+R.of(c.toUpperCase()):x}).join(', ');
 var l=document.getElementById('language');if(l&&l.value){for(var a=97;a<=122;a++)for(var b=97;b<=122;b++){var code=String.fromCharCode(a,b);try{if(E.of(code)===l.value){l.value=N.of(code);a=b=200}}catch(e){}}}}catch(e){}})();
// From the free rank tracker: the tracked keyword is the topic (the check picks the best real customer question about it),
// and a signed handoff fills in the owner's e-mail address and links the publication date back to the tracker.
(function(){try{var t=document.getElementById('topic'),n=document.getElementById('topicNote'),rt=document.getElementById('rt');
 if(t&&t.value&&n){n.hidden=false;n.textContent=FT.topicNote.replace('§',t.value)}
 if(rt&&rt.value)fetch('/api/rank-free/handoff?rt='+encodeURIComponent(rt.value),{cache:'no-store'}).then(function(r){return r.json()}).then(function(d){var e=document.getElementById('email');if(d&&d.success&&e&&!e.value)e.value=d.email;if(!(d&&d.success))rt.value='';else simpleFromTracker(d)}).catch(function(){})}catch(e){}})();
// From the rank tracker (owner 2026-11-12: "clear and simple from the tracker"): everything is filled in already, so the
// form shows one summary and one button; the fields stay available under "Change details". The tips choice was made
// at the tracker sign-up and is not asked again.
function simpleFromTracker(d){try{
 var f=document.getElementById('f'),url=document.getElementById('url'),consent=f&&f.querySelector('input[name=consent]');if(!f||!url||!consent)return;
 var tb=document.getElementById('tipsBox');if(tb)tb.hidden=true;
 var stop=consent.closest('label'),move=[],n=f.firstElementChild;
 // The Search Console choice stays visible: the research cannot start without it (owner 2026-11-19).
 while(n&&n!==stop){var next=n.nextElementSibling;if(!(n.tagName==='INPUT'&&n.type==='hidden')&&!(n.querySelector&&n.querySelector('#noGsc')))move.push(n);n=next}
 var det=document.createElement('details');det.id='moreFields';det.className='research-details';var sm=document.createElement('summary');sm.textContent=FT.trMore;det.appendChild(sm);
 move.forEach(function(x){det.appendChild(x)});f.insertBefore(det,stop);
 var card=document.createElement('div');card.id='trackerSummary';card.className='note';
 var v=function(id){var el=document.getElementById(id);return el?el.value:''};
 var line=function(label,value){if(!value)return '';var d0=document.createElement('div');var b=document.createElement('strong');b.textContent=label+': ';d0.appendChild(b);d0.appendChild(document.createTextNode(value));return d0.outerHTML};
 var head=document.createElement('strong');head.style.cssText='display:block;margin-bottom:6px';head.textContent=FT.trTitle;var help=document.createElement('small');help.style.cssText='display:block;margin-top:6px';help.textContent=FT.trHelp;
 card.innerHTML=head.outerHTML+line(FT.trPage,v('url'))+line(FT.trKeyword,d.keyword||v('topic'))+line(FT.trMarket,[v('market'),v('language'),v('search_location')].filter(Boolean).join(' · '))+line(FT.trTo,v('email'))+help.outerHTML;
 f.insertBefore(card,det);
 var st=document.createElement('style');st.textContent='#growthFreeReset{display:none!important}';document.head.appendChild(st);
 var lead=document.querySelector('.lead');if(lead)lead.textContent=FT.trLead;
}catch(e){}}
var OWNER=${js(!!owner.signedIn)},APPROVED=${js(!!owner.signedIn||!!invite)};
// A result this browser already started for the page in the address: offered on top of the form (owner 2026-11-22).
${validatePublicUrl.toString()}
function normPage(u){return validatePublicUrl(u).url||''}
function legacyPageKey(u){u=String(u||'').trim().toLowerCase();var i=u.indexOf('://');if(i>=0)u=u.slice(i+3);if(u.indexOf('www.')===0)u=u.slice(4);u=u.split('#')[0].split('?')[0];while(u.charAt(u.length-1)==='/')u=u.slice(0,-1);return u}

(function(){var f=document.getElementById('ownerIn');if(f)f.addEventListener('submit',async function(e){e.preventDefault();var st=document.getElementById('ownerSt'),k=document.getElementById('ownerKey');st.textContent='Checking…';
  try{var r=await fetch(${js(api)}+'/admin/login',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:k.value})});k.value='';var x=await r.json();if(!x.success)throw Error(x.error||'Not signed in');location.reload()}catch(err){st.textContent=err.message}});
 var o=document.getElementById('ownerOut');if(o)o.onclick=async function(){await fetch(${js(api)}+'/admin/logout',{method:'POST',credentials:'same-origin'});location.reload()}})();
// This browser remembers what was entered (page, search term, market, language, addresses), so the next check starts
// filled in. Only in this browser; a link with values wins; works without storage too.
var REMEMBER=['url','query','market','language','search_location','email'],MEM='growthFreeForm';
(function(){try{var m=JSON.parse(localStorage.getItem(MEM)||'{}');REMEMBER.forEach(function(k){var el=document.getElementById(k);if(el&&!el.value&&m[k])el.value=String(m[k]).slice(0,1100)})}catch(e){}var q=document.getElementById('query');if(q&&q.value)q.dispatchEvent(new Event('input',{bubbles:true}))})();
// Reopen a saved result from this browser, also on the bare landing URL.
var savedResultRequest=0;
function showSavedResult(){
 var box=document.getElementById('existingLocal'),link=document.getElementById('existingLocalLink'),field=document.getElementById('url');if(!box||!link)return;
 if(new URLSearchParams(location.search).has('gsc_audit'))return;
 var request=++savedResultRequest;
 box.hidden=true;
 try{
  var M=JSON.parse(localStorage.getItem('growthFreeResults')||'{}'),u=field&&field.value||new URLSearchParams(location.search).get('url')||'';
  var identity=normPage(u);
  if(u&&!identity)return;
  var keys=Object.keys(M),savedKey=identity||keys[keys.length-1];
  if(identity&&!M[savedKey])savedKey=legacyPageKey(u);
  var r=M[savedKey],legacy=savedKey!==normPage(savedKey);
  if(typeof r!=='string'||!r.startsWith('/')||r.startsWith('//'))return;
  var dest=new URL(r,location.origin),prefix=${js(base)}+'/r/';
  if(dest.origin!==location.origin||!dest.pathname.startsWith(prefix)||!dest.searchParams.get('k'))return;
  var show=function(){
    if(savedResultRequest!==request)return;
    dest.searchParams.set('lang',${js(lang)});link.href=dest.pathname+dest.search;box.hidden=false;
  };
  if(!legacy){show();return;}
  var id=dest.pathname.slice(prefix.length);
  if(!/^[A-Za-z0-9_-]+$/.test(id))return;
  fetch(${js(api)}+'/checks/'+id+'?identity=page&k='+encodeURIComponent(dest.searchParams.get('k')),{cache:'no-store'})
   .then(function(res){return res.ok?res.json():null;})
   .then(function(data){
    var savedIdentity=data&&normPage(data.url);
    if(!savedIdentity||legacyPageKey(savedIdentity)!==savedKey||(identity&&savedIdentity!==identity)||savedResultRequest!==request)return;
    try{
      var latest=JSON.parse(localStorage.getItem('growthFreeResults')||'{}');
      if(latest[savedKey]===r&&!latest[savedIdentity]){
        latest[savedIdentity]=r;delete latest[savedKey];
        localStorage.setItem('growthFreeResults',JSON.stringify(latest));
      }
    }catch(e){}
    show();
   }).catch(function(){});
 }catch(e){}
}
showSavedResult();var savedResultField=document.getElementById('url');if(savedResultField){savedResultField.addEventListener('input',showSavedResult);savedResultField.addEventListener('change',showSavedResult)}
function rememberForm(){try{var m={};REMEMBER.forEach(function(k){var el=document.getElementById(k);if(el)m[k]=el.value});localStorage.setItem(MEM,JSON.stringify(m))}catch(e){}if(!aiKeyChanged())rememberAi()}
// Pasted AI answers are kept in this browser too, with the page and customer question they answer: after a refresh or a
// failed start they come back only for the same page and question. When either changes, the answers are removed instead of
// being kept under the new one (owner 2026-11-20: answers from an earlier check ended up in a check about something else).
var MEM_AI='growthFreeFormAi';
function aiPage(){return ((document.getElementById('url')||{}).value||'').trim()}
function aiKeyChanged(){try{var m=JSON.parse(localStorage.getItem(MEM_AI)||'null'),u=aiPage(),q=((document.getElementById('query')||{}).value||'').trim();
 if(!m||(String(m.query||'')===q&&String(m.url||'')===u))return false;
 var had=false;document.querySelectorAll('textarea[data-engine]').forEach(function(t){if(t.value.trim()){had=true;t.value=''}});localStorage.removeItem(MEM_AI);
 var old=document.getElementById('aiRestored');if(old)old.remove();
 if(had){var box=document.getElementById('aiStart'),note=document.createElement('p');note.className='muted';note.id='aiRestored';note.textContent=FT.aiCleared;if(box)box.insertBefore(note,box.children[1]||null)}
 return true}catch(e){return false}}
function rememberAi(){try{var q=(document.getElementById('query')||{}).value||'',u=aiPage(),a={};document.querySelectorAll('textarea[data-engine]').forEach(function(t){if(t.value.trim())a[t.getAttribute('data-engine')]=t.value});
 if(Object.keys(a).length)localStorage.setItem(MEM_AI,JSON.stringify({url:u,query:q.trim(),answers:a}));else localStorage.removeItem(MEM_AI)}catch(e){}}
(function(){try{var m=JSON.parse(localStorage.getItem(MEM_AI)||'null'),q=(document.getElementById('query')||{}).value||'',u=aiPage();if(!m||!m.answers||String(m.query||'')!==q.trim()||String(m.url||'')!==u)return;var n=0;
 document.querySelectorAll('textarea[data-engine]').forEach(function(t){var v=m.answers[t.getAttribute('data-engine')];if(v&&!t.value){t.value=String(v).slice(0,40000);n++}});
 var box=document.getElementById('aiStart');if(n&&box){box.open=true;var note=document.createElement('p');note.className='muted';note.id='aiRestored';note.textContent=FT.aiRestored.replace('§',n);box.insertBefore(note,box.children[1]||null)}}catch(e){}})();
document.querySelectorAll('textarea[data-engine]').forEach(function(t){t.addEventListener('input',rememberAi)});
var freeForm=document.getElementById('f');
if(freeForm){freeForm.addEventListener('input',function(e){if(e.target&&REMEMBER.includes(e.target.name))rememberForm()});
 freeForm.addEventListener('change',function(e){if(e.target&&REMEMBER.includes(e.target.name))rememberForm()});
 var resetFree=document.createElement('button');resetFree.type='button';resetFree.id='growthFreeReset';resetFree.className='ghost';resetFree.textContent=FT.reset;resetFree.style.marginLeft='8px';
 var submitFree=freeForm.querySelector('button[type=submit]');if(submitFree){submitFree.insertAdjacentElement('afterend',resetFree);resetFree.addEventListener('click',function(){
  REMEMBER.forEach(function(k){var el=freeForm.elements[k];if(el)el.value=''});
  document.querySelectorAll('textarea[data-engine]').forEach(function(t){t.value=''});try{localStorage.removeItem(MEM_AI)}catch(e){}
  try{localStorage.removeItem(MEM)}catch(e){}
  var start=document.getElementById('aiStartPrompt');if(start)start.value='';
  var list=document.getElementById('cqList');if(list)list.innerHTML='';
  var status=document.getElementById('cqStatus');if(status)status.textContent=FT.resetShort;
  document.getElementById('s').textContent=FT.resetDone;
 })}}

// Customer questions for the page entered above: Google's questions (People also ask, related searches) and labelled AI
// ideas. Clicking one puts it in the search term; the check then researches that question.
// An address typed without "https://" is completed when the field is left (the server does the same).
(function(){var u=document.getElementById('url');if(!u)return;u.addEventListener('blur',function(){var v=u.value.trim();if(v&&!/^[a-z][a-z0-9+.-]*:/i.test(v)&&/^[^\s/]+\.[^\s/]+/.test(v))u.value='https://'+v})})();
(function(){var b=document.getElementById('cqFind');if(!b)return;var st=document.getElementById('cqStatus'),list=document.getElementById('cqList');
 b.addEventListener('click',async function(){var url=document.getElementById('url').value.trim(),kw=document.getElementById('query').value.trim();if(!url&&!kw){st.textContent='Enter a keyword (search term) first.';return}
  b.disabled=true;b.classList.add('is-working');st.textContent='Looking up how customers search…';list.innerHTML='';
  try{var r=await fetch(${js(api)}+'/customer-questions',{method:'POST',credentials:'same-origin',headers:OWNER?{'Content-Type':'application/json','X-Requested-With':'growth-free-admin'}:{'Content-Type':'application/json'},body:JSON.stringify({key:${js(accessKey)},invite:${js(invite?invite.token:'')},url:url,query:document.getElementById('query').value,market:document.getElementById('market').value,language:document.getElementById('language').value,search_location:document.getElementById('search_location').value})});
   var d=await r.json();if(!d.success)throw Error(d.error||'Not available right now.');
   st.textContent=d.questions.length?'Best observed Google match first; AI ideas only if no suitable Google question. Choose or edit any question.':'No suitable questions found; enter your own.';
   list.innerHTML=d.questions.map(function(q){return '<button type="button" class="ghost cqPick" style="margin:4px 6px 4px 0;text-align:left">'+q.text.replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})+' <small style="display:inline">· '+q.label+(q.text===d.best_question?' · Best match':'')+'</small></button>'}).join('')+(d.questions.length?'<p class="muted">'+d.note+'</p>':'');
   Array.prototype.forEach.call(list.querySelectorAll('.cqPick'),function(x,i){x.onclick=function(){document.getElementById('query').value=d.questions[i].text;rememberForm();document.getElementById('query').dispatchEvent(new Event('input',{bubbles:true}));st.textContent='Search term set: “'+d.questions[i].text+'”.'}});
  }catch(err){st.textContent=err.message}b.disabled=false;b.classList.remove('is-working')})})();
function gscBase64(file){return new Promise(function(ok,bad){var r=new FileReader();r.onload=function(){ok(String(r.result).split(',')[1]||'')};r.onerror=function(){bad(Error(FT.sGscRead))};r.readAsDataURL(file)})}
// A request never waits forever: after the time limit the button comes back with a clear message.
function timeoutSignal(ms){try{if(AbortSignal.timeout)return AbortSignal.timeout(ms)}catch(e){}var c=new AbortController();setTimeout(function(){c.abort()},ms);return c.signal}
document.getElementById('f').addEventListener('submit',async function(e){e.preventDefault();var f=e.target,s=document.getElementById('s'),b=f.querySelector('button[type=submit]');
if(!f.consent.checked){s.textContent=FT.sConsent;return}
rememberForm();
b.disabled=true;b.classList.add('is-working');b.setAttribute('aria-busy','true');s.textContent=FT.sStarting;
try{
 // If no customer question was supplied, discover one automatically for this URL before starting the check.
 // An explicitly entered question is authoritative and is never replaced.
 if(APPROVED&&!f.query.value.trim()){
  s.textContent=FT.sFinding;
  try{
   var qr=await fetch(${js(api)}+'/customer-questions',{signal:timeoutSignal(45000),method:'POST',credentials:'same-origin',headers:OWNER?{'Content-Type':'application/json','X-Requested-With':'growth-free-admin'}:{'Content-Type':'application/json'},body:JSON.stringify({key:${js(accessKey)},invite:${js(invite?invite.token:'')},url:f.url.value,query:'',market:f.market.value,language:f.language.value,search_location:f.search_location.value})});
   var qd=await qr.json();
   var qs=qd&&qd.success&&Array.isArray(qd.questions)?qd.questions:[];
   var chosen=qs.filter(function(q){return q.text===qd.best_question})[0]||qs.filter(function(q){return q.priority==='OBSERVED_GOOGLE'})[0]||qs.filter(function(q){return q.source==='AI_SUGGESTION'})[0];
   if(chosen&&chosen.text){f.query.value=chosen.text;rememberForm();s.textContent=FT.sQuestion.replace('§',chosen.text+' · '+chosen.label)}
   else s.textContent=FT.sNoQuestion;
  }catch(e){s.textContent=FT.sNoSuggest}
 }
 var gf=null,gi=document.getElementById('gscFile');if(gi&&gi.files&&gi.files[0]){if(gi.files[0].size>3*1024*1024)throw Error(FT.sGscBig);gf={name:gi.files[0].name,content_base64:await gscBase64(gi.files[0])}}
var sf=null,si=document.getElementById('freeSitemapFile');if(si&&si.files&&si.files[0]){if(si.files[0].size>1024*1024)throw Error(FT.sSitemapBig);sf={name:si.files[0].name,content_base64:await gscBase64(si.files[0])}}
var r=await fetch(${js(api)}+'/checks',{signal:timeoutSignal(60000),method:'POST',credentials:'same-origin',headers:OWNER?{'Content-Type':'application/json','X-Requested-With':'growth-free-admin'}:{'Content-Type':'application/json'},body:JSON.stringify({prewrite_ref:new URLSearchParams(location.hash.slice(1)).get('prewrite'),gsc_audit:auditMatches()?AUDIT_TOKEN:null,gsc_file:gf,no_gsc:!gf&&!!(document.getElementById('noGsc')||{}).checked,sitemap_file:sf,sitemap_url:(document.getElementById('freeSitemapUrl')||{}).value||'',key:${js(accessKey)},invite:${js(invite?invite.token:'')},url:f.url.value,query:f.query.value,topic:f.topic?f.topic.value:'',rank_ref:f.rt?f.rt.value:'',lang:f.lang?f.lang.value:'',market:f.market.value,language:f.language.value,search_location:f.search_location.value,email:f.email.value,consent:true,no_tips:f.notips.checked,fresh:!!(f.fresh&&f.fresh.checked),ai_answers:aiStartAnswers()})});
var d=await r.json();if(!d.success)throw Error(d.error||FT.sNoStart);try{var M=JSON.parse(localStorage.getItem('growthFreeResults')||'{}');var savedPage=normPage(document.getElementById('url').value);delete M[savedPage];M[savedPage]=d.result_url;localStorage.setItem('growthFreeResults',JSON.stringify(M))}catch(e){}location.href=d.result_url}
catch(err){s.textContent=err&&(err.name==='AbortError'||err.name==='TimeoutError')?FT.sTimeout:err.message;s.className='error';b.disabled=false;b.classList.remove('is-working');b.removeAttribute('aria-busy');b.classList.add('action-red')}});
</script>`,{...cfg,metaDescription:cfg.indexable===true?t.simpleIntro:null,ownerGuide:owner&&owner.signedIn?ownerGuide('form',lang):''});
}

function resultPage(cfg,api,base,id,key,lang='en',explicitLang=false){
 // Brand, contact link and service text come from the access key of the check (API: offer).
 const q=`?k=${encodeURIComponent(key)}${explicitLang?'&lang='+encodeURIComponent(lang):''}`;
 const languages=FORM_LANGS.map(code=>`<a href="${esc(base+'/r/'+id+'?k='+encodeURIComponent(key)+'&lang='+code)}"${code===lang?' aria-current="page"':''}>${code.toUpperCase()}</a>`).join(' · ');
 return page('Your Growth check result',`
<p><a id="back" href="${esc(base)}">← New check</a></p>
<nav id="growthResultLanguages" aria-label="${esc(({en:'Report language',nl:'Rapporttaal',es:'Idioma del informe'})[lang])}">${languages}</nav>
${lang!=='en'?'<script>'+uiTexts.clientScript(lang)+'</script>':''}
${cfg.completeBrief?require('../free-prewrite.cjs').readableEmbed(lang):''}
<div id="out" class="card free-research-working" aria-live="polite" aria-busy="true"><p class="kicker">Working</p><h1>Checking your page…</h1><div class="research-progress" role="progressbar" aria-label="Research in progress" aria-valuetext="Research in progress"></div><p id="freeResearchLiveStatus" class="muted" role="status">Reading your page…</p><p class="muted">Reading your page and the pages that rank for your search. This usually takes under a minute. You can keep this page open; the link also works later.</p></div>
<script>
var WP_PREVIEW_OWNER=${js(!!cfg.wordPressPreviewOwner)},WP_PREVIEW_ID=${js(id)},WP_PREVIEW_KEY=${js(key)};
var API=${js(api+'/checks/'+id)},Q=${js(q)},CONTACT=${js(cfg.contactUrl)},SERVICE=${js(cfg.serviceText)},BRAND=${js(cfg.brand)},AUTHOR_NAME=${js(cfg.authorName||'')},AUTHOR_IMG=${js(cfg.authorImage||'')},PAGE_LANG=${js(lang)},BRIEFS=${js(!!cfg.completeBrief)};
// The check remembers its language: a link without it (an older link, an e-mail) opens in that language.
function langRedirect(d){try{if(!${js(explicitLang)}&&d&&d.ui_lang&&d.ui_lang!==PAGE_LANG){var u=new URL(location.href);u.searchParams.set('lang',d.ui_lang);location.replace(u.toString());return true}}catch(e){}return false}
function esc(x){return String(x==null?'':x).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
var ENG_STATE={};
function openJourney(id){var el=document.getElementById(id);if(!el)return;if(el.matches('details'))el.open=true;var aiPanel=el.closest('#freeAiResearch');if(aiPanel)aiPanel.open=true;var root=el.closest('details.journey-section')||(el.matches('details.journey-section')?el:null);if(root){document.querySelectorAll('details.journey-section').forEach(function(x){if(x!==root)x.open=false});root.open=true}var rt=el.id==='stepResearch'?el:el.closest('#stepResearch');if(rt){rt.open=true;var pane=el.closest('.rtab-pane');if(pane)rtab(pane.getAttribute('data-tab'))}var inner=el.closest('details.research-details');if(inner)inner.open=true}
// Evidence tabs (Google · AI answers · Search Console): one pane visible at a time.
function rtab(name){document.querySelectorAll('.rtab-pane').forEach(function(p){p.hidden=p.getAttribute('data-tab')!==name});document.querySelectorAll('.rtabs button').forEach(function(b){b.setAttribute('aria-selected',String(b.getAttribute('data-tab')===name))})}
document.addEventListener('click',function(e){if(!e.target.closest('#cmpAiAdd'))return;e.preventDefault();var p=document.getElementById('freeAiResearch');if(p)p.open=true;var f=document.getElementById('aiRecheck');if(f){f.open=true;f.scrollIntoView({block:'start'});var t=document.getElementById('aiText');if(t)t.focus({preventScroll:true})}});
document.addEventListener('click',function(e){var b=e.target.closest('.rtabs button');if(b)rtab(b.getAttribute('data-tab'))});
document.addEventListener('click',function(e){var a=e.target.closest('a[href^="#"]');if(!a)return;var id=a.getAttribute('href').slice(1);if(!id||!document.getElementById(id))return;e.preventDefault();showStep(id,id);if(a.dataset.researchTab)rtab(a.dataset.researchTab)});
// Close other main steps synchronously on a deliberate summary click; never in a delayed toggle event.
// Opening a step closes the others. The step above may be long, so closing it would move the page and leave the
// visitor far below the step they clicked: the clicked step is kept in place (its header at the top of the screen).
document.addEventListener('click',function(e){var s=e.target.closest('details.journey-section > summary');if(!s||s.parentElement.open)return;var before=s.getBoundingClientRect().top;document.querySelectorAll('details.journey-section').forEach(function(x){if(x!==s.parentElement)x.open=false});requestAnimationFrame(function(){var top=s.getBoundingClientRect().top;if(top<0||top>window.innerHeight*0.6)s.scrollIntoView({block:'start'});else if(Math.abs(top-before)>2)window.scrollBy(0,top-before)})},true);
// Every jump to a step keeps the step header in view.
function showStep(id,targetId){openJourney(id);requestAnimationFrame(function(){var el=document.getElementById(targetId||id);if(el)el.scrollIntoView({block:'start'})})}

function aiHtml(a,auto){var x=a.summary,h='<h3 id="ai">AI systems <small>('+esc(x.checked)+' of 5 stored answers'+(x.checked===5?' · all stored':'')+')</small></h3>'+
 '<div class="growth-ai-progress" role="progressbar" aria-label="AI systems checked" aria-valuemin="0" aria-valuemax="5" aria-valuenow="'+esc(x.checked)+'"><span style="width:'+esc(Math.round(Math.min(5,Number(x.checked)||0)*20))+'%"></span></div>';
 if(auto&&auto.gemini){var g=auto.gemini,status=g.status||'UNKNOWN';h+='<p class="note"><strong>Automatic AI research · Gemini with Google Search:</strong> '+(status==='SUCCESS'?'Completed and saved. See Gemini results below.':status==='NOT_CONFIGURED'?'Not configured on this server.':status==='NO_GROUNDED_ANSWER'?'No verifiable source-backed answer was returned.':status==='PROVIDER_UNAVAILABLE'?'The provider was unavailable.':status==='INCOMPLETE'?'The provider returned an incomplete answer.':'No verified automatic answer ('+esc(status)+').')+' ChatGPT, Claude, Perplexity and Copilot are only marked checked when their actual responses are supplied.</p>'}
 h+='<p class="muted"><strong>'+esc(x.headline)+'.</strong> '+esc(x.explanation)+'</p>';
 // Owner 2026-12-20: the provenance paragraph is internal; it is in the research JSON.
 h+='<div class="grid five">'+x.engines.map(function(e){var st=!e.checked?(e.invalid?'INVALID, not counted':'not checked'):e.topic_warning?'check the topic (no shared word with the search term) — counted':!e.verifiable?'no source list pasted — not verified':!e.sources?'no sources given':e.exact_page_cited?'cites this page':e.own_site_cited?'cites your site':'does not cite you';
  return '<div class="eng '+(e.checked&&e.verifiable?(e.own_site_cited?'yes':'no'):'')+'"><strong>'+(e.checked&&e.verifiable?esc(e.sources)+' '+(Number(e.sources)===1?'source':'sources'):'–')+'</strong><small>'+esc(e.label)+'</small><small>'+esc(st)+'</small></div>'}).join('')+'</div><p class="muted">Sources = the source links the AI answer listed; links inside its text are not counted. Not a ranking position.</p>';
 // The cited sites are in the AI table at the top, per point (owner 2026-12-20).
 h+=aiGapHtml(a.gap);
 // Restoring answers from an earlier check only helps when this check has none yet.
 if(!x.checked)h+='<details id="aiImport" class="research-details"><summary>Reuse previously saved AI answers (optional)</summary>'+
  '<p class="muted">A fresh check has its own AI answers. To reuse answers from an earlier Free Growth result, paste its complete result link. The page, customer question and market must be identical. The original answers and dates remain unchanged; these are not new live AI responses.</p>'+
  '<label>Earlier result link<input type="url" id="aiImportUrl" placeholder="https://app.contentscale.site/free-growth/r/..."></label>'+
  '<p><button type="button" id="aiImportBtn" class="ghost">Restore saved AI answers</button> <small role="status" id="aiImportStatus"></small></p></details>';
 var next=x.engines.filter(function(e){return !e.checked})[0]||x.engines[0];
  // Manual research is available directly below the visible five-system status, not under the technical evidence tabs.
 h+='<details id="aiRecheck" class="research-details growth-ai-manual"><summary>'+(x.checked===5?'Research another AI system · Recheck a real answer (optional)':'Research another AI system · Add a real answer ('+(5-x.checked)+' unchecked)')+'</summary><div class="card"><p class="muted">Only check another AI answer if you want to; this never blocks the Google research.</p><ol><li>Choose the AI system.</li><li>Copy the prompt and paste it into a <strong>new chat with web search on</strong>.</li><li>Paste the complete answer below, including the source links.</li></ol>'+
  '<label>AI system<select id="aiEngine">'+x.engines.map(function(e){return '<option value="'+esc(e.id)+'"'+(e.id===next.id?' selected':'')+'>'+esc(e.label)+(e.checked?' ✓':'')+'</option>'}).join('')+'</select></label>'+
  (a.ai_question&&a.ai_question.text?'<p id="aiQuestionAsked"><strong>Question asked:</strong> “'+esc(a.ai_question.text)+'” <small class="muted">· '+esc(a.ai_question.label||'Google')+' · the best real Google question for “'+esc(a.search_term)+'”</small></p>':'')+
  '<label>Prompt (the same for every AI system)<textarea id="aiPrompt" rows="6" readonly>'+esc(a.prompt)+'</textarea></label><p><button type="button" class="ghost" id="aiCopy">Copy prompt</button></p>'+
  '<label>Answer from the AI system<textarea id="aiText" rows="7" maxlength="'+esc(a.max_paste)+'" placeholder="Paste the complete answer here"></textarea></label><p><button type="button" id="aiSave">Analyse answer</button> <small role="status" id="aiStatus"></small></p></div></details>';
 h+='<p class="muted">'+esc(x.caveat)+'</p>';return h}
// AI gap: what the pages AI cites (where it does not cite you) have and your page does not.
function aiGapHtml(g){var inner=aiGapInner(g);return inner?'<div id="aiGapBox">'+inner+'</div>':''}
function aiGapInner(g){if(!g)return '';
 var h='<h3 id="aiGap">What the pages AI cites have that your page does not</h3>';
 if(g.status==='RUNNING')return h+'<p class="muted">The pages AI cites are being read now (your saved AI answers are used, nothing to paste again). The comparison appears here by itself in a moment.</p><span id="aiGapRunning" hidden></span>';
 if(g.status==='FAILED')return h+'<p class="muted">The pages AI cites could not be compared this time. Paste an answer again to retry.</p>';
 if(g.status==='NO_CITED_PAGES')return '';
 if(g.status==='OWN_PAGE_UNREADABLE')return h+'<p class="muted">Your page could not be read just now, so the pages AI cites were not compared with it. Paste an answer again to retry.</p>';
 h+='<p class="muted">For the AI systems that do not cite you: the pages they cite, read and compared with your page. Observations only; add only what is true for your business, in your own words.</p>';
 if(g.status==='NOTHING_READABLE')h+='<p class="muted">None of the cited pages could be read automatically. Open them yourself (links below).</p>';
 if((g.missing_facts||[]).length)h+='<div class="card"><strong>Facts they state and your page does not</strong><ul>'+g.missing_facts.map(function(f){return '<li><strong>'+esc(f.label)+'</strong> <small>— on '+esc(f.sites.join(', '))+'</small>'+(f.example?'<br><small class="muted">'+esc(f.example.site)+': “'+esc(f.example.excerpt)+'”</small>':'')+'</li>'}).join('')+'</ul></div>';
 if((g.missing_topics||[]).length)h+='<div class="card"><strong>Topics they cover and your page does not ('+g.missing_topics.length+')</strong><br><small class="muted">'+(g.topics_basis==='TOPICS_COMPARED'?'Compared by topic: a section on your page that answers the same question counts, also when worded differently.':'Compared by heading words only: check each one, your page may answer it in other words.')+'</small><ul>'+g.missing_topics.map(function(t){return '<li><strong>'+esc(t.topic)+'</strong>'+(t.coverage==='PARTLY'?' <small>(partly on your page)</small>':t.coverage==='UNSURE'?' <small>(not sure: check whether your page answers this)</small>':'')+' <small>— '+esc(t.sites.join(', '))+'</small>'+(t.examples[0]&&t.examples[0].excerpt?'<br><small class="muted">“'+esc(t.examples[0].excerpt)+'”</small>':'')+(t.item_id?'<br><button type="button" class="ghost aiGapAdd" data-item="'+esc(t.item_id)+'">Add this topic to my choice in step 1</button> <small role="status" class="aiGapStatus"></small>':'')+'</li>'}).join('')+'</ul></div>';
 var el=g.elements||{},miss=(el.elements_they_have_and_this_page_lacks||[]).map(function(e){return e.label+' ('+e.ranking_pages_with_it+' of '+e.of+')'}).concat((el.structured_data_they_have_and_this_page_lacks||[]).map(function(e){return 'Structured data: '+e.type+' ('+e.ranking_pages_with_it+' of '+e.of+')'}));
 if(miss.length)h+='<div class="card"><strong>Page elements they have and your page does not</strong><ul>'+miss.map(function(m){return '<li>'+esc(m)+'</li>'}).join('')+'</ul></div>';
 h+='<details class="research-details"><summary>Pages AI cites ('+esc((g.pages||[]).length)+')</summary>'+(g.pages||[]).map(function(p){var m=(p.headings||[]).filter(function(x){return x.status==='MISSING'}).length;
  return '<div class="card"><strong>'+esc(p.site)+'</strong> <small class="muted">· cited by '+esc(p.cited_by.join(', '))+' · '+esc(p.status)+(p.read&&(p.headings||[]).length?' · '+m+' of '+p.headings.length+' heading(s) not on your page':'')+'</small><br><small><a href="'+esc(p.url)+'" target="_blank" rel="noopener noreferrer nofollow">'+esc(p.url)+'</a></small>'+
   ((p.headings||[]).length?'<ul>'+p.headings.map(function(x){return '<li>'+(x.status==='MISSING'?'<strong>'+esc(x.text)+'</strong> <small class="error">· not on your page</small>':x.status==='PARTLY'?esc(x.text)+' <small>· partly on your page</small>':esc(x.text)+' <small class="muted">· on your page</small>')+'</li>'}).join('')+'</ul>':'')+'</div>'}).join('')+'</details>';
 return h}
// While the cited pages are read, only the AI-gap block is refreshed (every 5 s, at most 2 minutes): the rest of the
// page, an open step and a half-pasted answer stay as they are.
var aiGapPoll=null;
function wireAiGap(){if(aiGapPoll){clearTimeout(aiGapPoll);aiGapPoll=null}
 if(document.getElementById('aiGapRunning')){var tries=0;var tick=async function(){tries++;
   try{var d=await (await fetch(API+Q,{cache:'no-store'})).json();var g=d&&d.ai&&d.ai.gap,box=document.getElementById('aiGapBox');
    if(box&&g&&g.status!=='RUNNING'){box.outerHTML=aiGapHtml(g);wireAiGap();return}}catch(e){}
   if(tries<24)aiGapPoll=setTimeout(tick,5000)};aiGapPoll=setTimeout(tick,5000)}
 document.querySelectorAll('.aiGapAdd').forEach(function(b){b.onclick=function(){var box=document.querySelector('.gapPick[value="'+b.getAttribute('data-item').replace(/"/g,'')+'"]'),st=b.parentNode.querySelector('.aiGapStatus');
  if(!box){st.textContent='This topic is not in the list of step 1.';return}if(!box.checked){box.checked=true;box.dispatchEvent(new Event('change',{bubbles:true}))}st.textContent='Added to your choice in step 1.';b.disabled=true}})}
function aiDraftKey(eng){return 'growthFreeAiDraft:'+API+':'+eng}
function wireAi(){wireAiGap();var b=document.getElementById('aiSave');if(!b)return;
 var importBtn=document.getElementById('aiImportBtn');
 if(importBtn)importBtn.onclick=async function(){
  var field=document.getElementById('aiImportUrl'),st=document.getElementById('aiImportStatus'),link=String(field.value||'').trim(),match;
  try{
   var u=new URL(link);
   if(u.protocol!=='https:'||u.origin!==location.origin)throw Error('Use the original Free Growth result URL on this website.');
   var parts=u.pathname.split('/').filter(Boolean);
   match=parts.length===3&&parts[0]==='free-growth'&&parts[1]==='r'&&/^[A-Za-z0-9_-]+$/.test(parts[2])?[null,parts[2]]:null;
   if(!match||!u.searchParams.get('k'))throw Error('Paste a complete Free Growth result link, including its access key.');
   importBtn.disabled=true;st.textContent='Restoring previously saved responses…';
   var r=await fetch(API+'/import-ai'+Q,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({source_id:match[1],source_key:u.searchParams.get('k')})}),data=await r.json();
   if(!r.ok||!data.success)throw Error(data.error||'Could not restore the earlier AI answers');
   st.textContent=data.count?'Restored '+data.count+' earlier response(s), with original capture dates.':'No new responses copied; the answers may already be saved here.';
   var refreshed=await (await fetch(API+Q,{cache:'no-store'})).json();if(refreshed.success&&refreshed.status==='DONE'){render(refreshed);var panel=document.getElementById('freeAiResearch');if(panel)panel.open=true;}
  }catch(err){st.textContent=err.message}
  finally{var current=document.getElementById('aiImportBtn');if(current)current.disabled=false}
 };

 // The answer being pasted is kept in this browser per check and AI system until it is analysed (a refresh loses nothing).
 var ta=document.getElementById('aiText'),sel=document.getElementById('aiEngine');
 var load=function(){try{var v=localStorage.getItem(aiDraftKey(sel.value));if(v&&!ta.value)ta.value=v}catch(e){}};load();
 sel.addEventListener('change',function(){ta.value='';load()});
 ta.addEventListener('input',function(){try{if(ta.value.trim())localStorage.setItem(aiDraftKey(sel.value),ta.value);else localStorage.removeItem(aiDraftKey(sel.value))}catch(e){}});
 document.getElementById('aiCopy').onclick=function(){var t=document.getElementById('aiPrompt');t.select();if(navigator.clipboard)navigator.clipboard.writeText(t.value);this.textContent='Copied ✓'};
 b.onclick=async function(){var st=document.getElementById('aiStatus'),eng=document.getElementById('aiEngine').value,txt=document.getElementById('aiText').value;if(!txt.trim()){st.textContent='Paste the answer first.';return}b.disabled=true;st.textContent='Analysing…';
  try{var r=await fetch(API+'/ai'+Q,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({engine:eng,text:txt})});var x=await r.json();if(!x.success)throw Error(x.error||'Not analysed');
   try{localStorage.removeItem(aiDraftKey(eng))}catch(e){}
   var d=await (await fetch(API+Q,{cache:'no-store'})).json();if(d.status==='DONE'){render(d);showStep('freeAiResearch','freeAiResearch')}else{showAiFirst(d,true);showStep('aiFirst','aiFirst')}}catch(err){st.textContent=err.message;b.disabled=false}}}
function latestAuditHtml(g){
 var a=g&&g.audit_latest;if(!a||!a.period_end||g.latest&&g.latest.period&&g.latest.period.end>=a.period_end)return '';
 var labels=({
  en:['Latest linked GSC Audit period','Clicks','Impressions','Average position','For reference. This period is a before/after measurement only if its dates fit the recorded publication.'],
  nl:['Nieuwste gekoppelde GSC Audit-periode','Klikken','Vertoningen','Gemiddelde positie','Ter referentie. Deze periode telt alleen mee in de voor- en nameting als de datums bij de geregistreerde publicatie passen.'],
  es:['Último periodo vinculado de GSC Audit','Clics','Impresiones','Posición media','Como referencia. Este periodo solo cuenta en la comparación si las fechas coinciden con la publicación registrada.']
 })[PAGE_LANG];
 var totals=a.totals||{};
 return '<p class="note" data-no-translate><strong>'+esc(labels[0])+'</strong> · '+esc(a.period_start)+' – '+esc(a.period_end)+'<br>'+
  [[labels[1],totals.clicks],[labels[2],totals.impressions],[labels[3],totals.position]].map(function(m){return esc(m[0])+' '+esc(m[1]==null?'—':m[1])}).join(' · ')+'<br>'+esc(labels[4])+'</p>';
}
function gscHtml(g,declined){var h='<h3 id="gsc">Search Console <small>(optional)</small></h3>';
 if(g&&g.latest){var L=g.latest,T=L.totals||{};
  h+='<p class="lead"><strong>'+(L.status==='VERIFIED_FOR_PAGE'?'Verified for this page':L.status==='PAGE_TOTALS_ONLY'?'Totals of this page; search terms not page-filtered':'Not verified for this page')+'.</strong> '+esc(L.message)+(L.status==='VERIFIED_FOR_PAGE'&&L.source!=='GSC_REPORT'&&!L.used_in_research?' This export was uploaded after the research (or belongs to a reused result), so it was not used to decide the page improvements. Start a new check and upload it before research to include its search queries.':'')+'</p>';
  h+='<div class="grid"><div><small>Period</small><strong>'+(L.period?esc(L.period.start)+' – '+esc(L.period.end):'not in the export')+'</strong></div><div><small>Clicks</small><strong>'+esc(T.clicks)+'</strong></div><div><small>Impressions</small><strong>'+esc(T.impressions)+'</strong></div><div><small>Average position</small><strong>'+(T.position==null?'–':esc(T.position))+'</strong></div></div>';
  if(T.source==='QUERIES_SUM_UNDERCOUNTS')h+='<p class="muted">Totals are the sum of the search terms; Search Console leaves out rare terms, so the real totals are higher. The ZIP export includes the exact totals.</p>';
  if(L.source==='GSC_REPORT'){h+='<p class="muted">'+esc(L.file_name||'GSC Audit')+' · '+esc({nl:'Paginacijfers uit het auditrapport.',es:'Métricas de esta página del informe.',en:'Page totals from the audit report.'}[typeof PAGE_LANG==='string'?PAGE_LANG:'en']||'Page totals from the audit report.')+'</p>';if(!L.search_term_row)h+='<p class="note">'+esc({nl:'Aanbevolen: upload alleen een paginaspecifieke export als je de prestaties van deze zoekvraag nauwkeurig wilt onderzoeken. Je hoeft niet opnieuw te uploaden om verder te gaan.',es:'Recomendación: exporta esta página si necesitas métricas exactas de la consulta. Puedes continuar sin subir otro archivo.',en:'Recommendation: upload a page-filtered export only if you need exact query metrics. You can continue without another upload.'}[typeof PAGE_LANG==='string'?PAGE_LANG:'en'])+'</p>'}
  if(L.search_term&&!(L.source==='GSC_REPORT'&&!L.search_term_row))h+='<p>'+(L.search_term_row?'Your search term “'+esc(L.search_term)+'”: '+esc(L.search_term_row.impressions)+' impressions, '+esc(L.search_term_row.clicks)+' clicks, position '+esc(L.search_term_row.position==null?'–':L.search_term_row.position)+'.':'Your search term “'+esc(L.search_term)+'” is not in this export (no impressions in this period, or too rare to be listed).')+'</p>';
  if((L.top_queries||[]).length)h+='<h3>Search terms with the most impressions</h3><ol>'+L.top_queries.map(function(q){return '<li>'+esc(q.query)+' <small>— '+esc(q.impressions)+' impressions, '+esc(q.clicks)+' clicks'+(q.position==null?'':', position '+esc(q.position))+'</small></li>'}).join('')+'</ol>';
  if(g.difference&&g.difference.status==='DIFFERENT_TOTALS'){h+='<p class="note">'+esc({nl:'De cijfers verschillen voor dezelfde meetperiode. Controleer de URL, filters en zoektype in GSC voordat je conclusies trekt.',es:'Las cifras difieren para el mismo periodo. Comprueba la URL, los filtros y el tipo de búsqueda en GSC.',en:'Totals differ for the same period. Check the URL, filters and search type in GSC before drawing conclusions.'}[typeof PAGE_LANG==='string'?PAGE_LANG:'en'])+'</p><ul>'+Object.keys(g.difference.differences).map(function(k){var v=g.difference.differences[k];return '<li>'+esc(k)+': GSC Audit '+esc(v.audit)+' · Page export '+esc(v.page)+'</li>'}).join('')+'</ul>'}else if(g.difference&&g.difference.status==='DIFFERENT_PERIODS')h+='<p class="muted">'+esc({nl:'De exports hebben verschillende meetperioden; vergelijk ze niet als gelijke datasets.',es:'Los archivos corresponden a periodos distintos; no son directamente comparables.',en:'The exports cover different periods; they are not directly comparable.'}[typeof PAGE_LANG==='string'?PAGE_LANG:'en'])+'</p>';
  else if(g.difference&&g.difference.status==='INSUFFICIENT_DATA')h+='<p class="muted">'+esc({nl:'Een of meer meetwaarden ontbreken voor de vergelijking.',es:'Faltan uno o más datos para completar la comparación.',en:'One or more measurements are missing from the comparison.'}[typeof PAGE_LANG==='string'?PAGE_LANG:'en'])+'</p>';
  if(g.uploads>1)h+='<p class="muted">'+esc(g.uploads)+' exports uploaded for this check; the latest is shown. All are kept for the comparison after publication.</p>';
 }else if(!(g&&g.audit_latest)){
  if(declined)h+='<p>You indicated at the start that this page has no Search Console data. The research ran without it; nothing else is needed.</p>';
  else h+='<p>No Search Console export uploaded. The check works without it; with an export filtered on exactly this page, the research also uses your real search terms.</p>';
 }
 h+=latestAuditHtml(g);
 h+='<details class="research-details" id="gscUpload"><summary>Upload another Search Console export (optional)</summary><div class="card"><label>Upload a Search Console export (ZIP or CSV)<input id="gscLater" type="file" accept=".zip,.csv,text/csv,application/zip"></label><p class="muted">Performance → filter Page → "Exact URL" → this page → Export → Download CSV. Stored with this check only. The Google research is not run again.</p><p><button type="button" id="gscSave">Upload export</button> <small role="status" id="gscStatus"></small></p></div></details>';
 return h}
function wireGsc(){var b=document.getElementById('gscSave');if(!b)return;
 b.onclick=async function(){var st=document.getElementById('gscStatus'),f=document.getElementById('gscLater').files[0];if(!f){st.textContent='Choose the export file first.';return}
  if(f.size>3*1024*1024){st.textContent='The file is larger than 3 MB. Export only this page.';return}
  b.disabled=true;b.classList.add('is-working');b.setAttribute('aria-busy','true');st.textContent='Reading…';
  try{var c=await new Promise(function(ok,bad){var r=new FileReader();r.onload=function(){ok(String(r.result).split(',')[1]||'')};r.onerror=function(){bad(Error('The file could not be read.'))};r.readAsDataURL(f)});
   var r=await fetch(API+'/gsc'+Q,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({gsc_file:{name:f.name,content_base64:c}})});var x=await r.json();if(!x.success)throw Error(x.error||'Not uploaded');
   var d=await (await fetch(API+Q,{cache:'no-store'})).json();render(d);showStep('gsc','gsc')/* the Search Console tab, not only its step (owner 2026-12-25: "ik zie het niet veranderen") */}catch(err){st.textContent=err.message;b.disabled=false;b.classList.remove('is-working');b.removeAttribute('aria-busy');b.classList.add('action-failed')}}}
var GAPS=null;
var GAP_GROUPS=[];
function exampleText(x){return function(e){return (e.position?'#'+esc(e.position)+' ':'')+esc(e.site)+(e.heading&&e.heading!==x.title?': “'+esc(e.heading)+'”':'')}}
// Step summaries say what is done (✓) or what to do; a finished step closes, the next one opens.
function stepSum(n,title,line,done){return '<summary><span class="journey-num">'+(done?'✓':n)+'</span><span><strong>'+title+'</strong><small'+(done?' class="step-done"':'')+'>'+esc(line)+'</small></span><span class="journey-arrow">⌄</span></summary>'}
// "Do it yourself": what Growth does not write (page elements, structured data, facts only you know, AI visibility work).
// Ticked items are saved with the shared result and move to "Done".
function selfItems(g,d){var out=[],ag=d&&d.ai&&d.ai.gap,acts=(d&&d.ai&&d.ai.summary&&d.ai.summary.visibility_actions)||[];
 ((g&&g.items)||[]).filter(function(x){return x.group==='PAGE_ELEMENT'}).forEach(function(x){var st=x.title.indexOf('Structured data: ')===0?x.title.slice(17):null;
  out.push({id:'el:'+x.id,title:st?'Add structured data (schema): '+st:'Add: '+x.title,why:x.status+(x.ranking_pages?' · on '+x.ranking_pages+(x.of?' of '+x.of:'')+' ranking page(s)':''),src:'g',
   auto:!!(st&&LIVE&&LIVE.schema_types.indexOf(st)>=0),
   steps:st?['Copy the code below. Values marked FILL IN are not on your page: fill them in or remove that line. Never add a value that is not true.','WordPress: paste it in a Custom HTML block on this page, or in WPCode as an HTML snippet that runs only on this page. Rank Math and Yoast can set the same in their Schema settings.','Test it with the Schema Markup Validator (validator.schema.org) and Google’s Rich Results Test (search.google.com/test/rich-results).','Reopen this result afterwards: the item is ticked off by itself as soon as your page has it.']:null,
   code:st&&LIVE&&LIVE.snippets?LIVE.snippets[st]||null:null})});
 var bestOwn=d&&d.content_priorities&&d.content_priorities.best_own_page;
 ((ag&&ag.missing_facts)||[]).forEach(function(f){if(f.key==='price'&&bestOwn){out.push({id:'fact:price-link',title:'Link to your price: '+bestOwn.url,why:'Your price page: '+bestOwn.url+' — it already states your price. Answer the price there; on this page, add one short line that links to it.',src:'ai'});return}out.push({auto:!!(LIVE&&LIVE.facts.indexOf(f.key)>=0),id:'fact:'+f.key,title:'State on your page: '+f.label.toLowerCase(),why:'The pages AI cites state it ('+f.sites.join(', ')+'); your page does not. Only add it when it is true for your business.'+(f.example?' Example from '+f.example.site+': “'+f.example.excerpt+'”':''),src:'ai'})});
 ((ag&&ag.missing_topics)||[]).filter(function(t){return !t.item_id}).forEach(function(t){out.push({id:'aitopic:'+t.topic,title:'Cover on your page: '+t.topic,why:'On the pages AI cites ('+t.sites.join(', ')+'), not on your page. Not in the Google list, so Growth does not write it: add it yourself if it fits.'+(t.examples&&t.examples[0]&&t.examples[0].excerpt?' “'+t.examples[0].excerpt+'”':''),src:'ai'})});
 acts.filter(function(a){return a.id!=='choose_ai_topics'&&a.id!=='compare_cited_pages'}).forEach(function(a){out.push({id:'act:'+a.id,title:a.title,why:a.why,steps:a.steps,src:'ai'})});
 return out}
function selfKey(){return 'growthFreeSelfDone:'+API}
var IMPLEMENTATION={};
function selfDone(){var out={};Object.keys(IMPLEMENTATION).forEach(function(k){if(IMPLEMENTATION[k].done)out[k]=1});return out}
function selfHtml(list){if(!list.length)return '';var done0=selfDone(),isDone=function(x){return !!(done0[x.id]||x.auto)},open=list.filter(function(x){return !isDone(x)}),fin=list.filter(isDone);
 var li=function(x){return '<li><label class="check"><input type="checkbox" class="selfDone" data-id="'+esc(x.id)+'"'+(isDone(x)?' checked':'')+(x.auto?' disabled':'')+'><span><span class="chip '+(x.src==='ai'?'ai">AI':'g">Google')+'</span><strong>'+esc(x.title)+'</strong>'+(x.auto?' <small class="step-done">✓ Found on your page now</small>':'')+'<details class="why"><summary>Why and how</summary><small>'+esc(x.why)+'</small>'+((x.steps||[]).length?'<ol>'+x.steps.map(function(t){return '<li><small>'+esc(t)+'</small></li>'}).join('')+'</ol>':'')+
  (x.code?'<pre class="selfCode" data-no-translate style="white-space:pre-wrap;font-size:12px;background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:10px;max-height:320px;overflow:auto">'+esc(x.code)+'</pre><button type="button" class="ghost selfCopy" data-id="'+esc(x.id)+'">Copy the code</button> <small class="selfCopySt" role="status"></small>':'')+'</details></span></label></li>'};
 return '<div class="card self" id="selfDo"><h3 style="margin-top:0">Do it yourself ('+open.length+' open)</h3><p class="muted">Growth does not write these: they are settings, data or facts only you can confirm. Tick one when it is done.</p><ul style="padding:0">'+open.map(li).join('')+'</ul>'+
  (fin.length?'<details><summary>Done ('+fin.length+')</summary><ul style="padding:0">'+fin.map(li).join('')+'</ul></details>':'')+'</div>'}
// What the live page has now (schema types, facts) and ready code for missing schema: read once per page load.
var LIVE=null,LIVE_D=null;
function loadLive(d){LIVE_D=d;if(LIVE||!d||d.status!=='DONE')return;fetch(API+'/live-page'+Q,{cache:'no-store'}).then(function(r){return r.json()}).then(function(x){if(!x||!x.success)return;LIVE=x;
 var card=document.getElementById('selfDo');if(card&&LAST_SELF){LAST_SELF=selfItems(LIVE_D.summary&&LIVE_D.summary.gaps,LIVE_D);card.outerHTML=selfHtml(LAST_SELF);wireSelf()}
 if(NOW_CTX){var dn=selfDone();NOW_CTX.selfOpen=(LAST_SELF||[]).filter(function(y){return !(dn[y.id]||y.auto)}).length;updateNow(document.querySelectorAll('.gapPick:checked').length)}}).catch(function(){})}
function wireSelf(){document.querySelectorAll('.selfCopy').forEach(function(b){b.onclick=function(e){e.preventDefault();var it=(LAST_SELF||[]).filter(function(x){return x.id===b.getAttribute('data-id')})[0];if(!it||!it.code)return;
  if(navigator.clipboard)navigator.clipboard.writeText(it.code);var st=b.parentNode.querySelector('.selfCopySt');if(st)st.textContent='Copied ✓'}});
 document.querySelectorAll('.selfDone').forEach(function(c){c.onchange=async function(){var id=c.getAttribute('data-id'),it=(LAST_SELF||[]).find(function(x){return x.id===id}),checked=c.checked;if(!it)return;c.disabled=true;try{var response=await fetch(API+'/implementation'+Q,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:id,title:it.title,done:checked})});var data=await response.json();if(!response.ok||!data.success)throw Error(data.error||'Not saved');IMPLEMENTATION=data.implementation;var pub=document.getElementById('pubNote');if(pub&&!pub.value&&data.note_suggestion)pub.value=data.note_suggestion}catch(e){c.checked=!checked;c.disabled=false;alert('Could not save the task. Please try again.');return}
 var card=document.getElementById('selfDo');if(card&&LAST_SELF){card.outerHTML=selfHtml(LAST_SELF);wireSelf()}}})}
var LAST_SELF=null;
var legacyImporting=false;
async function importLegacyDone(){if(legacyImporting)return;var saved;try{saved=JSON.parse(localStorage.getItem(selfKey())||'{}')}catch(e){return}var pending=(LAST_SELF||[]).filter(function(x){return saved[x.id]&&!Object.prototype.hasOwnProperty.call(IMPLEMENTATION,x.id)&&!x.auto});if(!pending.length)return;if(!confirm('Import '+pending.length+' previously checked tasks from this browser as editor confirmations? This does not verify publication.'))return;legacyImporting=true;try{for(var it of pending){var response=await fetch(API+'/implementation'+Q,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:it.id,title:it.title,done:true})});var data=await response.json();if(!response.ok||!data.success)throw Error('Import failed');IMPLEMENTATION=data.implementation;delete saved[it.id];localStorage.setItem(selfKey(),JSON.stringify(saved));var pub=document.getElementById('pubNote');if(pub&&!pub.value&&data.note_suggestion)pub.value=data.note_suggestion}}catch(e){alert('Some tasks could not be imported. Reopen the result to retry.')}finally{legacyImporting=false;var card=document.getElementById('selfDo');if(card&&LAST_SELF){card.outerHTML=selfHtml(LAST_SELF);wireSelf()}}}
// One topic card: title and labels, one line of action; everything else behind "Why?".
function gapCard(x,aiOn,reviewOnly){var why=[];
 if(x.priority&&x.priority.why)why.push('Why: '+x.priority.why.join(' · '));
 if(x.growth_potential&&x.growth_potential.search_demand)why.push(x.growth_potential.search_demand.status==='NOT_MEASURED'?'Search demand: not measured (not low)':x.growth_potential.search_demand.note);
 (x.possible_overlap||[]).forEach(function(o){why.push('May overlap with “'+o.title+'” (shared words, not confirmed)')});
 var ex=(x.examples||[]).map(exampleText(x));
 return '<label class="check card gap"><input type="checkbox" class="gapPick" value="'+esc(x.id)+'"><span>'+(x.recommended&&!reviewOnly?'<span class="chip rec">Recommended</span>':'')+'<span class="chip g">Google'+(x.ranking_pages?' · '+esc(x.ranking_pages)+' page'+(x.ranking_pages>1?'s':''):'')+'</span>'+(aiOn?'<span class="chip ai">AI cites this too</span>':'')+'<br><strong>'+esc(x.title)+'</strong>'+
  '<br><small>'+esc(x.priority&&x.priority.suggested_action?x.priority.suggested_action:x.status)+'</small>'+
  (why.length||ex.length?'<details class="why"><summary>Why?</summary>'+why.map(function(t){return '<small>'+esc(t)+'</small><br>'}).join('')+(x.your_section?'<small>Closest on your page: “'+esc(x.your_section)+'”</small><br>':'')+(ex.length?'<small>Seen on: '+ex.join(' · ')+'</small>':'')+'</details>':'')+'</span></label>'}
function gapsHtml(g,w,d){if(!g||g.status!=='OBSERVED')return '';GAP_GROUPS=(g.groups||[]).map(function(x){return [x.id,x.label]});
 var rankingProblem=rankingEvidenceProblem(d&&d.summary);
 var reviewOnly=!!(d&&d.summary&&['DATA_BLOCKED','NO_CHANGE'].includes(d.summary.decision));
 var chosen=(d&&d.selected_item_ids||[]).length,aiIds={};((d&&d.ai&&d.ai.gap&&d.ai.gap.missing_topics)||[]).forEach(function(t){if(t.item_id)aiIds[t.item_id]=1});
 var h='<details id="stepReview" class="journey-section">'+stepSum(1,'Choose what AI writes into your page',chosen?chosen+' topic(s) chosen':'Only needed if you want AI to write the text',chosen>0)+'<div class="journey-body"><h2 id="gaps">Choose what AI writes into your page</h2><p class="muted">Tick the topics AI should write into your page. The recommended ones are ticked when you start.</p>';
 if(g.writing_allowed===false&&g.evidence)h+='<p class="note"><strong>No section is proposed or written:</strong> '+esc(g.evidence.plain_reason||g.evidence.reason)+'</p>';
 if(!g.items.length)return h+'</div></details><details id="stepPrepare" class="journey-section">'+stepSum(2,'Write with AI','Nothing to write: no content differences',false)+'<div class="journey-body"><p class="muted">No editable content differences are available.</p></div></details>';
 var writ=g.items.filter(function(x){return x.group!=='PAGE_ELEMENT'&&x.group!=='NOT_RELEVANT'});
 var order=function(a,b){return (b.recommended?1:0)-(a.recommended?1:0)||(aiIds[b.id]?1:0)-(aiIds[a.id]?1:0)};
 var rec=reviewOnly?[]:writ.filter(function(x){return x.recommended||aiIds[x.id]}).sort(order),rest=reviewOnly?writ:writ.filter(function(x){return !(x.recommended||aiIds[x.id])});
 if(reviewOnly)h+='<p class="note"><strong>Ideas, not advice:</strong> '+esc(rankingProblem?rankingProblem.line:'the top Google pages do not agree on these topics. Tick one only if you know it belongs on your page.')+'</p>';
 if(rec.length){h+='<h3>Start here ('+rec.length+')</h3>';rec.forEach(function(x){h+=gapCard(x,!!aiIds[x.id])})}
 GAP_GROUPS.forEach(function(gr){var list=rest.filter(function(x){return x.group===gr[0]});if(!list.length)return;
  h+='<h3>'+esc(gr[1])+' ('+list.length+')</h3>';list.forEach(function(x){h+=gapCard(x,false,reviewOnly)})});
 h+='<p><strong id="gapCount">0 selected</strong> <small class="muted">· choices saved, not automatically approved or verified</small> <span id="gapStatus" class="muted"></span></p><p>'+(w&&w.allowed&&w.remaining>0&&!reviewOnly&&g.writing_allowed!==false?'<button type="button" id="gapAutoDraft" class="action-blue">Automatically prepare verified H2 drafts (optional)</button> ':'')+'<button type="button" id="gapAll" class="ghost">Include all H2 topics</button> <button type="button" id="gapNone" class="ghost">Clear</button> <small>A CMS package is limited to 12 reviewed text sections.</small></p>';
 // The next action sits right under the choice: write the chosen H2s with AI, or the exact reason why that is not possible.
 h+='<div id="nextWrite" class="card" aria-live="polite"></div>';
 // Seen, but nothing to do now: unique content to keep, and topics that probably do not fit this search.
 var nr=g.items.filter(function(x){return x.group==='NOT_RELEVANT'}),uq=g.unique_content||[];
 if(nr.length||uq.length)h+='<details class="research-details" id="alsoSeen"><summary>Also seen ('+(nr.length+uq.length)+') — nothing to do now</summary>'+(uq.length?'<h3>Only on your page — keep it ('+uq.length+')</h3><ul>'+uq.map(function(x){return '<li>'+esc(x.heading)+'</li>'}).join('')+'</ul><p class="muted">Not on the ranking pages read (compared by heading words). Unique is not proof that it is correct or strong; it is not rewritten.</p>':'')+(nr.length?'<h3>Probably not relevant to this search ('+nr.length+')</h3><p class="muted">Not proposed and not written. Tick one only if you know it belongs on this page.</p>'+nr.map(function(x){return gapCard(x,false,reviewOnly)}).join(''):'')+'</details>';
 var hasText=!!(w&&w.last&&(w.last.sections||[]).length);
 h+='</div></details><details id="stepPrepare" class="journey-section">'+stepSum(2,'Write with AI',hasText?'Text written for '+w.last.sections.length+' topic(s) — check it and download the CMS package':'AI writes the chosen topics; you check them',hasText)+'<div class="journey-body"><h2 id="prepare">Write with AI</h2><p class="muted">'+((reviewOnly||g.writing_allowed===false)?(rankingProblem?esc(rankingProblem.line):'AI does not write text for this check: the top Google pages do not agree on what is missing. Use the list at the top, or the brief at the bottom of this page.'):!w||!w.allowed?'Write with AI is not switched on for this link. Use the list at the top, or the brief at the bottom of this page.':w.remaining<=0?'The automatic writing limit for this check has been reached. Previously prepared copy remains available for review.':'Generate draft text for evidence-supported selected topics using AI, then review it before creating the CMS package.')+'</p>';
 if(w&&!w.allowed&&w.owner_login_available&&w.remaining>0&&g.writing_allowed!==false&&!reviewOnly)h+='<div class="card" id="ownerUnlock"><strong>Owner access · Write with AI</strong><p class="muted">Sign in with your existing Free Growth admin key. No new password or check is required. Your selected H2s are kept.</p><form id="ownerUnlockForm" autocomplete="off"><label for="ownerUnlockKey">Admin key (stored in Railway)</label><input id="ownerUnlockKey" type="password" autocomplete="current-password" required minlength="16"><p><button type="submit" id="ownerUnlockButton" class="action-blue">Unlock Write with AI</button> <small id="ownerUnlockStatus" role="status"></small></p></form></div>';
 if(w&&w.allowed&&w.owner_unlocked)h+='<p class="note"><strong>Owner mode enabled.</strong> Write with AI is unlocked for this check. No visitor permissions were changed.</p>';
 if(w&&w.allowed&&w.remaining>0&&g.writing_allowed!==false&&!reviewOnly)h+='<p><button type="button" id="gapWrite" class="action-blue" disabled>Write the chosen H2s with AI (up to '+esc(w.remaining*4)+' more H2s for this check)</button> <small class="muted">AI writes 4 H2s per round; this check has '+esc(w.remaining)+' round(s) left, so up to '+esc(w.remaining*4)+' H2s. One click uses as many rounds as needed. You check everything before download. Nothing is published.</small><br><strong role="status" id="gapWriteStatus" aria-live="polite"></strong></p>';
 h+='<div id="gapWritten"></div><div id="pkgBox"></div></div></details>';
 return h}
function writtenHtml(r){if(!r)return '';var h='<h3>Concepts for your selection</h3><p class="note">'+esc(r.note||'')+'</p>';
 (r.sections||[]).forEach(function(x){var fl=(x.flags||[]).filter(function(f){return f.sentence}).map(function(f){return f.sentence});
  h+='<div class="card"><strong>'+esc(x.h2)+'</strong><br><small>'+(x.status==='FLAGGED_FOR_EDITOR'?'Flagged: '+x.flags.length+' item(s) to rewrite or remove':x.status==='MARKED_NO_SOURCE_TEXT'?'Marked: no competitor text behind it':'Concept for review')+(x.item_title?' · for “'+esc(x.item_title)+'”':'')+(x.run?' · run '+esc(x.run):'')+(x.placement&&x.placement.section_heading?' · place '+(x.placement.mode==='EXTEND_SECTION'?'inside':'after')+' “'+esc(x.placement.section_heading)+'”':' · you choose the place')+'</small>';
  if(x.basis)h+='<br><small>Answers: “'+esc(x.basis.answers)+'” · basis: '+esc(String(x.basis.evidence_level||'').toLowerCase().split('_').join(' '))+((x.basis.competitor_evidence||[]).length?' · sources: '+x.basis.competitor_evidence.map(function(e){return esc(e.site)}).join(', '):'')+'</small>'+(x.basis.warning?'<p class="note">'+esc(x.basis.warning)+'</p>':'');
  (x.paragraphs||[]).forEach(function(p){var out=esc(p);fl.forEach(function(f){out=out.split(esc(f)).join('<mark class="conceptJump" role="link" tabindex="0" style="cursor:pointer" title="Change it in the CMS package below" data-sentence="'+esc(f)+'">'+esc(f)+'</mark>')});h+='<p>'+out+'</p>'});
  if((x.flags||[]).length)h+='<ul>'+x.flags.map(function(f){return '<li>'+(f.sentence?'“'+esc(f.sentence)+'” — ':'Whole section — ')+esc(f.reason)+'</li>'}).join('')+'</ul>';
  if(fl.length)h+='<p class="note">These sentences are changed in the <strong>CMS package below</strong>, not here: AI replaces them there automatically (checked), or click a yellow sentence to change it yourself.</p>';
  var si=x.style_issues||[];
  h+='<label class="check"><input type="checkbox" class="gapRewrite" value="'+esc(x.item_id)+'"'+(si.length?' checked':'')+'><span>Write this H2 again with AI'+(si.length?' — ticked for you: '+si.map(function(i){return (i.problem==='OPENING_FILLER'?'weak opening':i.problem==='MIXED_LANGUAGE'?'mixed language':'advice for a team')+' “'+esc(i.sentence)+'”'}).join('; '):'')+'</span></label>';
  h+='</div>'});
 (r.not_written||[]).forEach(function(x){h+='<p class="muted">Not written: '+esc(x.title)+' — kept for the next run, or write it yourself.</p>'});
 if((r.pending||[]).length)h+='<p class="note">Still to write from your selection ('+r.pending.length+'): '+r.pending.map(function(x){return esc(x.title)}).join(' · ')+'. Click write again for the next ones.</p>';
 (r.unlinked_sections||[]).forEach(function(x){h+='<p class="muted">Not linked to a selected item and not used: “'+esc(x.h2)+'” — '+esc(x.reason)+'</p>'});
 if(r.reason&&!(r.sections||[]).length)h+='<p class="muted">'+esc(r.reason)+'</p>';
 return h}
function wireCompleteBrief(g,s,d){
 var copy=document.getElementById('briefCopyAll'),dl=document.getElementById('briefDownloadAll'),status=document.getElementById('briefExportStatus');
 if(!copy||!dl||!g)return;
 function full(){return gapBrief(g,s,true,d).text}
 copy.onclick=async function(){try{await navigator.clipboard.writeText(full());status.textContent='Complete editorial brief copied, including priorities, observations and sources.'}catch(e){status.textContent='Copy unavailable; use Download complete brief.'}};
 dl.onclick=function(){var text=full(),url=URL.createObjectURL(new Blob([text],{type:'text/markdown;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download='growth-complete-editor-brief.md';document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(url)},2000);status.textContent='Complete brief downloaded. No topic selection required.'};
}
function gapBrief(g,s,all,d){var picked={},o=outcomeOf(s,d||{});if(!all)document.querySelectorAll('.gapPick:checked').forEach(function(c){picked[c.value]=1});
 var items=all?g.items.filter(function(x){return x.group!=='NOT_RELEVANT'}):g.items.filter(function(x){return picked[x.id]});
 var aq=d&&d.ai&&d.ai.ai_question&&d.ai.ai_question.text?String(d.ai.ai_question.text):'';
 var L=['# Complete Growth editorial brief: '+s.url,'','Search term: '+(s.checked.search_term||'—')].concat(aq&&aq.toLowerCase()!==String(s.checked.search_term||'').toLowerCase()?['AI systems were asked: “'+aq+'” (Google’s own question for this search term)']:[]).concat(['Outcome: '+o.title,o.line].concat(d&&d.content_priorities&&d.content_priorities.best_own_page?['',d.content_priorities.best_own_page.line]:[]).concat(['',all?'Complete research dossier — no manual topic selection required.':'Selected topics only.','Ranking pages compared: '+g.ranking_pages_read,'Only verified content opportunities may be published. Unverified findings are research observations; no ranking or AI citation outcome is guaranteed.','']));
 if(all&&d&&d.content_priorities)prioritiesText(d.content_priorities).forEach(function(l){L.push(l)});
 var handoff=all?prewriteAdditions(d):null;
 if(handoff){
  L.push('## '+handoff.t.title,'',handoff.t.note,'');
  handoff.items.forEach(function(x){L.push(x.position+'. '+handoff.t.gap+' — '+x.gap+' · '+handoff.t.add+' — '+x.add)});
  L.push('');
 }
 GAP_GROUPS.forEach(function(gr){var list=items.filter(function(x){return x.group===gr[0]});if(!list.length)return;L.push('## '+gr[1],'');
  list.forEach(function(x){L.push('### '+x.title+(x.recommended?' — editorial priority':' — research observation'), '');
   L.push('  - Editorial assessment: '+(x.recommended?'Verified research priority':'Observation only; not approved as content advice'));
   L.push('  - Placement on the existing page: '+(x.placement&&x.placement.section_heading?'Near '+x.placement.section_heading:x.your_section?'Near '+x.your_section:'Confirm the relevant section before editing'));
   L.push('  - Editor instruction: '+(x.recommended?(x.priority&&x.priority.suggested_action||'Write a source-supported answer in the existing relevant section; verify every business claim.'):'Do not publish this observation until intent, source evidence and business claims are confirmed.'));
   if(x.priority&&x.priority.why)L.push('  - Supporting reasoning: '+x.priority.why.join(' · '));
   L.push('  - Potential ranking impact: '+(x.growth_potential&&x.growth_potential.search_demand&&x.growth_potential.search_demand.note||'Not measured; requires Search Console/position tracking'));
   L.push('  - Potential AI citation impact: Not measured for this topic unless actual AI source-backed answers establish a link');
   (x.examples||[]).forEach(function(e){L.push('  - '+(e.position?'Google position #'+e.position+' ':'')+e.site+(e.heading?': “'+e.heading+'”':'')+(e.url?' — Source: '+e.url:'')+(e.excerpt?' — Excerpt: '+e.excerpt:''))})});L.push('')});
 if((g.unique_content||[]).length){L.push('## Unique content worth reviewing and preserving','');g.unique_content.forEach(function(x){L.push('- '+x.heading)});L.push('')}
 if((LAST_SELF||[]).length){var dn=selfDone();L.push('## To do yourself (not written by Growth)','');LAST_SELF.forEach(function(x){L.push('- ['+(dn[x.id]?'x':' ')+'] '+x.title+' — '+x.why)});L.push('')}
 L.push('## Implementation Report — return after doing the work','','Return a standalone JSON object, without Markdown fences. Record actual changes only, not recommendations. Use the exact page URL. Never invent a publication time, commit, evidence or live verification. If publication is not confirmed, use implemented or not_published and null published_at. The editor imports this report and confirms the publication separately.','',JSON.stringify({schema:'contentscale.implementation.v1',url:s.url,status:'not_published',published_at:null,summary:'Replace with actual changes in 1–500 characters',change_types:['content'],evidence:null},null,2),'','Allowed change_types: content, technical_seo, schema, geo, ux, general. For confirmed publication use status published and the actual UTC time YYYY-MM-DDTHH:mm:ssZ. Evidence may contain a commit reference or deployment proof, if available.','');
 L.push('Ranking pages compared:');(g.ranking_pages||[]).forEach(function(p){L.push('- '+(p.position?'#'+p.position+' ':'')+p.url)});
 if(all){
  var answers=d&&d.ai&&d.ai.saved_answers||[];
  L.push('','## Saved AI answers and cited sources','');
  L.push('These are the actual responses saved for this check (or explicitly reused from an earlier result). Their original capture dates are preserved. These are not fresh AI results, verified positions, or guarantees of citation.');
  if(!answers.length)L.push('No AI answers are saved for this check. AI visibility is unknown.');
  answers.forEach(function(a){L.push('','### '+a.engine+' — captured '+(a.created_at||'date unavailable'),'',a.raw_text||'(no saved answer text)','')});
  L.push('','AI engines without saved answers are unchecked, not zero citations. Verify claims and source URLs independently before using them in publication.');
 }
 return {count:items.length,text:L.join('\\n')}}
// Pop-up before writing when no AI answer was analysed for this check: the editor checks AI first or continues without.
function freeAiGate(d){var a=d&&d.ai;if(!a||(a.summary&&a.summary.checked>0))return Promise.resolve('WITH_AI');
 return new Promise(function(resolve){var dlg=document.createElement('dialog');dlg.className='growth-ai-gate';
  dlg.innerHTML='<h2>No AI answers for “'+esc(a.search_term)+'”</h2><p>No AI answer was analysed for this check. Without one, the concepts rest on Google and the ranking pages only; whether AI systems cite your page for this search is unknown.</p><p><button type="button" data-v="first">Check AI answers first</button> <button type="button" class="ghost" data-v="without">Continue without AI check</button></p>';
  var done=function(v){try{dlg.close()}catch(e){}dlg.remove();resolve(v)};
  dlg.addEventListener('click',function(e){var b=e.target.closest('button[data-v]');if(!b)return;if(b.getAttribute('data-v')==='first'){done(null);var el=document.getElementById('ai');if(el)el.scrollIntoView()}else done('WITHOUT_AI')});
  dlg.addEventListener('cancel',function(e){e.preventDefault();done(null)});
  document.body.appendChild(dlg);if(typeof dlg.showModal==='function')dlg.showModal();else dlg.setAttribute('open','');dlg.querySelector('button').focus()})}
// Step 4: the same CMS package (ZIP) as the Tracker, from the concepts. The editor edits, approves and downloads; nothing is published.
var PKG_SHA='';
var PKG_FLAGS={},PKG_FLAG_REASONS={};
function pkgHtml(r){var list=(r&&r.sections)||[];PKG_FLAGS={};PKG_FLAG_REASONS={};list.forEach(function(x){var seen={};PKG_FLAG_REASONS[String(x.item_id)]=(x.flags||[]).filter(function(f){return f.sentence}).map(function(f){return {sentence:f.sentence,reason:f.reason||''}});PKG_FLAGS[String(x.item_id)]=(x.flags||[]).filter(function(f){return f.sentence&&!seen[f.sentence]&&(seen[f.sentence]=1)}).map(function(f){return f.sentence})});if(!list.length)return '';
 var h='<h2 id="pkg">CMS package for your editor</h2><p class="lead">The same package as the Tracker: approved text, exact placement on your page, SEO title and description, and a measurement plan. Edit the text, remove what you do not want, approve and download. Nothing is published.</p>';
 h+='<p class="muted" id="pkgSource">Reading your page as it is live now…</p><div class="cms-button-row"><button type="button" id="pkgIncludeAll" class="cms-action-unavailable" disabled>Include all prepared H2s</button> <button type="button" id="pkgExcludeAll" class="cms-action-unavailable" disabled>Exclude all</button></div><small id="pkgBulkStatus" role="status" class="cms-status">Checking prepared content…</small>';
 list.forEach(function(x){var id=esc(x.item_id),fl=(x.flags||[]).filter(function(f){return f.sentence});
  h+='<div class="card"><label class="check"><input type="checkbox" class="pkgUse" data-id="'+id+'"'+(x.empty?'':' checked')+'><span>Include H2'+(x.empty?' (no researched text: excluded by default)':' · prepared text available')+'</span></label>'+
   '<label>Heading (H2)<input class="pkgH2" data-id="'+id+'" maxlength="200" value="'+esc(x.h2)+'"></label>'+
   '<details class="research-details pkg-edit"><summary>'+(x.empty?'No researched draft · Optional: add verified text yourself':'Review or edit prepared text')+'</summary><label>Section text (blank line separates paragraphs)<textarea class="pkgText" data-id="'+id+'" rows="7"'+(x.empty?' placeholder="Only enter facts you can verify; no draft was produced."':'')+'>'+esc((x.paragraphs||[]).join('\\n\\n'))+'</textarea></label></details>'+
   '<small class="muted">'+(x.placement&&x.placement.section_heading?'Placement: '+(x.placement.mode==='EXTEND_SECTION'?'inside':'after')+' “'+esc(x.placement.section_heading)+'”':'Placement: the editor chooses')+'</small>'+
   (fl.length?'<div class="pkgFlags" data-id="'+id+'"><p class="note"><strong>Check before downloading:</strong> for each sentence, rewrite it in the text, keep it when it is true for your business, or remove it.</p><ul>'+(PKG_FLAGS[String(x.item_id)]||[]).map(function(sent,fi){var why=fl.filter(function(f){return f.sentence===sent}).map(function(f){return f.reason}).filter(function(v,k,a){return a.indexOf(v)===k});return '<li data-fi="'+fi+'"><mark class="pkgFlagText">'+esc(sent)+'</mark> <small>— '+esc(why.join(' · '))+'</small><div class="pkgFlagState"></div></li>'}).join('')+'</ul></div>':'')+'</div>'});
 h+='<label class="check"><input type="checkbox" id="pkgPersonal"><span><strong>This page presents me as a person</strong> (a personal brand, for example you as a specialist): “I” and “my” are allowed in the title, description and text.</span></label>';
 h+='<label for="pkgTitle">SEO title</label><input id="pkgTitle" maxlength="100">';
 h+='<label for="pkgMeta">Meta description</label><textarea id="pkgMeta" rows="2" maxlength="220"></textarea>';
 h+='<label for="pkgCms">Website system (CMS)</label><select id="pkgCms"><option value="generic">Other / not sure</option><option value="wordpress">WordPress</option><option value="wix">Wix</option><option value="webflow">Webflow</option><option value="squarespace">Squarespace</option><option value="custom">Custom built</option></select>';
 h+='<details id="pkgLinkWrap" hidden><summary>Verified internal link (optional)</summary><label for="pkgLinkUrl">Page of this website to link to</label><input id="pkgLinkUrl" type="url" placeholder="https://" list="pkgLinkChoices"><datalist id="pkgLinkChoices"></datalist><small id="pkgLinkHelp" class="muted"></small><label for="pkgLinkLabel">Link words (what the reader clicks)</label><input id="pkgLinkLabel" maxlength="120"></details>';
 h+='<label class="check"><input type="checkbox" id="pkgApprove"><span>I reviewed the page, the sections and the link. Every statement is true for this business.</span></label>';
 h+='<p><button type="button" id="pkgDownload" class="action-blue">Download CMS package (ZIP)</button> <span id="pkgStatus" class="muted"></span></p><div id="pkgIssues"></div>';
 return h}
function pkgInput(){var out=[];document.querySelectorAll('.pkgUse').forEach(function(c){if(!c.checked)return;var id=c.getAttribute('data-id');
  var h2=document.querySelector('.pkgH2[data-id="'+id+'"]'),t=document.querySelector('.pkgText[data-id="'+id+'"]');out.push({item_id:id,h2:h2?h2.value:'',text:t?t.value:''})});
 return {cms:document.getElementById('pkgCms').value,seo_title:document.getElementById('pkgTitle').value,meta_description:document.getElementById('pkgMeta').value,
  sections:out,link:{url:document.getElementById('pkgLinkUrl').value,label:document.getElementById('pkgLinkLabel').value},editor_approved:document.getElementById('pkgApprove').checked,confirmed_sentences:Object.keys(PKG_KEPT).reduce(function(a,id){Object.keys(PKG_KEPT[id]||{}).forEach(function(s){a.push({item_id:id,sentence:s})});return a},[]),personal_voice:!!(document.getElementById('pkgPersonal')||{}).checked,source_sha256:PKG_SHA}}
// Title or description in the first person ("my", "I"): AI rewrites them as the service and says so; without AI the
// field is marked with the exact word to change.
function metaNote(id,text,bad){var f=document.getElementById(id);if(!f)return;var n=document.getElementById(id+'Voice');if(!n){n=document.createElement('small');n.id=id+'Voice';f.insertAdjacentElement('afterend',n)}n.textContent=text;n.className=bad?'error':'muted';f.style.borderColor=bad?'#ef4444':''}
function personalOn(){var c=document.getElementById('pkgPersonal');return !!(c&&c.checked)}
function clearVoice(){['pkgTitle','pkgMeta'].forEach(function(id){var n=document.getElementById(id+'Voice');if(n)n.remove();var f=document.getElementById(id);if(f)f.style.borderColor=''})}
// "I"/"my" in the title or description: the visitor chooses — this page presents a person (keep it), or AI rewrites it
// as the service (checked, see suggestServiceMeta). Nothing is changed without that choice.
async function pkgFixVoice(hint,rewrite){if(personalOn())return clearVoice();var t=document.getElementById('pkgTitle'),m=document.getElementById('pkgMeta');if(!t||!m||(hint&&!hint.title&&!hint.meta))return;
 var x=null;if(rewrite||!hint){try{x=await (await fetch(API+'/meta-suggest'+Q,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({seo_title:t.value,meta_description:m.value,check_only:!rewrite})})).json()}catch(e){}}
 var v=(x&&x.voice)||hint||{};if(!v.title&&!v.meta)return clearVoice();
 if(rewrite&&x&&x.status==='SUGGESTED'){clearVoice();if(v.title){t.value=x.title;metaNote('pkgTitle','Rewritten by AI as the service (it said “'+v.title+'”). Check it.',false)}if(v.meta){m.value=x.meta_description;metaNote('pkgMeta','Rewritten by AI as the service (it said “'+v.meta+'”). Check it.',false)}return}
 var why=rewrite?' AI could not rewrite it safely; change it yourself.':'';
 [['pkgTitle',v.title],['pkgMeta',v.meta]].forEach(function(a){if(!a[1])return;metaNote(a[0],'Says “'+a[1]+'”. Does this page present you as a person? Tick “This page presents me as a person” above. Otherwise write it as the service.'+why,true);
  var n=document.getElementById(a[0]+'Voice');if(n&&!rewrite){var b=document.createElement('button');b.type='button';b.className='ghost';b.textContent='Rewrite as the service with AI';b.style.marginLeft='8px';b.onclick=function(){pkgFixVoice(null,true)};n.appendChild(b)}})}
async function pkgReadSource(){var el=document.getElementById('pkgSource');if(!el)return;
 try{var r=await fetch(API+'/package-source'+Q,{cache:'no-store'});var x=await r.json();if(!x.success)throw Error(x.error||'Not read');PKG_SHA=x.source.source_sha256;
  var t=document.getElementById('pkgTitle'),m=document.getElementById('pkgMeta');if(t&&!t.value)t.value=x.source.title||'';
  // Internal link: pages of this site that the page already links to; choosing one fills in the page's own link words.
  var links=x.source.internal_links||[],dl=document.getElementById('pkgLinkChoices'),lu=document.getElementById('pkgLinkUrl'),ll=document.getElementById('pkgLinkLabel'),lh=document.getElementById('pkgLinkHelp');
  if(dl){dl.innerHTML=links.map(function(l){return '<option value="'+esc(l.url)+'">'+esc(l.label)+'</option>'}).join('')}
  var linkWrap=document.getElementById('pkgLinkWrap');if(linkWrap)linkWrap.hidden=!links.length;
  if(lh)lh.textContent=links.length?'Verified same-site HTTPS 200 destinations. Redirects resolve directly to the final URL; leave blank if not needed.':'';

  // Chosen automatically: the page of this site that fits the written sections best (a service or contact page counts a
  // little more). Shown in the fields, so the visitor sees it and can change or empty it.
  var sl=x.source.suggested_link;if(sl&&lu&&ll&&!lu.value.trim()&&!ll.value.trim()){lu.value=sl.url;ll.value=sl.label;var dt=lu.closest('details');if(dt)dt.open=true;
   if(lh)lh.textContent='Chosen automatically: '+(sl.reason==='OFFER_PAGE'?'the page where you offer this help':'the page that fits these sections best')+'. The package puts the link in the section that fits it. Change or empty the field if another page is better.'}
  if(lu&&ll&&!lu.dataset.wired){lu.dataset.wired='1';lu.addEventListener('change',function(){var hit=links.filter(function(l){return l.url===lu.value.trim()})[0];if(hit&&!ll.value.trim())ll.value=hit.label})}if(m&&!m.value){m.value=x.source.meta_description||'';if(x.source.meta_description_source==='FIRST_PARAGRAPH'&&m.value){var mh=document.getElementById('pkgMetaHelp');if(!mh){mh=document.createElement('small');mh.id='pkgMetaHelp';mh.className='muted';m.insertAdjacentElement('afterend',mh)}mh.textContent='Your page has no meta description; this one is taken from its first paragraph. Check it.'}}
  el.textContent='Original page read now: “'+(x.source.title||x.source.url)+'”, '+x.source.headings.length+' heading(s). The package is refused if the page changes before the download.';(function(){var pc=document.getElementById('pkgPersonal');if(pc&&x.source.speaks_as_person&&!pc.dataset.touched){pc.checked=true;var n=document.getElementById('pkgPersonalNote');if(!n){n=document.createElement('small');n.id='pkgPersonalNote';n.className='muted';pc.parentNode.insertAdjacentElement('afterend',n)}n.textContent='Ticked for you: your page already speaks as a person (“I”, “my”), so that voice is kept. Untick it if this page should speak as a company.'}})();pkgFixVoice(x.voice)}
 catch(err){el.innerHTML=esc(err.message)+' <button type="button" class="ghost" id="pkgReread">Read again</button>';var b=document.getElementById('pkgReread');if(b)b.onclick=pkgReadSource}}
// Flagged sentences: one click removes the exact sentence from the section text (nothing else); "Remove all" does that for
// every flagged sentence still in an included section. A section that is not included shows its warnings as not applicable.
// Find a sentence in the package editor (section text first, then the heading fields) and select it there. A sentence the
// check glued from several parts is found by its longest part.
function pkgJumpTo(sentence){var s=String(sentence||'').replace(/\\s+/g,' ').trim();if(!s)return;
 var fields=[].slice.call(document.querySelectorAll('.pkgText')).concat([].slice.call(document.querySelectorAll('.pkgH2')));
 var tries=[s].concat(s.split(/(?<=[.!?])\\s+|(?<=[a-z])\\s+(?=[A-Z][a-z]+\\s)/).map(function(x){return x.trim()}).filter(function(x){return x.length>=12}).sort(function(a,b){return b.length-a.length}));
 for(var i=0;i<tries.length;i++){for(var j=0;j<fields.length;j++){var f=fields[j],v=f.value.replace(/\\s+/g,' '),at=v.indexOf(tries[i]);if(at<0)continue;
  var d=f.closest('details');if(d)d.open=true;f.scrollIntoView({block:'center'});f.focus();
  var raw=f.value,start=raw.indexOf(tries[i]);if(start<0)start=at;try{f.setSelectionRange(start,start+tries[i].length)}catch(e){}
  f.style.outline='3px solid #f59e0b';setTimeout(function(x){return function(){x.style.outline=''}}(f),2500);return}}
 alert('This sentence is not in the text as one piece anymore; it may have been changed already.')}
function pkgDropSentence(id,sentence){var t=document.querySelector('.pkgText[data-id="'+id+'"]');if(!t||!sentence)return false;var before=t.value;
 t.value=before.split(sentence).join('').replace(/[ ]{2,}/g,' ').replace(/ +([.,;:])/g,'$1').replace(new RegExp(String.fromCharCode(10)+'{3,}','g'),String.fromCharCode(10,10)).trim();return t.value!==before}
// Per flagged sentence: still in the text (rewrite · keep · remove), kept by the editor, rewritten by AI (restore), or
// removed (undo). Kept sentences are sent with the package as confirmed by the editor (a safety assurance never is).
var PKG_KEPT={},PKG_UNDO={};
function pkgKeptKey(){return 'growthFreeKept:'+API}
try{PKG_KEPT=JSON.parse(localStorage.getItem(pkgKeptKey())||'{}')||{}}catch(e){PKG_KEPT={}}
function pkgSaveKept(){try{localStorage.setItem(pkgKeptKey(),JSON.stringify(PKG_KEPT))}catch(e){}}
function pkgIsKept(id,s){return !!(PKG_KEPT[id]&&PKG_KEPT[id][s])}
function pkgSafety(id,s){return String(s||'').trim().charAt(0)==='['||(PKG_FLAG_REASONS[id]||[]).some(function(f){return f.sentence===s&&/safe to wait|safety/i.test(f.reason)})}
function pkgFixOf(id,s){return PKG_STYLE_FIXES.filter(function(f){return f.id===id&&f.before===s})[0]}
function pkgFlagState(){document.querySelectorAll('.pkgFlags').forEach(function(box){var id=box.getAttribute('data-id'),use=document.querySelector('.pkgUse[data-id="'+id+'"]'),t=document.querySelector('.pkgText[data-id="'+id+'"]');
 var on=!use||use.checked;box.style.opacity=on?'':'0.5';var note=box.querySelector('.note strong');if(note)note.textContent=on?'Check before downloading:':'Not in the package (section not included):';
 box.querySelectorAll('li').forEach(function(li){var i=Number(li.getAttribute('data-fi')),s=(PKG_FLAGS[id]||[])[i],inText=!!(t&&s&&t.value.indexOf(s)>=0),fix=pkgFixOf(id,s),kept=inText&&pkgIsKept(id,s),st=li.querySelector('.pkgFlagState'),mk=li.querySelector('.pkgFlagText');if(!st)return;
  var b=function(cls,label){return '<button type="button" class="ghost '+cls+'" data-id="'+esc(id)+'" data-fi="'+i+'">'+label+'</button> '};
  if(mk)mk.style.textDecoration=!inText&&!fix?'line-through':'';
  st.innerHTML=kept?'<small class="step-done">✓ Kept — you confirmed it is true for your business.</small> '+b('pkgFlagUnkeep','Undo')
   :inText?b('pkgFlagShow','Show in the text')+(pkgSafety(id,s)?'':b('pkgFlagKeep','It is true — keep it'))+b('pkgDropFlag','Remove this sentence')
   :fix?'<small>Rewritten by AI'+(fix.after?': “'+esc(fix.after)+'”':' (removed)')+'.</small> '+b('pkgFlagRestore','Restore the original — it is true')
   :'<small>Removed or rewritten by you.</small> '+(PKG_UNDO[id+'|'+i]!=null?b('pkgFlagUndo','Undo'):'')});
 box.querySelectorAll('button').forEach(function(btn){var id2=btn.getAttribute('data-id'),i2=Number(btn.getAttribute('data-fi')),s2=(PKG_FLAGS[id2]||[])[i2],t2=document.querySelector('.pkgText[data-id="'+id2+'"]');
  btn.onclick=function(){
   if(btn.classList.contains('pkgFlagShow'))pkgJumpTo(s2);
   else if(btn.classList.contains('pkgFlagKeep')){(PKG_KEPT[id2]=PKG_KEPT[id2]||{})[s2]=1;pkgSaveKept()}
   else if(btn.classList.contains('pkgFlagUnkeep')){if(PKG_KEPT[id2])delete PKG_KEPT[id2][s2];pkgSaveKept()}
   else if(btn.classList.contains('pkgDropFlag')){PKG_UNDO[id2+'|'+i2]=t2?t2.value:null;pkgDropSentence(id2,s2)}
   else if(btn.classList.contains('pkgFlagUndo')){var prev=PKG_UNDO[id2+'|'+i2];if(t2&&prev!=null)t2.value=prev;delete PKG_UNDO[id2+'|'+i2]}
   else if(btn.classList.contains('pkgFlagRestore')){var f=pkgFixOf(id2,s2);if(t2&&f){var at=f.after?t2.value.indexOf(f.after):-1;t2.value=at>=0?t2.value.slice(0,at)+f.before+t2.value.slice(at+f.after.length):(t2.value+' '+f.before).trim()}
    PKG_STYLE_FIXES=PKG_STYLE_FIXES.filter(function(x){return x!==f});(PKG_KEPT[id2]=PKG_KEPT[id2]||{})[s2]=1;pkgSaveKept()}
   pkgFlagState()}})});
 var any=0;Object.keys(PKG_FLAGS).forEach(function(id){var use=document.querySelector('.pkgUse[data-id="'+id+'"]'),t=document.querySelector('.pkgText[data-id="'+id+'"]');if((!use||use.checked)&&t)PKG_FLAGS[id].forEach(function(s){if(t.value.indexOf(s)>=0&&!pkgIsKept(id,s))any++})});
 var all=document.getElementById('pkgDropAll');if(all){all.style.display=any?'':'none';all.textContent='Remove all flagged sentences you did not keep ('+any+')'}}
function pkgWireFlags(){var first=document.querySelector('.pkgFlags');
 if(first&&!document.getElementById('pkgDropAll')){var b=document.createElement('button');b.type='button';b.id='pkgDropAll';b.className='ghost';b.style.margin='8px 0';
  var box=document.getElementById('pkgSource');if(box)box.insertAdjacentElement('afterend',b);
  b.onclick=function(){Object.keys(PKG_FLAGS).forEach(function(id){var use=document.querySelector('.pkgUse[data-id="'+id+'"]');if(use&&!use.checked)return;PKG_FLAGS[id].forEach(function(s){if(!pkgIsKept(id,s))pkgDropSentence(id,s)})});pkgFlagState()}}
 document.querySelectorAll('.pkgUse,.pkgText').forEach(function(el){el.addEventListener(el.classList.contains('pkgText')?'input':'change',pkgFlagState)});pkgFlagState()}
// Weak openings and team advice: AI replaces only those sentences in the section texts, automatically, once per page
// load. Each change is shown under its section with the original sentence; nothing else in the text changes.
var PKG_STYLE_FIXES=[],PKG_STYLE_TRIED={},PKG_STYLE_LEFT=[];
async function pkgFixStyle(){var list=[];pkgApplyStyle(PKG_STYLE_FIXES,true);pkgStyleLeft(PKG_STYLE_LEFT,'');document.querySelectorAll('.pkgText').forEach(function(t){var id=t.getAttribute('data-id'),h=document.querySelector('.pkgH2[data-id="'+id+'"]');var fl=(PKG_FLAG_REASONS[id]||[]).filter(function(f){return t.value.indexOf(f.sentence)>=0&&!pkgIsKept(id,f.sentence)});if(t.value.trim())list.push({id:id,h2:h?h.value:'',text:t.value,flags:fl})});
 if(!list.length)return;var x=null;try{x=await (await fetch(API+'/fix-style'+Q,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sections:list,skip:Object.keys(PKG_STYLE_TRIED)})})).json()}catch(e){}
 if(!x)return;PKG_STYLE_FIXES=PKG_STYLE_FIXES.concat(x.fixes||[]);pkgApplyStyle(x.fixes||[],false);
 var left=(x.problems||[]).filter(function(p){return !(x.fixes||[]).some(function(f){return f.id===p.id&&f.before===p.sentence})});
 (x.problems||[]).forEach(function(p){PKG_STYLE_TRIED[p.id+'|'+p.sentence]=1});
 var why=x.status==='AI_UNAVAILABLE'||x.status==='AI_FAILED'||x.status==='LIMIT'?' (AI could not repair it now)':' (the AI repair did not pass the checks)';
 PKG_STYLE_LEFT=PKG_STYLE_LEFT.concat(left.map(function(p){return {id:p.id,sentence:p.sentence,problem:p.problem,why:why}}));pkgStyleLeft(left,why)}
// Sentences AI could not repair: named under their section (only while they are still in the text).
function pkgStyleLeft(left,why0){left.forEach(function(p){var why=p.why||why0;var t=document.querySelector('.pkgText[data-id="'+p.id+'"]'),card=t&&t.closest('.card');if(!card||t.value.indexOf(p.sentence)<0)return;var n=document.createElement('p');n.className='note pkgStyleNote pkgStyleLeft';n.textContent=(p.problem==='OPENING_FILLER'?'Weak opening':p.problem==='FLAGGED_CLAIM'?'Flagged sentence':p.problem==='MIXED_LANGUAGE'?'Mixed language':'Advice for a team')+' still in the text'+why+': “'+p.sentence+'”. Rewrite it yourself.';card.appendChild(n)})}
// Applies repaired sentences (also again after the editor is redrawn, without a new AI call) and shows each change.
function pkgApplyStyle(fixes,again){var by={};(fixes||[]).forEach(function(f){(by[f.id]=by[f.id]||[]).push(f)});
 Object.keys(by).forEach(function(id){var t=document.querySelector('.pkgText[data-id="'+id+'"]');if(!t)return;var v=t.value,done=[];
  by[id].forEach(function(f){var i=v.indexOf(f.before);if(i<0)return;v=v.slice(0,i)+f.after+v.slice(i+f.before.length);done.push(f)});
  v=v.split('  ').join(' ');t.value=v;t.dispatchEvent(new Event('input',{bubbles:true}));if(typeof pkgFlagState==='function')pkgFlagState();
  var card=t.closest('.card');if(card&&done.length&&!card.querySelector('.pkgStyleNote')){var n=document.createElement('div');n.className='note pkgStyleNote';n.innerHTML='<strong>AI repaired '+done.length+' sentence(s) automatically. Check them:</strong><ul>'+done.map(function(f){return '<li>'+(f.problem==='OPENING_FILLER'?'Weak opening':f.problem==='FLAGGED_CLAIM'?'Flagged claim':f.problem==='MIXED_LANGUAGE'?'Mixed language':'Advice for a team')+': <s>'+esc(f.before)+'</s> → '+(f.after?'<mark>'+esc(f.after)+'</mark>':'removed')+'</li>'}).join('')+'</ul>';card.appendChild(n)}})}
function showPkg(r){var box=document.getElementById('pkgBox');if(!box)return;box.innerHTML=pkgHtml(r);var b=document.getElementById('pkgDownload');if(!b)return;pkgReadSource();
 pkgWireFlags();pkgFixStyle();
 var pc=document.getElementById('pkgPersonal');if(pc)pc.onchange=function(){pc.dataset.touched='1';if(pc.checked)clearVoice();else pkgFixVoice(null)};
 var bulk=document.getElementById('pkgIncludeAll'),exclude=document.getElementById('pkgExcludeAll'),bulkSt=document.getElementById('pkgBulkStatus');
 function cmsChoices(){return [...document.querySelectorAll('.pkgUse')]}
 function cmsReady(cb){var t=document.querySelector('.pkgText[data-id="'+cb.dataset.id+'"]');return !!(t&&t.value.trim().length>=30)}
 function cmsButtonState(message){
  var all=cmsChoices(),ready=all.filter(cmsReady),selected=all.filter(function(cb){return cb.checked}),allReadySelected=ready.length>0&&ready.slice(0,12).every(function(cb){return cb.checked})&&selected.length===Math.min(ready.length,12);
  bulk.disabled=ready.length===0||allReadySelected;
  bulk.className=ready.length===0?'cms-action-unavailable':allReadySelected?'cms-action-complete':'cms-action-ready';
  bulk.textContent=allReadySelected?'✓ Prepared H2s included':'Include all prepared H2s';
  exclude.disabled=selected.length===0;exclude.className=selected.length?'action-muted':'cms-action-unavailable';
  bulkSt.className='cms-status'+(allReadySelected?' done':'');
  bulkSt.textContent=message||(!ready.length?'No prepared text yet. Use Write with AI in step 2; empty H2s cannot be included.':allReadySelected?selected.length+' prepared H2(s) included. Review the text and approve before downloading.':ready.length+' H2(s) have text; '+selected.length+' selected for the CMS package.');
 }
 if(bulk)bulk.onclick=function(){var all=cmsChoices(),ready=all.filter(cmsReady);all.forEach(function(cb){cb.checked=false});ready.slice(0,12).forEach(function(cb){cb.checked=true});cmsButtonState(ready.length>12?'12 of '+ready.length+' prepared H2s selected; package limit is 12.':null)};
 if(exclude)exclude.onclick=function(){cmsChoices().forEach(function(cb){cb.checked=false});cmsButtonState('All H2s excluded. Select one with verified text to continue.')};
 box.addEventListener('change',function(e){if(e.target.matches('.pkgUse,.pkgText'))cmsButtonState()});
 box.addEventListener('input',function(e){if(e.target.matches('.pkgText'))cmsButtonState()});
 cmsButtonState();
 b.onclick=async function(){var st=document.getElementById('pkgStatus'),iss=document.getElementById('pkgIssues');iss.innerHTML='';st.textContent='Checking the package…';b.disabled=true;b.classList.add('is-working');b.setAttribute('aria-busy','true');
  // Text pasted or changed after the editor opened: weak openings, team advice and flagged sentences are repaired first.
  try{st.textContent='Checking the sentences…';await pkgFixStyle()}catch(e){}st.textContent='Checking the package…';
  try{var body=pkgInput();body.format='zip';var r=await fetch(API+'/package'+Q,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
   if(r.ok&&/zip/.test(r.headers.get('content-type')||'')){var blob=await r.blob(),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='cms-package.zip';document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(url)},2000);st.textContent='Downloaded. Give the ZIP to whoever edits your website.';b.classList.add('action-done');var next=document.getElementById('freeStepExport');if(next){next.className='step-chip done';next.querySelector('.symbol').textContent='✓'}}
   else{var x=await r.json().catch(function(){return {messages:['Not ready.']}});st.textContent='Not ready yet:';
    var meta=(x.details||[]).filter(function(dd){return dd.code==='META_PERSONAL_OR_FOUNDER_VOICE'});if(meta.length)pkgFixVoice(null);
    // Every sentence the package refused on: the visitor's own check (x.flagged) and the builder's final-text check
    // (details FLAGGED_SENTENCE_STILL_IN_TEXT / UNRESOLVED_*), each once with its reason; issues without a sentence
    // (for example a heading that promises reasons but gives steps) are listed as such.
    var still=[],seenS={};(x.flagged||[]).map(function(f){return {sentence:f.sentence,reason:f.reason||''}}).concat((x.details||[]).filter(function(dd){return /^(FLAGGED_SENTENCE_STILL_IN_TEXT|UNRESOLVED_)/.test(dd.code||'')}).map(function(dd){return {sentence:dd.text,reason:dd.reason||''}})).forEach(function(f){var k=f.sentence||('#'+f.reason);if(seenS[k]){if(f.reason&&seenS[k].reason.indexOf(f.reason)<0)seenS[k].reason+=' · '+f.reason;return}seenS[k]={sentence:f.sentence,reason:f.reason};still.push(seenS[k])});
    var withSentence=still.filter(function(f){return f.sentence});
    iss.innerHTML='<ul>'+(x.messages||[x.error||'Not ready.']).map(function(m){return '<li>'+esc(m)+'</li>'}).join('')+'</ul>'+(still.length?'<div class="note"><strong>Still in the text:</strong><ul>'+still.map(function(f,si){return '<li>'+(f.sentence?'<a href="#" class="pkgJump" data-si="'+si+'" title="Show this sentence in the text">“'+esc(f.sentence)+'”</a>':'<em>Section heading</em>')+(f.reason?' <small>— '+esc(f.reason)+'</small>':'')+'</li>'}).join('')+'</ul>'+(withSentence.length?'<button type="button" class="ghost" id="pkgDropListed">Remove these sentences ('+withSentence.length+')</button>':'')+'</div>':'');
    // One click removes exactly the sentences the package refused on (in the included sections), then the button says so.
    // Clicking a sentence opens its section and selects it in the text (or in the heading field), so it can be changed there.
    iss.querySelectorAll('.pkgJump').forEach(function(a){a.onclick=function(ev){ev.preventDefault();pkgJumpTo(still[Number(a.getAttribute('data-si'))].sentence)}});
    var dropListed=document.getElementById('pkgDropListed');if(dropListed)dropListed.onclick=function(){var n=0;withSentence.forEach(function(f){document.querySelectorAll('.pkgText').forEach(function(t){var id=t.getAttribute('data-id'),use=document.querySelector('.pkgUse[data-id="'+id+'"]');if(use&&!use.checked)return;if(pkgDropSentence(id,f.sentence))n++})});pkgFlagState();dropListed.disabled=true;dropListed.textContent=n?'Removed '+n+' — download again':'Not found as one piece: change it in the text above'};
    if((x.issues||[]).indexOf('SOURCE_REVISION_CHANGED')>=0)pkgReadSource()}}
  catch(err){st.textContent=err.message;b.classList.add('action-failed')}b.disabled=false;b.classList.remove('is-working');b.removeAttribute('aria-busy')}}
// Step 4 is always reachable once something is chosen: AI concepts are prefilled; chosen items without a concept are
// empty sections the editor writes. Without any writing by AI the package works the same way.
function pkgSections(g,last,includeEmpty){var have={},out=[];((last&&last.sections)||[]).forEach(function(x){have[x.item_id]=1;out.push(x)});if(!includeEmpty)return {sections:out};
 document.querySelectorAll('.gapPick:checked').forEach(function(c){if(have[c.value])return;var it=((g&&g.items)||[]).filter(function(x){return String(x.id)===c.value})[0];
  if(it)out.push({item_id:String(it.id),h2:it.title,paragraphs:[],flags:[],empty:true,placement:null})});return {sections:out}}
function pkgStart(g,last,canWrite){var box=document.getElementById('pkgBox');if(!box)return;
 if(last&&(last.sections||[]).length){showPkg(pkgSections(g,last,false));return}
 if(canWrite){box.innerHTML='<h2 id="pkg">CMS package for your editor</h2><p class="muted">No AI text has been prepared yet. Use the blue automatic preparation button above; prepared H2 text appears here for your review. You do not have to write every paragraph yourself.</p>';return}
 var n=document.querySelectorAll('.gapPick:checked').length;
 box.innerHTML='<h2 id="pkg">CMS package for your editor</h2><p class="muted">A CMS package needs approved factual text, not H2 headings alone. Your complete brief is in step 3.</p>'+(canWrite?'':'<details class="research-details" id="pkgManual"><summary>Advanced: prepare a CMS package with your own verified text (optional)</summary>')+'<p><button type="button" id="pkgOpen" class="'+(canWrite?'action-blue':'ghost')+'"'+(n?'':' disabled')+'>Open the package editor for your selection ('+n+')</button> <small class="muted" id="pkgOpenHelp">'+(n?'Your selections are kept. No content is fabricated or published automatically.':'Choose at least one item in Step 2 first.')+'</small></p>'+(canWrite?'':'</details>');
 document.getElementById('pkgOpen').onclick=function(){showPkg(pkgSections(g,last,true));showStep('stepPrepare','pkg')}}
function pkgCount(n){var b=document.getElementById('pkgOpen');if(!b)return;b.disabled=!n;b.textContent='Open the package editor for your selection ('+n+')';var h=document.getElementById('pkgOpenHelp');if(h)h.textContent=n?'You write or paste the text per section, then approve and download.':'Choose at least one item in step 2 first.'}
function questionLink(d,s,q){
 var b=(d&&d.new_check_url)||${js(base)};if(b.slice(-6)==='/admin')b=${js(base)};
 var u=new URL(b,location.origin);u.searchParams.set('url',s&&s.url||'');u.searchParams.set('query',q||'');u.searchParams.set('lang',PAGE_LANG);
 var market=d&&d.search_market;
 if(market){
  if(Array.isArray(market.countries)&&market.countries.length)u.searchParams.set('market',market.countries.join(', '));
  if(market.language)u.searchParams.set('language',market.language);
  if(market.location)u.searchParams.set('search_location',market.location);
 }
 return u.pathname+u.search;
}
function newCheckLink(d,s){return questionLink(d,s,s&&s.checked&&s.checked.search_term||'')}
function refineQuestionHtml(d,s){
 if(!d.topic_mismatch)return '';
 var t=({
  en:['Clarify the search term','Use the words your customer would type. For GEO, spell out Generative Engine Optimization to clarify the meaning.','Research again'],
  nl:['Verduidelijk de zoekterm','Gebruik de woorden die je klant zou typen. Schrijf bij GEO bijvoorbeeld Generative Engine Optimization voluit.','Opnieuw onderzoeken'],
  es:['Aclara la búsqueda','Usa las palabras que escribiría tu cliente. Por ejemplo, escribe Generative Engine Optimization para aclarar qué significa GEO.','Volver a investigar']
 })[PAGE_LANG],url=new URL(questionLink(d,s,''),location.origin);
 url.searchParams.delete('query');
 var fields=Array.from(url.searchParams.entries()).map(function(entry){return '<input type="hidden" name="'+esc(entry[0])+'" value="'+esc(entry[1])+'">'}).join('');
 return '<form class="card" id="refineGrowthQuestion" action="'+esc(url.pathname)+'" method="get">'+fields+
  '<label for="refinedGrowthQuery">'+esc(t[0])+'</label><p class="muted">'+esc(t[1])+'</p><input id="refinedGrowthQuery" name="query" required maxlength="300" value="'+esc((s.checked||{}).search_term||'')+'"><button type="submit">'+esc(t[2])+'</button></form>';
}
function nextWrite(g,w,n,d){var box=document.getElementById('nextWrite');if(!box)return;var r=null;
 if(g&&g.writing_allowed===false){var ev=g.evidence||{},read=Number(ev.readable_ranking_pages||0);
  box.innerHTML='<strong>AI cannot write text for this check yet</strong><p>'+esc((d&&d.summary&&d.summary.explanation)||ev.plain_reason||ev.reason||'The research found too little evidence to write new text safely.')+'</p>'+
   '<p class="muted">AI only writes when at least 2 pages that Google ranks for your search term could be read and compared'+(read?' (here: '+read+')':'')+'. Otherwise the text would be guesswork about your business.</p>'+
   '<p><strong>What you can do</strong></p><ol><li>Run a new check for this page with a more specific search term, the way a customer types it in Google (for example with your service and town), or with the right country and language.</li><li>Or download the complete brief in step 3 below and give it to an editor or another AI tool. <a href="#briefExport">Go to the brief ↓</a></li></ol>'+
   '<p><a class="btn" id="nextWriteNewCheck" href="'+esc(newCheckLink(d,d&&d.summary))+'">New check for this page →</a></p>';return}
 else if(!w||!w.allowed)r='AI writing is switched off for this link'+(w&&w.owner_login_available?'. Owner: unlock it in step 2 (Write with AI) with your admin key.':' (Railway setting GROWTH_FREE_WRITING). Use the complete brief in step 3 instead.');
 else if(w.remaining<=0)r='All AI writing runs for this check are used. Your prepared text is in step 2; a new check gives new runs.';
 if(r){box.innerHTML='<strong>Write with AI</strong><p class="muted">'+esc(r)+'</p>';return}
 box.innerHTML='<strong>Next: let AI write your chosen H2s</strong><p class="muted">'+(n?'AI writes the text for the '+n+' chosen H2(s); you check it before anything is downloaded. Nothing is published.':'Tick the H2s you want above. Then AI writes the text for you here.')+'</p><p><button type="button" id="nextWriteBtn" class="action-blue"'+(n?'':' disabled')+'>'+(n?'✍ Write the '+n+' chosen H2(s) with AI':'Choose a topic above first')+'</button></p>';
 var b=document.getElementById('nextWriteBtn');if(b)b.onclick=function(){showStep('stepPrepare','prepare');var wb=document.getElementById('gapWrite');if(wb&&!wb.disabled)wb.click()}}
// Auto-select only evidence-approved topics for OPTIONAL writing. Never approve claims or publish.
function automaticDraftIds(g,s){
 if(!g||!s||s.decision!=='IMPROVE_EXISTING'||g.writing_allowed===false)return [];
 return (g.items||[]).filter(function(x){return x.recommended===true&&x.writable===true&&x.group!=='PAGE_ELEMENT'&&x.group!=='NOT_RELEVANT'}).slice(0,12).map(function(x){return String(x.id)});
}
function wireGaps(g,s,d){if(!document.getElementById('gapCount'))return;
 var unlock=document.getElementById('ownerUnlockForm');if(unlock)unlock.onsubmit=async function(e){e.preventDefault();var key=document.getElementById('ownerUnlockKey'),btn=document.getElementById('ownerUnlockButton'),st=document.getElementById('ownerUnlockStatus');btn.disabled=true;btn.classList.add('is-working');btn.setAttribute('aria-busy','true');st.textContent='Verifying owner access…';try{var res=await fetch('/api/free-growth/admin/login',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:key.value})});key.value='';var answer=await res.json();if(!answer.success)throw Error(answer.error||'Owner authentication failed');st.textContent='Owner access confirmed.';var state=await fetch(API+Q,{cache:'no-store',credentials:'same-origin'});var next=await state.json();if(!next.success||!next.writing||!next.writing.allowed)throw Error('Could not activate writing on this check');render(next);openJourney('stepPrepare')}catch(err){key.value='';st.textContent=err.message;st.className='error';btn.classList.add('action-failed')}finally{btn.disabled=false;btn.classList.remove('is-working');btn.removeAttribute('aria-busy')}};

  var savedIds=new Set((d.selected_item_ids||[]).map(String)),saveTimer=null,revision=0;
  function queueSelectionSave(){var ids=Array.from(document.querySelectorAll('.gapPick:checked')).map(function(x){return x.value});var generation=++revision;clearTimeout(saveTimer);saveTimer=setTimeout(async function(){var st=document.getElementById('gapStatus');try{var r=await fetch(API+'/selection'+Q,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({item_ids:ids})});var v=await r.json();if(!v.success)throw Error(v.error||'Selection not saved');if(generation===revision&&st)st.textContent=ids.length+' selected · saved';}catch(e){if(generation===revision&&st){st.textContent='Selection not saved: '+e.message;st.className='error'}}},350)}
  var manualKey='free-growth-manual-selection:'+location.pathname;
  var manualChoice=false;try{manualChoice=localStorage.getItem(manualKey)==='1'}catch(e){}
  var autoIds=savedIds.size===0&&!manualChoice?new Set(automaticDraftIds(g,s)):new Set();
  document.querySelectorAll('.gapPick').forEach(function(el){el.checked=savedIds.has(el.value)});
  // Auto-selection is strictly lazy: opening optional drafting never interferes with saving AI answers.
 var wr=document.getElementById('gapWritten');if(wr&&d&&d.writing&&d.writing.last){wr.innerHTML=writtenHtml(d.writing.last)}
// "Write this H2 again": ticking a concept (or the automatic tick on a weak opening / team advice) makes the write button
// write those concepts again, as long as the check has a round left.
function syncRewrite(){var left=Number(d.writing&&d.writing.remaining||0);
 document.querySelectorAll('.gapRewrite').forEach(function(c){var l=c.closest('label');if(l)l.style.display=left>0?'':'none'});
 var b=document.getElementById('gapWrite');if(!b)return;var n=document.querySelectorAll('.gapRewrite:checked').length;
 if(n&&left>0){if(!b.dataset.rewriteLabel)b.dataset.rewriteLabel=b.textContent;b.disabled=false;b.dataset.exhausted='';b.textContent='Write the '+n+' ticked concept(s) again with AI (uses '+Math.ceil(n/4)+' of '+left+' round(s))'}
 else if(b.dataset.rewriteLabel){b.textContent=b.dataset.rewriteLabel}}
 if(wr&&!wr.dataset.jumpWired){wr.dataset.jumpWired='1';wr.addEventListener('click',function(e){var m=e.target&&e.target.closest&&e.target.closest('.conceptJump');if(m)pkgJumpTo(m.getAttribute('data-sentence'))});wr.addEventListener('keydown',function(e){var m=e.target&&e.target.closest&&e.target.closest('.conceptJump');if(m&&e.key==='Enter')pkgJumpTo(m.getAttribute('data-sentence'))})}
 if(wr&&!wr.dataset.rewriteWired){wr.dataset.rewriteWired='1';wr.addEventListener('change',function(e){if(e.target&&e.target.classList&&e.target.classList.contains('gapRewrite'))syncRewrite()})}
 var wb=document.getElementById('gapWrite');
 if(wb)wb.onclick=async function(){
  var ids=[];document.querySelectorAll('.gapPick:checked').forEach(function(c){ids.push(c.value)});
  var st0=document.getElementById('gapStatus'),stW=document.getElementById('gapWriteStatus'),available=Number(d.writing&&d.writing.remaining||0);
  // Progress and errors of writing are shown right under the write button (the brief's status line is inside a collapsed box).
  var st={set textContent(v){if(stW){stW.textContent=v;stW.className=/stopped|not |could not|error|limit|used up|changed/i.test(v)?'error':''}if(st0)st0.textContent=v},get textContent(){return stW?stW.textContent:''}};
  if(!ids.length){st.textContent='Select at least one topic in step 1.';return}
  var doneIds=new Set(((d.writing&&d.writing.last&&d.writing.last.sections)||[]).map(function(x){return String(x.item_id)}));
  var eligible=ids.filter(function(id){var it=(g.items||[]).find(function(x){return String(x.id)===id});return !!(it&&it.writable&&!doneIds.has(id))});
  // Concepts ticked "Write this H2 again": written again (the new concept replaces the old one; it uses a round).
  var again=[];document.querySelectorAll('.gapRewrite:checked').forEach(function(c){again.push(c.value)});
  var rewrite=!eligible.length&&again.length>0;if(rewrite)eligible=again;
  if(!eligible.length){st.textContent=doneIds.size?'Every selected H2 already has a concept. To have AI write one again, tick “Write this H2 again with AI” at that concept below, then click this button.':'None of the selected headings is eligible for evidence-supported AI writing.';return}
  var aiChoice=await freeAiGate(d);if(!aiChoice){st.textContent='Your selection is saved. Check AI answers or choose to continue without them.';return}
  var capacity=Math.min(available*4,eligible.length),chosen=eligible.slice(0,capacity);
  wb.disabled=true;wb.classList.add('is-working');wb.setAttribute('aria-busy','true');
  st.textContent='Preparing '+chosen.length+' eligible H2(s) automatically using '+Math.ceil(chosen.length/4)+' round(s) of 4 H2s…';
  var latest=null,completed=0;
  try{
   for(var run=0;run<Math.min(available,Math.ceil(chosen.length/4));run++){
    st.textContent='Writing H2 batch '+(run+1)+' of '+Math.ceil(chosen.length/4)+'…';
    var response=await fetch(API+'/write'+Q,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json',...(d&&d.writing&&d.writing.owner_unlocked?{'X-Requested-With':'growth-free-admin'}:{})},body:JSON.stringify({item_ids:rewrite?chosen.slice(run*4,run*4+4):chosen,ai_check_choice:aiChoice,rewrite:rewrite})});
    var result=await response.json();
    if(result.stored===false&&(result.sections||[]).length){wr.innerHTML=writtenHtml(result);throw Error(result.error||'The draft was not saved; reload to verify the status')}
    if(!response.ok||!result.success)throw Error(result.error||'Writing could not finish');
    latest=result;completed+=result.sections?.length||0;
    wr.innerHTML=writtenHtml(result.all_written||result);
    showPkg(pkgSections(g,result.all_written||result,false));
    if(rewrite?((run+1)*4>=chosen.length||!result.remaining):(!(result.pending||[]).length||!result.remaining))break;
   }
   if(!latest)throw Error('No verified draft was generated');
   var pending=latest.pending||[],outside=ids.length-chosen.length-[...doneIds].filter(function(id){return ids.includes(id)}).length;
   st.textContent=completed+' H2 draft(s) prepared automatically for review.'+(pending.length?' '+pending.length+' could not be completed with the available runs.':'')+(outside?' '+outside+' selected topic(s) were not processed because they are unsupported or exceed the remaining quota.':'')+' Review the prepared sections below; nothing is published.';
   // Nothing left to prepare: say so instead of offering another run.
   var allDone=!pending.length;
   wb.textContent=allDone?'✓ All selected H2s are prepared':'Write the remaining chosen H2s with AI (up to '+(latest.remaining*4)+' more)';
   wb.disabled=allDone||!latest.remaining;wb.dataset.exhausted=allDone||!latest.remaining?'yes':'';if(d.writing)d.writing.remaining=latest.remaining;
   if(rewrite)st.textContent=completed+' H2(s) written again by AI. The new concepts replace the old ones below and in the package; nothing is published.';syncRewrite();
   if(allDone)showStep('stepPrepare','pkg');
   wb.classList.add('action-green');openJourney('stepPrepare');
  }catch(err){st.textContent='Automatic preparation stopped after '+completed+' draft(s): '+String(err.message).replace(/[.]+$/,'')+'. Saved drafts remain available below.';wb.disabled=false;wb.classList.add('action-red')}
  finally{wb.classList.remove('is-working');wb.removeAttribute('aria-busy')}
 };
 var count=function(){var n=document.querySelectorAll('.gapPick:checked').length;updateNow(n);document.getElementById('gapCount').textContent=n+' selected';nextWrite(g,d&&d.writing,n,d);pkgCount(n);if(wb&&!wb.dataset.exhausted){wb.disabled=n===0}if(count.initialized)queueSelectionSave();var step=document.getElementById('freeStepSelect');if(step&&!step.classList.contains('blocked')){step.className='step-chip '+(n?'done':'current');step.querySelector('.symbol').textContent=n?'✓':'→'}var writeStep=document.getElementById('freeStepWrite');if(writeStep&&!writeStep.classList.contains('done')&&!writeStep.classList.contains('blocked')){writeStep.className='step-chip '+(n&&wb?'current':'');writeStep.querySelector('.symbol').textContent=n&&wb?'→':'○'}};
 function rememberManualChoice(){try{localStorage.setItem(manualKey,'1')}catch(e){}}
 var autoDraftButton=document.getElementById('gapAutoDraft');
 if(autoDraftButton)autoDraftButton.onclick=function(){
  if(!autoIds.size){autoIds=new Set(automaticDraftIds(g,s))}
  document.querySelectorAll('.gapPick').forEach(function(c){c.checked=autoIds.has(c.value)});
  autoIds.clear();
  count();
  var write=document.getElementById('gapWrite');
  if(write&&!write.disabled)write.click();
 };
 document.querySelectorAll('.gapPick').forEach(function(c){c.addEventListener('change',function(){rememberManualChoice();count()})});
 document.getElementById('gapAll').onclick=function(){rememberManualChoice();document.querySelectorAll('.gapPick').forEach(function(c){c.checked=true});count()};
 document.getElementById('gapNone').onclick=function(){rememberManualChoice();document.querySelectorAll('.gapPick').forEach(function(c){c.checked=false});count()};
 var st=document.getElementById('gapStatus');
 count();count.initialized=true;syncRewrite();pkgStart(g,d&&d.writing&&d.writing.last,!!(d&&d.writing&&d.writing.allowed&&d.writing.remaining>0&&g&&g.writing_allowed!==false&&d&&d.summary&&d.summary.decision!=='DATA_BLOCKED'))}
// After publication: the date, one e-mail about four weeks later, and the before/after comparison from two exports.
function fmtD(x){try{return new Date(String(x).slice(0,10)+'T12:00:00Z').toLocaleDateString(PAGE_LANG==='en'?'en-US':PAGE_LANG,{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'})}catch(e){return String(x)}}
function sideHtml(label,w,x,undated){if(!x)return '<div><small>'+label+'</small><strong>'+(undated?'Export uploaded, dates unknown':'No export yet')+'</strong><small>'+(undated?'Your export ('+esc(undated.totals&&undated.totals.impressions)+' shown · '+esc(undated.totals&&undated.totals.clicks)+' clicks) does not say which dates it covers, so it is not placed here. Upload the same ZIP again (the dates are now read from its date filter), or export ':'Upload an export for ')+esc(fmtD(w.start))+' – '+esc(fmtD(w.end))+', filtered on exactly this page.</small></div>';
 var T=x.totals||{};return '<div><small>'+label+' · '+esc(x.period.start)+' – '+esc(x.period.end)+(x.source==='GSC_REPORT'?'</small><small>From your GSC report “'+esc(x.report_title||'')+'”':'')+(x.period.inferred?' (dates from “'+esc(x.period.inferred)+'” and the export date)':'')+'</small><strong>'+esc(T.impressions)+' shown · '+esc(T.clicks)+' clicks</strong><small>'+(T.position==null?'':'average position '+esc(T.position)+' · ')+(x.search_term_row?'your search term: '+esc(x.search_term_row.impressions)+' shown, '+esc(x.search_term_row.clicks)+' clicks':'your search term is not in this export')+(x.matches_window?'':' · not exactly the 4 weeks '+(label==='Before'?'before':'after')+' the update')+'</small></div>'}
var proofLabels={
 en:{title:'Proof & History',baseline:'Original baseline',gsc:'Search Console',impressions:'Impressions',clicks:'Clicks',position:'Average position',ai:'AI research',actions:'Recommendations',records:'Implementation & publication',reportForm:'Implementation Report',paste:'Paste the external AI JSON report',save:'Save implementation report',pending:'Publication unconfirmed',verified:'Live text verified',verify:'Verify live text',excerpt:'Paste at least 200 consecutive characters of changed text from the published page',failed:'Could not verify that text on this exact page.',report:'Download owner report',continue:'Continue with Tracker',view:'View in Tracker',link:'Private Tracker link for this page',connect:'Link this research',about:'Explore Tracker',denied:'Could not link this research to an authorized Tracker page.',unknown:'No evidence recorded yet'},
 nl:{title:'Bewijs en historie',baseline:'Oorspronkelijke nulmeting',gsc:'Search Console',impressions:'Vertoningen',clicks:'Klikken',position:'Gemiddelde positie',ai:'AI-onderzoek',actions:'Aanbevelingen',records:'Implementatie en publicatie',reportForm:'Implementatierapport',paste:'Plak het JSON-rapport van de externe AI',save:'Sla het implementatierapport op',pending:'Publicatie niet bevestigd',verified:'Live tekst geverifieerd',verify:'Verifieer live tekst',excerpt:'Plak minimaal 200 aaneengesloten tekens van de gewijzigde tekst op de gepubliceerde pagina',failed:'Deze tekst kon niet worden geverifieerd op deze exacte pagina.',report:'Download het eigenaarrapport',continue:'Verder met Tracker',view:'Bekijk in Tracker',link:'Privélink van Tracker voor deze pagina',connect:'Koppel dit onderzoek',about:'Ontdek Tracker',denied:'Dit onderzoek kon niet worden gekoppeld aan een geautoriseerde Tracker-pagina.',unknown:'Nog geen bewijs vastgelegd'},
 es:{title:'Evidencias e historial',baseline:'Medición inicial',gsc:'Search Console',impressions:'Impresiones',clicks:'Clics',position:'Posición media',ai:'Investigación con IA',actions:'Recomendaciones',records:'Implementación y publicación',reportForm:'Informe de implementación',paste:'Pega el informe JSON de la IA externa',save:'Guardar el informe de implementación',pending:'Publicación sin confirmar',verified:'Texto publicado verificado',verify:'Verificar el texto publicado',excerpt:'Pega al menos 200 caracteres consecutivos del texto modificado en la página publicada',failed:'No se pudo verificar ese texto en esta página exacta.',report:'Descargar informe para el propietario',continue:'Continuar con Tracker',view:'Ver en Tracker',link:'Enlace privado de Tracker para esta página',connect:'Vincular este análisis',about:'Conoce Tracker',denied:'No se pudo vincular este análisis con una página autorizada de Tracker.',unknown:'Aún no hay evidencias registradas'}
};
var proofText=proofLabels[PAGE_LANG]||proofLabels.en;
function proofOverview(p){
 if(!p)return '';
 var l=proofText,b=p.baseline,latest=p.gsc&&p.gsc.latest,answers=(p.ai&&p.ai.answers)||[];
 var actions=((p.recommendations&&p.recommendations.items)||[]).filter(function(x){return x.title}).slice(0,5);
 var applied=Object.values(p.implementation||{}).filter(function(x){return x.done&&x.title});
 var h='<h2 id="proofTitle" data-no-translate>'+esc(l.title)+'</h2><h3 data-no-translate>'+esc(l.baseline)+'</h3><p>'+esc(b.url)+' · '+esc(b.finished_at||l.unknown)+'</p>'+
  (b.headline?'<p>'+esc(b.headline)+'</p>':'');
 h+='<h3 data-no-translate><a href="#stepResearch" data-research-tab="gsc">'+esc(l.gsc)+'</a></h3>';
 if(latest&&latest.status==='VERIFIED_FOR_PAGE'&&latest.totals){
  var totals=latest.totals;
  var metrics=[[l.impressions,totals.impressions],[l.clicks,totals.clicks],[l.position,totals.position]];
  if(totals.impressions>0&&totals.clicks!=null)metrics.push(['CTR',new Intl.NumberFormat(PAGE_LANG,{style:'percent',maximumFractionDigits:2}).format(totals.clicks/totals.impressions)]);
  if(latest.period)h+='<p>'+esc(latest.period.start)+' – '+esc(latest.period.end)+'</p>';
  h+='<ul data-no-translate>'+metrics.map(function(x){return '<li>'+esc(x[0])+' · '+esc(x[1]==null?'—':x[1])+'</li>'}).join('')+'</ul>';
 }else if(!p.gsc?.audit_latest)h+='<p class="muted" data-no-translate>'+esc(l.unknown)+'</p>';
 h+=latestAuditHtml(p.gsc);
 h+='<h3 data-no-translate><a href="#freeAiResearch">'+esc(l.ai)+'</a></h3>';
 h+=answers.length?'<ul>'+answers.map(function(x){return '<li>'+esc(x.engine)+' · '+esc(x.recorded_at)+'</li>'}).join('')+'</ul>':'<p class="muted" data-no-translate>'+esc(l.unknown)+'</p>';
 h+='<h3 data-no-translate><a href="#stepReview">'+esc(l.actions)+'</a></h3>';
 h+=actions.length?'<ul>'+actions.map(function(x){return '<li>'+esc(x.title)+'</li>'}).join('')+'</ul>':'<p class="muted" data-no-translate>'+esc(l.unknown)+'</p>';
 if(applied.length)h+='<ul>'+applied.map(function(x){return '<li>✓ '+esc(x.title)+' · '+esc(x.at||'')+'</li>'}).join('')+'</ul>';
 if(p.prewrite_ai_baseline&&p.prewrite_ai_baseline.length){
  var baselineTitle={nl:'AI-nulmeting uit Free Pre-Write',en:'AI baseline from Free Pre-Write',es:'Medición inicial de IA de Free Pre-Write'}[PAGE_LANG];
  h+='<h3>'+esc(baselineTitle)+'</h3>'+p.prewrite_ai_baseline.map(function(item){
   return '<details><summary>'+esc(item.engine)+' · '+esc(item.recorded_at||l.unknown)+'</summary><pre style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(item.text)+'</pre></details>';
  }).join('');
 }
 if(p.prewrite)h+='<details><summary>Pre-Write Brief</summary><pre style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(JSON.stringify(p.prewrite.brief,null,2))+'</pre></details>';
 return h;
}
var proofTrackerHref='';
function trackerProofHtml(){
 var l=proofText;
 return '<p data-no-translate><a id="proofTrackerView" class="btn ghost" href="'+esc(proofTrackerHref||'#')+'"'+(proofTrackerHref?'':' hidden')+'>'+esc(l.view)+'</a>'+
  '<button id="proofTrackerOpen" type="button" class="ghost"'+(proofTrackerHref?' hidden':'')+'>'+esc(l.continue)+'</button></p>'+
  '<form id="proofTrackerForm" hidden data-no-translate><label>'+esc(l.link)+'<input type="url" name="link" required autocomplete="off"></label>'+
  '<p><button type="submit" class="ghost">'+esc(l.connect)+'</button> <a href="https://contentscale.site/free-ai-citations-tracker/" target="_blank" rel="noopener noreferrer">'+esc(l.about)+'</a> <small role="status"></small></p></form>';
}
function wireTrackerProof(){
 var open=document.getElementById('proofTrackerOpen'),form=document.getElementById('proofTrackerForm');
 if(!open||!form)return;
 open.onclick=function(){form.hidden=false;form.elements.link.focus()};
 form.onsubmit=async function(e){
  e.preventDefault();
  var status=form.querySelector('[role=status]'),submit=form.querySelector('button');
  submit.disabled=true;status.textContent='';
  try{
   var u=new URL(form.elements.link.value);
   var match=/^[/]track[/]([a-f0-9]{48})[/]?$/.exec(u.pathname);
   if((u.origin!==location.origin&&u.origin!=='https://app.contentscale.site')||!match)throw Error();
   var r=await fetch(API+'/tracker'+Q,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:match[1]})});
   var d=await r.json();
   if(!r.ok||!d.success)throw Error();
   proofTrackerHref=d.href;
   var view=document.getElementById('proofTrackerView');
   view.href=proofTrackerHref;view.hidden=false;open.hidden=true;form.reset();form.hidden=true;
  }catch(e){status.textContent=proofText.denied}finally{submit.disabled=false}
 };
}
function publicationHistoryHtml(p,g){var h='';
 if((p.history||[]).length){h+='<details><summary><strong>Implementation history ('+esc(p.history.length)+')</strong></summary><p class="muted">Previous records remain available. Publication declarations are not independent live verification.</p>';(p.history||[]).slice().reverse().forEach(function(item){h+='<div class="card"><strong>'+esc(item.published_on||proofText.pending)+'</strong><p data-no-translate>'+esc(item.summary||'No change summary recorded')+'</p>';if(item.report){h+='<p class="muted">'+esc((item.report.change_types||[]).join(', '))+' · '+esc(item.report.published_at||'')+'</p><p data-no-translate>'+esc(item.report.evidence||'')+'</p><label>Saved implementation report (JSON)<textarea rows="5" readonly data-no-translate>'+esc(JSON.stringify(item.report,null,2))+'</textarea></label>';if(item.owner_report)h+='<label>Website owner change report<textarea rows="8" readonly data-no-translate>'+esc(item.owner_report)+'</textarea></label>'}(item.live_verification_history||[]).forEach(function(v){h+='<p data-no-translate><strong>'+esc(proofText.verified)+'</strong> · '+esc(v.observed_at)+' · '+esc(v.url)+'</p>'});var cmp=item.published_on&&(g&&g.historical_comparisons||[]).find(function(x){return x.published_on===item.published_on});if(cmp){h+='<h3>Google Search performance for this publication date</h3><div class="grid two">'+sideHtml('Before',cmp.windows.before,cmp.before,null)+sideHtml('After',cmp.windows.after,cmp.after,null)+'</div><p class="muted">'+esc(cmp.note)+'</p>';if(cmp.overlapping_publications.length)h+='<p class="note">Other recorded changes fall in this measurement window ('+esc(cmp.overlapping_publications.join(', '))+'). Their effects cannot be isolated.</p>'}h+='</div>'});h+='</details>'}
 return h}
function pubHtml(p,g){if(!p)return '';var h='<h3 id="published" data-no-translate>'+esc(proofText.records)+'</h3>';
 var today=new Date().toISOString().slice(0,10);
 h+='<div id="freePublicationHistory">'+publicationHistoryHtml(p,g)+'</div>';
 h+='<details><summary data-no-translate>'+esc(proofText.reportForm)+'</summary><label for="pubReport" data-no-translate>'+esc(proofText.paste)+'</label><textarea id="pubReport" rows="7" maxlength="16000"></textarea><p><button type="button" class="ghost" id="pubImport" data-no-translate>'+esc(proofText.save)+'</button> <small id="pubImportStatus" role="status"></small></p><div id="pubOwnerReport" hidden><h3>Website owner change report</h3><label for="pubOwnerLang">Report language</label><select id="pubOwnerLang"><option value="en">English</option><option value="nl">Nederlands</option><option value="es">Español</option></select><textarea id="pubOwnerText" rows="10" readonly></textarea><p><button type="button" class="ghost" id="pubOwnerCopy">Copy owner report</button> <button type="button" class="ghost" id="pubOwnerDownload">Download owner report</button> <small id="pubOwnerStatus" role="status"></small></p></div><p class="muted">The report is saved in history. Confirm the date separately once changes go live.</p></details>';
 if(p.published_on){h+=(p.note?'<p data-no-translate>'+esc('What was changed: “'+p.note+'”')+'</p>':'');h+='<p class="lead"><strong>Published on '+esc(fmtD(p.published_on))+'.</strong> '+(p.stopped?'The reminder is stopped.':p.reminder_sent_at?'The reminder was sent on '+esc(fmtD(p.reminder_sent_at))+'.':p.reminder_due_at?'One e-mail on '+esc(fmtD(p.reminder_due_at))+' to '+esc(p.email_hint)+': which two periods to export from Search Console.':'No e-mail reminder.')+'</p>';
  if(!p.email_configured&&p.reminder_due_at&&!p.reminder_sent_at)h+='<p class="note">E-mail is not set up on this server, so no e-mail will arrive. Come back to this page after '+esc(fmtD(p.reminder_due_at))+'; the steps below work without it.</p>';
  var c=g&&g.comparison;if(c){h+='<h3>Before and after in Google (Search Console)</h3><div class="grid two">'+sideHtml('Before',c.windows.before,c.before,c.undated)+sideHtml('After',c.windows.after,c.after,null)+'</div><p class="muted">'+esc(c.note)+'</p>';
   if(!c.ready)h+='<p>Export from Search Console: Performance → filter Page → “Exact URL” → this page → Date → Custom → '+(c.before?'':'<strong>'+esc(fmtD(c.windows.before.start))+' – '+esc(fmtD(c.windows.before.end))+'</strong> (before)')+(!c.before&&!c.after?' and ':'')+(c.after?'':'<strong>'+esc(fmtD(c.windows.after.start))+' – '+esc(fmtD(c.windows.after.end))+'</strong> (after, once these 4 weeks have passed)')+' → Export → Download CSV. Upload it under Search Console above.</p>'}
  h+='<form id="pubVerify" data-no-translate><label>'+esc(proofText.excerpt)+'<textarea name="excerpt" rows="3" minlength="200" maxlength="12000" required></textarea></label><p><button type="submit" class="ghost">'+esc(proofText.verify)+'</button> <small role="status"></small></p></form>';
  h+='<p><button type="button" class="ghost" id="pubChange">Change the date</button> <button type="button" class="ghost" id="pubClear">Remove the date</button> <small role="status" id="pubStatus"></small></p>';
  h+='<div id="pubForm" hidden>'}else{h+='<p>Your editor puts the package on your website; nothing is published by this check. Once the change is live, enter the date here. About four weeks later you get one e-mail with the two periods to compare in Search Console, and this page shows them side by side.</p><details id="pubOpen"><summary><strong>The change is live: enter the date</strong></summary><div id="pubForm">'}
 h+='<label for="pubDate">Date the page changes went live (UTC)</label><input id="pubDate" type="date" max="'+today+'" value="'+esc(p.published_on||'')+'">';
 h+='<label for="pubNote">What changes were implemented on this page?</label><p class="muted">Record actual page changes. Search Console and AI visibility measurements help assess their impact; these are not changes to Search Console itself.</p><textarea id="pubNote" rows="3" maxlength="500">'+esc(p.note||p.note_suggestion||'')+'</textarea>';

 h+='<label class="check"><input type="checkbox" id="pubRemind" checked><span>E-mail me ('+esc(p.email_hint)+') once, about four weeks later. You can stop it with the link in the e-mail.</span></label>';
 h+='<p><button type="button" id="pubSave">Save the date</button> <small role="status" id="pubSaveStatus"></small></p></div>'+(p.published_on?'':'</details>');
 return h}
function wirePub(gsc){var save=document.getElementById('pubSave');if(!save)return;
 var reload=async function(){var d=await (await fetch(API+Q,{cache:'no-store'})).json();var box=document.getElementById('pubBox');if(box&&d.success){box.innerHTML=pubHtml(d.publication,d.gsc);wirePub(d.gsc)}var el=document.getElementById('published');if(el)el.scrollIntoView()};
 var verify=document.getElementById('pubVerify');
 if(verify)verify.onsubmit=async function(e){e.preventDefault();var button=verify.querySelector('button'),st=verify.querySelector('[role=status]');
  button.disabled=true;st.textContent='';
  try{var r=await fetch(API+'/publication/verify'+Q,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({excerpt:verify.elements.excerpt.value})});
   if(!r.ok)throw Error();await reload();document.querySelector('#pubVerify [role=status]').textContent=proofText.verified;
  }catch(e){st.textContent=proofText.failed}finally{button.disabled=false}
 };
 var imp=document.getElementById('pubImport'),ownerCopies=null,importedReport=null;
 var ownerLang=document.getElementById('pubOwnerLang'),ownerText=document.getElementById('pubOwnerText');
 if(ownerLang){ownerLang.value=['en','nl','es'].includes(PAGE_LANG)?PAGE_LANG:'en';ownerLang.onchange=function(){if(ownerCopies)ownerText.value=ownerCopies[ownerLang.value]||ownerCopies.en};
 document.getElementById('pubOwnerCopy').onclick=async function(){try{await navigator.clipboard.writeText(ownerText.value);document.getElementById('pubOwnerStatus').textContent='Owner report copied.'}catch(e){document.getElementById('pubOwnerStatus').textContent='Copy unavailable; download the report.'}};
 document.getElementById('pubOwnerDownload').onclick=function(){var u=URL.createObjectURL(new Blob([ownerText.value],{type:'text/plain;charset=utf-8'})),a=document.createElement('a');a.href=u;a.download='website-change-report-'+ownerLang.value+'.txt';document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(u)},2000)};
 }
 if(imp)imp.onclick=async function(){
  var st=document.getElementById('pubImportStatus'),raw=document.getElementById('pubReport').value;
  imp.disabled=true;importedReport=null;ownerCopies=null;document.getElementById('pubOwnerReport').hidden=true;ownerText.value='';st.textContent='Validating report…';
  try{
   var res=await fetch(API+'/implementation-report'+Q,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({report:raw})});
   var data=await res.json();if(!res.ok||!data.success)throw Error(data.error||'Invalid report');
   var report=data.report;
   var history=document.getElementById('freePublicationHistory');if(history&&data.publication)history.innerHTML=publicationHistoryHtml(data.publication,gsc);
   ownerCopies=data.owner_reports;ownerText.value=ownerCopies[ownerLang.value]||ownerCopies.en;document.getElementById('pubOwnerReport').hidden=false;
   if(report.status!=='published'){st.textContent='Report saved in history. Publication unconfirmed.';return}
   var date=document.getElementById('pubDate'),note=document.getElementById('pubNote');
   if((date.value||note.value)&&!confirm('Replace the current unsaved date and summary with this report?')){st.textContent='Report saved in history. Publication fields unchanged.';return}
   date.value=report.published_on;note.value=report.summary;importedReport=report;
   document.getElementById('pubForm').hidden=false;var publicationDetails=document.getElementById('pubOpen');if(publicationDetails)publicationDetails.open=true;
   st.textContent='Report saved in history. Review and confirm the date once the page is live.';
  }catch(e){st.textContent=e.message||'Could not import report'}finally{imp.disabled=false}
 };
 var ch=document.getElementById('pubChange');if(ch)ch.onclick=function(){document.getElementById('pubForm').hidden=false};
 var cl=document.getElementById('pubClear');if(cl)cl.onclick=async function(){if(!confirm('Remove the date and the reminder?'))return;await fetch(API+'/publication'+Q,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({clear:true})});reload()};
 save.onclick=async function(){var st=document.getElementById('pubSaveStatus'),v=document.getElementById('pubDate').value;if(!v){st.textContent='Choose the date first.';return}save.disabled=true;save.classList.add('is-working');save.setAttribute('aria-busy','true');st.textContent='Saving…';
  try{var r=await fetch(API+'/publication'+Q,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({published_on:v,remind:document.getElementById('pubRemind').checked,note:document.getElementById('pubNote').value,implementation_report:importedReport})});var x=await r.json();if(!x.success)throw Error(x.error||'Not saved');await reload()}
  catch(err){st.textContent=err.message;save.disabled=false;save.classList.remove('is-working');save.removeAttribute('aria-busy');save.classList.add('action-failed')}}}
// One editorial brief: an actionable instruction, precise existing-page placement and attributable proof.
// One list for the editor: what to put into the content, from most to least important (owner 2026-11-19).
var PRIO_TIER={MOST_IMPORTANT:'Most important',IMPORTANT:'Important',USEFUL:'Useful',OPTIONAL:'Optional'};
var PRIO_ACTION={ADD:'Add a section',IMPROVE:'Improve an existing section',ADD_ELEMENT:'Add a page element',ADD_OWN_FACT:'Add your own fact',LINK_OWN_PRICE:'Link to your price page',PRICE_ON_PAGE:'Already on your page — check',ON_SERVICE_PAGE:'Belongs on your service page',ON_SERVICE_PAGE_DONE:'Done — already on your service page',PRICE_LINKED:'Done — price named and linked'};
// The outcome of the research in plain words (owner 2026-11-20: "alles in normale taal"), never a status code.
function rankingEvidenceProblem(s){
 if(!s)return null;
 var c=s.checked||{},read=c.ranking_pages_read;
 if(s.decision!=='DATA_BLOCKED'||read==null||Number(read)>=2)return null;
 if(Number(read)===1)return {title:'Only one ranking page could be compared',line:'At least two ranking pages are needed to verify a content opportunity.'};
 if(c.google_lookup_status==='OPTIONAL_PROVIDER_NOT_CONFIGURED')
  return {title:'No ranking pages could be compared',line:'The Google search provider was not configured for this check.'};
 if(c.google_lookup_status==='OPTIONAL_PROVIDER_UNAVAILABLE'){
  var status=/^HTTP_([1-5][0-9]{2})$/.exec(c.google_lookup_error||'');
  var line=c.google_lookup_failure==='CREDITS_EXHAUSTED'?'Serper reported insufficient search credits.':
   c.google_lookup_failure==='ACCESS_REJECTED'?'Serper rejected access to the search API.':
   c.google_lookup_failure==='INVALID_SEARCH_INPUT'||(status&&status[1]==='400')?'Serper rejected this search request.':
   'The Google search provider was unavailable during this check.';
  return {title:'No ranking pages could be compared',line:line+(status?' (HTTP '+status[1]+')':'')};
 }
 if(Number(c.ranking_results_considered)>0)return {title:'No ranking pages could be compared',line:'Search results were available, but none of their pages could be read and used for comparison.'};
 return {title:'No ranking pages could be compared',line:'This check did not collect any usable ranking pages. It cannot verify a content opportunity.'};
}
function outcomeOf(s,d){var problem=rankingEvidenceProblem(s);if(problem)return problem;var cov=d&&d.competitors&&d.competitors.coverage,
 items=((s.gaps&&s.gaps.items)||[]).filter(function(x){return x.group!=='PAGE_ELEMENT'&&x.group!=='NOT_RELEVANT'});
 if(s.decision==='NO_CHANGE')return {title:'Keep your page as it is',line:'Your page already answers this search. Nothing needs to change now.'};
 if(s.decision==='DATA_BLOCKED'){
  if(cov&&cov.total&&cov.on_page/cov.total>=0.75){var left=cov.total-cov.on_page;
   return {title:'Your page already covers most of what the top Google pages cover',line:cov.on_page+' of '+cov.total+' topics on the ranking pages are already on your page. '+
    (left&&cov.one_site>=left?'The '+left+' remaining topic(s) each appear on only one site: ideas to consider, not must-haves.':left?'The '+left+' remaining topic(s) are in the list below: ideas to consider, not must-haves.':'')}}
  return {title:'The top Google pages do not agree, so there is no firm advice',line:'They answer this search in different ways, so no missing topic is confirmed by two or more of them. The list below shows ideas to check, most useful first.'}}
 var n=items.filter(function(x){return x.recommended&&x.writable!==false}).length;
 if(n)return {title:n===1?'1 thing to improve on your page':n+' things to improve on your page',line:'Compared with the pages Google ranks for this search. Most important first. You decide what goes on your page; nothing is published automatically.'};
 return {title:'No clear improvement found',line:'The research found no change that the top Google pages clearly agree on. The list below shows ideas to check.'}}
function prioritiesHtml(cp){
 if(!cp||!((cp.items||[]).length||(cp.trim||[]).length||cp.best_own_page))return '';
 var research=cp.status==='RESEARCH_ONLY';
 var h='<section class="card growth-priorities" id="growthPriorities" aria-labelledby="growthPrioritiesTitle"><h2 id="growthPrioritiesTitle">What to put in your content — most to least important</h2>'+
  (cp.best_own_page?'<div class="card prio-best" id="bestOwnPage"><strong>Best match on your site for this question</strong><p><a href="'+esc(cp.best_own_page.url)+'" target="_blank" rel="noopener noreferrer">'+esc(cp.best_own_page.url)+'</a></p><p>It already states your price. Answer the price there; on this page, add one short line that links to it.</p>'+(cp.best_own_page.excerpt?'<p><small class="muted" data-no-translate>“'+esc(cp.best_own_page.excerpt)+'”</small></p>':'')+'</div>':'')+
  '<p class="muted">'+esc(research?'Ideas to check, most useful first. None of them is a must-have: use one only if it fits your business.':'Most important first. Check every point and the facts; nothing is published automatically.')+'</p><ol class="prio-list">';
 cp.items.slice(0,25).forEach(function(x){
  var ev=(x.evidence||[]).slice(0,5);
  h+='<li class="prio-item prio-'+esc(String(x.tier).toLowerCase())+'"><div class="prio-head"><strong>'+esc(x.title)+'</strong> <span class="prio-tier">'+esc(PRIO_TIER[x.tier]||x.tier)+'</span> <span class="prio-action">'+esc(PRIO_ACTION[x.action]||x.action)+'</span></div>'+
   '<p><small>'+esc(x.where)+'</small></p><p>'+(x.instruction_parts||[x.instruction]).map(function(t){return '<span>'+esc(t)+'</span>'}).join(' ')+'</p>'+
   (x.needs_business_fact?'<p class="prio-fact"><strong>Needs your own confirmed fact.</strong></p>':'')+
   '<details><summary><span>Why this position · score '+esc(x.score)+'</span></summary><ul>'+(x.why||[]).map(function(w){return '<li>'+esc(w)+'</li>'}).join('')+'</ul>'+
   (ev.length?'<p><small>Sources:</small></p><ul>'+ev.map(function(e){return '<li><a href="'+esc(e.url)+'" target="_blank" rel="noopener noreferrer">'+esc(e.heading||e.site||e.url)+'</a></li>'}).join('')+'</ul>':'')+'</details></li>';
 });
 h+='</ol>';
 if((cp.observations||[]).length)h+='<details><summary>Research observations, not content advice ('+cp.observations.length+')</summary><ul>'+cp.observations.map(function(o){return '<li><span data-no-translate>'+esc(o.title)+'</span> — <small>'+esc(o.reason)+'</small></li>'}).join('')+'</ul></details>';
 if(cp.trim_note)h+='<p class="muted">'+esc(cp.trim_note)+'</p>';
 if((cp.trim||[]).length)h+='<h3>What could be shorter or moved — does not answer this search</h3><p class="muted">Not deleted automatically. Check each section against what the searcher wants.</p><ol class="prio-list">'+
  cp.trim.map(function(t){return '<li class="prio-item prio-trim"><div class="prio-head"><strong>'+esc(t.heading)+'</strong> <span class="prio-action">Shorten or move</span>'+(t.words?' <small>'+esc(t.words)+' words</small>':'')+'</div><p><small>'+esc(t.reason)+'</small></p><p>'+esc(t.instruction)+'</p></li>'}).join('')+'</ol>';
 if((cp.keep||[]).length)h+='<details><summary>Keep as it is ('+cp.keep.length+')</summary><p class="muted">Only on your page; do not remove it while editing.</p><ul>'+cp.keep.map(function(k){return '<li>'+esc(k.heading)+'</li>'}).join('')+'</ul></details>';
 h+='<details><summary>How the order is calculated</summary><p class="muted">'+esc(cp.method)+'</p></details></section>';
 return h;
}
function prewriteAdditions(d){
 var prewrite=d&&d.proof_history&&d.proof_history.prewrite,items=prewrite&&prewrite.additions;
 if(!Array.isArray(items)||!items.length)return null;
 var t=({
  en:{title:'What to add from the Pre-Write research',note:'Compare these earlier findings with the current Free Growth evidence before editing.',gap:'Gap',add:'Suggested addition'},
  nl:{title:'Wat je volgens het Pre-Write-onderzoek kunt toevoegen',note:'Vergelijk deze eerdere bevindingen met het actuele Free Growth-bewijs voordat je de pagina aanpast.',gap:'Hiaat',add:'Voorgestelde toevoeging'},
  es:{title:'Qué añadir según la investigación de Pre-Write',note:'Contrasta estos hallazgos anteriores con las evidencias actuales de Free Growth antes de editar.',gap:'Carencia',add:'Mejora propuesta'}
 })[PAGE_LANG];
 return t?{t:t,items:items}:null;
}
function prewriteAdditionsHtml(d){
 var handoff=prewriteAdditions(d);
 if(!handoff)return '';
 var t=handoff.t;
 return '<section id="prewriteAdditions"><h3>'+esc(t.title)+'</h3><p>'+esc(t.note)+'</p><ol>'+handoff.items.map(function(x){
  return '<li value="'+esc(x.position)+'"><strong>'+esc(t.gap)+'</strong> · '+esc(x.gap)+'<br><strong>'+esc(t.add)+'</strong> · '+esc(x.add)+'</li>';
 }).join('')+'</ol></section>';
}
function prioritiesText(cp){
 if(!cp||!((cp.items||[]).length||(cp.trim||[]).length||cp.best_own_page))return [];
 var L=['## What to put in your content — most to least important','',cp.status==='RESEARCH_ONLY'?'Ideas to check, most useful first. None of them is a must-have: use one only if it fits your business.':'Most important first. Check every point and the facts; nothing is published automatically.',''];
 cp.items.forEach(function(x){
  L.push(x.rank+'. '+x.title+' — '+(PRIO_TIER[x.tier]||x.tier)+' · '+(PRIO_ACTION[x.action]||x.action)+' · score '+x.score);
  L.push('   - Where: '+x.where);L.push('   - Instruction: '+x.instruction);
  if(x.needs_business_fact)L.push('   - Needs your own confirmed fact.');
  L.push('   - Why: '+(x.why||[]).join(' · '));
  (x.evidence||[]).slice(0,5).forEach(function(e){L.push('   - Source: '+e.url)});
 });
 if((cp.observations||[]).length){L.push('','## Research observations, not content advice','');cp.observations.forEach(function(o){L.push('- '+o.title+' — '+o.reason+(o.sources&&o.sources[0]?' Source: '+o.sources[0]:''))})}
 if(cp.trim_note)L.push('',cp.trim_note);
 if((cp.trim||[]).length){L.push('','## What could be shorter or moved — does not answer this search','');cp.trim.forEach(function(t){L.push('- '+t.heading+(t.words?' ('+t.words+' words)':'')+' — '+t.reason+' '+t.instruction)})}
 if((cp.keep||[]).length){L.push('','Keep as it is:');cp.keep.forEach(function(k){L.push('- '+k.heading)})}
 L.push('','How the order is calculated: '+cp.method,'');
 return L;
}
// The result in one place: the outcome in plain words, then what to put in your content, most to least important.
function toolAccessHtml(access){
 if(!access||!access.viewports)return '';
 var t=({
  en:{title:'Tool access on the first screen',intro:'Most of the Google results reviewed for this search were tool pages.',desktop:'Desktop',mobile:'Mobile',INLINE:'Tool controls are visible immediately.',DIRECT_LINK:'A visible link leads directly to a page with tool controls.',DIRECT_JUMP:'A visible link jumps straight to the tool on this page.',BELOW_FIRST_SCREEN:'The controls appear further down. Move them up or add a direct button near the heading.',NOT_OBSERVED:'No direct access was observed. Add the tool or a direct button near the heading.',UNVERIFIED:'Direct access could not be verified in this view.'},
  nl:{title:'Toegang tot de tool op het eerste scherm',intro:'De meeste bekeken Google-resultaten voor deze zoekterm waren toolpagina’s.',desktop:'Desktop',mobile:'Mobiel',INLINE:'De bediening van de tool is meteen zichtbaar.',DIRECT_LINK:'Een zichtbare link leidt rechtstreeks naar een pagina met de tool.',DIRECT_JUMP:'Een zichtbare link springt rechtstreeks naar de tool op deze pagina.',BELOW_FIRST_SCREEN:'De bediening staat lager op de pagina. Verplaats die omhoog of voeg bij de kop een directe knop toe.',NOT_OBSERVED:'Er is geen directe toegang waargenomen. Plaats de tool of een directe knop bij de kop.',UNVERIFIED:'Directe toegang kon in deze weergave niet worden vastgesteld.'},
  es:{title:'Acceso a la herramienta en la primera pantalla',intro:'La mayoría de los resultados de Google analizados para esta búsqueda eran páginas de herramientas.',desktop:'Ordenador',mobile:'Móvil',INLINE:'Los controles de la herramienta se ven de inmediato.',DIRECT_LINK:'Un enlace visible lleva directamente a una página con la herramienta.',DIRECT_JUMP:'Un enlace visible salta directamente a la herramienta en esta página.',BELOW_FIRST_SCREEN:'Los controles aparecen más abajo. Súbelos o añade un botón de acceso directo junto al encabezado.',NOT_OBSERVED:'No se observó un acceso directo. Coloca la herramienta o un botón directo junto al encabezado.',UNVERIFIED:'No se pudo comprobar el acceso directo en esta vista.'}
 })[PAGE_LANG]||null;
 if(!t)return '';
 return '<section id="toolAccess" class="card"><h2>'+esc(t.title)+'</h2><p>'+esc(t.intro)+'</p><ul>'+['desktop','mobile'].map(function(name){
  var item=access.viewports[name]||{},target=item.status==='DIRECT_LINK'&&item.url?' <small>'+esc(item.url)+'</small>':'';
  return '<li><strong>'+esc(t[name])+'</strong> · '+esc(t[item.status]||t.UNVERIFIED)+target+'</li>';
 }).join('')+'</ul></section>';
}
// Improve without rewriting (owner 2026-12-05): the decision first, then what was read, then one action. Data in the
// block (addresses, link text, paragraphs) is never translated; every sentence is its own text node for the NL/ES layer.
function noRewriteHtml(s){
 var n=s&&s.no_rewrite;if(!n||!n.verdict)return '';
 var L=n.links||{},ok=L.status==='OBSERVED',props=ok?(L.proposals||[]):[],v=n.verdict,h='';
 var line={KEEP_TEXT_ADD_LINKS:'Keep the text. Add incoming links from these '+props.length+' existing page(s).',
  KEEP_TEXT_NO_LINK_FOUND:'Keep the text. Leave the page as it is and measure.',KEEP_TEXT_LINKS_UNKNOWN:'Keep the text. Leave the page as it is and measure.',
  IMPROVE_CORE_ANSWERS:'Improve the core answers first: ContentScore '+(n.quality&&n.quality.score)+'/100, below the '+((n.quality&&n.quality.threshold)||70)+' needed to keep the text.',
  QUALITY_NOT_ASSESSED:'No topic is missing, but the quality of the text could not be assessed.',
  COPIED_TEXT:'Write the text in your own words first: '+Math.round(((n.copy&&n.copy.max_share)||0)*100)+'% of it stands word for word on a ranking page.',
  EXPAND_SAME_URL:'The page needs a missing answer: plan the expansion of this same page in Free Pre-Write',
  NEW_PAGE:'This search needs its own page: make a brief for a new page in Free Pre-Write',
  UNDECIDED:'Undecided: not enough reliable evidence for a decision.'}[v]||'';
 h+='<section class="card no-rewrite" id="noRewrite" aria-labelledby="noRewriteTitle"><p class="kicker"><span>Improve without rewriting</span></p>';
 h+='<h2 id="noRewriteTitle"><span>'+esc(line)+'</span></h2>';
 if(n.keeps_text)h+='<p class="muted"><span>The research found that this page already fits the search. Changing the text without a reason can do more harm than good.</span></p>';
 var q=n.quality;
 if(n.keeps_text&&q)h+='<p class="muted"><span>'+esc('ContentScore '+q.score+'/100. From '+(q.threshold||70)+' the text can stay.')+'</span></p>';
 if(v==='IMPROVE_CORE_ANSWERS'){
  h+='<p class="muted"><span>No topic is missing compared with the ranking pages, but the text itself scores too low. Make the core answers precise: which product or service, which property, which value and under which conditions.</span></p>';
  if(q&&(q.weakest||[]).length)h+='<p><small><span>Weakest points from the scan:</span></small></p><ul class="nr-weakest">'+q.weakest.map(function(w){return '<li><strong data-no-translate>'+esc(w.title)+'</strong>'+(w.description?' <small data-no-translate>'+esc(w.description)+'</small>':'')+'</li>'}).join('')+'</ul>';
 }
 if(v==='QUALITY_NOT_ASSESSED')h+='<p><a href="#graafGrowth"><span>'+esc('Run the ContentScore scan on this page: from '+((q&&q.threshold)||70)+'/100 the text can stay.')+'</span></a></p>';
 // The first action comes before the second (links), so Pre-Write sits directly under the decision.
 if(n.prewrite_url){var u=new URL(n.prewrite_url,location.origin);u.searchParams.set('lang',PAGE_LANG);
  h+='<p><a class="btn" href="'+esc(u.pathname+u.search)+'"><span>'+(v==='IMPROVE_CORE_ANSWERS'?'Improve the core answers in Free Pre-Write':'Open Free Pre-Write')+'</span></a></p>'}
 if(ok){
  // The coverage sits with the advice: with zero links found, how much was read decides how much the result is worth.
  h+='<p class="nr-counts"><strong><span>'+esc(L.already_linking.length?L.already_linking.length+' incoming links found in '+L.pages_read+' pages read.':'No incoming links found in '+L.pages_read+' pages read.')+'</span></strong>'+
   ' <span>'+esc('We tried to read '+L.pages_considered+' of the '+L.candidates_found+' known pages of this site.')+'</span>'+
   (L.pages_unavailable?' <span>'+esc(L.pages_unavailable+' could not be read.')+'</span>':'')+'</p>';
  if(n.keeps_text&&!props.length)h+='<p><span>No new place for a link was found in the pages read.</span></p>';
 }else if(n.keeps_text)h+='<p><span>Incoming links could not be checked for this page.</span></p>';
 if(props.length){
  if(!n.keeps_text)h+='<h3><span>After that: incoming links</span></h3>';
  h+='<ol class="nr-proposals">'+props.map(function(p,i){
   return '<li><p><small><span>From</span></small> <a href="'+esc(p.source)+'" target="_blank" rel="noopener" data-no-translate>'+esc(p.source)+'</a></p>'+
    '<p><small><span>Link text</span></small> <strong data-no-translate>'+esc(p.anchor)+'</strong>'+(p.heading?' <small><span>In the paragraph under</span></small> <em data-no-translate>'+esc(p.heading)+'</em>':'')+'</p>'+
    ((p.match_words||[]).length?'<p><small><span>Link text contains these words of the search term:</span></small> <span data-no-translate>'+esc(p.match_words.join(', '))+'</span></p>':'')+
    '<blockquote>'+esc(p.paragraph)+'</blockquote>'+
    '<p><button type="button" class="ghost nrLinkCheck" data-i="'+i+'"><span>Check that this link is live</span></button> <small class="nrLinkState" data-i="'+i+'">'+nrLinkState(n.link_checks,i)+'</small></p></li>'}).join('')+'</ol>';
  if(n.keeps_text)h+='<p class="muted"><span>Next: place the links you approve, then check that the text stayed the same.</span></p>';
 }
 // The text proof belongs to "keep the text"; when the core answers must improve, the text is meant to change.
 if(n.keeps_text&&n.text&&n.text.sha256){
  h+='<div class="nr-text"><p><small><span>Text fingerprint taken at the check</span></small> <code data-no-translate>'+esc(String(n.text.sha256).slice(0,16))+'</code></p>'+
   '<p><button type="button" class="ghost" id="nrTextCheck"><span>Check that the text stayed the same</span></button> <small id="nrTextStatus" role="status"></small></p>'+
   '<ul id="nrChecks">'+nrChecksHtml(n.text_checks)+'</ul></div>';
 }
 // Evidence of effort (owner 2026-12-05): only countable signs on the page, and the copy comparison.
 var e=n.effort;
 if(e){var it=function(t){return '<li><span>'+esc(t)+'</span></li>'};
  h+='<details class="nr-effort"'+(n.verdict==='COPIED_TEXT'?' open':'')+'><summary><span>Evidence of effort on the page</span></summary><p class="muted"><span>Google’s quality raters judge the effort behind the main content. These are the countable signs of it on this page.</span></p><ul>'+
   (e.author&&e.author.found?'<li><span>Author named:</span> <span data-no-translate>'+esc(e.author.name||'')+'</span></li>':it('No author named'))+
   it('Links to sources on other sites: '+e.external_sources)+
   it('Own images: '+e.images.own+' · stock photos recognised: '+e.images.stock)+
   (e.dates&&e.dates.modified?'<li><span>Last updated:</span> <span data-no-translate>'+esc(e.dates.modified)+'</span></li>':e.dates&&e.dates.published?'<li><span>Published:</span> <span data-no-translate>'+esc(e.dates.published)+'</span></li>':it('No date shown'))+
   it('Interactive parts (calculator, form): '+e.interactive)+
   (n.copy?it('Compared with '+n.copy.pages_compared+' ranking pages: at most '+Math.round(n.copy.max_share*100)+'% of the text is the same word for word.'):it('Copied text could not be compared with ranking pages.'))+
   '</ul></details>';
 }
 if(n.note)h+='<p class="note"><span>'+esc(n.note)+'</span></p>';
 return h+'</section>';
}
// The first successful public check is the date the link was live at the latest; until then the last failed check.
function nrLinkState(list,i){
 var mine=(list||[]).filter(function(c){return c.index===i}),live=mine.filter(function(c){return c.live===true})[0],last=mine[mine.length-1];
 if(live)return '<span>Link live since</span> <span data-no-translate>'+esc(String(live.checked_at).slice(0,10))+'</span>';
 if(last&&last.live===false)return '<span>Link not found on the page yet</span> <span data-no-translate>'+esc(String(last.checked_at).slice(0,10))+'</span>';
 return '';
}
function nrChecksHtml(list){
 return (list||[]).slice().reverse().map(function(c){return '<li><span>'+(c.unchanged?'Text unchanged since the check':'Text changed since the check')+'</span> <small data-no-translate>'+esc(String(c.checked_at||'').slice(0,10))+'</small></li>'}).join('');
}
/*noRewriteEnd*/
function wireNoRewrite(){
 document.querySelectorAll('.nrLinkCheck').forEach(function(btn){btn.onclick=async function(){
  var i=Number(btn.getAttribute('data-i')),st=document.querySelector('.nrLinkState[data-i="'+i+'"]');btn.disabled=true;
  try{var r=await fetch(API+'/link-check'+Q,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({index:i})});var x=await r.json();
   if(!x.success)throw Error(x.error||'Check failed');st.innerHTML=nrLinkState(x.link_checks,i)}
  catch(e){st.textContent=e.message}finally{btn.disabled=false}}});
 var b=document.getElementById('nrTextCheck');if(!b)return;
 b.onclick=async function(){var st=document.getElementById('nrTextStatus');b.disabled=true;st.textContent='';
  try{var r=await fetch(API+'/text-check'+Q,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});var x=await r.json();
   if(!x.success)throw Error(x.error||'Check failed');document.getElementById('nrChecks').innerHTML=nrChecksHtml(x.text_checks)}
  catch(e){st.textContent=e.message}finally{b.disabled=false}};
}
function growthBriefHtml(s,d){
 var o=outcomeOf(s,d);
 return '<section class="growth-brief" id="growthOneBrief" aria-label="Result">'+
  '<div class="growth-brief-head"><small>ONE RESEARCH · ONE RESULT</small><h2>'+esc(o.title)+'</h2><p>'+esc(o.line)+'</p></div>'+
  '<p class="growth-brief-jump"><a href="#briefExport">↓ Download the brief for an editor or another AI tool</a></p>'+
  prioritiesHtml(d.content_priorities)+prewriteAdditionsHtml(d)+'</section>';
}
// Sources and full detail per topic: part of the evidence at the bottom of the result, not a second list at the top.
function briefSourcesHtml(s,d){
 var blocked=s.decision==='DATA_BLOCKED',unchanged=s.decision==='NO_CHANGE',
  list=(s.gaps&&s.gaps.items||[]).filter(function(x){return x.group!=='PAGE_ELEMENT'&&x.group!=='NOT_RELEVANT'}),
  ranked=list.slice().sort(function(a,b){return (b.recommended===true)-(a.recommended===true)||
   Number(b.priority&&b.priority.sources||b.examples&&b.examples.length||0)-Number(a.priority&&a.priority.sources||a.examples&&a.examples.length||0)}),
  verified=blocked||unchanged?[]:ranked.filter(function(x){return x.recommended&&x.writable!==false}),
  observations=ranked.filter(function(x){return !verified.some(function(y){return y.id===x.id})}),
  ai=d.ai&&d.ai.summary,aiN=ai?Number(ai.checked)||0:0,fc=d.research_reader,
  line=blocked?'No verified content improvement. The findings below are observations, not instructions to publish.':
   unchanged?'No content change required for this question. Keep what already works.':
   verified.length?verified.length+' evidence-supported content priorit'+(verified.length===1?'y':'ies')+' to review.':'No confirmed change to recommend.';
 function item(x,i,confirmed){
  var evidence=(x.examples||[]).filter(function(e){return !!e.url}),where=x.placement&&x.placement.section_heading?'Inside or after “'+x.placement.section_heading+'”':
   x.your_section?'Near existing section “'+x.your_section+'”':'Only where it answers this page’s customer question',
   proof=x.priority&&x.priority.why&&x.priority.why.length?x.priority.why.join(' · '):x.ai||x.status||'Only a competitor content difference observed',
   demand=x.growth_potential&&x.growth_potential.search_demand,impact=demand&&demand.status!=='NOT_MEASURED'?demand.note:'Ranking/traffic impact not measured',
   cite='AI citation impact unknown unless a current, source-backed AI answer supports it';
  return '<div class="growth-brief-item"><h3>'+esc(i+1)+'. '+esc(x.title)+(confirmed?' · ready for editorial review':' · research only')+'</h3>'+
   '<p><strong>Instruction:</strong> '+esc(confirmed?(x.priority&&x.priority.suggested_action||'Improve the relevant existing section with a concise, verified answer to this customer question. Do not invent service claims.'):'Do not publish this finding yet. First confirm customer intent, whether the content already exists and whether the business can support the claim.')+'</p>'+
   '<p><strong>Placement:</strong> '+esc(where)+'</p>'+
   '<p><strong>Evidence behind this instruction:</strong> '+esc(proof)+'</p>'+
   '<p><strong>Evaluation:</strong> '+esc(impact)+' · '+esc(cite)+'. Verify the effect after publication; no improvement is guaranteed.</p>'+
   '<p><strong>References:</strong> '+esc(evidence.length)+' source page(s)'+(evidence.length?' · URLs below':' · no verified source URL recorded')+'</p>'+
   (evidence.length?'<details class="research-details"><summary>Source URLs and excerpts ('+evidence.length+')</summary><ul>'+evidence.map(function(e){return '<li><a href="'+esc(e.url)+'" target="_blank" rel="noopener noreferrer nofollow">'+esc(e.site||e.url)+'</a> '+(e.heading?'· '+esc(e.heading):'')+(e.excerpt?'<p class="muted">'+esc(e.excerpt)+'</p>':'')+'</li>'}).join('')+'</ul></details>':'')+'</div>';
 }
 var h='<details id="growthBriefDetails" class="card"><summary><strong>Sources and details per topic</strong> · placement, sources, what to check</summary><div class="growth-brief-body">'+
  '<p class="muted">The same research as the list above, per topic: where it goes on your page, the source pages and what to check first.</p>'+
  '<h3>Why this outcome</h3><p>'+esc(s.explanation||line)+'</p>';
 if(verified.length)h+='<h3>Verified editorial priorities ('+verified.length+')</h3>'+verified.map(function(x,i){return item(x,i,true)}).join('');
 else h+='<p><strong>No verified new section to publish.</strong> '+esc(blocked?'Evidence is insufficient for a safe content change.':'Current content may already meet the researched intent.')+'</p>';
 if(observations.length)h+='<details class="research-details"><summary>Other observations for editorial review ('+observations.length+')</summary>'+
  '<p>These topics are not approved recommendations, regardless of competitor headings or keyword overlap.</p>'+
  (blocked||!verified.length?'<p><strong>Do not publish new content based on these observations yet.</strong></p>':'')+
  observations.map(function(x,i){return item(x,i,false)}).join('')+'</details>';
 if((s.gaps&&s.gaps.unique_content||[]).length)h+='<details class="research-details"><summary>Existing content to preserve ('+s.gaps.unique_content.length+')</summary><ul>'+
  s.gaps.unique_content.map(function(x){return '<li>'+esc(x.heading)+'</li>'}).join('')+'</ul></details>';
 return h+'<p class="muted">Ranking impact must be measured using Search Console or position tracking after publication. AI citation status requires actual AI answers with source lists. Firecrawl page reads alone prove neither.</p></div></details>';
}
// What the competitor pages have and your page does not: every Google result, read or not, with the headings of the
// pages that were read. Shown also when no advice is given (then as observations only).
function competitorsHtml(c,s){if(!c||!(c.pages||[]).length)return '';var blocked=s&&s.decision==='DATA_BLOCKED';
 var h='<h3 id="competitors">What the competitor pages have'+(c.missing?' that your page does not ('+c.missing+')':'')+'</h3>';
 h+='<p class="muted">'+(blocked?'Observations only: there was not enough evidence for advice, but this is what Google showed and what the pages that could be read contain.':'What Google showed for this search, and the headings of the pages that could be read, compared with your page.')+'</p>';
 c.pages.forEach(function(p){var miss=(p.headings||[]).filter(function(x){return x.status==='MISSING'||x.status==='PARTLY'}).length;
  h+='<div class="card"><strong>'+(p.position?'#'+esc(p.position)+' ':'')+esc(p.site)+'</strong> <small class="muted">· '+esc(p.status)+(p.read&&p.headings.length?' · '+miss+' of '+p.headings.length+' heading(s) not on your page':'')+'</small>'+
   (p.title?'<br><small>'+esc(p.title)+'</small>':'')+'<br><small><a href="'+esc(p.url)+'" target="_blank" rel="noopener noreferrer nofollow">'+esc(p.url)+'</a></small>'+
   ((p.headings||[]).length?'<ul>'+p.headings.map(function(x){return '<li>'+(x.status==='MISSING'?'<strong>'+esc(x.text)+'</strong> <small class="error">· '+esc(x.label)+'</small>':x.status==='PARTLY'?esc(x.text)+' <small>· '+esc(x.label)+'</small>':esc(x.text)+' <small class="muted">· '+esc(x.label)+'</small>')+'</li>'}).join('')+'</ul>':'')+'</div>'});
 if((c.side_by_side||[]).length){h+='<h3 id="sideBySide">Side by side: what the competitor says, and your page</h3><p class="muted">The competitor’s own words, for comparison only: write your own text with facts you can stand behind, never copy theirs.</p>';
  c.side_by_side.forEach(function(x,i){h+='<div class="card"><strong>'+esc(x.competitor_section)+'</strong> <small class="muted">· '+esc(x.site||'')+'</small><blockquote>'+esc(x.competitor_excerpt)+'</blockquote>'+
   (x.competitor_url?'<p><small>Exact competitor source:</small> <a href="'+esc(x.competitor_url)+'" target="_blank" rel="noopener noreferrer nofollow">'+esc(x.competitor_url)+'</a></p>':'')+
   '<p><small>Your page:</small> '+(x.your_section?'<strong>'+esc(x.your_section)+'</strong>'+(x.your_excerpt?'<br><small>'+esc(x.your_excerpt)+'</small>':''):'<em>no matching section</em>')+'</p>'+
   (x.action?'<p><small>What to do:</small> '+esc(x.action)+'</p>':'')+
   '<p>'+(x.item_id?'<button type="button" class="ghost sbsAdd" data-item="'+esc(x.item_id)+'">Add this topic to my choice</button> ':'')+'<button type="button" class="ghost sbsCopy" data-i="'+i+'">Copy for the editor</button> <small role="status" class="sbsStatus"></small></p></div>'})}
 if((c.your_headings||[]).length)h+='<details class="research-details"><summary>Your page’s headings ('+c.your_headings.length+')</summary><ul>'+c.your_headings.map(function(x){return '<li>'+esc(x)+'</li>'}).join('')+'</ul></details>';
 return h}
function wireSideBySide(c){if(!c||!(c.side_by_side||[]).length)return;
 document.querySelectorAll('.sbsAdd').forEach(function(b){b.onclick=function(){var box=document.querySelector('.gapPick[value="'+b.getAttribute('data-item').replace(/"/g,'')+'"]'),st=b.parentNode.querySelector('.sbsStatus');
  if(!box){st.textContent='This topic is not in the list of step 1.';return}if(!box.checked){box.checked=true;box.dispatchEvent(new Event('change',{bubbles:true}))}st.textContent='Added to your choice in step 1.';b.disabled=true}});
 document.querySelectorAll('.sbsCopy').forEach(function(b){b.onclick=function(){var x=c.side_by_side[Number(b.getAttribute('data-i'))],st=b.parentNode.querySelector('.sbsStatus');
  var t=['Topic: '+x.competitor_section,'What '+(x.site||'the competitor')+' says (do not copy; write your own): '+x.competitor_excerpt,'Your page: '+(x.your_section?x.your_section+(x.your_excerpt?' — '+x.your_excerpt:''):'no matching section'),x.action?'What to do: '+x.action:'',x.competitor_url?'Source: '+x.competitor_url:''].filter(Boolean).join(String.fromCharCode(10));
  if(navigator.clipboard)navigator.clipboard.writeText(t);st.textContent='Copied.'}})}
// The next action, from the state of the check and the current choice (updated while ticking topics).
var NOW_CTX=null;
function nowOf(c,chosen){var d=c.d,stage=c.published?4:c.hasConcepts?2:chosen&&c.canWrite?2:1;
 var now=c.published?{t:'Measure the effect',why:'You recorded the publication date. Upload a new Search Console export after about four weeks to compare before and after.',b:'Go to step 4',to:'stepPublish'}
  :c.hasConcepts?{t:'Check the text and download the CMS package',why:'AI wrote '+d.writing.last.sections.length+' section(s). Read them, keep what is true for your business, then download the package for your website.',b:'Check the text',to:'stepPrepare'}
  :c.blocker?{t:'Keep the page unchanged for now',why:(rankingEvidenceProblem(d.summary)||{}).line||'The top Google pages do not agree on what is missing. The list at the top shows ideas to check.',b:'Open the brief',to:'growthBriefDetails'}
  :!c.hasGaps?{t:'Nothing to add for this search',why:'Your page already covers what the ranking pages cover. See what was checked below.',b:'See what was checked',to:'stepResearch'}
  :chosen&&c.canWrite?{t:'Let AI write the '+chosen+' chosen topic(s)',why:'You chose what goes on your page. AI writes it now; you check everything before anything is downloaded.',b:'Go to step 2: write',to:'stepPrepare'}
  :chosen?{t:'Review the editor brief',why:'All findings and priorities are already included. Optional topic choices are only for automated writing.',b:'Open the brief',to:'growthBriefDetails'}
  :{t:'Use the complete Growth brief',why:'One brief includes all evidence-backed priorities, observed differences, sources and next steps. Nothing needs ticking.',b:'Open the brief',to:'growthBriefDetails'};
 return {stage:stage,now:now}}
function cockpitInner(c,chosen){var x=nowOf(c,chosen),now=x.now,stage=x.stage;
 return '<span class="growth-eyebrow">STEP '+stage+' OF 4 · DO THIS NOW</span><h2 id="freeActionTitle">'+esc(now.t)+'</h2><p>'+esc(now.why)+'</p><a class="growth-next-btn" href="#'+esc(now.to)+'">'+esc(now.b)+' <span aria-hidden="true">→</span></a>'+(c.selfOpen?'<p class="growth-subline">Also: <a href="#selfDo" style="color:inherit">'+c.selfOpen+' thing(s) to do yourself</a> (schema, Bing, listings, facts) — Growth does not write these.</p>':'')+'<div class="growth-flow" aria-label="Workflow progress">'+[['Choose','stepReview'],['Write','stepPrepare'],['Brief','briefExport'],['Publish & measure','stepPublish']].map(function(st,i){var cls=i+1<stage?'complete':i+1===stage?'active':'';return '<span class="'+cls+'"><a href="#'+st[1]+'">'+(i+1<stage?'✓ ':(i+1)+'. ')+esc(st[0])+'</a></span>'}).join('')+'</div>'}
// When the "Do this now" card is scrolled out of view, the same action sits in a bar at the bottom of the screen,
// so the next step is always one click away (no scrolling back up).
function updateNow(chosen){if(!NOW_CTX)return;var card=document.getElementById('freeNextAction');if(card)card.innerHTML=cockpitInner(NOW_CTX,chosen);
 var x=nowOf(NOW_CTX,chosen),bar=document.getElementById('nowBar');if(!bar)return;if(!card){bar.hidden=true;return;}
 bar.innerHTML='<span><small>Step '+x.stage+' of 4 · do this now</small><strong>'+esc(x.now.t)+'</strong></span><a class="btn" href="#'+esc(x.now.to)+'">'+esc(x.now.b)+' →</a><a class="now-top" href="#freeNextAction" aria-label="Back to the top">↑ Top</a>'}
var nowObs=null;
function wireNowBar(){var card=document.getElementById('freeNextAction'),bar=document.getElementById('nowBar');if(!bar){bar=document.createElement('div');bar.id='nowBar';bar.className='now-bar';bar.hidden=true;bar.setAttribute('role','region');bar.setAttribute('aria-label','Next action');document.body.appendChild(bar)}
 if(!card||!window.IntersectionObserver)return;if(nowObs)nowObs.disconnect();
 nowObs=new IntersectionObserver(function(es){var off=!es[0].isIntersecting&&es[0].boundingClientRect.top<0;bar.hidden=!off;document.body.style.paddingBottom=off?'84px':''},{threshold:0});nowObs.observe(card)}

function graafHtml(d){
 var l=({en:{title:'GRAAF ContentScore',first:'First recorded measurement',current:'Current measurement',none:'No measurement yet',scan:'Scan live page',again:'Rescan live page',history:'Scan history',issues:'Findings',copy:'Copy',all:'Copy all',less:'No longer reported',same:'Still reported',more:'Newly reported',wait:'Scanning…',save:'Saving…',error:'Scan or save failed. Try again.',copied:'Copied',note:'A change in reported findings is not independent verification of a fix.'},nl:{title:'GRAAF ContentScore',first:'Eerste vastgelegde meting',current:'Actuele meting',none:'Nog geen meting',scan:'Live pagina scannen',again:'Opnieuw scannen',history:'Scanhistorie',issues:'Bevindingen',copy:'Kopieer',all:'Kopieer alles',less:'Niet meer gemeld',same:'Nog gemeld',more:'Nieuw gemeld',wait:'Scannen…',save:'Opslaan…',error:'Scan of opslag mislukt. Probeer opnieuw.',copied:'Gekopieerd',note:'Een wijziging in bevindingen bewijst niet zelfstandig dat een probleem is opgelost.'},es:{title:'GRAAF ContentScore',first:'Primera medición registrada',current:'Medición actual',none:'Sin medición',scan:'Analizar página',again:'Volver a analizar',history:'Historial',issues:'Hallazgos',copy:'Copiar',all:'Copiar todo',less:'Ya no detectados',same:'Persistentes',more:'Nuevos hallazgos',wait:'Analizando…',save:'Guardando…',error:'Error al analizar o guardar. Inténtalo de nuevo.',copied:'Copiado',note:'Un cambio en los hallazgos no verifica por sí solo una corrección.'}})[PAGE_LANG]||{};
 var h=d.contentscore_history||[],x=d.contentscore_comparison||{},a=x.baseline,b=x.current;
 function findings(r){var recs=r.recommendations||[];return '<details><summary>'+recs.length+' '+esc(l.issues)+'</summary><div data-graaf-list><button type="button" data-graaf-all>'+esc(l.all)+'</button><ol>'+recs.map(function(v){return '<li><div data-graaf-text style="white-space:pre-wrap">'+esc(['title','priority','description','action','learning','target'].map(function(k){return v[k]}).filter(Boolean).join(' · '))+'</div><button type="button" data-graaf-copy>'+esc(l.copy)+'</button></li>'}).join('')+'</ol></div></details>'}
 function measurement(r,label){return '<div><small>'+esc(label)+'</small><strong>'+esc(r.score)+'/100</strong><small>'+esc(r.scanned_at)+' UTC</small>'+findings(r)+'</div>'}
 var timing=({
  en:['Before publishing: scan the current page in Free Growth to record its baseline.','After publishing: scan the live page again here to compare it with the first measurement.'],
  nl:['Vóór publicatie: scan de huidige pagina in Free Growth als nulmeting.','Na publicatie: scan de live pagina hier opnieuw om te vergelijken met de eerste meting.'],
  es:['Antes de publicar: analiza la página actual en Free Growth para guardar la medición inicial.','Después de publicar: vuelve a analizar aquí la página publicada para compararla con la primera medición.']
 })[PAGE_LANG];
 var out='<section class="card" id="graafGrowth"><h2>'+esc(l.title)+'</h2><p class="muted" data-no-translate>'+esc(timing[0])+' '+esc(timing[1])+'</p>';
 if(!a)out+='<p>'+esc(l.none)+'</p>';else{out+='<div class="grid">'+measurement(a,l.first)+(h.length>1?measurement(b,l.current):'')+'</div>';if(h.length>1){out+='<p><strong>'+esc((x.delta>0?'+':'')+x.delta)+'/100</strong></p>'+[[l.less,x.noLongerReported],[l.same,x.remaining],[l.more,x.newlyReported]].map(function(z){return '<details><summary>'+esc(z[0])+' ('+(z[1]||[]).length+')</summary><ul>'+(z[1]||[]).map(function(t){return '<li>'+esc(t)+'</li>'}).join('')+'</ul></details>'}).join('')+'<p class="muted">'+esc(l.note)+'</p>'}out+='<details><summary>'+esc(l.history)+' ('+h.length+')</summary>'+h.slice().reverse().map(function(r){return measurement(r,r.scanned_at)}).join('')+'</details>'}
 return out+'<p><button class="btn" type="button" id="graafScan">'+esc(a?l.again:l.scan)+'</button> <span role="status" id="graafStatus"></span></p></section>';
}
function wireGraaf(d){
 var root=document.getElementById('graafGrowth');if(!root)return;
 var l=({en:['Scanning…','Saving…','Scan or save failed. Try again.','Copied'],nl:['Scannen…','Opslaan…','Scan of opslag mislukt. Probeer opnieuw.','Gekopieerd'],es:['Analizando…','Guardando…','Error al analizar o guardar.','Copiado']})[PAGE_LANG]||['Scanning…','Saving…','Scan failed.','Copied'];
 root.onclick=async function(e){var b=e.target.closest('button');if(!b)return;
 if(b.hasAttribute('data-graaf-copy')||b.hasAttribute('data-graaf-all')){var nodes=b.hasAttribute('data-graaf-copy')?[b.closest('li').querySelector('[data-graaf-text]')]:Array.from(b.closest('[data-graaf-list]').querySelectorAll('[data-graaf-text]'));try{await navigator.clipboard.writeText(nodes.map(function(n){return n.textContent}).join(String.fromCharCode(10,10)));b.textContent=l[3]}catch(e){}return}
 if(b.id!=='graafScan')return;var status=document.getElementById('graafStatus');b.disabled=true;status.textContent=l[0];
 try{var scan=await fetch('/api/scan',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:d.url})}),result=await scan.json();if(!scan.ok||!result.success)throw Error('scan');status.textContent=l[1];var save=await fetch(API+'/contentscore'+Q,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({result:result})}),v=await save.json();if(!save.ok||!v.success)throw Error('save');d.contentscore_history=v.contentscore_history;d.contentscore_comparison=v.contentscore_comparison;root.outerHTML=graafHtml(d);wireGraaf(d)}catch(e){status.textContent=l[2];b.disabled=false}
 };
}
function researchNavHtml(){
 var l=({en:['Saved research & actions','Google research','AI research','Search Console','Recommendations','Write with AI','Editor brief','Publish & measure','GRAAF ContentScore'],nl:['Opgeslagen onderzoek en acties','Google-onderzoek','AI-onderzoek','Search Console','Aanbevelingen','Schrijven met AI','Editorbrief','Publiceren en meten','GRAAF ContentScore'],es:['Investigación guardada y acciones','Investigación de Google','Investigación de IA','Search Console','Recomendaciones','Redactar con IA','Informe editorial','Publicar y medir','GRAAF ContentScore']})[PAGE_LANG]||[];
 return '<nav id="growthResearchNav" aria-label="'+esc(l[0])+'" style="padding:12px;margin:12px 0;border:1px solid var(--line);border-radius:10px;background:var(--card);color:var(--ink)"><strong>'+esc(l[0])+'</strong><div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:8px"><a class="btn ghost" href="#google">'+esc(l[1])+'</a><a class="btn ghost" href="#freeAiResearch">'+esc(l[2])+'</a><a class="btn ghost" href="#stepResearch" data-research-tab="gsc">'+esc(l[3])+'</a><a class="btn ghost" href="#stepReview">'+esc(l[4])+'</a><a class="btn ghost" href="#stepPrepare">'+esc(l[5])+'</a><a class="btn ghost" href="#briefExport">'+esc(l[6])+'</a><a class="btn ghost" href="#freeProofHistory">'+esc(proofText.title)+'</a><a class="btn ghost" href="#graafGrowth">'+esc(l[8])+'</a></div></nav>';
}
// The complete brief (owner 2026-12-16): one brief with everything, made like the Free Pre-Write brief, at the top.
var CB_T=({
 en:{title:'Your complete brief',lead:'Everything for this page in one brief: what to change where, the AI citation gaps, the competitors, entities, questions and the GRAAF ContentScore findings. Give it to your writer or paste it into an AI.',making:'Making your complete brief. This takes 2 to 5 minutes; keep this page open.',failed:'The complete brief could not be made.',again:'Make the brief again',againNote:'Added or replaced AI answers? Make the brief again so it uses them.',copy:'Copy brief',download:'Download (.txt)',copied:'Copied. Paste it into your AI or send it to your writer.',left:'Briefs left for this check: ',notPassed:'This brief did not pass every quality check. Use it as research and check the points marked below.',busy:'Starting…'},
 nl:{title:'Uw complete brief',lead:'Alles voor deze pagina in één brief: wat u waar aanpast, de AI-citatiegaten, de concurrenten, entiteiten, vragen en de bevindingen van de GRAAF ContentScore. Geef hem aan uw schrijver of plak hem in een AI.',making:'Uw complete brief wordt gemaakt. Dit duurt 2 tot 5 minuten; laat deze pagina open.',failed:'De complete brief kon niet worden gemaakt.',again:'Maak de brief opnieuw',againNote:'AI-antwoorden toegevoegd of vervangen? Maak de brief opnieuw, dan worden ze gebruikt.',copy:'Kopieer brief',download:'Download (.txt)',copied:'Gekopieerd. Plak hem in uw AI of stuur hem naar uw schrijver.',left:'Briefs over voor deze check: ',notPassed:'Deze brief haalde niet elke kwaliteitscontrole. Gebruik hem als onderzoek en controleer de punten hieronder.',busy:'Starten…'},
 es:{title:'Su brief completo',lead:'Todo para esta página en un solo brief: qué cambiar y dónde, las brechas de citas en IA, los competidores, entidades, preguntas y los hallazgos del GRAAF ContentScore. Déselo a su redactor o péguelo en una IA.',making:'Estamos preparando su brief completo. Tarda de 2 a 5 minutos; deje esta página abierta.',failed:'No se pudo preparar el brief completo.',again:'Preparar el brief de nuevo',againNote:'¿Ha añadido o cambiado respuestas de IA? Prepare el brief de nuevo para usarlas.',copy:'Copiar brief',download:'Descargar (.txt)',copied:'Copiado. Péguelo en su IA o envíelo a su redactor.',left:'Briefs disponibles para este análisis: ',notPassed:'Este brief no superó todos los controles de calidad. Úselo como investigación y revise los puntos indicados abajo.',busy:'Iniciando…'}
})[PAGE_LANG]||null;
if(!CB_T)CB_T={title:'Your complete brief',lead:'',making:'Making your complete brief…',failed:'The complete brief could not be made.',again:'Make the brief again',againNote:'',copy:'Copy brief',download:'Download (.txt)',copied:'Copied.',left:'Briefs left: ',notPassed:'',busy:'Starting…'};
// Owner 2026-12-20: "ik moet in deze growth niet veel zien … wat hebben we, wat hebben ze, wat hebben ze niet of wat kan
// beter". Two tables first: the AI points with their sources and whether they are on this page, and the Google topics.
var CMP_T=({nl:{qTitle:'Een specifiekere vraag',qNow:'Deze check gebruikte',qBtn:'Specifiekere vragen voorstellen',qMaking:'Bezig: 3 vragen maken en elk één keer in Google zoeken…',qNote:'Uit uw H1, de top 3 van Google en “Mensen vragen ook”. Het label zegt wie Google voor die vraag toont, vergeleken met uw pagina.',qRun:'Check met deze vraag →',from:{YOUR_H1:'uit uw H1',TOP3:'uit de top 3',PAA:'uit “Mensen vragen ook”'},fit:{FITS:'Past bij uw pagina',PARTLY:'Past half',OTHER:'Andere doelgroep',UNCHECKED:'Niet gecontroleerd'},qNone:'Geen specifiekere vraag gevonden.',read:'Gelezen in Google',readNone:'0 van de top 10 konden met uw pagina vergeleken worden',readOf:'van de top 10 leesbaar',add:'Een AI-antwoord toevoegen',missingSys:'ontbreekt',stale:'Er is een nieuw AI-antwoord opgeslagen dat nog niet in deze tabellen staat.',update:'Tabellen bijwerken',noLeft:'Geen brief meer over voor deze check; start een nieuwe check om de tabellen bij te werken.',updating:'Bezig met bijwerken…',title:'Wat u op deze pagina verandert',lead:'Eerst wat ontbreekt. Alleen wat de AI-systemen en Google tonen, met bronnen.',ai:'AI-systemen: wat ze tonen',google:'Google top 10: wat zij hebben',point:'Punt',shown:'Getoond door',src:'Bron',ours:'Uw pagina',action:'Actie',topic:'Onderwerp',they:'Pagina’s',aiWait:'De AI-tabel verschijnt als de brief klaar is.',aiNone:'Geen AI-antwoorden voor deze check.',gNone:'Geen leesbare rankende pagina’s om te vergelijken.',only:'Alleen op uw pagina (uw voorsprong, houden)',st:{ON_PAGE:'Op uw pagina',PARTLY:'Half',MISSING:'Niet op uw pagina',CHECK:'Niet gelezen'},act:{EDGE:'Uw voorsprong',ADD:'Toevoegen',STRENGTHEN:'Sterker maken',OPTIONAL:'Optioneel',KEEP:'Houden',CHECK:'Nakijken'},together:'Zij samen',aig:'AI + Google',other:'Andere doelgroep: niet voor deze pagina',edgeNote:'zij hebben dit niet',why:{LONG_FIRST_SENTENCE:'eerste zin is {n} woorden: begin met een direct antwoord',NO_NUMBER:'zij noemen een cijfer, u niet',NO_SOURCE:'zij noemen bronnen, u linkt er geen',SHORT:'kort: {n} woorden'},key:'Toevoegen = de meesten hebben het, u niet · Sterker maken = de meesten hebben het, u half · Optioneel = één heeft het · Uw voorsprong = alleen u. Een kleine steekproef is een signaal, geen bewijs.',ready:'Klaar om te plakken: lijstsectie',full:'Volledige brief en research (optioneel)'},
 es:{qTitle:'Una pregunta más concreta',qNow:'Esta comprobación usó',qBtn:'Proponer preguntas más concretas',qMaking:'Creando 3 preguntas y buscando cada una una vez en Google…',qNote:'De tu H1, el top 3 de Google y «Otras preguntas de los usuarios». La etiqueta dice a quién muestra Google para esa pregunta, comparado con tu página.',qRun:'Comprobar con esta pregunta →',from:{YOUR_H1:'de tu H1',TOP3:'del top 3',PAA:'de «Otras preguntas»'},fit:{FITS:'Encaja con tu página',PARTLY:'Encaja a medias',OTHER:'Otro público',UNCHECKED:'No comprobada'},qNone:'No se encontró una pregunta más concreta.',read:'Leídos en Google',readNone:'0 del top 10 se pudieron comparar con tu página',readOf:'del top 10 legibles',add:'Añadir una respuesta de IA',missingSys:'falta',stale:'Hay una respuesta de IA nueva guardada que aún no está en estas tablas.',update:'Actualizar tablas',noLeft:'No quedan briefs para esta comprobación; inicia una nueva para actualizar las tablas.',updating:'Actualizando…',title:'Qué cambiar en esta página',lead:'Primero lo que falta. Solo lo que muestran los sistemas de IA y Google, con fuentes.',ai:'Sistemas de IA: lo que muestran',google:'Top 10 de Google: lo que tienen',point:'Punto',shown:'Mostrado por',src:'Fuente',ours:'Tu página',action:'Acción',topic:'Tema',they:'Páginas',aiWait:'La tabla de IA aparece cuando el brief está listo.',aiNone:'No hay respuestas de IA para esta comprobación.',gNone:'No hay páginas que posicionen legibles para comparar.',only:'Solo en tu página (tu ventaja, mantener)',st:{ON_PAGE:'En tu página',PARTLY:'A medias',MISSING:'No está en tu página',CHECK:'No leída'},act:{EDGE:'Tu ventaja',ADD:'Añadir',STRENGTHEN:'Reforzar',OPTIONAL:'Opcional',KEEP:'Mantener',CHECK:'Revisar'},together:'Ellos juntos',aig:'IA + Google',other:'Otro público: no es para esta página',edgeNote:'ellos no lo tienen',why:{LONG_FIRST_SENTENCE:'la primera frase tiene {n} palabras: empieza con una respuesta directa',NO_NUMBER:'ellos dan una cifra, tú no',NO_SOURCE:'ellos citan fuentes, tú no enlazas ninguna',SHORT:'corta: {n} palabras'},key:'Añadir = la mayoría lo tiene, tú no · Reforzar = la mayoría lo tiene, tú a medias · Opcional = solo uno lo tiene · Tu ventaja = solo tú. Una muestra pequeña es una señal, no una prueba.',ready:'Lista para pegar: sección de lista',full:'Brief completo e investigación (opcional)'}})[PAGE_LANG]||
 {qTitle:'A more specific question',qNow:'This check used',qBtn:'Suggest more specific questions',qMaking:'Making 3 questions and searching each once in Google…',qNote:'From your H1, the Google top 3 and People also ask. The label says whom Google shows for that question, compared with your page.',qRun:'Check with this question →',from:{YOUR_H1:'from your H1',TOP3:'from the top 3',PAA:'from People also ask'},fit:{FITS:'Fits your page',PARTLY:'Fits partly',OTHER:'Another audience',UNCHECKED:'Not checked'},qNone:'No more specific question found.',read:'Read in Google',readNone:'0 of the top 10 could be compared with your page',readOf:'of the top 10 readable',add:'Add an AI answer',missingSys:'missing',stale:'A new AI answer is saved that is not in these tables yet.',update:'Update the tables',noLeft:'No brief left for this check; start a new check to update the tables.',updating:'Updating…',title:'What to change on this page',lead:'What is missing first. Only what the AI systems and Google show, with sources.',ai:'AI systems: what they show',google:'Google top 10: what they have',point:'Point',shown:'Shown by',src:'Source',ours:'Your page',action:'Action',topic:'Topic',they:'Pages',aiWait:'The AI table appears when the brief is ready.',aiNone:'No AI answers for this check.',gNone:'No readable ranking pages to compare.',only:'Only on your page (your edge, keep)',st:{ON_PAGE:'On your page',PARTLY:'Partly',MISSING:'Not on your page',CHECK:'Not read'},act:{EDGE:'Your edge',ADD:'Add',STRENGTHEN:'Strengthen',OPTIONAL:'Optional',KEEP:'Keep',CHECK:'Check'},together:'They share',aig:'AI + Google',other:'Another audience: not for this page',edgeNote:'they do not have this',why:{LONG_FIRST_SENTENCE:'first sentence is {n} words: start with a direct answer',NO_NUMBER:'they give a number, you do not',NO_SOURCE:'they name sources, you link none',SHORT:'short: {n} words'},key:'Add = most have it, you do not · Strengthen = most have it, you partly · Optional = one has it · Your edge = only you. A small sample is a signal, not proof.',ready:'Ready to paste: list section',full:'Complete brief and research (optional)'};
function cmpBadge(k,txt){return '<span class="cmp-'+esc(String(k).toLowerCase())+'">'+esc(txt)+'</span>'}
function cmpWhy(r){return (r.why||[]).length?'<br><small class="cmp-why">'+esc(r.why.map(function(w){return String(CMP_T.why[w.code]||w.code).replace('{n}',w.n)}).join(' · '))+'</small>':''}
function cmpAct(r){return cmpBadge(r.action,CMP_T.act[r.action]||r.action)+(r.ai_google?' <span class="cmp-aig">'+esc(CMP_T.aig)+'</span>':'')}
function cmpYours(r,heading){if(r.status==='CHECK')return esc(CMP_T.st.CHECK);var h=heading?'<br><small>“'+esc(heading)+'”</small>':'';return esc(CMP_T.st[r.status]||r.status)+h+cmpWhy(r)}
function cmpEdgeRows(list,cols){return (list||[]).map(function(t){return '<tr class="cmp-edge-row"><td>'+esc(t)+'</td><td>0 · '+esc(CMP_T.edgeNote)+'</td>'+(cols===5?'<td>–</td>':'')+'<td>'+esc(CMP_T.st.ON_PAGE)+'</td><td>'+cmpBadge('EDGE',CMP_T.act.EDGE)+'</td></tr>'}).join('')}
function cmpOther(list){return (list||[]).length?'<details class="cmp-other"><summary>'+esc(CMP_T.other)+' ('+list.length+')</summary><ul>'+list.map(function(t){return '<li>'+esc(t)+'</li>'}).join('')+'</ul></details>':''}
// Both tables have the same columns and groups (owner 2026-12-20: "search en ai hetzelfde principe").
function cmpGoogleHtml(g){
 var rows=g&&g.rows||[],only=g&&g.ours_only||[],read=g&&g.read||[];
 // Which Google results were read, with their position (owner 2026-12-20: "#1, #4 welke tot 10?").
 var h='<p id="cmpGoogleRead"><strong>'+esc(CMP_T.read)+':</strong> '+(read.length?esc(read.map(function(r){return (r.position?'#'+r.position+' ':'')+r.site}).join(' · '))+' <small class="muted">('+esc(read.length+' '+CMP_T.readOf)+')</small>':esc(CMP_T.readNone))+'</p>';
 if(!rows.length&&!only.length)return h+(read.length?'':'<p class="muted">'+esc(CMP_T.gNone)+'</p>')+cmpOther(g&&g.other);
 h+='<table class="cmp-table"><thead><tr><th>'+esc(CMP_T.topic)+'</th><th>'+esc(CMP_T.together)+'</th><th>'+esc(CMP_T.ours)+'</th><th>'+esc(CMP_T.action)+'</th></tr></thead><tbody>'+cmpEdgeRows(only,4)+
  rows.map(function(r){return '<tr><td>'+esc(r.topic)+'</td><td>'+(r.total?'<strong>'+esc(r.count+'/'+r.total)+'</strong> ':'')+esc((r.sites||[]).join(', '))+'</td><td>'+cmpYours(r,r.ours)+'</td><td>'+cmpAct(r)+'</td></tr>'}).join('')+'</tbody></table>';
 return h+cmpOther(g&&g.other);
}
function cmpAiHtml(rows,edge){
 if(!rows||!rows.length)return '<p class="muted">'+esc(CMP_T.aiNone)+'</p>';
 return '<table class="cmp-table"><thead><tr><th>'+esc(CMP_T.point)+'</th><th>'+esc(CMP_T.together)+'</th><th>'+esc(CMP_T.src)+'</th><th>'+esc(CMP_T.ours)+'</th><th>'+esc(CMP_T.action)+'</th></tr></thead><tbody>'+cmpEdgeRows(edge,5)+
  rows.map(function(r){return '<tr><td>'+esc(r.point)+'</td><td><strong>'+esc(r.shown)+'</strong></td><td>'+((r.sources||[]).map(function(x){return '<a href="'+esc(x.url)+'" target="_blank" rel="noopener noreferrer">'+esc(x.site)+' ↗</a>'}).join(' · ')||'–')+'</td><td>'+cmpYours(r,r.yours)+'</td><td>'+cmpAct(r)+'</td></tr>'}).join('')+'</tbody></table>';
}
// Adding an AI answer, next to the AI table (owner 2026-12-20: "hier kan ik niets toevoegen na een scan").
function cmpAddHtml(d){
 var sum=d&&d.ai&&d.ai.summary,eng=sum&&sum.engines||[],miss=eng.filter(function(e){return !e.checked}).map(function(e){return e.label});
 return '<p class="cmpline"><a href="#aiRecheck" id="cmpAiAdd">'+esc(CMP_T.add)+'</a>'+(eng.length?' <small class="muted">· '+esc((sum.checked||0)+'/5')+(miss.length?' · '+esc(miss.join(', '))+' '+esc(CMP_T.missingSys):'')+'</small>':'')+'</p>';
}
function cmpStale(x,d,s){
 var box=document.getElementById('cmpStaleBox');if(!box)return;
 if(!(x.state==='READY'&&Number(x.ai_newer)>0)){box.innerHTML='';return}
 var left=Number(x.remaining)>0;
 box.innerHTML='<p id="cmpStale" role="status" style="background:#fff7ed;border:1px solid #fed7aa;border-left:4px solid #c2410c;border-radius:10px;padding:10px 14px;color:#431407">'+esc(CMP_T.stale)+' '+(left?'<button type="button" class="btn" id="cmpUpdate">'+esc(CMP_T.update)+'</button>':'<small>'+esc(CMP_T.noLeft)+'</small>')+' <small id="cmpUpdateStatus"></small></p>';
 var b=document.getElementById('cmpUpdate');if(!b)return;
 b.onclick=function(){b.disabled=true;document.getElementById('cmpUpdateStatus').textContent=CMP_T.updating;
  fetch(API+'/brief'+Q,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}).then(function(r){return r.json()}).then(function(v){
   if(!v.success){b.disabled=false;document.getElementById('cmpUpdateStatus').textContent=v.error||'';return}
   box.innerHTML='';var ca=document.getElementById('cmpAi');if(ca)ca.innerHTML='<p class="muted">'+esc(CMP_T.aiWait)+'</p>';loadCompleteBrief(d,s)})
  .catch(function(){b.disabled=false;document.getElementById('cmpUpdateStatus').textContent=''})};
}
// A more specific question (owner 2026-12-20): candidates from your H1, the top 3 and People also ask, with whom Google shows.
function cmpQuestionsHtml(c,d,s){
 if(!c)return '<p><button type="button" class="ghost" id="cmpQBtn">'+esc(CMP_T.qBtn)+'</button> <small id="cmpQStatus" role="status"></small></p>';
 if(!(c.questions||[]).length)return '<p class="muted">'+esc(CMP_T.qNone)+'</p>';
 return '<p class="muted"><small>'+esc(CMP_T.qNote)+'</small></p><ul class="cmp-q">'+c.questions.map(function(q){
  return '<li><strong>“'+esc(q.text)+'”</strong> <small class="muted">· '+esc(CMP_T.from[q.from]||q.from)+'</small><br>'+cmpBadge('fit_'+q.fit,CMP_T.fit[q.fit]||q.fit)+
   (q.reason?' <small>'+esc(q.reason)+'</small>':'')+((q.titles||[]).length?'<br><small class="muted">Google: '+esc(q.titles.join(' · '))+'</small>':'')+
   (q.fit!=='OTHER'?'<br><a href="'+esc(questionLink(d,s,q.text))+'">'+esc(CMP_T.qRun)+'</a>':'')+'</li>'}).join('')+'</ul>';
}
function wireCmpQuestions(d,s){
 var b=document.getElementById('cmpQBtn');if(!b)return;
 b.onclick=function(){b.disabled=true;var st=document.getElementById('cmpQStatus');st.textContent=CMP_T.qMaking;
  fetch(API+'/questions'+Q,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}).then(function(r){return r.json()}).then(function(v){
   if(!v.success){b.disabled=false;st.textContent=v.error||'';return}
   d.question_choice=v.question_choice;document.getElementById('cmpQBox').innerHTML=cmpQuestionsHtml(v.question_choice,d,s)})
  .catch(function(){b.disabled=false;st.textContent=''})};
}
function compareShell(d,s){
 return '<section class="card growth-compare" id="growthCompare" aria-labelledby="cmpTitle" data-no-translate><h2 id="cmpTitle">'+esc(CMP_T.title)+'</h2><p class="muted">'+esc(CMP_T.lead)+'</p>'+
  '<div class="cmp-qcard" id="cmpQuestions"><strong>'+esc(CMP_T.qTitle)+'</strong> <small class="muted">· '+esc(CMP_T.qNow)+' “'+esc((d.customer_question&&d.customer_question.text)||(s&&s.checked&&s.checked.search_term)||'')+'”</small><div id="cmpQBox">'+cmpQuestionsHtml(d.question_choice,d,s)+'</div></div>'+
  '<p class="muted cmp-key">'+esc(CMP_T.key)+'</p>'+
  '<h3>'+esc(CMP_T.ai)+'</h3><div id="cmpStaleBox"></div><div id="cmpAi"><p class="muted">'+esc(CMP_T.aiWait)+'</p></div>'+cmpAddHtml(d)+'<div id="cmpReady"></div>'+
  '<h3>'+esc(CMP_T.google)+'</h3><div id="cmpGoogle">'+cmpGoogleHtml(d.compare_google)+'</div>'+
  '<style>.cmp-table{width:100%;border-collapse:collapse;margin:8px 0 14px;font-size:14px}.cmp-table th,.cmp-table td{text-align:left;vertical-align:top;padding:8px;border-bottom:1px solid rgba(148,163,184,.35)}'+
  '.cmp-table th{font-size:12px;text-transform:uppercase;letter-spacing:.04em;opacity:.75}.cmp-table a{white-space:nowrap}'+
  '[class^=cmp-]{border-radius:999px}.cmp-table td span[class^=cmp-]{display:inline-block;white-space:nowrap;line-height:1.5}.cmp-table td:last-child{white-space:nowrap}.cmp-add,.cmp-missing{background:#fee2e2;color:#991b1b;padding:2px 9px;font-weight:700}.cmp-improve,.cmp-check{background:#fef3c7;color:#92400e;padding:2px 9px;font-weight:700}'+
  '.cmp-keep,.cmp-on_page{background:#dcfce7;color:#166534;padding:2px 9px;font-weight:700}.cmp-strengthen{background:#fef3c7;color:#92400e;padding:2px 9px;font-weight:700}.cmp-optional{background:#e2e8f0;color:#334155;padding:2px 9px;font-weight:700}'+
  '.cmp-edge{background:#dbeafe;color:#1e3a8a;padding:2px 9px;font-weight:700}.cmp-aig{display:inline-block;margin-top:4px;background:#4338ca;color:#fff;padding:2px 8px;font-size:12px;font-weight:700}.cmp-why{color:#9a3412}.cmp-edge-row td{background:rgba(219,234,254,.35)}'+
  '.cmp-other{margin:6px 0 14px}.cmp-other summary{cursor:pointer;color:#64748b}.cmp-qcard{border:1px solid rgba(148,163,184,.45);border-radius:10px;padding:10px 14px;margin:8px 0 12px}.cmp-q{padding-left:18px}.cmp-q li{margin:8px 0}.cmp-fit_fits{background:#dcfce7;color:#166534;padding:2px 9px;font-weight:700}.cmp-fit_partly{background:#fef3c7;color:#92400e;padding:2px 9px;font-weight:700}.cmp-fit_other,.cmp-fit_unchecked{background:#e2e8f0;color:#334155;padding:2px 9px;font-weight:700}.cmp-ready{background:rgba(15,23,42,.06);border-radius:8px;padding:12px;font-size:13px}#completeBrief>summary{cursor:pointer}</style></section>';
}
function cmpReadyHtml(r){
 if(!r||!r.markdown)return '';
 return '<h3>'+esc(r.title||CMP_T.ready)+'</h3><p class="muted">'+esc(r.note||'')+'</p><pre class="cmp-ready" style="white-space:pre-wrap;overflow-wrap:anywhere;max-width:100%">'+esc(r.markdown)+'</pre><p><button type="button" class="btn" id="cmpReadyCopy">'+esc(r.copy||'Copy')+'</button> <small id="cmpReadyStatus" role="status"></small></p>';
}
function completeBriefShell(){
 // Folded once the brief is ready (owner 2026-12-20); open while it is being made, so the steps stay visible.
 return '<details class="card complete-brief" id="completeBrief" open data-no-translate><summary><h2 id="cbTitle" style="display:inline">'+esc(CMP_T.full)+'</h2></summary><p class="muted">'+esc(CB_T.lead)+'</p>'+
  '<div id="cbStatus" role="status"></div><div id="cbReadable" class="readable" hidden></div>'+
  '<p class="actions" id="cbActions" hidden><button type="button" class="btn" id="cbCopy">'+esc(CB_T.copy)+'</button> <a class="btn ghost" id="cbDownload" download="growth-complete-brief.txt">'+esc(CB_T.download)+'</a> <small id="cbCopyStatus" role="status"></small></p>'+
  '<p id="cbAgainRow" hidden><button type="button" class="ghost" id="cbAgain">'+esc(CB_T.again)+'</button> <small class="muted" id="cbAgainNote"></small></p></details>';
}
var CB_TIMER=null,CB_URL=null;
// Why the brief could not be made, in plain words (owner 2026-12-16: a failed brief said nothing and showed dead buttons).
function cbWhy(f){
 if(!f||!f.reason)return '';var F=window.prewriteFailures||{},r=String(f.reason),step=Number(f.step)||1,why;
 if(f.stage==='website'&&(/^HTTP_(401|403|406|429)$/.test(r)||r==='BOT_CHECK'))why=F.blocked;
 else if(f.stage==='website'&&/^HTTP_(404|410)$/.test(r))why=F.notFound;
 else if(f.stage==='website'&&r==='OTHER_DOMAIN'&&f.redirected_to)why=(F.otherDomain||'').replace('§',f.redirected_to);
 else if(f.stage==='website')why=F.unreachable;
 else why=(F.step||'Stopped at step §.').replace('§',step+(((window.prewriteSteps||[])[step-1])?' ('+window.prewriteSteps[step-1]+')':''));
 return (why||'')+' ('+r+')';
}
function cbReadable(fn){if(window.renderPrewriteReadable)return fn();document.addEventListener('prewrite-readable-ready',fn,{once:true})}
// While the brief is made: which step it is on, like Free Pre-Write (owner 2026-12-16: "wat zijn de dots … geen animatie").
// Copy, Download and an earlier brief are hidden until the new brief is there. The block is built once, so the dots keep moving.
function cbProgress(st,x){
 document.getElementById('cbActions').hidden=true;var rb=document.getElementById('cbReadable');rb.hidden=true;
 var names=(window.prewriteSteps||[]).slice(0,5),pr=x.brief&&x.brief.progress||null,step=pr?Math.min(5,Math.max(1,Number(pr.step)||1)):0;
 if(!document.getElementById('cbStepLine'))st.innerHTML='<div class="pulse" aria-hidden="true"><span></span><span></span><span></span></div><p id="cbStepLine"><strong></strong></p>'+
  '<div class="cb-bar" aria-hidden="true"><span id="cbBar" style="width:4%"></span></div><ol id="cbSteps"></ol><p class="muted" id="cbMaking"></p>';
 var line=document.getElementById('cbStepLine').firstChild;
 line.textContent=step&&names.length?String((window.prewriteSteps||[])[5]||'Step § of 5').replace('§',step)+' · '+(names[step-1]||''):CB_T.making;
 var ol=document.getElementById('cbSteps');
 if(names.length&&!ol.children.length)names.forEach(function(n){var li=document.createElement('li');li.textContent=n;ol.appendChild(li)});
 Array.prototype.forEach.call(ol.children,function(li,i){li.className=step&&i<step-1?'done':step&&i===step-1?'current':''});
 document.getElementById('cbBar').style.width=(step?Math.max(4,Math.round((step-1)/5*100+10)):4)+'%';
 var secs=pr&&Number.isFinite(Number(pr.elapsed_seconds))?Number(pr.elapsed_seconds):null;
 document.getElementById('cbMaking').textContent=CB_T.making+(secs!=null?' '+Math.floor(secs/60)+':'+String(secs%60).padStart(2,'0'):'');
}
function loadCompleteBrief(d,s){
 if(CB_TIMER){clearTimeout(CB_TIMER);CB_TIMER=null}
 var st=document.getElementById('cbStatus');if(!st)return;
 fetch(API+'/brief'+Q,{cache:'no-store'}).then(function(r){return r.json()}).then(function(x){
  if(!document.getElementById('cbStatus'))return;
  var again=document.getElementById('cbAgainRow'),btn=document.getElementById('cbAgain'),note=document.getElementById('cbAgainNote');
  note.textContent=CB_T.againNote+' '+CB_T.left+Math.max(0,Number(x.remaining)||0);
  again.hidden=!(x.state==='READY'||x.state==='FAILED'||x.state==='NOT_STARTED')||!(Number(x.remaining)>0);
  btn.onclick=function(){btn.disabled=true;btn.textContent=CB_T.busy;fetch(API+'/brief'+Q,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}).then(function(r){return r.json()}).then(function(v){btn.disabled=false;btn.textContent=CB_T.again;if(!v.success){st.textContent=v.error||CB_T.failed;return}loadCompleteBrief(d,s)}).catch(function(){btn.disabled=false;btn.textContent=CB_T.again;st.textContent=CB_T.failed})};
  cmpStale(x,d,s);
  if(x.state==='GENERATING'||x.state==='WAITING'){cbProgress(st,x);CB_TIMER=setTimeout(function(){loadCompleteBrief(d,s)},4000);return}
  if(x.state!=='READY'){
   // No brief: no Copy, Download or earlier brief on screen, and the reason when there is one.
   document.getElementById('cbActions').hidden=true;var rb=document.getElementById('cbReadable');rb.hidden=true;rb.replaceChildren();
   st.textContent=x.state==='FAILED'||x.state==='NOT_STARTED'?CB_T.failed+(x.state==='FAILED'?' '+cbWhy(x.brief&&x.brief.failure):''):'';return}
  var b=x.brief;st.textContent=b.not_passed?CB_T.notPassed:'';
  var cmp=x.compare||{},ca=document.getElementById('cmpAi');if(ca)ca.innerHTML=cmpAiHtml(cmp.ai&&cmp.ai.rows,cmp.ai&&cmp.ai.edge);
  // With the page read and the brief's audience check, the Google table gets "why" and "another audience" too.
  var cg=document.getElementById('cmpGoogle');if(cg&&cmp.google)cg.innerHTML=cmpGoogleHtml(cmp.google);
  var cr=document.getElementById('cmpReady'),rd=b.writer&&b.writer.ai&&b.writer.ai.ready;
  if(cr){cr.innerHTML=cmpReadyHtml(rd);var rc=document.getElementById('cmpReadyCopy');if(rc)rc.onclick=function(){navigator.clipboard.writeText(rd.markdown).then(function(){document.getElementById('cmpReadyStatus').textContent=rd.copied||'Copied.'}).catch(function(){})}}
  var fold=document.getElementById('completeBrief');if(fold&&!fold.__folded){fold.open=false;fold.__folded=true}
  cbReadable(function(){
   var box=document.getElementById('cbReadable');if(!box)return;box.hidden=false;
   window.renderPrewriteReadable(box,b.editor_brief||{},b,{questionLink:function(q){return questionLink(d,s,q)}});
   // Owner 2026-12-18: Copy and Download start with the writer brief, as in Free Pre-Write; the instructions and data follow.
   var text=(b.writer_text?b.writer_text+String.fromCharCode(10)+'---'+String.fromCharCode(10,10):'')+(b.instructions||'')+String.fromCharCode(10,10)+JSON.stringify(b.editor_brief||{},null,2);
   document.getElementById('cbActions').hidden=false;
   if(CB_URL)URL.revokeObjectURL(CB_URL);CB_URL=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));document.getElementById('cbDownload').href=CB_URL;
   document.getElementById('cbCopy').onclick=function(){var n=document.getElementById('cbCopyStatus');navigator.clipboard.writeText(text).then(function(){n.textContent=CB_T.copied}).catch(function(){n.textContent=''})};
  });
 }).catch(function(){st.textContent=CB_T.failed});
}
function render(d){if(langRedirect(d))return;IMPLEMENTATION=d.implementation||{};var s=d.summary,o=document.getElementById('out');o.setAttribute('aria-busy','false');if(d.new_check_url)document.getElementById('back').href=d.new_check_url;if(d.offer){BRAND=d.offer.brand||BRAND;SERVICE=d.offer.service_text||SERVICE;CONTACT=d.offer.contact_url||'';AUTHOR_NAME=d.offer.author_name||'';AUTHOR_IMG=d.offer.author_image||''}
 if(d.status==='FAILED'){o.innerHTML='<p class="kicker">Not finished</p><h1>The check could not finish</h1><p>'+esc(d.error_text)+'</p><p><a class="btn" href="'+esc(d.new_check_url||${js(base)})+'">Try again</a></p>';return}
 var a=d.ai,as=a&&a.summary;
 var h='<p class="kicker">Result · Google + AI'+'</p><h1>Your page in Google and in AI answers</h1>';
 if(d.cached){
  // In the page language, with the date in that language (it was English with the browser's date format).
  var cl=({nl:['Resultaat van eerder vandaag.','Deze pagina is §WHEN al gecontroleerd voor dezelfde vraag en markt; daarom zie je dat resultaat. Morgen kun je deze pagina opnieuw laten controleren.','op ','in de afgelopen 24 uur','nl-NL'],
   es:['Resultado de hoy.','Esta página ya se comprobó §WHEN para la misma pregunta y el mismo mercado; por eso ves ese resultado. Mañana podrás volver a comprobarla.','el ','en las últimas 24 horas','es-ES'],
   en:['Result from earlier today.','This page was checked for the same question and market §WHEN, so that result is shown. A new check of this page is possible tomorrow.','on ','in the last 24 hours','en-US']})[PAGE_LANG]||null;
  if(!cl)cl=['Result from earlier today.','This page was checked for the same question and market §WHEN, so that result is shown. A new check of this page is possible tomorrow.','on ','in the last 24 hours','en-US'];
  var at=s.checked&&s.checked.checked_at?new Date(s.checked.checked_at):null,when=at&&!isNaN(at)?cl[2]+at.toLocaleString(cl[4],{dateStyle:'long',timeStyle:'short'}):cl[3];
  var parts=cl[1].split('§WHEN');
  h+='<p class="note" data-no-translate><strong>'+esc(cl[0])+'</strong> '+esc(parts[0])+'<span>'+esc(when)+'</span>'+esc(parts[1])+'</p>';
 }
 h+='<p class="muted">Page: <a href="'+esc(s.url)+'" target="_blank" rel="noopener noreferrer">'+esc(s.url)+'</a></p>';
 // The WordPress tools live in WP Connect (owner 2026-12-03); the owner gets one link that takes this report along.
 if(WP_PREVIEW_OWNER)h+='<p class="wp-connect-open"><a href="/wp-connect#links&report='+encodeURIComponent(WP_PREVIEW_ID)+'&k='+encodeURIComponent(WP_PREVIEW_KEY)+'">Open in WP Connect →</a></p>';
 // Owner 2026-12-20: "Saved research & actions" is not needed when the two tables say what to do.
 if(!BRIEFS)h+=researchNavHtml();
 var ev='';if(d.research_reader){var rd=d.research_reader;
  ev+='<details class="research-details" id="firecrawlResearchStatus"><summary>Page reading · '+(rd.enabled?'Firecrawl pilot':'Standard reader')+'</summary>'+
   '<p class="muted">'+(rd.enabled?'Hosted Firecrawl used on '+esc(rd.used)+' of '+esc(rd.attempted)+' attempted page(s); '+esc(rd.fallbacks)+' used the normal reader instead. Maximum '+esc(rd.limit)+' Firecrawl requests for this check.':'Firecrawl pilot is not enabled for this check. The normal ContentScale reader was used.')+'</p>'+
   (rd.errors&&rd.errors.length?'<p class="muted">Fallback reasons: '+esc(rd.errors.map(function(e){return e.host+' ('+e.code+')'}).join(', '))+'</p>':'')+
   (rd.pages&&rd.pages.length?'<h3>Source captures</h3><ul>'+rd.pages.map(function(p){return '<li><a href="'+esc(p.final_url||p.url)+'" target="_blank" rel="noopener noreferrer nofollow">'+esc(p.final_url||p.url)+'</a> <small>· '+esc(p.provider||'unknown reader')+' · '+esc(p.status||'unknown')+' · '+esc(p.retrieved_at||'time unknown')+(p.truncated?' · partial page':'')+'</small></li>'}).join('')+'</ul>':'')+'</details>';
 }
 if(d.sitemap_import){
  var sm=d.sitemap_import,used=Number(sm.urls_used||0);
  ev+='<p class="note"><strong>Sitemap inventory:</strong> '+(used?used+' same-site URL candidate(s) imported':'No sitemap URLs imported')+
   ' <small class="muted">· '+esc(sm.source||'optional sitemap')+' · sitemap URLs are not verified pages or confirmed internal links.</small></p>';
 }
 // The customer question the check used: chosen automatically from Google, or typed. Other questions start a new check.
 var cq=d.customer_question,term=s.checked&&s.checked.search_term;
 if(cq&&cq.text)h+='<div class="card" id="customerQuestion"><strong>Customer question researched:</strong> “'+esc(cq.text)+'” <small class="muted">· chosen automatically · '+esc(cq.label||'')+'</small>'+
  ((cq.others||[]).length?'<details><summary>Other questions customers ask ('+cq.others.length+') — run the check with one of them</summary><ul>'+cq.others.map(function(o){return '<li><a href="'+esc(questionLink(d,s,o.text))+'">'+esc(o.text)+'</a> <small class="muted">· '+esc(o.label)+'</small></li>'}).join('')+'</ul></details>':'')+
  '<p><a href="'+esc(questionLink(d,s,''))+'">Not the right question? Run the check with your own question →</a></p></div>';
 else if(cq&&!cq.text)h+='<div class="card" id="customerQuestion"><strong>Search term researched:</strong> “'+esc(term||'')+'” <small class="muted">· no customer question found in Google for this page, so a phrase from the page was used</small><p><a href="'+esc(questionLink(d,s,''))+'">Run the check with your own customer question →</a></p></div>';
 var canWrite=!!(s.decision!=='DATA_BLOCKED'&&s.gaps&&s.gaps.status==='OBSERVED'&&s.gaps.writing_allowed!==false&&d.writing&&d.writing.allowed);
 var chosen=(d.selected_item_ids||[]).length,hasConcepts=!!(d.writing&&d.writing.last&&(d.writing.last.sections||[]).length),hasGaps=!!(s.gaps&&s.gaps.status==='OBSERVED'&&(s.gaps.items||[]).length);
 var published=!!(d.publication&&d.publication.published_on);
 var blocker=s.decision==='DATA_BLOCKED',noChange=s.decision==='NO_CHANGE';
 var hasCompetitors=!!(d.competitors&&(d.competitors.pages||[]).some(function(x){return (x.headings||[]).length}));
 // One next action at a time: what to do now, why, and one button. Done steps close; their result stays one click away.
 var selfOpen=(function(){var dn=selfDone();return selfItems(s.gaps,d).filter(function(x){return !(dn[x.id]||x.auto)}).length})();
 NOW_CTX={d:d,canWrite:canWrite,hasConcepts:hasConcepts,hasGaps:hasGaps,published:published,blocker:blocker,selfOpen:selfOpen};
 h+=noRewriteHtml(s);
 if(!BRIEFS)h+=growthBriefHtml(s,d);
 h+=refineQuestionHtml(d,s);
 h+=toolAccessHtml(d.tool_access);
 if(BRIEFS)h+=compareShell(d,s)+completeBriefShell();
 else if(published||hasConcepts||(chosen&&!blocker&&canWrite))h+='<section class="growth-cockpit '+(blocker?'needs-evidence':noChange?'no-change':'')+'" id="freeNextAction" aria-labelledby="freeActionTitle">'+cockpitInner(NOW_CTX,chosen)+'</section>';
 h+=${js("<style>\n.growth-ai-prominent{--ink:#172337;--muted:#475569;--accent:#1d4ed8;--accent-ink:#fff;--line:#cbd5e1;--bg:#f8fafc;--card:#fff;--warn:#fff7ed;--warn-line:#fed7aa;color:var(--ink)!important;border:2px solid #bfdbfe!important;background:linear-gradient(145deg,#eff6ff,#fff 60%)!important;box-shadow:0 9px 28px rgba(29,78,216,.09);animation:growthAiArrive .3s ease-out;scroll-margin-top:24px}\n.growth-ai-prominent h2,.growth-ai-prominent h3{color:#1e40af}.growth-ai-progress{height:9px;background:#dbeafe;border-radius:99px;overflow:hidden;margin:10px 0 14px}.growth-ai-progress span{display:block;background:#2563eb;height:100%;border-radius:99px;transition:width .4s ease}\n.growth-ai-manual{background:white;border:1px solid #cbd5e1;border-radius:10px;padding:14px;margin:14px 0}.growth-ai-manual>summary{font-weight:700;cursor:pointer}.growth-ai-prominent:focus-within{outline-offset:3px}\n@keyframes growthAiArrive{from{opacity:.45;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}@media(prefers-reduced-motion:reduce){.growth-ai-prominent{animation:none}.growth-ai-progress span{transition:none}}\n</style>")};
 // Free and Tracker have the same visible AI research step, before selecting the editorial changes.
 h+='<details class="card growth-ai-prominent" id="freeAiResearch" aria-label="AI systems research"><summary><strong>AI research · '+esc(as&&as.checked||0)+'/5 saved answers</strong> <small class="muted">Optional · Open sources and add responses</small></summary><h2>AI systems research · optional</h2>'+
    '<p class="muted">AI answers already saved are included automatically in the full editor brief. There is no need to paste them again. Add or replace an answer only if you want a new independent check. Gemini uses Google Search grounding where configured.</p>'+
    (a?aiHtml(a,d.automatic_ai_answers):'<p>AI answers are not available for this check yet.</p>')+'</details>';
 if(!BRIEFS)h+=gapsHtml(s.gaps,d.writing,d);
 if(!BRIEFS&&(!s.gaps||s.gaps.status!=='OBSERVED')){h+='<details id="stepReview" class="journey-section" open>'+stepSum(1,'Optional editorial observations','Evidence required before writing',false)+'<div class="journey-body"><h2 id="gaps">No verified content change</h2><p>'+esc(s.explanation)+'</p><p class="muted">AI citations and competitor headings alone do not establish a safe change. No automatic writing or publication is approved.</p><p><a href="#google">See the evidence</a></p></div></details><details id="stepPrepare" class="journey-section">'+stepSum(2,'Write the text','No approved content recommendation',false)+'<div class="journey-body"><p>No content is ready for a CMS package.</p></div></details>'}
 // Step 3 (owner 2026-11-20): write it yourself with the complete brief, before publish & measure.
 var fc=d.research_reader,aiN=as?Number(as.checked)||0:0;
 if(!BRIEFS)h+='<section class="journey-section journey-static" id="briefExport"><div class="journey-head"><span class="journey-num">3</span><span><strong>Write it yourself: your brief for an editor or another AI tool</strong><small>Everything on this page in one text: the list, the sources and the saved AI answers.</small></span></div><div class="journey-body">'+
  '<p><small>'+(fc&&fc.enabled?'Pages read with Firecrawl: '+esc(fc.used)+' of '+esc(fc.attempted)+' · ':'')+'AI answers: '+esc(aiN)+' of 5</small></p>'+
  '<p><button type="button" class="ghost" id="briefCopyAll">Copy full editor / external AI brief</button> <button type="button" id="briefDownloadAll" class="btn">Download complete brief</button> <small id="briefExportStatus" role="status"></small></p></div></section>';
 h+='<section class="card" id="freeProofHistory" aria-labelledby="proofTitle">'+proofOverview(d.proof_history);
 h+='<details id="stepPublish" class="journey-section"'+(published?' open':'')+'>'+stepSum(4,'Publish & measure',published?'Published on '+String(d.publication.published_on).slice(0,10)+' — compare before and after here':'After you put the text on your site: record the date',published)+'<div class="journey-body" id="pubBox">'+pubHtml(d.publication,d.gsc)+'</div></details>';
 h+=graafHtml(d)+'<p data-no-translate><a class="btn ghost" href="'+esc(API+'/report.json'+Q)+'" download>'+esc(proofText.report)+'</a></p>'+trackerProofHtml()+'</section>';
 h+='<div class="card hire-prominent" id="hire"><div class="hire-who">'+(AUTHOR_IMG?'<img src="'+esc(AUTHOR_IMG)+'" alt="'+esc(AUTHOR_NAME||BRAND)+'" width="64" height="64" loading="lazy" referrerpolicy="no-referrer">':'')+'<div><p class="kicker">Paid · done for you</p><h2 style="margin-top:4px">Rather not do it yourself?</h2>'+(AUTHOR_NAME?'<p class="hire-name">'+esc(AUTHOR_NAME)+' · '+esc(BRAND)+'</p>':'')+'</div></div>'+String(SERVICE).split('\\n').map(function(l){return '<p>'+esc(l)+'</p>'}).join('')+'<p><button type="button" class="btn" id="hireOpen">Yes, do it for me</button>'+(CONTACT?' <a class="btn ghost" href="'+esc(CONTACT)+'" target="_blank" rel="noopener noreferrer">Book a call</a>':'')+'</p>'+
 '<form id="hf" hidden><label>Name<input name="name" required maxlength="120"></label><label>Email<input name="email" type="email" required maxlength="200"></label><label>Company / website (optional)<input name="company" maxlength="200"></label><label>Phone (optional)<input name="phone" maxlength="40"></label><label>What would you like help with? (optional)<textarea name="message" rows="3" maxlength="2000"></textarea></label><label class="check"><input type="checkbox" name="consent" required> <span>Contact me about this request.</span></label><p><button type="submit" class="btn">Send my request</button> <small role="status" id="hs"></small></p></form></div>';
 LAST_SELF=selfItems(s.gaps,d);h+=selfHtml(LAST_SELF);
 // The evidence: one tab per source, closed until opened (also by every "evidence" link).
 h+='<details id="stepResearch" class="card"><summary>What was checked — evidence (Google · Search Console)</summary><div class="rtabs" role="tablist"><button type="button" data-tab="google" aria-selected="true">Google</button><button type="button" data-tab="gsc" aria-selected="false">Search Console</button></div>';
 h+='<div class="rtab-pane" data-tab="google"><h2 id="google">Google search</h2><p class="muted"><strong>'+esc(s.headline)+'.</strong> '+esc(s.explanation)+'</p>';
 h+=competitorsHtml(d.competitors,s);
 h+='<details class="research-details"><summary>Research limitations and next research options</summary><ol>'+s.steps.map(function(x){return '<li>'+esc(x)+'</li>'}).join('')+'</ol></details>';
 if(s.tasks.length){h+='<h2>Why — what the ranking pages explain</h2>'+s.tasks.map(function(t){return '<div class="card"><strong>'+esc(t.title)+'</strong> <small>'+esc(t.status)+'</small>'+t.evidence.map(function(e){return '<blockquote>'+(e.heading?'<strong>'+esc(e.heading)+'</strong><br>':'')+esc(e.excerpt)+'<br><small><a href="'+esc(e.url)+'" target="_blank" rel="noopener noreferrer nofollow">'+esc(e.site)+'</a></small></blockquote>'}).join('')+'</div>'}).join('')}
 h+='</div><div class="rtab-pane" data-tab="gsc" hidden>'+gscHtml(d.gsc,d.gsc_declined)+'</div></details>';
 var c=s.checked;h+='<details class="research-details" id="checkedScope"><summary>Search details (term, market, pages read)</summary><div class="grid"><div><small>Search term</small><strong>'+esc(c.search_term||'—')+'</strong><small>'+(c.search_term_source==='YOU_ENTERED_IT'?'entered by you':'derived from your page')+'</small>'+(c.google_searched_with?'<small>Google searched with “'+esc(c.google_searched_with)+'”: the full question is too long for one Google search.</small>':'')+'</div><div><small>Google shows mostly</small><strong>'+esc(c.what_google_shows||'unclear')+'</strong></div><div><small>Ranking results considered</small><strong>'+esc(c.ranking_results_considered)+'</strong>'+(c.google_results_received!=null?'<small>of '+esc(c.google_results_received)+' Google results received</small>':'')+(c.results_not_used&&c.results_not_used.length?'<small>not used: '+esc(c.results_not_used.map(function(x){return x.count+' × '+x.text}).join(', '))+'</small>':'')+'</div><div><small>Ranking pages read in full</small><strong>'+esc(c.ranking_pages_read)+'</strong></div>'+(c.search_market?'<div><small>Searched in</small><strong>'+esc(c.search_market.join(' + '))+'</strong>'+(c.markets_not_searched&&c.markets_not_searched.length?'<small>not researched: '+esc(c.markets_not_searched.join(', '))+' (partial market research)</small>':'')+(c.market_derived_not_confirmed?'<small>market derived from your page, not confirmed</small>':'')+'</div>':'')+'</div></details>';
 h+='<details class="research-details" id="limits"><summary>Research scope and limitations</summary><ul>'+s.limitations.map(function(x){return '<li>'+esc(x)+'</li>'}).join('')+'</ul><p class="note">'+esc(s.promises)+'</p></details>';
 h+=briefSourcesHtml(s,d);h+=ev;
 h+='<details class="research-details" id="data"><summary>Download complete research data (optional)</summary><p>The JSON contains the full research for independent analysis.</p><p><a class="btn ghost" href="'+esc(API+'/report.json'+Q)+'" download>Download JSON</a></p></details>';
 o.innerHTML=h;
 wireNoRewrite();
 if(BRIEFS)loadCompleteBrief(d,s);
 var activeStage=published?'stepPublish':hasConcepts?'stepPrepare':chosen&&!blocker&&canWrite?'stepPrepare':null;document.querySelectorAll('details.journey-section').forEach(function(el){el.open=el.id===activeStage});wireNowBar();updateNow(chosen);loadLive(d);wireAi();wireCmpQuestions(d,s);wireGsc();wireGaps(s.gaps,s,d);wireCompleteBrief(s.gaps,s,d);wireSideBySide(d.competitors);wirePub(d.gsc);wireTrackerProof();wireSelf();wireGraaf(d);importLegacyDone();
 var ho=document.getElementById('hireOpen');if(ho)ho.onclick=function(){var f=document.getElementById('hf');f.hidden=false;ho.hidden=true;var n=f.querySelector('input[name=name]');if(n)n.focus()};
 document.getElementById('hf').addEventListener('submit',async function(e){e.preventDefault();var f=e.target,st=document.getElementById('hs'),b=f.querySelector('button');if(!f.consent.checked){st.textContent='Please tick the contact box.';return}b.disabled=true;
  try{var r=await fetch(API+'/hire'+Q,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:f.name.value,email:f.email.value,company:f.company.value,phone:f.phone.value,message:f.message.value,consent:true})});var x=await r.json();if(!x.success)throw Error(x.error||'Not sent');f.outerHTML='<p><strong>Thank you — your request was received.</strong> You will get a reply by email.</p>'}catch(err){st.textContent=err.message;st.className='error';b.disabled=false}});
}
// While Google is researched, the AI check is offered first (it needs only the search term). Shown once, so a pasted
// answer is not wiped by the next poll.
// Show progress, not AI-answer editors, until the first complete research result is ready.
var RESEARCH_STEPS={en:['Reading your page','Searching Google for the customer question','Reading and comparing competitor pages','Checking the evidence and preparing your recommendations'],
 nl:['Je pagina uitlezen','Google onderzoeken voor de klantvraag','Concurrentiepagina’s lezen en vergelijken','Bewijs controleren en aanbevelingen voorbereiden'],
 es:['Leyendo tu página','Buscando en Google la pregunta del cliente','Leyendo y comparando páginas competidoras','Comprobando las pruebas y preparando recomendaciones']};
function updateResearchProgress(d,n){
 var o=document.getElementById('out');if(!o||o.getAttribute('data-progress-only')==='false')return;
 var steps=RESEARCH_STEPS[PAGE_LANG]||RESEARCH_STEPS.en,idx=Math.min(3,Math.floor(Math.max(0,n)/4));
 var existing=document.getElementById('freeResearchSteps');
 if(!existing){existing=document.createElement('ol');existing.id='freeResearchSteps';existing.className='free-research-steps';o.appendChild(existing)}
 existing.innerHTML=steps.map(function(step,i){return '<li class="'+(i===idx?'active':'pending')+'"><span class="free-step-dot" aria-hidden="true">'+(i===idx?'◌':'·')+'</span> '+esc(step)+'</li>'}).join('');
 var label=document.getElementById('freeResearchLiveStatus');if(label)label.textContent=steps[idx]+' · research in progress';
}
async function poll(n){try{var r=await fetch(API+Q,{cache:'no-store'});var d=await r.json();if(!d.success)throw Error(d.error||'Not found');
 if(d.status==='DONE'||d.status==='FAILED'){render(d);
  return}
 updateResearchProgress(d,n);}catch(e){document.getElementById('out').innerHTML='<h1>Result not available</h1><p>'+esc(e.message)+'</p>';return}
 setTimeout(function(){poll(n+1)},n<20?3000:8000)}
poll(0);
</script>`,{...cfg,htmlLang:lang,ownerGuide:cfg.wordPressPreviewOwner?ownerGuide('result',lang):''});
}

const INVITE_TEXT={REVOKED:'This invitation was withdrawn.',EXPIRED:'This invitation has expired.',USED_UP:'All checks of this invitation have been used.',NOT_FOUND:'This invitation link is not valid.'};
function inviteClosed(cfg,status){
 return page('Free Growth check',`<h1>${esc(INVITE_TEXT[status]||INVITE_TEXT.NOT_FOUND)}</h1><p class="lead">Ask the person who invited you for a new link.</p>`,cfg);
}
const maskEmail=e=>{const [u,d]=String(e||'').split('@');return d?(u.slice(0,1)+'***@'+d):''};
const fmtDay=x=>{const t=new Date(x);return Number.isFinite(t.getTime())?t.toISOString().slice(0,10):''};
function notActivated(cfg){
 return page('Free Growth check',`<h1>This free check is not activated here</h1><p class="lead">The link is missing a valid access key. Ask the website that sent you here for the correct link.</p>`,cfg);
}
// An explicit key in the link wins; without one, a key whose "hosts" include the
// domain the page is served on applies (no key needed on your own site).
function findKey(config,value,req){
 const v=String(value||'');
 if(v)return (config.accessKeys||[]).find(k=>store.sameKey(k.key,v))||null;
 const host=String(req&&req.hostname||'').toLowerCase().replace(/^www\./,'');
 return host?(config.accessKeys||[]).find(k=>k.hosts&&k.hosts.includes(host))||null:null;
}
const offerOf=k=>({brand:k.brand,contact_url:k.contactUrl||null,service_text:k.serviceText,...(k.authorName?{author_name:k.authorName}:{}),...(k.authorImage?{author_image:k.authorImage}:{})});

function adminPage(cfg,api,base,loggedIn){
 return page('Growth check — admin',`
<h1>Free Growth check — admin</h1>
<div id="login" class="card"${loggedIn?' hidden':''}><form id="lf"><label>Admin key<input name="key" type="password" autocomplete="current-password" required></label><p><button>Log in</button> <small id="ls" role="status"></small></p></form><p class="muted">The session lasts 12 hours on this browser only.</p></div>
<div id="app"${loggedIn?'':' hidden'}>
 <p><button class="ghost" id="logout" type="button">Log out</button></p>
 <details class="card" id="firecrawlSection"><summary><strong>Firecrawl Usage</strong></summary><div id="firecrawlOwnerCard"><h2 style="margin-top:0">Firecrawl usage</h2>
 <p class="muted">Remaining credits come from Firecrawl's own credit API (checked at most every 5 minutes). Request limits are ContentScale's own limits across all keys. UTC periods. API keys are never shown.</p>
 <p><button type="button" class="ghost" id="firecrawlRefresh">Refresh usage</button></p>
 <div id="firecrawlOwnerUsage" role="status">Loading…</div>
 <p class="muted">Firecrawl is only used when the normal reader cannot read a page. The backup key takes over only below the minimum credits or when Firecrawl confirms the credits are used up, never on a rate limit. Module counts begin at deployment and may be incomplete if telemetry storage is unavailable.</p></div></details>
 <div class="card"><h2 style="margin-top:0">Run a check yourself</h2><p class="muted">The same form your visitors use, in owner mode: no limits, AI writing, customer questions, Search Console upload, pasted AI answers kept, and the option to research again. One form, so what you test is what visitors get.</p>
  <p><a class="btn" href="${esc(base)}">Open the check form (owner mode) →</a></p></div>
 <details class="card" id="invitationSection"><summary><strong>Invitations</strong></summary><div><h2 style="margin-top:0">Invite someone</h2><p class="muted">A personal link with its own number of checks and expiry. Withdraw it any time.</p>
  <form id="if"><label>For whom? (name or company)<input name="label" required maxlength="80"></label>
  <label>Only for this email address (recommended)<input name="email_lock" type="email" maxlength="200" placeholder="name@company.com"></label>
  <label>Number of checks<input name="max_checks" type="number" min="1" max="50" value="3"></label>
  <label>Valid for (days)<input name="days" type="number" min="1" max="90" value="7"></label>
  <p><button>Create invitation link</button> <small role="status" id="is"></small></p></form><div id="newlink"></div></div>
 <h2>Invitations</h2><div id="invites"></div></details>
 <details class="card" id="hireSection"><summary><strong>Hire requests</strong> <span id="hireIndicator" role="status" hidden style="color:#b91c1c;font-weight:700"></span></summary><div id="hireRows"></div><p id="hireStatus" role="status"></p></details>
 <details class="card" id="rankMailSection" data-mail-section="rank"><summary><strong>Rank Tracker Emails</strong> <span id="rankSignupIndicator" role="status" hidden style="color:#b91c1c;font-weight:700"></span></summary><div class="mailRows"></div></details>
 <details class="card" id="gscMailSection" data-mail-section="gsc"><summary><strong>GSC Audit Emails</strong></summary><div class="mailRows"></div></details>
 <details class="card" id="growthMailSection" data-mail-section="growth"><summary><strong>Growth Reminders</strong></summary>${cfg.reminderCalendarEnabled?`<p>Subscribe to Google Calendar: ContentScale – Scheduled Reminders. Keep the private URL confidential; anyone with it can read the schedule. Google refreshes periodically.</p><p><button type="button" id="calendarCreate">Create / replace private calendar URL</button> <button type="button" class="ghost" id="calendarRevoke">Revoke calendar URL</button></p><div id="calendarLink" role="status"></div>`:'<p class="muted">Google Calendar subscription is not enabled yet.</p>'}<div class="mailRows"></div></details>
 <details class="card" id="researchSection"><summary><strong>Research History</strong></summary><p><a id="csv" class="btn ghost" href="#">Download CSV</a></p><div id="leads"></div></details>
 <details class="card" id="contactsSection"><summary><strong>Contacts per country</strong></summary><div id="contactsCard"><h2 style="margin-top:0">Contacts per country</h2><p class="muted">Only the free rank tracker and Free Growth (never the paid Tracker). “Tips” = did not tick “Don't send me tips” (or ticked the older “send me tips”).</p>
  <div class="rtabs" role="tablist"><button type="button" class="ctab" data-src="rank" aria-selected="true">Rank tracker</button><button type="button" class="ctab" data-src="growth" aria-selected="false">Free Growth</button></div>
  <label>Country<select id="cCountry"></select></label><label class="check"><input type="checkbox" id="cTips"><span>Only people who want tips</span></label>
  <p><a id="cCsv" class="btn ghost" href="#">Download CSV of this selection</a> <button type="button" id="cDelAll" class="ghost">Delete everyone in this selection</button> <small role="status" id="cStatus"></small></p>
  <div id="cRows"></div></div></details>
 <details class="card" id="privacySection"><summary><strong>Delete someone’s data</strong></summary><div><h2 style="margin-top:0">Delete someone's data</h2><form id="ff"><label>Email address<input name="email" type="email" required></label><p><button>Delete everything for this email</button> <small role="status" id="fs"></small></p></form></div></details>
</div>
<script>
${aiStartScript()}
var API=${js(api)},H={'Content-Type':'application/json','X-Requested-With':'growth-free-admin'};
(function(){
 var target=document.getElementById('firecrawlOwnerUsage'),btn=document.getElementById('firecrawlRefresh');
 if(!target||!btn)return;
 function line(text){var p=document.createElement('p');p.textContent=text;target.appendChild(p)}
 function showMeter(label,m){
  line(label+': '+m.used+' requests'+(m.limit===null?' · no limit configured':' / '+m.limit+' · '+m.remaining+' remaining · '+m.percent+'% used'));
  if(m.percent!==null){var bar=document.createElement('progress');bar.max=100;bar.value=Math.min(100,m.percent);bar.setAttribute('aria-label',label+' limit used');target.appendChild(bar)}
  if(m.status==='LIMIT_REACHED')line('Limit reached — paid requests blocked.');
  else if(m.status==='WARNING_90'||m.status==='WARNING_80')line('Warning: '+m.percent+'% of request limit used.');
 }
 async function refresh(){
  btn.disabled=true;target.textContent='Loading…';
  try{
   var r=await fetch(API+'/admin/firecrawl-usage',{credentials:'same-origin',cache:'no-store'});
   if(!r.ok)throw Error('Usage unavailable');
   var d=await r.json();target.textContent='';
   line('API key: '+(d.key_configured?'configured':'not configured')+' · Backup key: '+(d.backup_key_configured?'configured':'not configured'));
   if(d.failover)line('Automatic failover: '+(d.failover.enabled?'on':'off')+' · switch below '+d.failover.min_credits+' credits'+(d.active_key?' · active key: '+(d.active_key==='BACKUP'?'Backup':'Primary'):''));
   line('Free Growth: '+(d.free_growth_enabled?'enabled':'disabled')+' · Tracker: '+(d.tracker_enabled?'enabled':'disabled'));
   if(d.status!=='AVAILABLE'){line(d.status==='KEY_MISSING'?'Configure an API key in Railway.':'Accounting unavailable.');return}
   line('Accounting: '+(d.scope==='POSTGRES_SHARED'?'PostgreSQL (shared)':'process-local'));
   showMeter('Today ('+d.day_utc+')',d.daily);showMeter('Month ('+d.month_utc+')',d.monthly);
   var labels={GSC_AUDIT:'GSC Audit',FREE_GROWTH:'Free Growth',TRACKER_GROWTH:'Tracker Growth',GOOGLE_COMPETITOR:'Tracker: Google competitors',AI_GAP:'Tracker: AI gap',
    FREE_PREWRITE:'Free Pre-Write',TRACKER_PREWRITE:'Tracker Pre-Write',NETWORK_PREWRITE:'Network Pre-Write',CEO_SCAN:'CEO Scan',QUICK_SCAN:'Quick Scan',UNCLASSIFIED:'Other'};
   function moduleTable(title,modules){
    var heading=document.createElement('h3');heading.textContent=title;target.appendChild(heading);
    if(!Array.isArray(modules)){line('Module statistics unavailable.');return}
    var wrap=document.createElement('div');wrap.style.overflowX='auto';
    var table=document.createElement('table'),head=table.createTHead().insertRow();
    ['Module','Today requests','Month requests','Accepted reads','Provider errors','Cache reuse','Fallbacks'].forEach(function(label){var th=document.createElement('th');th.textContent=label;th.scope='col';head.appendChild(th)});
    var body=table.createTBody();
    Object.keys(labels).forEach(function(key){
     var m=modules.find(function(x){return x.module===key});
     if(!m&&key==='UNCLASSIFIED')return;
     var row=body.insertRow();[labels[key],m?.daily_requests??0,m?.requests??0,m?.used??0,m?.errors??0,m?.cache_hits??0,m?.fallbacks??0].forEach(function(value){row.insertCell().textContent=String(value)});
    });
    wrap.appendChild(table);target.appendChild(wrap);
   }
   var states={VERIFIED:'verified',EXHAUSTED:'used up',KEY_INVALID:'key rejected by Firecrawl',CHECK_FAILED:'check failed',NOT_CHECKED:'not checked yet'};
   if(Array.isArray(d.accounts)&&d.accounts.length){
    d.accounts.forEach(function(a){
     var name=a.label==='BACKUP'?'Backup account':'Primary account';
     moduleTable(name+(a.active?' (active)':''),a.modules);
     var c=a.credits||{};
     line('Remaining credits: '+(c.remaining===null||c.remaining===undefined?'unknown':c.remaining+(c.spent_since_verification?' (about '+c.estimated_remaining+' after '+c.spent_since_verification+' reads since)':''))+(c.plan_credits!==null&&c.plan_credits!==undefined?' of '+c.plan_credits:'')+' · status: '+(states[c.status]||c.status));
     line('Last verification: '+(a.last_verified?new Date(a.last_verified).toLocaleString():'never')+(c.last_check_error?' · last check failed ('+c.last_check_error+')':''));
    });
   }else moduleTable('Usage by module',d.modules);
   line('All columns except Today requests cover the UTC month. Cache reuse counts avoided repeat reader attempts, not verified credit savings. Accepted reads include shared-cache results; fallbacks include rejected captures and quota blocks.');
  }catch(e){target.textContent='Firecrawl usage unavailable.'}finally{btn.disabled=false}
 }
 btn.addEventListener('click',refresh);
 if(!document.getElementById('app').hidden)refresh();
})();
(function(){
 var form=document.getElementById('rf'),key='growthFreeAdminDraft:'+location.pathname;
 if(!form)return;
 var fields=['url','query','market','language'],saved={};
 try{saved=JSON.parse(localStorage.getItem(key)||'{}')}catch(e){}
 fields.forEach(function(k){var el=form.elements[k];if(el&&saved[k]&&!el.value)el.value=String(saved[k]).slice(0,k==='url'?500:200)});
 var queryInput=form.elements.query;if(queryInput&&queryInput.value)queryInput.dispatchEvent(new Event('input',{bubbles:true}));
 function save(){var next={};fields.forEach(function(k){var el=form.elements[k];if(el)next[k]=el.value});try{localStorage.setItem(key,JSON.stringify(next))}catch(e){}}
 form.addEventListener('input',save);form.addEventListener('change',save);
 var submit=form.querySelector('button[type=submit],button:not([type])');
 if(submit){var reset=document.createElement('button');reset.type='button';reset.id='growthFreeAdminReset';reset.className='ghost';reset.textContent='Reset saved fields';reset.style.marginLeft='8px';
 submit.insertAdjacentElement('afterend',reset);reset.addEventListener('click',function(){
  fields.forEach(function(k){var el=form.elements[k];if(el)el.value=''});
  try{localStorage.removeItem(key)}catch(e){}
  var p=document.getElementById('aiStartPrompt');if(p)p.value='';
  var status=document.getElementById('rs');if(status)status.textContent='Saved fields cleared.';
 });}
})();
function esc(x){return String(x==null?'':x).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function day(x){return String(x||'').slice(0,10)}
async function post(p,b){var r=await fetch(API+p,{method:'POST',credentials:'same-origin',headers:H,body:JSON.stringify(b||{})});var d=await r.json().catch(function(){return {success:false,error:'Unavailable'}});if(r.status===404&&!d.error)d.error='Not logged in';return d}
async function get(p){var r=await fetch(API+p,{credentials:'same-origin',cache:'no-store'});return r.json()}
var STATUS={ACTIVE:'Active',EXPIRED:'Expired',REVOKED:'Withdrawn',USED_UP:'Used up'};
async function load(){
 var i=await get('/admin/invites');if(!i.success){document.getElementById('app').hidden=true;document.getElementById('login').hidden=false;return}
 document.getElementById('invites').innerHTML=i.invites.length?i.invites.map(function(v){return '<div class="card"><strong>'+esc(v.label)+'</strong> · '+esc(STATUS[v.status]||v.status)+'<br><small>'+esc(v.used_checks)+' of '+esc(v.max_checks)+' checks used · valid until '+esc(day(v.expires_at))+(v.email_lock?' · only for '+esc(v.email_lock):' · anyone with the link')+(v.last_used_at?' · last used '+esc(day(v.last_used_at)):'')+'</small>'+(v.status==='ACTIVE'?'<p><button class="ghost revoke" data-id="'+esc(v.id)+'">Withdraw</button></p>':v.status==='REVOKED'?'<p><button type="button" class="ghost inviteDelete" data-id="'+esc(v.id)+'">Delete</button></p>':'')+'</div>'}).join(''):'<p class="muted">No invitations yet.</p>';
 await loadHire();
 document.getElementById('leads').innerHTML='<div id="researchHistory"></div>';await loadHistory()}
var hireBusy=false,hireTimer=null;
async function loadHire(){
 if(hireBusy)return;hireBusy=true;
 var target=document.getElementById('hireRows'),indicator=document.getElementById('hireIndicator'),st=document.getElementById('hireStatus');
 try{var d=await get('/admin/hire-requests');if(!d.success)throw Error(d.error);
 indicator.hidden=!d.active;indicator.textContent=d.active?'● '+d.active+' open':'';
 var open=document.activeElement;if(open&&target.contains(open))return;
 target.innerHTML=d.rows.map(function(h){return '<div class="card"><strong>'+esc(h.name)+'</strong> · '+esc(h.email)+' · '+esc(h.company||'')+' '+esc(h.phone||'')+'<br><small>'+esc(h.created_at)+' · '+esc(h.url||'')+' · '+esc(h.decision||'')+'</small><p>'+esc(h.message||'')+'</p><label>Status<select data-hire-id="'+esc(h.id)+'">'+['NEW','IN_PROGRESS','COMPLETED','ARCHIVED'].map(function(v){return '<option value="'+v+'" '+(v===h.status?'selected':'')+'>'+v.replace('_',' ')+'</option>'}).join('')+'</select></label></div>'}).join('')||'<p>No hire requests.</p>';
 st.textContent='';
 }catch(e){st.textContent='Hire requests unavailable';indicator.hidden=true}finally{hireBusy=false}
}
document.getElementById('hireRows').addEventListener('change',async function(e){var id=e.target.getAttribute('data-hire-id');if(!id)return;var el=e.target;el.disabled=true;var status=document.getElementById('hireStatus');status.textContent='Saving…';try{var d=await post('/admin/hire-requests/status',{id:id,status:el.value});if(!d.success)throw Error(d.error);el.blur();await loadHire();status.textContent='Saved'}catch(err){status.textContent='Save failed';el.blur();await loadHire()}finally{el.disabled=false}});
function rankBadge(n){var el=document.getElementById('rankSignupIndicator');el.hidden=!n;el.textContent=n?'● '+n+' new':''}
async function refreshRankBadge(){try{var d=await get('/admin/rank-signups');if(!d.success)throw Error(d.error);rankBadge(d.unseen)}catch(e){var el=document.getElementById('rankSignupIndicator');el.title='Signup count unavailable'}}
function startHirePolling(){refreshRankBadge();if(hireTimer===null)hireTimer=setInterval(function(){if(!document.getElementById('app').hidden&&!document.hidden){loadHire();refreshRankBadge()}},60000)}

document.querySelectorAll('[data-mail-section]').forEach(function(section){section.addEventListener('toggle',function(){if(section.open)loadMail(section)})});
if(document.getElementById('calendarCreate'))document.getElementById('calendarCreate').onclick=async function(){
 var btn=this,target=document.getElementById('calendarLink');if(!confirm('Create a new private calendar URL? Any previous subscription will stop working.'))return;
 btn.disabled=true;target.textContent='Creating…';
 try{var d=await post('/admin/reminder-calendar',{action:'rotate'});if(!d.success)throw Error(d.error);target.textContent='Copy this URL now and add it in Google Calendar → Other calendars → From URL. It cannot be shown again.';
 var field=document.createElement('input');field.readOnly=true;field.value=d.url;field.setAttribute('aria-label','Private calendar URL');target.appendChild(field);field.select();
 var copy=document.createElement('button');copy.type='button';copy.textContent='Copy URL';copy.onclick=async function(){try{await navigator.clipboard.writeText(field.value);copy.textContent='Copied'}catch(e){field.select()}};target.appendChild(copy);
 }catch(e){target.textContent='Calendar URL unavailable'}finally{btn.disabled=false}
};
if(document.getElementById('calendarRevoke'))document.getElementById('calendarRevoke').onclick=async function(){
 if(!confirm('Revoke the current calendar URL? This does not cancel reminders.'))return;var btn=this,target=document.getElementById('calendarLink');btn.disabled=true;
 try{var d=await post('/admin/reminder-calendar',{action:'revoke'});if(!d.success)throw Error(d.error);target.textContent='Calendar URL revoked. Remove the old subscription from Google Calendar.'}catch(e){target.textContent='Revocation failed'}finally{btn.disabled=false}
};
async function loadMail(section){
 var root=section.querySelector('.mailRows'),source=section.getAttribute('data-mail-section');root.textContent='Loading…';
 try{var response=await fetch(API+'/admin/email-overview?source='+encodeURIComponent(source),{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(20000)});var d=await response.json();if(!response.ok||!d.success)throw Error(d.error);
 root.innerHTML='<p class="muted">'+esc(d.note)+'</p>'+(source==='rank'?'<p><button type="button" class="ghost" data-rank-seen-all>Mark all loaded signups as seen</button> <span class="rankSeenStatus" role="status"></span></p>':'')+'<label>Search<input placeholder="Email, website or URL"></label><div class="mailList"></div>';
 var input=root.querySelector('input'),list=root.querySelector('.mailList');if(source==='rank')rankBadge(d.rows.filter(function(r){return r.is_new}).length);
 function draw(){var q=input.value.toLowerCase().trim(),groups=new Map();d.rows.forEach(function(r){if(q&&![r.email,r.host,r.url].some(function(v){return String(v||'').toLowerCase().includes(q)}))return;var h=r.host||'Unknown website';if(!groups.has(h))groups.set(h,[]);groups.get(h).push(r)});
 list.innerHTML=Array.from(groups.entries()).map(function(g){return '<details class="card" style="padding:10px"><summary><strong>'+esc(g[0])+'</strong> · '+g[1].length+'</summary>'+g[1].map(function(r){return '<div style="border-top:1px solid var(--line);padding:8px"><strong>'+esc(r.email||'Email not stored')+'</strong> · '+esc(r.status)+(r.module?' · '+esc(r.module):'')+(r.is_new?' <strong style="color:#b91c1c">● New</strong> <button type="button" class="ghost" data-rank-seen="'+esc(r.id)+'">Mark as seen</button>':'')+'<br><small>'+esc(r.url||'')+'</small><br><small>'+esc(r.detail||'')+'</small></div>'}).join('')+'</details>'}).join('')||'<p>No matching records.</p>'}
 input.addEventListener('input',draw);draw();
 if(source==='rank')root.onclick=async function(e){
  var btn=e.target.closest('[data-rank-seen],[data-rank-seen-all]');if(!btn||btn.disabled)return;
  var id=btn.getAttribute('data-rank-seen'),ids=id?[id]:d.rows.filter(function(r){return r.is_new}).map(function(r){return r.id});
  if(!ids.length)return;
  btn.disabled=true;var status=root.querySelector('.rankSeenStatus');status.textContent='Saving…';
  try{for(var i=0;i<ids.length;i+=500){var out=await post('/admin/rank-signups/seen',{ids:ids.slice(i,i+500)});if(!out.success)throw Error(out.error)}
   var chosen=new Set(ids);d.rows.forEach(function(r){if(chosen.has(r.id))r.is_new=false});draw();await refreshRankBadge();status.textContent='Saved';
  }catch(err){status.textContent='Could not save; reopen this section to refresh'}finally{btn.disabled=false}
 };

 }catch(e){root.textContent='Email overview unavailable or timed out. ';var retry=document.createElement('button');retry.type='button';retry.textContent='Retry';retry.onclick=function(){loadMail(section)};root.appendChild(retry)}
}
var historyRows=[],historySelected=new Set(),historyPage=0,historySize=25,historyBusy=false;
async function loadHistory(){
 var root=document.getElementById('researchHistory');if(!root)return;
 root.textContent='Loading research history…';
 try{var d=await get('/admin/research-history');if(!d.success)throw Error(d.error);historyRows=d.rows;historySelected.clear();historyPage=0;
 root.innerHTML='<p class="muted">Grouped by website. Deleting a check removes its result, AI answers, uploads and reminders; Free Growth contact records are retained separately. Hire requests and other modules are not deleted. Running checks cannot be deleted.</p><label>Search<input id="rhSearch" placeholder="Website, email, search term"></label><label>Status<select id="rhStatus"><option value="">All statuses</option></select></label><label>Access<select id="rhAccess"><option value="">All users</option></select></label><label>Publication<select id="rhPub"><option value="">All</option><option value="yes">Published</option><option value="no">Not published</option></select></label><label>Websites per page<select id="rhSize"><option>25</option><option>50</option><option>100</option></select></label><p><button type="button" class="ghost" id="rhExpand">Expand all</button> <button type="button" class="ghost" id="rhCollapse">Collapse all</button></p><p><button type="button" id="rhPageSelect">Select page</button> <button type="button" id="rhFilterSelect">Select all filtered</button> <button type="button" id="rhClear">Clear selection</button> <button type="button" id="rhDelete">Bulk Delete</button> <button type="button" id="rhDeleteAll">Delete all research</button></p><p id="rhCount" role="status"></p><div id="rhRows"></div><p><button type="button" id="rhPrev">Previous</button> <span id="rhPages"></span> <button type="button" id="rhNext">Next</button></p><p id="rhMessage" role="status"></p>';
 ['rhStatus','rhAccess'].forEach(function(id){var key=id==='rhStatus'?'displayStatus':'access_label';var el=document.getElementById(id);Array.from(new Set(historyRows.map(function(c){return key==='displayStatus'?historyStatus(c):c[key]||'public'}))).sort().forEach(function(v){var o=document.createElement('option');o.value=v;o.textContent=v;el.appendChild(o)})});
 ['rhSearch','rhStatus','rhAccess','rhPub','rhSize'].forEach(function(id){document.getElementById(id).addEventListener(id==='rhSearch'?'input':'change',function(){historyPage=0;historySelected.clear();historySize=Number(document.getElementById('rhSize').value);renderHistory()})});
 document.getElementById('rhExpand').onclick=function(){document.querySelectorAll('#rhRows details').forEach(function(el){el.open=true})};
 document.getElementById('rhCollapse').onclick=function(){document.querySelectorAll('#rhRows details').forEach(function(el){el.open=false})};
 document.getElementById('rhPageSelect').onclick=function(){historyVisible().forEach(historySelectGroup);renderHistory()};
 document.getElementById('rhFilterSelect').onclick=function(){historyGroups().forEach(historySelectGroup);renderHistory()};
 document.getElementById('rhClear').onclick=function(){historySelected.clear();renderHistory()};
 document.getElementById('rhDelete').onclick=function(){deleteHistory(Array.from(historySelected),false)};
 document.getElementById('rhDeleteAll').onclick=function(){deleteHistory(historyRows.filter(historyEligible).map(function(c){return String(c.id)}),true)};
 document.getElementById('rhPrev').onclick=function(){historyPage--;renderHistory()};
 document.getElementById('rhNext').onclick=function(){historyPage++;renderHistory()};
 document.getElementById('rhRows').addEventListener('change',function(e){var id=e.target.getAttribute('data-rh-id');if(id){if(e.target.checked)historySelected.add(id);else historySelected.delete(id);historyCounts()}else if(e.target.hasAttribute('data-rh-select-group')){var host=e.target.getAttribute('data-rh-select-group'),group=historyGroups().find(function(g){return g[0]===host});if(group)group[1].filter(historyEligible).forEach(function(c){if(e.target.checked)historySelected.add(String(c.id));else historySelected.delete(String(c.id))});renderHistory()}});
 document.getElementById('rhRows').addEventListener('click',function(e){var b=e.target.closest('button[data-rh-delete]');if(b)deleteHistory([b.getAttribute('data-rh-delete')],false);var g=e.target.closest('button[data-rh-group]');if(g){var found=historyGroups().find(function(x){return x[0]===g.getAttribute('data-rh-group')});if(found)deleteHistory(found[1].filter(historyEligible).map(function(c){return String(c.id)}),false)}});
 renderHistory();
 }catch(e){root.textContent='Research history unavailable: '+e.message}
}
function historyStatus(c){return c.decision||c.error_code||c.status}
function historyEligible(c){return ['DONE','FAILED'].includes(c.status)&&!c.writing_since}
function historyGroups(){
 var q=document.getElementById('rhSearch').value.toLowerCase().trim(),st=document.getElementById('rhStatus').value,a=document.getElementById('rhAccess').value,p=document.getElementById('rhPub').value,m=new Map();
 historyRows.forEach(function(c){if(q&&![c.host,c.url,c.email,c.query].some(function(v){return String(v||'').toLowerCase().includes(q)}))return;if(st&&historyStatus(c)!==st)return;if(a&&(c.access_label||'public')!==a)return;if(p&&!!c.published_on!==(p==='yes'))return;var h=c.host||c.url;if(!m.has(h))m.set(h,[]);m.get(h).push(c)});return Array.from(m.entries())
}
function historyVisible(){return historyGroups().slice(historyPage*historySize,(historyPage+1)*historySize)}
function historySelectGroup(g){g[1].filter(historyEligible).forEach(function(c){historySelected.add(String(c.id))})}
function historyCounts(){var groups=historyGroups();document.querySelectorAll('#rhRows input[data-rh-select-group]').forEach(function(el){var g=groups.find(function(x){return x[0]===el.getAttribute('data-rh-select-group')}),ids=g?g[1].filter(historyEligible).map(function(c){return String(c.id)}):[],n=ids.filter(function(id){return historySelected.has(id)}).length;el.disabled=historyBusy||!ids.length;el.checked=!!ids.length&&n===ids.length;el.indeterminate=n>0&&n<ids.length});document.getElementById('rhCount').textContent=historySelected.size+' selected · '+historyRows.length+' total checks';document.getElementById('rhDelete').disabled=historyBusy||!historySelected.size;document.getElementById('rhDeleteAll').disabled=historyBusy||!historyRows.some(historyEligible)}
function renderHistory(){
 var openGroups=new Set(Array.from(document.querySelectorAll('#rhRows details[open]')).map(function(el){return el.getAttribute('data-rh-host')}));
 var groups=historyGroups(),pages=Math.max(1,Math.ceil(groups.length/historySize));historyPage=Math.max(0,Math.min(historyPage,pages-1));document.getElementById('rhPages').textContent=(historyPage+1)+' / '+pages+' · '+groups.length+' websites';document.getElementById('rhPrev').disabled=historyPage===0;document.getElementById('rhNext').disabled=historyPage>=pages-1;
 document.getElementById('rhRows').innerHTML=historyVisible().map(function(g){return '<details data-rh-host="'+esc(g[0])+'" '+(openGroups.has(g[0])?'open ':'')+'style="border-bottom:1px solid var(--line);padding:10px 0"><summary><input type="checkbox" style="width:auto;margin-right:8px" data-rh-select-group="'+esc(g[0])+'" aria-label="Select matching checks for '+esc(g[0])+'"> <strong>'+esc(g[0])+'</strong> · '+g[1].length+' checks · '+esc(String(g[1][0].created_at).slice(0,10))+'</summary><p><button type="button" class="ghost" data-rh-group="'+esc(g[0])+'">Delete matching website checks</button></p>'+g[1].map(function(c){var id=String(c.id),eligible=historyEligible(c);return '<div class="card" style="display:flex;align-items:flex-start;gap:12px;padding:12px;margin:8px 0"><input type="checkbox" style="width:auto;flex:none;margin-top:6px" aria-label="Select research" data-rh-id="'+esc(id)+'" '+(historySelected.has(id)?'checked ':'')+(eligible?'':'disabled')+'><div style="flex:1;min-width:0;overflow-wrap:anywhere"><strong>'+esc(c.query||c.url)+'</strong><br><small>'+esc(c.email)+' · '+esc(c.access_label||'public')+' · '+esc(String(c.created_at).slice(0,10))+' · '+esc(historyStatus(c))+' · '+(c.published_on?'Published '+esc(String(c.published_on).slice(0,10))+(c.reminder_due_at?' · reminder '+esc(String(c.reminder_due_at).slice(0,10)):' · no reminder'):'No publication date yet')+'</small><br><small>'+esc(c.url)+'</small><br>'+(c.result_url?'<a class="btn ghost" href="'+esc(c.result_url)+'" target="_blank" rel="noopener noreferrer">Open result</a> ':'')+'</div>'+(eligible?'<button type="button" class="ghost" style="flex:none" data-rh-delete="'+esc(id)+'">Delete</button>':'<small>Active</small>')+'</div>'}).join('')+'</details>'}).join('')||'<p>No matching research.</p>';historyCounts()
}
async function deleteHistory(ids,all){
 if(historyBusy||!ids.length)return;
 if(!confirm('Permanently delete '+ids.length+' completed/failed checks and their results? Contact records and hire requests are retained.'))return;
 if(all&&prompt('Type DELETE to confirm deletion of all eligible research')!=='DELETE')return;
 historyBusy=true;historyCounts();var msg=document.getElementById('rhMessage');
 try{var d=await post('/admin/research-history/delete',{ids:ids,confirm:'DELETE'});if(!d.success)throw Error(d.error);await load();await loadContacts();var fresh=document.getElementById('rhMessage');if(fresh)fresh.textContent='Deleted '+d.deleted+' of '+ids.length+' selected checks.'}
 catch(e){msg.textContent='Delete failed: '+e.message}finally{historyBusy=false;if(document.getElementById('rhCount'))historyCounts()}
}

document.getElementById('lf').addEventListener('submit',async function(e){e.preventDefault();var d=await post('/admin/login',{key:e.target.key.value});if(!d.success){document.getElementById('ls').textContent=d.error||'Not logged in';return}e.target.reset();document.getElementById('login').hidden=true;document.getElementById('app').hidden=false;load();loadContacts();startHirePolling()});
document.getElementById('logout').addEventListener('click',async function(){await post('/admin/logout');location.reload()});
var rfForm=document.getElementById('rf');if(rfForm)rfForm.addEventListener('submit',async function(e){e.preventDefault();var f=e.target,st=document.getElementById('rs');st.textContent='Starting…';var d=await post('/admin/run',{url:f.url.value,query:f.query.value,market:f.market.value,language:f.language.value,fresh:f.fresh.checked,ai_answers:aiStartAnswers()});if(!d.success){st.textContent=d.error;return}location.href=d.result_url});
document.getElementById('if').addEventListener('submit',async function(e){e.preventDefault();var f=e.target,st=document.getElementById('is');var d=await post('/admin/invites',{label:f.label.value,email_lock:f.email_lock.value,max_checks:Number(f.max_checks.value),days:Number(f.days.value)});if(!d.success){st.textContent=d.error;return}st.textContent='';f.reset();f.max_checks.value=3;f.days.value=7;
 document.getElementById('newlink').innerHTML='<p class="note"><strong>Copy this link now</strong> — it cannot be shown again.<br><input readonly id="lnk" value="'+esc(d.link)+'"> <button type="button" id="cp">Copy</button></p>';document.getElementById('cp').onclick=function(){var x=document.getElementById('lnk');x.select();navigator.clipboard&&navigator.clipboard.writeText(x.value);this.textContent='Copied'};load()});
document.addEventListener('click',async function(e){var b=e.target.closest('button.inviteDelete');if(!b)return;if(!confirm('Permanently delete this withdrawn invitation? Existing research is retained.'))return;b.disabled=true;try{var d=await post('/admin/invites/'+b.dataset.id+'/delete',{confirm:'DELETE'});if(!d.success)throw Error(d.error);await load()}catch(err){alert(err.message||'Delete failed');b.disabled=false}});
document.addEventListener('click',async function(e){var b=e.target.closest('button.revoke');if(!b)return;if(!confirm('Withdraw this invitation? The link stops working immediately.'))return;var d=await post('/admin/invites/'+b.dataset.id+'/revoke');if(!d.success)alert(d.error);load()});
document.getElementById('csv').addEventListener('click',async function(e){e.preventDefault();var r=await fetch(API+'/admin/leads.csv',{credentials:'same-origin'});if(!r.ok){alert('Not logged in');return}var b=await r.blob(),a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='growth-free-leads.csv';a.click()});
document.getElementById('ff').addEventListener('submit',async function(e){e.preventDefault();if(!confirm('Delete all checks and requests of this email address?'))return;var d=await post('/admin/forget',{email:e.target.email.value});document.getElementById('fs').textContent=d.success?('Deleted '+d.deleted.checks+' checks, '+d.deleted.hire_requests+' requests'):(d.error||'Failed');load()});
// Contacts per country: rank tracker or Free Growth, one country or all, tips only; delete one or the whole selection.
var CSRC='rank',CNAMES={};
function cParams(){var c=document.getElementById('cCountry').value,t=document.getElementById('cTips').checked;return 'source='+CSRC+(c?'&country='+encodeURIComponent(c):'')+(t?'&tips=1':'')}
async function loadContacts(){var st=document.getElementById('cStatus');st.textContent='Loading…';var d=await get('/admin/contacts?'+cParams());if(!d.success){st.textContent=d.error||'Not available';return}
 var sel=document.getElementById('cCountry'),cur=sel.value;sel.innerHTML='<option value="">All countries ('+d.total+')</option>'+d.countries.map(function(c){return '<option value="'+esc(c.country)+'">'+(c.country==='NONE'?'Unknown country':esc(c.country))+' — '+c.contacts+' ('+c.tips+' want tips)</option>'}).join('');sel.value=cur;
 document.getElementById('cDelAll').textContent='Delete everyone in this selection ('+d.rows.length+')';document.getElementById('cDelAll').disabled=!d.rows.length;
 document.getElementById('cRows').innerHTML=d.rows.length?'<style>#cRows td,#cRows th{padding:7px 8px;vertical-align:top}#cRows td:nth-child(2){word-break:break-all}</style><table style="width:100%;border-collapse:collapse;font-size:14px"><tr><th align="left">Country</th><th align="left">Email</th><th align="left">Tips</th><th align="left">'+(CSRC==='rank'?'Website · keywords':'Last page · search term')+'</th><th align="left">Since</th><th></th></tr>'+d.rows.map(function(r){
   return '<tr style="border-top:1px solid var(--line)"><td>'+esc(r.country||'—')+'</td><td>'+esc(r.email)+'</td><td>'+(r.tips?'yes':'no')+'</td><td><small>'+(CSRC==='rank'?esc(r.host||'')+(r.keywords&&r.keywords.length?' · '+esc(r.keywords.join(', ')):'')+(r.verified_at?'':' · not confirmed')+(r.opted_out_at?' · stopped':''):esc(r.url||'')+(r.query?' · “'+esc(r.query)+'”':'')+' · '+esc(r.checks)+' check(s)')+'</small></td><td><small>'+esc(day(r.created_at))+'</small></td><td><button type="button" class="ghost cDel" data-id="'+esc(r.id)+'" data-email="'+esc(r.email)+'">Delete</button></td></tr>'}).join('')+'</table>':'<p class="muted">No contacts in this selection.</p>';
 st.textContent=''}
document.addEventListener('click',async function(e){var t=e.target.closest('.ctab');if(t){CSRC=t.getAttribute('data-src');document.querySelectorAll('.ctab').forEach(function(b){b.setAttribute('aria-selected',String(b===t))});document.getElementById('cCountry').value='';loadContacts();return}
 var d=e.target.closest('.cDel');if(d){if(!confirm('Delete all data of '+d.getAttribute('data-email')+' in '+(CSRC==='rank'?'the rank tracker':'Free Growth')+'? This cannot be undone.'))return;var r=await post('/admin/contacts/delete',{source:CSRC,id:d.getAttribute('data-id')});document.getElementById('cStatus').textContent=r.success?'Deleted.':(r.error||'Not deleted');loadContacts()}});
document.getElementById('cCountry').addEventListener('change',loadContacts);document.getElementById('cTips').addEventListener('change',loadContacts);
document.getElementById('cDelAll').addEventListener('click',async function(){var c=document.getElementById('cCountry').value,t=document.getElementById('cTips').checked;
 var what=(CSRC==='rank'?'rank tracker':'Free Growth')+' · '+(c?(c==='NONE'?'unknown country':c):'ALL countries')+(t?' · only tips':'');
 var typed=prompt('This deletes everyone in this selection ('+what+') with all their data. It cannot be undone. Type DELETE to confirm.');if(typed!=='DELETE')return;
 var r=await post('/admin/contacts/delete-all',{source:CSRC,country:c,tips:t,confirm:'DELETE'});document.getElementById('cStatus').textContent=r.success?r.deleted+' deleted.':(r.error||'Not deleted');loadContacts()});
document.getElementById('cCsv').addEventListener('click',async function(e){e.preventDefault();var r=await fetch(API+'/admin/contacts.csv?'+cParams(),{credentials:'same-origin'});if(!r.ok){alert('Not logged in');return}var b=await r.blob(),a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='contacts.csv';document.body.appendChild(a);a.click();a.remove()});
if(${js(!!loggedIn)}){load();loadContacts();startHirePolling()}
</script>`,cfg);
}

const FAIL_TEXT={
 QUESTION_ALREADY_TREATED:'All discovered questions have already been treated for this page and market. Enter a different customer question.',
 INTERRUPTED:'The check was interrupted. Please run it again.',
 AUTOMATIC_RESEARCH_TEMPORARILY_UNAVAILABLE:'The research service is temporarily unavailable. Please try again later.',
 PAGE_IDENTITY_CHANGED:'The page changed while it was being checked. Please try again.'
};

// What the competitor pages have (owner 2026-11-08: "the point of Growth is seeing what others have that I don't"):
// every Google result, whether it could be read, and the headings of the pages that were read, each marked as on your
// page or not. Shown on every result, also when the research is blocked: an observation, not advice.
function competitorsOf(report,gaps){
 if(!report)return null;
 const sd=report.search_discovery||{},ov=report.competitor_overview||{};
 const leads=(sd.leads||[]).slice(0,10),log=new Map((sd.competitor_fetch_log||[]).map(x=>[x.url,x])),read=new Map((ov.ranking_pages||[]).map(x=>[x.url,x]));
 const own=report.page_content&&report.page_content.headings||{},ownHeadings=[...(own.h1||[]),...(own.h2||[]),...(own.h3||[])].map(String);
 const words=t=>new Set((String(t).toLowerCase().match(/[\p{L}\p{N}]{3,}/gu)||[]).filter(w=>!/^(the|and|for|with|your|you|how|what|why|are|our|van|het|een|voor|met|wat|hoe|die|dat)$/.test(w)).map(w=>w.slice(0,5)));
 const ownSets=ownHeadings.map(words);
 // The gap list decided per heading (better than words alone); otherwise compare heading words with your headings.
 const byHeading=new Map();for(const it of (gaps&&gaps.items)||[])for(const e of it.examples||[])if(e.heading)byHeading.set(String(e.heading).toLowerCase(),it.status);
 // "Not compared" (a blocked research skips the comparison) falls back to comparing the heading words with your headings.
 // The topic comparison of the same research (by meaning, owner 2026-11-19) decides first: a heading in a topic found on
 // this page is not "missing" because its words differ from yours.
 const byTopic=new Map();for(const t of ov.topics||[])for(const sec of t.sections||[])if(sec.heading)byTopic.set(String(sec.heading).toLowerCase(),t);
 const mark=h=>{const t=byTopic.get(String(h).toLowerCase());
  if(t&&t.this_page==='YES')return {status:'ON_YOUR_PAGE',basis:'TOPIC_COMPARISON',label:'On your page (topic comparison'+(t.this_page_heading?': “'+t.this_page_heading+'”':'')+')'};
  if(t&&t.this_page==='PARTLY')return {status:'PARTLY',basis:'TOPIC_COMPARISON',label:'Partly on your page (topic comparison'+(t.this_page_heading?': “'+t.this_page_heading+'”':'')+')'};
  if(t&&t.this_page==='NO')return {status:'MISSING',basis:'TOPIC_COMPARISON',label:'Not on your page (topic comparison)'};
  const st=byHeading.get(String(h).toLowerCase());if(st&&!/not compared|not matched/i.test(st))return {status:/not on your page|not found/i.test(st)?'MISSING':/partly/i.test(st)?'PARTLY':'ON_YOUR_PAGE',basis:'GAP_LIST',label:st};
  const w=words(h);if(!w.size)return {status:'NOT_COMPARED',basis:'NONE',label:'Not compared'};const best=Math.max(0,...ownSets.map(o=>[...w].filter(x=>o.has(x)).length/w.size));
  return best>=0.6?{status:'ON_YOUR_PAGE',basis:'HEADING_WORDS',label:'Similar heading on your page'}:{status:'MISSING',basis:'HEADING_WORDS',label:'Not found on your page by heading words (not compared by topic)'}};
 const host=u=>{try{return new URL(u).hostname.replace(/^www\./,'')}catch(e){return u}};
 const pages=leads.map(l=>{const f=log.get(l.url),r=read.get(l.url);
  return {position:l.serp_position||null,url:l.url,site:host(l.url),title:l.title||null,
   read:!!r,status:r?'Read':f&&f.outcome==='NOT_READABLE'?'Opened, but too little readable text':f&&f.outcome==='FETCH_FAILED'?'Could not be opened'+(f.explanation?' ('+String(f.explanation).slice(0,80)+')':''):'Not read',
   headings:r?(r.content_headings||[]).slice(0,15).map(h=>({text:String(h).slice(0,160),...mark(h)})):[]}});
 // Side by side, as in Tracker Growth: what a competitor section says next to your closest section, and what to do. A pair
 // whose heading is one of the topics in step 2 can be added to the visitor's choice from here.
 const itemOf=new Map();for(const it of (gaps&&gaps.items)||[])for(const e of it.examples||[])if(e.heading)itemOf.set(String(e.heading).toLowerCase(),String(it.id));
 const pairs=((report.practical_growth_plan&&report.practical_growth_plan.competitors&&report.practical_growth_plan.competitors.side_by_side)||[]).slice(0,8).map(x=>({
  competitor_section:String(x.competitor_section||'').slice(0,200),competitor_excerpt:String(x.competitor_excerpt||'').slice(0,700),competitor_url:x.competitor_url||null,site:x.competitor_url?host(x.competitor_url):null,
  your_section:x.tracked_page_section?String(x.tracked_page_section).slice(0,200):null,your_excerpt:x.tracked_page_excerpt?String(x.tracked_page_excerpt).slice(0,500):null,
  interpretation:x.interpretation?String(x.interpretation).slice(0,300):null,action:x.editorial_action?String(x.editorial_action).slice(0,300):null,
  item_id:itemOf.get(String(x.competitor_section||'').toLowerCase())||null})).filter(x=>x.competitor_section&&x.competitor_excerpt);
 // How much of what the ranking pages cover is already on this page (topic comparison, by meaning). one_site: the topics
 // not (fully) on the page that only one site covers, so ideas rather than must-haves.
 const tp=ov.topics||[],open=tp.filter(t=>t.this_page==='NO'||t.this_page==='PARTLY');
 const coverage=tp.length?{total:tp.length,on_page:tp.filter(t=>t.this_page==='YES').length,partly:tp.filter(t=>t.this_page==='PARTLY').length,
  missing:tp.filter(t=>t.this_page==='NO').length,one_site:open.filter(t=>new Set((t.sections||[]).map(x=>x.host||host(x.url||''))).size<2).length}:null;
 return {pages,side_by_side:pairs,missing:pages.reduce((n,p)=>n+p.headings.filter(h=>h.status==='MISSING').length,0),your_headings:ownHeadings.slice(0,20),coverage};
}

// The GRAAF ContentScore of the server itself (the same /api/scan as the Quick Scan), validated like a saved scan.
async function defaultContentScan(url){
 const r=await fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/scan',{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({url}),signal:AbortSignal.timeout(90000)});
 return require('../gsc-report/contentscore.cjs').scanResult(await r.json(),url);
}
function registerFreeGrowth(app,pool,{completeBrief=null,config=freeGrowthConfig(),engine=runFreeGrowthResearch,engineDeps={},basePath='/free-growth',apiPath='/api/free-growth',fetchImpl=global.fetch,storage=store,sendEmail=null,rankHandoff=null,ensureTrackerCaseSchema}={}){
 // Every message to a visitor in the visitor's language (owner 2026-11-12: "Spanish is Spanish"): the check's language,
 // else the language the request names, else the browser's.
 const uiLangOf=req=>formLang({query:(req.body&&req.body.lang)||(req.query&&req.query.lang),acceptLanguage:req.get&&req.get('accept-language')});
 if(typeof app.use==='function')app.use(apiPath,(req,res,next)=>{const json=res.json.bind(res);
  res.json=b=>{if(b&&b.success===false&&typeof b.error==='string')b={...b,error:translateError(b.error,res.locals.uiLang||uiLangOf(req))};return json(b)};next()});
 // A check opened from the free rank tracker carries a signed handoff for one tracked keyword (src/rank-free/handoff.cjs).
 const attachRank=async(row,ref)=>{if(rankHandoff&&ref&&row&&row.public_id)await rankHandoff.attach(row.public_id,ref).catch(()=>{})};
 if(!config.enabled)return null;
 app.get(DEFAULT_AUTHOR_IMAGE,(req,res)=>res.sendFile(path.join(__dirname,'../../public',DEFAULT_AUTHOR_IMAGE),{maxAge:'1d'}));
 const queue=[];let running=0;
 const treatedFor=async scope=>typeof storage.treatedQuestions==='function'?storage.treatedQuestions(pool,scope):[];
 const jobs=new Set();
 // No question typed: the customer question customers ask in Google for what the page offers (People also ask, related
 // searches; one Serper search). AI ideas only for approved access (cost). Nothing found: the research derives a working
 // phrase from the page, as before. The visitor sees which question was used and can run the check with another one.
 async function autoQuestion(job){
  try{
   const live=await (engineDeps.fetchLive||fetchPublicGrowthHtml)(job.url);const html=String(live&&live.html||'');
   const country=job.market&&job.market.countries&&job.market.countries[0]||null,lang=job.market&&job.market.language||((/<html\b[^>]*\blang=["']?([a-z]{2})/i.exec(html)||[])[1]||'en').toLowerCase();
   const out=await discoverCustomerQuestions({url:job.url,html,keyword:job.topic||'',gl:country?(country==='GB'?'uk':country.toLowerCase()):'us',hl:lang,location:job.market?.location||'',
    ...(engineDeps.questionFetch?{fetchImpl:engineDeps.questionFetch}:{}),model:job.approved?(engineDeps.questionModel!==undefined?engineDeps.questionModel:require('../growth-task-meaning.cjs').geminiModel()):null});
   const available=filterTreated(out,job.treated||[]);
   const best=available.questions.find(q=>q.text===available.best_question)||null;
   return {text:best?best.text:null,source:best?best.source:'NONE',label:best?best.label:null,searched_with:out.searched_with||null,excluded_treated:available.excluded_treated,
    others:available.questions.filter(q=>!best||q.text!==best.text).slice(0,6).map(q=>({text:q.text,label:q.label})),chosen_automatically:true,...(job.topic?{topic:job.topic}:{})};
  }catch(e){return {text:null,source:'UNAVAILABLE',label:null,others:[],chosen_automatically:true}}
 }
 function pump(){
  while(running<config.concurrency&&queue.length){
   const job=queue.shift();running++;
   const p=(async()=>{
    try{
     await storage.setStatus(pool,job.id,{status:'RUNNING'});
     const chosenQuestion=job.query?null:await autoQuestion(job);
     if(chosenQuestion&&!chosenQuestion.text&&chosenQuestion.excluded_treated){await storage.setStatus(pool,job.id,{status:'FAILED',error_code:'QUESTION_ALREADY_TREATED'});if(job.inviteId)await storage.refundInvite(pool,job.inviteId);if(job.weeklyId)await weeklyLimit.refund(pool,job.weeklyId).catch(()=>{});return}
     if(chosenQuestion&&chosenQuestion.text)job.query=chosenQuestion.text;
     // No customer question found for a rank tracker topic: the tracked keyword itself is researched.
     else if(job.topic){job.query=job.topic;if(chosenQuestion)chosenQuestion.text_fallback='TOPIC'}
     if(job.sitemap?.sitemapUrl){
       try{
        const fallback=await trackerSitemapFallback([{sitemap_url:job.sitemap.sitemapUrl}],job.url,[],
         u=>fetchPublicGrowthHtml(u,{limit:1024*1024,timeout:4500,redirects:1,allowSitemapXml:true}));
        job.sitemap={fileName:'Sitemap URL',urls:fallback.urls,totalFound:fallback.count,limited:fallback.limited||fallback.count>=300,
         source:'PUBLIC_SITEMAP_URL',status:fallback.fetch_status};
       }catch(e){job.sitemap={fileName:'Sitemap URL',urls:[],totalFound:0,limited:false,source:'PUBLIC_SITEMAP_URL',status:'SITEMAP_UNAVAILABLE'}}
      }
      const out=await engine({url:job.url,query:job.query,market:job.market||null,gscRows:job.gscRows||[],sitemapUrls:job.sitemap?.urls||[]},engineDeps);
     if(out.statusCode!==200||!out.report||out.report.success===false){
      await storage.setStatus(pool,job.id,{status:'FAILED',error_code:String(out.report&&out.report.code||'RESEARCH_FAILED').slice(0,80)});
      if(job.inviteId)await storage.refundInvite(pool,job.inviteId);
      if(job.weeklyId)await weeklyLimit.refund(pool,job.weeklyId).catch(()=>{});
     }else{
      // Marks which research code made this result; the cache reuses only results of the running code.
      out.report.engine_version=engineVersion();
      if(job.gscAudit)out.report.gsc_audit_evidence={source:'GSC_REPORT',report_id:job.gscAudit.gsc_report_id,
       period:job.gscAudit.period,totals:job.gscAudit.totals,page_url:job.url,query_rows:job.gscAudit.queries.length};
       if(job.sitemap)out.report.sitemap_import={status:job.sitemap.urls.length?'IMPORTED_URL_INVENTORY_ONLY':'SITEMAP_UNAVAILABLE',source:job.sitemap.source||'VISITOR_XML_UPLOAD',file_name:job.sitemap.fileName,urls_found:job.sitemap.totalFound,urls_used:job.sitemap.urls.length,limited:job.sitemap.limited,urls:job.sitemap.urls,note:'Sitemap URLs are site inventory only. No imported page was treated as read, indexed, canonical or verified.'};
      if(chosenQuestion)out.report.customer_question=chosenQuestion;
      const summary=summarizeFreeGrowth(out.report,{url:job.url,query:job.query});
      // Improve without rewriting (owner 2026-12-05): decision, incoming-link evidence and a text fingerprint; never fails the check.
      let noRewriteScan=null;
      try{summary.no_rewrite=await buildNoRewrite({target:job.url,query:summary.checked&&summary.checked.search_term||job.query,decision:summary.decision,sitemapUrls:job.sitemap?.urls||[],readHtml:engineDeps.fetchLive||fetchPublicGrowthHtml,scan:engineDeps.contentScan||defaultContentScan,
        competitorUrls:(out.report.search_discovery&&out.report.search_discovery.competitor_fetch_log||[]).filter(x=>['READ','USED','READABLE'].includes(x.outcome)).map(x=>x.url)});
       noRewriteScan=summary.no_rewrite.scan_result;delete summary.no_rewrite.scan_result}catch(e){summary.no_rewrite={status:'UNAVAILABLE'}}
      // The AI systems are asked the best real Google question for the search term, not the bare keyword (owner 2026-11-12).
      try{const loc=out.report.search_discovery&&out.report.search_discovery.search_locale||{};
       const aq=job.prewriteHandoff?{text:job.query,source:'PREWRITE_HANDOFF'}:await aiQuestionForTerm({term:job.query,gl:loc.gl||'us',hl:loc.hl||'en',general:require('../growth-customer-questions.cjs').generalPage(job.url,job.query),...(engineDeps.questionFetch?{fetchImpl:engineDeps.questionFetch}:{})});
       if(aq)out.report.ai_question=aq}catch(e){}
      if(job.approved){
       const provider=engineDeps.groundedAnswer||groundedGeminiAnswer;
       // A provider timeout or unavailable key must never turn a successful page check into FAILED.
       let auto;
       try{
        // A pasted Google answer is the evidence; the automatic one never replaces it (owner 2026-12-18: the Google AI Overview
        // answer pasted on the form, which cites the site, was overwritten by the automatic Gemini answer).
        const pasted=(await storage.listAiAnswers(pool,job.id).catch(()=>[])).some(a=>a&&a.engine==='google_aio');
        if(pasted)auto={status:'MANUAL_ANSWER_KEPT',source:'manual'};
        else auto=await provider({query:out.report.ai_question?.text||job.query||out.report?.editorial_decision_gate?.focus_query,pageUrl:job.url,fetchImpl:engineDeps.answerFetch||global.fetch});
        if(!pasted&&auto.status==='SUCCESS'&&auto.parsed?.validation_status!=='invalid'){
         await storage.saveAiAnswer(pool,{checkId:job.id,engine:auto.engine,rawText:auto.raw,parsed:auto.parsed});
        }
       }catch(e){auto={status:'PROVIDER_UNAVAILABLE'};}
       out.report.automatic_ai_answers={gemini:{status:auto.status,source:auto.source||null,model:auto.model||null},note:'Only connected providers count as checked. Gemini Google Search grounding is not a Google AI Overview. Other engines are unchecked until their own answers are provided.'};
      }
      // Owner 2026-12-18: the brief starts after DONE (the GRAAF scan runs first); until it has its key, the result page waits
      // instead of saying "could not be made", and a second start is refused.
      if(completeBrief)briefStarting.add(job.id);
      await storage.setStatus(pool,job.id,{status:'DONE',decision:summary.decision,summary,report:out.report});
      // The scan that decided "keep the text" is also the first GRAAF measurement of this check.
      if(noRewriteScan)await storage.appendContentScore(pool,{checkId:job.id,result:noRewriteScan}).catch(()=>{});
      // The complete brief starts by itself; the result page shows its progress (owner 2026-12-16).
      if(completeBrief)storage.getCheckById(pool,job.id).then(startCompleteBrief).catch(e=>console.warn('[free-growth] complete brief not started',String(e&&e.code||e&&e.message||'unknown').slice(0,80))).finally(()=>briefStarting.delete(job.id));
     }
    }catch(e){
     briefStarting.delete(job.id);
     console.warn('[free-growth] check failed',String(e&&e.code||e&&e.message||'unknown').slice(0,80));
     await storage.setStatus(pool,job.id,{status:'FAILED',error_code:'RESEARCH_FAILED'}).catch(()=>{});
     if(job.inviteId)await storage.refundInvite(pool,job.inviteId).catch(()=>{});
     if(job.weeklyId)await weeklyLimit.refund(pool,job.weeklyId).catch(()=>{});
    }finally{running--;pump()}
   })();
   jobs.add(p);p.finally(()=>jobs.delete(p));
  }
 }
 const resultUrl=row=>`${basePath}/r/${encodeURIComponent(row.public_id)}?k=${encodeURIComponent(row.access_key)}${row.ui_lang&&row.ui_lang!=='en'?'&lang='+row.ui_lang:''}`;

 app.get(basePath,async(req,res,next)=>{
  if(!(req.query&&req.query.invite))return next();
  // Personal invitation: works on any domain, limited to its own number of checks and validity.
  try{
   await storage.ensureTables(pool);
   const inv=await storage.getInvite(pool,req.query.invite),status=store.inviteStatus(inv);
   res.set('Cache-Control','no-store').set('Referrer-Policy','no-referrer').set('Content-Security-Policy',"frame-ancestors 'none'");
   if(status!=='ACTIVE')return res.status(403).type('html').send(inviteClosed(config,status));
   res.type('html').send(formPage({...config,htmlLang:langFor(req)},apiPath,basePath,'',{token:String(req.query.invite),label:'',
    left:inv.max_checks-inv.used_checks,max:inv.max_checks,expires:fmtDay(inv.expires_at),email_hint:maskEmail(inv.email_lock)},undefined,langFor(req),...await formEvidence(req,{inviteId:inv.id,invite:String(req.query.invite)})));
  }catch(e){console.error('[free-growth] invite page failed',e.message);res.status(503).type('text').send('Temporarily unavailable')}
 });
 // The form's language: ?lang=, the rank tracker account's language, the browser's, else English.
 // The latest finished result for the page in ?url=: the owner's (any check) or this invitation's.
 async function existingFor(req,{owner=false,inviteId=null,audit=null}={}){
  const u=req.query&&req.query.url;if(!u||(!owner&&inviteId==null))return null;
  const page=validatePublicUrl(u);if(page.error)return null;
  try{
   let r;
   if(req.query?.gsc_audit){
    if(!audit?.upload.gsc_report_id)return null;
    [r]=await require('./contentscore.cjs').relatedChecks(pool,[page.url],{owner,reportId:audit.upload.gsc_report_id,invite:audit.relatedInvite});
   }else if(typeof storage.latestDoneFor==='function')r=await storage.latestDoneFor(pool,{url:page.url,owner,inviteId});
   return r?{url:basePath+'/r/'+encodeURIComponent(r.public_id)+'?k='+encodeURIComponent(r.access_key),finished_at:r.finished_at,published_on:r.published_on}:null;
  }catch(e){return null}
 }
 async function auditFor(req,{owner=false,invite=null}={}){const token=safeToken(req.query?.gsc_audit),pageUrl=String(req.query?.url||'');if(!token||!pageUrl)return null;try{const a=await require('./gsc-audit-handoff.cjs').loadAuditUpload(pool,{token,url:pageUrl,owner,invite});return a?{...a,token,pageUrl}:null}catch(e){return null}}
 async function formEvidence(req,scope){const audit=await auditFor(req,scope);return [await existingFor(req,{...scope,audit}),audit]}
 const langFor=(req,account=null)=>formLang({query:req.query&&req.query.lang,account,acceptLanguage:req.get&&req.get('accept-language')});
 app.get(basePath,async(req,res)=>{
  // An unapproved public key must not look like a usable check when approval-only mode is enabled.
  // A valid handoff from the free rank tracker opens the form, also when approval is required or the domain has no key.
  if(rankHandoff&&req.query&&req.query.rt&&!sessionValid(req)){
   const rk=await rankHandoff.read(String(req.query.rt)).catch(()=>null);
   if(rk){const e=require('../rank-free/handoff.cjs').handoffEntry(config);res.set('Content-Security-Policy',"frame-ancestors 'none'");
    return res.set('Cache-Control','private, no-store').set('Referrer-Policy','no-referrer').type('html').send(formPage({...config,...e,htmlLang:langFor(req,rk.account)},apiPath,basePath,'',null,{available:!!config.adminKey,signedIn:false},langFor(req,rk.account)))}
  }
  if(config.approvalRequired&&!sessionValid(req))return res.redirect(302,'https://contentscale.site/');
  const entry=findKey(config,req.query&&req.query.key,req);
  // The owner (signed in) always gets the form, also on a domain without an access key (the admin page links here).
  if(!entry&&sessionValid(req))return res.set('Cache-Control','private, no-store').set('Content-Security-Policy',"frame-ancestors 'none'").type('html').send(formPage({...config,htmlLang:langFor(req)},apiPath,basePath,'',null,{available:!!config.adminKey,signedIn:true},langFor(req),...await formEvidence(req,{owner:true})));
  if(!entry)return res.status(403).set('Cache-Control','no-store').set('Content-Security-Policy',"frame-ancestors 'none'").type('html').send(notActivated(config));
  // Where it may be embedded is decided by the key: only its listed sites (or anywhere if none are listed).
  res.set('Content-Security-Policy','frame-ancestors '+(entry.origins.length?"'self' "+entry.origins.join(' '):'*'));
  const indexable=!sessionValid(req)&&Object.keys(req.query||{}).every(key=>key==='lang');
  res.set('Cache-Control','private, no-store').set('Referrer-Policy','no-referrer').type('html').send(formPage({...config,...entry,htmlLang:langFor(req),indexable},apiPath,basePath,req.query&&req.query.key?entry.key:'',null,{available:!!config.adminKey,signedIn:sessionValid(req)},langFor(req),...await formEvidence(req,{owner:sessionValid(req)})));
 });
 app.get(basePath+'/r/:id',(req,res)=>{
  const explicitLang=FORM_LANGS.includes(req.query.lang);
  return res.set('Cache-Control','no-store').set('Referrer-Policy','no-referrer').type('html')
   .set('Content-Security-Policy','frame-ancestors '+(()=>{const o=[...new Set((config.accessKeys||[]).flatMap(k=>k.origins))];return (config.accessKeys||[]).some(k=>!k.origins.length)?'*':"'self' "+o.join(' ')})())
   .send(resultPage({...config,completeBrief:!!completeBrief,wordPressPreviewOwner:sessionValid(req)},apiPath,basePath,safeToken(req.params.id),safeToken(req.query.k),formLang({query:req.query.lang}),explicitLang));
 });

 // Customer questions for a page (form helper): one Google search through Serper and one AI call. Only with an active
 // access key (or the owner), and at most 10 per hour per visitor, so the free form cannot be used as a search API.
 const cqHits=new Map();
 app.post(apiPath+'/customer-questions',async(req,res)=>{
  const b=req.body||{};
  const owner=sessionValid(req)&&req.get&&req.get('x-requested-with')==='growth-free-admin';
  let invitation=null;
  await storage.ensureTables(pool);
  if(!owner){
    invitation=b.invite?await storage.getInvite(pool,b.invite):null;
    if(store.inviteStatus(invitation)!=='ACTIVE')return res.status(403).json({success:false,error:'An approved invitation is required for customer question discovery.'});
   }
  const ip=store.hashIp(req.ip,config.ipSalt),now=Date.now(),h=(cqHits.get(ip)||[]).filter(t=>now-t<3600000);
  if(!owner&&h.length>=10)return res.status(429).json({success:false,error:'Enough suggestions for now; try again in an hour or enter the search term yourself.'});
  h.push(now);cqHits.set(ip,h);if(cqHits.size>5000)cqHits.clear();
  // Customer questions come from Google for the keyword (owner 2026-11-10: "het moet de keyword zijn"). The page only
  // helps to understand what it offers: with a keyword and no (readable) page the questions are still found.
  const kw=clean(b.query,300),hasUrl=!!String(b.url||'').trim(),v=hasUrl?validatePublicUrl(b.url):{error:'NO_URL'};
  if(v.error&&!kw)return res.status(400).json({success:false,error:hasUrl?v.error:'Enter a keyword (search term) or the page address first.'});
  const entries=String(b.market||'').split(/[,;]+/).map(x=>x.trim()).filter(Boolean),country=validCountries(entries)[0]||null,lang=String(b.language||'').trim()?validLanguage(b.language):null;
  const loc=readSearchLocation(b.search_location,validCountries(entries));
  if(loc&&loc.error)return res.status(400).json({success:false,error:locationError(loc)});
  const location=loc?loc.location:'';
  let html='';if(!v.error){try{html=String((await (engineDeps.fetchLive||fetchPublicGrowthHtml)(v.url))?.html||'')}catch(e){if(!kw)return res.status(503).json({success:false,error:'Your page could not be read publicly. Enter the search term yourself.'})}}
  const pageLang=((/<html\b[^>]*\blang=["']?([a-z]{2})/i.exec(html)||[])[1]||'').toLowerCase();
  const out=await discoverCustomerQuestions({url:v.error?'':v.url,html,keyword:kw,gl:country?(country==='GB'?'uk':country.toLowerCase()):'us',hl:lang||pageLang||'en',location,
   ...(engineDeps.questionFetch?{fetchImpl:engineDeps.questionFetch}:{}),model:engineDeps.questionModel!==undefined?engineDeps.questionModel:require('../growth-task-meaning.cjs').geminiModel()});
  const market=readMarket(b,res);if(market===undefined)return;
  const treated=v.error?[]:await treatedFor({url:v.url,market,owner,inviteId:invitation?.id||null});
  res.set('Cache-Control','no-store').json({success:true,...filterTreated(out,treated)});
 });
 app.post(apiPath+'/checks',async(req,res)=>{
  try{
   const b=req.body||{};
   if(b.invite)return await startInviteCheck(req,res,b);
   // The owner, signed in with the admin key on this browser: no daily limits, AI writing as for the owner's checks.
   // Cookie-based, so it needs the custom header another website cannot send (CSRF), as every owner action.
   if(sessionValid(req)&&req.get&&req.get('x-requested-with')==='growth-free-admin'){
    const input=readInput(b,res);if(!input)return;
    await storage.ensureTables(pool);
    if (b.prewrite_ref) {
     const prewrite = require('../free-prewrite.cjs');
     const handoff = await prewrite.resolveOwnerGrowthHandoff(pool,b.prewrite_ref,input.url,input.query);
     if (handoff) {
      const market = String(handoff.market || '').toUpperCase().replace(/^UK$/,'GB');
      if ((market && (input.market?.countries || []).join(',') !== market) ||
          (handoff.language && input.market?.language !== handoff.language)) {
       return res.status(409).json({success:false,error:'Use the country and language from the original Pre-Write research.'});
      }
      input.prewriteBriefId = handoff.id;
      input.prewriteBaseline = handoff.answers;
     } else {
      input.prewriteBriefId = await prewrite.resolveGrowthSource(pool,b.prewrite_ref,input.url,input.query);
      if (!input.prewriteBriefId) return res.status(409).json({success:false,error:'The Pre-Write Brief does not match this published page and question.'});
      // The Pre-Write AI answers come along when none were pasted here (owner 2026-12-20).
      if (!input.aiAnswers.length) input.aiAnswers = await prewrite.growthSourceAnswers(pool,b.prewrite_ref,input.url,input.query).catch(()=>[]);
     }
    }
    return await start(res,input,{accessLabel:'admin',marketingConsent:tipsOf(b),fresh:b.fresh===true});
   }
   // From the free rank tracker with a valid handoff: access of its own (also when approval is required), own weekly limit.
   if(rankHandoff&&b.rank_ref){const rk=await rankHandoff.read(b.rank_ref).catch(()=>null);if(rk)return await startRankCheck(req,res,b,rk)}
   if(config.approvalRequired)return res.status(403).json({success:false,error:'Personal approval is required. Request access at https://contentscale.site/.'});
   const entry=findKey(config,b.key,req);
   if(!entry)return res.status(403).json({success:false,error:'This free check is not activated here'});
   const origin=req.get&&req.get('origin');
   if(origin&&entry.origins.length&&origin!==`${req.protocol}://${req.get('host')}`&&!entry.origins.includes(origin))
    return res.status(403).json({success:false,error:'This free check is not activated on this website'});
   const em=readEmails(String(b.email||'').slice(0,1100));if(em.error)return res.status(400).json({success:false,error:em.error});
   const email=em.email;
   if(b.consent!==true)return res.status(400).json({success:false,error:'Please accept the storage notice'});
   const v=validatePublicUrl(b.url);if(v.error)return res.status(400).json({success:false,error:v.error});
   // Empty: the check finds the customer question itself in Google (see autoQuestion); a typed question wins.
   const query=clean(b.query,300),topic=query?'':clean(b.topic,120);
   const market=readMarket(b,res);if(market===undefined)return;
   const aiAnswers=readAiAnswers(b,res);if(aiAnswers===undefined)return;
   const gsc=readGscFile(b,v.url,res);if(gsc===undefined)return;
   const sitemap=readSitemapFile(b,v.url,res);if(sitemap===undefined)return;
   await storage.ensureTables(pool);
   const ipHash=store.hashIp(req.ip,config.ipSalt);
   let prewriteBriefId=null;
   if(b.prewrite_ref){
    prewriteBriefId=await require('../free-prewrite.cjs').resolveGrowthSource(pool,b.prewrite_ref,v.url,query);
    if(!prewriteBriefId)return res.status(409).json({success:false,error:'The Pre-Write Brief does not match this exact page and question.'});
    // The Pre-Write AI answers come along when none were pasted here (owner 2026-12-20).
    if(!aiAnswers.length)aiAnswers.push(...await require('../free-prewrite.cjs').growthSourceAnswers(pool,b.prewrite_ref,v.url,query).catch(()=>[]));
   }
   const cacheEligible=!gsc&&!sitemap&&!topic&&!aiAnswers.length&&!prewriteBriefId;
   const cached=cacheEligible?await storage.recentResult(pool,{url:v.url,query,market,engineVersion:engineVersion(),accessLabel:entry.label}):null;
   if(!cached){
    const u=await storage.usage(pool,{email,ipHash,accessLabel:entry.label});
    if(u.by_email>=entry.perEmail||u.by_ip>=config.perIp)
     return res.status(429).json({success:false,error:`The free limit is ${entry.perEmail} checks per day. Try again tomorrow, or ask for the paid service.`});
    if(u.by_key>=entry.daily||u.total>=config.daily)return res.status(429).json({success:false,error:'Today\'s free checks are used up. Please try again tomorrow.'});
   }
   // One free check per person per week (e-mail, browser or IP). A result reused from the cache costs nothing and is free.
   let weekly=null;
   if(!cached&&pool&&config.perWeek>0){
    weekly=await weeklyLimit.reserve(pool,{tool:'FREE_GROWTH',id:weeklyLimit.identity(req,res,{email}),limit:config.perWeek});
    if(!weekly.ok)return res.status(429).json({success:false,code:'WEEKLY_LIMIT',retry_at:weekly.retry_at,
     error:weeklyLimit.limitMessage('FREE_GROWTH',weekly.limit,weekly.retry_at,uiLangOf(req),{who:String(entry.authorName||entry.brand||config.brand).split(/\s+/)[0],contactUrl:entry.contactUrl||config.contactUrl})});
   }
   let row;
   try{row=await storage.createCheck(pool,{email,emails:em.emails,ipHash,url:v.url,host:v.host,query,marketingConsent:tipsOf(b),cached,cacheEligible,accessLabel:entry.label,market,prewriteBriefId,uiLang:FORM_LANGS.includes(String(b.lang||''))?String(b.lang):null,gscDeclined:b.no_gsc===true&&!(b.gsc_file&&b.gsc_file.content_base64)});}
   catch(e){if(weekly)await weeklyLimit.refund(pool,weekly.usage_id).catch(()=>{});throw e}
   if(weekly)await weeklyLimit.attach(pool,weekly.usage_id,'growth:'+row.id).catch(()=>{});
   await saveStartAnswers(row,v.url,aiAnswers);
   if(gsc)await storage.saveGscUpload(pool,{checkId:row.id,fileName:gsc.fileName,upload:gsc.upload});
   await attachRank(row,b.rank_ref);
   if(!cached){queue.push({id:row.id,url:v.url,query,topic,market,sitemap,gscRows:gscRowsOf(gsc,v.url),weeklyId:weekly&&weekly.usage_id});pump()}
   res.status(202).json({success:true,id:row.public_id,key:row.access_key,status:row.status,result_url:resultUrl(row)});
  }catch(e){console.error('[free-growth] start failed',e.message);res.status(503).json({success:false,error:'The free check is temporarily unavailable'})}
 });

 // Target market(s) and language, as in the Tracker and the Pre-Write brief (optional; empty = derived from the page).
 function readMarket(b,res){
  const entries=String(b.market||'').split(/[,;]+/).map(x=>x.trim()).filter(Boolean);
  const countries=validCountries(entries),language=String(b.language||'').trim()?validLanguage(b.language):null;
  if(entries.length&&countries.length<entries.length){res.status(400).json({success:false,error:'Choose the market from the list, for example nl — Netherlands (several separated by commas).'});return undefined}
  if(String(b.language||'').trim()&&!language){res.status(400).json({success:false,error:'Choose the language from the list, for example Dutch.'});return undefined}
  // A city or region in the first target market, in any country (owner 2026-11-21); a US state as before.
  const loc=readSearchLocation(b.search_location,countries);
  if(loc&&loc.error){res.status(400).json({success:false,error:locationError(loc)});return undefined}
  const location=loc?loc.location:null;
  const selected=location&&countries.length===0?[loc.country]:countries;
  return selected.length||language||location?{countries:selected,language,...(location?{location,location_source:'VISITOR_SELECTED'}:{})}:null;
 }
 // AI answers pasted before the start: at most one per AI system, checked like a paste on the result page.
 function readAiAnswers(b,res){
  const list=Array.isArray(b.ai_answers)?b.ai_answers.filter(x=>x&&String(x.text||'').trim()):[];
  const seen=new Set();
  for(const x of list){
   const engine=String(x.engine||''),text=String(x.text);
   if(!ai.ENGINE_IDS.has(engine)||seen.has(engine)){res.status(400).json({success:false,error:'Paste each AI answer at the AI system you used (one answer per system).'});return undefined}
   seen.add(engine);
   const label=(ai.ENGINES.find(e=>e.id===engine)||{}).label;
   if(text.length>ai.MAX_PASTE){res.status(413).json({success:false,error:label+': this answer is too long; paste only the answer and its sources'});return undefined}
   {const v=ai.validateGrowthAnswer(ai.parseAiAnswer(text,{}).answer,clean(b.query,300));if(v.status==='invalid'){res.status(400).json({success:false,error:label+': '+v.message});return undefined}}
   if(ai.otherPrompt(text)){res.status(400).json({success:false,error:label+': this is an answer to the company quick-scan prompt (company profile or QUESTION 1–4), not to the prompt for this search term. Copy the prompt shown here and paste that answer.'});return undefined}
  }
  if(list.length&&!clean(b.query,300)){res.status(400).json({success:false,error:'Enter the customer question first: your pasted AI answers are checked against it.'});return undefined}
  return list.map(x=>({engine:String(x.engine),text:String(x.text)}));
 }
 // An answer whose exact text was saved for another customer question is an answer to that question, not to this one.
 const otherQuestionMessage=(label,other,query)=>label+': This answer is about another question. It was saved for “'+other+'”, not for “'+query+'”. Ask the AI system the prompt shown for this search term and paste that answer.';
 async function otherQueryOf(checkId,text,query,{owner=false,inviteId=null}={}){
  if((!owner&&inviteId==null)||!query||typeof storage.answerUsedForOtherQuery!=='function')return null;
  try{return await storage.answerUsedForOtherQuery(pool,{checkId,rawText:text,query,owner,inviteId})}catch{return null}
 }
 async function refuseReusedAnswers(list,query,res,scope){
  for(const x of list||[]){const other=await otherQueryOf(0,x.text,query,scope);
   if(other){res.status(400).json({success:false,error:otherQuestionMessage((ai.ENGINES.find(e=>e.id===x.engine)||{}).label||x.engine,other,query)});return true}}
  return false;
 }
 async function saveStartAnswers(row,url,answers){
  for(const x of answers||[])await storage.saveAiAnswer(pool,{checkId:row.id,engine:x.engine,rawText:x.text,parsed:ai.parseAiAnswer(x.text,{pageUrl:url})});
 }
 // Shared input checks for every way of starting a check.
 // Optional Search Console export ({name, content_base64}). null: none; undefined: refused (response sent).
 function readGscFile(b,url,res){
  const f=b&&b.gsc_file;if(!f||!f.content_base64)return null;
  if(String(f.content_base64).length>Math.ceil(gscExport.MAX_BYTES*4/3)+16){res.status(413).json({success:false,error:'The Search Console file is larger than 3 MB. Export only this page.'});return undefined}
  const upload=gscExport.readGscExport({fileName:clean(f.name,200),content:Buffer.from(String(f.content_base64),'base64'),pageUrl:url});
  if(upload.status==='INVALID'){res.status(400).json({success:false,error:'Search Console file: '+upload.message});return undefined}
  return {fileName:clean(f.name,200),upload};
 }
 function readSitemapFile(b,url,res){
   try{
    if(b&&b.sitemap_file&&b.sitemap_file.content_base64)return importSitemap(b.sitemap_file,url);
    const raw=String(b&&b.sitemap_url||'').trim();if(!raw)return null;
    const target=new URL(raw),page=new URL(url);
    if(target.protocol!=='https:'||target.hostname.toLowerCase()!==page.hostname.toLowerCase()||target.username||target.password||target.port&&target.port!=='443'||raw.length>500)throw Error('SITEMAP_URL_MUST_BE_PUBLIC_HTTPS_ON_SAME_HOST');
    return {fileName:'Sitemap URL',sitemapUrl:target.href,urls:[],totalFound:0,limited:false};
   }catch(e){res.status(400).json({success:false,error:'Sitemap import: '+String(e.message||'INVALID_SITEMAP')});return undefined}
  }
  const gscRowsOf=(gsc,url)=>gsc?gscExport.engineRows(gsc.upload,{pageUrl:url}):[];
 // The visitor's Search Console uploads for this check: the latest one is shown; all are kept for the 28-day comparison.
 async function gscFor(row){
  let list=[];try{list=await storage.listGscUploads(pool,row.id)}catch(e){console.warn('[free-growth] GSC uploads unavailable',String(e&&e.code||'unknown'))}
  // Numbers a GSC report already holds for this page come first; a real upload for the same side wins.
  let fromReports=[];if(row.status==='DONE'||row.published_on||(row.publication_history||[]).length){try{fromReports=await require('./gsc-report-numbers.cjs').reportUploadsFor(pool,{url:row.url,checkId:row.id,inviteId:row.invite_id||null})}catch(e){}}
  const auditLatest=fromReports.reduce((latest,period)=>!latest||period.period_end>=latest.period_end?period:latest,null);
  const term=searchTermOf(row),comparison=reminders.compareUploads([...fromReports,...list],row.published_on||null,term);
  const historical_comparisons=reminders.compareHistory(row.publication_history,[...fromReports,...list],term,row.published_on||null);
  if(!list.length)return {uploads:0,latest:null,audit_latest:auditLatest,comparison,historical_comparisons};
  const last=list[list.length-1];
  return {audit_latest:auditLatest,difference:require('./gsc-audit-handoff.cjs').auditDifference(list),uploads:list.length,latest:{status:last.status,source:last.basis==='GSC_AUDIT_EXACT_PAGE'?'GSC_REPORT':'UPLOAD',message:last.basis==='GSC_AUDIT_EXACT_PAGE'?'Page totals from your GSC Audit. Only directly linked search terms are used as query evidence.':gscExport.MESSAGES[last.status]||'',file_name:last.file_name,uploaded_at:last.created_at,
   period:last.period_start?{start:last.period_start,end:last.period_end}:null,totals:last.totals,top_queries:(last.queries||[]).slice(0,10),
   search_term:term||null,search_term_row:gscExport.termInExport({queries:last.queries||[]},term),used_in_research:last.status==='VERIFIED_FOR_PAGE'&&(last.basis!=='GSC_AUDIT_EXACT_PAGE'||(last.queries||[]).length>0)&&!row.cached_from&&!!row.finished_at&&new Date(last.created_at).getTime()<=new Date(row.finished_at).getTime()},
   history:list.map(x=>({status:x.status,uploaded_at:x.created_at,period:x.period_start?{start:x.period_start,end:x.period_end}:null,totals:x.totals})),comparison,historical_comparisons};
 }
 function readInput(b,res){
  const em=readEmails(String(b.email||'').slice(0,1100));
  if(em.error){res.status(400).json({success:false,error:em.error});return null}
  const email=em.email;
  if(b.consent!==true){res.status(400).json({success:false,error:'Please accept the storage notice'});return null}
  const v=validatePublicUrl(b.url);if(v.error){res.status(400).json({success:false,error:v.error});return null}
  const market=readMarket(b,res);if(market===undefined)return null;
  const aiAnswers=readAiAnswers(b,res);if(aiAnswers===undefined)return null;
  const gsc=readGscFile(b,v.url,res);if(gsc===undefined)return null;
   const sitemap=readSitemapFile(b,v.url,res);if(sitemap===undefined)return null;
  const query=clean(b.query,300);
  return {auditToken:safeToken(b.gsc_audit),email,emails:em.emails,url:v.url,host:v.host,query,topic:query?'':clean(b.topic,120),rankRef:String(b.rank_ref||'').slice(0,420),market,aiAnswers,gsc,gscDeclined:b.no_gsc===true&&!gsc,sitemap,uiLang:FORM_LANGS.includes(String(b.lang||''))?String(b.lang):null};
 }
 async function start(res,input,{ipHash=null,marketingConsent=false,accessLabel,inviteId=null,beforeRun=null,fresh=false,inviteToken=null}){
  if(await refuseReusedAnswers(input.aiAnswers,input.query,res,{owner:accessLabel==='admin',inviteId}))return;
  if(input.auditToken&&!input.gsc){const a=await require('./gsc-audit-handoff.cjs').loadAuditUpload(pool,{token:input.auditToken,url:input.url,owner:accessLabel==='admin',invite:inviteToken});if(!a)return res.status(409).json({success:false,error:'The GSC Audit data is unavailable for this exact page. Reopen the audit or upload the page export.'});input.gsc=a;input.gscDeclined=false;}
  // fresh: admin only, researches again even when a stored result exists.
  // A verified Search Console export changes the research, so a stored result without it is not reused.
  const treated=await treatedFor({url:input.url,market:input.market,owner:accessLabel==='admin',inviteId});
  if(input.query&&treated.some(q=>questionKey(q)===questionKey(input.query)))return res.status(409).json({success:false,code:'QUESTION_ALREADY_TREATED',error:'This question has already been published for this page and market. Choose a different customer question.'});
  const cacheEligible=!input.gsc&&!input.sitemap&&!input.topic&&!input.aiAnswers.length&&!input.prewriteBriefId&&!input.rankRef&&(Boolean(input.query)||!treated.length);
  const cached=!fresh&&cacheEligible?await storage.recentResult(pool,{url:input.url,query:input.query,market:input.market,engineVersion:engineVersion(),accessLabel,inviteId}):null;
  // A cached result costs nothing, so it never uses up an invitation.
  if(!cached&&beforeRun&&!(await beforeRun()))return;
  const create = db => storage.createCheck(db,{email:input.email,emails:input.emails,ipHash,url:input.url,host:input.host,query:input.query,marketingConsent,cached,cacheEligible,accessLabel,inviteId,market:input.market,uiLang:input.uiLang||null,gscDeclined:!!input.gscDeclined,prewriteBriefId:input.prewriteBriefId});
  let row;
  if (input.prewriteBaseline?.length) {
   const db = await pool.connect();
   try {
    await db.query('BEGIN');
    row = await create(db);
    for (const item of input.prewriteBaseline) {
     await storage.saveAiAnswer(db,{checkId:row.id,engine:item.engine,rawText:item.text,parsed:item.parsed,recordedAt:item.recordedAt});
    }
    await db.query('COMMIT');
   } catch (error) {
    await db.query('ROLLBACK').catch(()=>{});
    throw error;
   } finally { db.release(); }
  } else row = await create(pool);
  await saveStartAnswers(row,input.url,input.aiAnswers);
  if(input.gsc)await storage.saveGscUpload(pool,{checkId:row.id,fileName:input.gsc.fileName,upload:input.gsc.upload});
  await attachRank(row,input.rankRef);
  if(!cached){queue.push({id:row.id,url:input.url,query:input.query,topic:input.topic,market:input.market,inviteId,approved:accessLabel==='admin'||!!inviteId,prewriteHandoff:input.prewriteBaseline!==undefined,treated,gscAudit:input.gsc?.upload?.source==='GSC_REPORT'?input.gsc.upload:null,gscRows:gscRowsOf(input.gsc,input.url),sitemap:input.sitemap});pump()}
  res.status(202).json({success:true,id:row.public_id,key:row.access_key,status:row.status,result_url:resultUrl(row)});
 }
 // A check started from the free rank tracker: the tracker account is the access. The e-mail address of the tracker
 // account must be among the addresses (the result and the reminder go to it); its own weekly limit and the daily total.
 async function startRankCheck(req,res,b,rk){
  const input=readInput(b,res);if(!input)return;
  if(!input.emails.includes(String(rk.account.email).toLowerCase()))return res.status(403).json({success:false,error:'Use the e-mail address of your rank tracker ('+maskEmail(rk.account.email)+').'});
  // A signed handoff belongs to the confirmed site's host and tracked keyword, not just the email.
  // Reject other websites before creating an expensive check or linking publication to this keyword.
  if(!require('../rank-free/handoff.cjs').sameTrackedSite(input.host,rk.project.host))
   return res.status(403).json({success:false,error:'This Rank Tracker link belongs to '+String(rk.project.host)+'. Choose a page on that website to continue.'});
  if(String(b.topic||'').trim()&&String(b.topic||'').trim().toLowerCase()!==String(rk.keyword||'').trim().toLowerCase())
   return res.status(409).json({success:false,error:'This Rank Tracker link belongs to the keyword “'+String(rk.keyword)+'”. Open the matching keyword in your tracker.'});
  await storage.ensureTables(pool);
  const a=await rankHandoff.allowance(rk);
  if(!a.ok)return res.status(429).json({success:false,error:'You used the '+a.limit+' free Growth checks from your rank tracker for this week. Try again in a few days.'});
  const ipHash=store.hashIp(req.ip,config.ipSalt),u=await storage.usage(pool,{email:input.email,ipHash,accessLabel:'rank-tracker'});
  if(u.total>=config.daily)return res.status(429).json({success:false,error:'Today\'s free checks are used up. Please try again tomorrow.'});
  // Tips: the choice made at the rank tracker sign-up (the form does not ask again).
  return start(res,{...input,rankRef:String(b.rank_ref)},{ipHash,marketingConsent:!!(rk.account&&rk.account.marketing_consent),accessLabel:'rank-tracker'});
 }
 async function startInviteCheck(req,res,b){
  const input=readInput(b,res);if(!input)return;
  await storage.ensureTables(pool);
  const inv=await storage.getInvite(pool,b.invite),status=store.inviteStatus(inv);
  if(status!=='ACTIVE')return res.status(403).json({success:false,error:INVITE_TEXT[status]});
  if(inv.email_lock&&!input.emails.includes(inv.email_lock))
   return res.status(403).json({success:false,error:'This invitation only works with the email address it was sent to'});
  await start(res,input,{ipHash:store.hashIp(req.ip,config.ipSalt),marketingConsent:tipsOf(b),
   accessLabel:'invite: '+inv.label,inviteId:inv.id,inviteToken:String(b.invite),
   beforeRun:async()=>{if(await storage.consumeInvite(pool,inv.id))return true;res.status(403).json({success:false,error:INVITE_TEXT.USED_UP});return false}});
 }

 async function load(req,res){
  res.set('Cache-Control','no-store');
  try{
   await storage.ensureTables(pool);
   const row=await storage.getCheck(pool,req.params.id,req.query.k);
   if(!row){res.status(404).json({success:false,error:'Result not found'});return null}
   if(row.ui_lang)res.locals.uiLang=row.ui_lang;
   return row;
  }catch(e){console.error('[free-growth] load failed',e.message);res.status(503).json({success:false,error:'Temporarily unavailable'});return null}
 }
 // Search term the AI prompt must use: the one entered, or the one the research derived.
 const searchTermOf=row=>String(row.query||row.summary&&row.summary.checked&&row.summary.checked.search_term||'').trim();
 // The question asked to the AI systems for that search term (Google's own question), or null: the term itself is asked.
 const aiQuestionOf=row=>row.report&&row.report.ai_question&&row.report.ai_question.text?row.report.ai_question:null;
 const googleUrlsOf=row=>((row.report&&row.report.search_discovery&&row.report.search_discovery.leads)||[]).map(l=>l&&l.url).filter(Boolean);
 // AI gap per check: the cited pages are read once per set of cited URLs.
 const aiGapFor0=aiGap.createAiGapCache({engines:ai.ENGINES,fetchHtml:engineDeps.fetchAiCited||engineDeps.fetchLive||fetchPublicGrowthHtml,
  model:()=>engineDeps.aiGapModel!==undefined?engineDeps.aiGapModel:require('../growth-task-meaning.cjs').geminiModel()});
 // Price question: the own page that already states the price (best-own-page.cjs), read once per check.
 const bestOwnFor0=require('./best-own-page.cjs').createBestOwnPageCache({fetchHtml:engineDeps.fetchLive||fetchPublicGrowthHtml});
 const bestOwnFor=row=>row.status==='DONE'?bestOwnFor0({key:'free:'+row.id,pageUrl:row.url,query:searchTermOf(row)}).catch(()=>null):Promise.resolve(null);
 const aiGapFor=(row,answers,{wait=false}={})=>aiGapFor0({key:'free:'+row.id,answers,pageUrl:row.url,query:searchTermOf(row),wait});
 // Step 2 topics an AI-gap topic matches, so it can be added to the visitor's choice.
 function withStepTwo(gap,gaps){
  if(!gap||!(gap.missing_topics||[]).length)return gap;
  const w=t=>new Set((String(t).toLowerCase().match(/[\p{L}\p{N}]{3,}/gu)||[]).map(x=>x.slice(0,5)));
  const items=((gaps&&gaps.items)||[]).map(it=>({id:String(it.id),sets:[it.title,...(it.examples||[]).map(e=>e.heading)].filter(Boolean).map(w)}));
  return {...gap,missing_topics:gap.missing_topics.map(t=>{const tw=w(t.topic);if(!tw.size)return t;
   const hit=items.find(it=>it.sets.some(s=>[...tw].filter(x=>s.has(x)).length/tw.size>=0.6));return hit?{...t,item_id:hit.id}:t})};
 }
 async function aiFor(row,{waitGap=false}={}){
  // The AI check needs only the search term: with an entered term it is available at once, before the Google part.
  const term=searchTermOf(row);
  if(row.status==='FAILED'||!term)return null;
  let answers=[];
  try{answers=await storage.listAiAnswers(pool,row.id)}catch(e){console.warn('[free-growth] AI answers unavailable',String(e&&e.code||'unknown'))}
  const current = answers.filter(item=>!item.parsed?.prewrite_baseline);
  const aq=aiQuestionOf(row);
  const summary=ai.summarizeAiAnswers(current,{pageUrl:row.url,googleUrls:googleUrlsOf(row),query:term,question:aq&&aq.text});
  const gap=summary.verifiable>0?withStepTwo(await aiGapFor(row,current,{wait:waitGap}),row.summary&&row.summary.gaps):null;
  return {search_term:term,ai_question:aq,prompt:ai.growthVerificationPrompt(term,aq&&aq.text),engines:ai.ENGINES,max_paste:ai.MAX_PASTE,answers:current,summary,gap};
 }
 // The complete brief (owner 2026-12-16): the Pre-Write brief generator, for this page, with what Growth checked, the GRAAF
 // ContentScore findings and the saved AI answers. At most 3 per check (the first one is made automatically).
 const BRIEF_MAX=3;
 const briefLangOf=row=>{const hl=String(row.report?.search_discovery?.search_locale?.hl||'').slice(0,2).toLowerCase();return FORM_LANGS.includes(hl)?hl:FORM_LANGS.includes(row.ui_lang)?row.ui_lang:'en'};
 const briefRegionOf=row=>String(row.report?.search_discovery?.search_locale?.gl||row.market?.countries?.[0]||'us').slice(0,2).toLowerCase();
 // Checks whose complete brief is starting (scan, AI answers) but has no key yet.
 const briefStarting=new Set();
 async function startCompleteBrief(row){
  if(!row)return null;
  briefStarting.add(row.id);
  try{return await startCompleteBriefNow(row)}finally{briefStarting.delete(row.id)}
 }
 async function startCompleteBriefNow(row){
  if(!completeBrief||!row||row.status!=='DONE'||Number(row.brief_requests||0)>=BRIEF_MAX)return null;
  const aiPart=await aiFor(row).catch(()=>null);
  const cq=row.report?.customer_question?.text||'';
  const aq=aiQuestionOf(row);
  const priorities=buildContentPriorities({summary:row.summary,aiGap:aiPart&&aiPart.gap,report:row.report,bestOwnPage:null});
  let scans=Array.isArray(row.contentscore_history)?row.contentscore_history:[];
  // The GRAAF ContentScore is always part of the brief: without a measurement yet, the page is scanned now and the scan is
  // kept as the first measurement of this check (owner 2026-12-16).
  if(!scans.length){try{const scan=await (engineDeps.contentScan||defaultContentScan)(row.url);if(scan&&Array.isArray(scan.recommendations)){scans=[scan];await storage.appendContentScore(pool,{checkId:row.id,result:scan}).catch(()=>{})}}catch(e){}}
  const ctx=completeBriefMod.growthContext({url:row.url,searchTerm:searchTermOf(row),customerQuestion:cq,aiQuestion:aq&&aq.text,priorities,scan:scans[scans.length-1]||null});
  const keyword=cq||searchTermOf(row);
  const latest=await gscFor(row).then(g=>g.latest).catch(()=>null);
  ctx.performance=require('../prewrite-click-review.cjs').verifiedPerformance(latest,keyword);
  const started=await require('../free-prewrite.cjs').startGrowthBrief(pool,{generate:completeBrief.generate,...(completeBrief.discover?{discover:completeBrief.discover}:{}),
   ...(completeBrief.fetchAiAnswer?{fetchAiAnswer:completeBrief.fetchAiAnswer,aiEnv:completeBrief.aiEnv||{}}:{}),
   checkId:row.id,url:row.url,keyword,language:briefLangOf(row),region:briefRegionOf(row),
   aiEvidence:completeBriefMod.aiEvidence(aiPart?aiPart.answers:[],aq&&aq.text||keyword),growthContext:ctx});
  if(!await storage.setBrief(pool,{checkId:row.id,key:started.key,max:BRIEF_MAX}))return null;
  return started;
 }
 // With an uploaded Search Console export, the "not used" limitation says what was actually used.
 function withGscLimits(summary,gscPart){
  if(!summary||!gscPart||!gscPart.latest)return summary;
  const L=gscPart.latest,period=L.period?' ('+L.period.start+' – '+L.period.end+')':'';
  const line=L.source==='GSC_REPORT'?'Page totals from GSC Audit'+period+' are available; only directly linked queries are eligible as search-query evidence.':L.used_in_research?'Your Search Console export, filtered on exactly this page'+period+', was used in the research.':L.status==='VERIFIED_FOR_PAGE'?'The latest Search Console export is verified for this page'+period+' but was not used in the original research; start a new check with this export to research its queries.':'A Search Console export was uploaded'+period+', but it is not filtered on exactly this page, so it was shown and not used as evidence.';
  return {...summary,limitations:[...(summary.limitations||[]).filter(x=>!/^Google Search Console was not used/.test(x)),line]};
 }
 const writerReason=explainWriterFailure;
 // Why AI cannot write, in plain words (also for checks stored before this text existed): the research blocker of the
 // report, as the visitor reads it elsewhere on the result, instead of the internal code.
 function withPlainEvidence(summary,row){
  if(summary?.checked&&row.report?.search_discovery){
   summary={...summary,checked:{...summary.checked,...searchDiagnostics(row.report.search_discovery)}};
  }
  const ev=summary&&summary.gaps&&summary.gaps.evidence;if(!ev||ev.status!=='INSUFFICIENT_EVIDENCE')return summary;
  const code=String(row.report&&row.report.editorial_decision_gate&&row.report.editorial_decision_gate.blocker_code||'').toUpperCase();
  const plain=/data blocked/i.test(ev.reason||'')&&BLOCKER_TEXT[code]?BLOCKER_TEXT[code]:ev.reason;
  return {...summary,gaps:{...summary.gaps,evidence:{...ev,plain_reason:plain}}};
 }
 // Once AI answers are pasted, the "AI not checked" limitation is replaced by the AI caveat.
 function withAiLimits(summary,aiPart){
  if(!summary||!aiPart||!aiPart.summary.checked)return summary;
  return {...summary,limitations:[...summary.limitations.filter(x=>!/AI answers .* were not checked/.test(x)),aiPart.summary.caveat]};
 }
 // A valid owner session unlocks old visitor results without modifying their ownership or public permissions.
 // Approved invitations receive the complete Free Growth writing workflow, even when ordinary public writing is admin-only.
  // 'off' remains an emergency provider-disable switch; it cannot be bypassed with an invite.
  const ordinaryWritingAllowed=row=>config.writing==='all'||(config.writing!=='off'&&(row.access_label==='admin'||!!row.invite_id));
 const writingAllowed=(row,req)=>ordinaryWritingAllowed(row)||(config.writing!=='off'&&sessionValid(req));
 const writingInfo=(row,req)=>({allowed:writingAllowed(row,req),owner_unlocked:!!config.adminKey&&sessionValid(req),
  owner_login_available:!!config.adminKey&&config.writing!=='off',
  remaining:Math.max(0,(config.writeLimit||3)-Number(row.write_count||0)),last:withStyle(viewOf(row.written))});
 async function proofHistoryOf(row,gsc,aiPart,measurements,owner){
  const {checked,headline,explanation}=row.summary||{};
  let answers=aiPart?.answers||[];
  if(typeof storage.listAiAnswerObservations==='function'){
   try{answers=await storage.listAiAnswerObservations(pool,row.id)}catch{}
  }
  const prewrite=row.prewrite_brief_id?await require('../free-prewrite.cjs').sourceForGrowth(pool,row.prewrite_brief_id,row.url,row.query,{owner}):null;
  return {
   prewrite,
   prewrite_ai_baseline:owner ? answers.filter(item=>item.parsed?.prewrite_baseline)
    .map(item=>({engine:item.engine,recorded_at:item.created_at,text:item.raw_text,source:item.parsed.source})) : [],
   baseline:{url:row.url,finished_at:row.finished_at,checked:checked||null,headline:headline||null,explanation:explanation||null},
   gsc,ai:{summary:aiPart?.summary||null,gap:aiPart?.gap||null,answers:answers.filter(item=>!item.parsed?.prewrite_baseline).map(({engine,parsed,created_at})=>({engine,parsed,recorded_at:created_at})),
    automatic:row.report?.automatic_ai_answers?.gemini?{gemini:{status:row.report.automatic_ai_answers.gemini.status,source:row.report.automatic_ai_answers.gemini.source}}:null},
   recommendations:row.summary?.gaps||null,implementation:row.implementation||{},publication:publicationOf(row),contentscore_history:measurements
  };
 }
 app.get(apiPath+'/checks/:id',async(req,res)=>{
  const row=await load(req,res);if(!row)return;
  if(req.query.identity==='page')return res.set('Cache-Control','no-store').json({success:true,url:row.url});
  const [aiPart,gscPart,bestOwn]=await Promise.all([aiFor(row),gscFor(row),bestOwnFor(row)]);
  // AI-written topic names in the language of the check (phase 2 of "Spanish is Spanish"); quotes stay as written.
  const displayLang=FORM_LANGS.includes(req.query.lang)?req.query.lang:row.ui_lang||'en';
  let shown={summary:row.summary,aiGap:aiPart&&aiPart.gap};
  if(row.status==='DONE'){try{const map=await topicLang.topicTextsFor({pool,row,lang:displayLang,summary:row.summary,aiGap:aiPart&&aiPart.gap,model:reminders.modelFor(config.textModel!==undefined?config.textModel:config.mailModel)});
   shown=topicLang.applyTexts(row.summary,aiPart&&aiPart.gap,map)}catch(e){}}
  const cs=require('./contentscore.cjs'),csHistory=cs.mergeHistory(row.url,row.contentscore_history,await cs.sharedHistory(pool,row));
  res.set('Cache-Control','no-store').json({success:true,status:row.status,ui_lang:displayLang,url:row.url,query:row.query,decision:row.decision,gsc:gscPart,gsc_declined:!!row.gsc_declined&&!(gscPart&&gscPart.latest),
   ai:aiPart?{search_term:aiPart.search_term,ai_question:aiPart.ai_question,prompt:aiPart.prompt,engines:aiPart.engines,max_paste:aiPart.max_paste,summary:aiPart.summary,gap:shown.aiGap,saved_answers:(aiPart.answers||[]).map(function(x){return {engine:x.engine,raw_text:x.raw_text,created_at:x.created_at}})}:null,
    automatic_ai_answers:row.report?.automatic_ai_answers||null,
   research_reader:row.report?.research_reader||null,
   search_market:row.market?{countries:row.market.countries,language:row.market.language,location:row.market.location}:null,
   topic_mismatch:row.report?.editorial_decision_gate?.blocker_code==='QUERY_MEANS_SOMETHING_ELSE',
   tool_access:row.report?.tool_access||null,
   sitemap_import:row.report?.sitemap_import||null,
   customer_question:row.report&&row.report.customer_question||null,competitors:competitorsOf(row.report,row.summary&&row.summary.gaps),
   // Google: what they have and we lack, and what only we have (owner 2026-12-20).
   compare_google:require('./compare.cjs').googleRows(row.report),
   question_choice:row.report&&row.report.question_choice||null,
   // One list, most to least important, from the observed research signals (owner 2026-11-19). Never a publish instruction.
   content_priorities:row.status==='DONE'?buildContentPriorities({summary:shown.summary,aiGap:shown.aiGap,report:row.report,bestOwnPage:bestOwn}):null,
   summary:withPlainEvidence(withGscLimits(withAiLimits(shown.summary,aiPart),gscPart),row)||null,cached:!!row.cached_from,error_code:row.error_code||null,
   proof_history:row.status==='DONE'?await proofHistoryOf(row,gscPart,aiPart,csHistory,sessionValid(req)):null,contentscore_history:csHistory,contentscore_comparison:cs.compare(csHistory),implementation:row.implementation||{},selected_item_ids:Array.isArray(row.selected_item_ids)?row.selected_item_ids:[],writing:row.status==='DONE'?writingInfo(row,req):null,publication:row.status==='DONE'?publicationOf(row):null,
   offer:offerOf((config.accessKeys||[]).find(k=>k.label===row.access_label)||config),
   new_check_url:(()=>{if(row.access_label==='admin')return basePath+'/admin';
    const k=(config.accessKeys||[]).find(x=>x.label===row.access_label);
    if(!k)return null;
    const host=String(req.hostname||'').toLowerCase().replace(/^www\./,'');
    return k.hosts.includes(host)?basePath:`${basePath}?key=${encodeURIComponent(k.key)}`;})(),
   error_text:row.status==='FAILED'?(FAIL_TEXT[row.error_code]||'The check could not finish. Please try again later.'):null});
 });
 // Research-scoped selection, persisted independently of the browser.
 // Explicit cross-check reuse: never infer identity from an unverified email address.
 // Both result keys are required, and the page, question and market must match.
 app.post(apiPath+'/checks/:id/import-ai',async(req,res)=>{
  const target=await load(req,res);if(!target)return;
  if(target.status!=='DONE')return res.status(409).json({success:false,error:'Finish the new research before importing earlier AI answers.'});
  const sourceId=String(req.body&&req.body.source_id||'').slice(0,40),
   sourceKey=String(req.body&&req.body.source_key||'').slice(0,100);
  if(!sourceId||!sourceKey)return res.status(400).json({success:false,error:'Paste the complete earlier Free Growth result link.'});
  const source=await storage.getCheck(pool,sourceId,sourceKey);
  if(!source)return res.status(404).json({success:false,error:'Earlier result not found or its access key is invalid.'});
  if(source.status!=='DONE'||source.id===target.id)return res.status(409).json({success:false,error:'Choose a different, completed earlier result.'});
  const marketMatches=JSON.stringify(source.market||null)===JSON.stringify(target.market||null);
  if(!target.query||source.url!==target.url||source.query!==target.query||!marketMatches)
   return res.status(409).json({success:false,error:'For safety, AI answers can only be reused for the exact same page, customer question and market.'});
  const oldQuestion=aiQuestionOf(source)?.text||null,newQuestion=aiQuestionOf(target)?.text||null;
  if(oldQuestion&&newQuestion&&oldQuestion.trim().toLowerCase()!==newQuestion.trim().toLowerCase())
   return res.status(409).json({success:false,error:'The AI research prompts used different customer questions. Research the actual AI answers for this check instead.'});
  try{
   const imported=await storage.importAiAnswersFromCheck(pool,{targetCheckId:target.id,sourceCheckId:source.id});
   res.set('Cache-Control','no-store').json({success:true,...imported,source_checked_at:source.finished_at||null,
    note:'Historical AI answers were copied with their original timestamps; this is not fresh AI research. Existing answers in this check were preserved.'});
  }catch(e){console.warn('[free-growth] AI answer import failed',String(e?.code||'unknown'));
   res.status(503).json({success:false,error:'Could not reuse the AI answers. Your existing results were not changed.'})}
 });
 // The complete brief of this check: its progress while it is made, then the brief to read, copy and download.
 app.get(apiPath+'/checks/:id/brief',async(req,res)=>{
  const row=await load(req,res);if(!row)return;
  if(!completeBrief)return res.json({success:true,state:'UNAVAILABLE'});
  if(!row.brief_key)return res.json({success:true,state:row.status==='DONE'&&!briefStarting.has(row.id)?'NOT_STARTED':'WAITING',remaining:BRIEF_MAX-Number(row.brief_requests||0)});
  try{const b=await require('../free-prewrite.cjs').growthBriefResult(pool,row.brief_key);
   if(!b)return res.json({success:true,state:'NOT_STARTED',remaining:BRIEF_MAX-Number(row.brief_requests||0)});
   // AI: every point with its sources, and whether it is on our page, by code on the page's own text (owner 2026-12-20).
   // Google: the same groups, with "why" from the page's own sections and "another audience" from the brief's audience check.
   let compare=null;
   if(b.target){const own=await ownPageFor(row).catch(()=>({html:'',text:''})),ac=b.brief&&b.brief.growth_audience_check;
    compare=require('./compare.cjs').compare({points:b.writer&&b.writer.ai&&b.writer.ai.points||[],checked:b.writer&&b.writer.ai&&b.writer.ai.checked||0,report:row.report,
     ownHtml:own.html,ownText:own.text,ownUrl:row.url,query:searchTermOf(row)||row.query||'',otherAudience:!!(ac&&ac.same_audience===false)})}
   // AI answers saved after this brief was made: the tables do not have them yet (owner 2026-12-20).
   let ai_newer=0;
   if(b.made_at&&b.status!=='generating'){try{ai_newer=Number((await pool.query('SELECT count(*)::int n FROM growth_free_ai_answers WHERE check_id=$1 AND created_at>$2::timestamptz',[row.id,b.made_at])).rows[0].n)||0}catch(e){}}
   res.json({success:true,state:b.status==='generating'?'GENERATING':b.target?'READY':'FAILED',remaining:BRIEF_MAX-Number(row.brief_requests||0),brief:b,compare,ai_newer})}
  catch(e){res.status(503).json({success:false,error:'Temporarily unavailable'})}
 });
 // Make the brief again, for example after more AI answers were added. The previous brief stays reachable by its own key.
 app.post(apiPath+'/checks/:id/brief',async(req,res)=>{
  const row=await load(req,res);if(!row)return;
  if(!completeBrief)return res.status(409).json({success:false,error:'The complete brief is not available here.'});
  if(row.status!=='DONE')return res.status(409).json({success:false,error:'Research has not finished'});
  if(briefStarting.has(row.id))return res.status(409).json({success:false,code:'BRIEF_RUNNING',error:'The brief is still being made.'});
  if(Number(row.brief_requests||0)>=BRIEF_MAX)return res.status(429).json({success:false,code:'BRIEF_LIMIT',error:'This check already made '+BRIEF_MAX+' briefs. Start a new check for another brief.'});
  if(row.brief_key){try{const b=await require('../free-prewrite.cjs').growthBriefResult(pool,row.brief_key);if(b&&b.status==='generating')return res.status(409).json({success:false,code:'BRIEF_RUNNING',error:'The brief is still being made.'})}catch(e){}}
  try{const started=await startCompleteBrief(row);if(!started)return res.status(429).json({success:false,code:'BRIEF_LIMIT',error:'No brief left for this check.'});res.status(202).json({success:true})}
  catch(e){res.status(503).json({success:false,error:'Temporarily unavailable'})}
 });
 app.post(apiPath+'/checks/:id/selection',async(req,res)=>{
  const row=await load(req,res);if(!row)return;
  if(row.status!=='DONE')return res.status(409).json({success:false,error:'Research has not finished'});
  const list=Array.isArray(req.body&&req.body.item_ids)?req.body.item_ids:null;
  if(!list||list.length>200||list.some(x=>typeof x!=='string'))return res.status(400).json({success:false,error:'Invalid selection'});
  const allowed=new Set((row.summary?.gaps?.items||[]).map(x=>String(x.id)));
  if(list.some(x=>!allowed.has(x)))return res.status(400).json({success:false,error:'Selection contains an item outside this report'});
  try{const ids=[...new Set(list)];await storage.saveSelection(pool,{checkId:row.id,itemIds:ids});res.json({success:true,selected_item_ids:ids})}
  catch(e){res.status(503).json({success:false,error:'Could not save the selection'})}
 });
 app.get(apiPath+'/checks/:id/report.json',async(req,res)=>{
  const row=await load(req,res);if(!row)return;
  if(row.status!=='DONE')return res.status(409).json({success:false,error:'The check has not finished'});
  const [aiPart,gscPart,bestOwn]=await Promise.all([aiFor(row),gscFor(row),bestOwnFor(row)]);
  const report=row.report?.gsc_audit_evidence?{...row.report,gsc_audit_evidence:{...row.report.gsc_audit_evidence,report_id:undefined}}:row.report;
  const cs=require('./contentscore.cjs');
  const proof=await proofHistoryOf(row,gscPart,aiPart,cs.mergeHistory(row.url,row.contentscore_history,await cs.sharedHistory(pool,row)),sessionValid(req));
  res.set('Cache-Control','no-store').set('Content-Disposition',`attachment; filename="growth-check-${row.public_id}.json"`)
   .json({generated_by:config.brand+' free Growth check',url:row.url,search_term:row.query||null,checked_at:row.finished_at,
    disclaimer:'Research data only. No ranking or traffic increase is promised. '+(gscPart.latest?(gscPart.latest.used_in_research?'A Search Console export verified for this exact page was used.':gscPart.latest.status==='VERIFIED_FOR_PAGE'?'The latest page-verified Search Console export was not used in the original research.':'A Search Console export was uploaded but is not verified for this exact page; it was not used as evidence.'):'Google Search Console data was not used.'),
    search_console:gscPart,proof_history:proof,
    selected_item_ids:Array.isArray(row.selected_item_ids)?row.selected_item_ids:[],summary:withGscLimits(withAiLimits(row.summary,aiPart),gscPart),
    content_priorities:buildContentPriorities({summary:row.summary,aiGap:aiPart&&aiPart.gap,report:row.report,bestOwnPage:bestOwn}),
    ai_answers:aiPart?{search_term:aiPart.search_term,ai_question:aiPart.ai_question,prompt:aiPart.prompt,summary:aiPart.summary,
     answers:aiPart.answers.map(a=>({engine:a.engine,pasted_at:a.created_at,parsed:a.parsed,raw_text:a.raw_text}))}:null,
    report});
 });
 // Optional Search Console export after the result (for example a newer period, or for the measurement after publication).
 // Stored with this check only; the research is not run again.
 app.post(apiPath+'/checks/:id/gsc',async(req,res)=>{
  const row=await load(req,res);if(!row)return;
  try{
   const gsc=readGscFile(req.body||{},row.url,res);if(gsc===undefined)return;
   if(!gsc)return res.status(400).json({success:false,error:'Choose the Search Console export (ZIP or CSV) first.'});
   await storage.saveGscUpload(pool,{checkId:row.id,fileName:gsc.fileName,upload:gsc.upload});
   res.json({success:true,gsc:await gscFor(row)});
  }catch(e){console.error('[free-growth] GSC upload failed',e.message);res.status(503).json({success:false,error:'The Search Console file could not be saved. Please try again.'})}
 });
 // Optional: concepts only for the items the visitor selected (never automatic). The page is read again, publicly; the
 // text is checked against it and failing sentences are flagged. Nothing is published or stored on the visitor's site.
 // Concepts with an opening about who observes the topic, or team/editorial-process advice: marked, so the result page
 // ticks them for a new AI round by itself (owner 2026-11-09: the AI must fix these, not the visitor).
 const withStyle=v=>v&&{...v,sections:(v.sections||[]).map(x=>({...x,style_issues:styleIssues({sections:[{h2:x.h2,paragraphs:x.paragraphs||[]}]},'').map(i=>({sentence:i.sentence,problem:i.problem}))}))};
 app.post(apiPath+'/checks/:id/write',async(req,res)=>{
  const row=await load(req,res);if(!row)return;
  if(row.status!=='DONE')return res.status(409).json({success:false,error:'The check has not finished'});
  if(row.summary?.decision==='DATA_BLOCKED')return res.status(409).json({success:false,code:'UNVERIFIED_GAP',error:'The research did not verify a content improvement. Review the observations or run a more specific check before writing.'});
  if(!writingAllowed(row,req))return res.status(403).json({success:false,error:'Writing is not available for this check. Sign in as the owner, or download the editor brief.'});
  // Cookie-based privileges require a non-simple same-origin header; ordinary visitor access does not.
  if(!ordinaryWritingAllowed(row)&&sessionValid(req)&&req.get('x-requested-with')!=='growth-free-admin')
   return res.status(403).json({success:false,error:'Owner request confirmation required.'});
  if(Number(row.write_count||0)>=(config.writeLimit||3))return res.status(429).json({success:false,error:'The writing limit for this check is reached. Download the editor brief instead.'});
  // A daily cap on AI writing for visitors (GROWTH_FREE_WRITES_PER_DAY): the owner's checks do not count and are not capped.
  if(row.access_label!=='admin'&&typeof storage.writesToday==='function'){const today=await storage.writesToday(pool).catch(()=>0);
   if(today>=(config.writesPerDay||40))return res.status(429).json({success:false,error:'Today\'s AI writing for free checks is used up. Download the editor brief, or try again tomorrow.'})}
  const ids=Array.isArray(req.body&&req.body.item_ids)?[...new Set(req.body.item_ids.map(String))].slice(0,200):[];
  const items=((row.summary&&row.summary.gaps&&row.summary.gaps.items)||[]).filter(x=>ids.includes(String(x.id)));
  if(!items.length)return res.status(400).json({success:false,error:'Select at least one topic or question first.'});
  if(!items.some(x=>x.writable))return res.status(400).json({success:false,error:'Page elements are added by the editor; select a topic or question to write.'});
  // One outcome: a check without enough evidence proposes nothing, so nothing is written from it either.
  if(row.summary?.gaps?.evidence?.status==='INSUFFICIENT_EVIDENCE')return res.status(409).json({success:false,error:'Not enough evidence in this check to write: '+row.summary.gaps.evidence.reason+' Download the editor brief instead.'});
  let token=null;
  try{
   const live=await (engineDeps.fetchLive||fetchPublicGrowthHtml)(row.url);
   const html=String(live&&live.html||'');
   const researched=row.summary&&row.summary.gaps&&row.summary.gaps.source_fingerprint;
   // The text fingerprint changes on pages with live parts (counters, latest items, dates), so on a homepage it said "changed"
   // every time. For writing what matters is the structure the sections are placed in: the H1 and H2 headings researched.
   // Same headings: writing goes on (the concepts are checked against the live page anyway). Changed headings: say which.
   if(researched&&pageFingerprint(html)!==researched){
    const g0=row.summary&&row.summary.gaps||{},hs=headingsStillPresent((g0.research&&g0.research.source_headings)||(row.report&&row.report.page_content&&row.report.page_content.headings),html);
    if(!hs.ok)return res.status(409).json({success:false,code:hs.known?'PAGE_HEADINGS_CHANGED':'PAGE_CHANGED',error:hs.known?headingsMessage(hs.missing).replace('the research','this check').replace('Run the research again','Run a new check'):'Your page changed since this check. Run a new check so the advice matches the page'});
   }

   // One run at a time per check: a parallel or repeated click gets "in progress", never a second AI call.
   if(typeof storage.claimWriting==='function'){token=await storage.claimWriting(pool,{checkId:row.id});
    if(!token)return res.status(409).json({success:false,error:'Concepts for this check are being written right now. Wait a moment and reload.'})}
   // What is written already is read AFTER the claim, so a run that just finished is never written again.
   const fresh=token?(await storage.getCheck(pool,req.params.id,req.query.k))||row:row;
   const doneBefore=(fresh.written&&fresh.written.done_item_ids)||[];
   // The whole selection is kept: this run writes the next four not written yet; the rest stays for the next run.
   const plan=planBatch(items,req.body&&req.body.rewrite===true?[]:doneBefore);
   if(!plan.batch.length){if(token)await storage.releaseWriting(pool,{checkId:row.id,token}).catch(()=>{});token=null;
    return res.status(409).json({success:false,error:'Every selected item has been written already. Select other items, or download the editor brief.'})}
   const write=engineDeps.generateDraft||generateGrowthEditorDraft;
   const focusQuery=row.query||(row.summary&&row.summary.checked&&row.summary.checked.search_term)||'';
   const gaps=row.summary&&row.summary.gaps||{};
   const written=await writeForSelection({items:plan.batch,targetUrl:row.url,focusQuery,research:gaps.research||null,sourceFingerprint:gaps.source_fingerprint||null,
    generate:async ctx=>({...(await write({sourceHtml:html,pageUrl:row.url,focusQuery,readerTask:ctx.reader_task,researchObservations:ctx.observations,fallbackFlagged:true})),source_text:sourceFacts(html).text})});
   // The writer returned no text at all (unavailable, timeout, nothing usable): this is not a used round. Nothing is stored
   // or counted, and the visitor sees the real reason instead of "could not be completed with the available runs".
   if(!(written.sections||[]).length&&written.status==='NOT_WRITTEN'){
    if(token&&typeof storage.releaseWriting==='function')await storage.releaseWriting(pool,{checkId:row.id,token}).catch(()=>{});token=null;
    console.warn('[free-growth] writer returned no text',String(written.writer_status||'').slice(0,60),JSON.stringify(written.provider_error||null).slice(0,300));
    return res.status(502).json({success:false,code:'WRITER_NO_TEXT',writer_status:written.writer_status||null,
     reason:writerReason(written),error:'AI could not write the text: '+writerReason(written)+' No writing round was used.'});
   }
   const done=(written.sections||[]).map(s=>s.item_id);
   const pending=[...plan.batch.filter(x=>!done.includes(x.id)),...plan.pending].map(x=>({item_id:x.id,title:x.title}));
   written.pending=pending;
   // Every run is kept (with its dossier); the earlier runs' concepts stay available after reload.
   const doc=mergeWritten(fresh.written,written);
   const counted=await storage.recordWriting(pool,{checkId:row.id,written:doc,limit:config.writeLimit||3,token});
   const mine=token;token=null;
   if(counted&&counted.superseded)return res.status(409).json({success:false,stored:false,sections:written.sections||[],
    error:'This writing run took too long and another run took over, so this text was not stored. It is shown here so it is not lost.'});
   if(!counted){if(mine&&typeof storage.releaseWriting==='function')await storage.releaseWriting(pool,{checkId:row.id,token:mine}).catch(()=>{});
    return res.status(429).json({success:false,error:'The writing limit for this check is reached.'})}
   res.set('Cache-Control','no-store').json({success:true,...written,done_item_ids:doc.done_item_ids,all_written:withStyle(viewOf(doc)),stored:true,
    remaining:Math.max(0,(config.writeLimit||3)-counted.write_count),published:false});
  }catch(e){console.error('[free-growth] writing failed',String(e.code||e.message).slice(0,80));
   if(token&&typeof storage.releaseWriting==='function')await storage.releaseWriting(pool,{checkId:row.id,token}).catch(()=>{});
   res.status(503).json({success:false,error:'Writing is not available right now. Your selection works with the editor brief.'})}
 });
 // Measurement after publication: the date the change went live, one e-mail about four weeks later, unsubscribe.
 const publicBase=()=>String(config.publicUrl||process.env.GROWTH_FREE_PUBLIC_URL||process.env.PUBLIC_APP_URL||'https://app.contentscale.site').replace(/\/+$/,'');
 // Links in the e-mails use the domain the visitor saved the date on, when it is a domain of this app (the hosts of the
 // access keys, or the public URL): ten domains need no extra setting. Any other Host header falls back to the public URL.
 const knownHosts=()=>new Set([...(config.accessKeys||[]).flatMap(k=>k.hosts||[]),(()=>{try{return new URL(publicBase()).hostname.replace(/^www\./,'')}catch(e){return ''}})()].filter(Boolean));
 const baseFor=req=>{const h=String(req.hostname||'').toLowerCase().replace(/^www\./,'');return h&&knownHosts().has(h)?'https://'+String(req.hostname).toLowerCase():null};
 const baseOf=row=>row&&row.reminder_base||publicBase();
 const links={result:row=>baseOf(row)+resultUrl(row),stop:(t,row)=>baseOf(row)+basePath+'/stop/'+encodeURIComponent(t||'')};
 const send=sendEmail||reminders.brevo(fetchImpl);
 const emailConfigured=()=>!!sendEmail||!!process.env.BREVO_API_KEY;
 const publicationOf=row=>({history:(Array.isArray(row.publication_history)?row.publication_history:[]).map(require('../implementation-report.cjs').publicProofEntry).map(item=>({...item,owner_report:item.report?require('../implementation-report.cjs').ownerReport(item.report,row.ui_lang||'en'):null})),published_on:row.published_on||null,note:row.published_note||null,note_suggestion:row.published_note?null:require('./publication-note.cjs').noteSuggestion(row,row.ui_lang||'nl')||null,reminder_due_at:row.reminder_due_at||null,reminder_sent_at:row.reminder_sent_at||null,
  stopped:!!row.reminder_opt_out_at,email_hint:(Array.isArray(row.emails)&&row.emails.length?row.emails:[row.email]).map(maskEmail).join(', '),email_configured:emailConfigured(),
  windows:row.published_on?reminders.windowsOf(row.published_on):null});
 app.post(apiPath+'/checks/:id/contentscore',async(req,res)=>{
  const row=await load(req,res);if(!row)return;
  if(row.status!=='DONE')return res.status(409).json({success:false,error:'Research has not finished'});
  try{
   const result=require('../gsc-report/contentscore.cjs').scanResult(req.body?.result,row.url);
   const cs=require('./contentscore.cjs');
   const shared=await cs.sharedHistory(pool,row);
   const saved=await storage.appendContentScore(pool,{checkId:row.id,result});
   const history=saved?cs.mergeHistory(row.url,saved,shared):null;
   if(!history)return res.status(409).json({success:false,error:'Scan not saved'});
   res.set('Cache-Control','no-store').json({success:true,contentscore_history:history,contentscore_comparison:require('./contentscore.cjs').compare(history)});
  }catch(e){res.status(400).json({success:false,error:'ContentScore could not be saved'})}
 });
 app.post(apiPath+'/checks/:id/implementation',async(req,res)=>{
  const row=await load(req,res);if(!row)return;
  if(row.status!=='DONE')return res.status(409).json({success:false,error:'Research has not finished'});
  const b=req.body||{},id=typeof b.id==='string'?b.id:'',title=typeof b.title==='string'?b.title.trim():'';
  if(!/^(el|fact|aitopic|act):/.test(id)||id.length>400||!title||title.length>500||typeof b.done!=='boolean')return res.status(400).json({success:false,error:'Invalid editor confirmation'});
  try{const implementation=await storage.saveImplementation(pool,{checkId:row.id,itemId:id,title,done:b.done});
   if(!implementation)return res.status(409).json({success:false,error:'Confirmation not saved'});
   res.set('Cache-Control','no-store').json({success:true,implementation,note_suggestion:require('./publication-note.cjs').noteSuggestion({...row,implementation},row.ui_lang||'nl')});
  }catch(e){res.status(503).json({success:false,error:'Could not save the confirmation'})}
 });
 app.post(apiPath+'/checks/:id/implementation-report',async(req,res)=>{
  const row=await load(req,res);if(!row)return;
  if(row.status!=='DONE')return res.status(409).json({success:false,error:'The check has not finished'});
  const {parseImplementationReport,ownerReport}=require('../implementation-report.cjs');
  let report;
  try{report=parseImplementationReport(req.body?.report,row.url)}
  catch(e){return res.status(400).json({success:false,error:e.message})}
  try{
   const saved=await storage.recordImplementationReport(pool,row.id,report);
   if(!saved)return res.status(409).json({success:false,error:'Report not saved'});
   const publication=publicationOf({...row,...saved});
   res.set('Cache-Control','no-store').json({success:true,report,publication,owner_reports:Object.fromEntries(['en','nl','es'].map(lang=>[lang,ownerReport(report,lang)]))});
  }catch(e){res.status(503).json({success:false,error:'Could not save the report'})}
 });
 // After execution (owner 2026-12-05): does the chosen source page now link to the target? Read publicly; every check is
 // kept, so the first successful one dates the change at the latest. An unreadable page is not recorded as "not live".
 app.post(apiPath+'/checks/:id/link-check',async(req,res)=>{
  const row=await load(req,res);if(!row)return;
  const nr=row.summary&&row.summary.no_rewrite,i=Number(req.body&&req.body.index);
  const p=nr&&nr.links&&Array.isArray(nr.links.proposals)?nr.links.proposals[i]:null;
  if(row.status!=='DONE'||!Number.isInteger(i)||!p)return res.status(409).json({success:false,error:'No such link proposal for this check'});
  if((nr.link_checks||[]).length>=50)return res.status(429).json({success:false,error:'Too many link checks for this result'});
  try{
   const r=await noRewriteLinkLive({source:p.source,target:nr.target||row.url,readHtml:engineDeps.fetchLive||fetchPublicGrowthHtml});
   if(r.live===null)return res.status(422).json({success:false,error:'The page could not be read completely'});
   const checks=await storage.recordNoRewriteLinkCheck(pool,row.id,{index:i,source:p.source,checked_at:new Date().toISOString(),live:r.live});
   res.set('Cache-Control','no-store').json({success:true,live:r.live,link_checks:checks||[]});
  }catch(e){res.status(503).json({success:false,error:'Live verification is currently unavailable'})}
 });
 // Proof that the page text stayed the same since the check (owner 2026-12-05): the page is read again publicly and its
 // main-text fingerprint compared with the one taken at the check. Every check is kept (at most 20 per result).
 app.post(apiPath+'/checks/:id/text-check',async(req,res)=>{
  const row=await load(req,res);if(!row)return;
  const nr=row.summary&&row.summary.no_rewrite;
  if(row.status!=='DONE'||!nr||!nr.text||!nr.text.sha256)return res.status(409).json({success:false,error:'No text fingerprint for this check'});
  if((nr.text_checks||[]).length>=20)return res.status(429).json({success:false,error:'Too many text checks for this result'});
  try{
   const live=await (engineDeps.fetchLive||fetchPublicGrowthHtml)(row.url,{redirects:0,limit:1500000});
   if(!live||live.status!==200||live.truncated||noRewriteKey(live.final_url||row.url)!==noRewriteKey(row.url))
    return res.status(422).json({success:false,error:'The page could not be read completely'});
   const fp=textFingerprint(live.html);
   const entry={checked_at:new Date().toISOString(),sha256:fp.sha256,chars:fp.chars,unchanged:fp.sha256===nr.text.sha256};
   const checks=await storage.recordNoRewriteTextCheck(pool,row.id,entry);
   res.set('Cache-Control','no-store').json({success:true,check:entry,text_checks:checks||[entry]});
  }catch(e){res.status(503).json({success:false,error:'Live verification is currently unavailable'})}
 });
 app.post(apiPath+'/checks/:id/publication/verify',async(req,res)=>{
  const row=await load(req,res);if(!row)return;
  const history=row.publication_history||[];
  const index=row.published_on?history.findLastIndex(entry=>entry.published_on===row.published_on):-1;
  if(row.status!=='DONE'||!row.published_on)return res.status(409).json({success:false,error:'Record publication first'});
  const record=index>=0?history[index]:{recorded_at:null,published_on:row.published_on,summary:row.published_note,source:'legacy',verified:false,report:null};
  const excerpt=req.body?.excerpt;
  if(typeof excerpt!=='string'||excerpt.trim().length<200||excerpt.length>12000)return res.status(400).json({success:false,error:'Enter 200–12000 characters of changed text'});
  const escaped=excerpt.replace(/[&<>]/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[char]));
  try{
   const {verifyApprovedContent}=require('../prewrite-implementation.cjs');
   const {renderPublicGrowthPage}=require('../growth-safe-browser-renderer.cjs');
   const proof=await verifyApprovedContent(row.url,'<p>'+escaped+'</p>',engineDeps.fetchLive||fetchPublicGrowthHtml,engineDeps.renderLive||renderPublicGrowthPage);
   if(!proof?.content_check)return res.status(422).json({success:false,error:'Changed text could not be verified on this exact URL'});
   const saved=await storage.recordPublicationVerification(pool,row.id,index,record,proof);
   if(!saved)return res.status(409).json({success:false,error:'Publication changed during verification'});
   res.set('Cache-Control','no-store').json({success:true,publication:publicationOf({...row,...saved})});
  }catch(e){res.status(503).json({success:false,error:'Live verification is currently unavailable'})}
 });
 app.post(apiPath+'/checks/:id/tracker',async(req,res)=>{
  const row=await load(req,res);if(!row)return;
  if(row.status!=='DONE')return res.status(409).json({success:false});
  const token=req.body?.token;
  if(typeof token!=='string'||!/^[a-f0-9]{48}$/.test(token))return res.status(400).json({success:false});
  try{
   const linked=await require('../tracker-proof-sources.cjs').linkFreeGrowthProof(pool,{token,url:row.url,checkId:row.id,ensureCaseSchema:ensureTrackerCaseSchema});
   if(!linked)return res.status(404).json({success:false});
   res.set('Cache-Control','no-store').json({success:true,href:linked});
  }catch(e){res.status(e.code==='42P01'?404:503).json({success:false})}
 });
 app.post(apiPath+'/checks/:id/implementation-report/preview',async(req,res)=>{
  const row=await load(req,res);if(!row)return;
  if(row.status!=='DONE')return res.status(409).json({success:false,error:'The check has not finished'});
  try{
   const raw=req.body&&req.body.report;
   if(typeof raw!=='string')throw Error('Paste a JSON report');
   const report=require('../implementation-report.cjs').parseImplementationReport(raw,row.url);
   const {ownerReport}=require('../implementation-report.cjs');
   const owner_reports=Object.fromEntries(['en','nl','es'].map(lang=>[lang,ownerReport(report,lang)]));
   res.set('Cache-Control','no-store').json({success:true,report,owner_reports});
  }catch(e){res.status(400).json({success:false,error:'Invalid implementation report: '+String(e.message).slice(0,180)})}
 });
 app.post(apiPath+'/checks/:id/publication',async(req,res)=>{
  const row=await load(req,res);if(!row)return;
  if(row.status!=='DONE')return res.status(409).json({success:false,error:'The check has not finished'});
  if(typeof storage.setPublication!=='function')return res.status(503).json({success:false,error:'Temporarily unavailable'});
  const b=req.body||{};
  if(b.clear===true){await storage.setPublication(pool,{checkId:row.id,publishedOn:null,dueAt:null});
   if(rankHandoff)await rankHandoff.published(row.public_id,null).catch(()=>{});
   const fresh=await storage.getCheck(pool,req.params.id,req.query.k);return res.json({success:true,publication:publicationOf(fresh||row)})}
  const d=reminders.readPublishedOn(b.published_on);if(d.error)return res.status(400).json({success:false,error:d.error});
  const remind=b.remind!==false;
  const note=require('./publication-note.cjs').cleanNote(b.note)||null;
  let implementationReport=null;
  if(b.implementation_report!=null){try{
   implementationReport=require('../implementation-report.cjs').parseImplementationReport(JSON.stringify(b.implementation_report),row.url);
   if(implementationReport.status!=='published'||implementationReport.published_on!==d.value||require('./publication-note.cjs').cleanNote(implementationReport.summary)!==note)throw Error('The publication date or summary differs from the imported report. Re-import a corrected report or reload to save manually.');
  }catch(e){return res.status(400).json({success:false,error:String(e.message).slice(0,240)})}}
  try{
   const saved=await storage.setPublication(pool,{checkId:row.id,publishedOn:d.value,dueAt:remind?reminders.dueAt(d.value):null,base:baseFor(req),note,implementationReport});
   // Started from the rank tracker: the tracked keyword is marked "changed" there with its position on this day.
   if(rankHandoff)await rankHandoff.published(row.public_id,d.value).catch(e=>console.warn('[free-growth] rank tracker link failed',e&&e.message));
   let confirmation=remind?(emailConfigured()?'NOT_ACCEPTED':'EMAIL_NOT_CONFIGURED'):'NO_REMINDER';
   const fresh=await storage.getCheck(pool,req.params.id,req.query.k)||row;
   if(remind&&emailConfigured()){
    const lang=reminders.languageOf(fresh);
    const m=await localizeMail(reminders.confirmationMessage({url:row.url,publishedOn:d.value,note:fresh.published_note,stopLink:links.stop(saved.reminder_token,saved),lang:reminders.T[lang]?lang:'en'}),lang);
    if(await Promise.resolve(send({to:reminders.recipientsOf({...saved,access_label:row.access_label,invite_id:row.invite_id}),subject:m.subject,html:m.html})).catch(()=>false))confirmation='SENT'}
   res.set('Cache-Control','no-store').json({success:true,publication:publicationOf(fresh),confirmation,gsc:await gscFor(fresh)});
  }catch(e){console.error('[free-growth] publication failed',e.message);res.status(503).json({success:false,error:'The date could not be saved. Please try again.'})}
 });
 const localizeMail=(mail,lang)=>reminders.T[lang]?Promise.resolve(mail):require('../growth-measurement-reminders.cjs').localize(mail,lang,{model:reminders.modelFor(config.mailModel)});
 app.get(basePath+'/stop/:token',async(req,res)=>{
  let n=0;try{await storage.ensureTables(pool);n=typeof storage.optOutReminder==='function'?await storage.optOutReminder(pool,req.params.token):0}catch(e){}
  res.set('Cache-Control','no-store').set('Referrer-Policy','no-referrer').type('html').send(page(n?'Reminder stopped':'Link not valid',
   n?'<div class="card"><h1>Reminder stopped</h1><p>You will not get the e-mail about this check. Your result stays available with its link.</p></div>':'<div class="card"><h1>This link is not valid</h1><p>The reminder may already have been stopped, or the check was deleted.</p></div>',config));
 });
 // Hourly in the running app; off without an e-mail key, with GROWTH_FREE_REMINDERS=0, or in tests (they call it directly).
 const sendDue=(o={})=>reminders.sendDueFreeReminders(pool,storage,{send:sendEmail||reminders.brevo(fetchImpl,{classify:true}),links,model:config.mailModel,...o});
 if(config.reminders!==false&&!sendEmail&&process.env.BREVO_API_KEY&&process.env.GROWTH_FREE_REMINDERS!=='0'&&process.env.NODE_ENV!=='test'){
  const tick=()=>storage.ensureTables(pool).then(()=>sendDue()).then(r=>{if(r.sent||r.failed)console.log('[free-growth] reminders',JSON.stringify(r))}).catch(e=>console.warn('[free-growth] reminders',String(e.code||e.message).slice(0,80)));
  const t=setInterval(tick,3600000);if(t.unref)t.unref();const first=setTimeout(tick,90000);if(first.unref)first.unref();
 }
 // CMS package (the same ZIP as the Tracker): step 1 reads the original page publicly; the download refuses the package
 // when the page changed in between, when a flagged sentence is still in the text, or when the editor did not approve.
 // The live page now: schema types and facts it has, and ready JSON-LD for the schema types the research found missing.
 const livePageCache=new Map();
 app.get(apiPath+'/checks/:id/live-page',async(req,res)=>{
  const row=await load(req,res);if(!row)return;
  const key=row.id+'|'+row.url,hit=livePageCache.get(key);
  if(hit&&Date.now()-hit.at<10*60e3)return res.set('Cache-Control','no-store').json({success:true,...hit.data});
  try{const html=await readOwnPage(row);if(!html)return res.status(503).json({success:false,error:'Your page could not be read right now. Try again in a moment.'});
   const missing=((row.summary&&row.summary.gaps&&row.summary.gaps.items)||[]).filter(x=>x.group==='PAGE_ELEMENT'&&String(x.title).startsWith('Structured data: ')).map(x=>String(x.title).slice(17));
   const data=schemaHelp.liveHelp(html,row.url,missing);
   if(livePageCache.size>500)livePageCache.delete(livePageCache.keys().next().value);livePageCache.set(key,{at:Date.now(),data});
   res.set('Cache-Control','no-store').json({success:true,...data});
  }catch(e){res.status(503).json({success:false,error:'Your page could not be read right now. Try again in a moment.'})}
 });
 // The page itself, read once per check for a while (the brief is polled): for "on your page" and "why" in the tables.
 const ownPageCache=new Map();
 async function ownPageFor(row){
  const hit=ownPageCache.get(row.id);if(hit&&Date.now()-hit.at<15*60000)return hit.page;
  let page={html:'',text:''};try{const html=await readOwnPage(row);page={html:html||'',text:html?sourceFacts(html).text:''}}catch(e){}
  ownPageCache.set(row.id,{at:Date.now(),page});if(ownPageCache.size>200)ownPageCache.delete(ownPageCache.keys().next().value);
  return page;
 }
 async function readOwnPage(row){
  const live=await (engineDeps.fetchLive||fetchPublicGrowthHtml)(row.url);
  return String(live&&live.html||'');
 }
 // Title and description in the first person: AI rewrites them as the service (checked; see suggestServiceMeta).
 const metaUses=new Map();
 app.post(apiPath+'/checks/:id/meta-suggest',async(req,res)=>{
  const row=await load(req,res);if(!row)return;
  if(row.status!=='DONE')return res.status(409).json({success:false,error:'The check has not finished'});
  const b=req.body||{};
  // At most 5 AI rewrites per check (each is an AI call); the check without AI stays free.
  if(b.check_only!==true){const n=(metaUses.get(row.id)||0)+1;if(n>5)return res.status(429).json({success:false,status:'LIMIT',error:'The AI rewrite limit for this check is reached; change the title and description yourself.'});metaUses.set(row.id,n);if(metaUses.size>20000)metaUses.clear()}
  // check_only: which field says "I"/"my", without AI (nothing is rewritten unless the visitor asks).
  if(b.check_only===true)return res.set('Cache-Control','no-store').json({success:true,status:'CHECKED',voice:cmsPackage.voiceOf({title:clean(b.seo_title,200),meta:clean(b.meta_description,400)})});
  const model=engineDeps.metaModel!==undefined?engineDeps.metaModel:require('../growth-task-meaning.cjs').geminiModel();
  const out=await cmsPackage.suggestServiceMeta({title:clean(b.seo_title,200),meta:clean(b.meta_description,400),language:(row.market&&row.market.language)||'en',url:row.url,model});
  res.set('Cache-Control','no-store').json({success:out.status==='SUGGESTED'||out.status==='NOT_NEEDED',...out});
 });
 // Weak openings and team/editorial-process advice in the package text: AI replaces only those sentences (checked; see
 // src/growth-style-fix.cjs). No writing round is used; at most 5 calls per check.
 const styleUses=new Map(),styleCache=new Map();
 app.post(apiPath+'/checks/:id/fix-style',async(req,res)=>{
  const row=await load(req,res);if(!row)return;
  if(row.status!=='DONE')return res.status(409).json({success:false,error:'The check has not finished'});
  const b=req.body||{},sections=(Array.isArray(b.sections)?b.sections:[]).slice(0,12).map(x=>({id:clean(x&&x.id,80),h2:clean(x&&x.h2,200),text:String(x&&x.text||'').slice(0,20000),flags:(Array.isArray(x&&x.flags)?x.flags:[]).slice(0,8).map(f=>({sentence:clean(f&&f.sentence,400),reason:clean(f&&f.reason,240)}))})).filter(x=>x.id&&x.text);
  let html='';try{html=await readOwnPage(row)}catch(e){}
  const pageText=html?sourceFacts(html).text:'';
  // Sentences this page already sent to AI (repaired or not) are not sent again: a redraw of the editor costs no call.
  const skip=new Set((Array.isArray(b.skip)?b.skip:[]).slice(0,100).map(x=>clean(x,500)));
  const problems=styleFix.styleProblems(sections,pageText).filter(p=>!skip.has(p.id+'|'+p.sentence));
  // Repairs already made for this check (also after a reload) come from memory: no new AI call, no use counted.
  const key=p=>row.id+'|'+p.id+'|'+p.sentence,known=problems.filter(p=>styleCache.has(key(p))),fresh=problems.filter(p=>!styleCache.has(key(p)));
  const cachedFixes=known.map(p=>styleCache.get(key(p))).filter(Boolean);
  if(!fresh.length)return res.set('Cache-Control','no-store').json({success:true,status:problems.length?(cachedFixes.length?'FIXED':'NOT_FIXED'):'NOT_NEEDED',fixes:cachedFixes,problems});
  const n=(styleUses.get(row.id)||0)+1;if(n>5)return res.status(429).json({success:false,status:'LIMIT',problems,error:'The automatic sentence repair limit for this check is reached; change the marked sentences yourself.'});
  styleUses.set(row.id,n);if(styleUses.size>20000)styleUses.clear();
  const model=engineDeps.styleModel!==undefined?engineDeps.styleModel:require('../growth-task-meaning.cjs').geminiModel();
  const freshKeys=new Set(fresh.map(p=>p.id+'|'+p.sentence));
  const out=await styleFix.fixStyleSentences({sections,pageText,language:(row.market&&row.market.language)||'en',model,skip:new Set([...skip,...known.map(p=>p.id+'|'+p.sentence)])});
  // Only a real answer is remembered (an unavailable AI may answer next time).
  if(out.status==='FIXED'||out.status==='NOT_FIXED'){for(const p of out.problems||[])if(freshKeys.has(p.id+'|'+p.sentence))styleCache.set(key(p),(out.fixes||[]).find(f=>f.id===p.id&&f.before===p.sentence)||null);if(styleCache.size>50000)styleCache.clear()}
  // One line per repair call, so a repair that did not happen can be traced (never the text itself).
  console.log('[free-growth] fix-style',out.status,'problems',(out.problems||[]).length,'fixed',(out.fixes||[]).length,'refused',(out.refused||[]).map(r=>r.problem+':'+(r.why||'')).join(',').slice(0,300),out.ai_error||'');
  res.set('Cache-Control','no-store').json({success:true,...out,fixes:[...cachedFixes,...(out.fixes||[])],problems});
 });
 app.get(apiPath+'/checks/:id/package-source',async(req,res)=>{
  const row=await load(req,res);if(!row)return;
  if(row.status!=='DONE')return res.status(409).json({success:false,error:'The check has not finished'});
  try{const html=await readOwnPage(row);if(!html)throw Error('empty');
   const wv=viewOf(row.written),sectionsText=((wv&&wv.sections)||[]).map(x=>(x.h2||'')+' '+(x.paragraphs||[]).join(' ')).join(' ').slice(0,20000);
   const src=cmsPackage.pageSource(html,{url:row.url,sectionsText,focus:searchTermOf(row)||''});
    const checked=await verifyFreeCmsSuggestions(src,{pageUrl:row.url,maxChecks:12});
    src.internal_links=checked.internal_links;src.suggested_link=checked.suggested_link;
    src.internal_link_verification='LIVE_HTTPS_FINAL_200';src.internal_links_checked=checked.checked;
    res.set('Cache-Control','no-store').json({success:true,source:src,voice:cmsPackage.voiceOf({title:src.title,meta:src.meta_description}),cms:cmsPackage.CMS})}
  catch(e){res.status(503).json({success:false,error:'Your page could not be read right now. Try again in a moment.'})}
 });
 app.post(apiPath+'/checks/:id/package',async(req,res)=>{
  const row=await load(req,res);if(!row)return;
  if(row.status!=='DONE')return res.status(409).json({success:false,error:'The check has not finished'});
  const b=req.body||{};
  let html;try{html=await readOwnPage(row)}catch(e){html=''}
  if(!html)return res.status(503).json({success:false,ready:false,messages:[cmsPackage.PLAIN.ORIGINAL_PAGE_SNAPSHOT_REQUIRED]});
  // Free Growth must reject or resolve every chosen URL before shipping it in the CMS package.
  if(b.link&&String(b.link.url||'').trim()){
   const checked=await resolveFreeCmsLink(b.link.url,row.url);
   if(!checked.url)return res.status(409).set('Cache-Control','no-store').json({
    success:false,ready:false,issues:['LINK_DESTINATION_NOT_VERIFIED'],
    messages:['Internal link did not resolve to a direct HTTPS 200 page on this website ('+checked.status+'). Clear the link or select a verified destination.']});
   b.link={...b.link,url:checked.url};
  }
  const term=searchTermOf(row);
  let gscVerifiedTerm=false;
  try{const list=await storage.listGscUploads(pool,row.id),last=list[list.length-1];
   gscVerifiedTerm=!!(last&&last.status==='VERIFIED_FOR_PAGE'&&gscExport.termInExport({queries:last.queries||[]},term))}catch(e){}
  const language=(row.market&&row.market.language)||cmsPackage.pageSource(html).language||'en';
  const out=cmsPackage.buildFreePackage({url:row.url,originalHtml:html,sourceSha256:clean(b.source_sha256,80),written:viewOf(row.written),
   input:b,focusQuery:term,gscVerifiedTerm,language});
  // Not ready is a normal answer (what is still to do), not a server error.
  if(!out.ready)return res.set('Cache-Control','no-store').json({success:false,ready:false,details:(out.blocked_details||[]).map(x=>({code:x.code,text:x.sentence||null,reason:x.reason||''})),issues:out.issues,messages:out.messages,flagged:out.flagged});
  if(b.format==='zip'){const zip=out.zip();
   return res.set('Cache-Control','no-store').set('Content-Type','application/zip').set('Content-Disposition','attachment; filename="cms-package.zip"').send(zip)}
  res.set('Cache-Control','no-store').json({success:true,ready:true,files:out.files.map(f=>f.name),manifest:out.manifest,warnings:out.warnings,published:false});
 });
 app.post(apiPath+'/checks/:id/ai',async(req,res)=>{
  const row=await load(req,res);if(!row)return;
  try{
   const b=req.body||{},engine=String(b.engine||''),text=String(b.text||'');
   if(row.status==='FAILED'||!searchTermOf(row))return res.status(409).json({success:false,error:row.status==='FAILED'?'This check could not finish':'The search term is derived from your page: the AI check is available when the Google part has finished'});
   if(!ai.ENGINE_IDS.has(engine))return res.status(400).json({success:false,error:'Choose the AI system you used'});
   if(!text.trim())return res.status(400).json({success:false,error:'Paste the complete answer first'});
   if(text.length>ai.MAX_PASTE)return res.status(413).json({success:false,error:'This answer is too long; paste only the answer and its sources'});
   if(ai.otherPrompt(text))return res.status(400).json({success:false,error:'This is an answer to the company quick-scan prompt (company profile or QUESTION 1–4), not to the prompt for this search term. Copy the prompt shown here, paste it into a new chat with web search on, and paste that answer.'});
   const parsed=ai.parseAiAnswer(text,{pageUrl:row.url,query:searchTermOf(row),question:(aiQuestionOf(row)||{}).text});
   if(parsed.validation_status==='invalid')return res.status(400).json({success:false,error:parsed.error_message||'This is not an answer to the search term.'});
   {const other=await otherQueryOf(row.id,text,searchTermOf(row),{owner:sessionValid(req),inviteId:row.invite_id});if(other)return res.status(400).json({success:false,error:otherQuestionMessage((ai.ENGINES.find(e=>e.id===engine)||{}).label||engine,other,searchTermOf(row))})}
   await storage.saveAiAnswer(pool,{checkId:row.id,engine,rawText:text,parsed});
   const aiPart=await aiFor(row,{waitGap:true});
   res.json({success:true,engine,parsed:{sources:parsed.sources.length,resources_status:parsed.resources_status,verifiable:parsed.sources_verifiable,own_site_cited:parsed.own_site_cited,exact_page_cited:parsed.exact_page_cited,own_url_mentioned_not_cited:parsed.own_url_mentioned_not_cited},
    ai:{search_term:aiPart.search_term,ai_question:aiPart.ai_question,prompt:aiPart.prompt,engines:aiPart.engines,max_paste:aiPart.max_paste,summary:aiPart.summary,gap:aiPart.gap},
    summary:withAiLimits(row.summary,aiPart)});
  }catch(e){console.error('[free-growth] AI answer failed',e.message);res.status(503).json({success:false,error:'Could not analyse the answer. Please try again.'})}
 });
 // More specific questions for this check (owner 2026-12-20): from your H1, the top 3 Google titles and People also ask,
 // each searched once and labelled fits / partly / another audience. Made once per check (3 searches); the model only
 // with approved access, as for the automatic customer question; otherwise shared words label them.
 const questionRuns=new Set();
 app.post(apiPath+'/checks/:id/questions',async(req,res)=>{
  const row=await load(req,res);if(!row)return;
  if(row.status!=='DONE'||!row.report)return res.status(409).json({success:false,error:'Research has not finished'});
  if(row.report.question_choice)return res.json({success:true,question_choice:row.report.question_choice});
  if(questionRuns.has(row.id))return res.status(409).json({success:false,error:'The questions are being made.'});
  questionRuns.add(row.id);
  try{
   const m=row.market||null,first=String(m&&m.countries&&m.countries[0]||'US').toUpperCase(),us=first==='US';
   const {glOf}=require('../growth-search-locale.cjs'),{DEFAULT_LANGUAGE}=require('../rank-free/engine.cjs');
   const gl=us?'us':glOf(first),hl=us?'en':(m&&m.language||DEFAULT_LANGUAGE[gl]||'en');
   const lookup=engineDeps.searchLive||require('../growth-public-search-discovery.cjs').discoverGrowthCompetitorsWithFallback;
   const market=m&&m.location?{states:us?require('../growth-serp-quality.cjs').statesIn(m.location):[],country:gl,...(us?{}:{gl,hl}),location:m.location,source:'VISITOR_SELECTED_SEARCH_LOCATION'}:null;
   const search=q=>lookup({query:q,ownUrl:row.url,...(market?{market}:{})});
   const approved=row.access_label==='admin'||!!row.invite_id;
   const model=approved?(engineDeps.questionModel!==undefined?engineDeps.questionModel:require('../growth-task-meaning.cjs').geminiModel()):null;
   const choice=await require('./question-choice.cjs').choose({report:row.report,query:searchTermOf(row),search,model,language:m&&m.language||''});
   if(typeof storage.saveQuestionChoice==='function')await storage.saveQuestionChoice(pool,{checkId:row.id,choice});
   res.json({success:true,question_choice:choice});
  }catch(e){console.error('[free-growth] questions failed',e.message);res.status(503).json({success:false,error:'Could not make questions. Please try again.'})}
  finally{questionRuns.delete(row.id)}
 });
 app.post(apiPath+'/checks/:id/hire',async(req,res)=>{
  const row=await load(req,res);if(!row)return;
  try{
   const b=req.body||{};
   const name=clean(b.name,120),email=clean(b.email,200).toLowerCase();
   if(!name)return res.status(400).json({success:false,error:'Enter your name'});
   if(!EMAIL.test(email))return res.status(400).json({success:false,error:'Enter a valid email address'});
   if(b.consent!==true)return res.status(400).json({success:false,error:'Please tick the contact box'});
   const saved=await storage.createHireRequest(pool,{checkId:row.id,name,email,company:clean(b.company,200),phone:clean(b.phone,40),message:clean(b.message,2000)});
   if(config.hireWebhook&&typeof fetchImpl==='function'){
    fetchImpl(config.hireWebhook,{method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(8000),
     body:JSON.stringify({text:`New Growth hire request from ${name} <${email}> for ${row.url} (${row.decision||row.status}) via ${row.access_label||'unknown key'}`,access_label:row.access_label||null,
      name,email,company:clean(b.company,200),url:row.url,search_term:row.query||null,decision:row.decision})})
     .catch(e=>console.warn('[free-growth] hire webhook failed',String(e&&e.code||'unknown')));
   }
   res.json({success:true,id:saved.id});
  }catch(e){console.error('[free-growth] hire failed',e.message);res.status(503).json({success:false,error:'Could not send your request. Please try again.'})}
 });

 // Admin: off unless GROWTH_FREE_ADMIN_KEY (16+ characters) is set. Scripts send the
 // key in the x-admin-key header; the admin page logs in once and gets a signed,
 // HttpOnly, SameSite=Strict session cookie (12 hours). Changing the key ends all sessions.
 const SESSION='gf_admin',SESSION_MS=12*3600*1000;
 const sign=exp=>crypto.createHmac('sha256',config.adminKey).update('growth-free-admin|'+exp).digest('base64url');
 const readCookie=(req,name)=>{for(const part of String(req.headers&&req.headers.cookie||'').split(';')){const i=part.indexOf('=');if(i>0&&part.slice(0,i).trim()===name)return part.slice(i+1).trim()}return ''};
 function sessionValid(req){return ownerSessionValid(req,config.adminKey)}
 const admin=(req,res)=>{
  const header=req.get?.('x-admin-key')||req.headers?.['x-admin-key'];
  const viaKey=!!config.adminKey&&!!header&&store.sameKey(config.adminKey,header);
  const viaSession=!viaKey&&sessionValid(req);
  // Cookie-based writes need a custom header, which another website cannot send (CSRF).
  if(!(viaKey||(viaSession&&(req.method==='GET'||req.get?.('x-requested-with')==='growth-free-admin')))){res.status(404).json({success:false,error:'Not found'});return false}
  return true;
 };
 const attempts=new Map();
 if(typeof app.post==='function'){
  app.post(apiPath+'/admin/login',(req,res)=>{
   if(!config.adminKey)return res.status(404).json({success:false,error:'Not found'});
   const ip=String(req.ip||''),now=Date.now(),a=attempts.get(ip)||{n:0,reset:now+15*60000};
   if(now>a.reset){a.n=0;a.reset=now+15*60000}
   if(a.n>=10)return res.status(429).json({success:false,error:'Too many attempts. Try again in 15 minutes.'});
   if(!store.sameKey(config.adminKey,req.body&&req.body.key)){a.n++;attempts.set(ip,a);if(attempts.size>5000)attempts.clear();return res.status(401).json({success:false,error:'Wrong admin key'})}
   attempts.delete(ip);
   const exp=String(now+SESSION_MS);
   res.set('Set-Cookie',`${SESSION}=${exp}.${sign(exp)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_MS/1000}${req.secure?'; Secure':''}`);
   res.json({success:true,expires_at:new Date(Number(exp)).toISOString()});
  });
  app.post(apiPath+'/admin/logout',(req,res)=>{
   res.set('Set-Cookie',`${SESSION}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${req.secure?'; Secure':''}`);res.json({success:true});
  });
  // The owner's own checks: no daily limits (results are still cached for 24 hours).
  app.post(apiPath+'/admin/run',async(req,res)=>{
   if(!admin(req,res))return;
   try{
    const b=req.body||{};
    const v=validatePublicUrl(b.url);if(v.error)return res.status(400).json({success:false,error:v.error});
    await storage.ensureTables(pool);
    const market=readMarket(b,res);if(market===undefined)return;
    const aiAnswers=readAiAnswers(b,res);if(aiAnswers===undefined)return;
    await start(res,{email:'owner',url:v.url,host:v.host,query:clean(b.query,300),market,aiAnswers},{accessLabel:'admin',fresh:b.fresh===true});
   }catch(e){console.error('[free-growth] admin run failed',e.message);res.status(503).json({success:false,error:'Temporarily unavailable'})}
  });
  app.post(apiPath+'/admin/invites',async(req,res)=>{
   if(!admin(req,res))return;
   const b=req.body||{};
   const label=clean(b.label,80);
   if(!label)return res.status(400).json({success:false,error:'Give the invitation a name (who is it for?)'});
   const emailLock=b.email_lock?clean(b.email_lock,200).toLowerCase():null;
   if(emailLock&&!EMAIL.test(emailLock))return res.status(400).json({success:false,error:'Enter a valid email address or leave it empty'});
   const maxChecks=Math.min(Math.max(int(b.max_checks,3),1),50),days=Math.min(Math.max(int(b.days,7),1),90);
   try{
    await storage.ensureTables(pool);
    const inv=await storage.createInvite(pool,{label,emailLock,maxChecks,days});
    const origin=`${req.protocol}://${req.get('host')}`;
    res.json({success:true,invite:{...inv,token:undefined,status:store.inviteStatus(inv)},
     link:`${origin}${basePath}?invite=${encodeURIComponent(inv.token)}`,
     note:'Copy this link now: only a fingerprint is stored, the link cannot be shown again.'});
   }catch(e){console.error('[free-growth] invite failed',e.message);res.status(503).json({success:false,error:'Temporarily unavailable'})}
  });
  app.post(apiPath+'/admin/invites/:id/delete',async(req,res)=>{
   if(!admin(req,res))return;
   const id=String(req.params.id);
   if(!/^[1-9][0-9]{0,12}$/.test(id)||req.body?.confirm!=='DELETE')return res.status(400).json({success:false,error:'Invalid invitation or confirmation'});
   try{await storage.ensureTables(pool);
    const r=await pool.query('DELETE FROM growth_free_invites WHERE id=$1 AND revoked_at IS NOT NULL RETURNING id',[id]);
    res.status(r.rowCount?200:409).json({success:!!r.rowCount,...(r.rowCount?{}:{error:'Only withdrawn invitations can be deleted'})});
   }catch(e){res.status(503).json({success:false,error:'Temporarily unavailable'})}
  });
  app.post(apiPath+'/admin/invites/:id/revoke',async(req,res)=>{
   if(!admin(req,res))return;
   if(!/^[1-9][0-9]{0,12}$/.test(String(req.params.id)))return res.status(400).json({success:false,error:'Invalid invitation'});
   try{await storage.ensureTables(pool);const r=await storage.revokeInvite(pool,Number(req.params.id));
    res.status(r?200:404).json({success:!!r,...(r?{}:{error:'Not found or already withdrawn'})})}
   catch(e){res.status(503).json({success:false,error:'Temporarily unavailable'})}
  });
 }
 app.get(apiPath+'/admin/firecrawl-usage',async(req,res)=>{
  if(!admin(req,res))return;
  res.set('Cache-Control','private, no-store');
  const {dashboard}=require('../firecrawl-owner-dashboard.cjs');
  const {firecrawlManager}=require('../firecrawl-manager.cjs');
  return res.json(await dashboard({manager:firecrawlManager}));
 });
 app.get(apiPath+'/admin/invites',async(req,res)=>{
  if(!admin(req,res))return;
  try{await storage.ensureTables(pool);res.set('Cache-Control','no-store').json({success:true,invites:(await storage.listInvites(pool)).map(i=>({...i,status:store.inviteStatus(i)}))})}
  catch(e){res.status(503).json({success:false,error:'Temporarily unavailable'})}
 });
 app.get(basePath+'/admin',(req,res)=>res.set('Cache-Control','no-store').set('Content-Security-Policy',"frame-ancestors 'none'").type('html').send(adminPage(config,apiPath,basePath,sessionValid(req))));
 app.get(apiPath+'/admin/leads',async(req,res)=>{
  if(!admin(req,res))return;
  // Each check links to its result (owner 2026-11-21: reopen an old result, set its publication date there). Owner session only.
  try{await storage.ensureTables(pool);const d=await storage.listLeads(pool);
   const checks=(d.checks||[]).map(({access_key,...c})=>({...c,result_url:c.public_id&&access_key?basePath+'/r/'+encodeURIComponent(c.public_id)+'?k='+encodeURIComponent(access_key):null,
    published_on:c.published_on||null,reminder_due_at:c.reminder_due_at||null}));
   res.set('Cache-Control','no-store').json({success:true,...d,checks})}
  catch(e){res.status(503).json({success:false,error:e.message})}
 });
 app.get(apiPath+'/admin/hire-requests',async(req,res)=>{
  if(!admin(req,res))return;
  try{await storage.ensureTables(pool);
   const rows=(await pool.query("SELECT h.id::text,h.name,h.email,h.company,h.phone,h.message,h.status,h.created_at,c.url,c.decision FROM growth_free_hire_requests h LEFT JOIN growth_free_checks c ON c.id=h.check_id ORDER BY h.created_at DESC,h.id DESC")).rows;
   res.set('Cache-Control','private, no-store').json({success:true,rows,active:rows.filter(h=>['NEW','IN_PROGRESS'].includes(h.status)).length});
  }catch(e){res.status(503).json({success:false,error:'Hire requests unavailable'})}
 });
 app.post(apiPath+'/admin/hire-requests/status',async(req,res)=>{
  if(!admin(req,res))return;const b=req.body||{};
  if(typeof b.id!=='string'||!/^[1-9][0-9]{0,17}$/.test(b.id)||!['NEW','IN_PROGRESS','COMPLETED','ARCHIVED'].includes(b.status))return res.status(400).json({success:false,error:'Invalid status or ID'});
  try{await storage.ensureTables(pool);const r=await pool.query('UPDATE growth_free_hire_requests SET status=$2 WHERE id=$1 RETURNING id',[b.id,b.status]);res.status(r.rowCount?200:404).json({success:!!r.rowCount})}catch(e){res.status(503).json({success:false,error:'Status unavailable'})}
 });
 app.post(apiPath+'/admin/reminder-calendar',async(req,res)=>{
  if(!admin(req,res))return;
  if(!config.reminderCalendarEnabled)return res.status(404).json({success:false,error:'Calendar disabled'});
  res.set('Cache-Control','private, no-store').set('Referrer-Policy','no-referrer');
  const action=req.body?.action;
  if(!['rotate','revoke'].includes(action))return res.status(400).json({success:false,error:'Invalid action'});
  try{
   await storage.ensureTables(pool);
   if(action==='revoke'){await pool.query('DELETE FROM growth_free_calendar_subscription');return res.json({success:true})}
   const key=crypto.randomBytes(32).toString('base64url'),hash=crypto.createHash('sha256').update(key).digest('hex');
   const origin=new URL(publicBase()).origin;
   if(!origin.startsWith('https://'))return res.status(503).json({success:false,error:'HTTPS public URL required'});
   await pool.query('INSERT INTO growth_free_calendar_subscription(singleton,token_hash) VALUES(TRUE,$1) ON CONFLICT(singleton) DO UPDATE SET token_hash=EXCLUDED.token_hash,created_at=NOW()',[hash]);
   res.json({success:true,url:origin+apiPath+'/reminder-calendar.ics?key='+encodeURIComponent(key)});
  }catch(e){res.status(503).json({success:false,error:'Calendar unavailable'})}
 });
 app.get(apiPath+'/reminder-calendar.ics',async(req,res)=>{
  if(!config.reminderCalendarEnabled)return res.status(404).set('Cache-Control','private, no-store').end();
  res.set('Cache-Control','private, no-store').set('Referrer-Policy','no-referrer').set('X-Robots-Tag','noindex, nofollow').set('X-Content-Type-Options','nosniff');
  const key=req.query?.key;
  if(!config.adminKey||typeof key!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(key))return res.status(404).end();
  try{
   await storage.ensureTables(pool);
   const hash=crypto.createHash('sha256').update(key).digest('hex');
   const sub=(await pool.query('SELECT token_hash FROM growth_free_calendar_subscription WHERE singleton=TRUE')).rows[0];
   if(!sub||!store.sameKey(sub.token_hash,hash))return res.status(404).end();
   const rows=(await pool.query("SELECT public_id,email,emails,access_label,invite_id,url,host,query,reminder_due_at FROM growth_free_checks WHERE status='DONE' AND reminder_due_at IS NOT NULL AND reminder_sent_at IS NULL AND reminder_opt_out_at IS NULL AND reminder_attempts<3 AND reminder_dispatch_state IS NULL ORDER BY reminder_due_at,id")).rows;
   res.type('text/calendar; charset=utf-8').send(require('./reminder-calendar.cjs').buildCalendar(rows));
  }catch(e){res.status(503).end()}
 });
 app.get(apiPath+'/admin/rank-signups',async(req,res)=>{
  if(!admin(req,res))return;
  try{await storage.ensureTables(pool);const row=(await pool.query('SELECT COUNT(*)::int AS unseen FROM rank_free_accounts a WHERE NOT EXISTS(SELECT 1 FROM growth_free_rank_signup_seen s WHERE s.account_id=a.id)')).rows[0];
   res.set('Cache-Control','private, no-store').json({success:true,unseen:row.unseen});
  }catch(e){res.status(503).json({success:false,error:'Signup count unavailable'})}
 });
 app.post(apiPath+'/admin/rank-signups/seen',async(req,res)=>{
  if(!admin(req,res))return;const ids=req.body?.ids;
  if(!Array.isArray(ids)||!ids.length||ids.length>500||ids.some(id=>typeof id!=='string'||!/^[1-9][0-9]{0,17}$/.test(id)))return res.status(400).json({success:false,error:'Invalid signup IDs'});
  try{await storage.ensureTables(pool);const r=await pool.query('INSERT INTO growth_free_rank_signup_seen(account_id) SELECT id FROM rank_free_accounts WHERE id=ANY($1::bigint[]) ON CONFLICT(account_id) DO NOTHING',[ids]);res.json({success:true,seen:r.rowCount})}
  catch(e){res.status(503).json({success:false,error:'Acknowledgement unavailable'})}
 });
 app.get(apiPath+'/admin/email-overview',async(req,res)=>{
  if(!admin(req,res))return;const source=String(req.query?.source||'');
  if(!['rank','growth','gsc'].includes(source))return res.status(400).json({success:false,error:'Invalid source'});
  try{
   let rows=[],note='';
   const date=x=>x?new Date(x).toISOString():'—';
   if(source==='growth'){
    await storage.ensureTables(pool);
    const records=(await pool.query("SELECT id,email,emails,access_label,invite_id,url,host,status,published_on,reminder_due_at,reminder_sent_at,reminder_opt_out_at,reminder_attempts,reminder_dispatch_state FROM growth_free_checks WHERE reminder_due_at IS NOT NULL ORDER BY reminder_due_at,id")).rows;
    rows=records.flatMap(r=>reminders.recipientsOf(r).map(email=>({email,host:r.host,url:r.url,module:'Free Growth',due_at:r.reminder_due_at,status:r.reminder_opt_out_at?'Stopped':r.reminder_sent_at?'Sent':r.reminder_dispatch_state?'Awaiting delivery confirmation':r.reminder_attempts>=3?'Failed':r.status!=='DONE'?'Not ready':'Scheduled',detail:'Published '+date(r.published_on)+' · Due '+date(r.reminder_due_at)+' · Sent '+date(r.reminder_sent_at)})));
    note='Measurement reminders from Free Growth and Tracker Growth, grouped by website. Dates in UTC. Only saved reminders appear; a published page without a reminder is not scheduled.';
    try{
     const trackerTables=(await pool.query("SELECT to_regclass('tracker_growth_reminders') IS NOT NULL AND to_regclass('tracker_growth_publications') IS NOT NULL AND to_regclass('tracker_pages') IS NOT NULL AND to_regclass('tracker_clients') IS NOT NULL AS available")).rows[0];
     if(trackerTables.available){
      const tracker=(await pool.query(`SELECT r.id,r.emails,r.due_at,r.sent_at,r.attempts,g.published_at,g.query,p.url,c.status AS client_status
       FROM tracker_growth_reminders r JOIN tracker_growth_publications g ON g.id=r.publication_id AND g.tracker_client_id=r.tracker_client_id
       JOIN tracker_pages p ON p.id=g.tracker_page_id AND p.tracker_client_id=g.tracker_client_id
       JOIN tracker_clients c ON c.id=r.tracker_client_id ORDER BY r.due_at,r.id`)).rows;
      for(const r of tracker){
       let host;try{host=new URL(r.url).hostname.toLowerCase().replace(/^www\\./,'')}catch(e){host=r.url||'Unknown website'}
       for(const email of (Array.isArray(r.emails)?r.emails:[])){
        rows.push({email,host,url:r.url,module:'Tracker Growth',due_at:r.due_at,status:r.sent_at?'Sent':r.attempts>=3?'Failed':['deleted','paused','disabled'].includes(r.client_status)?'Stopped':'Scheduled',detail:'Published '+date(r.published_at)+' · Due '+date(r.due_at)+' · Sent '+date(r.sent_at)+' · Query '+(r.query||'—')});
       }
      }
     }else note+=' Tracker Growth tables are not available on this instance.';
    }catch(e){note+=' Tracker Growth could not be loaded; Free Growth results remain available.'}
    rows.sort((a,b)=>new Date(a.due_at)-new Date(b.due_at));
   }else if(source==='rank'){
    await storage.ensureTables(pool);
    const records=(await pool.query("SELECT a.id::text AS id,a.email,a.created_at,a.verified_at,a.opted_out_at,a.marketing_consent,(s.account_id IS NULL) AS is_new,p.host,p.last_digest_at,p.digest_fail_at,p.digest_fail_count,COUNT(k.id) FILTER (WHERE k.active)::int AS active_keywords,MAX(k.next_check_at) FILTER (WHERE k.active) AS last_next_check FROM rank_free_accounts a LEFT JOIN growth_free_rank_signup_seen s ON s.account_id=a.id LEFT JOIN rank_free_projects p ON p.account_id=a.id LEFT JOIN rank_free_keywords k ON k.project_id=p.id GROUP BY a.id,p.id,s.account_id ORDER BY (s.account_id IS NULL) DESC,a.created_at DESC")).rows;
    rows=records.map(r=>({id:r.id,is_new:r.is_new,email:r.email,host:r.host,status:r.opted_out_at?'Stopped':!r.verified_at?'Unconfirmed':!r.active_keywords?'No active keywords':'Active',detail:'Signed up '+date(r.created_at)+' · Keywords '+r.active_keywords+' · Tips '+(r.marketing_consent?'yes':'no')+' · Last digest round closed '+date(r.last_digest_at)+' · Latest next keyword check '+date(r.last_next_check)+(r.digest_fail_at?' · Failed attempts '+r.digest_fail_count:'')}));
    note='Rank Tracker digest recipients. A digest is sent after a full keyword round. The round-close timestamp is not proof of delivery, and next keyword check is not an exact email schedule. Tips consent is separate.';
   }else{
    const records=(await pool.query("SELECT site,created_at,expires_at,revoked_at FROM gsc_reports ORDER BY created_at DESC")).rows;
    rows=records.map(r=>({host:r.site,url:r.site,status:r.revoked_at?'Revoked':new Date(r.expires_at)<=new Date()?'Expired':'Report active',detail:'Report created '+date(r.created_at)+' · Expires '+date(r.expires_at)}));
    note='GSC Audit report records. The report table does not store recipient emails or an automatic email schedule; these are not verified mailing recipients.';
   }
   res.set('Cache-Control','private, no-store').json({success:true,rows,note});
  }catch(e){res.status(503).json({success:false,error:'Email overview unavailable'})}
 });
 app.get(apiPath+'/admin/research-history',async(req,res)=>{
  if(!admin(req,res))return;
  try{await storage.ensureTables(pool);
   const rows=(await pool.query("SELECT id::text, public_id, access_key, email, host, url, query, status, decision, error_code, access_label, created_at, published_on, reminder_due_at, writing_since FROM growth_free_checks ORDER BY created_at DESC,id DESC")).rows.map(({access_key,...c})=>({...c,result_url:c.public_id&&access_key?basePath+'/r/'+encodeURIComponent(c.public_id)+'?k='+encodeURIComponent(access_key):null}));
   res.set('Cache-Control','private, no-store').json({success:true,rows});
  }catch(e){res.status(503).json({success:false,error:'Research history unavailable'})}
 });
 app.post(apiPath+'/admin/research-history/delete',async(req,res)=>{
  if(!admin(req,res))return;
  const b=req.body||{};
  if(b.confirm!=='DELETE'||!Array.isArray(b.ids)||!b.ids.length||b.ids.some(id=>typeof id!=='string'||!/^[1-9][0-9]{0,17}$/.test(id)))return res.status(400).json({success:false,error:'Valid check IDs and confirmation required'});
  try{await storage.ensureTables(pool);
   const result=await pool.query(`WITH removed AS (
    DELETE FROM growth_free_checks WHERE id=ANY($1::bigint[]) AND status IN ('DONE','FAILED') AND writing_since IS NULL
    RETURNING id,email,marketing_consent,created_at,url,query,market,report
   ), snapshot AS (
    SELECT LOWER(email) AS email,BOOL_OR(marketing_consent) AS tips,MIN(created_at) AS created_at,MAX(created_at) AS last_at,
     (ARRAY_AGG(url ORDER BY created_at DESC,id DESC))[1] AS url,
     (ARRAY_AGG(query ORDER BY created_at DESC,id DESC))[1] AS query,
     (ARRAY_AGG(UPPER(COALESCE(market->'countries'->>0,report->'search_discovery'->'search_locale'->>'gl','')) ORDER BY created_at DESC,id DESC))[1] AS country,
     (ARRAY_AGG(COALESCE(market->>'language',report->'search_discovery'->'search_locale'->>'hl','') ORDER BY created_at DESC,id DESC))[1] AS language
    FROM removed WHERE COALESCE(email,'')<>'' GROUP BY LOWER(email)
   ), retained AS (
    INSERT INTO growth_free_retained_contacts AS c(email,tips,created_at,last_at,url,query,country,language)
     SELECT email,tips,created_at,last_at,url,query,country,language FROM snapshot ORDER BY email
    ON CONFLICT(email) DO UPDATE SET tips=c.tips OR EXCLUDED.tips,created_at=LEAST(c.created_at,EXCLUDED.created_at),
     last_at=GREATEST(c.last_at,EXCLUDED.last_at),
     url=CASE WHEN EXCLUDED.last_at>=c.last_at THEN EXCLUDED.url ELSE c.url END,
     query=CASE WHEN EXCLUDED.last_at>=c.last_at THEN EXCLUDED.query ELSE c.query END,
     country=CASE WHEN EXCLUDED.last_at>=c.last_at THEN EXCLUDED.country ELSE c.country END,
     language=CASE WHEN EXCLUDED.last_at>=c.last_at THEN EXCLUDED.language ELSE c.language END RETURNING email
   ) SELECT COUNT(*)::int AS deleted FROM removed`,[Array.from(new Set(b.ids))]);
   res.set('Cache-Control','private, no-store').json({success:true,deleted:result.rows[0].deleted});
  }catch(e){res.status(503).json({success:false,error:'Research deletion unavailable'})}
 });
 app.get(apiPath+'/admin/leads.csv',async(req,res)=>{
  if(!admin(req,res))return;
  try{
   await storage.ensureTables(pool);const {checks,hires}=await storage.listLeads(pool,{limit:5000});
   const cell=x=>{const s=String(x==null?'':x instanceof Date?x.toISOString():x);return /^[=+\-@]/.test(s)?`"'${s.replace(/"/g,'""')}"`:`"${s.replace(/"/g,'""')}"`};
   const lines=[['type','created_at','email','name','company','phone','url','search_term','decision','status','message','marketing_consent'].join(','),
    ...hires.map(h=>['hire',h.created_at,h.email,h.name,h.company,h.phone,h.url,h.query,h.decision,h.status,h.message,''].map(cell).join(',')),
    ...checks.map(c=>['check',c.created_at,c.email,'','','',c.url,c.query,c.decision,c.status,'',c.marketing_consent].map(cell).join(','))];
   res.set('Cache-Control','no-store').set('Content-Disposition','attachment; filename="growth-free-leads.csv"').type('text/csv').send(lines.join('\n'));
  }catch(e){res.status(503).json({success:false,error:e.message})}
 });
 if(typeof app.post==='function')app.post(apiPath+'/admin/forget',async(req,res)=>{
  if(!admin(req,res))return;
  const email=clean(req.body&&req.body.email,200).toLowerCase();
  if(!EMAIL.test(email))return res.status(400).json({success:false,error:'Enter a valid email address'});
  try{await storage.ensureTables(pool);res.json({success:true,deleted:await storage.forgetEmail(pool,email)})}
  catch(e){res.status(503).json({success:false,error:e.message})}
 });
 // Contacts per country (rank tracker and Free Growth only): list, CSV, delete one, delete the whole selection.
 const contactQuery=q=>({source:contacts.SOURCES.includes(String(q.source))?String(q.source):'rank',country:String(q.country||'').toUpperCase()==='NONE'?'NONE':contacts.countryOf(q.country),tipsOnly:q.tips==='1'||q.tips===true});
 app.get(apiPath+'/admin/contacts',async(req,res)=>{
  if(!admin(req,res))return;
  try{res.set('Cache-Control','no-store').json({success:true,...await contacts.listContacts(pool,contactQuery(req.query||{}))})}
  catch(e){res.status(503).json({success:false,error:e.message})}
 });
 app.get(apiPath+'/admin/contacts.csv',async(req,res)=>{
  if(!admin(req,res))return;
  try{const q=contactQuery(req.query||{}),list=await contacts.listContacts(pool,q);
   res.set('Cache-Control','no-store').set('Content-Disposition','attachment; filename="contacts-'+q.source+'-'+(q.country||'all').toLowerCase()+(q.tipsOnly?'-tips':'')+'.csv"').type('text/csv').send(contacts.toCsv(q.source,list.rows))}
  catch(e){res.status(503).json({success:false,error:e.message})}
 });
 if(typeof app.post==='function'){
  app.post(apiPath+'/admin/contacts/delete',async(req,res)=>{
   if(!admin(req,res))return;
   const b=req.body||{},source=String(b.source||'');if(!contacts.SOURCES.includes(source))return res.status(400).json({success:false,error:'Unknown source'});
   try{res.json({success:true,deleted:await contacts.deleteContact(pool,{source,id:b.id})})}catch(e){res.status(503).json({success:false,error:e.message})}
  });
  app.post(apiPath+'/admin/contacts/delete-all',async(req,res)=>{
   if(!admin(req,res))return;
   const b=req.body||{};if(!contacts.SOURCES.includes(String(b.source||'')))return res.status(400).json({success:false,error:'Unknown source'});
   // Irreversible: the owner types DELETE.
   if(b.confirm!=='DELETE')return res.status(400).json({success:false,error:'Type DELETE to confirm'});
   try{res.json({success:true,deleted:await contacts.deleteSelection(pool,contactQuery(b))})}catch(e){res.status(503).json({success:false,error:e.message})}
  });
 }
 return {config,idle:()=>Promise.all([...jobs]),queueLength:()=>queue.length,sendDueReminders:sendDue};
}

module.exports={registerFreeGrowth,freeGrowthConfig,parseAccessKeys,competitorsOf};
