'use strict';
// Owner 2026-12-13: "make a page for pre write brief intelligence and follow this example /audit-process/en-us", "see in the
// code what its all about", "i offer free intelligent research". Same design as the 20-Page Audit page (shared renderer in
// src/audit-process-page.cjs), in NL, EN-GB, EN-US and ES. Every statement describes what the Pre-Write code does:
// existing-page check first (prewrite-existing-page.cjs), live Google research for the chosen market (prewrite-local-serp.cjs),
// Google's own customer questions (prewrite-customer-question.cjs), AI answers pasted or Perplexity checked automatically
// (free-prewrite.cjs), official sources and attributable statements (prewrite-official-queries.cjs, prewrite-expert-queries.cjs),
// numbers only with a source page (prewrite-numeric-claims.cjs), competitors research only (prewrite-competitor-links.cjs),
// the live page checked against the brief (prewrite-implementation.cjs). Free: one brief per person per week (free-prewrite.cjs).
const { renderProcessPage, esc } = require('./audit-process-page.cjs');

const COPY = {
  nl: {
    title: 'Pre-Write Brief Intelligence · ContentScale',
    seoTitle: 'Gratis Pre-Write Brief: zoekwoord- en AI-onderzoek | ContentScale', focus: 'pre-write brief',
    metaDesc: 'Gratis onderzoek voor één zoekwoord: de live Google-resultaten, echte klantvragen en wat AI-systemen antwoorden en citeren, als brief voor uw schrijver.',
    eyebrow: 'CONTENTSCALE · PRE-WRITE BRIEF INTELLIGENCE · GRATIS',
    h1: 'Eerst onderzoeken, dan schrijven. Weet wat Google toont, wat AI-systemen citeren en wat uw pagina nodig heeft, vóór het eerste woord.',
    sub: 'Vul één zoekwoord of klantvraag in. De Pre-Write Brief onderzoekt de live Google-resultaten in uw markt, de echte klantvragen en wat AI-systemen antwoorden, en maakt daar één beslissing en een paginaplan van dat uw schrijver kan volgen. Gratis: één brief per persoon per week.',
    ctaFree: 'Start uw gratis onderzoek', ctaChat: 'Stel een vraag in de chat', ctaCall: 'Plan een gesprek met Ottmar',
    whatEye: 'WAT HET ONDERZOEK DOET', whatH: 'Alles wat de Pre-Write Brief voor u uitzoekt',
    features: [
      ['existing', 'Eerst uw bestaande pagina’s', 'Voordat er iets nieuws wordt gepland, kijkt de brief of uw site al een pagina heeft voor dezelfde zoekintentie. Zo ja, dan is het advies die pagina uit te breiden, zodat u niet met uzelf concurreert.'],
      ['live', 'Live Google-onderzoek voor uw markt', 'Het onderzoek gebruikt het land en de taal die u kiest, en leest wat de pagina’s die nu ranken behandelen en wat ze missen.'],
      ['questions', 'Echte klantvragen', 'De eigen vragen van Google voor uw markt (“Mensen vragen ook” en gerelateerde zoekopdrachten) laten zien wat mensen echt vragen. De beste vraag wordt aan de AI-systemen gesteld.'],
      ['ai', 'Wat AI-systemen antwoorden en citeren', 'Plak de antwoorden van ChatGPT, Google AI Overviews / Gemini, Perplexity, Claude of Copilot; zonder geplakte antwoorden worden Google AI, Perplexity en Claude automatisch gecontroleerd. U ziet welke bronnen ze citeren en wat nodig is om geciteerd te worden.'],
      ['evidence', 'Alleen controleerbaar bewijs', 'Officiële bronnen (overheid, norminstanties, officiële documentatie) en uitspraken die u kunt toeschrijven. Een prijs, percentage of maat staat er alleen met een bronpagina waarop het staat; anders staat er “controleer dit eerst”.'],
      ['brief', 'Een paginaplan dat uw schrijver kan volgen', 'H1, SEO-titel, metabeschrijving en adres, het openingsantwoord, de secties op volgorde met aantal woorden, zinnen die AI-systemen kunnen citeren, vragen om te beantwoorden en interne links.']
    ],
    howEye: 'HOE HET WERKT', howH: 'Van één zoekwoord naar een brief die klaar is om te schrijven',
    steps: [['Zoekwoord en markt', 'Vul een zoekwoord of klantvraag in, het zoekland en de taal. Uw website is optioneel.'], ['Live onderzoek', 'Google-resultaten, klantvragen, AI-antwoorden en officiële bronnen voor precies die markt.'], ['Eén beslissing en een plan', 'Een bestaande pagina uitbreiden of een nieuwe maken, met het complete plan voor de schrijver.'], ['Schrijven, publiceren, controleren', 'Kopieer of download de brief voor een schrijver of een AI. Na publicatie kan de live pagina tegen de brief worden gecontroleerd.']],
    decEye: 'EERST ÉÉN BESLISSING', decH: 'Elke brief begint met wat u moet doen, vóór het paginaplan',
    decisions: [['NIEUW', 'Nog geen pagina voor deze zoekintentie: maak er een op het voorgestelde adres.'], ['EXPAND', 'Er is al een pagina voor dezelfde intentie: breid die uit in plaats van ermee te concurreren.'], ['OPTIMIZE', 'De pagina bestaat en behandelt het onderwerp: gerichte verbeteringen.'], ['ONDERZOEK', 'Nog geen website: het volledige onderzoek, zonder advies voor een specifieke pagina.']],
    proofEye: 'BEWIJS EERST', boundaryH: 'Concurrenten zijn alleen onderzoek', boundary: 'Pagina’s die op dezelfde zoekopdracht ranken worden bestudeerd op wat ze behandelen en missen, maar nooit als link voorgesteld. Externe links gaan alleen naar officiële en primaire bronnen.',
    gscH: 'Geen verzonnen cijfers', gsc: 'Bedragen, percentages en maten staan er alleen als een gecontroleerde bronpagina ze bevat. AI-antwoorden tellen alleen als echt antwoord; bronnen die alleen uit een AI-antwoord komen, staan als niet gecontroleerd gemarkeerd.',
    getEye: 'WAT U ONTVANGT', getH: 'Een brief die u meteen aan een schrijver of een AI kunt geven',
    get: ['De beslissing: welke pagina uitbreiden, of welk nieuw adres maken', 'H1, SEO-titel, metabeschrijving en adres', 'Openingsantwoord, kernpunten en snelle feiten met bronnen', 'Paginaplan: secties op volgorde met aantal woorden', 'Overzicht van concurrenten en AI-systemen: wat ze hebben, missen en citeren', 'Vragen om te beantwoorden, interne links en gecontroleerde externe bronnen'],
    meEye: 'WIE ERACHTER ZIT', meName: 'Ottmar J.G. Francisca', meRole: 'GEO + SEO Content Architect · bedenker van het GRAAF Framework',
    meText: 'Vragen over uw brief, of hulp nodig bij de volgende stap? U spreekt mij rechtstreeks, in het Nederlands, Engels of Spaans.',
    endH: 'Start uw gratis onderzoek',
    endText: 'Eén gratis brief per persoon per week. Vul uw zoekwoord in, kies de markt en ontvang het onderzoek en het paginaplan. Hulp nodig bij het schrijven of een volledige audit? Vraag het in de chat of plan een gesprek.',
    langs: 'Taal'
  },
  'en-gb': {
    title: 'Pre-Write Brief Intelligence · ContentScale',
    seoTitle: 'Free Pre-Write Brief: Keyword & AI Search Research | ContentScale', focus: 'pre-write brief',
    metaDesc: 'Free research for one keyword: the live Google results, real customer questions and what AI systems answer and cite, turned into a brief for your writer.',
    eyebrow: 'CONTENTSCALE · PRE-WRITE BRIEF INTELLIGENCE · FREE',
    h1: 'Research first, then write. Know what Google shows, what AI systems cite and what your page needs, before the first word.',
    sub: 'Enter one keyword or customer question. The Pre-Write Brief researches the live Google results in your market, the real customer questions and what AI systems answer, and turns it into one decision and a page plan your writer can follow. Free: one brief per person per week.',
    ctaFree: 'Start your free research', ctaChat: 'Ask a question in the chat', ctaCall: 'Book a call with Ottmar',
    whatEye: 'WHAT THE RESEARCH DOES', whatH: 'Everything the Pre-Write Brief finds out for you',
    features: [
      ['existing', 'Your existing pages first', 'Before anything new is planned, the brief checks whether your site already has a page for the same search intent. If it does, the advice is to expand that page, so you never compete with yourself.'],
      ['live', 'Live Google research for your market', 'The research uses the country and language you choose, and reads what the pages that rank today cover and what they miss.'],
      ['questions', 'Real customer questions', 'Google’s own questions for your market (People also ask and related searches) show what people really ask. The best one is the question put to the AI systems.'],
      ['ai', 'What AI systems answer and cite', 'Paste the answers of ChatGPT, Google AI Overviews / Gemini, Perplexity, Claude or Copilot; without pasted answers, Google AI, Perplexity and Claude are checked automatically. You see which sources they cite and what it takes to be cited.'],
      ['evidence', 'Verifiable evidence only', 'Official sources (government, standards bodies, official documentation) and statements that can be attributed. A price, percentage or measurement only appears with a source page that contains it; otherwise it says “check this first”.'],
      ['brief', 'A page plan your writer can follow', 'H1, SEO title, meta description and address, the opening answer, the sections in order with word counts, sentences AI systems can quote, questions to answer and internal links.']
    ],
    howEye: 'HOW IT WORKS', howH: 'From one keyword to a brief that is ready to write',
    steps: [['Keyword and market', 'Enter a keyword or customer question, the search country and the language. Your website is optional.'], ['Live research', 'Google results, customer questions, AI answers and official sources for exactly that market.'], ['One decision and a plan', 'Expand an existing page or create a new one, with the complete plan for the writer.'], ['Write, publish, check', 'Copy or download the brief for a writer or an AI. After publishing, the live page can be checked against the brief.']],
    decEye: 'ONE DECISION FIRST', decH: 'Every brief opens with what to do, before the page plan',
    decisions: [['NEW PAGE', 'No page for this search intent yet: create one at the proposed address.'], ['EXPAND', 'A page for the same intent exists: expand it instead of competing with it.'], ['OPTIMISE', 'The page exists and covers the topic: targeted improvements.'], ['RESEARCH', 'No website yet: the full research, without advice for a specific page.']],
    proofEye: 'EVIDENCE FIRST', boundaryH: 'Competitors are research only', boundary: 'Pages that rank for the same search are studied for what they cover and what they miss, but never proposed as a link. External links only go to official and primary sources.',
    gscH: 'No invented numbers', gsc: 'Amounts, percentages and measurements only appear when a verified source page contains them. AI answers count only when they are real answers; sources that come only from an AI answer are marked as not verified.',
    getEye: 'WHAT YOU RECEIVE', getH: 'A brief you can hand to a writer or an AI straight away',
    get: ['The decision: which page to expand, or which new address to create', 'H1, SEO title, meta description and address', 'Opening answer, key takeaways and quick facts with sources', 'Page plan: sections in order with word counts', 'Competitor and AI-system overview: what they have, miss and cite', 'Questions to answer, internal links and verified external sources'],
    meEye: 'WHO IS BEHIND IT', meName: 'Ottmar J.G. Francisca', meRole: 'GEO + SEO Content Architect · creator of the GRAAF Framework',
    meText: 'Questions about your brief, or help with the next step? You speak with me directly, in English, Dutch or Spanish.',
    endH: 'Start your free research',
    endText: 'One free brief per person per week. Enter your keyword, choose the market and receive the research and the page plan. Want help with the writing or a full audit? Ask in the chat or book a call.',
    langs: 'Language'
  },
  es: {
    title: 'Pre-Write Brief Intelligence · ContentScale',
    seoTitle: 'Pre-Write Brief gratis: investigación de palabras clave e IA | ContentScale', focus: 'pre-write brief',
    metaDesc: 'Investigación gratuita para una palabra clave: los resultados de Google en vivo, las preguntas reales y lo que responden y citan los sistemas de IA, en un brief.',
    eyebrow: 'CONTENTSCALE · PRE-WRITE BRIEF INTELLIGENCE · GRATIS',
    h1: 'Primero investigar, después escribir. Sepa qué muestra Google, qué citan los sistemas de IA y qué necesita su página, antes de la primera palabra.',
    sub: 'Escriba una palabra clave o la pregunta de un cliente. El Pre-Write Brief investiga los resultados de Google en vivo en su mercado, las preguntas reales de los clientes y lo que responden los sistemas de IA, y lo convierte en una decisión y un plan de página que su redactor puede seguir. Gratis: un brief por persona y semana.',
    ctaFree: 'Empiece su investigación gratuita', ctaChat: 'Haga una pregunta en el chat', ctaCall: 'Reserve una llamada con Ottmar',
    whatEye: 'LO QUE HACE LA INVESTIGACIÓN', whatH: 'Todo lo que el Pre-Write Brief investiga por usted',
    features: [
      ['existing', 'Primero sus páginas existentes', 'Antes de planificar algo nuevo, el brief comprueba si su web ya tiene una página para la misma intención de búsqueda. Si la tiene, el consejo es ampliarla, para que no compita consigo mismo.'],
      ['live', 'Investigación de Google en vivo para su mercado', 'La investigación usa el país y el idioma que elija, y analiza qué cubren y qué no cubren las páginas que posicionan hoy.'],
      ['questions', 'Preguntas reales de los clientes', 'Las propias preguntas de Google para su mercado (“Otras preguntas de los usuarios” y búsquedas relacionadas) muestran lo que la gente pregunta de verdad. La mejor es la pregunta que se hace a los sistemas de IA.'],
      ['ai', 'Lo que responden y citan los sistemas de IA', 'Pegue las respuestas de ChatGPT, Google AI Overviews / Gemini, Perplexity, Claude o Copilot; sin respuestas pegadas, Google AI, Perplexity y Claude se comprueban automáticamente. Verá qué fuentes citan y qué hace falta para ser citado.'],
      ['evidence', 'Solo evidencia comprobable', 'Fuentes oficiales (administraciones, organismos de normalización, documentación oficial) y declaraciones que se pueden atribuir. Un precio, un porcentaje o una medida solo aparece con una página de origen que lo contiene; si no, dice “compruébelo primero”.'],
      ['brief', 'Un plan de página que su redactor puede seguir', 'H1, título SEO, meta descripción y dirección, la respuesta inicial, las secciones en orden con número de palabras, frases que los sistemas de IA pueden citar, preguntas que responder y enlaces internos.']
    ],
    howEye: 'CÓMO FUNCIONA', howH: 'De una palabra clave a un brief listo para escribir',
    steps: [['Palabra clave y mercado', 'Escriba una palabra clave o pregunta, el país de búsqueda y el idioma. Su web es opcional.'], ['Investigación en vivo', 'Resultados de Google, preguntas de clientes, respuestas de IA y fuentes oficiales para ese mercado exacto.'], ['Una decisión y un plan', 'Ampliar una página existente o crear una nueva, con el plan completo para el redactor.'], ['Escribir, publicar, comprobar', 'Copie o descargue el brief para un redactor o una IA. Tras publicar, la página en vivo se puede comprobar con el brief.']],
    decEye: 'PRIMERO, UNA DECISIÓN', decH: 'Cada brief empieza por lo que hay que hacer, antes del plan de página',
    decisions: [['NUEVA', 'Aún no hay página para esta intención: créela en la dirección propuesta.'], ['EXPAND', 'Ya existe una página para la misma intención: amplíela en lugar de competir con ella.'], ['OPTIMIZE', 'La página existe y trata el tema: mejoras concretas.'], ['INVESTIGACIÓN', 'Aún sin web: la investigación completa, sin consejo para una página concreta.']],
    proofEye: 'PRIMERO LA EVIDENCIA', boundaryH: 'La competencia es solo investigación', boundary: 'Las páginas que posicionan para la misma búsqueda se estudian por lo que cubren y lo que les falta, pero nunca se proponen como enlace. Los enlaces externos solo van a fuentes oficiales y primarias.',
    gscH: 'Sin cifras inventadas', gsc: 'Los importes, porcentajes y medidas solo aparecen cuando una página de origen verificada los contiene. Las respuestas de IA solo cuentan si son respuestas reales; las fuentes que solo vienen de una respuesta de IA se marcan como no verificadas.',
    getEye: 'LO QUE RECIBE', getH: 'Un brief que puede dar a un redactor o a una IA de inmediato',
    get: ['La decisión: qué página ampliar o qué dirección nueva crear', 'H1, título SEO, meta descripción y dirección', 'Respuesta inicial, puntos clave y datos rápidos con fuentes', 'Plan de página: secciones en orden con número de palabras', 'Resumen de la competencia y de los sistemas de IA: qué tienen, qué les falta y qué citan', 'Preguntas que responder, enlaces internos y fuentes externas verificadas'],
    meEye: 'QUIÉN ESTÁ DETRÁS', meName: 'Ottmar J.G. Francisca', meRole: 'GEO + SEO Content Architect · creador del GRAAF Framework',
    meText: '¿Preguntas sobre su brief o ayuda con el siguiente paso? Habla conmigo directamente, en español, inglés o neerlandés.',
    endH: 'Empiece su investigación gratuita',
    endText: 'Un brief gratuito por persona y semana. Escriba su palabra clave, elija el mercado y reciba la investigación y el plan de página. ¿Quiere ayuda con la redacción o una auditoría completa? Pregunte en el chat o reserve una llamada.',
    langs: 'Idioma'
  }
};

