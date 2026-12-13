'use strict';
// Owner 2026-12-04: "/audit-process — maak het uitzonderlijk professioneel, kijk naar mijn pages/tools en maak het zo
// aantrekkelijk mogelijk", in all languages (NL, EN-GB, EN-US, ES). Explains the 20-Page Audit: everything Ottmar
// does for the client. No invented numbers, prices or results: only what the product does.

const COPY = {
  nl: {
    title: 'De 20-Page Audit · ContentScale',
    seoTitle: 'SEO- en GEO-audit van 20 pagina’s | ContentScale', focus: 'seo audit',
    metaDesc: 'Ik scoor je 20 belangrijkste pagina’s met de GRAAF ContentScore en geef je een linkplan en een actieplan per URL voor Google en AI-zoekmachines.',
    eyebrow: 'CONTENTSCALE · SEO- EN GEO-AUDIT · 20 PAGINA’S',
    h1: 'Twintig belangrijke pagina’s. Eén helder plan om hoger te komen in Google en geciteerd te worden door AI.',
    sub: 'Ik scoor je belangrijkste pagina’s met de GRAAF ContentScore, neem per URL een beslissing en geef je de exacte volgorde om ze te verbeteren — met live Google- en AI-gegevens als bewijs.',
    ctaChat: 'Vraag je persoonlijke auditlink', ctaCall: 'Plan een gesprek met Ottmar',
    whatEye: 'WAT IK VOOR JE DOE', whatH: 'Alles wat de 20-Page Audit omvat',
    features: [
      ['score', '20 pagina’s gescoord', 'Elke pagina krijgt de GRAAF ContentScore: GRAAF /50, CRAFT /30 en Technical /20 — apart gemeten en opgeteld tot 100.'],
      ['links', 'Interne-linkaudit + linkplan', 'Ik breng in kaart welke pagina’s naar elkaar linken, welke links ontbreken en welke pagina’s geen enkele interne link krijgen.'],
      ['gsc', 'Google Search Console (optioneel)', 'Met GSC prioriteer ik op echte klikken, vertoningen, CTR en posities. Zonder GSC werkt de audit ook.'],
      ['brief', 'Pre-Write Brief en Growth', 'Voor nieuwe pagina’s een brief op basis van de live zoekresultaten; voor bestaande pagina’s een Growth-plan met precies wat er ontbreekt.'],
      ['live', 'Live Google- en AI-intelligentie', 'Ik kijk naar wat Google en AI-systemen nu tonen voor jouw zoekvragen, zodat elke aanbeveling aansluit op de werkelijke zoekresultaten.'],
      ['ai', 'Kans op citatie in 5 AI-systemen', 'ChatGPT, Google AI Overviews / Gemini, Perplexity, Claude en Microsoft Copilot — ik controleer handmatig of je wordt genoemd, aanbevolen of geciteerd.']
    ],
    howEye: 'HOE HET WERKT', howH: 'Van eerste diagnose naar gecontroleerde groei',
    steps: [['1-pagina start', 'Diepgaande controle van één pagina plus inventarisatie van de sitemap.'], ['20-pagina intelligence', 'Pagina’s vergelijken, relaties in kaart brengen en per URL een beslissing nemen.'], ['Implementatieplan', 'Exacte volgorde voor content, techniek, interne links en consolidatie.'], ['Tracker', 'Nulmeting vastleggen, wijzigingen doorvoeren, opnieuw scannen en resultaat meten.']],
    decEye: 'ÉÉN BESLISSING PER URL', decH: 'Elke pagina krijgt een duidelijke behandeling — en wat ontbreekt, wordt geschreven',
    decisions: [['KEEP', 'Werkt goed — laten staan en beschermen.'], ['OPTIMIZE', 'Goede basis — gerichte verbeteringen.'], ['EXPAND', 'Mist onderwerpen of vragen — uitbreiden.'], ['REWRITE', 'Juiste onderwerp, zwakke uitvoering — herschrijven.'], ['MERGE', 'Overlapt met een andere pagina — samenvoegen.'], ['REDIRECT', 'Hoort elders thuis — doorsturen.'], ['REMOVE', 'Voegt niets toe — verwijderen.'], ['WRITE', 'Onderwerp ontbreekt nog — nieuwe pagina schrijven met een Pre-Write Brief.']],
    proofEye: 'BEWIJS EERST', boundaryH: 'Bewijsgrens', boundary: 'Het rapport scheidt altijd wat echt is gescand, wat alleen in de sitemap is gevonden en wat nog verificatie nodig heeft. Geen verzonnen cijfers.',
    gscH: 'GSC is een optionele bewijslaag', gsc: 'Zonder GSC gebruik ik publieke pagina’s en sitemapgegevens. Met GSC zie je welke pagina’s al vraag hebben, waar de snelste winst ligt en wat eerst moet.',
    getEye: 'WAT JE ONTVANGT', getH: 'Een rapport waarmee je meteen aan de slag kunt',
    get: ['Direct antwoord en GRAAF-bevindingen per pagina', 'Sitemap- en paginastructuur', 'Beslissing en aanbevelingen per URL', 'Interne-linkplan en cannibalisatiecontrole', 'Prioriteitenplan voor 90 dagen', 'Hercontrole en voortgang via de Tracker'],
    meEye: 'WIE DE AUDIT DOET', meName: 'Ottmar J.G. Francisca', meRole: 'GEO + SEO Content Architect · bedenker van het GRAAF Framework',
    meText: 'Ik voer elke audit zelf uit en controleer de AI-systemen handmatig. Je spreekt mij rechtstreeks — in het Nederlands, Engels of Spaans.',
    endH: 'Klaar voor je 20-Page Audit?',
    endText: 'Deze pagina legt de werkwijze uit. Om te starten ontvang je een persoonlijke, aparte auditlink. Nog geen link? Vraag hem via de chat. Komt er niet meteen antwoord, laat dan deze pagina en de chat openstaan: het antwoord verschijnt zodra ik beschikbaar ben.',
    langs: 'Taal'
  },
  'en-gb': {
    title: 'The 20-Page Audit · ContentScale',
    seoTitle: '20-Page SEO & GEO Audit | ContentScale', focus: 'seo audit',
    metaDesc: 'I score your 20 most important pages with the GRAAF ContentScore and give you a linking plan and an action plan per URL for Google and AI search.',
    eyebrow: 'CONTENTSCALE · SEO & GEO AUDIT · 20 PAGES',
    h1: 'Twenty important pages. One clear plan to rank higher on Google and get cited by AI.',
    sub: 'I score your most important pages with the GRAAF ContentScore, make a decision for every URL and give you the exact order to improve them — backed by live Google and AI evidence.',
    ctaChat: 'Request your personal audit link', ctaCall: 'Book a call with Ottmar',
    whatEye: 'WHAT I DO FOR YOU', whatH: 'Everything the 20-Page Audit includes',
    features: [
      ['score', '20 pages scored', 'Every page receives the GRAAF ContentScore: GRAAF /50, CRAFT /30 and Technical /20 — measured separately and added up to 100.'],
      ['links', 'Internal link audit + linking plan', 'I map which pages link to each other, which links are missing and which pages receive no internal link at all.'],
      ['gsc', 'Google Search Console (optional)', 'With GSC I prioritise by real clicks, impressions, CTR and positions. The audit also works without GSC.'],
      ['brief', 'Pre-Write Brief and Growth', 'For new pages, a brief built from the live search results; for existing pages, a Growth plan showing exactly what is missing.'],
      ['live', 'Live Google and AI intelligence', 'I look at what Google and AI systems show right now for your searches, so every recommendation matches the real results.'],
      ['ai', 'The chance to be cited in 5 AI systems', 'ChatGPT, Google AI Overviews / Gemini, Perplexity, Claude and Microsoft Copilot — I check manually whether you are mentioned, recommended or cited.']
    ],
    howEye: 'HOW IT WORKS', howH: 'From first diagnosis to controlled growth',
    steps: [['1-page start', 'Deep inspection of one page plus a complete sitemap inventory.'], ['20-page intelligence', 'Compare pages, map relationships and make a decision per URL.'], ['Implementation plan', 'Exact order for content, technical fixes, internal links and consolidation.'], ['Tracker', 'Save the baseline, implement changes, rescan and measure results.']],
    decEye: 'ONE DECISION PER URL', decH: 'Every page gets a clear treatment — and what is missing gets written',
    decisions: [['KEEP', 'Performs well — keep and protect it.'], ['OPTIMISE', 'Good base — targeted improvements.'], ['EXPAND', 'Missing topics or questions — expand it.'], ['REWRITE', 'Right topic, weak execution — rewrite it.'], ['MERGE', 'Overlaps another page — merge them.'], ['REDIRECT', 'Belongs elsewhere — redirect it.'], ['REMOVE', 'Adds nothing — remove it.'], ['WRITE', 'Topic still missing — write a new page from a Pre-Write Brief.']],
    proofEye: 'EVIDENCE FIRST', boundaryH: 'Evidence boundary', boundary: 'The report always separates what was actually scanned, what was only found in the sitemap and what still needs verification. No invented numbers.',
    gscH: 'GSC is an optional evidence layer', gsc: 'Without GSC I use public pages and sitemap data. With GSC you see which pages already have demand, where the quickest gains are and what to do first.',
    getEye: 'WHAT YOU RECEIVE', getH: 'A report you can act on straight away',
    get: ['Direct answer and GRAAF findings per page', 'Sitemap and page architecture', 'Decision and recommendations per URL', 'Internal-link plan and cannibalisation review', 'Prioritised 90-day plan', 'Rescan and progress tracking in the Tracker'],
    meEye: 'WHO DOES THE AUDIT', meName: 'Ottmar J.G. Francisca', meRole: 'GEO + SEO Content Architect · creator of the GRAAF Framework',
    meText: 'I run every audit myself and check the AI systems by hand. You speak with me directly — in English, Dutch or Spanish.',
    endH: 'Ready for your 20-Page Audit?',
    endText: 'This page explains the process. To start, you receive a separate, personal audit link. No link yet? Request it through the chat. If the chat is not answered straight away, keep this page and the chat open: the reply appears as soon as I am available.',
    langs: 'Language'
  },
  es: {
    title: 'La Auditoría de 20 páginas · ContentScale',
    seoTitle: 'Auditoría SEO y GEO de 20 páginas | ContentScale', focus: 'auditoría seo',
    metaDesc: 'Puntúo tus 20 páginas clave con el GRAAF ContentScore y te doy un plan de enlaces y un plan de acción por URL para Google y la búsqueda con IA.',
    eyebrow: 'CONTENTSCALE · AUDITORÍA SEO Y GEO · 20 PÁGINAS',
    h1: 'Veinte páginas importantes. Un plan claro para subir en Google y ser citado por la IA.',
    sub: 'Puntúo tus páginas más importantes con el GRAAF ContentScore, decido qué hacer con cada URL y te doy el orden exacto para mejorarlas, con datos en vivo de Google y de la IA como evidencia.',
    ctaChat: 'Solicita tu enlace personal de auditoría', ctaCall: 'Reserva una llamada con Ottmar',
    whatEye: 'LO QUE HAGO POR TI', whatH: 'Todo lo que incluye la Auditoría de 20 páginas',
    features: [
      ['score', '20 páginas puntuadas', 'Cada página recibe el GRAAF ContentScore: GRAAF /50, CRAFT /30 y Technical /20, medidos por separado y sumados hasta 100.'],
      ['links', 'Auditoría de enlaces internos + plan de enlazado', 'Mapeo qué páginas se enlazan entre sí, qué enlaces faltan y qué páginas no reciben ningún enlace interno.'],
      ['gsc', 'Google Search Console (opcional)', 'Con GSC priorizo según clics, impresiones, CTR y posiciones reales. La auditoría también funciona sin GSC.'],
      ['brief', 'Pre-Write Brief y Growth', 'Para páginas nuevas, un brief basado en los resultados de búsqueda en vivo; para páginas existentes, un plan Growth con exactamente lo que falta.'],
      ['live', 'Inteligencia en vivo de Google y de la IA', 'Analizo lo que Google y los sistemas de IA muestran ahora para tus búsquedas, para que cada recomendación encaje con los resultados reales.'],
      ['ai', 'La posibilidad de ser citado en 5 sistemas de IA', 'ChatGPT, Google AI Overviews / Gemini, Perplexity, Claude y Microsoft Copilot: compruebo manualmente si te mencionan, te recomiendan o te citan.']
    ],
    howEye: 'CÓMO FUNCIONA', howH: 'Del primer diagnóstico al crecimiento controlado',
    steps: [['Inicio con 1 página', 'Inspección profunda de una página e inventario completo del sitemap.'], ['Inteligencia de 20 páginas', 'Comparar páginas, mapear relaciones y decidir qué hacer con cada URL.'], ['Plan de implementación', 'Orden exacto para contenido, técnica, enlaces internos y consolidación.'], ['Tracker', 'Guardar la línea base, aplicar cambios, volver a escanear y medir resultados.']],
    decEye: 'UNA DECISIÓN POR URL', decH: 'Cada página recibe un tratamiento claro, y lo que falta se escribe',
    decisions: [['KEEP', 'Funciona bien: mantenerla y protegerla.'], ['OPTIMIZE', 'Buena base: mejoras concretas.'], ['EXPAND', 'Faltan temas o preguntas: ampliarla.'], ['REWRITE', 'Tema correcto, ejecución débil: reescribirla.'], ['MERGE', 'Se solapa con otra página: fusionarlas.'], ['REDIRECT', 'Pertenece a otro lugar: redirigirla.'], ['REMOVE', 'No aporta nada: eliminarla.'], ['WRITE', 'Falta el tema: escribir una página nueva con un Pre-Write Brief.']],
    proofEye: 'PRIMERO LA EVIDENCIA', boundaryH: 'Límite de la evidencia', boundary: 'El informe siempre distingue entre lo realmente escaneado, lo encontrado solo en el sitemap y lo que aún requiere verificación. Sin cifras inventadas.',
    gscH: 'GSC es una capa de evidencia opcional', gsc: 'Sin GSC uso páginas públicas y datos del sitemap. Con GSC ves qué páginas ya tienen demanda, dónde están las mejoras más rápidas y qué hacer primero.',
    getEye: 'LO QUE RECIBES', getH: 'Un informe con el que puedes actuar de inmediato',
    get: ['Respuesta directa y hallazgos GRAAF por página', 'Sitemap y arquitectura de páginas', 'Decisión y recomendaciones por URL', 'Plan de enlaces internos y revisión de canibalización', 'Plan priorizado de 90 días', 'Nuevo escaneo y seguimiento en el Tracker'],
    meEye: 'QUIÉN HACE LA AUDITORÍA', meName: 'Ottmar J.G. Francisca', meRole: 'GEO + SEO Content Architect · creador del GRAAF Framework',
    meText: 'Hago cada auditoría yo mismo y reviso los sistemas de IA a mano. Hablas conmigo directamente, en español, inglés o neerlandés.',
    endH: '¿Listo para tu Auditoría de 20 páginas?',
    endText: 'Esta página explica el proceso. Para empezar recibes un enlace de auditoría personal y separado. ¿Aún no lo tienes? Solicítalo por el chat. Si no hay respuesta inmediata, deja abiertos esta página y el chat: la respuesta aparecerá en cuanto esté disponible.',
    langs: 'Idioma'
  }
};

