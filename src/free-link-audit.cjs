'use strict';
// Free internal link audit (owner 2026-12-03: "de gratis openbare linkaudit als ingang, met een landingspagina per taal").
// Public, read-only: up to 5 public pages of a WordPress site, which pages link to the chosen page, which pages it links
// to, and where a link fits naturally in an existing paragraph (incoming and outgoing). No WordPress login, nothing is
// changed. One free audit per person per week (FREE_LINK_AUDIT_PER_WEEK), the owner is exempt. Failed runs are given back.
const {auditCustomerLinks}=require('./growth-wordpress-client-link-audit.cjs');
const weeklyLimit=require('./free-weekly-limit.cjs');
const {ownerSessionValid}=require('./owner-session.cjs');
const {CHAT_TAG}=require('./public-chat.cjs');

const ROOT='/free-link-audit',API='/api/free-link-audit',BASE='https://app.contentscale.site';
const LANGS=['en','nl','es'];
const GIGS={audit:'https://www.fiverr.com/ottmar/audit-your-wordpress-internal-links-and-create-an-internal-linking-plan',
 place:'https://www.fiverr.com/ottmar/add-approved-internal-links-to-your-wordpress-website'};
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);

const TEXT={
 en:{title:'Free Internal Link Audit for WordPress | ContentScale',
  description:'Check up to 5 public pages of your WordPress site: which pages link to your important page, which pages it links to, and where a new internal link fits naturally. Free, no login.',
  h1:'Free internal link audit for WordPress',
  lead:'Choose your most important page. We read up to 5 public pages of your WordPress site and show which pages already link to it, which pages it links to, and where a new internal link fits naturally in a paragraph you already have.',
  site:'Your WordPress website',page:'Your most important page (optional, otherwise the home page)',run:'Run the free link audit',
  note:'Read-only. No WordPress login is needed and nothing on your site is changed. One free audit per week.',
  how:'How it works',steps:[['Public pages only','We read published pages through the public WordPress REST API, like a visitor would.'],['Links that already exist','For every checked page you see its internal links, in and out.'],['Proposals in your own text','A proposal is only made when the anchor text already appears once in an existing paragraph. We never write new sentences into your page.']],
  more:'Need more than 5 pages, or want the links placed?',
  moreAudit:'Full audit and internal linking plan (up to 30 pages)',morePlace:'Approved internal links placed on your WordPress site',
  moreText:'Links are only placed after you approve them. Before each change the page is backed up, afterwards the public page is checked, and every link can be restored.',
  faqH:'Questions',
  faq:[['Do you need my WordPress password?','No. The free audit only reads public pages. If you later want links placed, the ContentScale Connect plugin connects your site with a one-time pairing code; nobody has to share a password.'],
   ['Will my site change?','No. The audit only reads. Nothing is written to your site.'],
   ['Why did I get no proposals?','A proposal is only made where the words for a link already exist in one of your paragraphs. If they do not, a link would need new text, and that is a decision for you or your editor.'],
   ['Does it work for sites that are not WordPress?','Not yet. The audit needs the public WordPress REST API to find your pages.'],
   ['What is checked for outgoing links?','From your chosen page we look for words that match other pages of your site, so the page can pass visitors and relevance on.']],
  working:'Reading public pages…',checked:'Pages checked',incoming:'Links to this page from the checked pages',outgoingL:'Internal links on this page',
  proposalsIn:'Proposed links to your page',proposalsOut:'Proposed links from your page',none:'none',noProposals:'No proposal where the anchor text appears naturally.',
  from:'From',to:'To',anchor:'Anchor text',unavailable:'could not be checked',
  errors:{INPUT:'Enter a public https address. The page must be on the same website.',NOT_WORDPRESS:'This site does not show its pages through the public WordPress REST API, so it cannot be audited here.',
   FAILED:'The audit could not be completed right now. Nothing was counted; please try again later.'}},
 nl:{title:'Gratis interne linkaudit voor WordPress | ContentScale',
  description:'Controleer tot 5 openbare pagina\'s van je WordPress-site: welke pagina\'s naar je belangrijke pagina linken, waar die naartoe linkt en waar een nieuwe interne link natuurlijk past. Gratis, zonder inloggen.',
  h1:'Gratis interne linkaudit voor WordPress',
  lead:'Kies je belangrijkste pagina. We lezen tot 5 openbare pagina\'s van je WordPress-site en laten zien welke pagina\'s er al naar linken, naar welke pagina\'s hij zelf linkt en waar een nieuwe interne link natuurlijk past in een alinea die je al hebt.',
  site:'Je WordPress-website',page:'Je belangrijkste pagina (optioneel, anders de homepage)',run:'Start de gratis linkaudit',
  note:'Alleen lezen. Je hoeft niet in te loggen in WordPress en er verandert niets op je site. Eén gratis audit per week.',
  how:'Zo werkt het',steps:[['Alleen openbare pagina\'s','We lezen gepubliceerde pagina\'s via de openbare WordPress REST API, zoals een bezoeker.'],['Links die er al zijn','Per gecontroleerde pagina zie je de interne links, inkomend en uitgaand.'],['Voorstellen in je eigen tekst','Er komt alleen een voorstel als de ankertekst al één keer in een bestaande alinea staat. We schrijven nooit nieuwe zinnen in je pagina.']],
  more:'Meer dan 5 pagina\'s nodig, of wil je dat de links geplaatst worden?',
  moreAudit:'Volledige audit en interne-linkplan (tot 30 pagina\'s)',morePlace:'Goedgekeurde interne links op je WordPress-site geplaatst',
  moreText:'Links worden pas geplaatst nadat jij ze hebt goedgekeurd. Voor elke wijziging wordt de pagina bewaard, daarna wordt de openbare pagina gecontroleerd, en elke link kan worden hersteld.',
  faqH:'Vragen',
  faq:[['Heb je mijn WordPress-wachtwoord nodig?','Nee. De gratis audit leest alleen openbare pagina\'s. Wil je later links laten plaatsen, dan koppelt de plugin ContentScale Connect je site met een eenmalige koppelcode; niemand hoeft een wachtwoord te delen.'],
   ['Verandert er iets op mijn site?','Nee. De audit leest alleen. Er wordt niets naar je site geschreven.'],
   ['Waarom kreeg ik geen voorstellen?','Er komt alleen een voorstel waar de woorden voor een link al in een van je alinea\'s staan. Is dat niet zo, dan vraagt een link om nieuwe tekst, en dat beslis jij of je redacteur.'],
   ['Werkt het ook voor sites die geen WordPress zijn?','Nog niet. De audit heeft de openbare WordPress REST API nodig om je pagina\'s te vinden.'],
   ['Wat wordt er gecontroleerd voor uitgaande links?','Vanaf je gekozen pagina zoeken we woorden die passen bij andere pagina\'s van je site, zodat de pagina bezoekers en relevantie kan doorgeven.']],
  working:'Openbare pagina\'s lezen…',checked:'Gecontroleerde pagina\'s',incoming:'Links naar deze pagina vanaf de gecontroleerde pagina\'s',outgoingL:'Interne links op deze pagina',
  proposalsIn:'Voorgestelde links naar je pagina',proposalsOut:'Voorgestelde links vanaf je pagina',none:'geen',noProposals:'Geen voorstel waarbij de ankertekst natuurlijk in de tekst staat.',
  from:'Van',to:'Naar',anchor:'Ankertekst',unavailable:'kon niet worden gecontroleerd',
  errors:{INPUT:'Vul een openbaar https-adres in. De pagina moet op dezelfde website staan.',NOT_WORDPRESS:'Deze site toont zijn pagina\'s niet via de openbare WordPress REST API en kan hier dus niet worden gecontroleerd.',
   FAILED:'De audit kon nu niet worden afgerond. Er is niets meegeteld; probeer het later opnieuw.'}},
 es:{title:'Auditoría gratuita de enlaces internos para WordPress | ContentScale',
  description:'Revisa hasta 5 páginas públicas de tu sitio WordPress: qué páginas enlazan a tu página importante, a dónde enlaza ella y dónde encaja de forma natural un nuevo enlace interno. Gratis, sin iniciar sesión.',
  h1:'Auditoría gratuita de enlaces internos para WordPress',
  lead:'Elige tu página más importante. Leemos hasta 5 páginas públicas de tu sitio WordPress y te mostramos qué páginas ya enlazan a ella, a qué páginas enlaza y dónde encaja de forma natural un nuevo enlace interno en un párrafo que ya tienes.',
  site:'Tu sitio web WordPress',page:'Tu página más importante (opcional; si no, la página de inicio)',run:'Hacer la auditoría gratuita',
  note:'Solo lectura. No necesitas iniciar sesión en WordPress y no se cambia nada en tu sitio. Una auditoría gratuita por semana.',
  how:'Cómo funciona',steps:[['Solo páginas públicas','Leemos las páginas publicadas a través de la API REST pública de WordPress, como lo haría un visitante.'],['Los enlaces que ya existen','Para cada página revisada ves sus enlaces internos, entrantes y salientes.'],['Propuestas en tu propio texto','Solo hay propuesta cuando el texto de anclaje ya aparece una vez en un párrafo existente. Nunca escribimos frases nuevas en tu página.']],
  more:'¿Necesitas más de 5 páginas o quieres que coloquemos los enlaces?',
  moreAudit:'Auditoría completa y plan de enlazado interno (hasta 30 páginas)',morePlace:'Enlaces internos aprobados colocados en tu sitio WordPress',
  moreText:'Los enlaces solo se colocan después de que los apruebes. Antes de cada cambio se guarda una copia de la página, después se comprueba la página pública y cada enlace se puede restaurar.',
  faqH:'Preguntas',
  faq:[['¿Necesitáis mi contraseña de WordPress?','No. La auditoría gratuita solo lee páginas públicas. Si más adelante quieres que coloquemos enlaces, el plugin ContentScale Connect conecta tu sitio con un código de vinculación de un solo uso; nadie tiene que compartir una contraseña.'],
   ['¿Cambiará algo en mi sitio?','No. La auditoría solo lee. No se escribe nada en tu sitio.'],
   ['¿Por qué no recibí propuestas?','Solo hay propuesta donde las palabras para un enlace ya están en uno de tus párrafos. Si no es así, el enlace necesitaría texto nuevo, y eso lo decides tú o tu editor.'],
   ['¿Funciona con sitios que no son WordPress?','Todavía no. La auditoría necesita la API REST pública de WordPress para encontrar tus páginas.'],
   ['¿Qué se revisa en los enlaces salientes?','Desde la página elegida buscamos palabras que coincidan con otras páginas de tu sitio, para que la página pueda transmitir visitas y relevancia.']],
  working:'Leyendo páginas públicas…',checked:'Páginas revisadas',incoming:'Enlaces a esta página desde las páginas revisadas',outgoingL:'Enlaces internos en esta página',
  proposalsIn:'Enlaces propuestos hacia tu página',proposalsOut:'Enlaces propuestos desde tu página',none:'ninguno',noProposals:'No hay propuestas en las que el texto de anclaje aparezca de forma natural.',
  from:'Desde',to:'Hacia',anchor:'Texto de anclaje',unavailable:'no se pudo revisar',
  errors:{INPUT:'Introduce una dirección https pública. La página debe estar en el mismo sitio web.',NOT_WORDPRESS:'Este sitio no muestra sus páginas a través de la API REST pública de WordPress, así que no se puede revisar aquí.',
   FAILED:'No se pudo completar la auditoría ahora. No se ha contado nada; inténtalo más tarde.'}}
};
const langUrl=lang=>BASE+ROOT+(lang==='en'?'':'?lang='+lang);

