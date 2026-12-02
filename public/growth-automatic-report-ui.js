(function(){
 'use strict';
 var main=document.querySelector('main[data-page-id]'),container=document.getElementById('growthAutomaticReport');
 if(!main||!container)return;
 var id=main.getAttribute('data-page-id'),token=location.pathname.split('/')[2];
 // A run chosen by the Opportunity Finder carries its market and search term; the page's own setting is not changed.
 var param=function(n){var m=String(location.search||'').match(new RegExp('[?&]'+n+'=([^&]*)'));try{return m?decodeURIComponent(m[1].replace(/\+/g,' ')):''}catch(e){return ''}};
 var runMarket=param('market'),runQuery=param('query');
 var runParams=(runMarket?'&market='+encodeURIComponent(runMarket):'')+(runQuery?'&query='+encodeURIComponent(runQuery):'');
 var endpoint='/api/tracker-client/'+encodeURIComponent(token)+'/growth/auto-research?page_id='+encodeURIComponent(id)+runParams;
 // Update this page's Search Console data (owner), then let the next research run use it instead of a cached run.
 var gscBtn=document.getElementById('gscUpdate'),gscSt=document.getElementById('gscUpdateStatus');
 async function refreshGscForPage(display,trigger){
  var msg=display||gscSt;
  if(trigger)trigger.disabled=true;
  if(msg)msg.textContent='Checking optional Google Search Console access for this page…';
  try{
   var r=await fetch('/api/tracker-client/'+encodeURIComponent(token)+'/gsc-autofetch-page',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({page_id:Number(id)})});
   var j=await r.json().catch(function(){return {}});
   if(!r.ok||!j.success){
    if(msg)msg.textContent='Search Console could not be imported: '+String(j.error||j.code||'HTTP '+r.status)+'. This optional source is separate from Google Search grounding.';
    if(trigger)trigger.disabled=false;
    return false;
   }
   var cleared=await fetch('/api/tracker-client/'+encodeURIComponent(token)+'/growth/research-cache/clear?page_id='+encodeURIComponent(id)+runParams,{method:'POST',credentials:'same-origin',cache:'no-store'});
   if(!cleared.ok)throw Error('GSC import finished, but the old research cache could not be cleared');
   if(msg)msg.textContent='Imported '+Number(j.saved||0)+' Search Console term(s). Exact-page and exact-query coverage must be checked in a new Growth run; no metrics are assumed.';
   var again=document.getElementById('retryResearch');if(again){again.hidden=false;again.classList.add('tg-attention')}
   // Imported GSC data will be considered on the next user-started full research run.
   if(trigger)trigger.disabled=false;
   return true;
  }catch(e){
   if(msg)msg.textContent='Search Console update failed: '+String(e&&e.message||e)+'. Grounding does not provide private Search Console data.';
   if(trigger)trigger.disabled=false;
   return false;
  }
 }
 if(gscBtn)gscBtn.addEventListener('click',function(){refreshGscForPage(gscSt,gscBtn)});
 function addOptionalGscAction(parent){
  var group=node('div',null,parent);group.className='growth-inline-gsc';group.style.cssText='margin:10px 0;display:flex;flex-direction:column;align-items:flex-start;gap:6px';
  var btn=node('button','Import Google Search Console (optional)',group);btn.type='button';
  btn.style.cssText='background:#1d4ed8;color:white;padding:9px 14px;border:0;border-radius:8px;font-weight:600';
  var st=node('small','Google grounding examines public Search results; Search Console requires authorized access and may have no row for this exact query.',group);
  st.setAttribute('role','status');st.setAttribute('aria-live','polite');
  btn.addEventListener('click',function(){refreshGscForPage(st,btn)});
  return group;
 }
 var last=null;
 var savedEndpoint='/api/tracker-client/'+encodeURIComponent(token)+'/growth/auto-research/saved?page_id='+encodeURIComponent(id)+runParams;
 var trackerGrowthStyle=document.createElement('style');trackerGrowthStyle.textContent="\n.tg-cockpit{background:linear-gradient(135deg,#0f3d3e,#1b5e5a);color:#fff;border:0}.tg-cockpit h2{color:#fff;margin:.3em 0}.tg-cockpit p{color:#e2f1ef}.tg-eyebrow{font-size:12px;font-weight:700;letter-spacing:.04em;background:rgba(255,255,255,.14);padding:3px 9px;border-radius:999px}.tg-cockpit a.tg-go{background:#fff;color:#0b2252}.tg-sub a{color:#fff}.tg-flow{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}.tg-flow a{color:#fff;border:1px solid rgba(255,255,255,.35);border-radius:8px;padding:6px 12px;font-size:13px;font-weight:700;text-decoration:none}.tg-flow a.active{background:rgba(255,255,255,.22)}.tg-flow a.done{border-color:#4ade80}\n.tg-found ul{margin:6px 0 0}.tg-evidence{background:white;border:1px solid #d9e1ec;border-radius:12px;padding:14px 18px;margin:14px 0}.tg-evidence>summary{font-weight:700;cursor:pointer}.tg-tabs{display:flex;gap:6px;flex-wrap:wrap;margin:12px 0}.tg-tabs button{background:#f1f5f9;color:#172337;border:1px solid #d9e1ec;font-weight:600}.tg-tabs button[aria-selected=true]{background:#1d4ed8;color:#fff}.tg-pane>section{border:0;padding:0}\n.tg-self{margin-top:16px;border-top:1px solid #e5eaf2;padding-top:8px}.tg-bar{position:fixed;left:0;right:0;bottom:0;z-index:50;display:flex;gap:12px;align-items:center;justify-content:center;flex-wrap:wrap;padding:12px 16px;background:#0f3d3e;color:#fff;box-shadow:0 -6px 20px rgba(0,0,0,.18)}.tg-bar[hidden]{display:none}.tg-bar small{display:block;color:#cde7e4}.tg-bar a.tg-go{background:#fff;color:#0b2252;padding:9px 14px;border-radius:8px;font-weight:700;text-decoration:none}.tg-bar a.tg-top{color:#cde7e4}\n/* Tracker Growth guided actions */\n.cs-growth-guidance{padding:12px 14px;border-left:4px solid #2563eb;background:rgba(37,99,235,.06);border-radius:6px}\n.cs-growth-action-list{display:grid;gap:12px;margin:12px 0 18px}.cs-growth-action{border:1px solid #cbd5e1;border-radius:12px;padding:16px;transition:border-color .2s ease,box-shadow .2s ease,opacity .2s ease}.cs-growth-action-head{display:flex;gap:12px;align-items:flex-start}.cs-growth-state{font-size:22px;font-weight:700;line-height:1.2}.cs-growth-action-copy{flex:1}.cs-growth-action-copy p{margin:4px 0 12px}.cs-growth-action-button{border:0;border-radius:8px;padding:10px 16px;font-weight:700;cursor:pointer;transition:transform .15s ease,background .2s ease}.cs-growth-action-button:focus-visible{outline:3px solid #1d4ed8;outline-offset:3px}.cs-growth-action-button:active{transform:scale(.98)}.cs-growth-current{border-color:#2563eb;box-shadow:0 0 0 1px #2563eb}.cs-growth-current .cs-growth-state{color:#2563eb}.cs-growth-current .cs-growth-action-button{background:#2563eb;color:white}.cs-growth-done{border-color:#15803d}.cs-growth-done .cs-growth-state{color:#15803d}.cs-growth-done .cs-growth-action-button{background:#15803d;color:white}.cs-growth-future{opacity:.73}.cs-growth-future .cs-growth-action-button{background:#e2e8f0;color:#475569;cursor:not-allowed}.cs-growth-action-detail{border-top:1px solid #cbd5e1;padding-top:10px;margin-top:12px;animation:csGrowthReveal .24s ease-out}.cs-growth-action-detail[hidden]{display:none}@keyframes csGrowthReveal{from{opacity:0;transform:translateY(-5px)}to{opacity:1;transform:translateY(0)}}@media(prefers-reduced-motion:reduce){.cs-growth-action,.cs-growth-action-button,.cs-growth-action-detail{animation:none;transition:none}}\n";trackerGrowthStyle.textContent+="\n.growth-ai-prominent{border:2px solid #bfdbfe!important;background:linear-gradient(145deg,#eff6ff,#fff 55%)!important;box-shadow:0 9px 28px rgba(29,78,216,.09);animation:growthAiArrive .3s ease-out;scroll-margin-top:22px}\n.growth-ai-prominent h2{color:#1e40af}.growth-ai-state{font-weight:700;color:#1e3a8a}.growth-ai-progress{height:9px;background:#dbeafe;border-radius:99px;overflow:hidden;margin:8px 0 14px}.growth-ai-progress>span{height:100%;display:block;background:#2563eb;border-radius:99px;transition:width .4s ease}.growth-ai-manual{background:white;border:1px solid #cbd5e1;border-radius:10px;padding:14px;margin-top:12px}.growth-ai-manual>summary{cursor:pointer;font-weight:700}.growth-ai-prominent a[href=\"#growthGapChoice\"]{display:inline-block;padding:8px 13px;border-radius:8px;background:#1d4ed8;color:white;font-weight:700;text-decoration:none}.growth-ai-prominent a:focus-visible{outline:3px solid #f59e0b;outline-offset:2px}\n@keyframes growthAiArrive{from{opacity:.45;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}@media(prefers-reduced-motion:reduce){.growth-ai-prominent{animation:none}.growth-ai-progress>span{transition:none}}\n";trackerGrowthStyle.textContent+="\n.tg-run-live{outline:2px solid #2563eb;outline-offset:6px;border-radius:8px;animation:tgRunPulse 1.6s ease-in-out infinite}@keyframes tgRunPulse{0%,100%{outline-color:#93c5fd}50%{outline-color:#2563eb}}@media(prefers-reduced-motion:reduce){.tg-run-live{animation:none}}.tg-found{background:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;padding:14px 16px;margin:12px 0;scroll-margin-top:96px}\n";(document.head||main).appendChild(trackerGrowthStyle);
 function node(tag,text,parent){
  var n=document.createElement(tag);if(text!==undefined&&text!==null)n.textContent=String(text);
  if(parent)parent.appendChild(n);return n;
 }
 function link(url,label,parent){
  try{var u=new URL(url);if(u.protocol!=='https:')return node('span',label,parent);
   var a=node('a',label,parent);a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';return a
  }catch{return node('span',label,parent)}
 }
 var researchDetails=null;
 // First-screen research actions; distinguish choosing a question from running a scan.
 var questionBox=document.getElementById('customerQuestion'),firstPanel=null,firstBtn=null,firstState=null;
 if(questionBox){
  firstPanel=node('section',null);firstPanel.id='growthFirstResearchActions';
  firstPanel.style.cssText='margin:12px 0;padding:16px;border:1px solid #2563eb;border-radius:10px;background:#eff6ff;color:#172554';
  node('h2','Research setup · review all inputs first',firstPanel);
  node('p','Complete the customer question, target market, optional AI answers and Search Console inputs. Then start one complete Growth research run.',firstPanel);
  firstBtn=node('button','Run Growth Research →',firstPanel);firstBtn.type='button';firstBtn.id='growthFirstStart';
  firstBtn.style.cssText='background:#1d4ed8;color:white;border:0;border-radius:6px;padding:10px 16px;cursor:pointer;font-weight:700';
  firstState=node('p','No new Growth research started.',firstPanel);firstState.setAttribute('role','status');firstState.id='growthFirstResearchState';
  firstState.style.cssText='margin:10px 0 0;font-size:13px';
  questionBox.insertAdjacentElement('afterend',firstPanel);
  var earlyAi=document.getElementById('growthAiEarly');
  if(!earlyAi){earlyAi=node('div',null,firstPanel);earlyAi.id='growthAiEarly'}
  else firstPanel.appendChild(earlyAi);
  earlyAi.style.cssText='margin-top:12px;padding:12px;border:1px solid #94a3b8;border-radius:8px;background:white;color:#0f172a';
  // The owner first reviews/enters the five AI systems; market/language comes directly afterwards.
  // Move the existing settings form (do not clone it): its isolated save handler remains bound.
  var marketSettings=document.getElementById('marketSetting');
  if(marketSettings)questionBox.insertAdjacentElement('afterend',marketSettings);
  var optionalInputs=document.getElementById('growthBeforeResearch');
  if(optionalInputs)optionalInputs.insertAdjacentElement('afterend',firstPanel);
  else if(marketSettings)marketSettings.insertAdjacentElement('afterend',firstPanel);
  if(earlyAi)firstPanel.insertBefore(earlyAi,firstBtn);
  firstBtn.addEventListener('click',function(){run()});
 }
 function moveToResearch(id){
  var el=document.getElementById(id);if(!el)return;el.style.scrollMarginTop='96px';
  var reduced=false;try{reduced=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches}catch(e){}
  var go=function(){try{el.scrollIntoView({behavior:reduced?'auto':'smooth',block:'start'})}catch(e){el.scrollIntoView()}};
  if(typeof requestAnimationFrame==='function')requestAnimationFrame(go);else go();
 }
 function runProgressText(active){
  var el=document.getElementById('researchStatus');if(!el)return;
  el.setAttribute('role','status');el.setAttribute('aria-live','polite');el.classList.toggle('tg-run-live',!!active);
  if(active)el.setAttribute('aria-busy','true');else el.removeAttribute('aria-busy');
 }
 function firstProgress(message,running){
  if(firstState)firstState.textContent=message;
  if(firstBtn){firstBtn.disabled=!!running;firstBtn.textContent=running?'Research running…':'Run Growth Research →'}
 }
 function section(title){var s=node('section',null,researchDetails||container);node('h2',title,s);return s}
 function table(headers,rows,parent){
  var t=node('table',null,parent),head=node('thead',null,t),tr=node('tr',null,head);
  headers.forEach(h=>node('th',h,tr));
  var body=node('tbody',null,t);
  rows.forEach(row=>{var r=node('tr',null,body);row.forEach(value=>node('td',value===null?'Unknown':value,r))});
  return t;
 }
 function list(data,parent,display){
  if(!Array.isArray(data)||!data.length){node('p','No supported observations in this source.',parent);return}
  var ul=node('ul',null,parent);
  data.forEach(item=>node('li',display(item),ul));
 }
 // Pop-up before writing when no AI answer for this search term is at most 14 days old: the editor chooses.
 // Resolves 'WITH_AI' (answers present), 'WITHOUT_AI' (editor continues) or null (editor checks AI first).
 function aiGate(d){
  var c=d.ai_check, summary=c&&c.summary;
  // One saved answer is NOT equivalent to the five-engine Pre-Write research contract.
  if(summary&&summary.total===5&&summary.checked===5&&summary.verifiable===5)return Promise.resolve('WITH_AI');
  if(!c)c={search_term:runQuery||'this search',older_answers_not_counted:0,max_age_days:14};
  return new Promise(function(resolve){
   var dlg=document.createElement('dialog');dlg.className='growth-ai-gate';dlg.setAttribute('aria-labelledby','aiGateTitle');
   node('h2','AI research incomplete for “'+c.search_term+'”',dlg).id='aiGateTitle';
   node('p','Verified AI systems: '+(summary?summary.verifiable:0)+' of 5; answers collected: '+(summary?summary.checked:0)+' of 5. '+
    (c.older_answers_not_counted?c.older_answers_not_counted+' older answer(s) no longer count. ':'')+
    'The remaining systems have not been verified for this search. Continue using Google and readable ranking-page evidence only, or collect the missing AI answers first.',dlg);
   var row=node('p',null,dlg);
   var hasWritingResearch=!!(c.prewrite_reuse&&c.prewrite_reuse.status==='MATCHED'&&(c.prewrite_reuse.items||[]).filter(function(x){return ['EDITORIAL_ONLY','REUSED_SOURCE_BACKED','OUTDATED','EXCERPT_ONLY'].includes(x.status)}).length===5);
   var first=node('button',hasWritingResearch?'Review optional AI citation evidence':'Check AI answers first',row);first.type='button';
   var without=node('button',hasWritingResearch?'Continue writing with the five saved Pre-Write answers':'Continue with incomplete AI research',row);without.type='button';without.style.marginLeft='8px';without.style.background='#475569';
   var done=function(v){try{dlg.close()}catch(e){}dlg.remove();resolve(v)};
   first.addEventListener('click',function(){done(null);var box=document.getElementById('growthAiCheck');if(box)box.scrollIntoView({behavior:'smooth'})});
   without.addEventListener('click',function(){done('WITHOUT_AI')});
   dlg.addEventListener('cancel',function(e){e.preventDefault();done(null)});
   document.body.appendChild(dlg);if(typeof dlg.showModal==='function')dlg.showModal();else dlg.setAttribute('open','');
   first.focus();
  });
 }
 // After a keep/remove, the readiness is recomputed the same way as on the server (only undecided statements block).
 function applyClaimReviews(ready){
  var total=Math.max(ready.statements.length,Number(ready.total_statements)||0);
  var open=total-ready.statements.filter(function(x){return x.decision!=='UNDECIDED'}).length;
  ready.blockers=(ready.blockers||[]).filter(function(b){return b.code!=='UNVERIFIED_STATEMENTS'});
  if(open>0)ready.blockers.unshift({code:'UNVERIFIED_STATEMENTS',count:open,required:true,detail:open+' statement(s) in the proposed text are not verified by any source and not yet reviewed by you.',action:'Read each statement: keep it when you confirm it is correct for your business, or remove it from the text.'});
  ready.kept=ready.statements.filter(function(x){return x.decision==='KEEP'}).length;ready.removed=ready.statements.filter(function(x){return x.decision==='REMOVE'}).length;
  var req=ready.blockers.some(function(b){return b.required});
  ready.status=req?'NOT_READY_FOR_PUBLICATION':ready.blockers.length?'READY_FOR_OWNER_APPROVAL_WITH_NOTES':'READY_FOR_OWNER_APPROVAL';
 }
 // AI gap: what the pages AI cites (where it does not cite this page) have and this page does not, as the Google gap.
 function renderAiGap(box,g){
  if(!g||g.status==='NO_CITED_PAGES')return;
  var w=node('div',null,box);w.className='ai-gap';node('h4','What the pages AI cites have that your page does not',w);
  if(g.status==='RUNNING'){node('p','The pages AI cites are being read now (your saved AI answers are used, nothing to paste again). The comparison appears here by itself in a moment.',w);
   // Only this block is refreshed, from the saved answers, every 5 s for at most 2 minutes.
   var tries=0,tick=function(){tries++;fetch('/api/tracker-client/'+encodeURIComponent(token)+'/growth/ai-check?page_id='+encodeURIComponent(id),{credentials:'same-origin',cache:'no-store'})
    .then(function(r){return r.json()}).then(function(j){var ng=j&&j.ai_check&&j.ai_check.gap;
     if(ng&&ng.status!=='RUNNING'&&w.isConnected){var parent=w.parentNode,mark=w.nextSibling;parent.removeChild(w);var tmp=document.createElement('div');renderAiGap(tmp,ng);while(tmp.firstChild)parent.insertBefore(tmp.firstChild,mark);
      // The "Do it yourself" list in step 1 gets the facts and topics from the pages AI cites as well.
      if(last&&last.ai_check){last.ai_check.gap=ng;renderAiContentTasks(last,document.getElementById('growthGapChoice'));var sb=document.getElementById('growthSelfDo');if(sb)selfRender(sb,selfItems(last));if(NOWC){NOWC.selfOpen=selfItems(last).filter(function(x){return !selfDone()[x.id]}).length;trUpdate(trPicked())}}return}
     if(tries<24&&w.isConnected)setTimeout(tick,5000)}).catch(function(){if(tries<24&&w.isConnected)setTimeout(tick,5000)})};
   setTimeout(tick,5000);return}
  if(g.status==='FAILED'){node('p','The pages AI cites could not be compared this time. Paste an answer again to retry.',w);return}
  if(g.status==='OWN_PAGE_UNREADABLE'){node('p','Your page could not be read just now, so the pages AI cites were not compared with it.',w);return}
  node('p','For the AI systems that do not cite you: the pages they cite, read and compared with your page. Observations only; add only what is true for your business, in your own words.',w);
  if(g.status==='NOTHING_READABLE')node('p','None of the cited pages could be read automatically. Open them yourself (links below).',w);
  if((g.missing_facts||[]).length){node('strong','Facts they state and your page does not',w);var fl=node('ul',null,w);
   g.missing_facts.forEach(function(f){var li=node('li',f.label+' — on '+f.sites.join(', '),fl);if(f.example)node('small',' '+f.example.site+': “'+f.example.excerpt+'”',li)})}
  if((g.missing_topics||[]).length){node('strong','Topics they cover and your page does not ('+g.missing_topics.length+')',w);
   node('small',g.topics_basis==='TOPICS_COMPARED'?' Compared by topic: a section on your page that answers the same question counts, also when worded differently.':' Compared by heading words only: check each one, your page may answer it in other words.',w);
   var tl=node('ul',null,w);g.missing_topics.forEach(function(t){var li=node('li',t.topic+(t.coverage==='PARTLY'?' (partly on your page)':t.coverage==='UNSURE'?' (not sure: check whether your page answers this)':'')+' — '+t.sites.join(', '),tl);
    if(t.examples&&t.examples[0]&&t.examples[0].excerpt)node('small',' “'+t.examples[0].excerpt+'”',li)})}
  var el=g.elements||{},miss=(el.elements_they_have_and_this_page_lacks||[]).map(function(e){return e.label+' ('+e.ranking_pages_with_it+' of '+e.of+')'}).concat((el.structured_data_they_have_and_this_page_lacks||[]).map(function(e){return 'Structured data: '+e.type+' ('+e.ranking_pages_with_it+' of '+e.of+')'}));
  if(miss.length){node('strong','Page elements they have and your page does not',w);var ml=node('ul',null,w);miss.forEach(function(m){node('li',m,ml)})}
  var det=node('details',null,w);node('summary','Pages AI cites ('+(g.pages||[]).length+')',det);var pl=node('ul',null,det);
  (g.pages||[]).forEach(function(p){var li=node('li',null,pl),a=node('a',p.site,li);a.href=p.url;a.target='_blank';a.rel='noopener noreferrer nofollow';
   node('small',' · cited by '+p.cited_by.join(', ')+' · '+p.status+(p.read&&(p.headings||[]).length?' · '+p.headings.filter(function(h){return h.status==='MISSING'}).length+' of '+p.headings.length+' heading(s) not on your page':''),li)});
 }
 function renderAiCheck(box,d){
  var c=d.ai_check,x=c.summary||{};while(box.childNodes.length>1)box.removeChild(box.lastChild);
  var engines=x.engines||[],recent=engines.filter(function(e){return e.checked}).length;
  var pre=c.prewrite_reuse,preItems=pre&&pre.status==='MATCHED'?(pre.items||[]):[];
  var writingStatuses=['EDITORIAL_ONLY','REUSED_SOURCE_BACKED','OUTDATED','EXCERPT_ONLY'];
  var prePresent=preItems.filter(function(item){return writingStatuses.includes(item.status)}).length;
  var total=x.total||engines.length||5,verifiable=Number(x.verifiable)||0;
  var overview=node('section',null,box);overview.id='growthAiResearchOverview';
  overview.style.cssText='margin:8px 0 12px;padding:14px;border:1px solid #cbd5e1;border-radius:10px;background:#f8fafc;color:#172337';
  node('strong','AI Research · Pre-Write + Growth',overview);
  var metrics=node('div',null,overview);metrics.style.cssText='display:flex;flex-wrap:wrap;gap:12px;margin:10px 0';
  function stat(value,label){
   var tile=node('div',null,metrics);tile.style.cssText='flex:1 1 150px;border:1px solid #dbe3ee;border-radius:8px;padding:10px;background:white';
   var num=node('strong',String(value),tile);num.style.cssText='font-size:24px;display:block';
   node('small',label,tile);
  }
  stat(prePresent+'/5','Linked Pre-Write answers');
  stat(verifiable+'/5','Growth citation checks verifiable');
  node('p',(pre&&pre.status==='MATCHED'?'Pre-Write Brief #'+pre.brief_id+' linked · ':'No matching Pre-Write Brief linked · ')+recent+' of '+total+' Growth citation observations saved. These are different from reusable Pre-Write writing answers; missing Pre-Write answers do not erase Growth observations.',overview).className='info';
  var details=node('details',null,overview);details.id='growthAiSourceDetails';
  node('summary','Show details per AI system',details);
  node('p','Existing writing research never needs to be pasted again. Citation checks require a real source list from the original answer; editorial source leads are not assumed to be citations.',details).className='info';
  if(pre&&pre.status==='MATCHED'){
   var preList=node('ul',null,details);
   preItems.forEach(function(item){
    var description=item.status==='REUSED_SOURCE_BACKED'?'Writing answer available · eligible source list':
     item.status==='EDITORIAL_ONLY'?'Writing answer available · sources not verified':
     item.status==='OUTDATED'?'Writing answer saved · citation check outdated':
     item.status==='EXCERPT_ONLY'?'Writing excerpt saved · full citation answer unavailable':
     item.status==='INVALID'?'Invalid submission · not used as writing evidence':'No saved Pre-Write answer';
    node('li',item.label+': '+description+(item.checked_at?' · '+String(item.checked_at).slice(0,10):''),preList);
   });
  }
  var history=new Map((c.prior_checks||[]).map(function(e){return [e.id,e.checked_at]}));
  var obsList=node('ul',null,details);
  engines.forEach(function(e){
   var previous=history.get(e.id),when=e.checked_at||previous;
   var bad=(x.invalid_engines||[]).find(function(i){return i.id===e.id});
   var status=e.checked?(e.verifiable?(e.exact_page_cited?'Source cites this page':e.own_site_cited?'Source cites this website':'Source checked, no citation to your site'):'Saved observation · sources not verifiable'):
    bad?'Invalid observation':previous?'Previous observation expired':'No current citation observation';
   node('li',e.label+': '+status+(when?' · '+String(when).slice(0,10):''),obsList);
  });
  if(d.automatic_ai_status)node('small','Automatic Gemini check: '+String(d.automatic_ai_status).replace(/_/g,' ').toLowerCase()+'. This is not a Google AI Overview check.',details);
  renderAiGap(box,c.gap);
  // A newer AI check (automatic answer, a paste, the comparison finished) also updates "Do it yourself" in step 1.
  if(d.gap_list){renderAiContentTasks(d,document.getElementById('growthGapChoice'));var sbx=document.getElementById('growthSelfDo');if(sbx){selfRender(sbx,selfItems(d));if(NOWC){NOWC.selfOpen=selfItems(d).filter(function(x){return !selfDone()[x.id]}).length;trUpdate(trPicked())}}}
  if(!d.gap_list&&x.visibility_actions&&x.visibility_actions.length){var nx=node('div',null,box);nx.className='ai-next-steps';node('h4','Next steps to be cited by AI',nx);
   x.visibility_actions.forEach(function(v){node('strong',v.title,nx);node('p',v.why,nx);var ol=node('ol',null,nx);v.steps.forEach(function(t){node('li',t,ol)})})}
  if(c.older_answers_not_counted)node('small',c.older_answers_not_counted+' older Growth observation(s) are excluded from current citation checks. Writing answers remain preserved.',details);
  var goStep=node('p',null,box),continueLink=node('a','Continue to choose page improvements →',goStep);continueLink.href='#growthGapChoice';
  if(!c.can_paste){node('small','Only the Tracker owner can add AI answers.',box);return}
  var existing=new Set(preItems.filter(function(item){return ['EDITORIAL_ONLY','REUSED_SOURCE_BACKED','OUTDATED','EXCERPT_ONLY'].includes(item.status)}).map(function(item){return item.engine}));
  (x.engines||[]).forEach(function(e){if(e.checked)existing.add(e.id)});
  var missing=(c.engines||[]).filter(function(e){return !existing.has(e.id)});
  var form=node('details',null,box);form.className='growth-ai-manual';
  if(missing.length&&box.parentNode&&box.parentNode.id==='growthAiEarly')form.open=true;
  node('summary',missing.length?'Add a missing AI-system answer (optional)':'All five AI-system observations or answers are present · no input needed',form);
  node('p',missing.length?'Already saved answers are protected. Enter only a missing system, or deliberately unlock replacement below.':'No missing AI systems for citation observations. Linked Pre-Write writing answers are counted separately above. For updated citation evidence, explicitly choose to replace a system.',form);
  var changeBtn=node('button','Replace or refresh an existing AI answer (optional)',form);changeBtn.type='button';
  changeBtn.className='ghost';changeBtn.style.cssText='background:#475569;color:white;margin:8px 0';
  var unlocked=false;
  var editArea=node('div',null,form);
  var selector=node('select',null,editArea);
  // The question the prompt asks: Google's own question for this search term, the best match (owner 2026-11-12).
  if(c.ai_question&&c.ai_question.text){var qa=node('p',null,editArea);qa.id='growthAiQuestionAsked';node('strong','Question asked: ',qa);qa.appendChild(document.createTextNode('“'+c.ai_question.text+'” '));
   node('small','· '+(c.ai_question.label||'Google')+' · the best real Google question for “'+c.search_term+'”',qa)}
  var promptArea=node('textarea',null,editArea);promptArea.rows=5;promptArea.readOnly=true;promptArea.value=c.prompt;promptArea.style.width='100%';
  var cp=node('button','Copy research prompt',editArea);cp.type='button';cp.addEventListener('click',function(){promptArea.select();if(navigator.clipboard)navigator.clipboard.writeText(promptArea.value);cp.textContent='Copied ✓'});
  var answer=node('textarea',null,editArea);answer.rows=6;answer.style.width='100%';answer.placeholder='Paste a new complete AI answer including RESOURCES';answer.maxLength=c.max_paste||20000;
  var go=node('button','Analyse and save this answer',editArea);go.type='button';
  var feedback=node('small',null,editArea);feedback.setAttribute('role','status');
  function updateChoices(){
   selector.textContent='';
   var options=(c.engines||[]).filter(function(e){return unlocked||!existing.has(e.id)});
   options.forEach(function(e){var op=node('option',e.label,selector);op.value=e.id});
   editArea.hidden=options.length===0;
   if(!options.length)feedback.textContent='Nothing missing. Existing answers are protected.';
  }
  changeBtn.addEventListener('click',function(){
   unlocked=!unlocked;
   changeBtn.textContent=unlocked?'Cancel replacement · protect existing answers':'Replace or refresh an existing AI answer (optional)';
   updateChoices();
   if(unlocked)feedback.textContent='Replacement enabled for this action only. Select the exact AI system you want to update; saved evidence changes only after Analyse and save.';
   else feedback.textContent='Existing answers protected. Only missing systems can be entered.';
  });
  updateChoices();
  go.addEventListener('click',async function(){
   if(!answer.value.trim()){feedback.textContent='Paste the new answer first.';return}
   if(existing.has(selector.value)&&!unlocked){feedback.textContent='Existing answer protected. Use the explicit replacement control first.';return}
   go.disabled=true;feedback.textContent='Analysing…';
   try{
    var r=await fetch('/api/tracker-client/'+encodeURIComponent(token)+'/growth/ai-answer?page_id='+encodeURIComponent(id),{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({engine:selector.value,text:answer.value,query:c.search_term,page_url:c.page_url,replace_existing:unlocked&&existing.has(selector.value),google_urls:((d.search_discovery&&d.search_discovery.leads)||[]).map(function(l){return l.url})})});
    var j=await r.json();if(!r.ok||!j.success)throw Error(j.error||j.code||'Not analysed');
    if(j.ai_check){d.ai_check=j.ai_check;if(last)last.ai_check=j.ai_check;renderAiCheck(box,d)}
   }catch(e){feedback.textContent=String(e.message||e);go.disabled=false}
  });
 }
 function render(d){
  container.textContent='';researchDetails=null;
  // An answer typed in the early AI box (not analysed yet) moves into the report's AI section.
  var earlyBox=document.getElementById('growthAiEarly'),earlyTa=earlyBox&&earlyBox.querySelector('textarea:not([readonly])'),earlySel=earlyBox&&earlyBox.querySelector('select');
  var keepText=earlyTa&&earlyTa.value,keepEngine=earlySel&&earlySel.value;if(earlyBox)earlyBox.textContent='';
  var decision=d.growth_decision||{},recommendation=decision.primary_next_action;
  var ownerReport=main.getAttribute('data-owner-draft')==='true'&&d.access?.owner_report===true;
  var outcome=ownerReport&&d.editorial_work_packet?.editorial_decision?
   d.editorial_work_packet.editorial_decision:(d.editorial_decision_gate||{});
  var primary=section('Step 1 · What Growth found and proposes');primary.id='growthDecision';
  node('h3',d.outcome_context?d.outcome_context.headline:String(outcome.decision||'DATA_BLOCKED').replace(/_/g,' '),primary);
  if(d.outcome_context){var ocx=d.outcome_context;
   if(ocx.distinction)node('p',ocx.distinction,primary);
   if((ocx.open_checks||[]).length){node('strong','Open checks — measured, unknown or optional',primary);var olist=node('ol',null,primary);
    ocx.open_checks.forEach(function(c){var li=node('li',c.detail,olist);node('div','What to do: '+c.action,li);if(['TARGET_PAGE_NOT_MEASURED','GOOGLE_SHOWS_ANOTHER_PAGE','SEARCH_CONSOLE_DATA_OLD'].includes(c.code))addOptionalGscAction(li)})}
   var oc=node('p',ocx.note+' ',primary);if((ocx.topics||[]).length){var go=node('a','Go to the list ↓',oc);go.href='#growthGapChoice'}}
  node('p',String(outcome.reason||outcome.next_action||'A verified editorial decision was not available.'),primary);
  if(outcome.target_url){var chosen=node('p','Target page: ',primary);link(outcome.target_url,outcome.target_url,chosen)}
  node('p','Focus query: '+String(outcome.focus_query||d.intent_resolution?.query||d.search?.focus_query||'not verified'),primary);
  node('small','Decision scope: '+String(outcome.decision_scope||'OBSERVED_RESEARCH_ONLY')+
   ' · Verified content gap: '+(outcome.verified_gap===true?'YES':(outcome.gap_observed===true?'NO — task gap observed, verified only after a draft passes the checks':'NO'))+
   ' · Automatic publishing: DISABLED',primary);
  var idNotes=[];[d.destination_identity&&d.destination_identity.advice].concat((d.url_identities||[]).map(function(x){return x.advice})).forEach(function(n){if(n&&idNotes.indexOf(n)<0)idNotes.push(n)});
  if(idNotes.length){node('p','URL identity:',primary);var ids=node('ul',null,primary);idNotes.forEach(function(n){node('li',String(n),ids)})}
  if(outcome.evidence_status){
   var ladder=node('ul',null,primary);
   [['search_intent_confirmed','Search intent confirmed from live results'],['competitor_content_observed','Competitor content read (2+ sites)'],
    ['destination_fully_examined','Target page read completely'],['missing_task_established','Missing reader task established'],
    ['draft_checked','Draft checked (task fit, duplication, wording, claims)'],['factual_claims_confirmed','Factual claims confirmed by the owner'],
    ['publication_approved','Publication approved']].forEach(function(r){node('li',r[1]+': '+(outcome.evidence_status[r[0]]===true?'yes':'no'),ladder)});
  }
  if(outcome.decision==='DATA_BLOCKED'){
   node('p','Missing evidence — what is needed and why:',primary);
   var miss=node('ul',null,primary);
   (outcome.missing_evidence||[{code:outcome.blocker_code||'SPECIFIC_EVIDENCE_NOT_ESTABLISHED',detail:outcome.next_action||''}])
    .forEach(function(m){node('li',String(m.code)+' — '+String(m.detail||''),miss)});
   if((outcome.attempted_sources||[]).length){
    node('p','Automatic sources already tried:',primary);
    var tried=node('ul',null,primary);
    outcome.attempted_sources.forEach(function(a){node('li',String(a.source)+': '+String(a.status)+(a.detail?' ('+String(a.detail)+')':''),tried)});
   }
   // What Google shows by title (all results, also those that could not be opened); explanation only, never evidence.
   if(d.serp_titles&&d.serp_titles.note)node('p','What Google shows, from the titles of '+String(d.serp_titles.titles_seen)+' results (titles only, not evidence for a change): '+String(d.serp_titles.note),primary);
  }
  if(outcome.decision==='NO_CHANGE'&&outcome.closure_report){
   node('p','Closure report — nothing needs to change for the checked reader tasks:',primary);
   var closed=node('ul',null,primary);
   (outcome.closure_report.tasks_checked||[]).forEach(function(t){node('li',String(t.label)+' → '+String(t.destination_status).replace(/_/g,' ').toLowerCase(),closed)});
   if(outcome.closure_report.note)node('small',String(outcome.closure_report.note),primary);
  }
  if(outcome.intent_scope)node('p','What Google shows: compared only with '+String(outcome.intent_scope.compared_with)+' ('+String(outcome.intent_scope.results_of_this_type)+' of '+String(outcome.intent_scope.of)+' results). '+String(outcome.intent_scope.note),primary);
  if(outcome.decision==='NEW_DISTINCT_PAGE'){
   node('p','Distinct search intent verified: '+String(d.serp_intent?.intent||'')+' ('+String(d.serp_intent?.compatible_leads||d.serp_intent?.agreeing_leads||0)+' of '+String(d.serp_intent?.organic_leads_considered||0)+' organic results). No compatible same-site page was found.',primary);
   if(outcome.new_page_plan&&outcome.new_page_plan.page_type==='PRODUCT_OR_TOOL_PAGE')
    node('p','Google shows tool pages for this search. Create a separate tool page only if you offer such a tool, written from your real features, pricing and screenshots; keep the existing page and link to the tool page. Growth does not generate product claims.',primary);
   if(outcome.new_page_draft){
    node('h3','Proposed new page for review',primary);
    outcome.new_page_draft.sections.forEach(function(sec){node('strong',sec.h2,primary);node('pre',sec.paragraphs.join('\n\n'),primary)});
   }else node('p','Draft status: '+String(outcome.copy_status||'not available'),primary);
  }
  var pack=ownerReport&&d.handoff_package?.markdown;
  if(pack){
   var dlPack=node('button','Download owner package (.md)',primary);dlPack.type='button';
   dlPack.addEventListener('click',function(){
    var blob=new Blob([pack],{type:'text/markdown;charset=utf-8'});
    var href=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=href;a.download='contentscale-growth-owner-package.md';document.body.appendChild(a);a.click();a.remove();
    setTimeout(function(){URL.revokeObjectURL(href)},2000);
   });
  }
  if(d.page_content?.render_status)
   node('p','Page capture: '+String(d.page_content.render_status),primary);
  if(d.intent_resolution?.status)
   node('p','Search intent: '+String(d.intent_resolution.status)+
    (d.intent_resolution.original_keyword?' · Original tracked term: '+d.intent_resolution.original_keyword:''),primary);
  if(ownerReport&&outcome.decision==='IMPROVE_EXISTING'&&outcome.proposed_text){
   if(d.gap_list)node('p','This is Growth\'s suggestion. You can also choose yourself what goes on the page in “Choose what goes on your site” below.',primary);
   node('h3','Concrete improvement for editorial review'+(outcome.publication_readiness&&outcome.publication_readiness.status==='NOT_READY_FOR_PUBLICATION'?' — draft, not ready for publication':''),primary);
   // Reviewable is not publishable: say what still stands between this proposal and publication.
   var ready=outcome.publication_readiness;
   if(ready&&ready.baseline)node('p','Starting point: '+String(ready.baseline.note||''),primary);
   if(ready&&(ready.blockers||[]).length){
    var rb=node('div',null,primary);rb.className='growth-publication-blockers';
    node('strong',ready.status==='NOT_READY_FOR_PUBLICATION'?'Draft for review — not ready for publication':'Ready for your approval, with notes',rb);
    var bl=node('ul',null,rb);ready.blockers.forEach(function(b){var li=node('li',(b.required?'Required: ':'Recommended: ')+String(b.detail||b.code),bl);node('div','What to do: '+String(b.action||''),li)});
    node('small',String(ready.note||''),rb);
   }
   // Every unverified statement, for the owner to read: keep it (confirmed for your business) or remove it from the text.
   if(ready&&(ready.statements||[]).length&&main.getAttribute('data-owner-draft')==='true'){
    var sb=node('div',null,primary);sb.className='growth-claim-review';
    node('strong','Statements to check before publishing ('+ready.statements.length+')',sb);
    node('p','Growth found no source for these. Keep a statement when you confirm it is correct for your business (it may add useful information for readers); remove it when you cannot stand behind it. Removed statements leave the copied text.',sb);
    var sl=node('ol',null,sb);
    ready.statements.forEach(function(st){
     var li=node('li',null,sl);node('span','“'+st.text+'” ',li);
     var state=node('strong',st.decision==='KEEP'?'Kept — confirmed by you':st.decision==='REMOVE'?'Removed from the text':'Not reviewed yet',li);
     var row=node('div',null,li);
     [['KEEP','Keep (I confirm this)'],['REMOVE','Remove from the text'],['UNDECIDED','Undo']].forEach(function(a){
      if(a[0]==='UNDECIDED'&&st.decision==='UNDECIDED')return;
      var btn=node('button',a[1],row);btn.type='button';if(a[0]!=='KEEP'&&btn.style)btn.style.marginLeft='6px';if(a[0]===st.decision)btn.disabled=true;
      btn.addEventListener('click',async function(){
       btn.disabled=true;state.textContent='Saving…';
       try{var r=await fetch('/api/tracker-client/'+encodeURIComponent(token)+'/growth/claim-review?page_id='+encodeURIComponent(id),{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},
         body:JSON.stringify({target_page_id:ready.target_page_id,statement:st.text,decision:a[0]})});var j=await r.json();if(!j.success)throw Error(j.code||'Not saved');
        st.decision=a[0];applyClaimReviews(ready);if(last)render(last);
       }catch(e){state.textContent='Not saved: '+String(e.message||e);btn.disabled=false}
      });
     });
    });
   }
   node('p','Existing section: '+String(outcome.target_section||'unspecified'),primary);
   if(outcome.placement)node('p','Placement: '+String(outcome.placement.mode||'').replace(/_/g,' ').toLowerCase()+' — '+String(outcome.placement.reason||''),primary);
   if(outcome.existing_passage){node('strong','Existing observed passage',primary);node('pre',outcome.existing_passage,primary)}
   var extra=outcome.additional_sections||[];
   node('strong','Change 1 of '+(1+extra.length)+' — proposed replacement/addition, fact-check before approval',primary);
   if(outcome.draft_heading)node('p','New H2: '+String(outcome.draft_heading),primary);
   node('pre',outcome.proposed_text,primary);
   extra.forEach(function(a,i){
    node('strong','Change '+(i+2)+' of '+(1+extra.length)+' — fact-check before approval',primary);
    if(a.placement)node('p','Placement: '+String(a.placement.mode||'').replace(/_/g,' ').toLowerCase()+' “'+String(a.placement.section_heading||'')+'” — '+String(a.placement.reason||''),primary);
    if(a.heading)node('p','New H2: '+String(a.heading),primary);
    node('pre',String(a.text||''),primary);
   });
   if(outcome.source_comparison?.competitor_url){
    var competitor=node('p','Compared with: ',primary);
    link(outcome.source_comparison.competitor_url,outcome.source_comparison.competitor_heading||outcome.source_comparison.competitor_url,competitor);
    if(outcome.source_comparison.competitor_passage)node('pre',outcome.source_comparison.competitor_passage,primary);
   }
   node('p','This is a reviewable proposal, NOT a proven ranking gain or automatically verified missing answer.',primary);
   var notReady=!!(outcome.publication_readiness&&outcome.publication_readiness.status==='NOT_READY_FOR_PUBLICATION');
   var copyEdit=node('button',(notReady?'Copy draft for review — not for publication':'Copy proposed Growth edit')+((outcome.additional_sections||[]).length?' (all '+(1+outcome.additional_sections.length)+' changes)':''),primary);copyEdit.type='button';
   copyEdit.addEventListener('click',async function(){
    var material=window.growthEditCopyText(outcome);
    try{await navigator.clipboard.writeText(material);copyEdit.textContent='Copied'}
    catch(_){copyEdit.textContent='Copy unavailable'}
   });
  }else if(outcome.decision==='IMPROVE_EXISTING'&&outcome.copy_ready!==true){
   // The improvement itself is established; only the text is not. Say both, so the owner knows what is and is not ready.
   node('h3','Improvement identified — no approved publication text yet',primary);
   var tasks=(outcome.improvement_plan?.tasks||[]).map(function(t){return String(t.label||t.code)});
   if(tasks.length)node('p','Missing on '+String(outcome.target_url||'the target page')+': '+tasks.join(' · '),primary);
   node('p','Status: '+String(outcome.copy_status||'DRAFT_NOT_AVAILABLE').replace(/_/g,' ').toLowerCase()+'. '+(String(outcome.copy_status||'').startsWith('DRAFT_REJECTED')?'The proposed draft did not pass review; do not copy it. Select verified gaps in Step 3 to prepare new concepts.':'Writing starts after you choose the sections in Step 3; nothing has been published.'),primary);
  }else if(ownerReport&&d.editorial_review_draft?.draft?.sections?.length){
   node('p','A draft was generated but a distinct, paired content improvement is not verified. Review the draft and evidence below before approving any edit.',primary);
  }
  // One clear next step: AI answers only when needed, otherwise continue with selection.
  var aiSummary=d.ai_check&&d.ai_check.summary;
  var aiDone=!!(aiSummary&&aiSummary.total>0&&aiSummary.checked===aiSummary.total&&aiSummary.verifiable===aiSummary.total);
  var nav=node('p',null,primary);nav.id='growthDecisionNav';var next=node('a',aiDone?'Choose the improvements to write':'Review AI systems research (optional)',nav);
  next.href=aiDone?'#growthGapChoice':'#growthAiCheck';
  if(aiDone)node('small','AI answers have been saved for this query. You can continue with the selected improvements.',nav);
  // AI answers for this search term: offered right after the decision, read fresh on every load, never re-running research.
  if(d.ai_check){var aiBox=section('AI systems research · “'+d.ai_check.search_term+'”');aiBox.id='growthAiCheck';
   if(!d.ai_check.summary||!d.ai_check.summary.checked)node('p','No current independently verified AI answers. Gemini may check automatically; you may research other engines or continue using Google evidence. Writing will ask for your choice if required.',aiBox);
   renderAiCheck(aiBox,d);
   if(keepText){var t2=aiBox.querySelector('textarea:not([readonly])'),s2=aiBox.querySelector('select');if(t2)t2.value=keepText;if(s2&&keepEngine)s2.value=keepEngine}}
  // What the ranking pages have and this page does not: the editor chooses what goes on the page (Growth's own proposal
  // above is one suggestion; any item can be ticked here).
  // The editor's choice: every difference, ticked by the owner; text is written only for the selection.
  var renderChecklist=typeof window!=='undefined'&&window.renderGrowthGapChecklist;
  if(d.gap_list&&typeof renderChecklist==='function'){
   var gl=d.gap_list,writeUrl=gl.id&&gl.write_url;
   var choiceBox=node('details',null,container);choiceBox.id='growthGapChoice';choiceBox.hidden=true;
   node('summary','Optional editorial writing controls — the full content inventory is in the brief',choiceBox);
   try{renderChecklist({...gl,target_url:d.url},choiceBox,{write:writeUrl?async function(ids){
    // Without AI answers of the last 14 days the editor decides first: check AI, or continue without it.
    var choice=await aiGate(d);if(!choice)return {success:false,code:'Check the AI answers first (see “AI answers for …” above); your selection is kept.'};
    // The ticks are the owner's selection (saved deliberately first); writing then takes the next items from it.
    var post=function(u,b){return fetch(u,{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)}).then(function(r){return r.json()})};
    var sel=await post(writeUrl.replace('/auto-research/write','/auto-research/selection'),{gap_list_id:gl.id,item_ids:ids});
    if(!sel||sel.success===false)return sel;
    var written=await post(writeUrl,{gap_list_id:gl.id,item_ids:ids,ai_check_choice:choice});
    // Once the user's explicit writing action finishes, expose the real saved
    // CMS handoff immediately, using its own query rather than the page seed.
    if(written&&written.success===true&&written.stored===true&&written.cms_handoff?.url){
     d.cms_handoff=written.cms_handoff;
     if(d.gap_list){
      d.gap_list.cms_url=written.cms_handoff.url;
      var newlyWritten=(written.sections||[]).map(function(sec){return String(sec.item_id||'')}).filter(Boolean);
      d.gap_list.written_ids=[...new Set([...(d.gap_list.written_ids||[]).map(String),...newlyWritten])];
     }
     pointHandoff(d);
     var handoff=document.getElementById('growthEditorHandoff');
     if(handoff){
      if(handoff.parentNode)handoff.parentNode.hidden=false;
      handoff.textContent='Review saved Growth copy → Prepare CMS package';
     }
     var finish=document.getElementById('growthFinalActions');
     if(finish){
      finish.hidden=false;
      var note=finish.querySelector('.growth-finish-note');
      if(note)note.textContent='✓ Growth copy saved for this question. Review the sections and claims in the CMS handoff. Nothing was published.';
     }
     if(NOWC){NOWC.written=(d.gap_list?.written_ids||[]).length||1;trUpdate(trPicked())}
    }
    return written}:null,
    rerunResearch:refreshChangedPageResearch})}catch(e){}
  }
  // Everything below is the evidence behind steps 1–3: collapsed, so the page shows the decisions first.
  researchDetails=node('details',null,container);researchDetails.id='growthEvidence';
  node('summary','Research details — the evidence behind this (search results, competitors, next pages, technical data)',researchDetails);
  var superseded=!!(decision.final_decision&&recommendation&&recommendation.stage==='RESEARCH_STARTING_POINT');
  var s=superseded?section('How the research started'):section('Research context and next check');
  if(superseded)node('p','Starting point only. The decision at the top of this report ('+String(decision.final_decision.decision||'').replace(/_/g,' ')+') replaces this step.',s);
  if(recommendation){
   node('h3',recommendation.title,s);
   node('p',recommendation.reason,s);
   if(!superseded)node('p','Do this: '+recommendation.instruction,s);
   if(recommendation.related_pages_to_check?.length){
    node('strong','Check an existing page before creating a new one:',s);
    recommendation.related_pages_to_check.forEach(u=>{var item=node('p',null,s);link(u,u,item)});
   }
   node('small','Safety: '+recommendation.stop_before,s);
   node('p',decision.protection?.case_study_locked?'Case Study is active: research and review only. No live edits or publishing.':'No automatic publishing. Owner reviews any CMS changes.',s);
   if(decision.protection?.preserve_existing_top_rankings){
    node('strong','Protect already performing queries',s);
    node('p',(decision.protected_queries||[]).map(q=>q.query+' (position '+q.position.toFixed(1)+', '+q.clicks+' clicks)').join(' · '),s);
   }
   node('small',(decision.excluded_queries||[]).length+' off-intent, stale or unverified queries excluded from recommendations. GSC import date is not its measurement period.',s);
   var copy=node('button','Copy this editorial action',s);copy.type='button';if(superseded)copy.hidden=true;
   copy.addEventListener('click',async function(){
    var content=[d.url,recommendation.title,recommendation.reason,recommendation.instruction,
      'Review related pages: '+(recommendation.related_pages_to_check||[]).join(', '),
      recommendation.stop_before,decision.protection?.case_study_locked?'CASE STUDY LOCKED — no edits':'Editorial approval required'].join('\n');
    try{await navigator.clipboard.writeText(content);copy.textContent='Copied — ready for editorial review'}
    catch(_){copy.textContent='Copy unavailable — use Download research report'}
   });
  }else node('p','A single actionable recommendation is not yet available. See supporting evidence.',s);
  var opportunity=d.autonomous_growth_opportunity||{};
  if(opportunity.primary_opportunity){
   s=section(opportunity.superseded_by?'Earlier research step (replaced by the decision at the top)':'Additional search growth opportunity — evidence led');
   if(opportunity.superseded_by)node('p','Kept for traceability only. The leading decision is the one at the top of this report ('+String(opportunity.leading_decision||'').replace(/_/g,' ').toLowerCase()+'); any different advice in this step no longer applies.',s);
   var op=opportunity.primary_opportunity;
   node('h3',op.query,s);
   node('p','Observed exact-page GSC: '+op.observed_impressions+' impressions, '+op.observed_clicks+' clicks, '+op.observed_ctr_pct+'% CTR, average position '+op.observed_average_position+'.',s);
   node('small','GSC import: '+(op.imported_at||'unknown')+'; underlying measurement range not confirmed by this export.',s);
   node('p',op.analysis,s);
   var proposal=opportunity.recommendation||{};
   node('strong','Next researched action',s);
   node('p',proposal.editorial_next||'Verify distinct search intent and existing-site coverage first.',s);
   node('p','Reader outcome: '+(proposal.practical_reader_deliverable||'Useful, verifiable next steps'),s);
   node('p','Internal linking: '+(proposal.internal_link_handoff||'Verify before suggesting a link.'),s);
   if(opportunity.editorial_package){
    var pkg=opportunity.editorial_package;
    node('h3','Prepared editorial next step',s);
    node('p','Decision: '+pkg.decision+(pkg.proposed_target_url?' · Target: '+pkg.proposed_target_url:''),s);
    node('p','Useful outcome for the reader: '+pkg.visitor_outcome,s);
    var steps=node('ol',null,s);
    (pkg.reader_steps||[]).forEach(function(step){
     var li=node('li',null,steps);node('strong',step.heading+': ',li);
     node('span',step.action+' Deliverable: '+step.output,li);
    });
    if(pkg.internal_link_recommendation){
     node('p','Possible contextual link: '+pkg.internal_link_recommendation.suggested_anchor,s);
     link(pkg.internal_link_recommendation.destination,'Review destination page',s);
    }
    node('small',pkg.verification_gate,s);
   }
   var copy=opportunity.evidence_guided_copy||{};
   if(copy.status){
    node('h3','Evidence-guided editorial copy',s);
    node('p','Status: '+copy.status,s);
    if(copy.target_url)link(copy.target_url,'Inspected target URL',s);
    if(copy.one_next_action){
     node('strong','One next action: '+copy.one_next_action.code,s);
     node('p',copy.one_next_action.instruction,s);
    }
    if((copy.held_possible_duplicates||[]).length)
     node('p',(copy.held_possible_duplicates||[]).length+' possible duplicate additions held back pending comparison.',s);

    (copy.proposed_additions||[]).forEach(function(proposal){
     var item=node('div',null,s);
     node('strong',proposal.proposed_heading,item);
     node('p',proposal.reviewable_paragraph,item);
     node('small','Review before use: '+proposal.action,item);
    });
    if(copy.verification)node('small',copy.verification,s);
   }
   node('strong','Related existing pages to investigate',s);
   if(opportunity.existing_destinations?.length)opportunity.existing_destinations.forEach(function(x){
    var item=node('p',null,s);link(x.url,x.url,item);node('small','Not yet verified as matching the intent.',item);
   });else node('p','No relevant same-site page was established from the available Tracker inventory. Do not invent a destination.',s);
   node('small','Remaining verification: '+(opportunity.verification_needed||[]).join(' · '),s);
   node('small','Protection: no homepage title/H1 rewrite, no automatic new page, no Case Study changes or publication.',s);
  }
  if(main.getAttribute('data-owner-draft')!=='true'){
   s=section('Research-only access');
   node('p','This is an evidence report, NOT a complete Growth draft. Use the Tracker owner link to create a full editorial review draft and download the combined JSON. GSC is optional.',s);
  }
  var destinationGsc=d.destination_gsc_evidence||{};
  if(destinationGsc.target_url){
   s=section('Selected page · search evidence');
   node('p','Destination: '+destinationGsc.target_url,s);
   if(destinationGsc.exact_query_verified&&destinationGsc.metrics){
    var dm=destinationGsc.metrics;
    node('p','Verified for this page and query: '+dm.impressions+' impressions, '+dm.clicks+
     ' clicks, average position '+dm.average_position+'.',s);
    node('small','GSC imported: '+(dm.imported_at||'unknown')+
     ' · actual measurement period: unknown. Homepage metrics were not reused.',s);
   }else{
    node('p','No exact-page verified GSC for this destination/query ('+
     String(destinationGsc.status||'not checked')+'). Homepage data will not be assigned to this page.',s);
    node('small','Public-page and competitor research may continue without GSC. No verified Google click gain can be claimed.',s);
   }
  }
  var sample=d.evidence_bound_example||{};
  if(sample.status==='DESTINATION_GSC_EVIDENCE_REQUIRED'){
   s=section('Growth evidence · target page verification needed');
   node('p','GSC clicks and impressions belong to the tracked page, not the proposed destination. No destination-specific GSC example has been prepared; this does NOT block source-grounded editorial drafting.',s);
   if(sample.source_metrics_url)node('p','Measured source: '+sample.source_metrics_url,s);
   if(sample.target_metrics_url)node('p','Destination requiring its own GSC data: '+sample.target_metrics_url,s);
   node('small',sample.one_next_action||'Exact destination GSC is required for click/position claims, not editorial drafting.',s);
  }
  if(sample.status==='EVIDENCE_BOUND_EXAMPLE_FOR_REVIEW'&&sample.proposed_text){
   s=section('Evidence-based example · editorial review');
   node('h3',sample.heading,s);
   node('p',sample.proposed_text,s);
   if(sample.target_url){node('strong','Existing page to review: ',s);link(sample.target_url,sample.target_url,s);}
   node('small','Observed source: '+String(sample.evidence?.source_url||'Unknown')+
    ' · GSC imported: '+String(sample.evidence?.imported_at||'Unknown')+
    ' · actual measurement period: '+String(sample.evidence?.measurement_window||'Unknown'),s);
   node('small',sample.editorial_check||'Check for duplicates before proposing any insertion.',s);
   node('p','This is a grounded candidate example, not a verified content gap and not published.',s);
   var copyExample=node('button','Copy evidence-based example',s);copyExample.type='button';
   copyExample.addEventListener('click',async function(){
    try{await navigator.clipboard.writeText(sample.heading+'\n\n'+sample.proposed_text);
     copyExample.textContent='Copied — ready for editorial review'}
    catch(_){copyExample.textContent='Clipboard unavailable — use report JSON'}
   });
  }
  // Owner-only Growth -> Pre-Write handoff. The Tracker validates page id and exact URL
  // before filling the Brief, preventing cross-account and cross-page contamination.
  if(main.getAttribute('data-owner-draft')==='true' && d.url){
   var pwSection=section('Need deeper content research?');
   node('p','Open this exact page and working question in Pre-Write. Review existing HTML before adding a new section.',pwSection);
   var params='prewrite=1&page_id='+encodeURIComponent(id)+'&url='+encodeURIComponent(d.url)+
     '&keyword='+encodeURIComponent(String(runQuery||d.search_discovery?.target_query||d.practical_growth_plan?.focus_query||''));
   var prewrite=node('a','Open this page in Pre-Write',pwSection);
   prewrite.href='/track/'+encodeURIComponent(token)+'?'+params;
   prewrite.className='growth-prewrite-handoff';
  }
  var discovery=d.search_discovery||{};
  // Optional shared renderer (growth-competitor-overview.js); the report renders fully without it.
  var renderOverview=typeof window!=='undefined'&&window.renderGrowthCompetitorOverview;
  if(d.competitor_overview&&typeof renderOverview==='function'){
   try{renderOverview(d.competitor_overview,node('section',null,researchDetails||container))}catch(e){}
  }
  s=section('Search competitors for this Growth query');
  var liveRivals=(d.competitors?.live_reviewed||[]).filter(x=>
   x.discovery_source==='BING_PUBLIC_RSS'||x.discovery_source==='SERPER_GOOGLE_ORGANIC');
  var googleSource=discovery.source==='SERPER_GOOGLE_ORGANIC';
  node('p','Search topic: '+(discovery.target_query||discovery.query||'Not established')+
   ' · Source: '+(googleSource?'Google organic (optional provider)':'Public Bing RSS')+
   ' · Status: '+(discovery.status||'NOT_CHECKED')+
   ' · '+liveRivals.length+' competitor HTML pages retrieved.',s);
  var sc=discovery.scope||{},loc=discovery.search_locale||{};
  var marketText=(sc.searched_markets||[]).length?sc.searched_markets.join(' + ').toUpperCase()+' / '+String(sc.language||'en'):'US / English';
  node('small',googleSource?'Google organic listings observed through the configured optional Serper.dev ('+marketText+'). These are search-result observations, not verified target-page GSC rankings or traffic.':
    'Free public Bing RSS discovery is optional and may be blocked. This source does not verify Google rankings; an optional configured Google lookup is tried only when free discovery returns no relevant leads.',s);
  // Research per target market: which markets were researched, whether the market was set by the owner or derived.
  var cov=discovery.market_coverage||{};
  if(loc.source||cov.status){
   var mk=node('div',null,s);
   node('small','Search market: '+(loc.country||'US (default)')+(loc.hl?' · language '+loc.hl+(loc.language_source==='SET_IN_TRACKER'?' (set in Growth)':loc.language_source==='FROM_PREWRITE_BRIEF'?' (from the Pre-Write brief)':loc.language_source==='SITE_DEFAULT'?' (site default)':''):'')+(loc.brief?' · Pre-Write brief #'+loc.brief.id:'')+' · '+(loc.source==='SET_IN_TRACKER'?'set in Growth':loc.source==='FROM_PREWRITE_BRIEF'?'from the Pre-Write brief':loc.source==='SITE_DEFAULT'?'site default (Growth Cockpit)':loc.source==='OPPORTUNITY_FINDER'?'this run only (Opportunity Finder)':'derived from the page ('+String(loc.source||'').toLowerCase().replace(/_/g,' ')+'), not confirmed')+
    (loc.priority_confirmed===false?' · the order of the markets is a guess from how often the headings name them':''),mk);
   (cov.markets||[]).forEach(function(m){node('small',' '+m.name+': '+(m.researched?'researched ('+(m.provider||'search')+', '+m.usable_results+' usable result(s))':'not researched'),node('div',null,mk))});
   if(cov.note)node('small',cov.note,node('div',null,mk));
   if(d.market_setting_url&&loc.source!=='SET_IN_TRACKER'&&loc.source!=='FROM_PREWRITE_BRIEF'&&loc.source!=='SITE_DEFAULT')node('small','Set the target markets at the top of this page to research the right countries.',mk);
  }
  if(discovery.free_discovery_status)node('small','Free search: '+discovery.free_discovery_status,s);
  if(discovery.optional_google_status)node('small','Optional Google search: '+discovery.optional_google_status,s);
  if(discovery.reason)node('small','Source status: '+discovery.reason,s);
  if(liveRivals.length){
   liveRivals.forEach(function(c){
    var item=node('div',null,s);link(c.url,c.title||c.url,item);
    node('small','Observed H2 topics: '+(c.h2||[]).slice(0,6).join(' · '),item);
   });
  }else{
   node('p','No newly discovered competitors could be verified for this exact search topic. Historical leads remain in the detailed research, not as substitutes for a verified live comparison.',s);
  }
  var plan=d.practical_growth_plan||{},change=plan.change||{};
  var pairs=plan.competitors?.side_by_side||[];
  if(pairs.length){
   s=section('Side-by-side: what the competitor actually says');
   pairs.forEach(function(pair){
    var block=node('div',null,s);
    node('h3','Competitor: '+pair.competitor_section,block);
    node('p','Observed excerpt: '+(pair.competitor_excerpt||'Not available'),block);
    node('p','Your section: '+(pair.tracked_page_section||'No matching section in inspected HTML'),block);
    if(pair.tracked_page_excerpt)node('p','Your observed excerpt: '+pair.tracked_page_excerpt,block);
    node('small',pair.interpretation,block);
    node('small','What to do: '+pair.editorial_action,block);
    link(pair.competitor_url,pair.competitor_url||'Competitor source unavailable',block);
   });
  }
  var questions=plan.competitors?.comparison_questions||[];
  if(questions.length){
   s=section('What the relevant competitors cover');
   node('p','Observed competitor topics to compare with the current page; differences are NOT automatically missing content.',s);
   questions.forEach(function(q){
    var block=node('div',null,s);
    node('strong',q.observed_heading,block);
    node('small',q.editorial_check,block);
    link(q.competitor_url,q.competitor_url||'Observed source unavailable',block);
   });
  }
  s=section('Prepared improvement · review before publishing');
  if(change.target_section)node('p','Keep this existing section: "'+change.target_section+'"',s);
  node('p',change.summary||'A supported content change is not available from the inspected source.',s);
  if(change.ready_to_review_text?.length){
   var formatted=change.ready_to_review_text.join('\n\n');
   node('h3','Proposed copy — not yet published',s);
   change.ready_to_review_text.forEach(p=>node('p',p,s));
   var copyDraft=node('button','Copy proposed text',s);copyDraft.type='button';
   copyDraft.addEventListener('click',async function(){
    try{await navigator.clipboard.writeText(formatted);copyDraft.textContent='Text copied'}
    catch(_){copyDraft.textContent='Copy unavailable on this browser'}
   });
   node('small','Only insert if the original section does not already answer this well. Review claims, accuracy, placement and duplicate content.',s);
   var save=node('button','Download editorial brief (.md)',s);save.type='button';
   save.addEventListener('click',function(){
    var lines=['# ContentScale Growth · Editorial improvement (not published)','',
      'Original URL: '+String(d.url||''),'Working query: '+String(plan.focus_query||'Unknown'),
      'Case Study protected: '+(plan.guard?.case_study_locked?'YES':'NO'),'',
      '## Existing section to review',change.target_section||'Choose the appropriate existing section',
      '','## Proposed improvement',...change.ready_to_review_text,'',
      '## Why this is being reviewed',String(recommendation?.reason||''),'',
      '## Review guard',String(change.summary||''),'',
      'Do not change the original page, live Case Study or publish without editor approval.',
      'GSC imported_at is not a reporting-period boundary; no promised ranking or click uplift.'];
    var blob=new Blob([lines.join('\n\n')],{type:'text/markdown;charset=utf-8'});
    var href=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=href;a.download='contentscale-growth-editorial-brief.md';document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(href),2000);
   });
  }else{
   node('h3','Specific editorial steps',s);
   list(change.steps||[],s,x=>x);
  }
  if(plan.guard?.case_study_locked)node('p','The Case Study remains locked. This is an editorial proposal only; no published content or baseline has changed.',s);
  if(main.getAttribute('data-owner-draft')==='true'){
   s=section('Prepare a full reviewed editorial draft');
   node('p','Owner-only drafting from the selected, observed Growth destination and working query. No CMS connection, new URL or automatic publication. Case Studies stay protected.',s);
   var distinctDestination=!!destinationGsc.target_url&&destinationGsc.target_url!==d.url;
   var draftSourceUrl=distinctDestination?destinationGsc.target_url:d.url;
   var draftPageId=distinctDestination?Number(destinationGsc.target_page_id):Number(id);
   var validDraftPage=Number.isSafeInteger(draftPageId)&&draftPageId>0;
   node('p','Draft source URL: '+String(draftSourceUrl||'Unavailable'),s);
   var prepare=node('button','Prepare detailed draft for review',s);prepare.type='button';
   var output=node('div',null,s),draftStatus=node('small',
    validDraftPage?'Optional AI assistance; a review-only draft does not change any live page.':
     'Selected destination is not a verified Tracker page belonging to this account; drafting the homepage instead is blocked.',s);
   if(!validDraftPage){
    prepare.disabled=true;
    if(!d.report_completion)d.editorial_review_draft={status:'DESTINATION_TRACKER_PAGE_REQUIRED',target_url:draftSourceUrl||null,
     auto_started:false,published:false,case_study_unchanged:true};
   }else if(!d.report_completion){
    d.editorial_review_draft={status:'PREPARING',target_url:draftSourceUrl,
     auto_started:true,published:false,case_study_unchanged:true};
    document.getElementById('downloadResearch').disabled=true;
   }
   var showDraftResult=function(result){
    output.textContent='';
    if(String(result.target_url||'')!==String(draftSourceUrl||'')){
     draftStatus.textContent='Draft URL mismatch · no text displayed.';
     return;
    }
    if(result.status==='WRITING_ON_SELECTION'){
     draftStatus.textContent='No text written yet. Choose what goes on your site in the list above and write only those, or prepare a draft for the automatic plan with the button.';
     return;
    }
    if(result.status!=='AI_DRAFT_REVIEW_REQUIRED'||!result.draft?.sections?.length){
     draftStatus.textContent='Detailed draft status: '+String(result.status||'NO_DRAFT')+
      (result.error_code?' ('+String(result.error_code).slice(0,110)+')':'')+
      '. The researched evidence is available; no page was published.';
     return;
    }
    var draft=result.draft;
    var liveDraftSource=result.source_type==='LIVE_PUBLIC_HTML';
    draftStatus.textContent='Draft prepared · '+(liveDraftSource?'CURRENT PUBLIC HTML':'SAVED TRACKER HTML — CHECK FRESHNESS')+
     ' · editor approval required · NOT published'+(d.case_study_locked?' · active Case Study protected':'');
    node('p','Research questions from current competitor reading: '+
     String(result.competitor_research_passages_used||0)+
     ' · editorial comparison only, not proven gaps or copied competitor text.',output);
    var gsc=result.gsc_context||{},gscStatus=gsc.status||'NO_VERIFIED_GSC';
    node('p','GSC (optional): '+gscStatus+
     '. Source and destination URL measurements are kept separate. Existing successful queries are protected; missing GSC never blocks this draft.',output);
    if(gsc.source_query_metrics&&gsc.source_url)
     node('small','Source-page opportunity for “'+gsc.source_query_metrics.query+
      '”: '+gsc.source_query_metrics.impressions+' impressions, '+
      gsc.source_query_metrics.clicks+' clicks, average position '+
      gsc.source_query_metrics.average_position.toFixed(1)+
      ' — belongs to '+gsc.source_url+', NOT the draft destination.',output);
    node('h3','Draft proposal — editorial review required',output);
    if(draft.seo_title)node('p','Suggested title (do not replace a strong ranking title automatically): '+draft.seo_title,output);
    if(draft.meta_description)node('p','Suggested description: '+draft.meta_description,output);
    // Only sections that passed the checks are presented as a proposal. Rejected provider text is never rendered or copied.
    var acceptedSections=draft.sections.filter(function(sec){return sec.review_status!=='REJECTED_NOT_PART_OF_PROPOSAL'});
    var rejectedSections=draft.sections.filter(function(sec){return sec.review_status==='REJECTED_NOT_PART_OF_PROPOSAL'});
    acceptedSections.forEach(function(section){
     node('h3',section.h2,output);
     (section.paragraphs||[]).forEach(p=>node('p',p,output));
    });
    if(rejectedSections.length){
     node('strong','Generated but rejected — NOT part of the proposal (text withheld):',output);
     rejectedSections.forEach(function(sec){node('p','• '+String(sec.h2)+' — '+(sec.rejection_reasons||[]).map(function(x){return String(x.code)}).join(', '),output)});
    }
    node('small','Only source-supported facts may be published after verification. Preserve original H1, existing useful content, images and URL. No auto publishing.',output);
    var content=['# Growth editorial proposal — not published','',
     'Original URL: '+String(result.target_url||''),'Source: '+String(result.source_type||'UNKNOWN'),
     'Source checked: '+String(result.source_retrieved_at||'Unknown — historical snapshot possible'),
     'Chosen Growth query: '+String(recommendation?.query||plan.focus_query||''),
     'Case Study locked: '+(d.case_study_locked?'YES':'NO'),'', 'Suggested SEO title: '+String(draft.seo_title||''),
     'Suggested description: '+String(draft.meta_description||''),'',
     ...acceptedSections.flatMap(section=>['## '+section.h2,...(section.paragraphs||[]),'']),
     'All claims require owner review. No live content has been modified.'].join('\n\n');
    var copyFull=node('button','Copy complete draft',output);copyFull.type='button';
    copyFull.addEventListener('click',async function(){
     try{await navigator.clipboard.writeText(content);copyFull.textContent='Draft copied'}
     catch(_){copyFull.textContent='Clipboard unavailable'}
    });
    var download=node('button','Download full draft (.md)',output);download.type='button';
    download.addEventListener('click',function(){
     var blob=new Blob([content],{type:'text/markdown;charset=utf-8'});
     var href=URL.createObjectURL(blob),a=document.createElement('a');
     a.href=href;a.download='contentscale-growth-full-editor-draft.md';document.body.appendChild(a);a.click();a.remove();
     setTimeout(()=>URL.revokeObjectURL(href),2000);
    });

   };
   var prepareDraft=async function(){
    prepare.disabled=true;draftStatus.textContent='Preparing a source-grounded draft without publishing…';
    output.textContent='';
    try{
     // Owner completion is composed server-side using the same authenticated
     // editorial-draft handler. The downloaded JSON is the complete server result,
     // never a browser-only mutation of a research-only response.
     var response=await fetch('/api/tracker-client/'+encodeURIComponent(token)+
      '/growth/auto-research/complete?page_id='+encodeURIComponent(id),{
      method:'POST',credentials:'same-origin',cache:'no-store',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({page_id:Number(id)})
     });
     var composite=await response.json();
     if(!response.ok||composite.success!==true)
      throw Error(composite.code||'Complete Growth report unavailable');
     var result=composite.editorial_review_draft||{};
     if(String(result.target_url||'')!==String(draftSourceUrl||''))
      throw Error('DRAFT_SOURCE_URL_MISMATCH');
     pointHandoff(composite);
     if(last===d){
      last=composite;
      d.editorial_review_draft=result;
     }
     showDraftResult(result);
    }catch(error){
     var errorCode=String(error.message||error||'DRAFT_UNAVAILABLE').slice(0,110);
     if(last===d)d.editorial_review_draft={status:'DRAFT_UNAVAILABLE',error_code:errorCode,
      auto_started:true,target_url:draftSourceUrl,published:false,case_study_unchanged:true};
     draftStatus.textContent='Detailed draft not available: '+errorCode+'. The research remains available.';
    }finally{
     prepare.disabled=false;
     if(last===d||last?.generated_at===d.generated_at){
      document.getElementById('downloadResearch').disabled=false;
      document.getElementById('researchStatus').textContent=
       'Research complete · editorial draft: '+String(d.editorial_review_draft?.status||'UNKNOWN')+' · NOT published.';
     }
    }
   };
   prepare.addEventListener('click',prepareDraft);
   // This page was explicitly opened to perform owner Growth research. Complete
   // the optional second step automatically; do not require another button press.
   // Non-owner sessions and untracked destinations never invoke the AI endpoint.
   if(validDraftPage&&d.report_completion)showDraftResult(d.editorial_review_draft||{status:'NO_DRAFT_RESULT',target_url:draftSourceUrl});
   // No automatic writing: the owner chooses (selection above, or this button for the automatic plan).
  }
  s=section('What happened to the other research?');
  var rows=plan.classifications||[],categories=plan.query_categories||{};
  node('p',rows.length+' GSC queries classified · '+(categories.PROTECT||0)+' protected · '+
   (categories.IMPROVE_EXISTING||0)+' investigated · '+(categories.SEPARATE_OR_UNCONFIRMED_INTENT||0)+' other or unconfirmed intent · '+
   (categories.BRAND_NAVIGATION||0)+' branded',s);
  var other=node('details',null,s);node('summary','See every query and why it was kept or separated',other);
  if(rows.length)table(['Search query','Evidence','Decision'],
    rows.map(q=>[q.query,q.impressions+' impressions · '+q.clicks+' clicks · position '+(q.position===null?'unknown':q.position.toFixed(1)),q.category+': '+q.meaning]),other);
  else node('p','GSC is optional; this plan can still be reviewed without ranking data.',other);
  var rival=plan.competitors||{};
  node('p',(rival.inspected||0)+' competitor pages inspected · '+(rival.relevant_to_action||0)+' relevant to the selected query by topic · '+
   (rival.requiring_separate_intent_review||0)+' kept as other-intent research.',s);
  node('small',rival.warning||'No current SERP ranking claim is established.',s);
  var rivals=node('details',null,s);node('summary','See inspected competitor pages and relevance',rivals);
  (rival.classification||[]).forEach(c=>{var item=node('div',null,rivals);link(c.url,c.title||c.url,item);
   node('small',c.category+' — '+c.reason,item)});
  // Guided Tracker Growth actions: one blue next step; reviewed actions green; future steps neutral.
  var sc=d.spoke_candidates,fn=d.reader_funnel;
  if(sc||fn){
   var beyond=section('Beyond this page · opportunities and next actions');
   var guidance=node('p','Review one evidence-backed opportunity at a time. Nothing is published automatically.',beyond);
   guidance.className='cs-growth-guidance';
   var actionList=node('div',null,beyond);actionList.className='cs-growth-action-list';
   var actions=[];
   function addAction(title,desc,detailLines){
    var card=node('div',null,actionList);card.className='cs-growth-action';
    var head=node('div',null,card);head.className='cs-growth-action-head';
    var state=node('span','○',head);state.className='cs-growth-state';
    var body=node('div',null,head);body.className='cs-growth-action-copy';
    node('strong',title,body);node('p',desc,body);
    var action=node('button','Review evidence',card);action.type='button';action.className='cs-growth-action-button';
    var detail=node('div',null,card);detail.className='cs-growth-action-detail';detail.hidden=true;
    detailLines.forEach(function(line){node('p',line,detail)});
    var status=node('small','Not reviewed',card);status.setAttribute('role','status');
    var item={card:card,state:state,button:action,detail:detail,status:status,reviewed:false};
    actions.push(item);
    action.addEventListener('click',function(){
     if(item.reviewed){item.detail.hidden=!item.detail.hidden;action.textContent=item.detail.hidden?'Show evidence':'Hide evidence';return}
     item.reviewed=true;item.detail.hidden=false;action.textContent='Hide evidence';status.textContent='Reviewed — proposal only. Confirm intent and evidence before making changes.';
     refreshActions();
    });
   }
   function refreshActions(){
    var next=actions.findIndex(function(a){return !a.reviewed});
    actions.forEach(function(a,i){
     a.card.classList.toggle('cs-growth-done',a.reviewed);
     a.card.classList.toggle('cs-growth-current',!a.reviewed&&i===next);
     a.card.classList.toggle('cs-growth-future',!a.reviewed&&i!==next);
     a.state.textContent=a.reviewed?'✓':i===next?'→':'○';
     a.button.disabled=!a.reviewed&&i!==next;
     if(!a.reviewed){a.button.textContent=i===next?'Review next opportunity':'Complete previous step first';a.status.textContent=i===next?'Next action':'Available after the previous step'}
    });
    guidance.textContent=next<0?'All listed opportunities reviewed. No changes have been published.':'Next: review opportunity '+(next+1)+' of '+actions.length+'. Nothing is published automatically.';
   }
   if(sc){
    node('h3','Possible new pages (research first)',beyond);
    // An already tracked keyword isn't a separate page opportunity (owner: "Research: consultor geo" on the consultor geo page).
    var normTopic=function(v){return String(v||'').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()};
    var topic=normTopic(d.original_tracked_keyword),sameUrl=function(v){return String(v||'').replace(/\/+$/,'')===String(d.url||'').replace(/\/+$/,'')};
    var tw=topic?topic.split(' ').filter(function(w){return w.length>2}):[];
    // A variant that holds every word of this page's tracked keyword ("consultor geo españa") belongs to this page too.
    var variantOfThis=function(q){var w=normTopic(q).split(' ');return tw.length>0&&tw.every(function(x){return w.indexOf(x)>=0})};
    var candidates=(sc.candidates||[]).filter(function(c){return !(topic&&normTopic(c.query)===topic)&&!variantOfThis(c.query)&&!(c.url&&sameUrl(c.url))});
    if(candidates.length){
     candidates.forEach(function(c){
      addAction('Research: '+c.query, String(c.impressions)+' impressions · '+String(c.clicks)+' clicks · position '+String(c.best_position),
       ['Next step: '+String(c.next||'Start a Pre-Write brief and verify live SERP intent and overlap.'),'Related terms: '+String((c.variants||[]).join(', ')||c.query),'This is a candidate, not approval to publish.']);
     });
    }else node('p',(sc.candidates||[]).length?'No separate page to research: the suggested keyword already belongs to this page. Continue with the improvements above.':String(sc.note||'No candidates.'),beyond);
    if((sc.belongs_elsewhere||[]).length){
     var other=node('details',null,beyond);node('summary','Queries already served by tracked pages',other);
     (sc.belongs_elsewhere||[]).forEach(function(x){var item=node('p',x.query+' → ',other);link(x.url,x.url,item)});
    }
    if((sc.excluded||[]).length){
     var REASON={OWN_BRAND_TERM:'your own brand',NAMES_A_PLACE_THIS_SITE_DOES_NOT_SERVE:'names a place this site does not serve',
      VARIANT_OF_THIS_PAGE_FOCUS_TERM:'a variant of this page\'s own focus term',NO_TOPIC_WORDS:'no topic words'};
     var ex=node('details',null,beyond);node('summary','Search terms left out, with the reason ('+sc.excluded.length+')',ex);
     sc.excluded.forEach(function(x){node('p',x.query+' — '+(REASON[x.reason]||x.reason)+' ('+x.impressions+' impressions, position '+x.position+')',ex)});
    }
    if(sc.rule)node('small',sc.rule,beyond);
   }
   if(fn){
    node('h3','From information to action',beyond);
    if(fn.for_url){var fu=node('p','For the page that answers this search: ',beyond);link(fn.for_url,fn.for_url,fu)}
    if(fn.status==='FUNNEL_PROPOSAL'){
     var steps=(fn.stages||[]),actionStages=steps.filter(function(st){return st.stage!=='INFORMATION'});
     actionStages.forEach(function(st){
      addAction('Review a relevant next step',String(st.role||st.url||'Relevant page'),
       ['Destination: '+String(st.url||'Not established'),'Topic match: '+String(st.topic_match||'Not established'),
        st.link&&st.link.status==='LINK_CANDIDATE_FOR_REVIEW'?'Suggested context: '+String(st.link.under_heading||'')+(st.link.anchor_text?' — anchor: '+String(st.link.anchor_text):' — write your own link text'):String(st.link&&st.link.action||'Verify a contextual link before editing.'),
        'The informational answer must remain complete; no promotional claims are added.']);
     });
     var rules=node('details',null,beyond);node('summary','Editorial safeguards',rules);
     (fn.rules||[]).forEach(function(rule){node('p',rule,rules)});
    }else node('p',String(fn.note||fn.status),beyond);
   }
   if(actions.length)refreshActions();
   else node('p','No actionable evidence-backed opportunities were found for this page.',beyond);
  }
  node('h2','Technical evidence, Search and AI observations',researchDetails);
  s=section('Automatic research evidence');
  var summary=d.summary||{};
  node('p','Primary page: '+String(summary.primary_source||'UNKNOWN')+
   ' · Checked: '+(summary.live_retrieved_at||'saved snapshot only')+
   ' · Observed competitors: '+(summary.competitors_live_reviewed??0),s);
  node('p','Case Study: '+(d.case_study_locked?'Protected — research only; no publishing':'Research / editor review permitted'),s);
  if(d.evidence_warnings&&d.evidence_warnings.length)node('small','Evidence warnings: '+d.evidence_warnings.join('; '),s);
  s=section('Page analysis — observed facts');
  var sig=d.page_content?.signals||{},headings=d.page_content?.headings||{};
  if(sig.available){
   table(['Signal','Observation'],[
    ['Title',headings.title||'Not found in inspected HTML'],
    ['Meta description',headings.description||'Not found in inspected HTML'],
    ['H1 / H2 counts',(sig.h1_count_observed??'Unknown')+' / '+(sig.h2_count_observed??'Unknown')],
    ['Canonical / noindex',(sig.canonical_tag_observed?'canonical observed':'canonical not observed')+'; '+(sig.noindex_directive_observed?'noindex observed':'noindex not observed')],
    ['Internal / external links',(sig.internal_links_observed??'Unknown')+' / '+(sig.external_links_observed??'Unknown')],
    ['Images missing alt',(sig.images_missing_alt_observed??'Unknown')+' of '+(sig.images_observed??'Unknown')],
    ['Approx. excerpt words',sig.approx_excerpt_words]
   ],s);
   node('h3','Existing section headings',s);list(headings.h2||[],s,x=>x);
  }else node('p','Live page and saved HTML are unavailable. No page structure conclusions are being invented.',s);
  node('small',sig.caution||'Page evidence is source-specific, not guaranteed current.',s);
  s=section('Google Search Intelligence');
  var search=d.search||{},qs=search.verified_queries||[];
  node('p','Working topic: '+(search.focus_query||'Unknown')+' · '+(qs.length?'Exact-page GSC records available':'GSC is optional; query clicks and rankings are UNKNOWN'),s);
  if(qs.length)table(['Verified query','Clicks','Impressions','Average position'],qs.map(q=>[q.query,q.clicks,q.impressions,q.position]),s);
  if(search.observed_opportunities?.length){
   node('h3','Evidence-based opportunities',s);
   list(search.observed_opportunities,s,x=>x.type+': '+x.evidence+' — '+x.next_action);
  }
  s=section('Search intent and internal site architecture');
  var intent=search.intent||{};
  node('p','Detected intent: '+(intent.intent||'UNKNOWN')+' — heuristic; verify the actual SERP before editing.',s);
  node('p','Recommended page response: '+(intent.suggested_page_action||'Verify search intent'),s);
  var graph=d.site_architecture||{};
  node('h3','Relevant existing pages — contextual internal link candidates',s);
  var links=graph.candidates||[];
  if(!links.length)node('p','No grounded related-page recommendation found in the available Tracker inventory.',s);
  links.forEach(x=>{var block=node('div',null,s);link(x.url,x.url,block);
   node('small','Shared topic terms: '+(x.overlapping_terms||[]).join(', ')+'. '+x.action,block)});
  node('h3','Possible overlapping intent — not confirmed cannibalization',s);
  var overlaps=graph.intent_overlap_risks||[];
  if(!overlaps.length)node('p','No strong keyword overlap identified in the available inventory.',s);
  overlaps.forEach(x=>{var block=node('div',null,s);link(x.url,x.url,block);
   node('small','Shared keyword: '+(x.keyword||'Unknown')+' · Manual SERP/page-intent confirmation required',block)});
  s=section('Search and AI competitor research');
  var competitors=d.competitors||{};
  node('p','Historical search results: '+(competitors.snapshot_checked_at||'No snapshot timestamp')+
   ' · showing '+(competitors.leads||[]).length+' of '+(competitors.total_leads??(competitors.leads||[]).length)+' competitor leads · '+(competitors.live_reviewed||[]).length+' inspected HTML documents',s);
  if(competitors.excluded_unaligned_topics)node('small',competitors.excluded_unaligned_topics+' competitor headings excluded: they do not match this page subject.',s);
  var leads=competitors.leads||[];
  var ul=node('ul',null,s);
  leads.forEach(x=>{var li=node('li',x.source+' · '+(x.serp_title||'Observed URL')+' · ',ul);link(x.url,x.url,li)});
  var live=competitors.live_reviewed||[];
  if(live.length){
   node('h3','Automatically inspected public competitor pages',s);
   live.forEach(x=>{var block=node('div',null,s);link(x.url,x.title||x.url,block);
    node('small','Read at '+(x.retrieved_at||'unknown')+' · observed H1: '+(x.h1||[]).join(' / '),block);
    node('small','Observed H2: '+(x.h2||[]).slice(0,6).join(' · '),block)});
  }
  node('h3','Candidate differences — confirm before editing',s);
  list(competitors.topic_candidates||[],s,x=>x.heading+' — source: '+x.source_url+' (not a proven content gap)');
  var ai=d.ai_visibility||{};
  node('h3','Saved AI visibility observations (not a new automated AI test)',s);
  list(ai.engines||[],s,e=>e.engine+' ('+(e.method==='manual'?'collected by hand, not an automatic check':(e.method||'historical'))+'): recommended '+(e.recommended?'Yes':'Not observed')+
   '; domain cited '+(e.domain_cited?'Yes':'Not observed')+
   '; exact page cited '+(e.exact_page_cited?'Yes':'Not observed')+
   '; checked '+(e.verified_at||'date unknown')+(e.relevance?' — '+e.relevance.text+(e.relevance.usable?'':' Not used for this research.'):''));
  if(ai.relevance_note)node('p',ai.relevance_note,s);
  var past=d.previous_brief||{};
  if(past.status==='HISTORICAL_BRIEF_NOT_CURRENT_LIVE_EVIDENCE'){
   s=section('Previously saved Tracker Brief — historical context');
   node('p','Generated: '+(past.generated_at||'date unknown')+' · '+
    (past.implementation_complete?'Previously completed cycle':'Completion is not assumed')+
    ' · historical recommendations are NOT new publication tasks.',s);
   node('small',past.warning,s);
   node('h3','Previous AI/content recommendations',s);
   list(past.items||[],s,x=>x.priority+' · '+x.title+' — '+x.action);
   node('h3','Previous GSC/SEO recommendations',s);
   list(past.gsc_items||[],s,x=>x.priority+' · '+x.title+' — '+x.action);
  }
  s=section('Prioritized, source-grounded improvement decisions');
  var findings=d.findings||[];
  list(findings,s,f=>f.priority+' · '+f.code+': '+f.action+' (basis: '+f.evidence+')');
  s=section('Editor-ready Growth plan — preserve the original URL');
  var draft=d.editorial||{};
  node('p','Search intent candidate: '+(draft.focus_query?.text||'Unknown')+
   ' · Evidence: '+(draft.focus_query?.status||'UNVERIFIED'),s);
  if(draft.suggested_title_if_missing)node('p','Title to review: '+draft.suggested_title_if_missing,s);
  node('h3','Proposed sections from observed sources',s);
  list(draft.candidate_sections||[],s,x=>x.proposed_topic+' — inspect: '+x.derived_from+'; facts and originality require review');
  node('p','Next action: review the ranked findings, compare source evidence, and prepare the verified content on the existing page. No unsupported competitor claims, auto-publishing or artificial click forecasts.',s);
  if(d.case_study_locked)node('p','Active Case Study protection: DO NOT implement changes during the locked measurement cycle.',s);
  document.getElementById('downloadResearch').hidden=false;
  document.getElementById('researchStatus').textContent=
   d.report_completion?.owner_only?
    'Research ready'+(d.saved_at?' (saved '+String(d.saved_at).slice(0,10)+')':'')+'. Nothing is published automatically.':
   d.editorial_review_draft?.status==='PREPARING'?
    'Automatic research complete · preparing owner-only editorial review draft (NOT publishing)…':
    'Research-only report · a full editorial draft requires the Tracker owner link.';
  organize(d);
 }
 // Clear flow (owner 2026-11-12, as Free Growth): one action at a time, three steps (choose · write · publish & measure),
 // what is done collapses, and the evidence (Growth's analysis, AI answers, research details) sits in tabs below.
 function esc(x){return String(x==null?'':x).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
 var NOWC=null,nowObs=null;
 function trNow(c,n){
  var stage=c.published?3:c.written?2:n?2:1;
  var now=c.published?{t:'Publication recorded · review measurement',why:'The publication date is saved. Growth only measures actual before/after results when the correct evidence is available.',b:'View measurement',to:'growthNextAction'}:c.written?{t:'Check the text and prepare the CMS package',why:'AI wrote concepts for '+c.written+' topic(s). Open the CMS package, approve the content and publish it in your own CMS. Then confirm when it went live in step 3.',b:'Go to step 2',to:'growthFinalActions'}
   :!c.hasList?{t:c.headline||'Read what Growth found',why:'There is no list of topics to choose from for this search. The evidence below says why and what to do next.',b:'See the evidence',to:'growthEvidenceAll'}
   :n?(document.getElementById('growthWriteButton')?{t:'Let AI write the '+n+' chosen topic(s)',why:'Click “Write selected with AI” under the list. You check every concept before it goes into the CMS package.',b:'Go to the write button',to:'growthWriteButton'}
    :{t:'Download the editor brief for the '+n+' chosen topic(s)',why:'AI writing is not available here; hand the brief under the list to whoever writes your page.',b:'Go to the list',to:'growthGapChoice'})
   :{t:'Choose what to add to your page',why:'Tick the topics you want on your page. Growth writes only what you tick.',b:'Choose topics',to:'growthGapChoice'};
  return {stage:stage,now:now}}
 // Research has already been completed before this report is rendered.
 // The report itself is the next step; no second Choose / Write wizard.
 function trCockpit(c,n){
  return '<span class="tg-eyebrow">GROWTH RESEARCH REPORT</span>'+
   '<h2 id="trackerActionTitle">Complete Growth Brief</h2>'+
   '<p>Review the priorities and full content inventory below. Complete, partial, missing and unknown topics remain available to the editor.</p>'+
   '<p><a class="growth-primary-finish tg-go" href="#growthAiContentTasks">Open complete writing brief →</a></p>'+
   '<p class="tg-sub"><a href="#growthNextAction">Publish & measure</a></p>';
 }
 function trUpdate(n){
  if(!NOWC)return;
  var card=document.getElementById('trackerNextAction');if(card)card.innerHTML=trCockpit(NOWC,n);
  var bar=document.getElementById('trNowBar');if(bar)bar.hidden=true;
 }
 // The third step is deliberately simple: publish in the owner's CMS, confirm the
 // real publication timestamp once, then inspect the separately measured outcomes.
 // The same-page / same-question check prevents accidentally re-recording an older update.
 function publishedQuery(){return String((last&&last.ai_check&&last.ai_check.search_term)||(last&&last.editorial_decision_gate&&last.editorial_decision_gate.focus_query)||(last&&last.search&&last.search.focus_query)||runQuery||'').trim()}
 function publicationMatch(record){
  if(!record||!last)return false;
  var expected='',actual='';try{expected=new URL(String(last.url||'')).href;actual=new URL(String(record.url||'')).href;if(expected.endsWith('/'))expected=expected.slice(0,-1);if(actual.endsWith('/'))actual=actual.slice(0,-1)}catch(e){return false}
  var q=publishedQuery();
  return !!q&&actual===expected&&String(record.query||'').trim().toLowerCase()===q.toLowerCase();
 }
 function setPublishState(record){
  var wizard=document.getElementById('growthPublishWizard'),status=document.getElementById('growthPublishState');
  var notRecorded=document.getElementById('growthPublishNotRecorded'),recorded=document.getElementById('growthPublishRecorded');
  if(!wizard||!status||!notRecorded||!recorded)return;
  notRecorded.hidden=!!record;recorded.hidden=!record;
  var measure=document.getElementById('growthMeasurementCTA');if(measure)measure.hidden=!record;
  status.textContent=record?'Publication registered: '+String(record.published_at||'date unavailable').slice(0,16).replace('T',' ')+'.':'No publication recorded yet for this exact page and question.';
  if(NOWC){NOWC.published=!!record;trUpdate(trPicked())}
 }
 async function restorePublicationRecord(){
  var wizard=document.getElementById('growthPublishWizard');if(!wizard||!last)return;
  var status=document.getElementById('growthPublishState');
  try{
   var response=await fetch('/api/tracker-client/'+encodeURIComponent(token)+'/growth/measurement',{credentials:'same-origin',cache:'no-store'});
   var payload=await response.json().catch(function(){return {}});
   if(!response.ok||!payload.success)throw Error(payload.error||'Measurement unavailable');
   var matches=(payload.records||[]).filter(publicationMatch).sort(function(a,b){return String(b.published_at||'').localeCompare(String(a.published_at||''))});
   setPublishState(matches[0]||null);
  }catch(e){if(status)status.textContent='Could not check existing publication records. Reload before recording again: '+String(e.message||e)}
 }
 function trPicked(){return document.querySelectorAll('#growthGapChoice input[type=checkbox]:checked').length}
 function selfKey(){return 'trackerGrowthSelfDone:'+token+':'+id}
 function selfDone(){try{return JSON.parse(localStorage.getItem(selfKey())||'{}')}catch(e){return {}}}
 function selfItems(d){var out=[],c=d.ai_check||{},g=c.gap,acts=(c.summary&&c.summary.visibility_actions)||[];
  ((g&&g.missing_facts)||[]).forEach(function(f){out.push({id:'fact:'+f.key,title:'State on your page: '+f.label.toLowerCase(),why:'The pages AI cites state it ('+f.sites.join(', ')+'); your page does not. Only add it when it is true for your business.'+(f.example?' Example from '+f.example.site+': “'+f.example.excerpt+'”':'')})});
  // Content tasks go to Growth / external AI, never into the manual checklist.
  acts.filter(function(a){return a.id!=='choose_ai_topics'&&a.id!=='compare_cited_pages'}).forEach(function(a){out.push({id:'act:'+a.id,title:a.title,why:a.why,steps:a.steps})});
  return out}
 function aiContentTasks(d){
  return ((d.ai_check?.gap?.missing_topics)||[]).filter(t=>t&&t.topic).map(t=>({
   topic:String(t.topic),coverage:String(t.coverage||'UNKNOWN'),
   sites:Array.isArray(t.sites)?t.sites:[],examples:Array.isArray(t.examples)?t.examples:[]
  }));
 }
 function externalAiContentBrief(d,topics){
  if(!window.GrowthCompleteAiBrief||typeof window.GrowthCompleteAiBrief.build!=='function')
   throw Error('Complete Growth brief builder unavailable. Reload the research page; do not use a partial brief.');
  return window.GrowthCompleteAiBrief.build(d,{topics:topics,query:runQuery||d.ai_check?.search_term||d.gap_list?.focus_query||''});
 }


 var PRIO_TIER={MOST_IMPORTANT:'Most important',IMPORTANT:'Important',USEFUL:'Useful',OPTIONAL:'Optional'};
 var PRIO_ACTION={ADD:'Add a section',IMPROVE:'Improve an existing section',ADD_ELEMENT:'Add a page element',ADD_OWN_FACT:'Add your own fact'};
 function renderContentPriorities(cp,box){
  if(!cp||!((cp.items||[]).length||(cp.trim||[]).length))return;
  var sec=node('section',null,box);sec.id='growthContentPriorities';sec.className='tg-priorities';
  node('h3','What to put in your content — most to least important',sec);
  node('p',cp.status==='RESEARCH_ONLY'?'Research only: the evidence check did not confirm a content change. Use this order to review, not to publish.':
   'Ordered by what the research observed. Review every point and check the facts; nothing is published automatically.',sec).className='muted';
  var ol=node('ol',null,sec);
  (cp.items||[]).slice(0,25).forEach(function(x){
   var li=node('li',null,ol);li.className='tg-prio-item';
   var head=node('div',null,li);node('strong',x.title,head);head.appendChild(document.createTextNode(' '));
   node('span',PRIO_TIER[x.tier]||x.tier,head).className='tg-prio-tier';head.appendChild(document.createTextNode(' '));node('span',PRIO_ACTION[x.action]||x.action,head).className='tg-prio-action';
   node('small',x.where,li).style.display='block';
   var p=node('p',null,li);(x.instruction_parts||[x.instruction]).forEach(function(t){node('span',t+' ',p)});
   if(x.needs_business_fact)node('p','Needs your own confirmed fact.',li).className='tg-prio-fact';
   var det=node('details',null,li);node('summary','Why this position · score '+x.score,det);
   var ul=node('ul',null,det);(x.why||[]).forEach(function(w){node('li',w,ul)});
   (x.evidence||[]).slice(0,5).forEach(function(e){var a=node('a',e.heading||e.site||e.url,node('li',null,ul));a.href=e.url;a.target='_blank';a.rel='noopener noreferrer'});
  });
  if((cp.trim||[]).length){
   node('h3','What could be shorter or moved — does not answer this search',sec);
   node('p','Not deleted automatically. Check each section against what the searcher wants.',sec).className='muted';
   var tl=node('ol',null,sec);cp.trim.forEach(function(t){var li=node('li',null,tl);node('strong',t.heading,li);node('small',' · '+t.reason,li);node('p',t.instruction,li)});
  }
  var how=node('details',null,sec);node('summary','How the order is calculated',how);node('p',cp.method,how).className='muted';
 }
 function renderAiContentTasks(d,choice){
  var topics=aiContentTasks(d),box=document.getElementById('growthAiContentTasks');
  if(!box){box=document.createElement('section');box.id='growthAiContentTasks';box.className='tg-self';
   box.style.cssText='border:1px solid #93c5fd;background:#eff6ff;border-radius:12px;padding:16px;margin:16px 0';
   var place=document.querySelector('.tg-found')||choice;
   if(place&&place.parentNode)place.parentNode.insertBefore(box,place.nextSibling);
   else container.appendChild(box)}
  box.textContent='';box.hidden=!(d&&d.gap_list||d&&d.search_discovery||d&&d.ai_check);if(box.hidden)return;
  node('h3','Complete Growth AI Research & Writing Brief · '+topics.length+' AI-source topics',box);
  if(!topics.length)node('p','No AI-cited content gaps were identified or verified in this run. The complete research brief is still available, including Google research, current-page evidence, missing information, and the NO CHANGE option.',box).className='info';
  node('p','Pre-Write-grade work package: exact customer question and URL, current-page structure, ranked competitors, AI answer evidence, observed gaps, FAQ/PAA leads, entities, sources, statistics and quote verification, internal links, SEO metadata, CMS HTML output, editorial QA and measurement instructions. Missing research is clearly marked — it is never invented.',box).className='info';
  // Same list as Free Growth (owner 2026-11-19): what to put in the content, most to least important, and what can go.
  renderContentPriorities(d.content_priorities,box);
  // The complete editorial inventory is displayed in the brief itself, not only in its download.
  var builder=window.GrowthCompleteAiBrief;
  var inventory=builder&&typeof builder.contentInventory==='function'?builder.contentInventory(d):[];
  var priorities=node('section',null,box);priorities.id='growthBriefPriorities';
  node('h3','Priorities and research coverage',priorities);
  var blocked=(d.evidence_warnings||[]).length||d.page_content?.signals?.available!==true;
  if(blocked)node('p','Research limitations need review; unknown coverage must not be treated as missing content.',priorities);
  var counts=['PARTIAL','MISSING','COMPLETE','UNKNOWN','REVIEW_CONFLICT'].map(function(kind){return kind+': '+inventory.filter(function(x){return x.coverage===kind}).length});
  node('p',counts.join(' · '),priorities);
  var high=inventory.filter(function(x){return x.coverage==='PARTIAL'||x.coverage==='MISSING'||x.coverage==='REVIEW_CONFLICT'});
  if(high.length){
   var shortlist=node('ol',null,priorities);
   high.forEach(function(x){node('li',x.coverage+' — '+x.topic,shortlist)});
  }else node('p','No confirmed addition priorities from this report. Complete and unknown topics remain available below for editorial review.',priorities);
  var inventoryBox=node('details',null,box);inventoryBox.id='growthCompleteContentInventory';inventoryBox.open=true;
  node('summary','Full useful content inventory ('+inventory.length+' topics) — nothing silently filtered',inventoryBox);
  var itemList=node('ol',null,inventoryBox);
  inventory.forEach(function(x){
   var item=node('li',null,itemList);
   node('strong',x.topic+' — '+x.coverage,item);
   var observations=node('details',null,item);node('summary','Research observations ('+x.observations.length+')',observations);
   x.observations.forEach(function(o){
    var entry=node('div',null,observations);entry.style.cssText='padding:8px 0;border-bottom:1px solid #e2e8f0';
    node('small',o.source+' · reported coverage '+o.reported_coverage,entry);
    var data=o.details||{};
    if(data.reader_question)node('p','Reader question: '+data.reader_question,entry);
    if(data.competitor_excerpt)node('p','Observed excerpt: '+data.competitor_excerpt,entry);
    (Array.isArray(data.examples)?data.examples:[]).forEach(function(ex){
     if(ex.excerpt)node('p','Source excerpt: '+ex.excerpt,entry);
     if(ex.url)link(ex.url,ex.url,entry);
    });
    if(data.url)link(data.url,data.url,entry);
    if(data.competitor_url)link(data.competitor_url,data.competitor_url,entry);
   });
  });
  node('small','COMPLETE means already covered according to saved research, not an independently verified claim. PARTIAL means improve without duplicating. MISSING means consider an intent-relevant addition. UNKNOWN means inspect the original source before deciding.',inventoryBox);
  var ul=node('ul',null,box);
  topics.forEach(t=>{var li=node('li',null,ul);node('strong',t.topic,li);
   node('small','Reported coverage: '+t.coverage+' · source domains: '+(t.sites.join(', ')||'unknown'),li)});
  var btn=node('button','Copy FULL AI research + writing brief',box);btn.type='button';
  btn.style.cssText='border:0;border-radius:8px;background:#1d4ed8;color:#fff;padding:10px 14px;cursor:pointer';
  var save=node('button','Download full AI brief (.md)',box);save.type='button';
  save.style.cssText='margin-left:8px;border:1px solid #1d4ed8;border-radius:8px;background:white;color:#1d4ed8;padding:10px 14px;cursor:pointer';
  var status=node('small','',box);status.setAttribute('role','status');
  function completeBrief(){return externalAiContentBrief(d,topics)}
  var guide=node('small','',box);guide.textContent='The package contains the entire saved Growth research context and an exact external-AI deliverable contract, not just these '+topics.length+' headings. Review any NOT AVAILABLE / UNVERIFIED evidence limitations.';
  btn.addEventListener('click',async function(){
   try{
    var draft=completeBrief();
    if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(draft);
    else{
     var input=document.createElement('textarea');input.value=draft;document.body.appendChild(input);input.select();
     if(!document.execCommand('copy'))throw Error('Copy unavailable');input.remove();
    }
    status.textContent='Complete '+draft.length+'-character work brief copied. Send it to your external AI. Missing evidence remains flagged.';
   }catch(e){status.textContent='Complete brief unavailable; no partial prompt was copied. '+String(e.message||e)}
  });
  save.addEventListener('click',function(){
   try{
    var draft=completeBrief(),url=URL.createObjectURL(new Blob([draft],{type:'text/markdown;charset=utf-8'}));
    var a=document.createElement('a');a.href=url;a.download='contentscale-growth-complete-ai-research-brief.md';
    document.body.appendChild(a);a.click();a.remove();
    setTimeout(function(){URL.revokeObjectURL(url)},2000);
    status.textContent='Complete research and writing brief downloaded. External AI should cite real sources and mark unverified facts.';
   }catch(e){status.textContent='Complete brief unavailable; no partial file was generated. '+String(e.message||e)}
  });
 }
 function selfRender(box,list){box.textContent='';if(!list.length){box.hidden=true;return}box.hidden=false;var dn=selfDone();
  var open=list.filter(function(x){return !dn[x.id]}),fin=list.filter(function(x){return dn[x.id]});
  node('h3','Manual website / business actions ('+open.length+' open)',box);node('p','Only tasks requiring external account access or confirmation of real business facts. AI writing tasks are in the separate Growth / external AI brief. Tick after actually completing a task.',box).className='info';
  var add=function(x,parent){var li=node('li',null,parent),lab=node('label',null,li),cb=node('input',null,lab);cb.type='checkbox';cb.checked=!!dn[x.id];
   node('strong',' '+x.title,lab);var det=node('details',null,li);node('summary','Why and how',det);node('small',x.why,det);if((x.steps||[]).length){var ol=node('ol',null,det);x.steps.forEach(function(t){node('li',t,ol)})}
   cb.addEventListener('change',function(){var d2=selfDone();if(cb.checked)d2[x.id]=1;else delete d2[x.id];try{localStorage.setItem(selfKey(),JSON.stringify(d2))}catch(e){}selfRender(box,list);if(NOWC){NOWC.selfOpen=list.filter(function(y){return !selfDone()[y.id]}).length;trUpdate(trPicked())}})};
  var ul=node('ul',null,box);ul.style.listStyle='none';ul.style.padding='0';open.forEach(function(x){add(x,ul)});
  if(fin.length){var dd=node('details',null,box);node('summary','Done ('+fin.length+')',dd);var u2=node('ul',null,dd);u2.style.listStyle='none';fin.forEach(function(x){add(x,u2)})}}
 function organize(d){
  // Needs a real DOM (a browser); minimal test DOMs keep the plain report order.
  if(typeof document.querySelectorAll!=='function'||typeof container.insertBefore!=='function')return;
  var gl=d.gap_list,outcome=(d.editorial_decision_gate||{}),ocx=d.outcome_context;
  var written=gl?(gl.written_ids||[]).length:0;
  var decision=document.getElementById('growthDecision'),aiBox=document.getElementById('growthAiCheck'),choice=document.getElementById('growthGapChoice'),ev=document.getElementById('growthEvidence');
  var keepDecision=!!(decision&&main.getAttribute('data-owner-draft')==='true'&&(d.editorial_work_packet?.editorial_decision||outcome).decision==='IMPROVE_EXISTING'&&(d.editorial_work_packet?.editorial_decision||outcome).proposed_text);
  var nav=document.getElementById('growthDecisionNav');if(nav)nav.remove();
  // 1. Do this now + what the check found, at the top of the report.
  var top=document.createElement('section');top.id='trackerNextAction';top.className='tg-cockpit';top.hidden=true;container.insertBefore(top,container.firstChild);
  var found=document.createElement('section');found.className='tg-found';found.hidden=true;container.insertBefore(found,top.nextSibling);
  node('strong','Research results · verified scope and next action',found);var fl=node('ul',null,found);
  var head=ocx&&ocx.headline||null;
  if(head)node('li','Editorial assessment (not a measured Google ranking result): '+head,fl);
  var sdx=d.search_discovery||{},leads=sdx.leads||[],logs=sdx.competitor_fetch_log||[];
  var opened=sdx.fetched_competitor_urls||[],readCount=Math.max(opened.length,logs.filter(function(x){return ['READ','READABLE','FETCHED','SUCCESS'].includes(x.outcome)}).length);
  var ownRead=!!(d.page_content&&d.page_content.signals&&d.page_content.signals.available);
  node('li','Your page: '+(ownRead?'HTML structure inspected':'HTML could not be confirmed readable; comparisons may be incomplete'),fl);
  node('li','Google Search: '+leads.length+' result leads; '+readCount+' competitor pages opened. A found URL is not proof that its article was analyzed.',fl);
  if(sdx.search_term_used)node('li','Google used “'+sdx.search_term_used+'”. AI systems still use the original customer question.',fl);
  var gapCount=gl&&Array.isArray(gl.items)?gl.items.length:0;
  node('li',gl?(gapCount?'Current competitor run: '+gapCount+' candidate topic(s) for editorial review (not proven missing).':'Current competitor run: 0 new topic candidates. Saved Growth proposals belong to a separate writing history and may target another question. '+(gl.evidence?.reason||'Inspect readable competitor evidence before deciding whether to rerun.')):'No completed Google topic-comparison list available.',fl);
  var as=d.ai_check&&d.ai_check.summary,ag=d.ai_check&&d.ai_check.gap;
  var verifiedAi=as&&Array.isArray(as.engines)?as.engines.filter(function(e){return e.verifiable}):[];
  var citedAi=verifiedAi.filter(function(e){return e.own_site_cited});
  var exactAi=verifiedAi.filter(function(e){return e.exact_page_cited});
  node('li',verifiedAi.length?
   'AI citation evidence: your website is cited in '+citedAi.length+' of '+verifiedAi.length+' source-verifiable AI answer(s); exact page cited in '+exactAi.length+'. The remaining '+Math.max(0,5-verifiedAi.length)+' system(s) have unknown citation status.':
   'AI citation evidence: NOT VERIFIED. 0/5 AI systems have usable source evidence, so whether your website is cited is UNKNOWN — this does not mean 0 citations.',fl);
  if(ag&&Array.isArray(ag.pages))node('li','AI-visible source pages: '+ag.pages.filter(function(p){return p.read}).length+' readable of '+ag.pages.length+' checked; their facts still require verification.',fl);
  var checks=(ocx&&ocx.open_checks)||[];
  checks.slice(0,4).forEach(function(c){
   if(!c||!c.detail)return;
   var item=node('li',null,fl);node('span','Still to verify: '+c.detail,item);
   if(['TARGET_PAGE_NOT_MEASURED','GOOGLE_SHOWS_ANOTHER_PAGE','SEARCH_CONSOLE_DATA_OLD'].includes(c.code))addOptionalGscAction(item);
   else if(c.code==='AI_SOURCES_NOT_VERIFIED'){var a=node('a','Review AI sources (optional)',item);a.href='#growthAiCheck'}
   else if(c.code==='MOSTLY_BEYOND_PAGE_ONE'||c.code==='LOW_CLICK_RATE_ON_PAGE_ONE'){
    node('small',' Next: '+c.action,item);
   }
  });
  if((d.evidence_warnings||[]).length)node('li','Some sources were unavailable or incomplete; review the limitations.',fl);
  var aiFound=node('li',null,fl),aiJump=node('a','Review AI research',aiFound);aiJump.href='#growthAiCheck';
  var evl=node('li',null,fl),eva=node('a','Open source evidence',evl);eva.href='#growthEvidenceAll';
  // The AI systems research is visible BEFORE topics, not buried under evidence tabs.
  // This matches the Free Growth flow; AI answers remain optional.
  if(aiBox){aiBox.classList.add('growth-ai-prominent');container.insertBefore(aiBox,found.nextSibling);}
  // 2. Step 1: Growth's own concrete edit (when there is one), then the list, then "Do it yourself".
  renderAiContentTasks(d,choice);
  var currentBrief=document.getElementById('growthAiContentTasks');
  if(aiBox&&currentBrief){
   var aiDetails=document.createElement('details');aiDetails.id='growthAiObservations';
   node('summary','AI systems observations and source details',aiDetails);
   aiDetails.appendChild(aiBox);currentBrief.appendChild(aiDetails);
  }
  if(choice){var wb=[].slice.call(choice.querySelectorAll('button')).filter(function(b){return /Write selected with AI/.test(b.textContent)})[0];if(wb)wb.id='growthWriteButton';}
  if(decision&&!keepDecision){var dh=decision.querySelector('h2');if(dh)dh.textContent='Growth’s analysis of this search'}
  if(aiBox){var ah=aiBox.querySelector('h2');if(ah&&d.ai_check)ah.textContent='AI systems research · '+d.ai_check.search_term}
  // Editorial proposals are included in the brief evidence, not shown as a separate step.
  // 3. Step 2 and step 3 (static parts of the page).
  var publishPanel=document.getElementById('growthNextAction');if(publishPanel)publishPanel.hidden=false;
  var fin=document.getElementById('growthFinalActions');if(fin){fin.hidden=false;var fh=fin.querySelector('h2');if(fh)fh.textContent='Optional CMS preparation';
   var note=fin.querySelector('.growth-finish-note'),ho=document.getElementById('growthEditorHandoff'),checked=!!((d.cms_handoff&&d.cms_handoff.url)||gl?.cms_url);
   if(note)note.textContent=written||checked?'Your written concepts are saved. Open the CMS package to review the complete draft and approve it before downloading. Nothing is published automatically.':gl?'Nothing written yet: tick topics in step 1 and click “Write selected with AI”. The CMS package opens here once concepts are written.':'No content change is ready for a CMS package for this research.';
   if(ho&&ho.parentNode)ho.parentNode.hidden=!(written||checked)}
  var meas=document.querySelector('#growthNextAction > h2');if(meas)meas.textContent='Publish and measure';
  // 4. Evidence: one closed section with tabs.
  var all=document.createElement('details');all.id='growthEvidenceAll';all.className='tg-evidence';var brief=document.getElementById('growthAiContentTasks');if(brief)brief.appendChild(all);else container.appendChild(all);
  node('summary','What was checked — technical evidence (Growth analysis · Google research details)',all);
  var tabs=node('div',null,all);tabs.className='tg-tabs';var panes=[];
  [['decision','Growth’s analysis',decision],['research','Research details',ev]].forEach(function(t){if(!t[2])return;
   var b=node('button',t[1],tabs);b.type='button';b.setAttribute('data-tab',t[0]);var pane=node('div',null,all);pane.className='tg-pane';pane.setAttribute('data-tab',t[0]);pane.appendChild(t[2]);panes.push(pane);
   if(t[0]==='research'&&t[2].tagName==='DETAILS')t[2].open=true;
   b.addEventListener('click',function(){trTab(t[0])})});
  if(panes.length)trTab(panes[0].getAttribute('data-tab'));
  // Keep research scope available once, inside the brief's technical appendix.
  found.hidden=false;all.appendChild(found);
  var followups=selfItems(d);if(followups.length){var manual=document.createElement('section');manual.id='growthSelfDo';manual.className='tg-self';container.appendChild(manual);node('h3','Manual follow-ups — after reviewing the brief',manual);selfRender(manual,followups)}
  // 5. The next action: live while ticking, and in a bar at the bottom when the card is out of view.
  NOWC={published:false,written:written||((d.cms_handoff&&d.cms_handoff.url)||gl?.cms_url?1:0),hasList:!!(gl&&(gl.items||[]).length),headline:head,selfOpen:selfItems(d).filter(function(x){return !selfDone()[x.id]}).length};
  var bar=document.getElementById('trNowBar');if(!bar){bar=document.createElement('div');bar.id='trNowBar';bar.className='tg-bar';bar.hidden=true;document.body.appendChild(bar)}
  trUpdate(trPicked());restorePublicationRecord();
  if(choice&&!choice.dataset.nowWired){choice.dataset.nowWired='1';choice.addEventListener('change',function(e){if(e.target&&e.target.type==='checkbox')trUpdate(trPicked())})}
  // The duplicate sticky research wizard is intentionally retired.
 }
 function trTab(name){document.querySelectorAll('#growthEvidenceAll .tg-pane').forEach(function(p){p.hidden=p.getAttribute('data-tab')!==name});document.querySelectorAll('#growthEvidenceAll .tg-tabs button').forEach(function(b){b.setAttribute('aria-selected',String(b.getAttribute('data-tab')===name))})}
 // Every in-page link opens what it points at (a closed evidence tab, a closed details) and scrolls to it.
 if(typeof document.addEventListener==='function')document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[href^="#"]');if(!a)return;var el=document.getElementById(a.getAttribute('href').slice(1));if(!el)return;
  e.preventDefault();var all=el.id==='growthEvidenceAll'?el:el.closest('#growthEvidenceAll');if(all){all.open=true;var pane=el.closest('.tg-pane');if(pane)trTab(pane.getAttribute('data-tab'))}
  var dt=el.closest('details');while(dt){dt.open=true;dt=dt.parentElement&&dt.parentElement.closest('details')}if(el.tagName==='DETAILS')el.open=true;
  requestAnimationFrame(function(){el.scrollIntoView({block:'start'})})});
 // A checked edit proposal is stored for the page that should change (not this research page): the CMS package opens there.
 function pointHandoff(r){
  var a=document.getElementById('growthEditorHandoff'),h=r&&(r.cms_handoff||(r.gap_list?.cms_url?{url:r.gap_list.cms_url,target_page_id:r.gap_list.target_page_id}:null));
  if(!a||!h||typeof h.url!=='string'||h.url.indexOf('/track/')!==0)return;
  var target=new URL(h.url,location.origin);
  if(target.origin!==location.origin)return;
  // The stored writing result is authoritative. Do not overwrite its question
  // with an old page keyword or an unrelated research page URL.
  var savedQuestion=String(target.searchParams.get('query')||'').trim();
  if(!savedQuestion){
   savedQuestion=String(r.gap_list?.focus_query||r.editorial_decision_gate?.focus_query||runQuery||'').trim();
   if(savedQuestion)target.searchParams.set('query',savedQuestion);
  }
  if(!target.searchParams.get('market')&&runMarket)target.searchParams.set('market',runMarket);
  a.href=target.pathname+target.search;
  a.textContent='Review saved Growth copy and prepare CMS package'+(savedQuestion?' for “'+savedQuestion+'”':'');
 }
 // Share Free Growth's genuinely grounded Gemini check; never misattribute other AI providers.
 var autoAiPending=false;
 async function triggerAutomaticAi(d){
  if(!d||!d.ai_check||autoAiPending)return;
  var c=d.ai_check,already=(c.summary&&c.summary.engines||[]).some(function(e){return e.id==='google_aio'&&e.checked&&e.verifiable});
  if(already){d.automatic_ai_status='ALREADY_CHECKED';var ready=document.getElementById('growthAiCheck');if(ready)renderAiCheck(ready,d);return}
  autoAiPending=true;d.automatic_ai_status='RUNNING';
  var box=document.getElementById('growthAiCheck');if(box)renderAiCheck(box,d);
  try{
   var r=await fetch('/api/tracker-client/'+encodeURIComponent(token)+'/growth/ai-answer/automatic?page_id='+encodeURIComponent(id)+runParams,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:'{}'});
   var j=await r.json();if(!r.ok||!j.success)throw Error(j.code||'Automatic provider unavailable');
   d.automatic_ai_status=j.status;
   if(j.ai_check){d.ai_check=j.ai_check;if(last&&last===d)last.ai_check=j.ai_check;renderAiContentTasks(d,document.getElementById('growthGapChoice'))}
  }catch(e){d.automatic_ai_status='PROVIDER_UNAVAILABLE'}
  finally{autoAiPending=false;var current=document.getElementById('growthAiCheck');if(current)renderAiCheck(current,d)}
 }
 // While the research runs, the optional AI check for the page's keyword (no research is started for it).
 async function showAiEarly(){
  var early=document.getElementById('growthAiEarly');if(!early||early.childNodes.length)return;
  try{var r=await fetch('/api/tracker-client/'+encodeURIComponent(token)+'/growth/ai-check?page_id='+encodeURIComponent(id)+runParams,{credentials:'same-origin',cache:'no-store'});
   var j=await r.json();if(!j.success||!j.ai_check||early.childNodes.length)return;
   var box=node('section',null,early);node('h2','AI answers for “'+j.ai_check.search_term+'” — optional',box);
   renderAiCheck(box,{ai_check:j.ai_check});
  }catch(e){}
 }
 // Inline stale-page action runs the same owner research route as the top button,
 // but first invalidates the cached old page snapshot. The persisted selection
 // is not deleted: the server maps pending choices onto the new research.
 async function refreshChangedPageResearch(){
  var url='/api/tracker-client/'+encodeURIComponent(token)+'/growth/research-cache/clear?page_id='+encodeURIComponent(id)+runParams;
  var r=await fetch(url,{method:'POST',credentials:'same-origin',cache:'no-store'});
  var data=await r.json().catch(function(){return {}});
  if(!r.ok||!data.success)throw Error(data.code||'Could not refresh old research cache');
  var success=await run();
  if(!success)throw Error('The new research did not complete. Your earlier selection remains saved.');
  return true;
 }
 async function run(){
  var status=document.getElementById('researchStatus');
  // Visible activity while the research runs (a spinner; a still mark with reduced motion).
  firstProgress('Growth is checking the page and search competitors. AI systems are tracked separately.',true);
  status.className='working';runProgressText(true);moveToResearch('researchStatus');if(status.setAttribute)status.setAttribute('aria-busy','true');status.textContent=(runMarket||runQuery?'This run, chosen by the Opportunity Finder: '+(runQuery?'“'+runQuery+'”':'')+(runMarket?' in '+runMarket.toUpperCase():'')+' (your page setting is not changed). ':'')+'Researching the existing page, available Google Search evidence and publicly accessible competitor pages… AI-source checks are separate and only count when verifiable. This run does not publish changes.';
  showAiEarly();
  document.getElementById('retryResearch').disabled=true;
  try{
   var owner=main.getAttribute('data-owner-draft')==='true';
   var completeEndpoint='/api/tracker-client/'+encodeURIComponent(token)+
    '/growth/auto-research/complete?page_id='+encodeURIComponent(id)+runParams;
   var response=await fetch(owner?completeEndpoint:endpoint,{
    method:owner?'POST':'GET',credentials:'same-origin',cache:'no-store',
    ...(owner?{headers:{'Content-Type':'application/json'},body:JSON.stringify({page_id:Number(id),write:false})}:{})
   });
   var result=await response.json();
   if(!response.ok||result.success!==true)throw Error(result.code||'Research unavailable');
   last=result;render(result);pointHandoff(result);showAiEarly();firstProgress('Research complete. Review the evidence and next action below.',false);runProgressText(false);moveToResearch('growthAiContentTasks');if(owner)triggerAutomaticAi(result);
   return true;
  }catch(e){firstProgress('Growth research failed: '+String(e.message||e)+'. No completed report was saved.',false);runProgressText(false);moveToResearch('researchStatus');status.textContent='Research could not complete: '+String(e.message||e);status.className='error';
   document.getElementById('retryResearch').hidden=false;return false
  }finally{document.getElementById('retryResearch').disabled=false;if(status.className==='working')status.className='';if(status.removeAttribute)status.removeAttribute('aria-busy')}
 }
 document.getElementById('retryResearch').addEventListener('click',run);
 // The finish step says "your concepts are saved": only shown once there is a report (organize() decides what it says).
 var finishBox=document.getElementById('growthFinalActions');if(finishBox&&typeof document.querySelectorAll==='function')finishBox.hidden=true;
 var publishOnLoad=document.getElementById('growthNextAction');if(publishOnLoad)publishOnLoad.hidden=true;
 async function restore(){
  var status=document.getElementById('researchStatus');
  // Never expose a stale download control if this viewer cannot load the owner report.
  document.getElementById('downloadResearch').hidden=true;
  status.textContent='Loading the last saved research report…';
  try{var response=await fetch(savedEndpoint,{credentials:'same-origin',cache:'no-store'});
   var saved=await response.json();
   if(!response.ok||saved.success!==true)throw Error(saved.code||'SAVED_REPORT_UNAVAILABLE');
   if(saved.found&&saved.report&&saved.report.success===true){
    last=saved.report;render(saved.report);pointHandoff(saved.report);showAiEarly();// Loading a saved report never starts an optional AI provider check.
    status.textContent='Saved research restored ('+String(saved.report.saved_at||'date unavailable').slice(0,10)+'). No new scan was run.';
    firstProgress('Previous research available ('+String(saved.report.saved_at||'date unavailable').slice(0,10)+'). This is not a new scan of your current inputs. Choose Run Growth Research when ready.',false);
    document.getElementById('retryResearch').hidden=true;
    return;
   }
   status.textContent='No saved research report for this page, market and query yet. ';
   firstProgress('Ready for the first Growth research run after all inputs are reviewed.',false);
   // The only primary research action stays in the setup panel.
  }catch(e){status.textContent='Saved report could not be loaded: '+String(e.message||e)+'. No new scan was run.'}
  document.getElementById('retryResearch').hidden=true;
 }

 // Market save is isolated in /growth-market-controls.js so a report-rendering failure cannot disable it.
 document.getElementById('downloadResearch').addEventListener('click',function(){
  if(!last)return;
  // One file with everything on this page: the Google research, the AI check, the choice list, and what the owner chose
  // here (ticked improvements, kept/removed statements). Concepts already written are in the CMS package.
  var outcomeNow=(last.editorial_work_packet&&last.editorial_work_packet.editorial_decision)||last.editorial_decision_gate||{};
  var ticked=[];try{Array.prototype.forEach.call(document.querySelectorAll('#growthGapChoice input[type=checkbox]'),function(c){if(c.checked)ticked.push(c.value)})}catch(e){}
  var gapItems=(last.gap_list&&last.gap_list.items)||[];
  last.owner_inputs={downloaded_at:new Date().toISOString(),
   selected_improvements:ticked.map(function(id){var it=gapItems.filter(function(x){return x.id===id})[0];return {id:id,title:it?it.title:null}}),
   statements:((outcomeNow.publication_readiness&&outcomeNow.publication_readiness.statements)||[]).map(function(x){return {text:x.text,decision:x.decision}}),
   ai_answers_counted:(last.ai_check&&last.ai_check.summary&&last.ai_check.summary.checked)||0,
   note:'Choices made on this page at the moment of download. Written concepts are stored separately and appear in the CMS package.'};
  var blob=new Blob([JSON.stringify(last,null,2)],{type:'application/json'});
  var href=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=href;a.download=main.getAttribute('data-owner-draft')==='true'?
   'contentscale-growth-complete-review.json':'contentscale-growth-research-only.json';
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(href),2000);
 });
 // Input changes do not start an implicit research run.
 showAiEarly();
 restore();
})();