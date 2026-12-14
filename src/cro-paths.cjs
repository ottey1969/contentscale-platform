'use strict';
// Work only with the bounded HTML sample. No extra network requests.
function anchor(node, attrs) {
  const parts = [];
  const stack = [node];
  while (stack.length && parts.length < 32) {
    const el = stack.pop();
    if (['script','style','template','noscript'].includes(el.tagName)) continue;
    if (el.nodeName === '#text') parts.push(el.value);
    if (el.tagName === 'img') parts.push(el.attrs.find(a => a.name === 'alt')?.value || '');
    for (let i = (el.childNodes?.length || 0) - 1; i >= 0; i--) stack.push(el.childNodes[i]);
  }
  const label = attrs['aria-label'] || parts.join(' ').trim() || attrs.title || '';
  return label.replace(/\s+/g,' ').trim().slice(0,80);
}
const vague = /^(?:click here|here|more|read more|learn more|klik hier|hier|meer|lees meer|meer informatie|aquí|haz clic aquí|más|leer más|ver más|más información)?[. …›→»]*$/i;
const categories = [
  [
    'Registratie',
    /register|registr|sign[-_]?up|aanmeld|open[-_]?(an[-_]?)?account|abrir[-_]cuenta/,
  ],
  [
    'Contact',
    /contact|call-us|offerte|quote|afspraak|booking|presupuesto|consulta/,
  ],
  ['Prijzen', /pricing|prices?|fees|tarie|prijzen|precio|tarifa/],
  [
    'Juridisch',
    /privacy|legal|cookie|disclaimer|terms|voorwaarden|condiciones/,
  ],

  ['Producten', /product|shop|winkel|tienda|funds?|fondsen|fondos/],
  [
    'Diensten',
    /service|dienst|servicio|invest|beleggen|inversi|trading|solutions/,
  ],
  [
    'Landingspagina’s',
    /landing|campaign|campagne|oferta|aanbieding|demo|trial/,
  ],
];
function classify(path) {
  if (/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/?)?$/.test(path)) return 'Homepage';
  if (/(?:^|\/)(?:blog|news|nieuws|noticias|articles?|artikelen|articulos|insights?|kennisbank|guides?|gids|guias?|webinars?|resources|faq)(?:[-/]|$)/.test(path)) return 'Blog';
  return categories.find(([, pattern]) => pattern.test(path))?.[0] || 'Overig';
}
function failureStatus(code) {
  return /^(HTTP_\d{3}|NOT_HTML|REDIRECT_LIMIT|REDIRECT_LOOP|REDIRECT_WITHOUT_LOCATION|FETCH_TIMEOUT|PUBLIC_IPV4_UNAVAILABLE)$/.test(code) ? code : '?';
}

function attachPaths(result, inventory = []) {
  const {pages,failed,start} = result;
  const index = new Map(pages.map((p,i)=>[p.url,i]));
  for (const [url,final] of result.aliases || []) {
    if(index.has(final)) index.set(url,index.get(final));
  }
  const firstUrl = new Map(result.aliases).get(start) || start;
  delete result.aliases;
  const failures = new Map(failed.map(f=>[f.url,f.status]));
  const sources = new Map(inventory.map(x=>[x.url,x.sources]));
  for (const item of [...pages,...failed]) {
    item.sources = sources.get(item.url) || (inventory.length ? [] : [item.url===firstUrl ? 'Start' : 'Link']);
  }
  const mapped = new Set(inventory.filter(x=>x.sources.includes('Sitemap')).map(x=>x.url));
  const root = index.get(start);
  const goals = [];
  pages.forEach((p,i)=>{
    const goal = p.tel ? 'tel' : p.email ? 'email' : p.forms.length>(p.excludedForms?.size||0) ? 'form' : null;
    delete p.excludedForms;
    if(goal) goals.push(i);
    p.network = {incoming:[],links:[],out:0,weak:0,broken:0,goal,
      depth:i===root?0:null,distance:goal?0:null,next:null};
  });
  pages.forEach((p,i)=>{
    const n=p.network, destinations=new Set();
    for(const [url,label] of p.linkLabels){
      const to=index.get(url);
      if(to===i)continue;
      const key=to??url;
      if(destinations.has(key))continue;
      destinations.add(key);
      const status=to!==undefined?'ok':failures.get(url)||'unchecked';
      if(to!==undefined)pages[to].network.incoming.push(i);
      const weak=vague.test(label);
      if(weak)n.weak++;
      if(['HTTP_404','HTTP_410'].includes(status))n.broken++;
      const region=p.linkRegions?.get(url);
      n.links.push({to,label,status,weak,...(region?{region}:{}),...(to===undefined?{url}:{})});
    }
    delete p.linkLabels;
    delete p.linkRegions;
    n.out=n.links.length;
    n.deadEnd=!p.partial&&!p.linksLimited&&!n.goal&&!p.chat&&!p.buttons&&
      !p.actions.some(a=>!a.internal)&&n.out===n.broken;
  });
  const queue=root===undefined?[]:[root];
  for (const i of queue) {
    for(const {to} of pages[i].network.links){
      if(to===undefined||pages[to].network.depth!==null)continue;
      pages[to].network.depth=pages[i].network.depth+1;
      queue.push(to);
    }
  }
  // Reverse multi-source BFS gives the fewest observed clicks to a contact option.
  for(const i of goals){
    for(const from of pages[i].network.incoming){
      const prior=pages[from].network;
      if(prior.distance!==null)continue;
      prior.distance=pages[i].network.distance+1;
      prior.next=i;
      goals.push(from);
    }
  }
  pages.forEach((p,i)=>{
    p.network.noInbound=mapped.has(p.url)&&i!==root&&!p.network.incoming.length&&pages.length>1;
  });
  attachContentRoutes(pages);
  return result;
}
// Keep the offer-to-contact path independent of contact shortcuts on the article.
function attachContentRoutes(pages) {
  const types=pages.map(p=>{
    const path=new URL(p.url).pathname;
    try { return classify(decodeURIComponent(path).toLowerCase()); }
    catch { return 'Overig'; }
  });
  const offers=new Set(['Producten','Diensten','Prijzen','Landingspagina’s']);
  const next=new Map(), queue=[];
  pages.forEach((p,i)=>{
    if(types[i]!=='Blog' && p.network.goal){
      queue.push(i);
      next.set(i,null);
    }
  });
  for(const i of queue){
    for(const from of pages[i].network.incoming){
      if(types[from]==='Blog' || next.has(from)) continue;
      next.set(from,i);
      queue.push(from);
    }
  }
  pages.forEach((page,i)=>{
    if(types[i]!=='Blog') return;
    const candidates=page.network.links.filter(link=>offers.has(types[link.to]));
    const score=link=>4*Number(next.has(link.to))+2*Number(link.region==='main')+Number(!link.weak);
    const best=candidates.sort((a,b)=>score(b)-score(a))[0];
    const route=page.contentRoute={steps:[],goal:null};
    if(!best)return;
    route.label=best.label;
    route.region=best.region;
    for(let j=best.to;j!=null;j=next.get(j)){
      route.steps.push(j);
      route.goal=pages[j].network.goal;
    }
  });
}
module.exports={classify,failureStatus,anchor,attachPaths};
