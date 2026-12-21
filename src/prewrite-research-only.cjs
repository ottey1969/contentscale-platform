'use strict';
// Research only (no website) and the public report's language.
//
// Owner 2026-12-14, after the review by the requester of the brief "Doorzichtig en transparant zeil":
// - Buying intent ("commercial, wants to buy") with a stand-alone guide page fights its own analysis: the ranking pages
//   are shops. The buying guide goes on the category page first; a new page only when there is none. (Owner chose
//   "Koopgids-advies".) Without a website the brief cannot see that category page, so it says so.
// - A Dutch or Spanish report had English rules, reasons and intent labels.

const langOf = b => { const l = String(b && b.language || '').slice(0, 2).toLowerCase(); return l === 'nl' || l === 'es' ? l : 'en'; };
const BUYING = /^(?:commercial|transactional)$/;
const buyingIntent = b => { const si = b && b.search_intent || {}; return BUYING.test(String(si.primary || si.auto_detected || '').toLowerCase()); };
const pathOf = b => {
  const s = String(b && b.meta_package && b.meta_package.url_slug || '').trim().replace(/^https?:\/\/[^/]+/i, '');
  if (!s) return '';
  return ('/' + s.replace(/^\/+|\/+$/g, '') + '/').replace(/^\/\/$/, '');
};

const ADVICE = {
  en: {
    reason: p => 'Research only, with buying intent: people who search this want to buy, or compare just before buying. If you sell this product, put this buying guide on your category page, below the products, and expand that page. Create a new page' + (p ? ' at ' + p : '') + ' only if you have no category page for this product. No website was given, so your existing pages were not checked.',
    step: p => 'Do you sell this product? Then put this buying guide below the products on your category page and expand that page. If you have no category page for this product, create a new page' + (p ? ' at ' + p : '') + '.',
    links: 'No website was given, so internal links were not searched. Add them by hand.',
    instructions: 'RESEARCH ONLY — buying intent: put this buying guide on your category page for this product; create a new page at the proposed path only if you have none.'
  },
  nl: {
    reason: p => 'Alleen onderzoek, met koopintentie: wie hierop zoekt wil kopen, of vergelijkt vlak voor de aankoop. Verkoopt u dit product, zet deze koopgids dan op uw categoriepagina, onder de producten, en breid die pagina uit. Maak alleen een nieuwe pagina' + (p ? ' op ' + p : '') + ' als u geen categoriepagina voor dit product hebt. Er is geen website opgegeven, dus uw bestaande pagina’s zijn niet gecontroleerd.',
    step: p => 'Verkoopt u dit product? Zet deze koopgids dan onder de producten op uw categoriepagina en breid die pagina uit. Hebt u geen categoriepagina voor dit product, maak dan een nieuwe pagina' + (p ? ' op ' + p : '') + '.',
    links: 'Er is geen website opgegeven, dus interne links zijn niet gezocht. Voeg ze zelf toe.',
    instructions: 'ALLEEN ONDERZOEK — koopintentie: zet deze koopgids op uw categoriepagina voor dit product; maak alleen een nieuwe pagina op het voorgestelde pad als u die niet hebt.'
  },
  es: {
    reason: p => 'Solo investigación, con intención de compra: quien busca esto quiere comprar, o compara justo antes de comprar. Si vende este producto, ponga esta guía de compra en su página de categoría, debajo de los productos, y amplíe esa página. Cree una página nueva' + (p ? ' en ' + p : '') + ' solo si no tiene una página de categoría para este producto. No se indicó ningún sitio web, así que no se revisaron sus páginas existentes.',
    step: p => '¿Vende este producto? Entonces ponga esta guía de compra debajo de los productos en su página de categoría y amplíe esa página. Si no tiene una página de categoría para este producto, cree una página nueva' + (p ? ' en ' + p : '') + '.',
    links: 'No se indicó ningún sitio web, así que no se buscaron enlaces internos. Añádalos usted mismo.',
    instructions: 'SOLO INVESTIGACIÓN — intención de compra: ponga esta guía de compra en su página de categoría para este producto; cree una página nueva en la ruta propuesta solo si no la tiene.'
  }
};
// The model's own "create the new page" step.
const NEW_PAGE_STEP = /^\s*(?:creëer|creeer|maak|create|build|cree|crea)\b.{0,40}\b(?:nieuwe|new|nueva)\s+(?:pagina|page|página)\b/i;

