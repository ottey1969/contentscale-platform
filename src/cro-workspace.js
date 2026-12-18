/* global funnelCalculator, attachScenarios */
window.addEventListener('DOMContentLoaded',()=>{
  const $=id=>document.getElementById(id);
  const nav=document.querySelector('.csNav'),mode=nav.dataset.mode;
  const selector=$('csSite'),params=new URLSearchParams(location.search);
  const assessment=document.createElement('a');
  assessment.href='/owner/cro/assessment'+(mode==='practice'?'?practice=1':'');
  assessment.textContent=mode==='practice'?'Practice assessment':'CRO projects · Client assessment';
  if(mode==='dashboard'){
    const intro=document.querySelector('.dashSub');
    assessment.style.margin='0 2vw';intro.after(assessment);
  }else nav.querySelector('.csSide hr').before(assessment);
  const configured=new Set(Array.from(selector.options).slice(1).map(o=>o.value));
  const read=(key,def)=>{try{return JSON.parse(localStorage.getItem(key))??def}catch{return def}};
  const save=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value));return true}catch{return false}};
  const valid=host=>typeof host==='string' && host.length<=253 && /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host);
  const saved=read('cro-domains',[]);
  const domains=Array.isArray(saved)?saved.filter(valid):[];
  for(const host of domains)if(!configured.has(host))selector.add(new Option(host+' · local',host));
  const preferred=params.get('site')||read('cro-selected','contentscale.site');
  const site=mode==='practice'?'practice':mode==='audit'&&!params.get('site')?'contentscale.site':configured.has(preferred)||domains.includes(preferred)||preferred==='practice'?preferred:'contentscale.site';
  selector.value=site;
  const demo=site==='practice', local=!demo&&!configured.has(site);
  const home=host=>'/owner/cro/dashboard?site='+encodeURIComponent(host);

  const drill=i=>'/owner/cro/practice#step-'+i;
  const link=i=>demo?drill(i):i===0?'/owner/cro?site='+site:local?home(site)+'#step-'+i:'/owner/metrics?site='+site+'#step-'+i;
  selector.onchange=()=>{save('cro-selected',selector.value);location.assign(home(selector.value))};
  const dialog=$('csDialog'), form=dialog.querySelector('form');
  document.querySelectorAll('.csNew').forEach(b=>b.onclick=()=>dialog.showModal());
  form.querySelector('button').onclick=()=>dialog.close();
  form.onsubmit=e=>{
    e.preventDefault();
    const err=form.querySelector('[role=alert]');
    try{
      const value=form.querySelector('input').value.trim();
      const url=new URL(/^https?:\/\//i.test(value)?value:'https://'+value);
      if(!valid(url.hostname)||url.username||url.password||url.port||url.search||url.hash||url.protocol!=='https:')throw Error();
      const host=url.hostname;
      if(!configured.has(host)&&!save('cro-domains',[...new Set([...domains,host])])){
        err.textContent='Browser storage is unavailable.';return;
      }
      save('cro-selected',host);
      location.assign(home(host));
    }catch{err.textContent='Enter a public HTTPS domain without parameters.'}
  };
  const menu=nav.querySelector('.csMenu');
  if(menu)menu.onclick=()=>menu.setAttribute('aria-expanded',String(nav.classList.toggle('expanded')));
  document.querySelectorAll('.csHome').forEach(a=>a.href=home(site));
  const reports=nav.querySelector('.csReports');
  if(reports)reports.href=demo?drill(0):link(0)+'#saved';
  const progress=read('cro-exercise-v1',{});
  const links=document.querySelectorAll('[data-step]');
  for(const a of links){
    const i=Number(a.dataset.step);
    a.href=link(i);
    if(demo&&progress[i]){a.classList.add('done');a.title='Exercise complete'}
  }
  if(mode==='dashboard'&&local){
    document.querySelector('.dashSub').textContent='Local audit project · Use the seven steps as a worksheet. Live data requires a connection.';
  }
  function select(i){
    for(const a of links){
      a.classList.toggle('current',Number(a.dataset.step)===i);
      if(Number(a.dataset.step)===i&&$('csCrumb'))$('csCrumb').textContent=' / '+a.lastChild.textContent.trim();
    }
    nav.classList.remove('expanded');
    menu?.setAttribute('aria-expanded','false');
  }
  if(!demo)mountCROShare({site,mode,local,read});
  if(mode==='audit'){
    select(0);
    if(params.has('site')&&!demo&&!$('url').value)$('url').value='https://'+site+'/';
    const landing=new URLSearchParams(location.hash.slice(1)).get('landing');
    if(landing&&mode==='audit'){
      try{
        const target=new URL(landing);
        if(target.protocol==='https:'&&valid(target.hostname)&&target.hostname===params.get('site')&&
           !target.username&&!target.password&&!target.search&&!target.hash&&!target.port)$('url').value=target.href;
      }catch{/* Ignore malformed manual links. */}
    }
    const limit=$('limit'),run=$('run'),discover=$('discover');
    function choose(map){
      $('fastMode').setAttribute('aria-pressed',String(!map));
      $('mapMode').setAttribute('aria-pressed',String(map));
      run.hidden=limit.hidden=map;
      discover.hidden=!map;
    }
    $('fastMode').onclick=()=>choose(false);
    $('mapMode').onclick=()=>choose(true);
    choose(false);
    $('scan').addEventListener('submit',e=>{
      if(!run.hidden)return;
      e.preventDefault();e.stopImmediatePropagation();discover.click();
    },true);
    $('printTop').onclick=()=>$('pdf').click();
    $('allRoutes').onclick=()=>document.querySelectorAll('#report .sheet')[2]?.scrollIntoView();
    const refresh=()=>{
      const visible=!document.querySelector('main').hidden;
      $('printTop').disabled=!visible;
      if(!visible)return;
      $('shortAdvice').textContent=document.querySelector('#report .focus')?.textContent||'';
      const rows=document.querySelectorAll('#report .sheet')[2]?.querySelectorAll('tbody tr')||[];
      const preview=$('routeRows');
      preview.replaceChildren();
      for(const row of Array.from(rows).slice(0,3)){
        const tr=preview.insertRow();
        for(const td of Array.from(row.cells).slice(1)){
          const cell=tr.insertCell();
          cell.textContent=td.querySelector('span')?.textContent||td.textContent;
        }
      }
      $('previewDate').textContent=$('date').textContent;
      $('previewSite').textContent=$('title').textContent;
    };
    new MutationObserver(refresh).observe($('report'),{childList:true});
    new MutationObserver(refresh).observe(document.querySelector('main'),{attributes:true,attributeFilter:['hidden']});
    refresh();
    if(location.hash==='#saved')$('saved').open=true;
    window.addEventListener('hashchange',()=>{if(location.hash==='#saved')$('saved').open=true});
    return;
  }
  const lessons=[
    ['Quick Audit','A prospect sends you only a URL. What can you check straight away?','Revenue by acquisition channel','Public calls to action and paths to contact','The exact number of visitors who dropped off',1,"Why it works — A URL shows the public journey even when visitor counts are unknown.\n\nHow to check\nFind the main call to action. Follow it to the form. Record obstacles and treat their effect as a hypothesis.",
      ["Revenue by channel requires sales data linked to traffic sources. A URL only shows what a visitor can see.", "Drop-off requires counts before and after each step. A public page shows the route but gives you no counts."]],
    ['Business Profile','An installer wants more qualified quote requests. Which primary conversion would you choose?','A page view','A click on the quote button','A received request that meets the agreed criteria',2,"Why it works — The business wants qualified requests. Receipt and qualification must both be confirmed.\n\nHow to check\nAgree on criteria. Verify receipt in the CRM. Count each qualifying request once.",
      ["A page view tells you someone saw the offer. It leaves both submission and lead quality unknown.", "A click shows intent. The visitor can still abandon the form or submit an unqualified request."]],
    ['Tracking Health','One test enquiry appears once in the CRM but twice in Analytics. What do you check first?','Reproduce the test and check for duplicate tags and triggers','Redesign the form','Report two leads',0,"Why it works — Two events for one submission may inflate the conversion rate.\n\nHow to check\nSubmit once. Inspect tag triggers and event IDs. Compare events with the CRM record.",
      ["A redesign changes the form before you know why one submission was counted twice. Trace the events first.", "Two events can describe one enquiry. Check whether a single submission fires the event twice."]],
    ['Traffic & Intent','A guide attracts many readers but generates few enquiries. Where do you start?','Delete the guide','Compare search queries, acquisition channels and the next step to the service page','Increase ad spend',1,"Why it works — Guide readers may still be researching. Their intent affects the next step they are ready to take.\n\nHow to check\nGroup visits by channel. Review queries for intent. Check the path from the guide to the service page.",
      ["Removing the guide could cut off a useful source of future leads. Check how readers reach the service page first.", "More traffic can bring more readers with the same mismatch. Check what they searched for first."]],
    ['Conversion Funnel','Of 1,000 sessions with a product page view, 600 reach the cart. Of those, 60 complete a purchase. What is the cart-to-purchase conversion rate?','6%','90%','10%',2,"Why it works — Cart-to-purchase conversion measures the share of cart sessions that result in a purchase. Both counts must come from the same group.\n\nHow to check\n1. Choose the denominator. 600 sessions reached the cart.\n2. Find the numerator. 60 of those sessions ended in a purchase.\n3. Divide purchases by cart sessions. 60 ÷ 600 = 0.10.\n4. Multiply by 100. 60 ÷ 600 × 100 = 10%.\nOne in ten converted. The other 540 ÷ 600 × 100 = 90% dropped off.",
      ["60 ÷ 1,000 × 100 = 6% measures purchases across all product-view sessions. The question starts at the cart, so divide by 600.", "540 ÷ 600 × 100 = 90% is cart abandonment. Those 540 sessions ended without a purchase. Use the 60 purchases for conversion."]],
    ['Visitor Behaviour','Clarity shows repeated clicks on an image. What does this suggest?','Visitors may expect the image to be interactive','All visitors are frustrated','The price is too high',0,"Why it works — Repeated clicks suggest visitors expect a response. Their motive remains uncertain.\n\nHow to check\nReview recordings where permitted. Test on the same device type. Check for a missing link or zoom function.",
      ["The clicks came from a subset of visitors. Repeated clicks alone cannot establish how everyone felt.", "Clicking an image gives no direct evidence about price. Check whether people expect a zoom or a link."]],
    ['Recommendations','On mobile, the quote button is far below the main text. Which hypothesis is testable?','A redesign always works','Moving the button higher increases confirmed enquiries per mobile session','Mobile users never buy',1,"Why it works — The hypothesis specifies a change, an audience and a measurable outcome.\n\nHow to check\nTest both button positions with comparable groups. Divide confirmed enquiries by eligible mobile sessions in each group. Check lead quality too.",
      ["A redesign covers many changes and “works” has no defined outcome. Choose one change and one measurable result.", "One mobile purchase would disprove “never”. The claim gives you no change to test on the quote page."]],
    ['Testing & Proof','The conversion rate rises from 1.8% to 2.5% during a new campaign. What can you report?','The optimisation caused the entire increase','A guaranteed 39% gain','An increase of 0.7 percentage points with an uncertain cause',2,"Why it works — Percentage points measure the absolute difference between two rates. The campaign could also explain the change.\n\nHow to check\nSubtract the baseline. 2.5% − 1.8% = 0.7 percentage points. For relative lift, divide by the baseline. 0.7 ÷ 1.8 × 100 ≈ 38.9%. Compare concurrent groups before claiming causation.",
      ["The campaign may have changed who visited. Compare similar groups before crediting the optimisation.", "(2.5 − 1.8) ÷ 1.8 × 100 ≈ 39% is the observed relative lift. It cannot guarantee future results."]]
  ];
  if(mode==='metrics'&&$('step-4'))$('step-4').after(funnelCalculator(false,site));
  function proofTest(){
    const box=document.createElement('fieldset');
    box.id='proofTest';
    box.style.cssText='min-width:0;margin:14px 0;border:1px solid #bed7da;border-radius:10px';
    box.innerHTML='<legend>Compare confirmed conversions</legend>'+
      '<label>Study design <select><option value="before">Before and after</option><option value="ab">Randomised A/B test</option></select></label>'+
      '<p>Use the same goal and follow-up time. Count each eligible user once per group. For A/B, use independent groups, one planned outcome and a fixed end date. Enter totals only.</p>';
    const design=box.querySelector('select');
    const output=document.createElement('output');
    output.style.display='block';
    const fields=['Eligible users','Users who converted','Eligible users','Users who converted'].map(title=>{
      const row=document.createElement('label');
      row.style.cssText='display:block;margin:10px 0';
      const input=document.createElement('input');
      input.inputMode='numeric';
      input.style.cssText='width:7em;padding:6px;font:inherit';
      const group=document.createElement('span');
      row.append(input,' ',group,' · '+title);
      box.append(row);
      input.oninput=update;
      return {group,input};
    });
    // Wilson limits for each independent proportion, combined with Newcombe method 10.
    function limits(p,n){
      const z=1.95996398454, k=z*z/n;
      const centre=(p+k/2)/(1+k);
      const half=z*Math.sqrt((p*(1-p)+k/4)/n)/(1+k);
      return [centre-half,centre+half];
    }
    function compare(){
      const values=fields.map(f=>f.input.value.trim());
      if(values.includes(''))return 'Enter all four counts. Use zero for no conversions.';
      if(values.some(v=>!/^\d+$/.test(v)||!Number.isSafeInteger(Number(v))))return 'Use non-negative whole numbers.';
      const [n,x,m,y]=values.map(Number);
      if(!n||!m)return 'Both groups need a positive number of eligible users.';
      if(x>n||y>m)return 'Converted users cannot exceed eligible users.';
      const a=x/n,b=y/m,d=b-a;
      const fmt=v=>Number((100*v).toFixed(2)).toString();
      const result=x+'/'+n+' ('+fmt(a)+'%) → '+y+'/'+m+' ('+fmt(b)+'%). Change · '+fmt(d)+' percentage points. ';
      if(design.value!=='ab')return result+'Before and after only. Traffic mix or timing could cause the change.';
      const [al,au]=limits(a,n),[bl,bu]=limits(b,m);
      const lo=d-Math.hypot(b-bl,au-a),hi=d+Math.hypot(bu-b,a-al);
      const verdict=Number(fmt(lo))>0?'Variant higher':Number(fmt(hi))<0?'Variant lower':'Inconclusive';
      return result+'95% confidence interval · '+fmt(lo)+' to '+fmt(hi)+' percentage points. '+verdict+'. Check the planned success criterion and lead or order quality.';
    }
    function update(){
      const ab=design.value==='ab';
      fields.forEach(({group},i)=>group.textContent=i<2?(ab?'Control':'Before'):(ab?'Variant':'After'));
      output.textContent=compare();
    }
    design.onchange=update;
    box.append(output);
    update();
    return box;
  }
  if(mode==='metrics'&&$('step-7'))$('step-7').after(proofTest());
  function trackingTest(goal){
    const box=document.createElement('fieldset');
    box.id='trackingTest';
    box.style.cssText='min-width:0;margin:12px 0;border:1px solid #bed7da;border-radius:10px;overflow-wrap:anywhere';
    const legend=document.createElement('legend');
    legend.textContent='Check one conversion';
    const instructions=document.createElement('p');
    instructions.textContent=(goal?'Goal · '+goal+'. ':'')+
      'In a test environment with analytics consent, complete one conversion and try one rejected submission. After processing, enter counts for these attempts only. Leave unknown counts blank. This manual check is not saved.';
    box.append(legend,instructions);
    const output=document.createElement('output');
    output.style.display='block';
    const fields=['Confirmed records in CRM or order system for the successful attempt',
      'Analytics conversion events for the successful attempt',
      'Analytics conversion events for the rejected attempt'].map(title=>{
      const label=document.createElement('label');
      label.style.cssText='display:block;margin:10px 0';
      const input=document.createElement('input');
      input.inputMode='numeric';
      input.style.cssText='width:5em;padding:6px;font:inherit';
      label.append(input,' '+title);
      box.append(label);
      input.oninput=check;
      return input;
    });
    function check(){
      const values=fields.map(field=>field.value.trim());
      if(values.some(v=>v&&(!/^[0-9]+$/.test(v)||!Number.isSafeInteger(Number(v))))){
        output.textContent='Use whole numbers of zero or more.';
        return;
      }
      const [records,events,rejected]=values.map(v=>v===''?null:Number(v));
      const notes=[];
      if(records===0)notes.push('No confirmed record. Check the backend and CRM sync before trusting the event.');
      if(records>1)notes.push('Possible duplicate records. Check retries and order IDs.');
      if(events===0)notes.push('Missing conversion event. Check the confirmation trigger and domain changes.');
      if(events>1)notes.push('Possible duplicate events. Check overlapping tags and confirmation page reloads.');
      if(rejected>0)notes.push('A failed attempt counted as a conversion. Trigger only after confirmed success.');
      if(values.includes(''))notes.push('Test incomplete. Enter all three counts to verify the result.');
      output.textContent=notes.join(' ')||'Counts match for this test. Check consent and repeat on other devices and routes.';
    }
    box.append(output);
    check();
    return box;
  }
  if(mode==='metrics'&&$('step-2')){
    const goal=$('profileGoal');
    let currentGoal=goal?.textContent;
    const test=trackingTest(currentGoal);
    $('step-2').append(test);
    if(goal)new MutationObserver(()=>{
      if(currentGoal===goal.textContent)return;
      currentGoal=goal.textContent;
      const next=trackingTest(currentGoal);
      $('trackingTest').replaceWith(next);
    }).observe(goal,{childList:true,characterData:true,subtree:true});
  }
  function auditSuggestion(host){
    const sameHost=url=>{
      try {const u=new URL(url);return u.protocol==='https:' && u.host===host;}
      catch{return false;}
    };
    const audits=read('cs-cro-v1',[]);
    const latest=Array.isArray(audits)&&audits.find(a=>sameHost(a?.start));
    const models=new Map([['agency','Digital services agency'],['local','Local services'],['shop','Online store'],['saas','Software subscription'],['consulting','Consulting']]);
    const evidence=(Array.isArray(latest?.pages)?latest.pages:[]).filter(p=>
      sameHost(p?.url)&&!p.partial&&models.has(p.strategy?.model));
    const unique=values=>new Set(values).size===1?values[0]:'';
    const model=unique(evidence.map(p=>p.strategy.model));
    const goals=new Map([['appointment','Confirmed appointment'],['quote','Qualified quote request received'],['call','Qualified call answered'],
      ['activation','Trial account activated'],['brief','Brief request confirmed'],['request','Consultation request confirmed'],
      ['purchase','Order confirmed']]);
    const goal=model&&unique(evidence.map(p=>p.strategy.intent==='mixed'?'mixed':p.strategy.primary).filter(Boolean));
    const source=evidence.find(p=>goals.has(goal)&&p.strategy.primary===goal)||evidence[0];
    return {model:models.get(model),primary:goals.get(goal),source:source?.url,mixed:!!evidence.length&&!model};
  }
  function connectedProfile(form){
    const host=form.dataset.site;
    if(!configured.has(host))return;
    const suggestion=auditSuggestion(host);
    if(!suggestion.source)return;
    const panel=document.createElement('div');
    panel.id='profileSuggestion';
    panel.style.overflowWrap='anywhere';
    const summary=document.createElement('p');
    summary.textContent=suggestion.mixed?'Quick Audit found multiple business models. Choose the main one for this project.':
      ['Quick Audit',suggestion.model,suggestion.primary,suggestion.source].filter(Boolean).join(' · ');
    panel.append(summary);
    form.before(panel);
    const empty=()=>['model','primary'].filter(name=>suggestion[name]&&!form.elements[name].value.trim());
    if(!empty().length)return;
    const apply=document.createElement('button');
    apply.type='button';
    apply.textContent='Use suggestions in empty fields';
    const status=document.createElement('span');
    status.setAttribute('role','status');
    apply.onclick=()=>{
      const names=empty();
      for(const name of names){
        const field=form.elements[name];
        field.value=suggestion[name];
        field.dispatchEvent(new Event('input',{bubbles:true}));
      }
      status.textContent=names.length?' Review the changes, then save the profile.':' All suggested fields already have values.';
      apply.disabled=true;
    };
    panel.append(apply,status);
  }
  if(mode==='metrics'&&$('profile'))connectedProfile($('profile'));
  function businessProfile(section){
    const key='cro-profile-v1-'+site;
    const saved=read(key,null);
    const {model,primary,source,mixed}=auditSuggestion(site);
    const panel=document.createElement('fieldset');
    panel.innerHTML='<legend>Business Profile</legend><p></p>';
    panel.querySelector('p').textContent=model?
      'Quick Audit · '+model+' · '+source+(saved?' · Showing your saved profile.':' · Review suggestions before saving.'):
      mixed?'Multiple business models found. Choose the main one for this project.':'Enter your own details or save a Quick Audit for this domain.';
    const fields={};
    for(const [name,label,suggestion] of [
      ['Model','Business model',model],['Audience','Who is the offer for?'],
      ['Goal','Primary conversion',primary],['Proof','What qualifies and where is it confirmed?']
    ]){
      const row=document.createElement('label');
      row.style.display='block';
      row.textContent=label;
      const input=document.createElement('input');
      input.id='profile'+name;
      input.style.cssText='display:block;width:100%;box-sizing:border-box;padding:8px;margin:4px 0 12px;font:inherit';
      input.value=(saved?saved[name]:suggestion)||'';
      fields[name]=input;
      row.append(input);
      panel.append(row);
    }
    section.querySelector('label').before(panel);
    section.querySelector('button').textContent='Save profile and note';
    return ()=>save(key,Object.fromEntries(Object.entries(fields).map(([k,input])=>[k,input.value])));
  }
  function display(){
    const i=Number(location.hash.match(/^#step-([0-7])$/)?.[1]||0);
    if(mode==='metrics'){
      if(!i)return;
      select(i);
      const el=$('step-'+i);
      if(i===2&&el)el.open=true;
      if(i===1&&$('intake'))$('intake').open=true;
      el?.scrollIntoView();
      return;
    }
    if(mode==='dashboard'){
      if(!local||!i)return;
      const section=document.createElement('section');
      section.id='localCase';
      section.innerHTML='<h2></h2><p></p><label>Your findings<textarea rows="5"></textarea></label><p>Saved in this browser only. Do not enter personal data.</p><button>Save note</button> <span role="status"></span>';
      section.querySelector('h2').textContent=site+' · '+lessons[i][0];
      section.querySelector('p').textContent=['','Who is your audience and what counts as a conversion?','How will you validate tracking and check for duplicate events?','Which search query matches the landing page?','Which steps connect a visit to confirmation?','Which click patterns will you investigate?','Which hypothesis will you test first and why?','How will you measure the impact of the change?'][i];
      const key='cro-local-'+site+'-'+i;
      section.querySelector('textarea').value=read(key,'');
      if(i===7)section.querySelector('label').before(proofTest());
      if(i===2)section.querySelector('label').before(trackingTest(read('cro-profile-v1-'+site,{})?.Goal));
      if(i===4)section.append(funnelCalculator(false,site));
      const saveProfile=i===1?businessProfile(section):()=>true;
      section.querySelector('button').onclick=()=>{section.querySelector('[role=status]').textContent=saveProfile()&&save(key,section.querySelector('textarea').value)?'Saved':'Save failed'};
      $('localCase')?.remove();document.body.append(section);section.scrollIntoView();return;
    }
    select(i);
    const [title,question,first,second,third,correct,explanation,mistakes]=lessons[i];
    const choices=[first,second,third];
    const feedback=[...mistakes];
    feedback.splice(correct,0,explanation);
    const panel=$('practice');
    $('fcBox')?.remove();
    $('caseStudy')?.remove();
    if(i===4){
      const calculator=funnelCalculator(true);
      panel.after(calculator);
      attachScenarios(calculator);
    }
    panel.innerHTML='<p>PRACTICE PROJECT · FICTIONAL SCENARIOS</p><h1></h1><section><h2></h2><form><div></div><p><button>Check answer</button></p></form><p role="status"></p><a hidden>Next step →</a></section>';
    const count=document.createElement('p');
    count.className='lessonCount';
    const bar=document.createElement('progress');
    bar.max=lessons.length;
    bar.setAttribute('aria-label','Completed exercises');
    panel.querySelector('section').before(count,bar);
    function updateProgress(){
      bar.value=lessons.filter((_,index)=>progress[index]).length;
      count.textContent=bar.value+' of '+bar.max+' exercises completed';
    }
    updateProgress();
    panel.querySelector('h1').textContent=title;
    panel.querySelector('h2').textContent=question;
    const form=panel.querySelector('form');
    choices.forEach((answer,j)=>{
      const label=document.createElement('label');
      label.innerHTML='<input type="radio" name="answer" required value="'+j+'"> ';
      label.append(answer);form.querySelector('div').append(label);
    });
    const status=panel.querySelector('[role=status]');
    const next=panel.querySelector('a');
    form.onchange=()=>{status.textContent='';next.hidden=true};
    form.onsubmit=e=>{
      e.preventDefault();
      const selected=Number(form.elements.answer.value);
      const ok=selected===correct;
      status.textContent=(ok?'✓ Correct. '+choices[selected]+'\n\n':'Try again. ')+feedback[selected];
      next.hidden=!ok;
      if(ok){
        progress[i]=true;save('cro-exercise-v1',progress);
        updateProgress();
        nav.querySelector('[data-step="'+i+'"]').classList.add('done');
        next.href=i<7?drill(i+1):home('practice');
        if(i===7)next.textContent='Back to dashboard →';
      }
    };
    if(i===4&&params.get('cases')==='1')$('caseStudy').scrollIntoView();
    else window.scrollTo(0,0);
  }
  window.addEventListener('hashchange',display);
  display();
});