function copyFor(lang, weekly = require('./free-weekly-limit.cjs').perWeek('FREE_PREWRITE')) {
  const base = lang === 'en-us' ? JSON.parse(JSON.stringify(COPY['en-gb']).replace(/OPTIMISE/g, 'OPTIMIZE')) : COPY[lang] || COPY['en-gb'];
  if (weekly === 1) return base;
  const notice = !weekly ? '' : lang === 'nl' ? weekly + ' gratis briefs per persoon per week.' :
    lang === 'es' ? weekly + ' briefs gratuitos por persona y semana.' : weekly + ' free briefs per person per week.';
  return { ...base, sub: [base.sub.replace(/ (Gratis|Free): [^.]+\.$/, ''), notice].filter(Boolean).join(' '),
    endText: [notice, base.endText.replace(/^[^.]+\. /, '')].filter(Boolean).join(' ') };
}

const ICONS = {
  existing: '<path d="M4 4h10l4 4v12H4z"/><path d="M14 4v4h4"/><path d="M8 14l2 2 4-4"/>',
  live: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/><path d="M8 11h6M11 8v6"/>',
  questions: '<path d="M4 5h16v11H9l-5 4z"/><path d="M10 9a2 2 0 113 1.7c-.7.4-1 .8-1 1.5M12 14.5v.1"/>',
  ai: '<path d="M12 3l2.2 5.3L20 9l-4.4 3.8L17 18.5 12 15.6 7 18.5l1.4-5.7L4 9l5.8-.7z"/>',
  evidence: '<path d="M12 3l7 3v6c0 4.4-3 7.6-7 9-4-1.4-7-4.6-7-9V6z"/><path d="M9 12l2 2 4-4"/>',
  brief: '<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4M9 12h7M9 16h5"/>'
};

