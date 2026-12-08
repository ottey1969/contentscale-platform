'use strict';
// ContentScale in the WordPress editor (owner 2026-12-07: "a WordPress plugin of my tools", version 1: score, core answer
// and positions per page, built right away). The ContentScale Connect plugin, on a site paired in WP Connect, asks for one
// of its own public pages:
//   page  — the GRAAF ContentScore (the platform's own scan), the page's core answer and what holds it back, its question,
//           and its Google positions when the page tracker follows it;
//   draft — a better core answer written from the page's own text only (never placed on the page; the editor decides);
//   track — follow the page in the page tracker (Serper.dev, every other day, within the tracker's budget).
// Every request is signed with the site's pairing secret over label "cs-insights", a timestamp within 120 seconds, the site
// id, the action and the fields it uses (url, country, language) — not over raw JSON, which PHP and Node encode differently. Only the site's own host. The logic, prompts and keys stay on this server; the answer holds no internal
// data (no prompts, costs or usage). Limits per site per day.
const {createHmac,timingSafeEqual}=require('node:crypto');
const P=require('./growth-tests/planner.cjs');
const DL=require('./growth-tests/drafts.cjs');
const E=require('./page-tracker/engine.cjs');
const {mainText}=require('./growth-free/no-rewrite.cjs');
const {fetchPublicGrowthHtml}=require('./growth-public-html-reader.cjs');
const {wordpressCredentialStore}=require('./growth-wordpress-credentials.cjs');
const {accountSecret}=require('./wp-plugin-accounts.cjs');

const LIMITS={page:60,draft:20,track:10,SCAN_CACHE_MS:24*3600000,SKEW_S:120};
// The free, self-service connection (src/wp-plugin-accounts.cjs): smaller limits per site, and a ceiling per day for all free
// sites together, so free use can never eat the owner's credits.
const FREE={page:20,draft:5,track:5,pages:3,all:{page:500,draft:100,track:50}};
const LABEL='cs-insights';
const hostOf=u=>{try{return new URL(u).hostname.toLowerCase().replace(/^www\./,'')}catch{return ''}};
const norm=t=>String(t||'').replace(/\s+/g,' ').trim();
const words=t=>norm(t).split(' ').filter(Boolean).length;

const message=({timestamp,siteId,action,url,country='',language=''})=>[LABEL,timestamp,siteId,action,url,country,language].join('\n');
function sign(secret,fields){return createHmac('sha256',secret).update(message(fields)).digest('hex')}
function signatureOk(secret,{signature,...fields},nowS){const {timestamp}=fields;
 if(!secret||String(secret).length<32||!/^[0-9]{10}$/.test(String(timestamp))||Math.abs(nowS-Number(timestamp))>LIMITS.SKEW_S)return false;
 if(!/^[a-f0-9]{64}$/.test(String(signature)))return false;
 const want=Buffer.from(sign(secret,fields),'hex'),got=Buffer.from(String(signature),'hex');
 return want.length===got.length&&timingSafeEqual(want,got);
}
// What holds the current core answer back, in plain terms (the same rules as the drafts of the test log).
function answerIssues(answer,question){
 const a=norm(answer),out=[];
 if(!a)return ['No answer paragraph found at the top of the page: add one short paragraph that answers the question directly.'];
 const n=words(a.replace(/^(kort antwoord|kort gezegd|short answer|in short|respuesta corta)\s*:\s*/i,''));
 if(n<30)out.push('Short ('+n+' words): 40 to 60 words give AI answers enough to quote.');
 if(n>80)out.push('Long ('+n+' words): 40 to 60 words are quoted more easily.');
 if(/\b(dit artikel|deze gids|this article|this guide|este art[ií]culo|esta gu[ií]a)\b/i.test(a))out.push('It announces the article instead of answering.');
 const first=a.split(/(?<=[.!?])\s/)[0]||a,qt=[...E.tokens(question)];
 if(qt.length&&!qt.some(w=>E.tokens(first).has(w)))out.push('The first sentence does not name the subject of the question ('+question+').');
 return out;
}

