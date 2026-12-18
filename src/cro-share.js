function mountCROShare({site,mode,local,read}){
  const $=id=>document.getElementById(id);
  const trigger=document.createElement('button');
  trigger.id='croShare';
  trigger.textContent='Share with AI';
  trigger.className='tools';
  trigger.style.cssText='float:right;margin:6px 12px;padding:9px 14px;border:0;border-radius:8px;background:#00685f;color:white;font:inherit;cursor:pointer';
  const place=mode==='dashboard'?document.querySelector('.dashIntro'):document.querySelector('.csNav');
  place.after(trigger);
  if(mode==='dashboard'&&!local){
    trigger.onclick=()=>location.assign('/owner/metrics?site='+encodeURIComponent(site)+'#share-ai');
    return;
  }
  const dialog=document.createElement('dialog');
  dialog.setAttribute('aria-labelledby','shareTitle');
  dialog.style.cssText='width:min(650px,90vw);box-sizing:border-box;max-height:90vh;overflow:auto;padding:20px;border:1px solid #abc;border-radius:14px;color:#11213c;font:16px/1.45 system-ui';
  dialog.innerHTML=`<style>
    #shareBox button{font:inherit;border:1px solid #00685f;border-radius:7px;padding:7px 11px;background:white;color:#00685f;cursor:pointer;margin:4px 2px}
    #shareBox button:disabled{opacity:.5;cursor:default}
    #shareBox #shareCreate{background:#00685f;color:white}
    #shareBox [hidden]{display:none!important}
    #shareBox label{display:block;margin:6px 0}
    #shareBox input[type=checkbox]{width:auto;display:inline}
    #shareParts{display:grid;grid-template-columns:repeat(auto-fit,minmax(195px,1fr))}
    #sharePreview,#shareURL{width:100%;box-sizing:border-box;padding:8px;font:14px/1.45 system-ui;color:#11213c;background:white}
    </style>
    <button id="shareClose" style="float:right">Close</button><h2 id="shareTitle">Share with AI</h2>
    <p id="shareSite"></p>
    <div id="shareParts"></div>
    <label for="sharePreview">Review and edit the exact text to share. Changing sections resets edits.</label>
    <textarea id="sharePreview" rows="8" maxlength="32000"></textarea>
    <button id="shareText">Copy text</button>
    <p>Anyone with the link can read this snapshot for 24 hours. A new link replaces the previous one for this website. Revoking cannot recall copies.</p>
    <label><input type="checkbox" id="shareConfirm"> I checked the text and removed personal data and confidential information.</label>
    <button id="shareCreate" disabled>Create link</button>
    <p id="shareActive"></p><input id="shareURL" aria-label="Read-only link" readonly hidden>
    <button id="shareCopy" hidden>Copy link</button><button id="shareRevoke" hidden>Revoke link</button>
    <p role="status" id="shareStatus"></p>`;
  dialog.id='shareBox';
  document.body.append(dialog);
  const preview=$('sharePreview'),confirm=$('shareConfirm'),create=$('shareCreate'),revoke=$('shareRevoke');
  const status=$('shareStatus'),url=$('shareURL'),copy=$('shareCopy');
  const titles=['Quick Audit','Business Profile','Tracking Health','Traffic & Intent','Conversion Funnel','Visitor Behaviour','Recommendations','Testing & Proof','Notes'];
  let host,active,busy=false,ready=false;
  const clean=text=>String(text).replace(/(https?:\/\/[^\s?#]+)[?#]\S*/gi,'$1')
    .replace(/\S+@\S+|\b(?:bearer\s+|sk-)[\w.-]+|\+\d[\d ().-]{7,}\d|\b\d{9,}\b/gi,'[removed]');
  const content=node=>{
    if(!node)return '';
    const clone=node.cloneNode(true);
    clone.querySelectorAll('button,script,style,form,textarea,input,select,dialog,[hidden],.tools,.omit,.comment,.case').forEach(n=>n.remove());
    clone.querySelectorAll('td,th').forEach(n=>n.append(' | '));
    clone.querySelectorAll('p,tr,h2,h3,h4,li,summary,output').forEach(n=>n.append('\n'));
    return clone.textContent.replace(/[ \t]+/g,' ').replace(/\n\s*/g,'\n').trim();
  };
  function between(first,end){
    const temp=document.createElement('div');
    for(let node=$(first)?.nextElementSibling;node&&node!==$(end);node=node.nextElementSibling)temp.append(node.cloneNode(true));
    return content(temp);
  }
  function sections(){
    const parts=[];
    const audits=read('cs-cro-v1',[]);
    const matches=r=>{try{return new URL(r.start).hostname===host}catch{return false}};
    const audit=Array.isArray(audits)&&audits.find(matches);
    if(audit&&Array.isArray(audit.pages)){
      parts[0]=['Saved audit · '+audit.at,...audit.pages.filter(p=>matches({start:p.url})).map(p=>
        [new URL(p.url).pathname,p.strategy?.model,p.strategy?.primary,(p.forms?.length||0)+' forms'].filter(Boolean).join(' · '))].join('\n');
    }
    if(mode==='audit'){
      parts[0]=content($('report'))||parts[0];
      return parts;
    }
    if(local){
      const step=Number(location.hash.slice(6));
      const profile=read('cro-profile-v1-'+host,{});
      parts[1]=['Model','Audience','Goal','Proof'].map(k=>[k,$('profile'+k)?.value??profile?.[k]]).filter(([,v])=>v).map(pair=>pair.join(' · ')).join('\n');
      for(let i=1;i<=7;i++){
        const note=i===step?document.querySelector('#localCase textarea')?.value:read('cro-local-'+host+'-'+i,'');
        if(note)parts[i===1?8:i]=note;
      }
    }else{
      parts[1]=['model','audience','primary','secondary','funnel'].map(k=>[k,$('profile')?.elements[k]?.value]).filter(([,v])=>v).map(pair=>pair.join(' · ')).join('\n');
      parts[2]=content($('step-2'));
      parts[3]=between('step-3','step-5');
      parts[4]=content($('step-4'));
      parts[5]=between('step-5','step-4');
      parts[6]=content(document.querySelector('#step-6 ol'));
      parts[8]=Array.from(document.querySelectorAll('#step-6 textarea')).filter(n=>n.value).map(n=>n.labels[0].textContent+' · '+n.value).join('\n');
    }
    if($('proofTest'))parts[7]=[parts[7],$('proofTest').querySelector('select').selectedOptions[0].textContent,$('proofTest').querySelector('output').textContent].filter(Boolean).join('\n');
    return parts;
  }
  function update(){
    create.disabled=busy||!ready||!confirm.checked||!preview.value.trim()||preview.value.length>32000;
    revoke.disabled=busy;
    $('shareClose').disabled=busy;
    preview.readOnly=busy;
    confirm.disabled=busy;
    $('shareParts').querySelectorAll('input').forEach(n=>n.disabled=busy);
  }
  function reset(){
    confirm.checked=false;
    status.textContent=preview.value.length>32000?'Shorten to 32,000 characters.':'';
    update();
  }
  preview.oninput=reset;
  confirm.onchange=update;
  function display(record){
    active=record.digest;
    url.value=record.path?location.origin+record.path:'';
    copy.hidden=url.hidden=!url.value;
    revoke.hidden=!active;
    $('shareActive').textContent=active?'Active until '+new Date(record.expires).toLocaleString()+(url.value?' · Copy now. The link is shown only once.':' · Create a replacement if you lost the link.'):'';
    create.textContent=active?'Replace link':'Create link';
  }
  async function send(op){
    if(busy)return;
    busy=true;
    update();
    status.textContent='Please wait…';
    try{
      const response=await fetch('/api/owner/cro-share',{method:'POST',headers:{'Content-Type':'application/json','X-CS-Share':'1'},
        body:JSON.stringify({op,site:host,text:op==='create'?preview.value:undefined,digest:op==='revoke'?active:undefined})});
      if(!response.ok)throw Error(response.status===400?'Check the domain and remove sensitive text, long numbers and URL parameters.':'Sharing unavailable. Reopen to check link status.');
      display(await response.json());
      ready=true;
      confirm.checked=false;
      status.textContent=op==='revoke'?'Link revoked.':op==='create'?'Snapshot created.':'';
    }catch(error){status.textContent=error.message}
    finally{busy=false;update()}
  }
  function open(){
    host=site;
    if(mode==='audit'){
      try{host=new URL(typeof data!=='undefined'&&data?.start||$('url').value).hostname}catch{}
    }
    $('shareSite').textContent=host+' · Select sections to include. Only available sections are shown.';
    const parts=sections(),list=$('shareParts');
    list.replaceChildren();
    const stamp=new Date().toISOString();
    function render(){
      const selected=parts.map((value,i)=>$('sharePart'+i)?.checked?titles[i]+'\n'+value:'').filter(Boolean);
      preview.value=selected.length?clean(['CRO review · '+host+' · '+stamp,...selected].join('\n\n')):'';
      reset();
    }
    parts.forEach((value,i)=>{
      if(!value)return;
      const label=document.createElement('label'),input=document.createElement('input');
      input.type='checkbox';input.id='sharePart'+i;input.onchange=render;
      label.append(input,' '+titles[i]);list.append(label);
    });
    if(!list.children.length)list.textContent='No saved sections yet. Add your question below.';
    ready=false;display({});render();dialog.showModal();send('status');
  }
  trigger.onclick=open;
  $('shareClose').onclick=()=>dialog.close();
  dialog.oncancel=e=>{if(busy)e.preventDefault()};
  create.onclick=()=>send('create');
  revoke.onclick=()=>send('revoke');
  for(const [button,field] of [[copy,url],[$('shareText'),preview]])button.onclick=async()=>{
    field.select();
    try{await navigator.clipboard.writeText(field.value);status.textContent='Copied.'}
    catch{status.textContent='Use your keyboard to copy the selection.'}
  };
  if(location.hash==='#share-ai')open();
}
