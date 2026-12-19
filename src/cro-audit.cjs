'use strict';
const {anchor,attachPaths}=require('./cro-paths.cjs');
const { parse } = require('parse5');
const {
  fetchPublicGrowthHtml,
  validateUrl,
} = require('./growth-public-html-reader.cjs');
const { ownerSessionValid } = require('./owner-session.cjs');
const headings=new WeakMap();
const action =
  /contact|offerte|quote|estimate|afspraak|\bbook(?:ing)?\b|reserv|buy|koop|comprar|presupuesto|aanvrag|request|sign[ -]?up|open an account|registr|scan starten|start scan|demo|checkout|\bcita\b|\bconsult(?:ation|ancy|a)?\b|pricing|prijzen|precios/i;

const appointmentAction=/\b(?:(?:schedule|book|arrange|plan) (?:[\w-]+ ){0,4}(?:call|meeting|appointment|consultation|demo)|(?:plan|boek|maak) (?:[\w-]+ ){0,3}(?:[\w]+-)?(?:kennismaking|afspraak|gesprek|adviesgesprek|kennismakingsgesprek)|(?:agendar?|reserva(?:r)?|pedir|solicitar|programar?) (?:una? )?(?:llamada|reunión|cita|consulta))\b/i;
function scheduler(url){
  if(!url.pathname.split('/').some(Boolean))return;
  return new Map([['tidycal.com','TidyCal'],['calendly.com','Calendly'],['cal.com','Cal.com'],
    ['meetings.hubspot.com','HubSpot Meetings']]).get(url.hostname.replace(/^www\./,''));
}
const scanAction = /^(?:scan (?:een pagina|nu gratis|a page|my site|your site|now)|analyseer (?:mijn|je) site|gratis (?:[\w-]+[- ])?scan|free (?:seo )?scan|escanea (?:tu )?(?:página|sitio))\b/i;
const trialAction = /^(?:start (?:your |a )?(?:\d+[- ]day )?free trial|start (?:je )?gratis proefperiode|(?:inicia|empieza) (?:tu )?prueba gratis)\b/i;
function isAction(label, path = '') {
  if (/registration verification|license verification/i.test(label)) return false;
  return /\b(?:pedir|solicitar|agendar|reservar) (?:una )?citas?\b|consultar mi caso/i.test(label) ||
    action.test(label + ' ' + path) || appointmentAction.test(label) || scanAction.test(label) || trialAction.test(label);
}