// A page in the top 3 of Google for one of its searches (owner 2026-12-08: his #1 page fell to #26 after names were added
// to its answer paragraph, and took weeks to come back). The box warns first and writes only after the editor confirms.
const TOP=3;
function guardOf(questions){
 const best=(questions||[]).filter(q=>Number.isInteger(q&&q.now)&&q.now>=1&&q.now<=TOP).sort((a,b)=>a.now-b.now)[0];
 if(!best)return null;
 return {position:best.now,query:best.query,text:'This page is #'+best.now+' for “'+best.query+'” in Google. A new core answer can cost that position, '+
  'and getting it back can take weeks. Change it only when Google shows an AI Overview for this search and does not cite this page. '+
  'Then change one sentence at a time, note the date and watch the position for two to four weeks.'};
}
// What a draft changes compared with the current answer: words in and out, names it adds, and whether it says the same.
// Words as written (accents kept for the editor), compared without case and accents; stop words of E.tokens left out,
// negations kept ("no es" is the opposite of "es").
const NEGATION=new Set(['no','not','niet','geen','nunca','never','nooit','sin','without','zonder']);
const fold=w=>w.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'');
const wordsOf=t=>{const keep=E.tokens(t),m=new Map();
 for(const w of norm(t).match(/[\p{L}\p{N}]+/gu)||[]){const k=fold(w);if((NEGATION.has(k)||k.length>=3&&keep.has(k))&&!m.has(k))m.set(k,w.toLowerCase())}
 return m};
// Names: runs of capitalised words ("Google AI Overviews"). At the start of a sentence a word counts only when it looks
// like a name (an inner capital or digit, "ChatGPT") or a name follows it. A short acronym alone ("IA", "GEO") is an
// ordinary word of the topic, not a name.
function namesOf(t){
 const out=[];
 for(const sentence of norm(t).split(/(?<=[.!?])\s+/)){
  let run=[];
  const flush=()=>{if(run.some(w=>!/^\p{Lu}{1,3}$/u.test(w)))out.push(run.join(' '));run=[]};
  const ws=sentence.split(' '),clean=w=>w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu,''),cap=c=>/^\p{Lu}/u.test(c);
  ws.forEach((w,i)=>{
   const c=clean(w),first=i===0;
   const nameLike=cap(c)&&(!first||/\p{Lu}|\p{N}/u.test(c.slice(1))||(!/[,;.!?:)]$/.test(w)&&cap(clean(ws[i+1]||''))));
   if(nameLike){run.push(c);if(/[,;.!?:)]$/.test(w))flush()}else flush();
  });
  flush();
 }
 return out;
}
function changesOf(before,after){
 const b=wordsOf(before),a=wordsOf(after),known=new Set([...b.keys()]);
 const added=[...a].filter(([k])=>!b.has(k)).map(([,w])=>w),removed=[...b].filter(([k])=>!a.has(k)).map(([,w])=>w);
 // A name is new unless all its words are already in the current answer ("AI Overviews de Google" ~ "Google AI Overviews").
 const new_names=[...new Set(namesOf(after))].filter(n=>!n.split(' ').every(w=>known.has(fold(w))||w.length<=2&&norm(before).includes(w)));
 const negated=[...added,...removed].some(w=>NEGATION.has(fold(w)));
 const verdict=!new_names.length&&!negated&&added.length+removed.length<=6?'same':'changed',notes=[],warnings=[];
 if(verdict==='same')notes.push('Your current answer already says this: the draft changes only a few words. No change is needed.');
 if(new_names.length)warnings.push('The draft adds names your current answer does not have: '+new_names.join(', ')+'. A list of names changes what Google reads as the answer; add them one at a time, if at all.');
 if(negated)warnings.push('The draft adds or removes a negation (“no”, “not”, “niet”): it may say the opposite of your current answer.');
 return {verdict,added,removed,new_names,notes,warnings};
}

