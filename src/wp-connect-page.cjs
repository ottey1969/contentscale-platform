'use strict';
// WP Connect: one owner-only screen for the WordPress tools (owner 2026-12-03: "netjes en professioneel, maar ook handig en
// simpel", like WPVibe but with ContentScale's safe workflow; the tools leave the Free Growth page). The tools themselves
// (public/wp-connect-preview.js) and their APIs are unchanged; public/wp-connect.js arranges them in tabs.
const {ownerSessionValid}=require('./owner-session.cjs');

const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
// Texts per page language (owner 2026-12-03: "Engels, Nederlands en Spaans").
const TEXT={
 nl:{tagline:'by ContentScale · veilige WordPress-wijzigingen met bewijs',tabs:['Overzicht','Verbinden','Linkaudit','Links plaatsen','Interne links NL','SEO-titel en beschrijving'],
  h1:'WordPress-wijzigingen, veilig en controleerbaar',lead:'WP Connect plaatst alleen wat je hebt goedgekeurd, maakt eerst een back-up en controleert daarna de openbare pagina.',
  steps:[['Voorstel','ContentScale onderzoekt de pagina en stelt een wijziging voor.'],['Jouw goedkeuring','Je ziet precies wat er verandert en keurt het goed.'],['Back-up','Voor elke wijziging wordt de pagina in WordPress bewaard.'],['Publiceer','Pas na jouw bevestiging wordt de wijziging geplaatst.'],['Controle en herstel','De gewone openbare pagina wordt gecontroleerd; herstel blijft per pagina mogelijk.']],
  todo:'Wat wil je doen?',cards:[['Een WordPress-site koppelen','Met een koppelcode. Niemand hoeft een wachtwoord te delen.'],['Een linkaudit maken','Voor een klantsite: alleen openbare pagina\'s, met CSV.'],['Links plaatsen op een gekoppelde site','Inkomend en uitgaand, met back-up en herstel per pagina.'],['Interne links op je NL-site','Vanuit een Free Growth-rapport.'],['SEO-titel en beschrijving','Op elke gekoppelde site, met back-up en herstel per veld.']],
  connectH:'Een WordPress-site koppelen',connectLead:'Met een koppelcode: niemand deelt of kopieert een wachtwoord.',
  pairSteps:['Installeer de plugin <b>ContentScale Connect</b> op de site: download de zip en kies in WordPress <i>Plugins → Nieuwe plugin → Plugin uploaden</i>.','Maak hieronder een koppelcode. Die werkt één keer en is 15 minuten geldig.','De beheerder van de site plakt de code in WordPress onder <i>Instellingen → ContentScale Connect</i> en klikt op <i>Connect to ContentScale</i>.'],
  download:'Plugin downloaden (.zip)',pairLabel:'Naam van de klant of site (optioneel)',makeCode:'Koppelcode maken',
  connectNote:'De plugin maakt zelf een apart applicatiewachtwoord aan en stuurt het rechtstreeks en versleuteld naar ContentScale, nooit in een adres. De beheerder kan de koppeling in WordPress altijd verwijderen.',
  sitesH:'Gekoppelde sites',sitesCols:['Site','WordPress-gebruiker','Links geplaatst','Search Console',''],refresh:'Vernieuwen',confirmDomain:'Domeinnaam ter bevestiging',adminKey:'Beheerderssleutel',
  manual:'Liever handmatig, met een Application Password?',connectBtn:'Handmatig verbinden',
  placeH:'Links plaatsen op een gekoppelde site',placeLead:'Kies een site en een pagina. Inkomend: welke pagina\'s naar deze pagina kunnen linken. Uitgaand: naar welke pagina\'s deze pagina kan linken. Elk voorstel keur je eerst goed; dan wordt de bronpagina bewaard.',
  site:'Site',incoming:'Inkomend (naar deze pagina)',outgoing:'Uitgaand (vanaf deze pagina)',pageIn:'Pagina die links moet krijgen',query:'Zoekterm van de pagina (optioneel)',find:'Voorstellen zoeken',
  jobsH:'Goedgekeurde links',jobsCols:['Van','Naar','Ankertekst','Status','Resultaat in Search Console',''],opps:'Kansen uit Search Console',oppsNote:'Pagina\'s die al op positie 5–20 staan: één link kan daar het meeste verschil maken.',confirmA:'Bevestigingswoord: typ',confirmB:'om een link te plaatsen of te herstellen.',jobsEmpty:'Nog geen goedgekeurde links voor deze site.',
  auditH:'Linkaudit voor een klantsite',auditLead:'Leest alleen openbare pagina\'s. Geen WordPress-inlog van de klant nodig, en er wordt niets gewijzigd.',
  linksH:'Interne links plaatsen',linksLead:'Open een Free Growth-rapport van nl.contentscale.site. Je kiest de links, keurt ze goed en bevestigt; daarna worden ze met back-up geplaatst en gecontroleerd.',linksLabel:'Link naar het Free Growth-rapport',open:'Openen',
  metaSiteH:'Op een gekoppelde site',metaSiteLead:'Kies een site en een pagina. Je ziet de huidige Rank Math-titel en -beschrijving en wat de openbare pagina toont. Elke nieuwe waarde keur je eerst goed; de huidige waarde is de back-up. De WordPress-paginatitel blijft onaangeroerd.',metaSitePage:'Pagina',metaSiteLoad:'Huidige waarden lezen',metaSiteJobsH:'Goedgekeurde titels en beschrijvingen',metaSiteCols:['Pagina','Veld','Was','Nieuw','Status',''],metaSiteConfirmB:'om een titel of beschrijving te plaatsen of te herstellen.',metaSiteEmpty:'Nog geen goedgekeurde titels of beschrijvingen voor deze site.',metaBriefH:'Vanuit een brief of rapport',
  metaH:'SEO-titel en beschrijving',metaLead:'Open een Free Pre-Write-brief of een Free Growth-rapport over een bestaande pagina. Je ziet de huidige en de voorgestelde waarden voordat er iets verandert.',metaLabel:'Link naar de brief of het rapport',metaTitle:'Nieuwe SEO-titel (optioneel)',metaDesc:'Nieuwe metabeschrijving (optioneel)',
  ownerOnly:'Alleen voor de eigenaar. Log in via Free Growth als beheerder en open deze pagina opnieuw.'},
 en:{tagline:'by ContentScale · safe WordPress changes with proof',tabs:['Overview','Connect','Link audit','Place links','Internal links NL','SEO title and description'],
  h1:'WordPress changes, safe and verifiable',lead:'WP Connect only places what you approved, makes a backup first and then checks the public page.',
  steps:[['Proposal','ContentScale researches the page and proposes a change.'],['Your approval','You see exactly what changes and approve it.'],['Backup','Before every change the page is saved in WordPress.'],['Publish','The change is placed only after you confirm.'],['Check and restore','The normal public page is checked; restore stays available per page.']],
  todo:'What do you want to do?',cards:[['Connect a WordPress site','With a pairing code. Nobody has to share a password.'],['Make a link audit','For a client site: public pages only, with CSV.'],['Place links on a connected site','Incoming and outgoing, with a backup and restore per page.'],['Internal links on your NL site','From a Free Growth report.'],['SEO title and description','On any connected site, with a backup and restore per field.']],
  connectH:'Connect a WordPress site',connectLead:'With a pairing code: nobody shares or copies a password.',
  pairSteps:['Install the <b>ContentScale Connect</b> plugin on the site: download the zip and choose <i>Plugins → Add New → Upload Plugin</i> in WordPress.','Create a pairing code below. It works once and is valid for 15 minutes.','The site administrator pastes the code in WordPress under <i>Settings → ContentScale Connect</i> and clicks <i>Connect to ContentScale</i>.'],
  download:'Download the plugin (.zip)',pairLabel:'Client or site name (optional)',makeCode:'Create pairing code',
  connectNote:'The plugin creates its own separate application password and sends it directly and encrypted to ContentScale, never in an address. The administrator can remove the connection in WordPress at any time.',
  sitesH:'Connected sites',sitesCols:['Site','WordPress user','Links placed','Search Console',''],refresh:'Refresh',confirmDomain:'Domain name to confirm',adminKey:'Admin key',
  manual:'Prefer to connect manually, with an Application Password?',connectBtn:'Connect manually',
  placeH:'Place links on a connected site',placeLead:'Choose a site and a page. Incoming: which pages can link to this page. Outgoing: which pages this page can link to. You approve each proposal first; then the source page is backed up.',
  site:'Site',incoming:'Incoming (to this page)',outgoing:'Outgoing (from this page)',pageIn:'Page that should get links',query:'Search term of the page (optional)',find:'Find proposals',
  jobsH:'Approved links',jobsCols:['From','To','Anchor text','Status','Result in Search Console',''],opps:'Opportunities from Search Console',oppsNote:'Pages that already rank on positions 5–20: one link can make the most difference there.',confirmA:'Confirmation word: type',confirmB:'to place or restore a link.',jobsEmpty:'No approved links for this site yet.',
  auditH:'Link audit for a client site',auditLead:'Reads public pages only. No WordPress login from the client is needed, and nothing is changed.',
  linksH:'Place internal links',linksLead:'Open a Free Growth report of nl.contentscale.site. You choose the links, approve them and confirm; then they are placed with a backup and checked.',linksLabel:'Link to the Free Growth report',open:'Open',
  metaSiteH:'On a connected site',metaSiteLead:'Choose a site and a page. You see the current Rank Math title and description and what the public page shows. You approve each new value first; the current value is the backup. The WordPress page title is left untouched.',metaSitePage:'Page',metaSiteLoad:'Read current values',metaSiteJobsH:'Approved titles and descriptions',metaSiteCols:['Page','Field','Was','New','Status',''],metaSiteConfirmB:'to place or restore a title or description.',metaSiteEmpty:'No approved titles or descriptions for this site yet.',metaBriefH:'From a brief or report',
  metaH:'SEO title and description',metaLead:'Open a Free Pre-Write brief or a Free Growth report about an existing page. You see the current and the proposed values before anything changes.',metaLabel:'Link to the brief or the report',metaTitle:'New SEO title (optional)',metaDesc:'New meta description (optional)',
  ownerOnly:'Owner only. Sign in through Free Growth as admin and open this page again.'},
 es:{tagline:'by ContentScale · cambios seguros en WordPress, con pruebas',tabs:['Resumen','Conectar','Auditoría de enlaces','Colocar enlaces','Enlaces internos NL','Título y descripción SEO'],
  h1:'Cambios en WordPress, seguros y verificables',lead:'WP Connect solo coloca lo que has aprobado, hace primero una copia de seguridad y después comprueba la página pública.',
  steps:[['Propuesta','ContentScale analiza la página y propone un cambio.'],['Tu aprobación','Ves exactamente qué cambia y lo apruebas.'],['Copia de seguridad','Antes de cada cambio la página se guarda en WordPress.'],['Publicar','El cambio se coloca solo después de tu confirmación.'],['Control y restauración','Se comprueba la página pública normal; la restauración sigue disponible por página.']],
  todo:'¿Qué quieres hacer?',cards:[['Conectar un sitio WordPress','Con un código de vinculación. Nadie tiene que compartir una contraseña.'],['Hacer una auditoría de enlaces','Para el sitio de un cliente: solo páginas públicas, con CSV.'],['Colocar enlaces en un sitio conectado','Entrantes y salientes, con copia de seguridad y restauración por página.'],['Enlaces internos en tu sitio NL','Desde un informe de Free Growth.'],['Título y descripción SEO','En cualquier sitio conectado, con copia de seguridad y restauración por campo.']],
  connectH:'Conectar un sitio WordPress',connectLead:'Con un código de vinculación: nadie comparte ni copia una contraseña.',
  pairSteps:['Instala el plugin <b>ContentScale Connect</b> en el sitio: descarga el zip y elige <i>Plugins → Añadir nuevo → Subir plugin</i> en WordPress.','Crea abajo un código de vinculación. Funciona una vez y es válido 15 minutos.','El administrador del sitio pega el código en WordPress en <i>Ajustes → ContentScale Connect</i> y hace clic en <i>Connect to ContentScale</i>.'],
  download:'Descargar el plugin (.zip)',pairLabel:'Nombre del cliente o del sitio (opcional)',makeCode:'Crear código de vinculación',
  connectNote:'El plugin crea su propia contraseña de aplicación aparte y la envía directamente y cifrada a ContentScale, nunca en una dirección. El administrador puede eliminar la conexión en WordPress en cualquier momento.',
  sitesH:'Sitios conectados',sitesCols:['Sitio','Usuario de WordPress','Enlaces colocados','Search Console',''],refresh:'Actualizar',confirmDomain:'Nombre de dominio para confirmar',adminKey:'Clave de administrador',
  manual:'¿Prefieres conectar a mano, con una contraseña de aplicación?',connectBtn:'Conectar a mano',
  placeH:'Colocar enlaces en un sitio conectado',placeLead:'Elige un sitio y una página. Entrantes: qué páginas pueden enlazar a esta página. Salientes: a qué páginas puede enlazar esta página. Apruebas cada propuesta primero; después se guarda una copia de la página de origen.',
  site:'Sitio',incoming:'Entrantes (a esta página)',outgoing:'Salientes (desde esta página)',pageIn:'Página que debe recibir enlaces',query:'Término de búsqueda de la página (opcional)',find:'Buscar propuestas',
  jobsH:'Enlaces aprobados',jobsCols:['Desde','Hacia','Texto de anclaje','Estado','Resultado en Search Console',''],opps:'Oportunidades de Search Console',oppsNote:'Páginas que ya están en las posiciones 5–20: ahí un enlace puede marcar más la diferencia.',confirmA:'Palabra de confirmación: escribe',confirmB:'para colocar o restaurar un enlace.',jobsEmpty:'Todavía no hay enlaces aprobados para este sitio.',
  auditH:'Auditoría de enlaces para el sitio de un cliente',auditLead:'Solo lee páginas públicas. El cliente no necesita dar acceso a WordPress y no se cambia nada.',
  linksH:'Colocar enlaces internos',linksLead:'Abre un informe de Free Growth de nl.contentscale.site. Eliges los enlaces, los apruebas y confirmas; después se colocan con copia de seguridad y se comprueban.',linksLabel:'Enlace al informe de Free Growth',open:'Abrir',
  metaSiteH:'En un sitio conectado',metaSiteLead:'Elige un sitio y una página. Ves el título y la descripción actuales de Rank Math y lo que muestra la página pública. Apruebas cada valor nuevo primero; el valor actual es la copia de seguridad. El título de la página de WordPress no se toca.',metaSitePage:'Página',metaSiteLoad:'Leer valores actuales',metaSiteJobsH:'Títulos y descripciones aprobados',metaSiteCols:['Página','Campo','Antes','Nuevo','Estado',''],metaSiteConfirmB:'para colocar o restaurar un título o una descripción.',metaSiteEmpty:'Todavía no hay títulos ni descripciones aprobados para este sitio.',metaBriefH:'Desde un brief o un informe',
  metaH:'Título y descripción SEO',metaLead:'Abre un brief de Free Pre-Write o un informe de Free Growth sobre una página existente. Ves los valores actuales y los propuestos antes de que cambie nada.',metaLabel:'Enlace al brief o al informe',metaTitle:'Nuevo título SEO (opcional)',metaDesc:'Nueva meta descripción (opcional)',
  ownerOnly:'Solo para el propietario. Inicia sesión en Free Growth como administrador y vuelve a abrir esta página.'}
};
const TAB_IDS=['overview','connect','audit','place','links','metadata'];
const LANGS=['en','nl','es'];
function pickLang(req){
 const q=String(req.query?.lang||'').toLowerCase();
 if(LANGS.includes(q))return q;
 const accepted=String(req.headers?.['accept-language']||'').toLowerCase();
 for(const part of accepted.split(',')){const code=part.trim().slice(0,2);if(LANGS.includes(code))return code;}
 return 'en';
}

