'use strict';
// WP Connect: one owner-only screen for the WordPress tools (owner 2026-12-03: "netjes en professioneel, maar ook handig en
// simpel", like WPVibe but with ContentScale's safe workflow; the tools leave the Free Growth page). The tools themselves
// (public/wp-connect-preview.js) and their APIs are unchanged; public/wp-connect.js arranges them in tabs.
const {ownerSessionValid}=require('./owner-session.cjs');

const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const STEPS=[
 ['1','Voorstel','ContentScale onderzoekt de pagina en stelt een wijziging voor.'],
 ['2','Jouw goedkeuring','Je ziet precies wat er verandert en keurt het goed.'],
 ['3','Back-up','Voor elke wijziging wordt de pagina in WordPress bewaard.'],
 ['4','Publiceer','Pas na jouw bevestiging wordt de wijziging geplaatst.'],
 ['5','Controle en herstel','De gewone openbare pagina wordt gecontroleerd; herstel blijft per pagina mogelijk.']];
const TABS=[['overview','Overzicht'],['connect','Verbinden'],['audit','Linkaudit'],['links','Interne links'],['metadata','SEO-titel en beschrijving']];

function page({testDraftId}={}){
 return `<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>WP Connect · ContentScale</title>
<style>
:root{--ink:#172337;--muted:#52627a;--line:#dbe3ec;--bg:#f6f8fb;--accent:#2457d6;--soft:#eef3ff}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
header{background:#fff;border-bottom:1px solid var(--line)}header .in{max-width:980px;margin:auto;padding:18px 24px;display:flex;align-items:baseline;gap:14px;flex-wrap:wrap}
.brand{font-weight:800;font-size:20px}.brand span{color:var(--accent)}.by{color:var(--muted);font-size:14px}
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
<script src="/wp-connect-preview.js?v=wp-connect" defer></script><script src="/wp-connect.js?v=1" defer></script></head>
<body><header><div class="in"><div class="brand">WP <span>Connect</span></div><div class="by">by ContentScale · veilige WordPress-wijzigingen met bewijs</div></div>
<nav role="tablist" aria-label="WP Connect">${TABS.map(([id,label],i)=>`<button role="tab" id="t-${id}" data-tab="${id}" aria-controls="tab-${id}" aria-selected="${i===0}">${label}</button>`).join('')}</nav></header>
<main>
<section role="tabpanel" id="tab-overview" aria-labelledby="t-overview">
 <h1>WordPress-wijzigingen, veilig en controleerbaar</h1>
 <p class="lead">WP Connect plaatst alleen wat je hebt goedgekeurd, maakt eerst een back-up en controleert daarna de openbare pagina.</p>
 <ol class="steps">${STEPS.map(([n,t,d])=>`<li><b>${n}. ${esc(t)}</b>${esc(d)}</li>`).join('')}</ol>
 <h2>Wat wil je doen?</h2>
 <div class="cards">
  <button type="button" data-go="connect"><b>Een WordPress-site verbinden</b><span class="note">Met een Application Password, versleuteld opgeslagen.</span></button>
  <button type="button" data-go="audit"><b>Een linkaudit maken</b><span class="note">Voor een klantsite: alleen openbare pagina's, met CSV.</span></button>
  <button type="button" data-go="links"><b>Interne links plaatsen</b><span class="note">Vanuit een Free Growth-rapport van je NL-site.</span></button>
  <button type="button" data-go="metadata"><b>SEO-titel en beschrijving</b><span class="note">Voorvertoning en goedkeuring van een voorstel.</span></button>
 </div>
</section>
<section role="tabpanel" id="tab-connect" aria-labelledby="t-connect" hidden>
 <h2>Een WordPress-site verbinden</h2>
 <p class="lead">Installeer de plugin <b>ContentScale Connect</b> op de site. Maak in WordPress onder Gebruikers → Profiel een Application Password aan voor een aparte gebruiker met bewerkrechten. Je normale wachtwoord gebruik je hier nooit.</p>
 <p><a class="primary" href="/growth/wordpress/connect" target="_blank" rel="noopener">WordPress-site verbinden</a></p>
 <p class="note">Het wachtwoord wordt versleuteld opgeslagen en komt nooit in een adres, logbestand of de browser.</p>
</section>
<section role="tabpanel" id="tab-audit" aria-labelledby="t-audit" hidden>
 <h2>Linkaudit voor een klantsite</h2>
 <p class="lead">Leest alleen openbare pagina's. Geen WordPress-inlog van de klant nodig, en er wordt niets gewijzigd.</p>
 <div id="audit-tool"></div>
</section>
<section role="tabpanel" id="tab-links" aria-labelledby="t-links" hidden>
 <h2>Interne links plaatsen</h2>
 <p class="lead">Open een Free Growth-rapport van nl.contentscale.site. Je kiest de links, keurt ze goed en zegt "publiceer"; daarna worden ze met back-up geplaatst en gecontroleerd.</p>
 <label>Link naar het Free Growth-rapport<input id="links-report" type="url" placeholder="https://app.contentscale.site/free-growth/r/…?k=…" autocomplete="off"></label>
 <button type="button" class="primary" id="links-open">Openen</button><p class="status" id="links-status" role="status"></p>
 <div id="links-tool"></div>
</section>
<section role="tabpanel" id="tab-metadata" aria-labelledby="t-metadata" hidden${testDraftId?` data-test-draft="${esc(testDraftId)}"`:''}>
 <h2>SEO-titel en beschrijving</h2>
 <p class="lead">Open een Free Pre-Write-brief of een Free Growth-rapport over een bestaande pagina. Je ziet de huidige en de voorgestelde waarden voordat er iets verandert.</p>
 <label>Link naar de brief of het rapport<input id="meta-source" type="url" placeholder="https://app.contentscale.site/free-pre-write/r#… of …/free-growth/r/…?k=…" autocomplete="off"></label>
 <div id="meta-fields" hidden><label>Nieuwe SEO-titel (optioneel)<input id="meta-title" maxlength="200"></label><label>Nieuwe metabeschrijving (optioneel)<textarea id="meta-description" rows="3" maxlength="400"></textarea></label></div>
 <button type="button" class="primary" id="meta-open">Openen</button><p class="status" id="meta-status" role="status"></p>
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
  if(!ownerSessionValid(req))return res.status(403).type('html').send('<!doctype html><html lang="nl"><meta charset="utf-8"><title>WP Connect</title><body style="font:16px system-ui;margin:40px"><h1>WP Connect</h1><p>Alleen voor de eigenaar. Log in via Free Growth als beheerder en open deze pagina opnieuw.</p></body></html>');
  const draft=/^[1-9][0-9]{0,14}$/.test(process.env.WP_CONNECT_TEST_DRAFT_ID||'')?process.env.WP_CONNECT_TEST_DRAFT_ID:null;
  res.type('html').send(page({testDraftId:draft}));
 });
}
module.exports={registerWpConnectPage};