function copyFor(lang) {
  if (lang === 'en-us') {
    return JSON.parse(JSON.stringify(COPY['en-gb'])
      .replace(/OPTIMISE/g, 'OPTIMIZE').replace(/prioritise/g, 'prioritize').replace(/Prioritised/g, 'Prioritized')
      .replace(/cannibalisation/g, 'cannibalization'));
  }
  return COPY[lang] || COPY['en-gb'];
}

const esc = v => String(v == null ? '' : v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const ICONS = {
  score: '<circle cx="12" cy="12" r="9"/><path d="M12 12l4-4"/><path d="M12 3v2M3 12h2M19 12h2"/>',
  links: '<path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1"/>',
  gsc: '<path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/>',
  brief: '<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4M9 12h7M9 16h5"/>',
  live: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/><path d="M8 11h6M11 8v6"/>',
  ai: '<path d="M12 3l2.2 5.3L20 9l-4.4 3.8L17 18.5 12 15.6 7 18.5l1.4-5.7L4 9l5.8-.7z"/>'
};

function heroArt() {
  // 20 page tiles that are scored one after another; links draw between them; five AI badges pulse.
  const tiles = [];
  for (let i = 0; i < 20; i++) {
    const col = i % 5, row = Math.floor(i / 5), x = 18 + col * 66, y = 22 + row * 62;
    const tone = ['#34d399', '#fbbf24', '#f87171', '#60a5fa'][(i * 7) % 4];
    tiles.push('<g class="t" style="animation-delay:' + (i * 0.12).toFixed(2) + 's"><rect x="' + x + '" y="' + y + '" width="52" height="46" rx="8" fill="#0d1a2b" stroke="#24364d"/><rect x="' + (x + 8) + '" y="' + (y + 10) + '" width="30" height="5" rx="2.5" fill="#334155"/><rect x="' + (x + 8) + '" y="' + (y + 20) + '" width="22" height="4" rx="2" fill="#1e293b"/><circle class="d" cx="' + (x + 42) + '" cy="' + (y + 34) + '" r="5" fill="' + tone + '"/></g>');
  }
  const links = '<g class="ln" fill="none" stroke="#7dd3fc" stroke-width="1.6" stroke-linecap="round"><path d="M70 45 C 110 45,110 107,150 107"/><path d="M202 107 C 240 107,240 169,280 169"/><path d="M84 231 C 130 231,140 169,150 169"/><path d="M268 45 C 300 70,300 90,280 107"/></g>';
  const ai = ['ChatGPT', 'Gemini', 'Perplexity', 'Claude', 'Copilot'].map((n, i) => '<g class="ab" style="animation-delay:' + (2.6 + i * 0.25).toFixed(2) + 's"><rect x="' + (6 + i * 68) + '" y="276" width="62" height="22" rx="11" fill="#0b2233" stroke="#22d3ee"/><text x="' + (37 + i * 68) + '" y="291" text-anchor="middle" font-size="9.5" font-weight="800" fill="#a5f3fc" font-family="Inter,Arial">' + n + '</text></g>').join('');
  return '<svg viewBox="0 0 352 304" role="img" aria-label="20 pages scored, linked and checked in 5 AI systems">' + tiles.join('') + links + ai + '</svg>';
}

// Owner 2026-12-04: "discoverable voor google?" — indexable, canonical per language, social cards and structured data
// that only states what the page itself says (a service offered by Ottmar; no ratings, prices or numbers).
function seoHead(c, lang, url, htmlLang, serviceType = 'SEO and GEO content audit') {
  const og = { nl: 'nl_NL', 'en-gb': 'en_GB', 'en-us': 'en_US', es: 'es_ES' }[lang] || 'en_US';
  const img = 'https://app.contentscale.site/blog/images/ottmar-francisca.jpg';
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebPage', '@id': url + '#webpage', url, name: c.seoTitle, description: c.metaDesc, inLanguage: htmlLang,
        isPartOf: { '@type': 'WebSite', name: 'ContentScale', url: 'https://app.contentscale.site/' },
        breadcrumb: { '@id': url + '#breadcrumb' }, about: { '@id': url + '#service' } },
      { '@type': 'Service', '@id': url + '#service', name: c.whatH, serviceType, description: c.sub,
        provider: { '@id': url + '#ottmar' }, areaServed: 'Worldwide', availableLanguage: ['nl', 'en', 'es'],
        hasOfferCatalog: { '@type': 'OfferCatalog', name: c.whatH, itemListElement: c.features.map(f => ({ '@type': 'Offer', itemOffered: { '@type': 'Service', name: f[1], description: f[2] } })) } },
      { '@type': 'Person', '@id': url + '#ottmar', name: c.meName, jobTitle: c.meRole.split(' · ')[0], image: img, knowsLanguage: ['nl', 'en', 'es'],
        worksFor: { '@type': 'Organization', name: 'ContentScale', url: 'https://contentscale.site/' } },
      { '@type': 'BreadcrumbList', '@id': url + '#breadcrumb', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'ContentScale', item: 'https://app.contentscale.site/' },
        { '@type': 'ListItem', position: 2, name: c.title.split(' · ')[0], item: url }] }
    ]
  };
  return '<meta property="og:type" content="website"><meta property="og:site_name" content="ContentScale"><meta property="og:locale" content="' + og + '">'
    + '<meta property="og:title" content="' + esc(c.seoTitle) + '"><meta property="og:description" content="' + esc(c.metaDesc) + '"><meta property="og:url" content="' + url + '"><meta property="og:image" content="' + img + '">'
    + '<meta name="twitter:card" content="summary"><meta name="twitter:title" content="' + esc(c.seoTitle) + '"><meta name="twitter:description" content="' + esc(c.metaDesc) + '"><meta name="twitter:image" content="' + img + '">'
    + '<script type="application/ld+json">' + JSON.stringify(ld).replace(/</g, '\\u003c') + '</script>';
}