// The core answer as the editor box reads it (owner 2026-12-08: "the direct answer must be at the top"). The paragraph
// that defines the subject of the question ("X es …", "X is …") is the answer, not an intro line above it; then what
// stands between the title and that answer is counted, so the box can say when it is not the first block.
const QWORDS=new Set(['que','what','wat','how','hoe','como','why','waarom','por','cual','which','welke','es','son','is','are','zijn','los','las','el','la','un','una','the','an','een','het','de']);
const COPULA=/^(es|son|is|are|zijn|significa|significan|means|mean|betekent)$/i;
const stem=w=>w.length>4?w.replace(/(es|s)$/,''):w;
function coreAnswerOf(html,question){
 const {parse}=require('parse5'),{contentHtml}=require('./growth-wordpress-client-link-audit.cjs');
 const cands=[];
 try{P.walk(parse(contentHtml(String(html||''))),n=>{if(n.tagName==='p'){const t=norm(P.textOf(n));
  if(t.split(' ').length>=15&&!P.BYLINE.test(t)&&!P.META_INTRO.test(t))cands.push(t)}})}catch{}
 const qt=new Set((fold(question).match(/[\p{L}\p{N}]+/gu)||[]).filter(w=>!QWORDS.has(w)).map(stem));
 // Defining: the subject comes first and the verb "is" follows within a few words ("Un AI Overview es …"). A leading
 // question ("¿Qué es un AI Overview?") is skipped; "En esta guía explicamos qué es X" is not a definition.
 const defines=t=>{
  const sentences=t.split(/(?<=[.?!])\s+/);const first=/\?$/.test(sentences[0])&&sentences[1]?sentences[1]:sentences[0];
  const ws=(fold(first).match(/[\p{L}\p{N}]+/gu)||[]).slice(0,8),at=ws.findIndex(w=>COPULA.test(w));
  return qt.size>0&&at>0&&ws.slice(0,at).some(w=>qt.has(stem(w)))};
 const text=(cands.find(t=>P.ANSWER_MARK.test(t))||cands.find(defines)||cands[0]||'');
 return {text:text.slice(0,600),before:text?blocksBefore(html,text):{paragraphs:0,buttons:0}};
}
// Paragraphs and buttons between the page title (H1) and the answer. The site header, menus, sidebars and bylines do not
// count (the post's own <header class="entry-header"> with the H1 does). A paragraph or a block that holds only links is
// a button; links inside text (a byline "Por <a>…</a> · <a>…</a>") are not.
const SITE_HEADER=/(^|\s)(site-header|masthead|site-branding|banner)(\s|$)/i;
function blocksBefore(html,answer){
 const {parse}=require('parse5');const out={paragraphs:0,buttons:0};let started=false,done=false;
 const SKIP=new Set(['nav','footer','aside','script','style','form']);
 const attr=(n,k)=>((n.attrs||[]).find(a=>a.name===k)||{}).value||'';
 const linkText=n=>{let t='';P.walk(n,x=>{if(x.tagName==='a'||x.tagName==='button')t+=' '+P.textOf(x)});return norm(t)};
 const links=n=>{let k=0;P.walk(n,x=>{if((x.tagName==='a'||x.tagName==='button')&&norm(P.textOf(x)))k++});return k};
 const onlyLinks=n=>{const t=norm(P.textOf(n)).replace(/[·|•→←\-–—]/g,'').replace(/\s+/g,'');return t.length>0&&t===linkText(n).replace(/[·|•→←\-–—]/g,'').replace(/\s+/g,'')};
 const visit=n=>{
  if(done||SKIP.has(n.tagName))return;
  if(n.tagName==='header'&&(SITE_HEADER.test(attr(n,'class'))||attr(n,'role')==='banner'))return;
  if(n.tagName==='h1'){started=true;return}
  if(started&&n.tagName==='p'){const t=norm(P.textOf(n));
   if(t===answer){done=true;return}
   if(onlyLinks(n)){out.buttons+=links(n);return}
   if(t.split(' ').length>=3&&!P.BYLINE.test(t))out.paragraphs++;return}
  if(started&&(n.tagName==='a'||n.tagName==='button')){if(norm(P.textOf(n)))out.buttons++;return}
  if(started&&n.tagName==='li')return;
  // A block of text with links in it (a byline, a breadcrumb): neither a paragraph nor buttons.
  if(started&&n.tagName==='div'&&links(n)&&!onlyLinks(n)&&!(n.childNodes||[]).some(c=>['p','div','section','h2','h3'].includes(c.tagName)))return;
  for(const c of n.childNodes||[])visit(c);
 };
 try{visit(parse(String(html||'')))}catch{}
 return done?out:{paragraphs:0,buttons:0};
}
function placeIssue(before){
 if(!before||(!before.paragraphs&&!before.buttons))return null;
 const parts=[];if(before.paragraphs)parts.push(before.paragraphs+' paragraph'+(before.paragraphs>1?'s':''));if(before.buttons)parts.push(before.buttons+' button'+(before.buttons>1?'s':''));
 return 'The answer is not the first block under the title: '+parts.join(' and ')+' come'+((before.paragraphs||0)+(before.buttons||0)===1?'s':'')+' before it. AI answers and Google read the top first: put the answer right under the title.';
}

