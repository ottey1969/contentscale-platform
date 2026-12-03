'use strict';
// WP Connect: one owner-only screen for the WordPress tools (owner 2026-12-03: "netjes en professioneel, maar ook handig en
// simpel", like WPVibe but with ContentScale's safe workflow; the tools leave the Free Growth page). The tools themselves
// (public/wp-connect-preview.js) and their APIs are unchanged; public/wp-connect.js arranges them in tabs.
const {ownerSessionValid}=require('./owner-session.cjs');

const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
// Texts per page language (owner 2026-12-03: "Engels, Nederlands en Spaans").
const TEXT={
 nl:{tagline:'by ContentScale · veilige WordPress-wijzigingen met bewijs',tabs:['Overzicht','Verbinden','Linkaudit','Interne links','SEO-titel en beschrijving'],
  h1:'WordPress-wijzigingen, veilig en controleerbaar',lead:'WP Connect plaatst alleen wat je hebt goedgekeurd, maakt eerst een back-up en controleert daarna de openbare pagina.',
  steps:[['Voorstel','ContentScale onderzoekt de pagina en stelt een wijziging voor.'],['Jouw goedkeuring','Je ziet precies wat er verandert en keurt het goed.'],['Back-up','Voor elke wijziging wordt de pagina in WordPress bewaard.'],['Publiceer','Pas na jouw bevestiging wordt de wijziging geplaatst.'],['Controle en herstel','De gewone openbare pagina wordt gecontroleerd; herstel blijft per pagina mogelijk.']],
  todo:'Wat wil je doen?',cards:[['Een WordPress-site verbinden','Met een Application Password, versleuteld opgeslagen.'],['Een linkaudit maken','Voor een klantsite: alleen openbare pagina\'s, met CSV.'],['Interne links plaatsen','Vanuit een Free Growth-rapport van je NL-site.'],['SEO-titel en beschrijving','Voorvertoning en goedkeuring van een voorstel.']],
  connectH:'Een WordPress-site verbinden',connectLead:'Installeer de plugin <b>ContentScale Connect</b> op de site. Maak in WordPress onder Gebruikers → Profiel een Application Password aan voor een aparte gebruiker met bewerkrechten. Je normale wachtwoord gebruik je hier nooit.',connectBtn:'WordPress-site verbinden',connectNote:'Het wachtwoord wordt versleuteld opgeslagen en komt nooit in een adres, logbestand of de browser.',
  auditH:'Linkaudit voor een klantsite',auditLead:'Leest alleen openbare pagina\'s. Geen WordPress-inlog van de klant nodig, en er wordt niets gewijzigd.',
  linksH:'Interne links plaatsen',linksLead:'Open een Free Growth-rapport van nl.contentscale.site. Je kiest de links, keurt ze goed en bevestigt; daarna worden ze met back-up geplaatst en gecontroleerd.',linksLabel:'Link naar het Free Growth-rapport',open:'Openen',
  metaH:'SEO-titel en beschrijving',metaLead:'Open een Free Pre-Write-brief of een Free Growth-rapport over een bestaande pagina. Je ziet de huidige en de voorgestelde waarden voordat er iets verandert.',metaLabel:'Link naar de brief of het rapport',metaTitle:'Nieuwe SEO-titel (optioneel)',metaDesc:'Nieuwe metabeschrijving (optioneel)',
  ownerOnly:'Alleen voor de eigenaar. Log in via Free Growth als beheerder en open deze pagina opnieuw.'},
 en:{tagline:'by ContentScale · safe WordPress changes with proof',tabs:['Overview','Connect','Link audit','Internal links','SEO title and description'],
  h1:'WordPress changes, safe and verifiable',lead:'WP Connect only places what you approved, makes a backup first and then checks the public page.',
  steps:[['Proposal','ContentScale researches the page and proposes a change.'],['Your approval','You see exactly what changes and approve it.'],['Backup','Before every change the page is saved in WordPress.'],['Publish','The change is placed only after you confirm.'],['Check and restore','The normal public page is checked; restore stays available per page.']],
  todo:'What do you want to do?',cards:[['Connect a WordPress site','With an Application Password, stored encrypted.'],['Make a link audit','For a client site: public pages only, with CSV.'],['Place internal links','From a Free Growth report of your NL site.'],['SEO title and description','Preview and approve a proposal.']],
  connectH:'Connect a WordPress site',connectLead:'Install the <b>ContentScale Connect</b> plugin on the site. In WordPress, under Users → Profile, create an Application Password for a separate user with editing rights. Never use your normal password here.',connectBtn:'Connect WordPress site',connectNote:'The password is stored encrypted and never appears in an address, a log file or the browser.',
  auditH:'Link audit for a client site',auditLead:'Reads public pages only. No WordPress login from the client is needed, and nothing is changed.',
  linksH:'Place internal links',linksLead:'Open a Free Growth report of nl.contentscale.site. You choose the links, approve them and confirm; then they are placed with a backup and checked.',linksLabel:'Link to the Free Growth report',open:'Open',
  metaH:'SEO title and description',metaLead:'Open a Free Pre-Write brief or a Free Growth report about an existing page. You see the current and the proposed values before anything changes.',metaLabel:'Link to the brief or the report',metaTitle:'New SEO title (optional)',metaDesc:'New meta description (optional)',
  ownerOnly:'Owner only. Sign in through Free Growth as admin and open this page again.'},
 es:{tagline:'by ContentScale · cambios seguros en WordPress, con pruebas',tabs:['Resumen','Conectar','Auditoría de enlaces','Enlaces internos','Título y descripción SEO'],
  h1:'Cambios en WordPress, seguros y verificables',lead:'WP Connect solo coloca lo que has aprobado, hace primero una copia de seguridad y después comprueba la página pública.',
  steps:[['Propuesta','ContentScale analiza la página y propone un cambio.'],['Tu aprobación','Ves exactamente qué cambia y lo apruebas.'],['Copia de seguridad','Antes de cada cambio la página se guarda en WordPress.'],['Publicar','El cambio se coloca solo después de tu confirmación.'],['Control y restauración','Se comprueba la página pública normal; la restauración sigue disponible por página.']],
  todo:'¿Qué quieres hacer?',cards:[['Conectar un sitio WordPress','Con una contraseña de aplicación, guardada cifrada.'],['Hacer una auditoría de enlaces','Para el sitio de un cliente: solo páginas públicas, con CSV.'],['Colocar enlaces internos','Desde un informe de Free Growth de tu sitio NL.'],['Título y descripción SEO','Vista previa y aprobación de una propuesta.']],
  connectH:'Conectar un sitio WordPress',connectLead:'Instala el plugin <b>ContentScale Connect</b> en el sitio. En WordPress, en Usuarios → Perfil, crea una contraseña de aplicación para un usuario aparte con permisos de edición. Nunca uses aquí tu contraseña normal.',connectBtn:'Conectar sitio WordPress',connectNote:'La contraseña se guarda cifrada y nunca aparece en una dirección, un registro ni el navegador.',
  auditH:'Auditoría de enlaces para el sitio de un cliente',auditLead:'Solo lee páginas públicas. El cliente no necesita dar acceso a WordPress y no se cambia nada.',
  linksH:'Colocar enlaces internos',linksLead:'Abre un informe de Free Growth de nl.contentscale.site. Eliges los enlaces, los apruebas y confirmas; después se colocan con copia de seguridad y se comprueban.',linksLabel:'Enlace al informe de Free Growth',open:'Abrir',
  metaH:'Título y descripción SEO',metaLead:'Abre un brief de Free Pre-Write o un informe de Free Growth sobre una página existente. Ves los valores actuales y los propuestos antes de que cambie nada.',metaLabel:'Enlace al brief o al informe',metaTitle:'Nuevo título SEO (opcional)',metaDesc:'Nueva meta descripción (opcional)',
  ownerOnly:'Solo para el propietario. Inicia sesión en Free Growth como administrador y vuelve a abrir esta página.'}
};
const TAB_IDS=['overview','connect','audit','links','metadata'];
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
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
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
pre{white-space:pre-wrap;overflow-wrap:anywhere}table{border-collapse:collapse;width:100%}td,th{border:1px solid var(--line);padding:6px;text-align:left;vertical-align:top}
</style>
<script src="/wp-connect-i18n.js?v=1" defer></script><script src="/wp-connect-preview.js?v=wp-connect-i18n" defer></script><script src="/wp-connect.js?v=2" defer></script></head>
<body><header><div class="in"><div class="brand">WP <span>Connect</span></div><div class="by">${esc(t.tagline)}</div><div class="langs" aria-label="Language">${LANGS.map(code=>`<a data-lang="${code}" href="/wp-connect?lang=${code}"${code===lang?' aria-current="true"':''}>${code.toUpperCase()}</a>`).join(' · ')}</div></div>
<nav role="tablist" aria-label="WP Connect">${TAB_IDS.map((id,i)=>`<button role="tab" id="t-${id}" data-tab="${id}" aria-controls="tab-${id}" aria-selected="${i===0}">${esc(t.tabs[i])}</button>`).join('')}</nav></header>
<main>
<section role="tabpanel" id="tab-overview" aria-labelledby="t-overview">
 <h1>${esc(t.h1)}</h1>
 <p class="lead">${esc(t.lead)}</p>
 <ol class="steps">${t.steps.map(([title,text],i)=>`<li><b>${i+1}. ${esc(title)}</b>${esc(text)}</li>`).join('')}</ol>
 <h2>${esc(t.todo)}</h2>
 <div class="cards">
  ${['connect','audit','links','metadata'].map((go,i)=>`<button type="button" data-go="${go}"><b>${esc(t.cards[i][0])}</b><span class="note">${esc(t.cards[i][1])}</span></button>`).join('\n  ')}
 </div>
</section>
<section role="tabpanel" id="tab-connect" aria-labelledby="t-connect" hidden>
 <h2>${esc(t.connectH)}</h2>
 <p class="lead">${t.connectLead}</p>
 <p><a class="primary" href="/growth/wordpress/connect" target="_blank" rel="noopener">${esc(t.connectBtn)}</a></p>
 <p class="note">${esc(t.connectNote)}</p>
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
