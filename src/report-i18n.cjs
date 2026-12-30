'use strict';
// Owner 2026-12-04: "vergeet niet in alle 3 talen allemaal". Fixed CEO Report / Quick Scan wording and the 40
// GRAAF recommendation titles in NL and ES. English stays the source. Applied to text between tags only, so URLs,
// attributes, scores and data are never touched.

const TITLES = {
  '⚠️ Duplicate Footer in Content': ['⚠️ Dubbele footer in de inhoud', '⚠️ Pie de página duplicado en el contenido'],
  '⚠️ Duplicate Meta Descriptions': ['⚠️ Dubbele meta descriptions', '⚠️ Meta descriptions duplicadas'],
  '⚠️ Duplicate Navigation in Content': ['⚠️ Dubbele navigatie in de inhoud', '⚠️ Navegación duplicada en el contenido'],
  '⚠️ Duplicate Scan Badge': ['⚠️ Dubbele scanbadge', '⚠️ Insignia de escaneo duplicada'],
  '⚠️ Make the H1 More Descriptive': ['⚠️ Maak de H1 beschrijvender', '⚠️ Haz el H1 más descriptivo'],
  '⚠️ Review Multiple H1 Headings': ['⚠️ Controleer meerdere H1-koppen', '⚠️ Revisa los varios encabezados H1'],
  '⚠️ Review Repeated Structured Data Entities': ['⚠️ Controleer herhaalde gestructureerde-data-entiteiten', '⚠️ Revisa entidades de datos estructurados repetidas'],
  '✍️ Strengthen Author / Publisher Transparency': ['✍️ Versterk de transparantie over auteur / uitgever', '✍️ Refuerza la transparencia sobre autor / editor'],
  '❓ Consider an FAQ Only if It Serves Search Intent': ['❓ Overweeg een FAQ alleen als die de zoekintentie dient', '❓ Considera una FAQ solo si responde a la intención de búsqueda'],
  '🌐 Review External Source Support': ['🌐 Controleer de onderbouwing met externe bronnen', '🌐 Revisa el respaldo con fuentes externas'],
  '🏷️ Missing Meta Title': ['🏷️ Meta title ontbreekt', '🏷️ Falta el meta title'],
  '🏷️ Review Meta Title Clarity': ['🏷️ Maak de meta title duidelijker', '🏷️ Revisa la claridad del meta title'],
  '🐦 Consider X/Twitter Card Metadata': ['🐦 Overweeg X/Twitter Card-metadata', '🐦 Considera metadatos de X/Twitter Card'],
  '👁️ Review Important Content Hidden by Default': ['👁️ Controleer belangrijke inhoud die standaard verborgen is', '👁️ Revisa contenido importante oculto por defecto'],
  '💬 Add Authoritative Support Where Appropriate': ['💬 Voeg gezaghebbende onderbouwing toe waar dat past', '💬 Añade respaldo autorizado donde corresponda'],
  '📈 Review Evidence Coverage': ['📈 Controleer de dekking van bewijs', '📈 Revisa la cobertura de evidencia'],
  '📈 Strengthen Evidence Where Claims Need Support': ['📈 Versterk het bewijs waar beweringen onderbouwing nodig hebben', '📈 Refuerza la evidencia donde las afirmaciones lo necesitan'],
  '📋 Consider Structured Lists Where Useful': ['📋 Overweeg gestructureerde lijsten waar nuttig', '📋 Considera listas estructuradas donde sea útil'],
  '📑 Add Descriptive Section Headings': ['📑 Voeg beschrijvende tussenkoppen toe', '📑 Añade subtítulos descriptivos'],
  '📑 Consider a Table of Contents for Long-Form Navigation': ['📑 Overweeg een inhoudsopgave voor lange pagina’s', '📑 Considera una tabla de contenidos para páginas largas'],
  '📑 Review Section Coverage': ['📑 Controleer de dekking van de secties', '📑 Revisa la cobertura de las secciones'],
  '📝 Missing Meta Description': ['📝 Meta description ontbreekt', '📝 Falta la meta description'],
  '📝 Review H1 Clarity': ['📝 Maak de H1 duidelijker', '📝 Revisa la claridad del H1'],
  '📝 Review Meta Description': ['📝 Controleer de meta description', '📝 Revisa la meta description'],
  '📝 Review Relevant Content Depth': ['📝 Controleer de diepgang van de inhoud', '📝 Revisa la profundidad del contenido'],
  '📱 Add Open Graph Metadata': ['📱 Voeg Open Graph-metadata toe', '📱 Añade metadatos Open Graph'],
  '📱 Review Long Paragraphs': ['📱 Controleer lange alinea’s', '📱 Revisa los párrafos largos'],
  '🔗 Optional Contextual Internal Link Opportunity': ['🔗 Optionele kans voor een contextuele interne link', '🔗 Oportunidad opcional de enlace interno contextual'],
  '🔗 Review Canonical Declaration': ['🔗 Controleer de canonical-tag', '🔗 Revisa la etiqueta canonical'],
  '🔗 Review Contextual Internal Linking': ['🔗 Controleer de contextuele interne links', '🔗 Revisa el enlazado interno contextual'],
  '🖼️ Review Image Alternative Text': ['🖼️ Controleer de alt-tekst van afbeeldingen', '🖼️ Revisa el texto alternativo de las imágenes'],
  '🚨 Conflicting Canonical Tags': ['🚨 Tegenstrijdige canonical-tags', '🚨 Etiquetas canonical contradictorias'],
  '🚨 Critical: Duplicate / Nested Document Structure': ['🚨 Kritiek: dubbele / geneste documentstructuur', '🚨 Crítico: estructura de documento duplicada / anidada'],
  '🚨 Critical: No H1 Heading Found': ['🚨 Kritiek: geen H1-kop gevonden', '🚨 Crítico: no se encontró ningún H1'],
  '🚨 Decide Whether This Product Page Should Exist': ['🚨 Bepaal of deze productpagina moet blijven bestaan', '🚨 Decide si esta página de producto debe existir'],
  '🚨 Duplicate <title> Tags': ['🚨 Dubbele <title>-tags', '🚨 Etiquetas <title> duplicadas'],
  '🚨 Primary H1 Is Hidden': ['🚨 De belangrijkste H1 is verborgen', '🚨 El H1 principal está oculto'],
  '🚨 Very Limited Main Content': ['🚨 Zeer weinig hoofdinhoud', '🚨 Contenido principal muy limitado'],
  // Shop product pages (owner 2026-12-30).
  '🛍️ Describe the Product': ['🛍️ Beschrijf het product', '🛍️ Describa el producto'],
  '🛠️ Add Product Structured Data': ['🛠️ Voeg Product-gestructureerde data toe', '🛠️ Añada datos estructurados de producto'],
  '💲 Add the Price to the Product Data': ['💲 Zet de prijs in de productdata', '💲 Añada el precio a los datos del producto'],
  '📦 Add Availability': ['📦 Voeg de beschikbaarheid toe', '📦 Añada la disponibilidad'],
  '🏷️ Add Brand and SKU/GTIN': ['🏷️ Voeg merk en SKU/GTIN toe', '🏷️ Añada marca y SKU/GTIN'],
  '⭐ Show Customer Reviews': ['⭐ Toon klantbeoordelingen', '⭐ Muestre reseñas de clientes'],
  '🚚 Show Shipping and Returns': ['🚚 Toon verzending en retour', '🚚 Muestre envío y devoluciones'],
  '🛠️ Review Article Structured Data': ['🛠️ Controleer de Article-structured data', '🛠️ Revisa los datos estructurados Article'],
  '🛠️ Review FAQ Structured Data': ['🛠️ Controleer de FAQ-structured data', '🛠️ Revisa los datos estructurados FAQ']
};

