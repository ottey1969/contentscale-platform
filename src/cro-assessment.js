/* global croCloser,funnelCalculator,phases,topics,guidance,groups,limits */
(()=>{
  const $=id=>document.getElementById(id);
  const main=document.querySelector('main');
  const practice=new URLSearchParams(location.search).has('practice');
  const api='/api/owner/cro-assessments',storage='cro-training-v1';
  const labels={status:'Investigation status',findings:'My findings',evidence:'Evidence and source',hypothesis:'Hypothesis',action:'Recommended action',priority:'Priority',impact:'Expected impact',validation:'Validation method',summary:'Client report text · included in print'};
  let id='contentscale',version=0,data,route=0,phase=0,dirty=false,busy=false;
  const makeRoute=(name,host='')=>({name,website:host?'https://'+host:'',landing:'',destination:host?'https://app.contentscale.site':'',steps:Array.from({length:6},()=>({}))});
  function fresh(cs){
    return {name:cs?'ContentScale':'',profile:{},business:{},routes:cs?[makeRoute('English','contentscale.site'),makeRoute('Spanish','es.contentscale.site')]:[makeRoute('Main route')]};
  }
  const current=()=>data.routes[route];
  const step=i=>i?current().steps[i-1]:data.business;
  const msg=s=>{$('message').textContent=s};
  const node=(tag,text)=>{const el=document.createElement(tag);el.textContent=text;return el};
  function edit(){
    dirty=true;
    $('report').hidden=true;
    msg('Unsaved changes');
  }
  function field(parent,obj,key,label,limit,after){
    const wrap=node('label',label);
    const choices=Array.isArray(limit);
    const el=document.createElement(choices?'select':limit>500?'textarea':'input');
    el.name=key;
    if(choices)for(const choice of limit)el.add(new Option(choice,choice));
    else el.maxLength=limit;
    el.value=obj[key]||(choices?limit[0]:'');
    el.oninput=()=>{obj[key]=el.value;edit();after?.()};
    wrap.append(el);parent.append(wrap);
  }
  function progress(){
    $('progress').textContent=phases.filter((_,i)=>step(i).status==='Completed').length+' of 7 completed · Step 1 is shared';
    $('phases').replaceChildren();
    phases.forEach((name,i)=>{
      const button=node('button',(step(i).status==='Completed'?'✓ ':'')+(i+1)+' · '+name);
      if(i===phase)button.setAttribute('aria-current','step');
      button.onclick=()=>{phase=i;worksheet();$('heading').scrollIntoView()};
      $('phases').append(button);
    });
  }
  function guide(){
    $('guide').replaceChildren();
    topics.forEach((name,i)=>{
      const card=document.createElement('article'),[en,nl]=guidance[phase][i];
      card.append(node('h3',name),node('p',en));
      if($('nl').checked){const translation=node('p',nl);translation.lang='nl';card.append(translation)}
      $('guide').append(card);
    });
  }
  $('nl').onchange=guide;
  let review;
  function commercial(){
    review=croCloser.create(current(),(changed=true)=>{
      $('report').hidden=true;
      if(changed)edit();
    });
    $('clEditor').replaceChildren(review.el);
    $('importAudit').hidden=practice;
    $('clImportStatus').textContent='';
  }
  $('importAudit').onclick=()=>{
    const r=current(),status=$('clImportStatus');
    try{
      const url=new URL(r.landing||r.website).href;
      const stored=JSON.parse(localStorage.getItem('cs-cro-v1')||'[]');
      const match=stored.find(a=>a?.start===url&&croCloser.valid(a.closer));
      if(!match){status.textContent='No saved CLOSER review for this exact URL in this browser.';return}
      if(!window.confirm('Copy the review for '+url+' from '+match.at+'? This replaces only the CLOSER entries for this route.'))return;
      r.closer=match.closer;
      edit();commercial();status.textContent='Copied from '+match.at+'. Save progress to keep this review.';
    }catch{status.textContent='Check the route URL and browser storage.'}
  };
  const calculators=new WeakMap();
  function worksheet(){
    progress();guide();
    $('clPhase').textContent=[
      'Lure and Result · What does your audience gain from taking the first step?',
      'Result · Verify delivery of the promised outcome independently of the recorded click.',
      'Lure · Compare the search query with the promise on the landing page.',
      'Ease · Inspect the transition with the highest observed loss.',
      'Objection Handling · Look for hesitations and check them with user feedback.',
      'Credibility and Social Proof · Recommend a specific, verifiable improvement.',
      'Result · Test whether the change improves confirmed outcomes. Revisit the supporting evidence.'
    ][phase];
    $('fcBox')?.remove();
    if(phase===3){
      if(!calculators.has(current())){
        const calculator=funnelCalculator(false,id==='contentscale'?'contentscale.site':'');
        calculator.prepend(node('small','Calculator scratchpad · Counts are not saved. Copy important results into Evidence.'));
        calculators.set(current(),calculator);
      }
      $('work').parentElement.before(calculators.get(current()));
    }
    $('heading').textContent=(phase+1)+' · '+phases[phase];
    $('intake').hidden=phase!==0;
    $('scope').textContent=phase?'Applies to '+current().name:'Applies to all routes';
    $('work').replaceChildren();
    for(const [key,label] of Object.entries(labels))field($('work'),step(phase),key,label,limits[key],key==='status'?progress:null);
  }
  function links(){
    $('audit').hidden=$('metrics').hidden=true;
    if(practice)return;
    try{
      const url=new URL(current().landing||current().website);
      if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash)return;
      const site=encodeURIComponent(url.hostname);
      $('audit').href='/owner/cro?site='+site+'#landing='+encodeURIComponent(url.href);
      $('audit').hidden=false;
      if(['contentscale.site','nl.contentscale.site','es.contentscale.site'].includes(url.hostname)){
        $('metrics').href='/owner/metrics?site='+site+'#step-4';
        $('metrics').hidden=false;
      }
    }catch{return}
  }
  function draw(){
    $('report').hidden=true;
    $('company').value=data.name;
    $('profile').replaceChildren();
    for(const [heading,items] of groups){
      const grid=document.createElement('div');grid.className='grid';
      $('profile').append(node('h3',heading),grid);
      for(const [key,label,max] of items)if(key!=='company')field(grid,data.profile,key,label,max||200);
    }
    $('route').replaceChildren(...data.routes.map((r,i)=>new Option(r.name,String(i))));
    $('route').value=route;
    $('urls').replaceChildren();
    for(const [key,label] of Object.entries({name:'Route name',website:'Website',landing:'Landing page URL',destination:'Destination / app URL'})){
      field($('urls'),current(),key,label,key==='name'?120:500,()=>{
        $('route').selectedOptions[0].textContent=current().name;
        links();
      });
    }
    $('add').disabled=data.routes.length>=50;
    links();commercial();worksheet();main.hidden=false;
  }
  $('company').oninput=()=>{data.name=$('company').value;edit()};
  $('route').onchange=()=>{route=Number($('route').value);draw()};
  $('add').onclick=()=>{route=data.routes.push(makeRoute('Route '+(data.routes.length+1)))-1;edit();draw()};
  $('preview').onclick=()=>{
    const report=$('report');
    const print=node('button','Print / PDF');
    print.onclick=()=>window.print();
    report.replaceChildren(node('h2',(practice?'Practice · ':'')+data.name+' · CRO assessment'),node('h3',current().name));
    let included=0;
    phases.forEach((name,i)=>{
      const text=step(i).summary?.trim();
      if(text){report.append(node('h3',name),node('p',text));included++}
    });
    if(!review.report.hidden){report.append(review.report.cloneNode(true));included++}
    if(included)report.append(print);
    else report.append(node('p','Enter client report text in a worksheet first. Private notes are excluded.'));
    report.hidden=false;report.scrollIntoView();
  };
  function lock(value){
    busy=value;
    $('project').disabled=$('create').disabled=value;
    $('save').disabled=$('preview').disabled=value||main.hidden;
    main.inert=value;
  }
  async function load(next,create=false){
    lock(true);
    try{
      let saved;
      if(practice)saved=JSON.parse(localStorage.getItem(storage)||'null');
      else if(!create){
        const response=await fetch(api+'/'+next);
        if(!response.ok)throw Error();
        saved=await response.json();
      }
      data=saved?.data||fresh(next==='contentscale');
      version=saved?.version||0;id=next;route=phase=0;dirty=false;
      draw();msg(saved?'Loaded':'New draft');
    }catch{msg('Could not load project. Reload to retry.');$('project').value=id}
    finally{lock(false)}
  }
  const canLeave=()=>!dirty||window.confirm('Discard unsaved changes?');
  $('project').onchange=()=>{
    const next=$('project').value;
    if(!canLeave()){$('project').value=id;return}
    load(next,!$('project').selectedOptions[0].dataset.saved);
  };
  $('create').onclick=async()=>{
    if(!canLeave())return;
    const next=crypto.randomUUID();
    await load(next,true);
    if(id===next){$('project').add(new Option('New project',id));$('project').value=id;edit();$('company').focus()}
  };
  window.addEventListener('beforeunload',e=>{if(dirty||busy){e.preventDefault();e.returnValue=true}});
  $('save').onclick=async()=>{
    if(!data.name.trim()){msg('Enter a company name.');return}
    lock(true);
    try{
      const payload=JSON.stringify({id,version,data});
      if(practice)localStorage.setItem(storage,payload);
      else{
        const res=await fetch(api,{method:'POST',headers:{'Content-Type':'application/json','X-CS-Assessment':'1'},body:payload});
        if(res.status===409){msg('Conflict. Copy your edits before reloading the latest version.');return}
        if(res.status===400){msg('Check all route names and HTTPS URLs, numeric intake fields, currency and funnel steps.');return}
        if(!res.ok)throw Error();
        version=(await res.json()).version;
        const option=$('project').selectedOptions[0];
        option.textContent=data.name;option.dataset.saved='1';
      }
      dirty=false;msg(practice?'Saved in this browser':'Saved · version '+version);
    }catch{msg('Save failed. Keep this tab open and try again.')}
    finally{lock(false)}
  };
  async function init(){
    if(practice){
      $('chooser').hidden=true;$('title').textContent='Practice assessment';
      $('intro').textContent='Fictional exercises only · Saved in this browser, separate from client records.';
      return load('contentscale');
    }
    lock(true);
    try{
      const res=await fetch(api);
      if(!res.ok)throw Error();
      const list=await res.json();
      for(const item of list){
        const opt=new Option(item.name,item.id);opt.dataset.saved='1';$('project').add(opt);
      }
      const exists=list.some(item=>item.id===id);
      if(!exists)$('project').add(new Option('ContentScale',id));
      $('project').value=id;
      await load(id,!exists);
    }catch{msg('Project list unavailable. Reload to retry.')}
  }
  init();
})();