function page(lang){
 const t=TEXT[lang];
 const faqLd={'@context':'https://schema.org','@type':'FAQPage',mainEntity:t.faq.map(([q,a])=>({'@type':'Question',name:q,acceptedAnswer:{'@type':'Answer',text:a}}))};
 const strings={working:t.working,checked:t.checked,incoming:t.incoming,outgoingL:t.outgoingL,proposalsIn:t.proposalsIn,proposalsOut:t.proposalsOut,
  none:t.none,noProposals:t.noProposals,from:t.from,to:t.to,anchor:t.anchor,unavailable:t.unavailable,errors:t.errors};
 return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(t.title)}</title><meta name="description" content="${esc(t.description)}">
<link rel="canonical" href="${langUrl(lang)}">
${LANGS.map(l=>`<link rel="alternate" hreflang="${l}" href="${langUrl(l)}">`).join('\n')}
<link rel="alternate" hreflang="x-default" href="${langUrl('en')}">
<meta property="og:title" content="${esc(t.title)}"><meta property="og:description" content="${esc(t.description)}"><meta property="og:url" content="${langUrl(lang)}"><meta property="og:type" content="website">
<script type="application/ld+json">${JSON.stringify(faqLd).replace(/</g,'\\u003c')}</script>
<style>
:root{--ink:#172337;--muted:#52627a;--line:#dbe3ec;--bg:#f6f8fb;--accent:#2457d6;--soft:#eef3ff}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif}
header,main,footer{max-width:900px;margin:auto;padding:0 22px}header{display:flex;align-items:baseline;gap:12px;padding-top:18px}
.brand{font-weight:800;text-decoration:none;color:var(--ink)}.langs{margin-left:auto;font-size:15px}.langs a{color:var(--muted);text-decoration:none}.langs a[aria-current]{color:var(--ink);font-weight:700}
h1{font-size:32px;line-height:1.2;margin:28px 0 10px}h2{font-size:22px;margin:34px 0 10px}.lead{font-size:18px;color:var(--muted)}
form,.card{background:#fff;border:1px solid var(--line);border-radius:14px;padding:22px;margin:22px 0}
label{display:block;font-weight:600;margin:10px 0}input{display:block;width:100%;margin-top:5px;padding:11px;font:inherit;border:1px solid var(--line);border-radius:9px}
button{background:var(--accent);color:#fff;border:0;border-radius:10px;padding:12px 18px;font:inherit;font-weight:700;cursor:pointer;margin-top:8px}button:disabled{opacity:.6}
.note{color:var(--muted);font-size:15px}.steps{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;list-style:none;padding:0}
.steps li{background:var(--soft);border-radius:12px;padding:14px}.steps b{display:block;color:var(--accent)}
table{border-collapse:collapse;width:100%;font-size:15px}td,th{border:1px solid var(--line);padding:7px;text-align:left;vertical-align:top;overflow-wrap:anywhere}mark{background:#fff3b0}
details{background:#fff;border:1px solid var(--line);border-radius:10px;padding:12px 16px;margin:8px 0}summary{font-weight:700;cursor:pointer}
.cta a{display:block;margin:8px 0;font-weight:700;color:var(--accent)}footer{padding:30px 22px;color:var(--muted);font-size:14px}
</style></head><body>
<header><a class="brand" href="https://contentscale.site/">ContentScale</a><nav class="langs" aria-label="Language">${LANGS.map(l=>`<a href="${ROOT}${l==='en'?'':'?lang='+l}" hreflang="${l}"${l===lang?' aria-current="true"':''}>${l.toUpperCase()}</a>`).join(' · ')}</nav></header>
<main>
<h1>${esc(t.h1)}</h1>
${require('./tool-hero.cjs').linkAuditHero(lang,t.lead)}
<form id="fla-form" novalidate>
 <label>${esc(t.site)}<input id="fla-site" type="url" inputmode="url" placeholder="https://example.com/" required autocomplete="url"></label>
 <label>${esc(t.page)}<input id="fla-page" type="url" inputmode="url" placeholder="https://example.com/services/"></label>
 <button id="fla-run">${esc(t.run)}</button>
 <p class="note">${esc(t.note)}</p>
 <p id="fla-status" role="status" aria-live="polite"></p>
</form>
<div id="fla-results"></div>
<h2>${esc(t.how)}</h2>
<ol class="steps">${t.steps.map(([h,p])=>`<li><b>${esc(h)}</b>${esc(p)}</li>`).join('')}</ol>
<section class="card cta"><h2>${esc(t.more)}</h2>
 <a href="${GIGS.audit}" rel="noopener" target="_blank">${esc(t.moreAudit)} →</a>
 <a href="${GIGS.place}" rel="noopener" target="_blank">${esc(t.morePlace)} →</a>
 <p class="note">${esc(t.moreText)}</p></section>
<h2>${esc(t.faqH)}</h2>
${t.faq.map(([q,a])=>`<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('\n')}
</main>
<footer>© ContentScale</footer>
<script id="fla-text" type="application/json">${JSON.stringify(strings).replace(/</g,'\\u003c')}</script>
<script src="/free-link-audit.js?v=1" defer></script>
${CHAT_TAG}
</body></html>`;
}

function registerFreeLinkAudit(app,pool,{audit=auditCustomerLinks,perWeek=()=>weeklyLimit.perWeek('FREE_LINK_AUDIT'),limit=weeklyLimit}={}){
 app.get(ROOT,(req,res)=>{
  const lang=LANGS.includes(req.query.lang)?req.query.lang:'en';
  res.set('Cache-Control','public, max-age=300');
  res.set('Content-Security-Policy',"frame-ancestors 'none'");
  res.type('html').send(page(lang));
 });
 app.post(API,async(req,res)=>{
  res.set('Cache-Control','no-store');
  const lang=LANGS.includes(req.body?.lang)?req.body.lang:'en';
  const refuse=(status,code,extra={})=>res.status(status).json({success:false,issue:code,message:TEXT[lang].errors[code]||extra.message,...extra});
  const site=typeof req.body?.site==='string'?req.body.site.trim():'';
  let origin,priority;
  try{
   const url=new URL(site);
   if(url.protocol!=='https:'||url.username||url.password)throw Error();
   origin=url.origin;
   const raw=typeof req.body?.page==='string'&&req.body.page.trim()?req.body.page.trim():origin+'/';
   const chosen=new URL(raw);
   if(chosen.origin!==origin||chosen.protocol!=='https:')throw Error();
   chosen.hash='';
   priority=chosen.href;
  }catch{return refuse(400,'INPUT')}
  let weekly=null;
  if(!ownerSessionValid(req)){
   try{
    weekly=await limit.reserve(pool,{tool:'FREE_LINK_AUDIT',id:limit.identity(req,res),limit:perWeek()});
   }catch{return refuse(503,'FAILED')}
   if(!weekly.ok)return refuse(429,'LIMIT',{message:limit.limitMessage('FREE_LINK_AUDIT',weekly.limit,weekly.retry_at,lang,{contactUrl:process.env.GROWTH_FREE_CONTACT_URL||''})});
  }
  const giveBack=()=>weekly?.usage_id?limit.refund(pool,weekly.usage_id).catch(()=>{}):null;
  try{
   const report=await audit({site:origin,priority:[priority],tier:'basic'});
   res.json({success:true,report:{site:report.site,priority:report.priority,limits:report.limits,discovery_incomplete:report.discovery_incomplete,
    pages:report.pages,proposals:report.proposals,outgoing_proposals:report.outgoing_proposals||[]}});
  }catch(error){
   await giveBack();
   const code=error.code||error.message;
   if(['INVALID_URL','PUBLIC_HTTPS_URL_REQUIRED','WORDPRESS_CLIENT_AUDIT_SCOPE','WORDPRESS_CLIENT_AUDIT_INPUT'].includes(code))return refuse(400,'INPUT');
   if(code==='WORDPRESS_INVENTORY_READ_FAILED')return refuse(422,'NOT_WORDPRESS');
   refuse(502,'FAILED');
  }
 });
}
module.exports={registerFreeLinkAudit,TEXT,page,ROOT,API};