// Google shows shops (owner 2026-12-14, "Paginatype uit Google"): the page type from the SERP, with its count.
const shopSerp = b => !!(b && b.intent_plan && b.intent_plan.page_type === 'category_page');
const SERP_COUNT = {
  en: (n, of) => `In the search results, ${n} of the ${of} recognised pages are shop, category or product pages.`,
  nl: (n, of) => `In de zoekresultaten staan ${n} van de ${of} herkende pagina’s als webshop-, categorie- of productpagina.`,
  es: (n, of) => `En los resultados de búsqueda, ${n} de las ${of} páginas reconocidas son de tienda, categoría o producto.`
};
const NO_SELL = {
  en: 'Put this buying guide on your category page for this product, below the products. If you do not sell this product, a stand-alone guide has little chance among these shops.',
  nl: 'Zet deze koopgids op uw categoriepagina voor dit product, onder de producten. Verkoopt u dit product niet, dan maakt een losse gids weinig kans tussen deze webshops.',
  es: 'Ponga esta guía de compra en su página de categoría para este producto, debajo de los productos. Si no vende este producto, una guía independiente tiene pocas posibilidades entre estas tiendas.'
};
const serpCount = b => { const p = b.intent_plan || {}; return shopSerp(b) && p.serp_pages_seen ? SERP_COUNT[langOf(b)](p.serp_shop_pages, p.serp_pages_seen) + ' ' : ''; };

// Live brief 2026-12-20: serpPlacement ran before brief.language was set, so a Dutch report got the English notice.
// The caller's language is used when the brief has none yet.
function withLanguage(b, language) {
  if (b && typeof b === 'object' && !b.language && language) b.language = String(language).toLowerCase().slice(0, 5);
  return b;
}
// A brief saved before that fix: the English (or other-language) internal-links notice in the report's language.
function localizeLinkNotice(b, lang) {
  const internal = b && b.link_research && b.link_research.internal;
  if (!internal || typeof internal.reason !== 'string') return b;
  const l = ['en', 'nl', 'es'].includes(String(lang || '').slice(0, 2)) ? String(lang).slice(0, 2) : langOf(b);
  if (Object.values(ADVICE).some(t => t.links === internal.reason.trim())) internal.reason = ADVICE[l].links;
  return b;
}
function researchOnlyAdvice(b, language) {
  if (!b || typeof b !== 'object' || !b.research_only) return b;
  withLanguage(b, language);
  const t = ADVICE[langOf(b)];
  const internal = b.link_research && b.link_research.internal;
  if (internal && typeof internal === 'object' && !(Number(internal.targets_selected) > 0) && !(Array.isArray(b.internal_link_targets) && b.internal_link_targets.length)) internal.reason = t.links;
  if (!buyingIntent(b) && !shopSerp(b)) return b;
  const p = pathOf(b), placed = b.content_decision && b.content_decision.placement === 'CATEGORY_PAGE_FIRST';
  b.content_decision = Object.assign({}, b.content_decision, { placement: 'CATEGORY_PAGE_FIRST', reason: serpCount(b) + t.reason(p) });
  if (placed) return b;
  if (Array.isArray(b.action_plan)) {
    const i = b.action_plan.findIndex(a => a && typeof a.action === 'string' && NEW_PAGE_STEP.test(a.action));
    if (i >= 0) b.action_plan[i] = Object.assign({}, b.action_plan[i], { action: t.step(p) });
    else b.action_plan.unshift({ step: 1, action: t.step(p), priority: 'high' });
    b.action_plan = b.action_plan.map((a, n) => a && typeof a === 'object' && 'step' in a ? Object.assign({}, a, { step: n + 1 }) : a);
  }
  return b;
}
// With a website: a new page among shops becomes the category page; expanding an existing page stays as it is.
function serpPlacement(b, language) {
  if (!b || typeof b !== 'object') return b;
  withLanguage(b, language);
  if (b.research_only) return researchOnlyAdvice(b);
  const d = b.content_decision || {};
  if (!shopSerp(b) || String(d.recommended_treatment || '').toUpperCase() !== 'CREATE_NEW_PAGE' || d.placement === 'CATEGORY_PAGE_FIRST') return b;
  const reason = String(d.reason || '').trim();
  b.content_decision = Object.assign({}, d, { placement: 'CATEGORY_PAGE_FIRST', reason: (reason ? reason.replace(/([^.!?])$/, '$1.') + ' ' : '') + serpCount(b) + NO_SELL[langOf(b)] });
  return b;
}
// What Google shows, for the generator: a buying guide on a category page, not a long stand-alone article.
function serpFormatPrompt(f) {
  const n = Number(f && f.shop_count) || 0, of = Number(f && f.rows_seen) || 0;
  if (!(f && (f.primary === 'category_page' || f.primary === 'product_page'))) return '';
  return `\n\nSERP FORMAT: ${n} of the ${of} recognised top results are shop, category or product pages. Google shows pages where people buy. `
    + 'Plan the content as a buying guide that sits on a category page, below the products: concise, scannable sections that help the reader choose '
    + '(criteria, a comparison table, the frequently asked questions), not a long stand-alone article. Keep target_words modest per section, and do not put '
    + '"guide" in the H1 or title of a page that sells.';
}
const researchInstructions = (b, fallback) => b && b.content_decision && b.content_decision.placement === 'CATEGORY_PAGE_FIRST'
  ? String(fallback || '').replace(/^[^\n]*/, ADVICE[langOf(b)].instructions) : fallback;