// Hero: a keyword is typed, Google results and AI systems are read, and the brief builds up line by line.
function heroArt() {
  const rows = [0, 1, 2, 3, 4].map(i => '<g class="t" style="animation-delay:' + (0.8 + i * 0.15).toFixed(2) + 's"><rect x="16" y="' + (74 + i * 34) + '" width="150" height="26" rx="7" fill="#0d1a2b" stroke="#24364d"/><rect x="26" y="' + (82 + i * 34) + '" width="' + (70 + (i * 23) % 50) + '" height="4" rx="2" fill="#60a5fa"/><rect x="26" y="' + (90 + i * 34) + '" width="' + (100 - (i * 17) % 40) + '" height="3" rx="1.5" fill="#334155"/></g>').join('');
  const brief = [0, 1, 2, 3, 4, 5, 6].map(i => '<rect class="bl" style="animation-delay:' + (2.4 + i * 0.18).toFixed(2) + 's" x="' + (i === 0 ? 206 : 214) + '" y="' + (96 + i * 20) + '" width="' + [100, 112, 90, 118, 80, 104, 70][i] + '" height="' + (i === 0 ? 7 : 5) + '" rx="2.5" fill="' + (i === 0 ? '#c4b5fd' : '#475569') + '"/>').join('');
  const ai = ['ChatGPT', 'Gemini', 'Perplexity', 'Claude', 'Copilot'].map((n, i) => '<g class="ab" style="animation-delay:' + (1.6 + i * 0.2).toFixed(2) + 's"><rect x="' + (6 + i * 68) + '" y="276" width="62" height="22" rx="11" fill="#0b2233" stroke="#22d3ee"/><text x="' + (37 + i * 68) + '" y="291" text-anchor="middle" font-size="9.5" font-weight="800" fill="#a5f3fc" font-family="Inter,Arial">' + n + '</text></g>').join('');
  return '<svg viewBox="0 0 352 304" role="img" aria-label="A keyword researched in Google and AI systems, turned into a brief">'
    + '<rect x="16" y="16" width="320" height="38" rx="12" fill="#0b1626" stroke="#3b82f6"/><circle cx="36" cy="35" r="7" fill="none" stroke="#93c5fd" stroke-width="2"/><path d="M41 40l5 5" stroke="#93c5fd" stroke-width="2" stroke-linecap="round"/>'
    + '<rect class="kw" x="54" y="31" width="150" height="8" rx="4" fill="#e2e8f0"/><rect class="cur" x="210" y="27" width="2" height="16" fill="#67e8f9"/>'
    + rows
    + '<g class="ln" fill="none" stroke="#7dd3fc" stroke-width="1.6" stroke-linecap="round"><path d="M166 120 C 182 120,182 150,198 150"/><path d="M166 222 C 182 222,182 190,198 190"/></g>'
    + '<rect x="198" y="74" width="138" height="186" rx="12" fill="#0d1828" stroke="#7c3aed"/><text x="214" y="90" font-size="8" font-weight="900" fill="#a78bfa" font-family="Inter,Arial" letter-spacing="1">BRIEF</text>'
    + brief + ai + '</svg>';
}