// The GRAAF ContentScore: the platform's own scan of the public page (as the Free Growth check uses it).
async function platformScan(url){
 const r=await fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/scan',{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({url}),signal:AbortSignal.timeout(90000)});
 return require('./gsc-report/contentscore.cjs').scanResult(await r.json(),url);
}
function registerWpInsights(app,pool,{readHtml=fetchPublicGrowthHtml,scan=platformScan,draftWriter=DL.gemini(),pageTracker=null,
 credentials=()=>wordpressCredentialStore(),nowS=()=>Math.floor(Date.now()/1000)}={}){
 const ready=(async()=>{
  await pool.query(`CREATE TABLE IF NOT EXISTS wp_insights_usage(id BIGSERIAL PRIMARY KEY,site_id BIGINT,kind TEXT NOT NULL,url TEXT,at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  // site_key: the paired site's id, or "account:<id>" for a free self-service site.
  await pool.query('ALTER TABLE wp_insights_usage ADD COLUMN IF NOT EXISTS site_key TEXT');
  await pool.query('ALTER TABLE wp_insights_usage ALTER COLUMN site_id DROP NOT NULL');
  await pool.query("UPDATE wp_insights_usage SET site_key=site_id::text WHERE site_key IS NULL");
  await pool.query('CREATE INDEX IF NOT EXISTS wp_insights_usage_key ON wp_insights_usage(site_key,kind,at)');
  await pool.query(`CREATE TABLE IF NOT EXISTS wp_insights_scans(url TEXT PRIMARY KEY,result JSONB NOT NULL,at TIMESTAMPTZ NOT NULL)`);
 })().catch(()=>{});
 const deny=(res,code,error)=>res.status(code).set('Cache-Control','no-store').json({success:false,error});
 app.post('/api/wp-connect/insights/:action',async(req,res)=>{await ready;
  try{
   const action=String(req.params.action);if(!['page','draft','draft_confirmed','track'].includes(action))return deny(res,404,'Not found');
   const kind=action==='draft_confirmed'?'draft':action;
   const b=req.body&&typeof req.body==='object'?req.body:{};
   const fields={action,url:String(b.url||''),country:String(b.country||''),language:String(b.language||'')};
   if(fields.url.length>2000||fields.country.length>2||fields.language.length>2)return deny(res,400,'Invalid request');
   // A site paired with the owner's code (X-ContentScale-Site) or a free self-service site (X-ContentScale-Account).
   const accountId=Number(req.get('x-contentscale-account')),pairedId=Number(req.get('x-contentscale-site'));
   let site=null,secret=null,free=false,siteId;
   if(Number.isInteger(accountId)&&accountId>0){
    const a=await accountSecret(pool,accountId,{credentials});if(a){site={origin:a.origin};secret=a.secret;free=true;siteId='a'+accountId}
   }else if(Number.isInteger(pairedId)&&pairedId>0){
    const row=(await pool.query("SELECT * FROM wp_connect_sites WHERE id=$1 AND status='connected'",[pairedId]).catch(()=>({rows:[]}))).rows[0];
    if(row){site=row;siteId=pairedId;try{secret=credentials().open(row.signing_secret,{wp_url:row.origin+'/',wp_user:'#signing#'+row.wp_user})}catch{}}
   }
   if(!site)return deny(res,403,'This site is not connected to ContentScale');
   if(!signatureOk(secret,{...fields,timestamp:req.get('x-contentscale-timestamp'),siteId,signature:req.get('x-contentscale-signature')},nowS()))
    return deny(res,403,'The request was not signed by this site');
   const usageKey=free?'account:'+accountId:String(pairedId);
   const url=fields.url.trim();
   if(!/^https:\/\//.test(url)||hostOf(url)!==hostOf(site.origin))return deny(res,400,'Only public pages of this site');
   const used=(await pool.query("SELECT COUNT(*)::int AS n FROM wp_insights_usage WHERE site_key=$1 AND kind=$2 AND at>NOW()-INTERVAL '1 day'",[usageKey,kind])).rows[0].n;
   if(used>=(free?FREE:LIMITS)[kind])return deny(res,429,'The daily limit for this site is reached; try again tomorrow');
   if(free){const all=(await pool.query("SELECT COUNT(*)::int AS n FROM wp_insights_usage WHERE site_key LIKE 'account:%' AND kind=$1 AND at>NOW()-INTERVAL '1 day'",[kind])).rows[0].n;
    if(all>=FREE.all[kind])return deny(res,429,'The free service is busy today; try again tomorrow')}
   const r=await readHtml(url,{redirects:3,limit:1500000}).catch(()=>null);
   if(!r||r.status!==200||r.truncated||!r.html)return deny(res,422,'The public page could not be read'+(r&&r.status&&r.status!==200?' (HTTP '+r.status+')':'')+'. Publish the page first.');
   const page=r.final_url&&hostOf(r.final_url)===hostOf(url)?r.final_url:url;
   const facts=P.pageFacts(page,r.html),question=E.mainPart(facts.h1||facts.title||'');
   // Score, core answer and the top-of-Google warning are only needed for the page view and the drafts.
   const core=kind==='track'?null:coreAnswerOf(r.html,question);
   const tracked=kind!=='track'&&pageTracker?await pageTracker.pageByUrl(page).catch(()=>null):null;
   const guard=guardOf(tracked&&tracked.questions.map(q=>({query:q.query,now:q.now?q.now.position:null})));
   // At the top of Google: the warning first, no AI call until the editor confirms (counted as a page view).
   if(action==='draft'&&guard){
    await pool.query('INSERT INTO wp_insights_usage(site_key,kind,url) VALUES($1,$2,$3)',[usageKey,'page',page]);
    return res.set('Cache-Control','no-store').json({success:true,url:page,question,current:core.text,draft:null,guard,note:guard.text});
   }
   await pool.query('INSERT INTO wp_insights_usage(site_key,kind,url) VALUES($1,$2,$3)',[usageKey,kind,page]);
   if(action==='page'){
    let score=null;
    if(scan){const c=(await pool.query('SELECT result,at FROM wp_insights_scans WHERE url=$1',[page])).rows[0];
     if(c&&Date.now()-Date.parse(c.at)<LIMITS.SCAN_CACHE_MS)score=c.result;
     else{try{const s=await scan(page);if(s&&Number.isFinite(Number(s.score))){
      score={score:Number(s.score),measured_at:new Date().toISOString(),findings:(Array.isArray(s.recommendations)?s.recommendations:[]).slice(0,3).map(x=>({title:String(x.title||'').slice(0,160),description:String(x.description||'').slice(0,300)}))};
      await pool.query('INSERT INTO wp_insights_scans(url,result,at) VALUES($1,$2,NOW()) ON CONFLICT (url) DO UPDATE SET result=EXCLUDED.result,at=NOW()',[page,JSON.stringify(score)])}}catch{}}}
    return res.set('Cache-Control','no-store').json({success:true,url:page,question,guard,
     score,core_answer:{text:core.text,issues:[...answerIssues(core.text,question),placeIssue(core.before)].filter(Boolean),before:core.before},
     positions:tracked?{tracked:true,questions:tracked.questions.map(q=>({query:q.query,source:q.source,now:q.now?q.now.position:null,before:q.before?{position:q.before.position}:null,measured:q.now?q.now.day:null}))}:{tracked:false}});
   }
   if(kind==='draft'){
    if(!draftWriter)return deny(res,503,'Writing is not available right now');
    if(!core.text)return deny(res,422,'No answer paragraph found to improve');
    const d=await DL.writeDraft({question,before:core.text,pageText:mainText(r.html),language:(r.html.match(/<html[^>]*\blang="([a-z]{2})/i)||[])[1]||'en'},{generate:draftWriter});
    if(!d.draft)return deny(res,503,'No draft could be written; try again later');
    return res.set('Cache-Control','no-store').json({success:true,url:page,question,current:core.text,draft:d.draft,issues:d.issues,guard,changes:changesOf(core.text,d.draft),
     note:'Written from this page’s own text. Nothing was changed on your site: check it, then replace the paragraph yourself.'});
   }
   // track
   if(!pageTracker)return deny(res,503,'Position tracking is not available');
   if(free&&pageTracker.countBySource&&await pageTracker.countBySource('plugin:'+accountId)>=FREE.pages)
    return deny(res,409,'The free connection follows at most '+FREE.pages+' pages per site');
   const out=await pageTracker.addPage({source:free?'plugin:'+accountId:'paired:'+pairedId,url:page,country:/^[a-z]{2}$/i.test(b.country||'')?b.country.toLowerCase():'us',language:/^[a-z]{2}$/i.test(b.language||'')?b.language.toLowerCase():'en'});
   if(out.status!==200)return deny(res,out.status,out.body&&out.body.error||'Could not track this page');
   const t=await pageTracker.pageByUrl(page);
   return res.set('Cache-Control','no-store').json({success:true,url:page,positions:{tracked:true,questions:(t?t.questions:[]).map(q=>({query:q.query,source:q.source,now:q.now?q.now.position:null,before:null,measured:q.now?q.now.day:null}))}});
  }catch(e){return deny(res,503,'Temporarily unavailable')}
 });
}
module.exports={registerWpInsights,sign,signatureOk,answerIssues,guardOf,changesOf,coreAnswerOf,placeIssue,LIMITS,FREE,LABEL};