// ── The report in the brief's language ───────────────────────────────────────
const INTENT = {
  nl: { informational: 'informatief', commercial: 'commercieel', transactional: 'transactioneel', navigational: 'navigatie' },
  es: { informational: 'informativa', commercial: 'comercial', transactional: 'transaccional', navigational: 'de navegación' }
};
const EXACT = {
  'Only VERIFIED Claims & Facts or owner-provided brand facts may be asserted as client facts. Competitor facts are research only.': [
    'Alleen gecontroleerde claims en feiten, of merkfeiten die de eigenaar heeft opgegeven, mogen als feit over de klant worden genoemd. Feiten van concurrenten zijn alleen onderzoek.',
    'Solo las afirmaciones y datos verificados, o los datos de marca que indicó el propietario, pueden presentarse como hechos del cliente. Los datos de la competencia son solo investigación.'],
  'Unsupported quantified/performance claims were removed from paste-ready fields. Verify them in Claims & Facts, then regenerate.': [
    'Getallen en prestatieclaims zonder bron zijn uit de tekst om te plakken gehaald. Controleer ze eerst en maak de brief daarna opnieuw.',
    'Las cifras y afirmaciones de rendimiento sin fuente se han quitado del texto para pegar. Compruébelas primero y vuelva a generar el brief.'],
  'Every quantified/performance claim in paste-ready fields matched a VERIFIED Claims & Facts record, or no such claim was generated.': [
    'Elk getal en elke prestatieclaim in de tekst om te plakken heeft een gecontroleerde bron, of er is geen zo’n claim gemaakt.',
    'Cada cifra y afirmación de rendimiento del texto para pegar tiene una fuente verificada, o no se generó ninguna.'],
  'Internal targets are reader-facing same-domain pages. Sitemap/XML/robots/feed/wp-json URLs are discovery inputs only.': [
    'Interne links gaan naar leesbare pagina’s op dezelfde website. Sitemap-, XML-, robots-, feed- en wp-json-adressen dienen alleen om pagina’s te vinden.',
    'Los enlaces internos van a páginas legibles del mismo sitio. Las direcciones de sitemap, XML, robots, feed y wp-json solo sirven para encontrar páginas.'],
  'Every external exact_url is server-validated against URLs discovered during current Prewrite research.': [
    'Elk extern adres is door de server gecontroleerd tegen de adressen die bij dit onderzoek zijn gevonden.',
    'Cada dirección externa la ha comprobado el servidor frente a las direcciones encontradas en esta investigación.'],
  'Relevant own pages were read and checked.': ['Relevante eigen pagina’s zijn gelezen en gecontroleerd.', 'Se leyeron y comprobaron páginas propias relevantes.'],
  'Each external link was verified on its source page.': ['Elke externe link is op de bronpagina gecontroleerd.', 'Cada enlace externo se comprobó en su página de origen.'],
  'No primary source was verified for the general link recommendations. Sources in the list section are checked separately.': [
    'Voor de algemene linkadviezen is geen primaire bron bevestigd. De bronnen bij de lijstpunten worden apart gecontroleerd.',
    'No se confirmó ninguna fuente primaria para las recomendaciones generales de enlaces. Las fuentes de la lista se comprueban por separado.'],
  'No primary source was verified: an external link is kept only when its claim is on that page (government, standards body, official documentation, never a competitor). Add one only after checking it.': [
    'Er is geen primaire bron gecontroleerd: een externe link blijft alleen staan als de bewering op die pagina staat (overheid, norminstituut, officiële documentatie, nooit een concurrent). Voeg er pas een toe nadat u die hebt gecontroleerd.',
    'No se verificó ninguna fuente primaria: un enlace externo solo se mantiene si la afirmación figura en esa página (gobierno, organismo de normalización, documentación oficial, nunca un competidor). Añada uno solo después de comprobarlo.'],
  'Research moment': ['Onderzoeksmoment', 'Momento de investigación'],
  'Deciding moment': ['Beslismoment', 'Momento de decisión'],
  'Ready-to-act moment': ['Actiemoment', 'Momento de actuar'],
  'Destination moment': ['Bestemmingsmoment', 'Momento de destino'],
  'The searcher is researching — they want to understand, not buy yet. Answer the question clearly and become the source the AI quotes.': [
    'De zoeker oriënteert zich: hij wil het begrijpen, nog niet kopen. Beantwoord de vraag helder en word de bron die de AI citeert.',
    'Quien busca se está informando: quiere entender, todavía no comprar. Responda la pregunta con claridad y conviértase en la fuente que cita la IA.'],
  'The searcher is comparing before deciding. Help them choose: criteria, a comparison, a clear recommendation.': [
    'De zoeker vergelijkt voordat hij beslist. Help hem kiezen: criteria, een vergelijking, een duidelijk advies.',
    'Quien busca compara antes de decidir. Ayúdele a elegir: criterios, una comparación, una recomendación clara.'],
  'The searcher is ready to act — hire, buy, request. Make the offer and the next step obvious.': [
    'De zoeker is klaar om te handelen: inhuren, kopen, aanvragen. Maak het aanbod en de volgende stap duidelijk.',
    'Quien busca está listo para actuar: contratar, comprar, solicitar. Deje claros la oferta y el siguiente paso.'],
  'The searcher wants a specific place or brand. Get them there fast with no friction.': [
    'De zoeker wil naar een bepaalde plek of een bepaald merk. Breng hem er snel en zonder omweg naartoe.',
    'Quien busca quiere ir a un lugar o una marca concretos. Llévele allí rápido y sin obstáculos.'],
  'Do not silently discard the secondary intent.': ['Laat de tweede zoekintentie niet stilletjes vallen.', 'No descarte en silencio la intención secundaria.'],
  'Help the reader make a decision without weakening the informational answer that Google currently rewards.': [
    'Help de lezer kiezen zonder het informatieve antwoord te verzwakken dat Google nu beloont.',
    'Ayude al lector a decidir sin debilitar la respuesta informativa que Google premia ahora.'],
  'Let an action-ready reader proceed without sacrificing the informational page format.': [
    'Laat een lezer die wil handelen verder gaan, zonder de informatieve opzet van de pagina op te geven.',
    'Deje avanzar al lector listo para actuar sin renunciar al formato informativo de la página.'],
  'Teach enough for the recommendation to be independently understandable and trustworthy.': [
    'Leg genoeg uit om het advies op zichzelf begrijpelijk en betrouwbaar te maken.',
    'Explique lo suficiente para que la recomendación se entienda por sí sola y sea fiable.'],
  'Answer pre-purchase questions without diluting the action path.': [
    'Beantwoord vragen van vóór de aankoop zonder de weg naar de actie te verzwakken.',
    'Responda las preguntas previas a la compra sin debilitar el camino hacia la acción.'],
  'SERP format stays informational; commercial intent survives as comparison criteria, trade-offs, selection guidance and a contextual next step.': [
    'De vorm blijft informatief, zoals in de zoekresultaten; de koopintentie krijgt een plek als vergelijkingscriteria, afwegingen, keuzehulp en een passende volgende stap.',
    'El formato sigue siendo informativo, como en los resultados; la intención comercial se mantiene como criterios de comparación, ventajas e inconvenientes, ayuda para elegir y un siguiente paso adecuado.'],
  'SERP format stays informational; transactional intent survives as verified next-step information and an action path.': [
    'De vorm blijft informatief, zoals in de zoekresultaten; de actie-intentie krijgt een plek als gecontroleerde informatie over de volgende stap en een duidelijke weg naar actie.',
    'El formato sigue siendo informativo, como en los resultados; la intención transaccional se mantiene como información verificada sobre el siguiente paso y un camino hacia la acción.'],
  'Commercial comparison remains primary; informational intent is preserved through definitions, mechanics and transparent criteria.': [
    'De vergelijking voor de aankoop blijft de hoofdzaak; de informatieve behoefte krijgt een plek via definities, werking en duidelijke criteria.',
    'La comparación comercial sigue siendo lo principal; la intención informativa se mantiene con definiciones, funcionamiento y criterios claros.'],
  'Action remains primary; informational intent is preserved as friction-reducing proof and explanation.': [
    'De actie blijft de hoofdzaak; de informatieve behoefte krijgt een plek als bewijs en uitleg die drempels wegnemen.',
    'La acción sigue siendo lo principal; la intención informativa se mantiene como prueba y explicación que quitan obstáculos.'],
  'Comparison is the query format, not automatically a buying signal.': [
    'Vergelijken is de vorm van de zoekopdracht, niet vanzelf een koopsignaal.',
    'Comparar es el formato de la búsqueda, no automáticamente una señal de compra.']
};
const SIGNAL = { informational: ['informatieve signalen', 'señales informativas'], 'commercial-decision': ['signalen van een koopbeslissing', 'señales de decisión de compra'], transactional: ['transactionele signalen', 'señales transaccionales'] };
const TEMPLATES = [
  [/^No sitemap could be read, so only (\d+) page\(s\) of the site were checked\. Add internal links by hand\.$/,
    (m, i) => [`Er kon geen sitemap worden gelezen, dus zijn maar ${m[1]} pagina(’s) van de site gecontroleerd. Voeg interne links zelf toe.`, `No se pudo leer ningún sitemap, así que solo se revisaron ${m[1]} página(s) del sitio. Añada los enlaces internos usted mismo.`][i]],
  [/^Read (\d+) of (\d+) sitemap pages; fewer than three share this topic\. Add internal links by hand\.$/,
    (m, i) => [`${m[1]} van de ${m[2]} sitemappagina’s gelezen; minder dan drie gaan over dit onderwerp. Voeg interne links zelf toe.`, `Se leyeron ${m[1]} de ${m[2]} páginas del sitemap; menos de tres tratan este tema. Añada los enlaces internos usted mismo.`][i]],
  [/^(\d+) (informational|commercial-decision|transactional) signal\(s\) in SERP$/,
    (m, i) => i ? `${m[1]} ${SIGNAL[m[2]][1]} en los resultados de búsqueda` : `${m[1]} ${SIGNAL[m[2]][0]} in de zoekresultaten`],
  [/^(\d+) shop, category or product page\(s\) in the top (\d+)$/,
    (m, i) => i ? `${m[1]} páginas de tienda, categoría o producto entre los ${m[2]} primeros` : `${m[1]} webshop-, categorie- of productpagina’s in de top ${m[2]}`],
  [/^Keep (\w+) as the dominant page format while explicitly satisfying the secondary (\w+) need where it changes the reader's next decision\.$/,
    (m, i, l) => i ? `Mantenga la intención ${INTENT[l][m[1]] || m[1]} como formato principal y dé un lugar claro a la necesidad secundaria (${INTENT[l][m[2]] || m[2]}) donde cambie la siguiente decisión del lector.`
      : `Houd ${INTENT[l][m[1]] || m[1]} als hoofdvorm van de pagina en geef de tweede behoefte (${INTENT[l][m[2]] || m[2]}) duidelijk een plek waar die de volgende keuze van de lezer verandert.`],
  [/^(\w+) primary \+ (\w+) secondary$/,
    (m, i, l) => i ? `${INTENT[l][m[1]] || m[1]} primero + ${INTENT[l][m[2]] || m[2]} en segundo lugar` : `eerst ${INTENT[l][m[1]] || m[1]} + daarna ${INTENT[l][m[2]] || m[2]}`]
];
function localText(v, l) {
  if (typeof v !== 'string') return v;
  const i = l === 'es' ? 1 : 0, key = v.trim();
  if (EXACT[key]) return EXACT[key][i];
  for (const [re, fn] of TEMPLATES) { const m = key.match(re); if (m) return fn(m, i, l); }
  return v;
}
function localizeReport(b) {
  const l = langOf(b);
  if (l === 'en' || !b || typeof b !== 'object') return b;
  const fix = (o, keys) => { if (o && typeof o === 'object') for (const k of keys) if (k in o) o[k] = Array.isArray(o[k]) ? o[k].map(x => localText(x, l)) : localText(o[k], l); };
  fix(b.fact_safety, ['rule']);
  fix(b.fact_safety && b.fact_safety.output_validation, ['rule']);
  const lr = b.link_research || {};
  fix(lr.internal, ['rule', 'reason']); fix(lr.external, ['rule', 'reason']);
  fix(b.search_intent, ['moment_label', 'moment_mindset', 'intent_bridge', 'secondary_requirement', 'strategy', 'evidence']);
  return b;
}

module.exports = { localizeLinkNotice, researchOnlyAdvice, serpPlacement, serpFormatPrompt, researchInstructions, localizeReport, buyingIntent };