const ctas = lang => (c, openChat) => '<a class="btn p" href="/free-pre-write?lang=' + (lang.startsWith('en') ? 'en' : lang) + '">' + esc(c.ctaFree) + ' →</a>'
  + '<button type="button" class="btn s" onclick="' + openChat + '">' + esc(c.ctaChat) + '</button>'
  + '<a class="btn s" href="https://calendly.com/aioeditors" target="_blank" rel="noopener noreferrer">' + esc(c.ctaCall) + '</a>';

// Extra animation for this hero: the keyword is typed, the cursor blinks and the brief lines appear.
const EXTRA_CSS = '<style>.art .kw{transform-box:fill-box;transform-origin:left;transform:scaleX(0);animation:type 1.1s .2s steps(14) forwards}.art .cur{animation:blink 1s steps(1) infinite}.art .bl{transform-box:fill-box;transform-origin:left;transform:scaleX(0);animation:line .5s ease-out forwards}@keyframes type{to{transform:scaleX(1)}}@keyframes blink{50%{opacity:0}}@keyframes line{to{transform:scaleX(1)}}@media(prefers-reduced-motion:reduce){.art .kw,.art .bl{transform:none}}</style>';

function renderPrewriteProcessPage(lang) {
  const html = renderProcessPage(copyFor(lang), lang, { base: '/pre-write-intelligence', art: heroArt(), icons: ICONS, serviceType: 'Keyword, search and AI answer research for content', ctas: ctas(lang) });
  return html.replace('</head>', EXTRA_CSS + '</head>');
}

module.exports = { renderPrewriteProcessPage, copyFor, COPY };