// Exact text nodes (fixed UI).
const UI = {
  'Why This Page Was Selected': ['Waarom deze pagina is gekozen', 'Por qué se eligió esta página'],
  'ContentScale compared your service, product and main pages and scanned the one with the most visible problems first — because that is where the fastest gain is.': ['ContentScale vergeleek je diensten-, product- en hoofdpagina’s en scande eerst de pagina met de meeste zichtbare problemen — omdat daar de snelste winst ligt.', 'ContentScale comparó tus páginas de servicio, producto y principales y analizó primero la que tenía más problemas visibles, porque ahí está la mejora más rápida.'],
  'Commercially relevant with visible improvement potential.': ['Commercieel relevant met zichtbaar verbeterpotentieel.', 'Relevante comercialmente y con potencial de mejora visible.'],
  'Validated GRAAF ContentScore Scan': ['Gevalideerde GRAAF ContentScore-scan', 'Análisis GRAAF ContentScore validado'],
  'Total = GRAAF /50 + CRAFT /30 + Technical /20. These components are scored separately and then added.': ['Totaal = GRAAF /50 + CRAFT /30 + Technical /20. Deze onderdelen worden apart gescoord en daarna opgeteld.', 'Total = GRAAF /50 + CRAFT /30 + Technical /20. Estos componentes se puntúan por separado y después se suman.'],
  'Validated GRAAF ContentScore recommendations': ['Gevalideerde GRAAF ContentScore-aanbevelingen', 'Recomendaciones GRAAF ContentScore validadas'],
  'HIGH PRIORITY': ['HOGE PRIORITEIT', 'PRIORIDAD ALTA'], 'MEDIUM PRIORITY': ['GEMIDDELDE PRIORITEIT', 'PRIORIDAD MEDIA'], 'QUICK WIN': ['SNELLE WINST', 'MEJORA RÁPIDA'],
  'ACTION:': ['ACTIE:', 'ACCIÓN:'], 'WHY:': ['WAAROM:', 'POR QUÉ:'], 'TARGET:': ['DOEL:', 'OBJETIVO:'],
  '90-Day Opportunity Plan': ['90-dagenplan', 'Plan de 90 días'],
  'Days 1–7': ['Dag 1–7', 'Días 1–7'], 'Days 8–30': ['Dag 8–30', 'Días 8–30'], 'Days 31–90': ['Dag 31–90', 'Días 31–90'],
  'No verified action available from this evidence.': ['Geen geverifieerde actie beschikbaar op basis van dit bewijs.', 'No hay ninguna acción verificada con esta evidencia.'],
  'Validate search-performance assumptions with Google Search Console.': ['Controleer aannames over zoekprestaties met Google Search Console.', 'Valida las hipótesis de rendimiento con Google Search Console.'],
  'Validate with Google Search Console.': ['Controleer met Google Search Console.', 'Valida con Google Search Console.'],
  'Complete the five-engine manual AI evidence cycle.': ['Rond de handmatige AI-controle in vijf systemen af.', 'Completa la revisión manual de IA en cinco sistemas.'],
  'Promote verified pages and baseline data into the Tracker.': ['Zet geverifieerde pagina’s en nulmetingen in de Tracker.', 'Pasa las páginas verificadas y la línea base al Tracker.'],
  'Analyse a second important commercial page to compare page-level opportunities.': ['Analyseer een tweede belangrijke commerciële pagina om kansen per pagina te vergelijken.', 'Analiza una segunda página comercial importante para comparar oportunidades.'],
  'Replace the generic H1 with a descriptive heading that identifies the actual product or offer.': ['Vervang de algemene H1 door een beschrijvende kop die het echte product of aanbod noemt.', 'Sustituye el H1 genérico por un encabezado que identifique el producto u oferta real.'],
  'Decide whether this product URL should become a substantive product/category page or be consolidated and redirected.': ['Bepaal of deze product-URL een volwaardige product-/categoriepagina wordt of wordt samengevoegd en doorgestuurd.', 'Decide si esta URL de producto será una página de producto/categoría completa o se consolidará y redirigirá.'],
  'Evidence is labelled according to verification level.': ['Bewijs is gelabeld naar verificatieniveau.', 'La evidencia está etiquetada según su nivel de verificación.'],
  'No additional access requirement detected.': ['Geen aanvullende toegang nodig.', 'No se requiere acceso adicional.'],
  '5 AI SYSTEMS': ['5 AI-SYSTEMEN', '5 SISTEMAS DE IA'],
  '3 · 20-Page Audit': ['3 · 20-Page Audit', '3 · Auditoría de 20 páginas']
};
for (const k of Object.keys(TITLES)) UI[k] = TITLES[k];

