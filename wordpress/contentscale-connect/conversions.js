(() => {
  if(window.top!==window || !['https://contentscale.site','https://nl.contentscale.site','https://es.contentscale.site'].includes(location.origin))return;
  const path=location.pathname.toLowerCase();
  const page=path==='/'?'home':/^\/(contact|contacto)(\/|$)/.test(path)?'contact':
    /^\/(diensten|services|servicios)(\/|$)/.test(path)?'service':
    document.body?.classList.contains('single-post')?'article':'other';
  const sent=new Set();
  function allowed(){
    return !navigator.globalPrivacyControl && navigator.doNotTrack!=='1' &&
      /(?:^|;\s*)wp_consent_statistics=allow(?:;|$)/.test(document.cookie) &&
      window.wp_has_consent?.('statistics')===true;
  }
  function record(event){
    if(!allowed() || sent.has(event))return;
    sent.add(event);
    fetch('https://app.contentscale.site/api/site-conversions',{
      method:'POST',mode:'cors',credentials:'omit',referrerPolicy:'origin',keepalive:true,
      headers:{'Content-Type':'application/json'},body:JSON.stringify({analytics:true,page,event})
    }).catch(()=>{});
  }
  function view(){if(document.visibilityState==='visible')record('view')}
  document.addEventListener('visibilitychange',view);
  document.addEventListener('wp_listen_for_consent_change',view);
  document.addEventListener('click',e=>{
    if(!e.isTrusted)return;
    const a=e.target.closest?.('a[href]');
    if(!a)return;
    if(a.protocol==='tel:')return record('phone');
    if(a.protocol==='mailto:')return record('email');
    if(a.origin===location.origin && /^\/(contact|contacto)\/?$/.test(a.pathname))return record('contact');
    if(a.protocol!=='https:' || !/^(?:(?:nl|es)\.)?app\.contentscale\.site$/.test(a.host))return;
    const event={'/ceo':'scan','/free-growth':'growth','/free-pre-write':'prewrite','/rank-tracker':'tracker'}[a.pathname.replace(/\/$/,'')];
    if(event)record(event);
  },true);
  let form;
  document.addEventListener('input',e=>{
    if(!e.isTrusted || form || !allowed())return;
    form=e.target.closest?.('form.wpcf7-form');
    if(form)record('start');
  },true);
  document.addEventListener('submit',e=>{
    if(e.isTrusted && form && e.target===form)record('submit');
  },true);
  document.addEventListener('wpcf7mailsent',e=>{
    if(form && sent.has('submit') && e.target.contains(form))record('sent');
  });
  view();
})();
