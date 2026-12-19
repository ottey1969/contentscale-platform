'use strict';
// Runs in the isolated page. Return bounded evidence only, never follow links.
function placement(targets){
  if(document.readyState==='loading'||window.scrollY>0||
     [...document.querySelectorAll('link[rel~=stylesheet]')].some(n=>!n.disabled&&matchMedia(n.media||'all').matches&&!n.sheet))
    return {state:'unknown',choices:[]};
  const options=[],matches=[];
  const elements=document.querySelectorAll('a[href],button,[role=button]');
  for(const el of Array.from(elements).slice(0,1000)){
    if(!el.matches('a[href]')&&!el.closest('main,[role=main]'))continue;
    const target=targets.includes(String(el.href||'').split('#')[0]);
    if(!target&&!el.closest('main,[role=main]'))continue;
    const rect=el.getBoundingClientRect();
    if(!rect.width||!rect.height||rect.right<=0||rect.left>=innerWidth||rect.bottom<=0||
       getComputedStyle(el).visibility!=='visible'||el.closest('[inert],[aria-hidden=true]')||el.matches(':disabled')||
       (el.checkVisibility&&!el.checkVisibility({opacityProperty:true,visibilityProperty:true})))continue;
    const x=(Math.max(0,rect.left)+Math.min(innerWidth,rect.right))/2;
    const y=(Math.max(0,rect.top)+Math.min(innerHeight,rect.bottom))/2;
    const state=rect.top>=innerHeight?'below':!el.contains(document.elementFromPoint(x,y))?'obscured':
      rect.top<0||rect.bottom>innerHeight||rect.left<0||rect.right>innerWidth?'partial':'visible';
    const label=(el.innerText||el.getAttribute('aria-label')||'').replace(/\s+/g,' ').trim().slice(0,64);
    if(target)matches.push({state,top:Math.round(rect.top),label});
    else if(state==='visible'&&label&&!/@|\d{6}/.test(label)&&!el.closest('nav,header,footer')){
      let route={kind:'button'};
      if(el.getAttribute('aria-haspopup')==='listbox')route={kind:'list'};
      else if(el.matches('a[href]')){
        route={kind:'unchecked'};
        try{
          const u=new URL(el.href);
          if(u.hash)route={kind:'anchor'};
          else if(u.origin===new URL(document.baseURI).origin && !u.search && !u.username && !u.password && u.href.length<=600)
            route={href:u.href};
        }catch{}
      }
      options.push({label,top:rect.top,left:rect.left,route});
    }
  }
  options.sort((a,b)=>a.top-b.top||a.left-b.left);
  const choices=[...new Set(options.map(item=>item.label))].slice(0,3);
  const routes=choices.map(label=>{
    const same=options.filter(o=>o.label===label);
    return {label,...(same.length===1?same[0].route:{kind:'unchecked'})};
  });
  const rank=['visible','partial','obscured','below'];
  matches.sort((a,b)=>rank.indexOf(a.state)-rank.indexOf(b.state)||a.top-b.top);
  return {...(matches[0]||{state:'unknown'}),choices,routes};
}
async function inspectPlacement(page,targets){
  const result={};
  for(const [device,width,height] of [['mobile',390,844],['desktop',1440,900]]){
    await page.setViewport({width,height});
    await new Promise(resolve=>setTimeout(resolve,250));
    result[device]=await page.evaluate(placement,targets);
  }
  return result;
}

// Run only after both baseline measurements. Never select a revealed option.
async function disclose(label){
  const pause=()=>new Promise(resolve=>setTimeout(resolve,180));
  const visible=node=>node && node.getClientRects().length>0 &&
    !node.closest('[hidden],[inert],[aria-hidden=true]') &&
    node.checkVisibility({opacityProperty:true,visibilityProperty:true});
  const text=node=>(node.innerText||node.getAttribute('aria-label')||'').replace(/\s+/g,' ').trim();
  const candidates=[...document.querySelectorAll('main button,[role=main] button')].slice(0,1000)
    .filter(node=>visible(node)&&text(node)===label);
  if(candidates.length!==1)return;
  const button=candidates[0];
  const list=button.getAttribute('aria-haspopup')==='listbox';
  const id=button.getAttribute('aria-controls');
  if((!list&&!id)||button.form||button.closest('form,a,nav,header,footer,[role=form]')||
    button.matches(':disabled,[aria-disabled=true],[form],[formaction],[popovertarget],[command]')||
    (button.hasAttribute('type')&&button.type!=='button')||
    button.getAttribute('aria-expanded')!=='false')return;
  const rect=button.getBoundingClientRect();
  if(!button.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2)))return;
  const panels=()=>id?[document.getElementById(id)].filter(visible):
    [...document.querySelectorAll('[role=listbox]')].filter(visible);
  if(panels().length)return;
  button.click();
  await pause();
  const shown=panels();
  const expanded=()=>button.getAttribute('aria-expanded')==='true';
  if(!expanded()||!button.isConnected)return {stop:true};
  const labels=[];
  if(shown.length===1){
    const selector=list?'[role=option]':'a[href],button,[role=option]';
    for(const item of [...shown[0].querySelectorAll(selector)].slice(0,30)){
      if(!visible(item)||item.matches(':disabled,[aria-disabled=true]'))continue;
      const value=text(item);
      if(value&&value.length<=64&&!/@|https?:|\d[\d ().+-]{5,}\d/i.test(value)&&!labels.includes(value))labels.push(value);
      if(labels.length===3)break;
    }
  }
  if(button.form||button.closest('form,a')||button.getAttribute('aria-controls')!==id||text(button)!==label)return {labels,stop:true};
  button.click();
  await pause();
  return {labels,stop:expanded()||panels().length>0};
}
async function probeChoices(page,views){
  await page.setOfflineMode(true);
  // Disposable page only. Block form actions and popups even from event handlers.
  await page.evaluate(()=>{
    const policy=document.createElement('meta');
    policy.httpEquiv='Content-Security-Policy';
    policy.content="form-action 'none'; connect-src 'none'; frame-src 'none'; object-src 'none'";
    document.head.appendChild(policy);
    window.open=()=>null;
    window.addEventListener('submit',event=>event.preventDefault(),true);
    window.addEventListener('click',event=>{
      if(event.target.closest?.('a,area'))event.preventDefault();
    },true);
  });
  const initial=page.url();
  for(const [device,width,height] of [['desktop',1440,900],['mobile',390,844]]){
    const routes=views[device]?.routes||[];
    if(!routes.length)continue;
    await page.setViewport({width,height});
    await new Promise(resolve=>setTimeout(resolve,160));
    for(const route of routes){
      if(!['list','button'].includes(route.kind))continue;
      if(page.url()!==initial)return;
      const result=await page.evaluate(disclose,route.label);
      if(page.url()!==initial)return;
      if(result?.labels?.length)route.revealed=result.labels;
      if(result?.stop)return;
    }
  }
}
module.exports={inspectPlacement,probeChoices};