// Text nodes with numbers.
const PATTERNS = [
  [/^The weakest business page of the (\d+) pages I pre-checked\.$/, ['De zwakste bedrijfspagina van de $1 pagina’s die ik vooraf heb gecontroleerd.', 'La página de negocio más débil de las $1 páginas que revisé previamente.']],
  [/^(\d+) validated recommendations?$/, ['$1 gevalideerde aanbevelingen', '$1 recomendaciones validadas']],
  [/^GRAAF, CRAFT and Technical remain separate score components\. (\d+) evidence-backed recommendations are shown\. Generic recommendations that are not supported by saved page evidence are suppressed\.$/, ['GRAAF, CRAFT en Technical blijven aparte scoreonderdelen. Er worden $1 onderbouwde aanbevelingen getoond. Algemene aanbevelingen zonder bewijs op de pagina worden weggelaten.', 'GRAAF, CRAFT y Technical siguen siendo componentes separados. Se muestran $1 recomendaciones respaldadas por evidencia. Se omiten las recomendaciones genéricas sin evidencia en la página.']],
  [/^Selection evidence: [\s\S]*?Pre-checked within the discovered scope \((\d+) pages\), not every page of the website\.$/, ['Vooraf gecontroleerd binnen de gevonden pagina’s ($1), niet elke pagina van de website.', 'Revisado previamente dentro de las páginas encontradas ($1), no todas las páginas del sitio.']]
];
// Short labels inside score chips: "<b>310</b> words".
const CHIPS = { words: ['woorden', 'palabras'], 'H2 headings': ['H2-koppen', 'encabezados H2'], images: ['afbeeldingen', 'imágenes'], 'internal links': ['interne links', 'enlaces internos'] };