function page({testDraftId,lang='en'}={}){
 const t=TEXT[lang];
 return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>WP Connect · ContentScale</title>
<style>
:root{--ink:#172337;--muted:#52627a;--line:#dbe3ec;--bg:#f6f8fb;--accent:#2457d6;--soft:#eef3ff}
*{box-sizing:border-box}[hidden]{display:none!important}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
header{background:#fff;border-bottom:1px solid var(--line)}header .in{max-width:980px;margin:auto;padding:18px 24px;display:flex;align-items:baseline;gap:14px;flex-wrap:wrap}
.brand{font-weight:800;font-size:20px}.langs{margin-left:auto;font-size:14px}.langs a{color:var(--muted);text-decoration:none}.langs a[aria-current]{color:var(--ink);font-weight:700}.brand span{color:var(--accent)}.by{color:var(--muted);font-size:14px}
nav{max-width:980px;margin:auto;padding:0 24px;display:flex;gap:4px;flex-wrap:wrap}
nav button{border:0;background:none;padding:12px 14px;font:inherit;color:var(--muted);border-bottom:3px solid transparent;cursor:pointer}
nav button[aria-selected=true]{color:var(--ink);font-weight:700;border-bottom-color:var(--accent)}
main{max-width:980px;margin:24px auto;padding:0 24px}
section[role=tabpanel]{background:#fff;border:1px solid var(--line);border-radius:14px;padding:24px 28px}
h1{font-size:24px;margin:0 0 6px}h2{font-size:19px;margin:0 0 8px}.lead{color:var(--muted);margin:0 0 18px}
.steps{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;margin:18px 0;padding:0;list-style:none}
.steps li{background:var(--soft);border-radius:12px;padding:14px}.steps b{display:block;color:var(--accent)}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin-top:8px}
.cards button{text-align:left;background:#fff;border:1px solid var(--line);border-radius:12px;padding:14px;font:inherit;cursor:pointer}
.cards button:hover{border-color:var(--accent)}.cards b{display:block}
label{display:block;margin:12px 0;font-weight:600}input,select,textarea{display:block;width:100%;margin-top:4px;padding:9px;font:inherit;border:1px solid var(--line);border-radius:8px}
button.primary,a.primary{display:inline-block;background:var(--accent);color:#fff;border:0;border-radius:9px;padding:10px 16px;font:inherit;font-weight:700;cursor:pointer;text-decoration:none}
section[role=tabpanel] form button,section[role=tabpanel] details button{background:var(--accent);color:#fff;border:0;border-radius:9px;padding:10px 16px;font:inherit;font-weight:700;cursor:pointer;margin:8px 8px 0 0}section[role=tabpanel] button:disabled{opacity:.6;cursor:not-allowed}input[type=checkbox]{display:inline;width:auto;margin:0 6px 0 0}.note{color:var(--muted);font-size:14px}.status{min-height:1.5em}details{margin-top:16px}summary{font-weight:700;cursor:pointer}
button.small{background:#fff;color:var(--accent);border:1px solid var(--accent);border-radius:8px;padding:5px 10px;font:inherit;font-size:14px;cursor:pointer;margin:2px 4px 2px 0}label.inline{display:inline-flex;align-items:center;font-weight:400;margin:4px 16px 4px 0}label.inline input{display:inline;width:auto;margin:0 6px 0 0}div.gsc-cell{display:flex;gap:4px;min-width:220px}div.gsc-cell input{margin:0;padding:5px;font-size:14px}code.code{font-size:26px;font-weight:800;letter-spacing:2px;background:var(--soft);padding:8px 14px;border-radius:10px}mark{background:#fff3b0}.pair-steps li{margin:6px 0}
.secondary{background:#fff!important;color:var(--accent)!important;border:1px solid var(--accent)!important}.audit-table td.path{min-width:150px}.audit-pages td:first-child{min-width:240px}.job-result{min-width:240px;font-size:13px}#place-jobs td.path{min-width:105px}.job-result div+div{margin-top:4px}#sites-list td:last-child{white-space:nowrap}#place-jobs td:last-child{min-width:118px}#place-jobs td:last-child button{display:block;width:100%;margin:0 0 6px}#place-jobs-box h2{margin-top:32px}p.status:empty{display:none}h3{font-size:16px;margin:18px 0 6px}h3.meta-brief-h{margin-top:36px;padding-top:18px;border-top:1px solid var(--line)}.meta-field{border:1px solid var(--line);border-radius:12px;padding:14px;margin:12px 0}.meta-field dl{display:grid;grid-template-columns:150px 1fr;gap:4px 12px;margin:0 0 8px;font-size:14px}.meta-field dt{color:var(--muted)}.meta-field dd{margin:0;overflow-wrap:anywhere}.count{font-size:13px;color:var(--muted)}.count.over{color:#b42318;font-weight:700}#meta-site-jobs td:last-child button{display:block;width:100%;margin:0 0 6px}.audit-head h3{margin:18px 0 2px}.audit-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin:14px 0 6px}.audit-tile{background:var(--soft);border:1px solid var(--line);border-radius:12px;padding:12px 14px}.audit-tile b{display:block;font-size:26px;line-height:1.1;color:var(--accent)}.audit-tile span{display:block;font-weight:600}.audit-tile small{display:block;color:var(--muted)}.audit-section{margin:22px 0}.audit-section h3{margin:0 0 8px}.audit-scroll{overflow-x:auto}.audit-table{font-size:14px;background:#fff}.audit-table th{background:var(--soft);white-space:nowrap}.audit-table a{color:var(--accent);text-decoration:none;overflow-wrap:anywhere}.audit-table a:hover{text-decoration:underline}.audit-check{width:34px;text-align:center}.audit-check input{display:inline;width:auto;margin:0}.audit-paragraph{min-width:260px;color:#2b3a52}.audit-table .badge{display:inline-block;margin-left:8px;padding:1px 8px;border-radius:999px;background:#fff3cd;color:#7a5600;font-size:12px;font-weight:700}.audit-table .count{display:inline-block;min-width:28px;padding:1px 8px;border-radius:999px;background:var(--soft);font-weight:700;text-align:center}.audit-table .count.zero{background:#fde8e8;color:#9b1c1c}.audit-list summary{cursor:pointer;color:var(--muted);font-size:13px;margin-top:4px}.audit-list ul{margin:6px 0 0;padding-left:18px}.audit-muted td{color:var(--muted)}
pre{font:inherit;font-size:14px;line-height:1.55;background:var(--soft);border:1px solid var(--line);border-radius:10px;padding:12px 14px;margin:10px 0}pre:empty{display:none}label>pre{margin-top:6px}pre{white-space:pre-wrap;overflow-wrap:anywhere}table{border-collapse:collapse;width:100%}td,th{border:1px solid var(--line);padding:6px;text-align:left;vertical-align:top}
</style>
<script src="/wp-connect-i18n.js?v=5" defer></script><script src="/wp-connect-preview.js?v=audit-overview" defer></script><script src="/wp-connect.js?v=2" defer></script><script src="/wp-connect-sites.js?v=4" defer></script><script src="/wp-connect-meta-sites.js?v=1" defer></script></head>
<body><header><div class="in"><div class="brand">WP <span>Connect</span></div><div class="by">${esc(t.tagline)}</div><div class="langs" aria-label="Language">${LANGS.map(code=>`<a data-lang="${code}" href="/wp-connect?lang=${code}"${code===lang?' aria-current="true"':''}>${code.toUpperCase()}</a>`).join(' · ')}</div></div>
<nav role="tablist" aria-label="WP Connect">${TAB_IDS.map((id,i)=>`<button role="tab" id="t-${id}" data-tab="${id}" aria-controls="tab-${id}" aria-selected="${i===0}">${esc(t.tabs[i])}</button>`).join('')}</nav></header>
<main>
<section role="tabpanel" id="tab-overview" aria-labelledby="t-overview">
 <h1>${esc(t.h1)}</h1>
 <p class="lead">${esc(t.lead)}</p>
 <ol class="steps">${t.steps.map(([title,text],i)=>`<li><b>${i+1}. ${esc(title)}</b>${esc(text)}</li>`).join('')}</ol>
 <h2>${esc(t.todo)}</h2>
 <div class="cards">
  ${['connect','audit','place','links','metadata'].map((go,i)=>`<button type="button" data-go="${go}"><b>${esc(t.cards[i][0])}</b><span class="note">${esc(t.cards[i][1])}</span></button>`).join('\n  ')}
 </div>
</section>
<section role="tabpanel" id="tab-connect" aria-labelledby="t-connect" hidden>
 <h2>${esc(t.connectH)}</h2>
 <p class="lead">${esc(t.connectLead)}</p>
 <ol class="pair-steps">${t.pairSteps.map(step=>`<li>${step}</li>`).join('')}</ol>
 <p><a class="primary" href="/wp-connect/contentscale-connect.zip" download>${esc(t.download)}</a></p>
 <p id="sites-admin-row" hidden><label>${esc(t.adminKey)}<input id="sites-admin-key" type="password" autocomplete="off"></label></p>
 <label>${esc(t.pairLabel)}<input id="pair-label" maxlength="120" autocomplete="off"></label>
 <button type="button" class="primary" id="pair-make">${esc(t.makeCode)}</button>
 <p id="pair-result" hidden><code id="pair-code" class="code"></code></p><p class="status" id="pair-status" role="status"></p>
 <p class="note">${esc(t.connectNote)}</p>
 <h2>${esc(t.sitesH)}</h2>
 <table id="sites-table" class="audit-table" hidden><thead><tr>${t.sitesCols.map(c=>`<th>${esc(c)}</th>`).join('')}</tr></thead><tbody id="sites-list"></tbody></table>
 <p id="sites-confirm-row" hidden><label>${esc(t.confirmDomain)}<input id="sites-confirm" autocomplete="off"></label></p>
 <p class="status" id="sites-status" role="status"></p><button type="button" class="small" id="sites-refresh">${esc(t.refresh)}</button>
 <p class="note" id="gsc-account"></p>
 <p class="note">${esc(t.manual)} <a href="/growth/wordpress/connect" target="_blank" rel="noopener">${esc(t.connectBtn)}</a></p>
</section>
<section role="tabpanel" id="tab-place" aria-labelledby="t-place" hidden>
 <h2>${esc(t.placeH)}</h2>
 <p class="lead">${esc(t.placeLead)}</p>
 <label>${esc(t.site)}<select id="place-site"></select></label>
 <p><button type="button" class="small" id="place-opps-find">${esc(t.opps)}</button> <span class="note">${esc(t.oppsNote)}</span></p>
 <div id="place-opps"></div>
 <p><label class="inline"><input type="radio" name="place-direction" value="incoming" checked>${esc(t.incoming)}</label> <label class="inline"><input type="radio" name="place-direction" value="outgoing">${esc(t.outgoing)}</label></p>
 <label id="place-url-label">${esc(t.pageIn)}<input id="place-url" type="url" placeholder="https://…/" autocomplete="off"></label>
 <label>${esc(t.query)}<input id="place-query" maxlength="200" autocomplete="off"></label>
 <button type="button" class="primary" id="place-find">${esc(t.find)}</button><p class="status" id="place-status" role="status"></p>
 <div id="place-suggestions"></div>
 <div id="place-jobs-box" hidden><h2>${esc(t.jobsH)}</h2>
  <label>${esc(t.confirmA)} <b id="confirm-word">publiceer</b> ${esc(t.confirmB)}<input id="place-confirm" autocomplete="off"></label>
  <p class="status" id="place-jobs-status" role="status"></p>
  <div class="audit-scroll"><table class="audit-table"><thead><tr>${t.jobsCols.map(c=>`<th>${esc(c)}</th>`).join('')}</tr></thead><tbody id="place-jobs"></tbody></table></div>
  <p class="note" id="place-jobs-empty">${esc(t.jobsEmpty)}</p></div>
</section>
<section role="tabpanel" id="tab-audit" aria-labelledby="t-audit" hidden>
 <h2>${esc(t.auditH)}</h2>
 <p class="lead">${esc(t.auditLead)}</p>
 <div id="audit-tool"></div>
</section>
<section role="tabpanel" id="tab-links" aria-labelledby="t-links" hidden>
 <h2>${esc(t.linksH)}</h2>
 <p class="lead">${esc(t.linksLead)}</p>
 <label>${esc(t.linksLabel)}<input id="links-report" type="url" placeholder="https://app.contentscale.site/free-growth/r/…?k=…" autocomplete="off"></label>
 <button type="button" class="primary" id="links-open">${esc(t.open)}</button><p class="status" id="links-status" role="status"></p>
 <div id="links-tool"></div>
</section>
<section role="tabpanel" id="tab-metadata" aria-labelledby="t-metadata" hidden${testDraftId?` data-test-draft="${esc(testDraftId)}"`:''}>
 <h2>${esc(t.metaH)}</h2>
 <h3>${esc(t.metaSiteH)}</h3>
 <p class="lead">${esc(t.metaSiteLead)}</p>
 <label>${esc(t.site)}<select id="meta-site"></select></label>
 <label>${esc(t.metaSitePage)}<input id="meta-site-url" type="url" placeholder="https://…/" autocomplete="off"></label>
 <button type="button" class="primary" id="meta-site-load">${esc(t.metaSiteLoad)}</button><p class="status" id="meta-site-status" role="status"></p>
 <div id="meta-site-current"></div>
 <div id="meta-site-jobs-box" hidden><h3>${esc(t.metaSiteJobsH)}</h3>
  <label>${esc(t.confirmA)} <b id="meta-confirm-word">publiceer</b> ${esc(t.metaSiteConfirmB)}<input id="meta-site-confirm" autocomplete="off"></label>
  <p class="status" id="meta-site-jobs-status" role="status"></p>
  <div class="audit-scroll"><table class="audit-table"><thead><tr>${t.metaSiteCols.map(c=>`<th>${esc(c)}</th>`).join('')}</tr></thead><tbody id="meta-site-jobs"></tbody></table></div>
  <p class="note" id="meta-site-jobs-empty">${esc(t.metaSiteEmpty)}</p></div>
 <h3 class="meta-brief-h">${esc(t.metaBriefH)}</h3>
 <p class="lead">${esc(t.metaLead)}</p>
 <label>${esc(t.metaLabel)}<input id="meta-source" type="url" placeholder="https://app.contentscale.site/free-pre-write/r#… of …/free-growth/r/…?k=…" autocomplete="off"></label>
 <div id="meta-fields" hidden><label>${esc(t.metaTitle)}<input id="meta-title" maxlength="200"></label><label>${esc(t.metaDesc)}<textarea id="meta-description" rows="3" maxlength="400"></textarea></label></div>
 <button type="button" class="primary" id="meta-open">${esc(t.open)}</button><p class="status" id="meta-status" role="status"></p>
 <div id="meta-tool"></div>
</section>
</main></body></html>`;
}

function registerWpConnectPage(app){
 // The former audit address leads to the audit tab.
 app.get('/growth/wordpress/link-audit',(req,res)=>res.redirect(302,'/wp-connect#audit'));
 app.get('/wp-connect',(req,res)=>{
  res.set('Cache-Control','private, no-store');
  res.set('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
  const lang=pickLang(req);
  if(!ownerSessionValid(req))return res.status(403).type('html').send('<!doctype html><html lang="'+lang+'"><meta charset="utf-8"><title>WP Connect</title><body style="font:16px system-ui;margin:40px"><h1>WP Connect</h1><p>'+esc(TEXT[lang].ownerOnly)+'</p></body></html>');
  const draft=/^[1-9][0-9]{0,14}$/.test(process.env.WP_CONNECT_TEST_DRAFT_ID||'')?process.env.WP_CONNECT_TEST_DRAFT_ID:null;
  res.type('html').send(page({testDraftId:draft,lang}));
 });
}
module.exports={registerWpConnectPage,TEXT,pickLang};