// Shared by the 20-Page Audit page and the Pre-Write Brief Intelligence page (src/prewrite-process-page.cjs).
// opts: base ('/audit-process'), art (hero SVG), serviceType (structured data), ctas (c, openChat) → buttons HTML.
function renderProcessPage(c, lang, opts) {
  const base = opts.base;
  const url = 'https://app.contentscale.site' + base + '/' + lang;
  const htmlLang = lang === 'en-gb' ? 'en-GB' : (lang === 'en-us' ? 'en-US' : lang);
  const langLink = (code, label) => '<a class="' + (lang === code ? 'on' : '') + '" href="' + base + '/' + code + '"' + (lang === code ? ' aria-current="page"' : '') + '>' + label + '</a>';
  const features = c.features.map((f, i) => '<article class="feat rv" style="--d:' + (i * 0.07).toFixed(2) + 's"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + (opts.icons || ICONS)[f[0]] + '</svg></span><h3>' + esc(f[1]) + '</h3><p>' + esc(f[2]) + '</p></article>').join('');
  const steps = c.steps.map((s, i) => '<li class="rv" style="--d:' + (i * 0.1).toFixed(2) + 's"><b>' + (i + 1) + '</b><h3>' + esc(s[0]) + '</h3><p>' + esc(s[1]) + '</p></li>').join('');
  const decisions = c.decisions.map((d, i) => '<div class="dec rv" style="--d:' + (i * 0.05).toFixed(2) + 's"><code class="k' + i + '">' + esc(d[0]) + '</code><span>' + esc(d[1]) + '</span></div>').join('');
  const get = c.get.map(x => '<li>' + esc(x) + '</li>').join('');
  const css = `*{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;color:#e8eef9;font:16px/1.65 Inter,"Segoe UI",system-ui,sans-serif;background:radial-gradient(1100px 600px at 85% -10%,rgba(37,99,235,.22),transparent),radial-gradient(900px 500px at -10% 30%,rgba(124,58,237,.14),transparent),#05070d}
a{color:#7dd3fc}.wrap{max-width:1140px;margin:auto;padding:22px 22px 70px}
.nav{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}.logo{display:flex;align-items:center;gap:10px;font-weight:900;letter-spacing:.02em}.logo i{display:grid;place-items:center;width:38px;height:38px;border-radius:11px;background:linear-gradient(135deg,#7c3aed,#2563eb);font-style:normal;color:#fff;font-size:15px}
.langs{display:flex;gap:6px}.langs a{color:#bae6fd;text-decoration:none;border:1px solid #2b3a52;padding:6px 10px;border-radius:9px;font-size:12px;font-weight:800}.langs a.on{background:#2563eb;border-color:#2563eb;color:#fff}
.hero{display:grid;grid-template-columns:1.08fr .92fr;gap:40px;align-items:center;padding:56px 0 30px}.eye{color:#67e8f9;font-size:11px;font-weight:900;letter-spacing:.16em}
h1{font-size:clamp(32px,4.6vw,54px);line-height:1.06;letter-spacing:-.02em;margin:12px 0 16px}h1 span{background:linear-gradient(90deg,#a78bfa,#60a5fa,#22d3ee);-webkit-background-clip:text;background-clip:text;color:transparent}
.sub{color:#b6c3d8;font-size:18px;max-width:600px;margin:0 0 26px}.ctas{display:flex;gap:12px;flex-wrap:wrap}
.btn{display:inline-flex;align-items:center;gap:9px;border:0;border-radius:12px;padding:14px 20px;font:800 15px Inter,system-ui,sans-serif;cursor:pointer;text-decoration:none;transition:transform .15s,box-shadow .15s}.btn.p{background:linear-gradient(90deg,#7c3aed,#2563eb);color:#fff;box-shadow:0 12px 30px rgba(79,70,229,.35)}.btn.s{background:transparent;color:#7dd3fc;border:1px solid #2f6f8f}.btn:hover{transform:translateY(-2px)}
.art{position:relative;padding:22px;border:1px solid #213149;border-radius:24px;background:linear-gradient(145deg,rgba(13,23,38,.9),rgba(8,13,22,.9));box-shadow:0 30px 80px rgba(0,0,0,.45);animation:float 7s ease-in-out infinite}.art svg{display:block;width:100%;height:auto}
.art .t{opacity:.25;animation:tile .5s ease-out forwards}.art .d{transform-box:fill-box;transform-origin:center;animation:dot 2.4s ease-in-out infinite}.art .ln path{stroke-dasharray:240;stroke-dashoffset:240;animation:draw 1.6s 2.4s ease-out forwards}.art .ab{opacity:0;animation:pop .5s ease-out forwards}
section.blk{margin-top:70px}.blk>.eye{display:block}.blk h2{font-size:clamp(26px,3.2vw,38px);line-height:1.12;letter-spacing:-.01em;margin:10px 0 26px;max-width:760px}
.feats{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}.feat{padding:24px;border:1px solid #1f2f45;border-radius:18px;background:linear-gradient(160deg,#0c1626,#080e18);transition:border-color .2s,transform .2s}.feat:hover{border-color:#3b82f6;transform:translateY(-3px)}
.feat .ic{display:grid;place-items:center;width:44px;height:44px;border-radius:12px;background:rgba(96,165,250,.12);color:#93c5fd;margin-bottom:14px}.feat .ic svg{width:24px;height:24px}.feat h3{font-size:17px;margin:0 0 6px}.feat p{margin:0;color:#aebcd1;font-size:14.5px}
.feat:nth-child(6){background:linear-gradient(160deg,#0b2233,#080e18);border-color:#155e75}.feat:nth-child(6) .ic{background:rgba(34,211,238,.14);color:#67e8f9}
.steps{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(4,1fr);gap:16px;position:relative}.steps:before{content:"";position:absolute;left:24px;right:24px;top:23px;height:2px;background:linear-gradient(90deg,#7c3aed,#2563eb,#22d3ee);transform-origin:left;transform:scaleX(0);animation:grow 1.6s .3s ease-out forwards}
.steps li{position:relative}.steps b{position:relative;display:grid;place-items:center;width:48px;height:48px;border-radius:50%;background:#0b1626;border:2px solid #3b82f6;color:#fff;font-size:18px;box-shadow:0 0 0 6px #05070d}.steps h3{font-size:17px;margin:14px 0 4px}.steps p{margin:0;color:#aebcd1;font-size:14.5px}
.decs{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:10px}.dec{display:flex;gap:12px;align-items:center;padding:14px 16px;border:1px solid #1f2f45;border-radius:14px;background:#0a1421}.dec code{flex:none;min-width:92px;text-align:center;padding:5px 8px;border-radius:8px;font:900 12px "DM Mono",ui-monospace,monospace;letter-spacing:.05em}.dec span{color:#c6d2e3;font-size:14px}
.k0{background:#052e16;color:#86efac}.k1{background:#0c2a4a;color:#93c5fd}.k2{background:#1e1b4b;color:#c4b5fd}.k3{background:#3b2a06;color:#fcd34d}.k4{background:#2b1a3a;color:#f0abfc}.k5{background:#0b3442;color:#67e8f9}.k6{background:#3a0f12;color:#fca5a5}.k7{background:#052e2b;color:#5eead4}
.two{display:grid;grid-template-columns:1fr 1fr;gap:16px}.card{padding:26px;border:1px solid #1f2f45;border-radius:18px;background:#0a1421}.card h3{font-size:19px;margin:0 0 8px}.card p{margin:0;color:#b6c3d8}.card.ev{background:linear-gradient(150deg,#2a2209,#0a1421);border-color:#5b4a12}.card.ev h3{color:#fde68a}.card.gs{background:linear-gradient(150deg,#082f49,#0a1421);border-color:#155e75}.card.gs h3{color:#7dd3fc}
.get{display:grid;grid-template-columns:repeat(2,1fr);gap:10px 26px;list-style:none;margin:0;padding:0}.get li{position:relative;padding:12px 0 12px 34px;border-bottom:1px solid #16243a;color:#dbe6f5}.get li:before{content:"✓";position:absolute;left:0;top:11px;display:grid;place-items:center;width:22px;height:22px;border-radius:50%;background:#064e3b;color:#6ee7b7;font-size:12px;font-weight:900}
.me{display:grid;grid-template-columns:150px 1fr;gap:28px;align-items:center;padding:30px;border:1px solid #23344d;border-radius:22px;background:linear-gradient(140deg,#0d1828,#080e18)}.me img{width:150px;height:150px;border-radius:50%;object-fit:cover;border:3px solid #67e8f9;box-shadow:0 0 0 8px rgba(103,232,249,.08)}.me h3{font-size:24px;margin:4px 0 2px}.me .role{color:#93c5fd;font-weight:700;margin:0 0 10px}.me p{color:#b6c3d8;margin:0}
.end{margin-top:70px;padding:44px;border-radius:26px;text-align:center;background:radial-gradient(600px 260px at 50% 0,rgba(255,255,255,.12),transparent),linear-gradient(135deg,#4c1d95,#1d4ed8);box-shadow:0 30px 80px rgba(37,99,235,.3)}.end h2{font-size:clamp(26px,3.2vw,38px);margin:0 0 10px}.end p{max-width:720px;margin:0 auto 22px;color:#e0e7ff}.end .btn.p{background:#fff;color:#3b0764;box-shadow:none}.end .btn.s{color:#fff;border-color:rgba(255,255,255,.5)}.end .ctas{justify-content:center}
.foot{margin-top:26px;text-align:center;color:#64748b;font-size:12px}
.rv{opacity:0;transform:translateY(16px)}.rv.in{opacity:1;transform:none;transition:opacity .6s ease var(--d,0s),transform .6s ease var(--d,0s)}
@keyframes float{0%,100%{transform:translateY(0)}50%{transform:translateY(-8px)}}@keyframes tile{to{opacity:1}}@keyframes dot{0%,100%{transform:scale(1)}50%{transform:scale(1.35)}}@keyframes draw{to{stroke-dashoffset:0}}@keyframes pop{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}@keyframes grow{to{transform:scaleX(1)}}
@media(max-width:920px){.hero{grid-template-columns:1fr;padding-top:34px}.feats{grid-template-columns:1fr 1fr}.steps{grid-template-columns:1fr 1fr}.steps:before{display:none}.two,.get{grid-template-columns:1fr}}
@media(max-width:560px){.wrap{padding:16px 16px 50px}.feats,.steps{grid-template-columns:1fr}.me{grid-template-columns:1fr;text-align:center}.me img{margin:auto}.end{padding:30px 20px}.btn{width:100%;justify-content:center}}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}.rv{opacity:1;transform:none}.art .t,.art .ab{opacity:1}.art .ln path{stroke-dashoffset:0}.steps:before{transform:none}}`;
  const reveal = '<script>(function(){var els=document.querySelectorAll(".rv");if(!("IntersectionObserver" in window)){els.forEach(function(e){e.classList.add("in")});return}var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add("in");io.unobserve(e.target)}})},{threshold:.15});els.forEach(function(e){io.observe(e)})})();</script>';
  const openChat = "if(window.Tawk_API&&Tawk_API.maximize)Tawk_API.maximize();";
  const h1 = esc(c.h1).replace(/^([^.]+\.)/, '$1<span>').replace(/$/, '</span>');
  return '<!doctype html><html lang="' + htmlLang + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="index,follow,max-image-preview:large"><title>' + esc(c.seoTitle) + '</title><meta name="description" content="' + esc(c.metaDesc) + '">'
    + '<link rel="canonical" href="' + url + '">' + seoHead(c, lang, url, htmlLang, opts.serviceType) + [['nl', 'nl'], ['en-GB', 'en-gb'], ['en-US', 'en-us'], ['es', 'es'], ['x-default', 'en-us']].map(([h, l]) => '<link rel="alternate" hreflang="' + h + '" href="https://app.contentscale.site' + base + '/' + l + '">').join('')
    + '<style>' + css + '</style></head><body><main class="wrap">'
    + '<header class="nav"><div class="logo"><i>CS</i>ContentScale</div><nav class="langs" aria-label="' + esc(c.langs) + '">' + langLink('nl', 'NL') + langLink('en-gb', 'EN-UK') + langLink('en-us', 'EN-US') + langLink('es', 'ES') + '</nav></header>'
    + '<section class="hero"><div><div class="eye">' + esc(c.eyebrow) + '</div><h1>' + h1 + '</h1><p class="sub">' + esc(c.sub) + '</p><div class="ctas">' + opts.ctas(c, openChat) + '</div></div><div class="art">' + opts.art + '</div></section>'
    + '<section class="blk"><span class="eye">' + esc(c.whatEye) + '</span><h2>' + esc(c.whatH) + '</h2><div class="feats">' + features + '</div></section>'
    + '<section class="blk"><span class="eye">' + esc(c.howEye) + '</span><h2>' + esc(c.howH) + '</h2><ol class="steps">' + steps + '</ol></section>'
    + '<section class="blk"><span class="eye">' + esc(c.decEye) + '</span><h2>' + esc(c.decH) + '</h2><div class="decs">' + decisions + '</div></section>'
    + '<section class="blk"><span class="eye">' + esc(c.proofEye) + '</span><div class="two" style="margin-top:16px"><div class="card ev rv"><h3>' + esc(c.boundaryH) + '</h3><p>' + esc(c.boundary) + '</p></div><div class="card gs rv" style="--d:.1s"><h3>' + esc(c.gscH) + '</h3><p>' + esc(c.gsc) + '</p></div></div></section>'
    + '<section class="blk"><span class="eye">' + esc(c.getEye) + '</span><h2>' + esc(c.getH) + '</h2><ul class="get">' + get + '</ul></section>'
    + '<section class="blk"><span class="eye">' + esc(c.meEye) + '</span><div class="me rv" style="margin-top:16px"><img src="/blog/images/ottmar-francisca.jpg" alt="' + esc(c.meName) + '" width="150" height="150" loading="lazy"><div><h3>' + esc(c.meName) + '</h3><p class="role">' + esc(c.meRole) + '</p><p>' + esc(c.meText) + '</p></div></div></section>'
    + '<section class="end"><h2>' + esc(c.endH) + '</h2><p>' + esc(c.endText) + '</p><div class="ctas">' + opts.ctas(c, openChat) + '</div></section>'
    + '<div class="foot">ContentScale · GRAAF Framework · ' + esc(c.eyebrow.replace(/^CONTENTSCALE · /, '')) + '</div></main>'
    + reveal
    + '<script type="text/javascript">(function(w,d){if(w.__csTawkLoading||d.querySelector(\'script[data-cs-tawk]\'))return;w.__csTawkLoading=true;w.Tawk_API=w.Tawk_API&&typeof w.Tawk_API===\'object\'?w.Tawk_API:{};w.Tawk_LoadStart=new Date();var s=d.createElement(\'script\');s.async=true;s.src=\'https://embed.tawk.to/68cac7f84318b419244f3308/default\';s.charset=\'UTF-8\';s.crossOrigin=\'anonymous\';s.setAttribute(\'data-cs-tawk\',\'1\');s.onerror=function(){w.__csTawkLoading=false;s.remove();};(d.head||d.documentElement).appendChild(s);})(window,document);</script>'
    + '<script src="https://app.contentscale.site/badge-loader.js?v=5"></script><script src="https://app.contentscale.site/consent-widget.js?v=1"></script></body></html>';
}

const auditCtas = (c, openChat) => '<button type="button" class="btn p" onclick="' + openChat + '">' + esc(c.ctaChat) + ' →</button><a class="btn s" href="https://calendly.com/aioeditors" target="_blank" rel="noopener noreferrer">' + esc(c.ctaCall) + '</a>';

function renderAuditProcessPage(lang) {
  return renderProcessPage(copyFor(lang), lang, { base: '/audit-process', art: heroArt(), serviceType: 'SEO and GEO content audit', ctas: auditCtas });
}

module.exports = { renderAuditProcessPage, renderProcessPage, copyFor, COPY, esc };