function idx(lang) { const v = String(lang || 'en').toLowerCase(); return v.indexOf('nl') === 0 ? 0 : (v.indexOf('es') === 0 ? 1 : -1); }
const unesc = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function translateText(text, lang) {
  const i = idx(lang); if (i < 0) return text;
  const raw = unesc(text), lead = raw.match(/^\s*/)[0], trail = raw.match(/\s*$/)[0], t = raw.trim();
  if (!t) return text;
  const num = t.match(/^(\d+)\.\s+(.+)$/); // "1. Title" in the GRAAF list
  if (num && UI[num[2]]) return esc(lead + num[1] + '. ' + UI[num[2]][i] + trail);
  if (UI[t]) return esc(lead + UI[t][i] + trail);
  for (const [re, out] of PATTERNS) if (re.test(t)) return esc(lead + t.replace(re, out[i]) + trail);
  if (CHIPS[t]) return esc(lead + CHIPS[t][i] + trail);
  return text;
}
// Rewrites text between tags (never inside <script>/<style>/<pre> or attributes).
function translateHtml(html, lang) {
  if (idx(lang) < 0) return String(html || '');
  return String(html || '').split(/(<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<pre[\s\S]*?<\/pre>)/i).map((part, k) => {
    if (k % 2 === 1) return part;
    return part.replace(/>([^<>]+)</g, (m, t) => '>' + translateText(t, lang) + '<');
  }).join('');
}
function recTitle(title, lang) { const i = idx(lang); return i >= 0 && TITLES[title] ? TITLES[title][i] : title; }

module.exports = { translateHtml, translateText, recTitle, TITLES, UI };
