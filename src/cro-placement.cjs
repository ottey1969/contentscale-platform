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
module.exports={inspectPlacement};