function target(raw) {
  if (
    typeof raw !== 'string' ||
    (/^[a-z][a-z0-9+.-]*:/i.test(raw.trim()) &&
      !raw.trim().toLowerCase().startsWith('https://')) ||
    !raw.trim() ||
    raw.length > 1500
  )
    throw Error('URL');
  const url = validateUrl(
    /^https?:/i.test(raw.trim()) ? raw.trim() : 'https://' + raw.trim(),
  );
  if (url.search || !url.hostname.includes('.')) throw Error('URL');
  return url.href;
}
// Only derived flags leave the reader. DOM order is not visual placement.
// Infer a hypothesis from the page, never a measured query or conversion.
const shopControls = {
  addButton:/^(?:add to (?:cart|bag|basket)|in (?:de )?winkel(?:wagen|mandje|mand)|toevoegen aan winkelwagen|(?:añadir|agregar) al carrito)\b/i,
  buyButton:/^(?:buy now|nu kopen|koop nu|comprar ahora)\b/i,
  checkoutButton:/^(?:checkout|check out|proceed to checkout|afrekenen|naar de kassa|finalizar compra|ir a pagar)\b/i,
  orderButton:/^(?:place (?:your )?order|pay now|bestelling plaatsen|nu betalen|realizar pedido|pagar ahora)\b/i,
};
function shopControl(label) {
  return Object.keys(shopControls).find(key=>shopControls[key].test(label.trim()));
}
// Keep availability and price comparisons on the same set of non-placeholder options.
function* productOptions(select){
  const inactive=node=>node.attrs.some(x=>x.name==='disabled' ||
    (x.name==='aria-disabled' && x.value.toLowerCase()==='true'));
  for(const child of select.childNodes||[]){
    const group=child.tagName==='optgroup';
    const blocked=group && inactive(child);
    for(const item of group ? child.childNodes : [child]){
      if(item.tagName!=='option' || item.attrs.some(x=>x.name==='value' && !x.value.trim())) continue;
      yield {item,disabled:blocked || inactive(item)};
    }
  }
}
// Only store derived values. A range alone does not link a price to a variant.
function purchaseChoices(){
  let weights,grinds,unitPrices;
  const number=s=>Number(s.replace(',','.'));
  const currencies={'€':'EUR','£':'GBP'};
  function select(node){
    const sizes=new Set(),types=new Set(),priced=[];
    for(const {item,disabled} of productOptions(node)){
      if(disabled) continue;
      const text=anchor(item,{}).trim().toLowerCase()
        .replace(/([-–:]\s*)(\d{1,6}(?:[.,]\d{1,2})?)\s*([€£])$/,'$1$3$2');
      const match=/^(\d{1,5}(?:[.,]\d{1,3})?)\s*(kg|g|gram|grams|gramos)(?:\s*[-–:]\s*([€£])\s*(\d{1,6}(?:[.,]\d{1,2})?))?$/.exec(text);
      if(match && number(match[1])>0){
        const grams=Number((number(match[1])*(match[2]==='kg'?1000:1)).toFixed(3));
        sizes.add(grams);
        priced.push({grams,currency:currencies[match[3]],amount:match[4]});
      }
      if(/^(?:en grano|grano|molido|molienda|whole bean|ground|bonen|gemalen|espresso|filtermaling)\b/i.test(text)) types.add(text);
    }
    if(sizes.size>=2 && sizes.size<=20 && !weights){
      weights=[...sizes].sort((a,b)=>a-b);
      const currency=priced[0].currency;
      if(currency && priced.length===sizes.size && priced.every(x=>x.currency===currency))
        unitPrices={currency,perKg:priced.sort((a,b)=>a.grams-b.grams).map(x=>number(x.amount)*1000/x.grams)};
    }
    if(types.size>=2) grinds=Math.max(grinds||0,types.size);
  }
  function apply(s,text){
    if(s.model!=='shop') return;
    const shipping=/\b(?:envíos? (?:nacionales )?gratis|gratis verzending|free shipping)([^.!?;\d]{0,70}?)\b(superior a|más de|a partir de|desde|vanaf|boven|over|from|at least)\s*(?:([€£])\s*(\d{1,6}(?:[.,]\d{1,2})?)(?!\d|[.,]\d)|(\d{1,6}(?:[.,]\d{1,2})?)\s*([€£]))/i.exec(text);
    if(shipping && !/discount|korting|descuento|coupon|promo/i.test(shipping[1])){
      s.shipping={amount:number(shipping[4]||shipping[5]),currency:currencies[shipping[3]||shipping[6]],
        strict:/^(superior a|más de|boven|over)$/i.test(shipping[2]),
        peninsula:/península/i.test(shipping[1]),coffeeOnly:/compra de café/i.test(shipping[1])};
    }
    if(s.intent!=='product') return;
    if(weights) s.weights=weights;
    if(unitPrices) s.unitPrices=unitPrices;
    if(grinds) s.grinds=grinds;
    const range=/(?:precio habitual|prijs|price)\s*:?\s*([€£])\s*(\d{1,6}(?:[.,]\d{1,2})?)\s*[-–—]\s*\1\s*(\d{1,6}(?:[.,]\d{1,2})?)(?!\d|[.,]\d)/i.exec(text);
    if(range && number(range[2])<number(range[3]))
      s.displayRange={low:number(range[2]),high:number(range[3]),currency:currencies[range[1]]};
  }
  return {select,apply};
}
function strategySample() {
  const choices=purchaseChoices();
  let addButtons=0, quick=0, detail=false, grid=false;
  const products=new Set(), availability=new Set();
  let copy='', title='';
  const signals=new Set();
  function observe(node,a) {
    const tag=node.tagName;
    if(node.nodeName==='#text' && copy.length<32000)
      copy+=' '+node.value.slice(0,32000-copy.length);
    if(tag==='h1' && !title) title=anchor(node,a);
    if(tag==='select' && a.disabled===undefined && a['aria-disabled']!=='true') choices.select(node);
    const kind=a['data-section-type'];
    if(kind==='main-product' || (tag==='main' && /\btemplate-product\b/.test(a.class))) detail=true;
    if(kind==='collection-product-grid' || (tag==='main' && /\btemplate-collection\b/.test(a.class))) grid=true;
    if(tag==='a' && products.size<3 && /\/(?:products?|productos|producten)\/[^/?#]+/i.test(a.href))
      products.add(a.href.split(/[?#]/)[0]);
    const disabled=a.disabled!==undefined || a['aria-disabled']==='true';
    if(['button','select','input','a'].includes(tag)) {
      const hint=[a['aria-label'],a.name,a.title].filter(Boolean).join(' ');
      const size=/\b(size|maat|talla)\b/i.test(hint) && !/chart|guide|filter/i.test(hint);
      const color=/\b(colou?r|kleur|swatch)\b/i.test(hint);
      if(size) signals.add('sizeChoice');
      if(color) signals.add('colorChoice');
      if(size || color) {
        if(tag==='select') {
          for(const option of productOptions(node)) availability.add(disabled || option.disabled);
        } else if(tag==='button' || a.type==='radio') availability.add(disabled);
      }
    }
    if(tag==='form' && a.role!=='search') signals.add('form');
    if(!['a','button','input'].includes(tag) ||
      (tag==='a' && !a.href) || (tag==='input' && !/^(submit|button)$/i.test(a.type))) return;
    const label=tag==='input'?a.value||'':anchor(node,a);
    const control=shopControl(label);
    if(a.disabled!==undefined || a['aria-disabled']==='true'){
      if(control==='addButton' || control==='buyButton') signals.add('inactive');
      return;
    }
    if(/^(quick add|snel toevoegen|añadir rápido)\b/i.test(label)) quick++;
    if(/^(notify me|houd me op de hoogte|avísame)\b/i.test(label)) signals.add('notifyButton');
    if(control) signals.add(control);
    if(control==='addButton') addButtons++;
    if(trialAction.test(label)) signals.add('trialButton');
    if(/\bdemo\b/i.test(label)) signals.add('demoButton');
    if(/^tel:\+?\d/i.test(a.href)) signals.add('phone');
    if(/^https:\/\/(wa\.me|(?:api\.)?whatsapp\.com)\//i.test(a.href)) signals.add('whatsapp');
    if(/brief gratuito|gratis brief|free brief/i.test(label)) signals.add('briefOffer');
    if(/diagnóstico gratuito|gratis adviesgesprek|free consultation/i.test(label)) signals.add('offer');
    if(/offerte|presupuesto|estimate|quote/i.test(label)) signals.add('estimate');
  }
  function result() {
    const has=key=>signals.has(key);
    const page=(title+' '+copy).replace(/\s+/g,' ');
    if(/\b(?:we build (?:smart )?software|software development services|custom software development|hire (?:a |an )?(?:ux designer|software developer)|software op maat|(?:ux designer|software developer) inhuren)\b/i.test(page))signals.add('agencyOffer');
    const profile=(model,intent,primary,secondary=null)=>({model,intent,primary,secondary,evidence:[...signals]});
    if(/\b(software|saas|analytics|dashboard|platform|plataforma)\b/i.test(page)) signals.add('software');
    if(/\b(consultor(?:a|ía)?|consultant|consultancy|adviesbureau|adviseur|consulting)\b/i.test(page)) signals.add('expert');
    if(/\b(roofing|roof repair|roofers?|dakdekker|dakreparatie|reparación de tejados|plumber|loodgieter|fontanero|locksmith|slotenmaker|cerrajero)\b/i.test(page)) signals.add('trade');
    const emergency=/\b(emergency|spoed(?:dienst|hulp|reparatie)?|urgencias?|emergencias?|nooddienst)\b/i;
    const positive=text=>text.replace(/\b(?:no|geen|sin|non)[ -]+(?:24\/7 )?(?:emergency|spoed\w*|urgencias?|emergencias?|nooddienst)\b/gi,'');
    const opening=positive(page.slice(0,600));
    const urgentTitle=emergency.test(positive(title));
    const contactTitle=/\b(contact(?:o|eer)?|contáctanos|get in touch)\b/i.test(title);
    const roundClock=/\b(?:24\/7|24 horas|24 uur|24 hours?)\b/i.test(opening);
    if(urgentTitle) signals.add('urgentHeading');
    else if(emergency.test(opening) && roundClock) signals.add('urgentOpening');
    else if(emergency.test(positive(page))) signals.add('urgency');
    if(has('form') && /free (estimate|quote)|gratis offerte|presupuesto gratis/i.test(page)) signals.add('estimate');
    const price=/(?:[€£$]\s*\d|\d\s*(?:[€£$]|EUR\b|USD\b|GBP\b))/i.test(page);
    const stock=/\b(in stock|out of stock|op voorraad|uitverkocht|en stock|agotado)\b/i.test(page);
    const basket=/^(?:(?:your|my|shopping|mi|tu|jouw|mijn) )?(?:cart|basket|winkelwagen|winkelmandje|carrito)\b/i.test(title);
    const payment=/^(?:checkout|check out|afrekenen|finalizar compra|pago)\b/i.test(title);
    const collection=!detail && (grid || products.size>1) && (quick>1 || products.size>1);
    const product=price && (collection || stock || has('addButton') || has('buyButton') || has('inactive'));
    const shop=(payment && has('orderButton')) || (basket && has('checkoutButton')) || product;
    const trial=has('software') && has('trialButton');
    const local=has('trade') && (has('phone') || has('estimate'));
    const offer=has('briefOffer')?'brief':has('offer')?'request':null;
    const expert=has('expert') && (offer || has('whatsapp'));
    if([trial,local,expert,shop].filter(Boolean).length>1) return profile('unknown','unknown',null);
    if(shop) {
      if(payment && has('orderButton')) return profile('shop','payment','purchase');
      if(basket && has('checkoutButton')) return profile('shop','basket','beginCheckout');
      signals.add('price');
      if(stock) signals.add('stock');
      if(quick) signals.add('quick');
      if(collection || (addButtons>1 && !detail && !grid && !has('sizeChoice') && !has('colorChoice'))) {
        if(collection) signals.add('cards');
        if(addButtons>1 || quick>1) signals.add('multiple');
        return profile('shop','catalog','choose');
      }
      if(availability.size===2) signals.add('mixedOptions');
      if(/free shipping|gratis verzending|envío gratis/i.test(page)) signals.add('freeShipping');
      else if(/shipping costs?|verzendkosten|gastos de envío/i.test(page)) signals.add('shippingCosts');
      if(/final sale|cannot be returned|niet retourneerbaar|no se admiten devoluciones/i.test(page)) signals.add('restrictedReturns');
      if(/\d\s*%\s*(?:off|korting|de descuento)|-\d+\s*%/i.test(page)) signals.add('discount');
      if(has('addButton')) return profile('shop','product','addCart');
      if(has('buyButton')) return profile('shop','product','beginCheckout');
      if(has('notifyButton') && /out of stock|sold out|uitverkocht|agotado/i.test(page))
        return profile('shop','product','notify');
      return {...profile('shop','product',null),check:'checkButton'};
    }
    if(local) {
      if(has('phone') && (urgentTitle || (!contactTitle && has('urgentOpening'))))
        return profile('local','urgent','call',has('estimate')?'quote':null);
      if(contactTitle && has('phone') && has('estimate') && (has('urgency') || has('urgentOpening'))) {
        signals.add('contactHeading');
        return {...profile('local','mixed',null),routes:['call','quote']};
      }
      return profile('local','compare',has('estimate')?'quote':'call',has('estimate') && has('phone')?'call':null);
    }
    if(trial) return profile('saas','trial','activation',has('demoButton')?'demo':null);
    if(expert) return profile('consulting','compare',offer || 'chat',offer && has('whatsapp')?'chat':null);
    if(/^(how to |what is |hoe |wat is |¿?(cómo |qué es ))/i.test(title)){
      signals.add('question');
      return profile('unknown','learn','read');
    }
    return profile('unknown','unknown',null);
  }
  return {observe,result,applyChoices:s=>choices.apply(s,copy.replace(/\s+/g," "))};
}

function landingSample(){
  const strategy=strategySample();
  const flags={benefit:false,authority:false,terms:false,proof:false,outcome:false,actions:0};
  let opening=650;
  function observe(node,a){
    strategy.observe(node,a);
    const t=node.tagName;
    if(a.disabled===undefined && a['aria-disabled']!=='true' && ((t==='a' && a.href) || t==='button' || (t==='input' && /^(submit|button)$/i.test(a.type)))){
      const label=t==='input' ? a.value||'' : anchor(node,a);
      if(shopControl(label) || isAction(label) || /send|submit|verstuur|verzend|enviar|aanvragen|solicitar|plan een|start gratis/i.test(label) ||
        (t==='input' && a.type.toLowerCase()==='submit') || (t==='button' && a.type==='submit') ||
        (t==='a' && /^(tel:|mailto:)/i.test(a.href))) flags.actions++;
    }
    if(node.nodeName!=='#text')return;
    const text=node.value.replace(/\s+/g,' ').trim();
    if(!text)return;
    if(!flags.actions){
      if(opening>0)flags.benefit ||= /\b(save|reduce|improve|increase|avoid|get|bespaar|verminder|verbeter|verhoog|voorkom|krijg|ahorra|reduce|mejora|aumenta|evita|consigue)\b/i.test(text.slice(0,opening));
      flags.terms ||= /\b(costs?|fees?|pricing|prices?|privacy|cancel\w*|no obligation|free|kosten|prijzen?|prijs|vrijblijvend|gratis|opzeggen|precios?|tarifas?|privacidad|sin compromiso)\b/i.test(text);
      opening=Math.max(0,opening-text.length);
    }
    flags.authority ||= /\b(certified|accredited|licensed|registered|gecertificeerd\w*|erkend\w*|kvk|certificad[oa]s?|acreditad[oa]s?)\b/i.test(text);
    flags.proof ||= /\b(trusted by \d[\d.,]*\+? (?:websites|customers|organizations|teams)|\d[\d.,]*\+? (?:paying customers|betalende klanten|clientes de pago)|reviews?|testimonials?|case stud(?:y|ies)|klantervaringen|klantverhalen|ervaringen|reseñas|opiniones|testimonios|casos de éxito)\b/i.test(text);
    flags.outcome ||= /\b(you(?: will|’ll|'ll) receive|confirmation|next steps?|bevestiging|je ontvangt|u ontvangt|vervolgstap|recibirás|confirmación|siguientes pasos)\b/i.test(text);
  }
  return {observe,flags,strategy};
}
// Retain only numeric offer bounds and currency, never raw schema or product names.
function offerBounds(offers) {
  const rows=Array.isArray(offers)?offers:[offers];
  if(!rows.length || rows.length>100) return;
  let low=Infinity, high=0, currency;
  for(const row of rows){
    if(!row || typeof row!=='object') return;
    const a=row.lowPrice ?? row.lowprice ?? row.price;
    const b=row.highPrice ?? row.highprice ?? row.price;
    const amount=x=>x?.sales?.value ?? x;
    const unit=x=>x?.sales?.currency ?? row.priceCurrency;
    const valid=x=>['number','string'].includes(typeof x) && /^\d{1,12}(?:\.\d{1,6})?$/.test(String(x));
    if(!valid(amount(a)) || !valid(amount(b)) || +amount(a)>+amount(b)) return;
    currency ??= unit(a);
    if(typeof currency!=='string' || !/^[A-Z]{3}$/.test(currency) ||
      unit(a)!==currency || unit(b)!==currency) return;
    low=Math.min(low,+amount(a));
    high=Math.max(high,+amount(b));
  }
  return {low,high,currency};
}
function shopMetadata(){
  let budget=500000, count=0, pricing, list=false, productList=false, variants=false, tiles=0, grid=false;
  const typed=(obj,name)=>[obj?.['@type']].flat().some(t=>t===name || t==='https://schema.org/'+name);
  function schema(raw){
    if(!raw || raw.length>budget) return;
    budget-=raw.length;
    let root;
    try { root=JSON.parse(raw); } catch { return; }
    for(const item of [root].flat().slice(0,100)){
      const nodes=Array.isArray(item?.['@graph'])?item['@graph'].slice(0,100):[item];
      for(const node of nodes){
        if(typed(node,'Product') || typed(node,'ProductGroup')){
          count++;
          if(count===1) pricing=offerBounds(node.offers);
          variants ||= typed(node,'ProductGroup') || !!node.hasVariant;
        }
        if(typed(node,'ItemList') && Array.isArray(node.itemListElement) && node.itemListElement.length>1){
          list=true;
          productList ||= node.itemListElement.slice(0,2).every(x=>typed(x?.item??x,'Product'));
        }
      }
    }
  }
  function component(tag){
    if(!tag?.includes('-')) return;
    if(/(?:^|-)product-(tile|card)$/.test(tag)) tiles++;
    if(/(?:^|-)product-(grid|list)$/.test(tag)) grid=true;
    if(/(?:^|-)variant-(selector|picker|radios)$/.test(tag)) variants=true;
  }
  function apply(s){
    if(!['unknown','shop'].includes(s.model) || ['basket','payment'].includes(s.intent)) return;
    const catalog=productList || (tiles>=2 && (list || grid)) || (list && count>1);
    const product=count===1 && !catalog;
    if(!catalog && !product && !variants) return;
    const add=k=>{if(!s.evidence.includes(k)) s.evidence.push(k);};
    if(list) add('itemList');
    if(tiles>=2) add('cards');
    if(variants) add('variants');
    if(catalog){
      Object.assign(s,{model:'shop',intent:'catalog',primary:'choose',secondary:null});
      delete s.check;
    } else if(product){
      add('productSchema');
      if(pricing) s.pricing=pricing;
      const primary=s.evidence.includes('addButton')?'addCart':s.evidence.includes('buyButton')?'beginCheckout':
        s.primary==='notify'?'notify':null;
      Object.assign(s,{model:'shop',intent:'product',primary,secondary:null});
      if(!primary) s.check='checkButton';
    }
  }
  return {schema,component,apply};
}
function inspect({ html, final_url, truncated }) {
  const metadata=shopMetadata();
  const url = new URL(final_url);
  url.search = url.hash = '';
  const p = {
    url: url.href,
    partial: !!truncated,
    h1: 0,
    viewport: false,
    forms: [],
    requiredTypes: [],
    buttons: 0,
    tel: 0,
    email: 0,
    chat: 0,
    actions: [],
    discovery: new Map(),
    linkLabels: new Map(),
    linkRegions: new Map(),
    excludedForms:new Set(),
    tags: [],
    trust: false,
    consent: false,
    nav: 0,
  };
  const signals = new Set();
  let base = url,
    seenBase = false;
  const bodySample=landingSample(),mainSample=landingSample();
  let hasMain=false;
  const stack = [[parse(html), -1, '', false, false]];
  while (stack.length) {
    const [node, parentForm, parentRegion, skip, inMain, inProduct] = stack.pop();
    const a = Object.fromEntries(
      (node.attrs || []).map((x) => [x.name, x.value]),
    );
    const t = node.tagName;
    const region = ['header','nav','main','footer','aside'].includes(t) ? t : parentRegion;
    let form = parentForm;
    if (t === 'base' && !seenBase && a.href) {
      seenBase = true;
      try {
        base = new URL(a.href, url);
      } catch {}
    }
    if (t === 'script') {
      if(/^application\/ld\+json\b/i.test(a.type)){
        metadata.schema(node.childNodes[0]?.value);
        continue;
      }
      const s = (a.src || '') + ' ' + (node.childNodes[0]?.value || '');
      if (/\bG-[A-Z0-9]{6,}\b/.test(s)) signals.add('GA4');
      if (/GTM-[A-Z0-9]+/.test(s)) signals.add('GTM');
      if (/clarity\.ms\/tag/i.test(s)) signals.add('Clarity');
      if (/tawk\.to|crisp\.chat|intercom\.io/i.test(s)) p.chat++;
      if (/cookiebot|cookieyes|onetrust|consent[. (]/i.test(s))
        p.consent = true;
      continue;
    }
    if (
      ['style', 'template', 'noscript', 'svg'].includes(t) ||
      a.hidden !== undefined
    )
      continue;
    if (
      t === 'meta' &&
      a.name?.toLowerCase() === 'viewport' &&
      /width\s*=\s*device-width/i.test(a.content)
    )
      p.viewport = true;
    const related=/\b(?:recommendations-carousel|product-recommendations|related-products|upsells|cross-sells)\b/i.test(
      [t,a.class,a.id,a['data-section-type']].join(' '));
    const inDetail=inProduct || a['data-section-type']==='main-product';
    const ignore=skip || related || (t==='aside' && !inDetail) || ['head','footer','nav','textarea'].includes(t) ||
      a['aria-hidden']==='true' || a.inert!==undefined || /(?:display:\s*none|visibility:\s*hidden)/i.test(a.style||'');
    const main=inMain || t==='main' || a.role==='main';
    if(!ignore){
      metadata.component(t);
      if(main)hasMain=true;
      (main?mainSample:bodySample).observe(node,a);
    }
    if (!ignore && t==='h1' && !headings.has(p))headings.set(p,anchor(node,a));
    if (t === 'h1') p.h1++;
    if (t === 'nav') p.nav++;
    if (t === 'form') {
      p.requiredTypes.push([]);
      form = p.forms.push(0) - 1;
      if (/search|zoek|buscar|login|newsletter/i.test([a.role,a.id,a.action,a.name].join(' '))) p.excludedForms.add(form);
    }
    if(form>=0 && t==='input' && /^(search|password)$/i.test(a.type))p.excludedForms.add(form);
    if (
      form >= 0 &&
      ['input', 'select', 'textarea'].includes(t) &&
      a.required !== undefined &&
      a.disabled === undefined &&
      !/^(hidden|button|submit|reset|image)$/i.test(a.type)
    )
    {
      p.forms[form]++;
      const kind = t === 'input' ? (a.type || 'text').toLowerCase() : t;
      if (p.requiredTypes[form].length < 20)
        p.requiredTypes[form].push(/^(text|email|tel|number|date|select|textarea|checkbox|radio|file|password|url|search)$/.test(kind) ? kind : 'input');
    }
    if (t === 'button' || (t === 'input' && /^(submit|button)$/i.test(a.type)))
      p.buttons++;
    if (
      /\d[\d.,]*\+? (?:paying customers|betalende klanten|clientes de pago)|reviews?|testimonials?|ervaringen|opiniones|reseñas|garantie|warranty|garantía/i.test(
        node.value || '',
      )
    )
      p.trust = true;
    if (/cookies?|consentimiento/i.test(node.value || '')) p.consent = true;
    if (t === 'a' && a.href) {
      if (/^tel:/i.test(a.href)) p.tel++;
      else if (/^mailto:/i.test(a.href)) p.email++;
      else if (/wa\.me\/|whatsapp\.com\//i.test(a.href)) p.chat++;
      else if (p.discovery.size < 250) {
        const label = anchor(node,a);
        try {
          const link = new URL(a.href, base);
          if (
            link.protocol === 'https:' &&
            !link.username &&
            !link.password &&
            !link.search &&
            !link.port && link.href.length <= 600 &&
            !/\.(pdf|png|jpe?g|webp|svg|zip|xlsx?|docx?|mp4|css|js)$/i.test(link.pathname) &&
            !/(logout|delete|remove|unsubscribe|signout|log-out|wp-admin|wp-login|login|cart|reset|confirm|activate|token|\/api\/)/i.test(decodeURIComponent(link.pathname))
          ) {
            link.hash = '';
            const text = label + ' ' + link.pathname;
            const provider=scheduler(link);
            const booking=appointmentAction.test(label)||!!(provider&&/\b(?:choose|select|find|pick|book|schedule|reserve|plan|kies|boek|reserva|elige|agenda)\b/i.test(label));
            const active = link.href!==url.href &&
              (booking||isAction(label,link.origin===url.origin ? link.pathname : '')) && !/(^|\.)(facebook|instagram|linkedin|twitter|youtube|x)\.com$/i.test(link.hostname);
            if (link.origin === url.origin && link.href !== url.href) {
              const priority = active ? 3 : /service|product|dienst|producto|invest|fund|account|plan|tarief|fees/i.test(text) ? 2 : 1;
              p.discovery.set(link.href, Math.max(priority,p.discovery.get(link.href)||0));
              if(!p.linkLabels.has(link.href) || (region==='main' && p.linkRegions.get(link.href)!=='main') ||
                 (!p.linkLabels.get(link.href) && label)){
                p.linkLabels.set(link.href,label);
                p.linkRegions.set(link.href,region);
              }
            }
            if (active && p.actions.length < 40 && !p.actions.some((x) => x.href === link.href && (!booking || (x.booking && x.label===label && x.region===region))))
              p.actions.push({
                label, region,
                ...(booking?{booking:true,...(provider?{provider}:{})}:{}),
                ...(scanAction.test(label) ? {scan:true} : {}),
                href: link.href,
                internal: link.origin === url.origin,
              });
          }
        } catch {}
      }
    }
    for (let i = (node.childNodes?.length || 0) - 1; i >= 0; i--)
      stack.push([node.childNodes[i], form, region, ignore || t==='select', main, inDetail]);
  }
  p.strategy=(hasMain?mainSample:bodySample).strategy.result();
  metadata.apply(p.strategy);
  (hasMain?mainSample:bodySample).strategy.applyChoices(p.strategy);
  if(!p.partial && p.actions.some(a=>a.booking)){
    const s=p.strategy;
    s.evidence.push('bookingLink');
    if(s.model==='unknown'&&s.evidence.includes('agencyOffer'))s.model='agency';
    const prominent=p.actions.some(a=>a.booking&&!['nav','footer','header','aside'].includes(a.region));
    if(!s.primary&&!s.check&&prominent&&['agency','unknown'].includes(s.model)){
      s.primary='appointment';
      s.intent='schedule';
    }
  }
  p.landing=(hasMain?mainSample:bodySample).flags;
  p.linksLimited=p.discovery.size>=250;
  p.tags = [...signals];
  return p;
}
async function audit(raw, read = fetchPublicGrowthHtml, limit = 4, scope = '', render) {
  if (typeof scope !== 'string' || !/^(?:[a-z]{2}|-)?$/.test(scope)) throw Error('LANGUAGE_SCOPE');
  function matches(url) {
    if (!scope) return true;
    const dir = new URL(url).pathname.split('/')[1].toLowerCase();
    return (/^([a-z]{2})(?:-[a-z]{2})?$/.exec(dir)?.[1] || '-') === scope;
  }
  if (![4, 10, 20, 30].includes(limit)) throw Error('URL_LIMIT');
  const start = target(raw);
  const deadline = Date.now() + 40000;
  const get = async url => inspect(await read(url, {limit:1500000, timeout:4500, redirects:3}));
  if (!matches(start)) throw Error('LANGUAGE_SCOPE');
  const first = await get(start);
  if (!matches(first.url)) throw Error('LANGUAGE_SCOPE');
  // One verified browser read at most, only for the selected starting document.
  const s=first.strategy;
  const renderer=render ?? (read===fetchPublicGrowthHtml ? require('./growth-safe-browser-renderer.cjs').renderPublicGrowthPage : null);
  const bookingTargets=[...new Set(first.actions.filter(a=>a.booking).map(a=>a.href))];
  if(bookingTargets.length)first.placement=null;
  const verifyProduct=!s.primary && (s.check==='checkButton'||s.evidence.includes('variants'));
  if(renderer && first.url===start && (bookingTargets.length||verifyProduct)){
    let verified=false;
    try {
      const result=await renderer(start,{verifyDocument:true,timeoutMs:7000,...(bookingTargets.length?{bookingTargets}:{})});
      if(result?.status==='BROWSER_RENDERED_SAME_ORIGIN' && result.live?.final_url===start){
        if(bookingTargets.length&&result.live.placement)first.placement=result.live.placement;
        const rendered=verifyProduct?inspect(result.live).strategy:null;
        if(rendered?.intent==='product' && rendered.primary){
          s.model='shop';
          s.intent='product';
          s.primary=rendered.primary;
          delete s.check;
          s.evidence=[...new Set([...s.evidence,...rendered.evidence])];
          verified=true;
        }
      }
    } catch { /* Keep static findings if the browser is unavailable. */ }
    if(verifyProduct)s.evidence.push(verified?'renderedAction':'renderUnconfirmed');
  }
  const origin = new URL(first.url).origin;
  const aliases=[[start,first.url]];
  const pages = [], failed = [], queue = new Map(), seen = new Set([start, first.url]);
  function include(page) {
    const links = page.discovery;
    delete page.discovery;
    pages.push(page);
    seen.add(page.url);
    queue.delete(page.url);
    for (const [href, priority] of links) {
      if (!matches(href) || seen.has(href) || queue.size >= 1000) continue;
      queue.set(href, Math.max(priority, queue.get(href) || 0));
    }
  }
  // Only prioritise links already allowed by static discovery.
  const views=Object.values(first.placement||{}).filter(view=>Array.isArray(view?.routes));
  for(const view of views)for(const {href} of view.routes){
    if(first.discovery.has(href))first.discovery.set(href,4);
  }
  include(first);
  let attempts = 1;
  while (queue.size && attempts < limit && Date.now() < deadline) {
    const batch = [...queue].sort((a,b)=>b[1]-a[1]).slice(0,Math.min(3,limit-attempts));
    for (const [url] of batch) { queue.delete(url); seen.add(url); }
    attempts += batch.length;
    const results = await Promise.allSettled(batch.map(async ([url])=>get(target(url))));
    results.forEach((r,i)=>{
      if (r.status==='rejected' || new URL(r.value.url).origin!==origin) {
        failed.push({url:batch[i][0],status:require('./cro-paths.cjs').failureStatus(r.reason?.code)});
      } else {
        if (!matches(r.value.url)) {
          failed.push({url:batch[i][0],status:'LANGUAGE_SCOPE'});
          return;
        }
        aliases.push([batch[i][0],r.value.url]);
        if(!pages.some(p=>p.url===r.value.url)) include(r.value);
      }
    });
  }
  const resolved=new Map(aliases);
  const words=text=>(text||'').toLowerCase().match(/\p{L}{4,}/gu)||[];
  for(const view of views){
    view.routes=view.routes.map(({label,href,kind,revealed})=>{
      if(['list','button'].includes(kind)&&Array.isArray(revealed)){
        const safe=revealed.filter(v=>typeof v==='string'&&v.length<=64&&v.trim()&&!/@|https?:|\d[\d ().+-]{5,}\d/i.test(v)).slice(0,3);
        if(safe.length)return {label,kind,revealed:safe};
      }
      const index=pages.findIndex(page=>page.url===resolved.get(href));
      if(index<=0)return {label,kind:kind||'unchecked'};
      const dest=pages[index];
      const title=words(headings.get(dest));
      const overlap=words(label).find(word=>title.includes(word));
      const booking=dest.actions.find(a=>a.booking)?.label;
      return {label,page:index+1,...(overlap?{overlap}:{}),...(booking?{booking}:{})};
    });
  }
  return attachPaths({start,at:new Date().toISOString(),pages,failed,limit,attempts,remaining:queue.size,aliases});
}
function register(app, key, read) {
  const guard = (req, res, next) => {
    res.set({
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy':
        "default-src 'none'; script-src 'unsafe-inline' 'self'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
    });
    if (!ownerSessionValid(req, key)) return res.sendStatus(404);
    next();
  };
  require('./cro-copy.cjs').registerCopy(app,guard,read||fetchPublicGrowthHtml,target);
  app.get('/owner/cro-closer.js',guard,(_req,res)=>res.sendFile(__dirname+'/cro-closer.js',{cacheControl:false}));
  require('./cro-workspace.cjs').register(app,guard);
  let busy = false;
  const running=require('./cro-discovery.cjs').registerJobs(app,{guard,read,inspect,target,busy:()=>busy});
  app.post(
    '/api/owner/cro',
    guard,
    require('express').json({ limit: '4kb' }),
    async (req, res) => {
      if (
        !req.is('application/json') ||
        req.get('sec-fetch-site') === 'cross-site'
      )
        return res.sendStatus(403);
      if (busy || running()) return res.sendStatus(429);
      busy = true;
      try {
        res.json(await audit(req.body?.url, read, req.body?.limit,req.body?.scope));
      } catch (e) {
        res
          .status(422)
          .json({
            error: e.message==='LANGUAGE_SCOPE'
              ? 'The starting URL does not match the language folder. Change the URL or use Sitemap and internal links.'
              : /^HTTP_\d{3}$/.test(e.code)
              ? e.code
              : 'Check public HTTPS URL without query parameters or site availability.',
          });
      } finally {
        busy = false;
      }
    },
  );
}
module.exports = { audit, register };
