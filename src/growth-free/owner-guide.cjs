'use strict';
// Step-by-step guide for Free Growth (owner 2026-12-05: "stap voor stap popup, die telkens uitlegt en naar de volgende
// stap stuurt, alleen voor admin/owner"). The server adds it only to pages opened with the owner session, so visitors
// never receive it. A small panel explains each step (what you do here, why) and sends you to the next one; "Show me"
// scrolls to the part of the page, opens it and highlights it. Steps whose part is not on the page are skipped.
// The panel is in the language of the page and excluded from the page translator; the position is remembered per page.
const STEPS={
 form:[
  {target:'#url',k:'url'},{target:'#query,#topic',k:'query'},{target:'#market',k:'market'},
  {target:'#freeExtraSources',k:'extra'},{target:'#freeGscSection,#noGsc',k:'gsc'},{target:'#freePrimaryRun,#f button[type=submit]',k:'start'}
 ],
 result:[
  {target:'#noRewrite',k:'decision'},{target:'#noRewrite .nr-weakest',k:'weak'},{target:'#noRewrite .nr-proposals',k:'links'},{target:'#noRewrite .nr-effort',k:'effort'},{target:'#nrTextCheck',k:'text'},
  {target:'#growthOneBrief',k:'brief'},{target:'#freeAiResearch',k:'ai'},{target:'#stepReview',k:'choose'},
  {target:'#briefExport',k:'write'},{target:'#stepPublish',k:'publish'},{target:'#freeProofHistory',k:'proof'}
 ]
};
const T={
 en:{guide:'Guide',step:'Step {i} of {n}',what:'What you do here',why:'Why',prev:'← Previous',show:'Show me',next:'Next →',done:'Done',close:'Close the guide',reopen:'Open the guide',
  url:['The page','Enter the exact address of the page you want to improve.','The check compares exactly this page with what Google shows for the search.'],
  query:['Search term or customer question','Type the question the way a customer types it into Google, or let ContentScale pick a real question from Google.','A broad term gives ranking pages that answer different questions, so nothing can be compared fairly.'],
  market:['Market and language','Choose the country and language your customers search in, and a place if you work locally.','Google shows different pages per country and place.'],
  extra:['Extra evidence (optional)','Add AI answers, a Search Console export or the sitemap.','With the sitemap the check can also look for incoming links from your other pages; Search Console shows real search terms.'],
  gsc:['Search Console','Upload the export filtered on exactly this page, or tick that you have none.','Only an export for exactly this page counts as evidence.'],
  start:['Start','Start the check. As the owner it does not count towards any limit.','The result opens on its own page; this guide continues there.'],
  decision:['Decision: improve without rewriting','Read the decision first: keep the text (only with a ContentScore of 70 or more and no copied text), write it in your own words, improve the core answers, expand this page or make a new page. Then look at how many pages were read.','With zero links found, the coverage decides how much the advice is worth.'],
  weak:['Improve the core answers','The page scores below 70: start with the weakest points from the scan, then open Free Pre-Write for this same page.','Links to a weak page send visitors to text that does not convince yet; the text comes first.'],
  effort:['Evidence of effort','Check the countable signs: author, sources, own images, date, interactive parts and how much text is copied from ranking pages.','Google\'s quality raters judge the effort behind the main content; from 30% copied text the page never keeps its text.'],
  links:['Place incoming links','Approve the proposals that fit, place them (WP Connect), then click "Check that this link is live" for each link.','The first successful check records when the change was live at the latest: the start of the measurement.'],
  text:['Prove the text stayed the same','After placing the links, click "Check that the text stayed the same".','It shows that only the links changed, not the text of the page.'],
  brief:['The research result','What Google shows for this search and what the ranking pages explain.','This is the basis under the decision.'],
  ai:['AI research (optional)','Paste the answers of the five AI systems for the same question.','You see whether your site or this page is cited, and which sites are cited instead.'],
  choose:['Choose what belongs on the page','Tick only the topics that really belong on this page.','Every topic is supported by at least two ranking pages; nothing is written by itself.'],
  write:['Write or hand over','Let AI write the chosen topics, or download the complete brief for an editor.','The brief carries all evidence, so nobody has to redo the research.'],
  publish:['Publish & measure','After publishing, record the date. After four weeks, compare Search Console before and after.','Without a date there is no fair before-and-after measurement.'],
  proof:['Proof & history','Everything recorded for this page: baseline, implementation, verification.','This is what you show a client: what changed and what was measured afterwards.']},
 nl:{guide:'Gids',step:'Stap {i} van {n}',what:'Wat je hier doet',why:'Waarom',prev:'← Vorige',show:'Toon mij',next:'Volgende →',done:'Klaar',close:'Sluit de gids',reopen:'Open de gids',
  url:['De pagina','Vul het exacte adres in van de pagina die je wilt verbeteren.','De check vergelijkt precies deze pagina met wat Google voor de zoekopdracht laat zien.'],
  query:['Zoekterm of klantvraag','Typ de vraag zoals een klant hem in Google typt, of laat ContentScale een echte vraag uit Google kiezen.','Een brede term geeft rankende pagina\'s die verschillende vragen beantwoorden; dan valt er niets eerlijk te vergelijken.'],
  market:['Markt en taal','Kies het land en de taal waarin je klanten zoeken, en een plaats als je lokaal werkt.','Google toont per land en plaats andere pagina\'s.'],
  extra:['Extra bewijs (optioneel)','Voeg AI-antwoorden, een Search Console-export of de sitemap toe.','Met de sitemap zoekt de check ook naar inkomende links vanaf je andere pagina\'s; Search Console laat echte zoektermen zien.'],
  gsc:['Search Console','Upload de export gefilterd op precies deze pagina, of vink aan dat je die niet hebt.','Alleen een export voor precies deze pagina telt als bewijs.'],
  start:['Start','Start de check. Als owner telt hij niet mee voor een limiet.','Het resultaat opent op een eigen pagina; de gids gaat daar verder.'],
  decision:['Besluit: verbeteren zonder herschrijven','Lees eerst het besluit: tekst behouden (alleen bij een ContentScore van 70 of hoger en zonder gekopieerde tekst), in eigen woorden schrijven, kernantwoorden verbeteren, deze pagina uitbreiden of een nieuwe pagina maken. Kijk daarna hoeveel pagina\'s zijn gelezen.','Bij nul gevonden links bepaalt de dekking hoeveel het advies waard is.'],
  weak:['Kernantwoorden verbeteren','De pagina scoort onder de 70: begin bij de zwakste punten uit de scan en open daarna Free Pre-Write voor deze zelfde pagina.','Links naar een zwakke pagina sturen bezoekers naar tekst die nog niet overtuigt; eerst de tekst.'],
  effort:['Bewijs van moeite','Bekijk de telbare tekenen: auteur, bronnen, eigen afbeeldingen, datum, interactieve onderdelen en hoeveel tekst van rankende pagina\'s is gekopieerd.','De kwaliteitsbeoordelaars van Google wegen de moeite achter de hoofdinhoud; vanaf 30% gekopieerde tekst blijft de tekst nooit staan.'],
  links:['Inkomende links plaatsen','Keur de voorstellen goed die passen, plaats ze (WP Connect) en klik daarna per link op "Controleer dat deze link live staat".','De eerste geslaagde controle legt vast wanneer de wijziging uiterlijk live stond: het begin van de meting.'],
  text:['Bewijzen dat de tekst gelijk bleef','Klik na het plaatsen van de links op "Controleer dat de tekst gelijk is gebleven".','Zo laat je zien dat alleen de links veranderden en niet de tekst van de pagina.'],
  brief:['Het onderzoeksresultaat','Wat Google voor deze zoekopdracht laat zien en wat de rankende pagina\'s uitleggen.','Dit is de basis onder het besluit.'],
  ai:['AI-onderzoek (optioneel)','Plak de antwoorden van de vijf AI-systemen op dezelfde vraag.','Je ziet of je site of deze pagina geciteerd wordt, en welke sites in plaats daarvan.'],
  choose:['Kies wat op de pagina hoort','Vink alleen de onderwerpen aan die echt op deze pagina horen.','Elk onderwerp is onderbouwd door minstens twee rankende pagina\'s; er wordt niets vanzelf geschreven.'],
  write:['Schrijven of overdragen','Laat AI de gekozen onderwerpen schrijven, of download de volledige brief voor een redacteur.','De brief bevat al het bewijs, zodat niemand het onderzoek opnieuw hoeft te doen.'],
  publish:['Publiceren & meten','Leg na publicatie de datum vast. Vergelijk na vier weken Search Console voor en na.','Zonder datum is er geen eerlijke voor-en-na-meting.'],
  proof:['Bewijs en historie','Alles wat voor deze pagina is vastgelegd: nulmeting, implementatie, verificatie.','Dit laat je een klant zien: wat er veranderde en wat daarna is gemeten.']},
 es:{guide:'Guía',step:'Paso {i} de {n}',what:'Qué haces aquí',why:'Por qué',prev:'← Anterior',show:'Muéstramelo',next:'Siguiente →',done:'Listo',close:'Cerrar la guía',reopen:'Abrir la guía',
  url:['La página','Escribe la dirección exacta de la página que quieres mejorar.','La comprobación compara exactamente esta página con lo que Google muestra para la búsqueda.'],
  query:['Búsqueda o pregunta del cliente','Escribe la pregunta como la escribe un cliente en Google, o deja que ContentScale elija una pregunta real de Google.','Un término amplio da páginas que responden a preguntas distintas, y entonces no se puede comparar de forma justa.'],
  market:['Mercado e idioma','Elige el país y el idioma en que buscan tus clientes, y una ciudad si trabajas a nivel local.','Google muestra páginas distintas por país y lugar.'],
  extra:['Pruebas adicionales (opcional)','Añade respuestas de IA, una exportación de Search Console o el sitemap.','Con el sitemap la comprobación también busca enlaces entrantes desde tus otras páginas; Search Console muestra búsquedas reales.'],
  gsc:['Search Console','Sube la exportación filtrada exactamente por esta página, o marca que no la tienes.','Solo cuenta como prueba una exportación de exactamente esta página.'],
  start:['Empezar','Inicia la comprobación. Como propietario no cuenta para ningún límite.','El resultado se abre en su propia página; la guía sigue allí.'],
  decision:['Decisión: mejorar sin reescribir','Lee primero la decisión: conservar el texto (solo con un ContentScore de 70 o más y sin texto copiado), escribirlo con tus palabras, mejorar las respuestas clave, ampliar esta página o crear una nueva. Luego mira cuántas páginas se leyeron.','Si no se encontró ningún enlace, la cobertura decide cuánto vale el consejo.'],
  weak:['Mejorar las respuestas clave','La página puntúa por debajo de 70: empieza por los puntos más débiles del análisis y luego abre Free Pre-Write para esta misma página.','Los enlaces a una página débil llevan a visitantes a un texto que aún no convence; primero el texto.'],
  effort:['Pruebas de esfuerzo','Revisa las señales contables: autor, fuentes, imágenes propias, fecha, partes interactivas y cuánto texto está copiado de páginas que posicionan.','Los evaluadores de calidad de Google valoran el esfuerzo detrás del contenido principal; desde un 30% de texto copiado la página nunca conserva su texto.'],
  links:['Colocar enlaces entrantes','Aprueba las propuestas que encajan, colócalas (WP Connect) y después pulsa "Comprueba que este enlace está publicado" en cada enlace.','La primera comprobación correcta registra cuándo estaba publicado el cambio como muy tarde: el inicio de la medición.'],
  text:['Probar que el texto no cambió','Después de colocar los enlaces, pulsa "Comprueba que el texto sigue igual".','Así demuestras que solo cambiaron los enlaces y no el texto de la página.'],
  brief:['El resultado de la investigación','Lo que Google muestra para esta búsqueda y lo que explican las páginas que posicionan.','Es la base de la decisión.'],
  ai:['Investigación de IA (opcional)','Pega las respuestas de los cinco sistemas de IA a la misma pregunta.','Ves si se cita tu sitio o esta página, y qué sitios se citan en su lugar.'],
  choose:['Elige lo que va en la página','Marca solo los temas que de verdad pertenecen a esta página.','Cada tema está respaldado por al menos dos páginas que posicionan; nada se escribe solo.'],
  write:['Escribir o entregar','Deja que la IA escriba los temas elegidos, o descarga el brief completo para un redactor.','El brief lleva todas las pruebas, así nadie tiene que repetir la investigación.'],
  publish:['Publicar y medir','Después de publicar, registra la fecha. A las cuatro semanas, compara Search Console antes y después.','Sin fecha no hay una medición justa de antes y después.'],
  proof:['Pruebas e historial','Todo lo registrado para esta página: punto de partida, implementación, verificación.','Esto es lo que enseñas a un cliente: qué cambió y qué se midió después.']}
};
const CSS=`#ownerGuide{position:fixed;left:18px;bottom:18px;z-index:2147483000;width:min(360px,calc(100vw - 36px));font:14px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#0f172a}
#ownerGuide .og-card{pointer-events:none;background:#fff;border:1px solid #c7d2fe;border-radius:16px;box-shadow:0 22px 60px -18px rgba(15,23,42,.45);padding:16px 16px 14px;animation:og-in .25s ease-out}
#ownerGuide .og-top{display:flex;align-items:center;gap:8px;margin-bottom:6px}#ownerGuide .og-badge{font-size:12px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:#4338ca;background:#eef2ff;border-radius:999px;padding:3px 10px}
#ownerGuide .og-count{font-size:12px;color:#64748b}#ownerGuide .og-x{margin-left:auto;border:0;background:none;font-size:20px;line-height:1;cursor:pointer;color:#64748b;padding:2px 6px}
#ownerGuide h3{margin:4px 0 8px;font-size:16px}#ownerGuide p{margin:0 0 8px}#ownerGuide .og-k{display:block;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:#64748b}
#ownerGuide .og-bar{height:4px;background:#e2e8f0;border-radius:4px;margin:8px 0 12px;overflow:hidden}#ownerGuide .og-bar i{display:block;height:100%;background:linear-gradient(90deg,#4f46e5,#0891b2);transition:width .3s}
#ownerGuide .og-btns{display:flex;gap:8px;flex-wrap:wrap}#ownerGuide button{pointer-events:auto}body.og-room{padding-bottom:340px!important}#ownerGuide button.og-b{border:1px solid #cbd5e1;background:#fff;color:#0f172a;border-radius:10px;padding:8px 12px;font:inherit;font-weight:600;cursor:pointer}
#ownerGuide button.og-b.og-main{background:#4f46e5;border-color:#4f46e5;color:#fff;margin-left:auto}#ownerGuide button.og-b:disabled{opacity:.45;cursor:default}
#ownerGuide .og-pill{border:0;border-radius:999px;background:#4f46e5;color:#fff;font:inherit;font-weight:700;padding:10px 16px;cursor:pointer;box-shadow:0 12px 30px -10px rgba(79,70,229,.7)}
.og-focus{outline:3px solid #6366f1!important;outline-offset:6px;border-radius:10px;animation:og-pulse 1.2s ease-out 2}
@keyframes og-in{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}@keyframes og-pulse{0%{box-shadow:0 0 0 0 rgba(99,102,241,.55)}100%{box-shadow:0 0 0 18px rgba(99,102,241,0)}}
@media (prefers-reduced-motion:reduce){#ownerGuide .og-card,.og-focus{animation:none}}@media print{#ownerGuide{display:none}}`;
// The panel never blocks the page: only its buttons take clicks (text lets clicks through), and while it is open the
// page gets room at the bottom so its last controls can scroll above the panel.
// Runs in the page. Everything visible is set with textContent; no page text is read into HTML.
function client(cfg){
 var steps=cfg.steps,t=cfg.t,key='cs-owner-guide:'+cfg.page+':'+location.pathname;
 var root=document.getElementById('ownerGuide');if(!root)return;
 var store={get:function(){try{return JSON.parse(localStorage.getItem(key)||'{}')}catch(e){return {}}},set:function(v){try{localStorage.setItem(key,JSON.stringify(v))}catch(e){}}};
 var st=store.get(),pos=typeof st.pos==='string'?st.pos:null,open=st.open!==false;
 function find(sel){var parts=sel.split(',');for(var i=0;i<parts.length;i++){var el=document.querySelector(parts[i].trim());if(el&&(el.offsetParent!==null||el.tagName==='DETAILS'))return el}return null}
 function live(){return steps.filter(function(s){return !!find(s.target)})}
 function el(tag,cls,text){var e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e}
 function show(target){
  for(var p=target;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;
  target.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'center'});
  target.classList.add('og-focus');setTimeout(function(){target.classList.remove('og-focus')},2600);
 }
 function render(){
  root.textContent='';var list=live();document.body.classList.toggle('og-room',!!(open&&list.length));
  if(!open||!list.length){var pill=el('button','og-pill',t.guide);pill.type='button';pill.setAttribute('aria-label',t.reopen);
   pill.onclick=function(){open=true;store.set({pos:pos,open:true});render()};root.appendChild(pill);return}
  var i=Math.max(0,list.findIndex(function(s){return s.k===pos}));var s=list[i],txt=t[s.k];
  var card=el('div','og-card');card.setAttribute('role','dialog');card.setAttribute('aria-label',t.guide+': '+txt[0]);
  var top=el('div','og-top');top.appendChild(el('span','og-badge',t.guide));top.appendChild(el('span','og-count',t.step.replace('{i}',i+1).replace('{n}',list.length)));
  var x=el('button','og-x','×');x.type='button';x.setAttribute('aria-label',t.close);x.onclick=function(){open=false;store.set({pos:s.k,open:false});render()};top.appendChild(x);
  card.appendChild(top);var bar=el('div','og-bar'),fill=el('i');fill.style.width=Math.round((i+1)/list.length*100)+'%';bar.appendChild(fill);card.appendChild(bar);
  card.appendChild(el('h3',null,txt[0]));
  var w=el('p');w.appendChild(el('span','og-k',t.what));w.appendChild(document.createTextNode(txt[1]));card.appendChild(w);
  var y=el('p');y.appendChild(el('span','og-k',t.why));y.appendChild(document.createTextNode(txt[2]));card.appendChild(y);
  var btns=el('div','og-btns');
  var prev=el('button','og-b',t.prev);prev.type='button';prev.disabled=i===0;prev.onclick=function(){go(list[i-1])};
  var me=el('button','og-b',t.show);me.type='button';me.onclick=function(){var tg=find(s.target);if(tg)show(tg)};
  var last=i===list.length-1,nx=el('button','og-b og-main',last?t.done:t.next);nx.type='button';
  nx.onclick=function(){if(last){open=false;store.set({pos:s.k,open:false});render()}else go(list[i+1],true)};
  btns.appendChild(prev);btns.appendChild(me);btns.appendChild(nx);card.appendChild(btns);root.appendChild(card);
 }
 function go(s,andShow){pos=s.k;store.set({pos:pos,open:true});render();if(andShow){var tg=find(s.target);if(tg)show(tg)}}
 document.addEventListener('keydown',function(e){if(e.key==='Escape'&&open&&root.contains(document.activeElement)){open=false;store.set({pos:pos,open:false});render()}});
 render();
 // The result page renders its parts later; the guide follows (steps appear when their part appears).
 var timer;new MutationObserver(function(ms){if(ms.every(function(m){return root.contains(m.target)}))return;clearTimeout(timer);timer=setTimeout(render,250)})
  .observe(document.body,{childList:true,subtree:true});
}
const safe=v=>JSON.stringify(v).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
function ownerGuide(page,lang='en'){
 if(!STEPS[page])return '';
 const t=T[lang]||T.en;
 return '<div id="ownerGuide" data-no-translate aria-live="polite"></div><style>'+CSS+'</style><script>('+client.toString()+')('+
  safe({page,steps:STEPS[page],t:{...t,step:t.step}})+')</script>';
}
module.exports={ownerGuide,STEPS,T};
