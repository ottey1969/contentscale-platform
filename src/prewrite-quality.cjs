'use strict';

const { parse } = require('parse5');
const { RESEARCH_HTML_LIMIT } = require('./growth-public-html-reader.cjs');
const { marketOf, coreWords } = require('./prewrite-existing-page.cjs');
const { competitorSites, isCompetitorLink, isOfficial } = require('./prewrite-competitor-links.cjs');

const fold = text => String(text ?? '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
const words = text => fold(text).match(/[\p{L}\p{N}]{2,}/gu) || [];
const topicWords = text => coreWords(words(text)).filter(word => !/^(?:advies|advice|asesoria|consultoria)$/.test(word));
const hasTopic = (topic, text) => {
  const terms = topicWords(topic);
  const found = new Set(words(text));
  return terms.length > 0 && terms.every(word => found.has(word));
};
const tool = /\b(?:checker|scanner|scan|calculator|analy[sz]er|analizador|check tool|controletool|comprobador|esc[aá]ner|calculadora)\b/i;
const toolAction = /\b(?:enter|paste|submit|start|run|vul|plak|invoer|introduce|pega|ejecuta|checks?|scans?|tests?|analy[sz]es?|analiza|comprueba)\b.{0,70}\b(?:url|website|web page|webpagina|site|scan|result|dominio|tu web|escaneo)\b/i;
const toolRoundup = /\b(?:best|top\s*\d+|mejores|beste|reviews?|compared|vergelijking|comparativa)\b/i;
const service = /\b(?:diensten|service|servicios|consultant|consultor|advies|asesor[ií]a|offerte|quote|presupuesto)\b/i;
const pricing = /\b(?:kost|kosten|prijs|prijzen|tarief|tarieven|price|pricing|cost|cu[aá]nto|cuesta|precio|tarifa)\b/i;
const quote = /\b(?:op aanvraag|op offertebasis|on request|by quote|upon request|bajo consulta|previa consulta|a consultar)\b/i;
const explicitAmount = /(?:[€$£]\s*\d|\d[\d.,]*\s*(?:€|eur\b|usd\b|gbp\b))/i;

// Shop, category and product pages (owner 2026-12-14: Google showed shops for "doorzichtig zeil", the check knew only tools,
// guides and services, so the page type stayed empty and the brief planned a long stand-alone guide).
const MARKETPLACE = /(?:^|\.)(?:bol\.com|amazon\.[a-z.]+|beslist\.nl|ebay\.[a-z.]+|marktplaats\.nl|aliexpress\.com|kieskeurig\.nl|idealo\.[a-z.]+|coolblue\.[a-z.]+|temu\.com|wish\.com|zalando\.[a-z.]+|mediamarkt\.[a-z.]+|leroymerlin\.[a-z.]+|manomano\.[a-z.]+)$/i;
const PRODUCT_PATH = /\/(?:p|dp|gp\/product|product|products|producto|productos|produkt|artikel|item)\/[^/?#]+/i;
const CATEGORY_PATH = /\/(?:c|l|shop|webshop|winkel|tienda|store|collections?|categor(?:y|ie|ia|ies|ieen|ias)|assortiment|producten|productcategorie|catalog(?:us|o)?|afdeling)(?:\/|$|\?)/i;
const SHOP_WORDS = /\b(?:kopen|koop|bestel(?:len)?|online bestellen|op voorraad|gratis (?:verzending|bezorging)|morgen in huis|achteraf betalen|in winkelwagen|webshop|buy|shop now|order online|in stock|free (?:shipping|delivery)|add to cart|comprar|compra online|env[ií]o gratis|en stock|a[nñ]adir al carrito|tienda online)\b/i;
const PRICE = /(?:[€$£]\s*\d|\d[\d.,]*\s*(?:€|eur\b))/i;
function shopKind(url, title, snippet) {
  let host = '', path = '';
  try { const u = new URL(url); host = u.hostname.replace(/^www\./, ''); path = u.pathname; } catch { return null; }
  if (PRODUCT_PATH.test(path)) return 'product_page';
  if (MARKETPLACE.test(host) || CATEGORY_PATH.test(path + '/') || /shop\b|shop\./i.test(host) || SHOP_WORDS.test(title + ' ' + snippet) || (PRICE.test(title + ' ' + snippet) && !service.test(title + ' ' + snippet))) return 'category_page';
  return null;
}
function serpFormats(rows) {
  const evidence = [];
  const counts = new Map();
  let seen = 0;
  for (const row of (rows || []).slice(0, 10)) {
    const title = String(row?.title || '');
    const snippet = String(row?.snippet || '');
    const url = row?.url || row?.link;
    if (!url || evidence.some(item => item.url === url)) continue;
    seen++;
    const format = tool.test(title) && !toolRoundup.test(title) && toolAction.test(snippet) ? 'interactive_tool'
      : /\b(?:guide|tutorial|explained|gids|uitleg|gu[ií]a|wat is|what is)\b/i.test(title) ? 'editorial_help'
      : shopKind(url, title, snippet) || (service.test(title + ' ' + snippet) ? 'service' : null);
    if (!format) continue;
    evidence.push({ url, format });
    counts.set(format, (counts.get(format) || 0) + 1);
  }
  const shop = (counts.get('category_page') || 0) + (counts.get('product_page') || 0);
  // Shops count together: with at least three and half of the results, the larger of the two shop kinds leads.
  if (shop >= 3 && shop * 2 >= seen) {
    const kind = (counts.get('product_page') || 0) > (counts.get('category_page') || 0) ? 'product_page' : 'category_page';
    const rest = [...counts].filter(([k]) => k !== 'category_page' && k !== 'product_page').sort((a, b) => b[1] - a[1]);
    return { primary: kind, secondary: rest[0]?.[0] || null, evidence, shop_count: shop, rows_seen: seen };
  }
  const ranked = [...counts].filter(([k]) => k !== 'category_page' && k !== 'product_page').sort((a, b) => b[1] - a[1]);
  return { primary: ranked[0]?.[0] || null, secondary: ranked[1]?.[0] || null, evidence, shop_count: shop, rows_seen: seen };
}

function websitePage(url, html) {
  const titles = [];
  let h1 = '';
  const visible = [];
  const pricePassages = [];
  const schema = new Set();
  const links = new Set();
  let form = false;
  let websiteInput = false;
  let pairedControls = false;
  const attrs = node => Object.fromEntries((node.attrs || []).map(a => [a.name, a.value]));
  const text = node => node.value || (node.childNodes || []).map(text).join(' ');
  function urlInput(node) {
    const a = attrs(node);
    return node.tagName === 'input' && (a.type === 'url' || /^(?:domain|url|website)$/.test(a.name || '') ||
      /\b(?:website|page|pagina|sitio web)\b.{0,20}\burl\b|\burl\b.{0,30}\b(?:website|pagina|scan)\b/i.test(a['aria-label'] || ''));
  }
  function scanButton(node) {
    return node.tagName === 'button' && /\b(?:scan|check|analyse|analyze|controleren|comprobar|analizar)\b/i.test(text(node));
  }
  function collectType(value) {
    for (const type of [].concat(value || [])) if (typeof type === 'string') schema.add(type.split(/[\/#]/).pop());
  }
  // Owner 2026-12-18: who wrote the page and when it was updated, as the page itself states it (JSON-LD, meta, <time>).
  let author = '', modified = '';
  const nameOf = v => typeof v === 'string' ? v : Array.isArray(v) ? nameOf(v[0]) : v && typeof v === 'object' && typeof v.name === 'string' ? v.name : '';
  function jsonLd(node) {
    if (Array.isArray(node)) return node.forEach(jsonLd);
    if (!node || typeof node !== 'object') return;
    collectType(node['@type']);
    if (!author && node.author) author = nameOf(node.author);
    if (!modified && typeof (node.dateModified || node.datePublished) === 'string') modified = node.dateModified || node.datePublished;
    Object.values(node).forEach(jsonLd);
  }
  function visit(node, inForm = false) {
    const a = attrs(node);
    const tag = node.tagName;
    if (tag === 'script') {
      if (/^application\/ld\+json$/i.test(a.type || '')) {
        try { jsonLd(JSON.parse(text(node))); } catch {}
      }
      return;
    }
    if (tag === 'meta') {
      const key = String(a.name || a.property || '').toLowerCase();
      if (!author && (key === 'author' || key === 'article:author') && a.content && !/^https?:/i.test(a.content)) author = a.content;
      if (!modified && /^(?:article:modified_time|og:updated_time|article:published_time)$/.test(key) && a.content) modified = a.content;
    }
    if (tag === 'time' && !modified && a.datetime) modified = a.datetime;
    if (['nav','footer','style','template','noscript','iframe'].includes(tag) || Object.hasOwn(a, 'hidden') || a['aria-hidden'] === 'true') return;
    if (tag === 'a' && a.href && !a.href.startsWith('#') && links.size < 100) {
      try { links.add(new URL(a.href, url).href); } catch {}
    }
    collectType(a.itemtype);
    if (['title','h1','h2'].includes(tag)) titles.push(text(node).trim());
    if (tag === 'h1' && !h1) h1 = text(node).replace(/\s+/g, ' ').trim();
    if (node.nodeName === '#text') visible.push(node.value);
    if (tag === 'form') form = true;
    if (inForm && urlInput(node)) websiteInput = true;
    const children = node.childNodes || [];
    if (children.some(urlInput) && children.some(scanButton)) pairedControls = true;
    const start = visible.length;
    for (const child of children) visit(child, inForm || tag === 'form');
    if (['p', 'li', 'dd'].includes(tag)) {
      const passage = visible.slice(start).join(' ').replace(/\s+/g, ' ').trim();
      if (passage) pricePassages.push(passage);
    }
  }
  visit(parse(String(html || '')));
  const body = visible.join(' ').replace(/\s+/g, ' ').trim();
  const heading = titles.join(' ').replace(/\s+/g, ' ').trim();
  const prices = (pricePassages.length ? pricePassages : [body]).flatMap(passage => passage.split(/(?<=[.!?])\s+/u));
  let pricePolicy = null;
  for (const passage of prices) {
    if (!pricing.test(passage)) continue;
    if (explicitAmount.test(passage)) pricePolicy = { status: 'published_amount', passage: passage.trim() };
    else if (!pricePolicy && quote.test(passage)) pricePolicy = { status: 'on_request', passage: passage.trim() };
  }
  return { url, heading, h1, type: tool.test(heading) && ((form && websiteInput) || pairedControls) ? 'interactive_tool' : service.test(heading) ? 'service' : 'content',
    schema: [...schema], links: [...links], pricing: pricePolicy, text: body.slice(0, 3200),
    author: String(author).replace(/\s+/g, ' ').trim().slice(0, 120), modified: String(modified).trim().slice(0, 40) };
}

// Words that say nothing about the subject of a tool question ("¿Qué seo checker gratis analiza el SEO de mi web?").
const GENERIC_TOOL_WORDS = new Set(['gratis','free','gratuito','gratuita','gratuitos','online','web','website','site','sitio','pagina','page','mi','my','mijn','tu','your','je',
  'analiza','analyze','analyse','analizar','check','checker','scan','scanner','tool','test','que','what','which','welke','cual','best','mejor','beste','hoe','how','como']);
function firstPartyOffers(topic, pages) {
  const wantsTool = /\b(?:check|checker|scan|scanner|tool|comprobador|analizador|analyzer|analyser)\b/i.test(topic) && !pricing.test(topic);
  if (wantsTool) {
    // A tool question is answered by the site's own tool (owner 2026-11-28: the Spanish brief left the own checker out
    // because a question has more words than the tool's heading). The subject words must match, not every word.
    const subject = topicWords(topic).filter(word => !GENERIC_TOOL_WORDS.has(word) && !tool.test(word));
    return pages.filter(page => page.type === 'interactive_tool' && (subject.length === 0 ||
      subject.some(word => new Set(words(page.heading + ' ' + (page.h1 || '') + ' ' + String(page.text || '').slice(0, 600))).has(word))))
      .map(({ url, heading, type }) => ({ url, heading, type }));
  }
  return pages.filter(page => page.type !== 'content' &&
    hasTopic(topic, page.heading)).map(({ url, heading, type }) => ({ url, heading, type }));
}

function offerResearch(topic, pages, attempted, market = '') {
  const offers = firstPartyOffers(topic, pages)
    .filter(offer => !market || !marketOfUrl(offer.url) || marketOfUrl(offer.url) === market)
    .sort((a, b) => Number(marketOfUrl(b.url) === market) - Number(marketOfUrl(a.url) === market))
    .filter((offer, index, list) => list.findIndex(item => item.url === offer.url) === index)
    .map(offer => ({ ...offer, verification: 'page_observed' }));
  const state = offers.length ? 'relevant_offer_observed'
    : attempted && !pages.length ? 'discovery_failed'
    : !attempted || pages.length < attempted ? 'discovery_incomplete'
    : 'no_relevant_offer_observed';
  return { state, pages_attempted: attempted, pages_observed: pages.length, offers };
}

function seedResearch(seed, relatedSearches, revision) {
  const original = revision?.original_seed || seed;
  const current = words(seed);
  const phrase = ' ' + current.join(' ') + ' ';
  const seen = new Set();
  const suggestions = [];
  for (const item of relatedSearches) {
    const query = typeof item?.query === 'string' ? item.query.trim() : '';
    if (!query || query.length > 300) continue;
    const candidate = words(query);
    const key = candidate.join(' ');
    if (!current.length || candidate.length <= current.length || !(' ' + key + ' ').includes(phrase) || seen.has(key)) continue;
    seen.add(key);
    suggestions.push({ query, source: 'google_related_search' });
    if (suggestions.length === 3) break;
  }
  return {
    original_seed: original, approved_seed: seed, suggestions,
    ...(revision?.previous_seed ? { previous_seed: revision.previous_seed } : {})
  };
}

function intentPlan(intent, formats, offers, treatment) {
  const tool = intent === 'transactional' && formats.primary === 'interactive_tool';
  const newPage = treatment === 'CREATE_NEW_PAGE';
  const observed = Boolean(formats.evidence?.length);
  const offer = offers.find(item => item.type === 'interactive_tool');
  const hasComplementaryValue = observed && newPage && !formats.secondary &&
    (tool || (intent === 'informational' && offer));
  return {
    dominant: intent,
    // Google shows shops: the content belongs on a category page, whatever the intent label (owner 2026-12-14).
    page_type: tool ? 'interactive_tool' : (formats.primary === 'category_page' || formats.primary === 'product_page') ? 'category_page'
      : formats.primary === 'editorial_help' && intent === 'informational' ? 'editorial_help' : null,
    serp_shop_pages: Number(formats.shop_count) || 0,
    serp_pages_seen: Number(formats.rows_seen) || 0,
    evidence_status: observed ? 'serp_formats_observed' : 'insufficient_data',
    preserve_existing: !newPage,
    complementary: hasComplementaryValue ? { approximate_max_share: 0.25, purpose: tool ? 'tool_instructions' : 'optional_tool' } : null,
    primary_action: tool && offer ? { url: offer.url, purpose: 'access_tool', placement: 'above_the_fold', verification: offer.verification } : null
  };
}

function imageBrief(plan, language) {
  if (plan.preserve_existing || !plan.primary_action) return [];
  const options = {
    en: ['tool.webp', 'Tool interface', 'Where to enter the information and start.', 'Capture the live tool in use with non-personal input. Show the input and main button without inventing any results. Use descriptive alt text and include the essential instructions as visible text.'],
    nl: ['hulpmiddel.webp', 'Scherm van het hulpmiddel', 'Hier voer je de gegevens in en start je het hulpmiddel.', 'Leg het werkende hulpmiddel vast met niet-persoonlijke invoer. Toon het invoerveld en de startknop zonder resultaten te verzinnen. Gebruik beschrijvende alt-tekst en zet de belangrijkste instructies ook in de zichtbare tekst.'],
    es: ['herramienta.webp', 'Interfaz de la herramienta', 'Dónde introducir los datos e iniciar la herramienta.', 'Captura la herramienta en funcionamiento sin datos personales. Muestra el campo y el botón de inicio sin inventar resultados. Usa texto alternativo descriptivo y repite las instrucciones esenciales en el texto visible.']
  };
  const locale = Object.hasOwn(options, language) ? language : 'en';
  const [filename, alt_text, caption, instructions] = options[locale];
  return [{
    kind: 'actual_product_screenshot', source_url: plan.primary_action.url, section: 'tool_instructions',
    language: locale, filename, alt_text, caption, instructions, aspect_ratio: '16:9', loading: 'lazy_below_fold'
  }];
}

// Competitors are research only (AGENTS.md). Their names must never reach the reader-facing parts of a brief: the
// Spanish "seo checker" brief named Seobility, Semrush, Ahrefs and Rank Math in its opening and its outline.
const GENERIC_BRANDS = new Set(['medium','blog','blogs','wiki','news','info','online','web','seo','tools','tool','site','home','help','support','docs','forum','reddit','quora','youtube','linkedin','facebook','twitter','instagram','amazon']);
// Names the AI systems mention (Seobility, Semrush SEO Checker…) are competitors too, unless they are the search engines'
// own tools or the site itself (owner 2026-11-29: Seobility, Semrush and DebugBear stayed in the reader text).
const OFFICIAL_VENDORS = new Set(['google','bing','microsoft','apple','yandex','baidu','openai','chatgpt','perplexity','claude','anthropic','gemini','copilot','youtube','wikipedia']);
const NAME_NOISE = new Set(['seo','free','gratis','best','top','online','website','web','tool','tools','checker','herramienta','herramientas','the','site','page','search','analyzer','audit']);
// The words the research itself uses as ordinary language: lowercase words inside a sentence (not its first word), without
// URLs or domains. Owner 2026-12-16: ranked.ai, progress.com, sanity.io and contentatscale.ai made "ranked", "track
// progress", "sanity check" and "content at scale" competitor names, and 32 sentences of a brief were removed.
function ordinaryLanguage(text) {
  const plain = String(text || '').replace(/\bhttps?:\/\/\S+/gi, ' ').replace(/\S+\.[a-z]{2,}(?:\/\S*)?/gi, ' ');
  return plain.split(/(?<=[.!?])\s+|\n+/u).map(sentence => {
    const tokens = sentence.trim().split(/\s+/).slice(1);
    return tokens.map(token => /^[\p{Ll}\p{N}'’-]+[,;:]?$/u.test(token) ? fold(token).replace(/[,;:]$/, '') : '|').join(' ');
  }).join(' | ');
}
// briefText: the brief's own sentences (live revision 2026-12-20: keyword.com was an AI source, so every sentence with
// the ordinary word "keyword" went, and with it the H1, the SEO title and the direct answer). A word the brief itself
// writes lowercase inside a sentence is an ordinary word there too; a brand name is written as a name or as its domain.
function competitorBrands({ serpUrls = [], aiLeads = [], competitorTable = [], ownUrl = '', aiCompanies = [], ordinaryText = '', briefText = '' } = {}) {
  const own = siteOf(ownUrl);
  const out = new Map();
  const ordinary = ordinaryLanguage([ordinaryText, briefText].filter(Boolean).join('\n'));
  const add = (name, source) => {
    const key = fold(name).replace(/[^\p{L}\p{N}]+/gu, '');
    // The search engines and AI vendors themselves are never a competitor name, whatever domain they came from.
    if (key.length < 4 || GENERIC_BRANDS.has(key) || OFFICIAL_VENDORS.has(key) || out.has(key)) return;
    const letters = [...key].map(ch => ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[\\s\\-_.]?');
    const re = new RegExp('(?<![\\p{L}\\p{N}])' + letters + '(?![\\p{L}\\p{N}])', 'u');
    // Used as an ordinary word in the research: only the written-out domain (ranked.ai) names the competitor.
    if (ordinary && re.test(ordinary)) {
      out.set(key, { name: key, source, ordinary_word: true, re: new RegExp('(?<![\\p{L}\\p{N}])' + key + '\\.[a-z]{2,}(?![\\p{L}\\p{N}])', 'u') });
      return;
    }
    out.set(key, { name: key, source, re });
  };
  const fromUrl = (url, source) => {
    const value = typeof url === 'string' ? url : url && (url.url || url.link || url.exact_url);
    if (!value || isOfficial(value)) return;
    const site = siteOf(value);
    if (!site || site === own) return;
    add(site.split('.')[0], source);
  };
  for (const url of serpUrls || []) fromUrl(url, 'serp');
  for (const url of aiLeads || []) fromUrl(url, 'ai_answer');
  for (const row of competitorTable || []) {
    const value = row && (row.exact_url || row.url || (row.domain ? 'https://' + String(row.domain).replace(/^https?:\/\//, '') : ''));
    if (value) fromUrl(value, 'competitor_table');
    const name = String(row && row.company_or_publisher || '').trim();
    if (name && !(value && (isOfficial(value) || siteOf(value) === own))) add(name, 'competitor_table');
  }
  const ownStem = (own || '').split('.')[0];
  for (const raw of aiCompanies || []) {
    const name = String(raw || '').trim();
    const parts = name.split(/\s+/).map(part => fold(part).replace(/[^\p{L}\p{N}]+/gu, '')).filter(Boolean);
    if (!parts.length || OFFICIAL_VENDORS.has(parts[0]) || parts.every(part => NAME_NOISE.has(part))) continue;
    if (ownStem && parts.join('').includes(ownStem)) continue;
    // The brand is the name without generic words ("Semrush SEO Checker" -> semrush, "Screaming Frog SEO Spider" -> screamingfrog).
    const brand = [];
    for (const part of parts) { if (NAME_NOISE.has(part)) break; brand.push(part); }
    if (brand.length) add(brand.slice(0, 2).join(''), 'ai_answer');
  }
  return [...out.values()];
}
const namedCompetitors = (text, brands) => {
  const folded = fold(text);
  return (brands || []).filter(brand => brand.re.test(folded)).map(brand => brand.name);
};
const READER_FIELDS = ['opening_passage','ai_answer','page_blueprint','definitive_outline','quick_facts','use_cases','paa_questions',
  'recommended_title_h1','meta_package','faq_questions','conclusion','action_plan'];
function stringsOf(value, skipKeys = []) {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(item => stringsOf(item, skipKeys));
  if (value && typeof value === 'object') return Object.entries(value).filter(([key]) => !skipKeys.includes(key)).flatMap(([, child]) => stringsOf(child, skipKeys));
  return [];
}
// The reader-facing text of a brief, for the ordinary-word check of the competitor names.
const readerText = brief => READER_FIELDS.flatMap(key => stringsOf(brief && brief[key], key === 'paa_questions' ? ['q'] : [])).join('\n');
// The reader-facing fields that name a competitor (a real Google question in paa_questions[].q stays verbatim).
function competitorFields(brief, brands) {
  return READER_FIELDS.filter(key => stringsOf(brief && brief[key], key === 'paa_questions' ? ['q'] : []).some(text => namedCompetitors(text, brands).length));
}
// Starts with a link word, or has a pointing word among its first three words ("Koppel dit aan…", "Use this to…").
// "dat/that/it/eso" only at the start: inside a sentence they are mostly a conjunction ("Zorg dat…", "Make sure that…").
const LEANS_ON_BEFORE = /^\s*(?:(?:daarom|daarnaast|daarmee|daarbij|hiermee|hierbij|ook|zo|dat|that|it|those|eso|so|also|then|así|también|además)\b|(?:[\p{L}-]+\s+){0,2}(?:dit|deze|this|these|esto|esta|este|estos|estas|ello)\b)/iu;
// Last resort after the model repair: remove only the sentences (and outline sections) that name a competitor.
function scrubCompetitorSentences(brief, brands) {
  let removed = 0;
  const clean = text => {
    if (!namedCompetitors(text, brands).length) return text;
    const parts = String(text).split(/(?<=[.!?])\s+/u);
    // A sentence that leans on the one removed before it ("Koppel dit aan…", "This also…") goes with it (live brief
    // 2026-12-20: an FAQ answer was left as "Koppel dit aan organisch verkeer en conversies.").
    const kept = [];
    let dropped = false;
    for (const part of parts) {
      dropped = namedCompetitors(part, brands).length > 0 || (dropped && LEANS_ON_BEFORE.test(part));
      if (!dropped) kept.push(part);
    }
    removed += parts.length - kept.length;
    return kept.join(' ').trim();
  };
  const walk = (value, key) => {
    if (typeof value === 'string') return key === 'q' ? value : clean(value);
    if (Array.isArray(value)) return value.map(item => walk(item, key)).filter(item => item !== '' && item !== undefined);
    if (value && typeof value === 'object') {
      const heading = value.h2 || value.heading;
      if (typeof heading === 'string' && namedCompetitors(heading, brands).length) { removed++; return undefined; }
      return Object.fromEntries(Object.entries(value).map(([k, child]) => [k, walk(child, k)]).filter(([, child]) => child !== undefined));
    }
    return value;
  };
  for (const key of READER_FIELDS) if (brief && brief[key] != null) brief[key] = walk(brief[key], key);
  // A step whose whole action named a competitor is gone, not an empty step (owner 2026-12-16).
  if (brief && Array.isArray(brief.action_plan)) brief.action_plan = brief.action_plan.filter(step => !step || typeof step !== 'object' || String(step.action || '').trim());
  return removed;
}
// One H1 for the whole brief: the SEO package's H1 wins; otherwise the recommended title fills it.
function alignH1(brief) {
  if (!brief) return brief;
  brief.meta_package = brief.meta_package && typeof brief.meta_package === 'object' ? brief.meta_package : {};
  const h1 = String(brief.meta_package.h1 || brief.recommended_title_h1 || '').trim();
  if (h1) { brief.meta_package.h1 = h1; brief.recommended_title_h1 = h1; }
  return brief;
}

function pageInMarket(page, pages, region) {
  const market = String(region || '').toLowerCase();
  const locale = marketOf(page.url);
  return !market || locale === market || (!locale && !pages.some(other => marketOf(other.url) === market));
}

function contentMatch(topic, pages, { region } = {}) {
  if (!pricing.test(topic)) return null;
  return pages.find(page => page.type === 'service' && page.pricing && pageInMarket(page, pages, region) &&
    hasTopic(topic, page.heading) && hasTopic(topic, page.pricing.passage)) || null;
}

function pricingEvidenceUrl(site, value) {
  if (value == null || value === '') return null;
  const { validateUrl } = require('./growth-public-html-reader.cjs');
  const { hostOf } = require('./tracker-domain-guard.cjs');
  const host = hostOf(site);
  const message = 'Use an exact public HTTPS pricing page on the same website';
  if (typeof value !== 'string' || value.length > 500) throw Error(message);
  let url;
  try { url = validateUrl(value.trim()); } catch { throw Error(message); }
  if (!host || hostOf(url.href) !== host || url.search || value.includes('#')) throw Error(message);
  return url.href;
}

function missingInformation(topic, pages) {
  if (!pricing.test(topic)) return { state: 'complete' };
  const observed = pages.find(page => page.pricing && hasTopic(topic, page.pricing.passage));
  return observed ? { state: 'complete', pricing: observed.pricing.status, source: observed.url, excerpt: observed.pricing.passage }
    : { state: 'needs_input', field: 'pricing', accepted: ['published_price_source', 'on_request_confirmed'] };
}

function repairPricingDraft(brief, page, { region, sourceId } = {}) {
  if (brief?.missing_information?.state !== 'needs_input' || brief.missing_information.field !== 'pricing') {
    throw Error('This draft does not need price evidence');
  }
  const evidence = missingInformation(brief.keyword, [page]);
  if (!evidence.source || !pageInMarket(page, [page], region)) throw Error('The exact page has no relevant price evidence for this market');
  const revised = structuredClone(brief);
  delete revised.generation_usage;
  if (revised.what_we_checked) delete revised.what_we_checked.generation_usage;
  revised.missing_information = evidence;
  revised.opening_passage = { ...revised.opening_passage, direct_answer: evidence.excerpt };
  revised.ai_answer = { ...revised.ai_answer, direct_answer: evidence.excerpt };
  for (const field of ['answer', 'short_answer']) {
    if (Object.hasOwn(revised.ai_answer, field)) revised.ai_answer[field] = evidence.excerpt;
  }
  if (Array.isArray(revised.ai_answer.key_takeaways)) {
    revised.ai_answer.key_takeaways = revised.ai_answer.key_takeaways.filter(value => !pricing.test(String(value)));
  }
  if (Array.isArray(revised.quick_facts)) {
    revised.quick_facts = revised.quick_facts.filter(fact => !pricing.test(String(fact?.label || '') + ' ' + String(fact?.value || '')));
  }
  for (const field of ['definitive_outline', 'page_blueprint']) {
    if (Array.isArray(revised[field])) {
      revised[field] = revised[field].map(section => section && pricing.test(String(section.citation_hook || ''))
        ? { ...section, citation_hook: evidence.excerpt } : section);
    }
  }
  if (revised.content_decision?.recommended_treatment === 'CREATE_NEW_PAGE' && contentMatch(brief.keyword, [page], { region })) {
    revised.content_decision = { ...revised.content_decision,
      recommended_treatment: 'EXPAND_EXISTING_PAGE', closest_existing_url: page.url, cannibalization_risk: 'high',
      existing_page_check: { method: 'live_service_and_price_content', url: page.url, excerpt: evidence.excerpt } };
    const { reason } = revised.content_decision;
    if (reason) delete revised.content_decision.reason;
    if (revised.meta_package) revised.meta_package.url_slug = new URL(page.url).pathname;
    if (revised.cannibalization_review?.reason === 'same_market_create_plan') {
      revised.cannibalization_review = { state: 'resolved_by_existing_page', url: page.url };
    }
    delete revised.hub_spoke_plan;
  }
  revised.pricing_repair = { source_brief_id: sourceId, source_url: page.url, method: 'verified_public_page' };
  return revised;
}

function alignOpening(brief) {
  const answer = brief.opening_passage?.direct_answer;
  if (typeof answer !== 'string' || !answer.trim() || /^insufficient_data$/i.test(answer)) return;
  if (brief.ai_answer && typeof brief.ai_answer === 'object') brief.ai_answer.direct_answer = answer;
}

function overlappingPlan(topic, region, plans) {
  const identity = words(topic).join(' ');
  return plans.some(plan => words(plan.keyword).join(' ') === identity &&
    String(plan.region || '').toLowerCase() === String(region || '').toLowerCase() &&
    plan.brief_json?.content_decision?.recommended_treatment === 'CREATE_NEW_PAGE');
}

function prewritePublicationBlockers(brief) {
  const blockers = [];
  if (brief?.missing_information?.state === 'needs_input') {
    blockers.push({ code: 'missing_pricing', message: 'Confirm pricing evidence before publication' });
  }
  if (brief?.metadata_review?.issues?.length) {
    blockers.push({ code: 'seo_metadata', message: 'Review the SEO metadata before publication' });
  }
  if (brief?.cannibalization_review?.state === 'needs_review') {
    blockers.push({ code: 'overlapping_plan', message: 'Review the overlapping publication plan first' });
  }
  return blockers;
}

// A model that runs out of characters stops mid-phrase: on a preposition, article or conjunction, or on "and doing." /
// "& Verbeter" with nothing after it (owner 2026-11-28: "Strategies for", "and achieving.", "Direct & Verbeter").
const dangling = new Set(['a','an','the','for','and','or','of','to','in','on','at','with','by','from','into','your','our','their',
  'een','de','het','voor','en','of','van','met','naar','op','in','je','jouw','uw','te','om','bij','door',
  'un','una','el','la','los','las','de','del','y','o','para','con','por','en','tu','su','al','que']);
function cutOff(text) {
  const clean = String(text || '').trim().replace(/[.!?]+$/, '');
  const parts = fold(clean).match(/[\p{L}\p{N}]+/gu)||[];
  const last = parts[parts.length - 1] || '';
  if (dangling.has(last)) return true;
  // A Spanish question or exclamation that opens and never closes (owner 2026-12-29: "…: ¿quién ayuda a que ChatGPT recomiende").
  if (/¿[^?]*$/.test(String(text || '')) || /¡[^!]*$/.test(String(text || ''))) return true;
  // Dutch adjective at the end of the live #207 title: a noun is missing.
  if(last==='professionele')return true;
  // "… Direct & Verbeter": one word after "&" at the length where models get cut off (a short "Prijzen & Tarieven" is fine).
  if (clean.length >= 50 && /&\s*[\p{L}]+$/u.test(clean)) return true;
  const previous = parts[parts.length - 2] || '';
  return ['and','or','en','of','y','o'].includes(previous) && /(?:ing|end|ando|iendo)$/.test(last) && /\.\s*$/.test(String(text).trim());
}

// Unverified numbers in any page language (owner 2026-11-29: "más de 100 señales críticas" passed the English-only check).
const QUANTITY = String.raw`(?:more\s+than|over|up\s+to|at\s+least|más\s+de|hasta|al\s+menos|meer\s+dan|ruim|tot\s+wel|minstens|ten\s+minste)`;
const quantityRe = new RegExp(String.raw`(?<![\p{L}\p{N}])` + QUANTITY + String.raw`\s+\d[\d.,]*\s*\p{L}`, 'iu');
const plusRe = /(?<![\p{L}\p{N}])\d[\d.,]*\s*\+\s*\p{L}/u;
const countedRe = /(?<![\p{L}\p{N}-])\d[\d.,]*\s+(?:clientes?|empresas?|proyectos?|casos?|sitios(?:\s+web)?|negocios?|klanten|bedrijven|projecten|websites?|sites?|clients?|customers?|businesses?|projects?|años|jaar|jaren|years?)(?![\p{L}])/iu;
// An age limit ("mayores de 18 años", "18+", "ouder dan 18 jaar") is a rule, not a quantified claim (owner 2026-12-12: the
// definition of a Spanish brief was removed for "18 años"). Only ages 12-21 next to an age word or a plus sign are taken out.
const AGE_WORDS = String.raw`mayores?|menores?|over|under|aged?|ages?|older|younger|ouder|jonger|vanaf|boven|onder|edad(?:\s+m[ií]nima)?|minimum|m[ií]nimo|at\s+least|al\s+menos|minstens|mindestens|ab|über|plus\s+de|moins\s+de|maiores|menos\s+de`;
const AGE_LIMIT = new RegExp(String.raw`(?<![\p{L}])(?:` + AGE_WORDS + String.raw`)\s+(?:de\s+|than\s+|dan\s+|of\s+)?(?:1[2-9]|2[01])\s*(?:\+|años|years?(?:\s+old)?|jaar|jahren?|ans|anos)?(?![\p{L}\p{N}])`
  + String.raw`|(?<![\p{L}\p{N}])\+\s?(?:1[2-9]|2[01])(?![\p{N}])|(?<![\p{L}\p{N}])(?:1[2-9]|2[01])\s*\+(?=\s*(?:$|[).,;:!?/]|(?:for|para|voor|only|solo|alleen|content|contenido|inhoud|users?|usuarios|gebruikers)(?![\p{L}])))`, 'giu');
function withoutAgeLimits(text) { return String(text || '').replace(AGE_LIMIT, ''); }
function metricRiskAnyLanguage(text) {
  const value = withoutAgeLimits(text);
  return quantityRe.test(value) || plusRe.test(value) || countedRe.test(value);
}
// "[Tu Marca]", "[Your Brand]": a fill-in placeholder, never page text.
const placeholderRe = /\[[^\]\n]{2,40}\]/;
function dropPlaceholders(text) {
  return String(text || '').replace(/\s*(?:[|·:\-–—]|\b(?:con|with|met|de|del|van|of|by|por|door)\b)?\s*\[[^\]\n]{2,40}\]/giu, '')
    .replace(/\s{2,}/g, ' ').replace(/\s+([.,;:!?])/g, '$1').trim();
}

function metadataIssues(meta, topic, year) {
  const title = String(meta?.seo_title || '').trim();
  const description = String(meta?.meta_description || '').trim();
  const issues = [];
  if (!title || title.length > 70 || /(?:…|\.\.\.|[-–—:&])$/.test(title) || cutOff(title)) issues.push('seo_title_incomplete');
  if (description.length < 55 || description.length > 170 || /(?:…|\.\.\.|[-–—:])$/.test(description) || cutOff(description)) issues.push('meta_description_incomplete');
  if (/\b20\d{2}\b/.test(topic) === false && [...(title + ' ' + description).matchAll(/\b20\d{2}\b/g)].some(match => Number(match[0]) < year)) issues.push('stale_year');
  if ([title, description, String(meta?.h1 || '')].some(text => placeholderRe.test(text))) issues.push('placeholder');
  const terms = topicWords(topic);
  if (terms.length && !terms.some(word => words(title).includes(word))) issues.push('seo_title_off_topic');
  return issues;
}

// Repairs what metadataIssues can repair without inventing anything: an earlier year (the topic asks for none) becomes
// this year; a meta description that stops mid-phrase ends at its last complete sentence, if that keeps 55+ characters.
function repairMetadata(meta, topic, year) {
  if (!meta || typeof meta !== 'object') return meta;
  for (const key of ['seo_title', 'meta_description', 'h1']) if (typeof meta[key] === 'string' && placeholderRe.test(meta[key])) meta[key] = dropPlaceholders(meta[key]);
  if (!/\b20\d{2}\b/.test(String(topic || ''))) {
    for (const key of ['seo_title', 'meta_description', 'h1']) {
      if (typeof meta[key] === 'string') meta[key] = meta[key].replace(/\b20\d{2}\b/g, found => Number(found) < year ? String(year) : found);
    }
  }
  const description = String(meta.meta_description || '').trim();
  if (description && (cutOff(description) || /(?:…|\.\.\.|[-–—:])$/.test(description))) {
    const sentences = description.match(/[^.!?]*[.!?]+/g) || [];
    let kept = '';
    for (const sentence of sentences.slice(0, -1)) kept += sentence;
    kept = kept.trim();
    if (kept.length >= 55) meta.meta_description = kept;
  }
  return meta;
}

function metadataRecommendations(meta, { language, treatment, ownerTarget, image } = {}) {
  const newPage = treatment === 'CREATE_NEW_PAGE';
  const social = {
    title: String(meta?.seo_title || '').trim() || null,
    description: String(meta?.meta_description || '').trim() || null
  };
  return {
    status: 'proposed',
    language: language || null,
    open_graph: { ...social, image_brief: image?.filename || null },
    twitter: { ...social, image_brief: image?.filename || null },
    canonical: newPage ? ownerTarget || null : null,
    robots: newPage ? 'check_indexability_on_publication' : 'preserve_current_directives'
  };
}

function gapReview(brief) {
  const has = list => Array.isArray(list) && list.length > 0;
  const proposed = value => value ? 'proposed' : 'limited';
  const observed = value => value ? 'evidence_observed' : 'limited';
  return {
    content: proposed(has(brief.definitive_outline) || has(brief.page_blueprint)),
    search_intent: observed(brief.intent_plan?.evidence_status === 'serp_formats_observed'),
    entities: proposed(has(brief.entity_strategy?.primary)),
    competitors: observed(brief.competitor_gap_evidence?.status === 'page_specific_grounded'),
    ai_answers_and_citations: observed(Object.values(brief.ai_observations || {}).some(item => item?.answer === 'captured')),
    commercial: observed(brief.offer_research?.state === 'relevant_offer_observed'),
    actionability: proposed(has(brief.action_plan) || has(brief.definitive_outline)),
    evidence: observed(brief.source_review?.verified_count > 0),
    conversion: proposed(Boolean(brief.intent_plan?.primary_action))
  };
}

function schemaAdvice(types, page, format, actualSteps = false) {
  const present = page?.schema || [];
  const article = ['Article','BlogPosting','NewsArticle','TechArticle'];
  const application = ['SoftwareApplication', 'WebApplication', 'MobileApplication'];
  const tool = format?.primary === 'interactive_tool';
  const add = [...new Set(types)].filter(type => typeof type === 'string' && /^[A-Z][a-zA-Z]+$/.test(type) &&
    !present.includes(type) && !(article.includes(type) && (!page || present.some(existing => article.includes(existing)))) &&
    !(tool && [...application, 'Product', 'Service', 'Offer'].includes(type)) &&
    (type !== 'HowTo' || (actualSteps && format?.primary === 'editorial_help')));
  if (tool && page?.type === 'interactive_tool' && !present.some(type => application.includes(type))) add.push('WebApplication');
  return { existing: present, add, rich_results: 'not_assessed' };
}

function relevantInternalLinks(targets, pages, topic, target) {
  const offers = new Set(firstPartyOffers(topic, pages).map(page => page.url));
  return targets.filter(link => link.link_to !== target && String(link.anchor_text || '').trim() &&
    pages.some(page => page.url === link.link_to && (offers.has(page.url) ||
      (hasTopic(topic, page.heading) && page.type === 'content'))));
}

function verifiedSourceTargets(targets, captures) {
  return targets.filter(link => {
    const source = captures.get(link.exact_url);
    const claim = String(link.supports_claim || '').trim();
    return source && claim.length >= 8 && fold(source.text).replace(/\s+/g, ' ').includes(fold(claim).replace(/\s+/g, ' '));
  });
}

function sourceCaptureOrder(candidates, proposed) {
  const official = new Set(candidates.filter(item => isOfficial(item.exact_url)).map(item => item.exact_url));
  return [...new Set([...proposed.map(item => item?.exact_url).filter(url => official.has(url)), ...official])];
}

function reviewSourceTargets(candidates, proposed, captures) {
  const sources = new Set(candidates.map(item => item.exact_url));
  const eligible = proposed.filter(item => {
    const source = captures.get(item.exact_url);
    return sources.has(item.exact_url) && source && (isOfficial(item.exact_url) ||
      ['government_primary', 'academic_primary', 'standards_primary', 'original_research_report', 'official_first_party'].includes(source.authority?.authority_class));
  });
  const links = verifiedSourceTargets(eligible, captures).map(item => ({
    ...item,
    source_name: captures.get(item.exact_url).title || item.source_name,
    verification: 'claim_found_on_source'
  }));
  const unverified = proposed.length - links.length;
  return {
    links,
    coverage: {
      state: links.length ? (unverified ? 'partial' : 'checked') : proposed.length ? 'missing_evidence' : 'no_sources_selected',
      discovered_count: sources.size,
      read_count: [...sources].filter(url => captures.has(url)).length,
      selected_count: proposed.length,
      verified_count: links.length,
      unverified_count: unverified
    }
  };
}

// Questions are what people ask, never a claim made by the page (owner 2026-11-28: PAA questions were "removed claims").
function isQuestionField(path, value) {
  return typeof value === 'string' && /\?\s*$/.test(value) &&
    /(?:^|\.)(?:q|question|primary_question)$|(?:^|\.)(?:secondary_questions|questions|paa_questions)\[\d+\]$/.test(String(path || ''));
}
// "The provided context does not contain information about …" is the model saying it has no answer: not an answer.
const placeholderAnswer = /\b(?:(?:the\s+)?(?:provided\s+)?(?:context|information|brief)|(?:de\s+)?(?:aangeleverde\s+|gegeven\s+)?context|(?:el\s+)?contexto(?:\s+proporcionado)?)\b[^.]{0,40}\b(?:does\s+not|doesn't|did\s+not|bevat\s+geen|geeft\s+geen|no\s+(?:contiene|especifica|proporciona|ofrece))\b|\bthe context does not specify\b/i;
function cleanPaa(list) {
  // An answer that repeats an earlier answer word for word answers nothing new (owner 2026-12-16: three FAQ answers alike).
  const seen = new Set();
  return (Array.isArray(list) ? list : []).filter(item => item && typeof item.q === 'string' && item.q.trim() &&
    !(typeof item.a === 'string' && placeholderAnswer.test(item.a)) && !(typeof item.a === 'string' && !item.a.trim()))
    .filter(item => { if (typeof item.a !== 'string') return true; const key = fold(item.a).replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); if (seen.has(key)) return false; seen.add(key); return true; });
}

// Same site: equal registrable domain, so a scanner on app.example.com is the own site of www.example.com.
const multiPartSuffix = /^(?:co|com|org|net|gov|ac|edu)$/;
function siteOf(value) {
  let host;
  try { host = new URL(value).hostname.toLowerCase().replace(/\.$/, ''); } catch { return ''; }
  const labels = host.split('.');
  const keep = labels.length >= 3 && labels[labels.length - 1].length === 2 && multiPartSuffix.test(labels[labels.length - 2]) ? 3 : 2;
  return labels.slice(-keep).join('.');
}
function sameSite(a, b) {
  const one = siteOf(a);
  return Boolean(one) && one === siteOf(b);
}

function publicDiscoveryUrl(url, site) {
  if (!sameSite(url, site) || !['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.hash) return false;
  if (url.origin !== new URL(site).origin && url.protocol !== 'https:') return false;
  return !url.search || /^\?lang=(?:en|nl|es)$/i.test(url.search);
}

// Internal links from pages that were actually read (owner 2026-11-28: an empty list is not an answer). A page counts when
// it shares a topic word (stem) with the search, or is the own tool or service for it. Never the target itself.
const stop = new Set(['how','can','what','why','when','who','which','with','the','and','for','you','your','are','does','make','get',
  'hoe','wat','waarom','wanneer','kan','een','het','voor','met','mijn','jouw','van','zijn','wordt',
  'como','que','por','para','con','los','las','del','una','mas','puedo']);
const stem = word => word.replace(/(?:ings?|ers?|es|s|ing|en|e)$/,'').slice(0, 6);
const stems = text => new Set(words(text).filter(word => word.length >= 3 && !stop.has(word)).map(stem).filter(word => word.length >= 3));
// An own page read for the brief. A redirect inside the same site is followed (owner 2026-11-29: app.contentscale.site, the
// own SEO checker, was dropped on a redirect, so the brief did not know the tool exists); the page is the final address.
function ownPageFromRead(url, page, isBotCheck = () => false) {
  if (!page || page.status !== 200 || page.truncated || isBotCheck(page.html)) return null;
  const finalUrl = page.final_url || url;
  if (!publicDiscoveryUrl(new URL(finalUrl), url)) return null;
  return websitePage(finalUrl, page.html);
}
async function readOwnPage(url, reader, isBotCheck) {
  const page = await reader(url, { timeout: 8000, redirects: 3, limit: RESEARCH_HTML_LIMIT });
  return ownPageFromRead(url, page, isBotCheck);
}
// The market of a page: an es./nl./en. subdomain or an /es/ /nl/ /en/ first path segment; '' is the site's default market.
function marketOfUrl(value) {
  let url;
  try { url = new URL(String(value)); } catch { return ''; }
  const labels = url.hostname.toLowerCase().split('.');
  if (labels.length > 2 && ['es', 'nl', 'en'].includes(labels[0])) return labels[0];
  const segment = url.pathname.toLowerCase().split('/')[1] || '';
  return ['es', 'nl', 'en'].includes(segment) ? segment : /^\?lang=(en|nl|es)$/i.exec(url.search)?.[1].toLowerCase() || '';
}
// A whole anchor: the heading up to its first ":" "|" or dash, and never ending on "y", "en", "the"… (owner 2026-11-29).
function wholeAnchor(heading) {
  let text = String(heading || '').replace(/\s+/g, ' ').trim();
  // Also at the end of a sentence (owner 2026-12-16: "Your AI Tool Writes in 2 Minutes. Google Ignores").
  const head = text.split(/\s*(?::|\||—|–|\s-\s|(?<=[\p{L}\p{N}])[.!?](?=\s+\p{Lu}))\s*/u)[0];
  if (head && head.split(' ').length >= 2) text = head;
  let parts = text.split(' ');
  if (parts.length > 9) parts = parts.slice(0, 9);
  while (parts.length > 2 && dangling.has(parts[parts.length - 1].toLowerCase().replace(/[^\p{L}]/gu, ''))) parts.pop();
  return parts.join(' ').replace(/[,;:]+$/, '');
}
// A private address is never a link in a brief (owner 2026-12-16: a tracker link with its secret key was proposed): a path
// segment that is a key (long hex or random string), the private views (/track/, /owner, /admin, /api/, /r/), or a key in
// the query.
// A promise to the reader is softened; an instruction stays an instruction (owner 2026-12-16: "ensure" became "aims to
// support", which broke "make sure your robots.txt … does not block these bots").
function softenPromise(value) {
  return String(value || '')
    .replace(/\bguarantees?\b/gi, 'can support')
    .replace(/\bwill\s+ensure\b/gi, 'can help make sure')
    .replace(/\bensures\b/gi, 'helps make sure')
    .replace(/\bensuring\b/gi, 'making sure')
    .replace(/\bEnsure\b/g, 'Make sure').replace(/\bensure\b/gi, 'make sure')
    .replace(/\s{2,}/g, ' ').trim();
}
function privateUrl(value) {
  let url;
  try { url = new URL(String(value)); } catch { return true; }
  const segments = url.pathname.split('/').filter(Boolean);
  if (segments.some(seg => /^[a-f0-9]{24,}$/i.test(seg) || (/^[A-Za-z0-9_-]{20,}$/.test(seg) && /\d/.test(seg) && /[A-Za-z]/.test(seg) && !/-/.test(seg)))) return true;
  if (/^(?:track|owner|admin|api|r)$/i.test(segments[0] || '') || segments.includes('r') && segments.length > segments.indexOf('r') + 1) return true;
  return [...url.searchParams.keys()].some(key => /^(?:k|key|token|access|secret|auth|sig|signature)$/i.test(key));
}
// Words nearly every page of the site has in its heading (the brand: "content" on contentscale.site) say nothing about a
// shared topic (owner 2026-12-16: the Lead Crawler page "shared the topic: content").
function siteWideStems(pages) {
  const count = new Map();
  for (const page of pages) for (const word of stems(page.heading)) count.set(word, (count.get(word) || 0) + 1);
  // Only with enough pages to tell: on a handful of pages a shared word is still a real topic.
  if (pages.length < 8) return new Set();
  const limit = Math.ceil(pages.length * 0.5);
  return new Set([...count].filter(([, n]) => n >= limit).map(([word]) => word));
}
function suggestInternalLinks(targets, pages, topic, target, { min = 3, max = 6, market } = {}) {
  pages = (Array.isArray(pages) ? pages : []).filter(page => page && !privateUrl(page.url));
  targets = (Array.isArray(targets) ? targets : []).filter(link => link && !privateUrl(link.link_to));
  const common = siteWideStems(pages);
  // Content from another market is not linked (a Spanish page does not send readers to the Dutch homepage); the own tool may be.
  const targetMarket = typeof market === 'string' ? market : /^https?:/i.test(String(target || '')) ? marketOfUrl(target) : null;
  const typeOf = url => (pages.find(page => page.url === url) || {}).type;
  const sameMarket = (url, type) => targetMarket === null || type === 'interactive_tool' || marketOfUrl(url) === targetMarket;
  const chosen = relevantInternalLinks(Array.isArray(targets) ? targets : [], pages, topic, target).filter(link => sameMarket(link.link_to, typeOf(link.link_to)));
  const seen = new Set(chosen.map(link => link.link_to));
  const want = new Set([...stems(topic)].filter(word => !common.has(word)));
  const wantsTool = /\b(?:check|checker|scan|scanner|tool|audit|comprobador|controle)\b/i.test(topic);
  const scored = pages.filter(page => page.url !== target && !seen.has(page.url) && sameMarket(page.url, page.type)).map(page => {
    const shared = [...stems(page.heading)].filter(word => want.has(word));
    const own = page.type !== 'content' && (wantsTool ? page.type === 'interactive_tool' : true) && shared.length > 0 ||
      (wantsTool && page.type === 'interactive_tool' && stems(page.heading).size > 0 &&
        // A tool page for this search: an SEO, website or content check, not any app page whose heading has the brand word.
        (/\b(?:seo|website|site|pagina|página)\b/i.test(page.heading) || /\bcontent\b/i.test(page.heading) && /\b(?:check(?:er)?|scan(?:ner)?|score|audit|analy[sz]er|quality)\b/i.test(page.heading)));
    return { page, shared, own };
  }).filter(item => item.own || item.shared.length > 0)
    .sort((a, b) => (b.own - a.own) || (b.shared.length - a.shared.length));
  for (const { page, shared, own } of scored) {
    if (chosen.length >= max) break;
    const anchor = wholeAnchor(page.h1 || page.heading || '');
    if (!anchor) continue;
    chosen.push({ link_to: page.url, anchor_text: anchor, reason: own ? 'Own ' + (page.type === 'interactive_tool' ? 'tool' : 'service') + ' for this search' : 'Shares the topic: ' + shared.join(', ') });
    seen.add(page.url);
  }
  return chosen.slice(0, max);
}
function linkResearch({ sitemapUrls = 0, pagesRead = 0, internal = [], external = [], externalCandidates = 0 } = {}) {
  const count = internal.length;
  return {
    internal: { state: count >= 3 ? 'ok' : count ? 'few' : 'none_found', count, sitemap_urls: sitemapUrls, pages_read: pagesRead,
      reason: count >= 3 ? 'Relevant own pages were read and checked.' : sitemapUrls === 0
        ? 'No sitemap could be read, so only ' + pagesRead + ' page(s) of the site were checked. Add internal links by hand.'
        : 'Read ' + pagesRead + ' of ' + sitemapUrls + ' sitemap pages; fewer than three share this topic. Add internal links by hand.' },
    external: { state: external.length ? 'ok' : 'none_verified', count: external.length, candidates: externalCandidates,
      reason: external.length ? 'Each external link was verified on its source page.'
        : 'No primary source was verified for the general link recommendations. Sources in the list section are checked separately.' }
  };
}

const writerFields = new Set(['keyword','language','search_intent','content_decision','meta_package','gap_review','ai_answer','opening_passage',
  'definitive_outline','page_blueprint','fact_safety','internal_link_targets','external_link_targets','source_review','surgical_changes',
  'preserve_sections','action_plan','quick_facts','paa_questions','conclusion','first_party_offers','offer_research','seed_research','intent_plan','image_brief','schema_advice','missing_information','metadata_review','cannibalization_review',
  'entity_strategy','growth_context','growth_audience_check','ai_systems_analysis','aio_citation_gap','ai_overview_citation_strategy','link_research','brief_review','information_gain','expert_input']);
// The placeholder for a competitor's name follows the brief language (owner 2026-12-12: "Describes a ranking page AI" in a
// Spanish brief).
const COMPETITOR_PLACEHOLDER = { es: 'una página del ranking', nl: 'een pagina uit de ranking', de: 'eine rankende Seite', fr: 'une page du classement', pt: 'uma página do ranking', it: 'una pagina in classifica' };
function competitorPlaceholder(language) { return COMPETITOR_PLACEHOLDER[String(language || '').trim().toLowerCase().slice(0, 2)] || 'a ranking page'; }
// A competitor row with nothing to add (another intent): "N/A", "No aplica", "Niet van toepassing", "None" (owner 2026-12-12).
const NOTHING_TO_ADD = /^\s*(?:n\/?a\b|none\b|nothing\b|no\s+aplica\b|ninguno\b|niet\s+van\s+toepassing\b|geen\b|nicht\s+zutreffend\b|-+\s*$)/i;
// The competitor filter of the writer text, reusable (owner 2026-12-18: the writer view follows the same rules).
function writerFilter(brief) {
  const ownUrl = brief.website_evidence?.origin || brief.first_party_offers?.[0]?.url || brief.content_decision?.closest_existing_url;
  const sites = competitorSites({ competitorTable: brief.competitor_table, ownUrl });
  const domains = [...sites].filter(domain => isCompetitorLink('https://' + domain, sites));
  const names = (brief.competitor_table || []).filter(entry => domains.some(domain => fold(entry.domain).endsWith(domain)))
    .map(entry => String(entry.company_or_publisher || '').trim()).filter(name => name.length >= 4);
  const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // With an article in front ("the Yoast SEO plugin") and a domain ending after it ("Ranked.ai"), so no "the a ranking page"
  // or "a ranking page.ai" is left (owner 2026-12-16).
  // A domain stem the brief itself uses as an ordinary word ("ferries" for ferries.example) is matched only with its
  // domain ending, as in competitorBrands (owner 2026-12-18).
  const strings = []; (function walk(v, key) { if (typeof v === 'string') { if (!['domain', 'company_or_publisher', 'exact_url', 'url'].includes(key)) strings.push(v); } else if (Array.isArray(v)) v.forEach(x => walk(x, key)); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, k); })(brief);
  const ordinary = ' ' + ordinaryLanguage(strings.join('\n')) + ' ';
  const mention = new RegExp('(?:\\b(?:the|het|el|la|los|las)\\s+)?(?:' + [...domains, ...domains.map(domain => domain.replace(/\.[^.]+$/, '')).filter(stem => stem.length >= 4 && !ordinary.includes(' ' + fold(stem) + ' ')), ...names]
    .map(escape).sort((a, b) => b.length - a.length).join('|') + ')(?:\\.[a-z]{2,}(?![a-z]))?', 'gi');
  const competitorUrl = value => typeof value === 'string' && /^https?:\/\//i.test(value.trim()) && isCompetitorLink(value.trim(), sites);
  // Research stays useful for the writer: the competitor's name and links are taken out, the finding stays (owner 2026-11-28).
  // In the research itself, the summaries of what each AI answered, the names stay (owner 2026-12-14: "bol.com" became "een
  // pagina uit de ranking" in the middle of an AI answer). The text the writer turns into the page stays anonymous.
  // Owner decision 2026-12-30: a brief that may name competitors keeps their names and links in the writer text; the
  // competitor check (competitorUrl) still knows them, so their claims can be attributed.
  const named = brief && brief.competitor_mode === 'name';
  const anonymize = (value, keepNames) => {
    let text = named ? String(value) : value.replace(/https?:\/\/[^\s<>()"]+/gi, url => isCompetitorLink(url.replace(/[.,;:)]+$/, ''), sites) ? '' : url);
    if (!named && !keepNames && (domains.length || names.length)) text = text.replace(mention, competitorPlaceholder(brief.language));
    return text.replace(/\s+([.,;:])/g, '$1').replace(/\s{2,}/g, ' ').trim();
  };
  return { sites, anonymize, competitorUrl };
}

function writerBrief(brief) {
  const { anonymize, competitorUrl } = writerFilter(brief);
  // inAi: inside ai_systems_analysis, where only answer_summary (what that AI answered) keeps its names; the gaps and other
  // findings the writer acts on stay anonymous.
  function safe(value, inAi, keepNames) {
    if (typeof value === 'string') return anonymize(value, keepNames);
    if (Array.isArray(value)) return value.map(item => safe(item, inAi)).filter(item => item !== undefined && item !== '');
    if (value && typeof value === 'object') {
      if (['exact_url', 'url', 'link_to', 'source_url'].some(key => competitorUrl(value[key]))) return undefined;
      return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, safe(child, inAi || key === 'ai_systems_analysis', inAi && key === 'answer_summary')]).filter(([, child]) => child !== undefined));
    }
    return value;
  }
  const writer = safe(Object.fromEntries(Object.entries(brief).filter(([key]) => writerFields.has(key))));
  const gaps = (Array.isArray(brief.competitor_table) ? brief.competitor_table : []).map((entry, index) => ({
    position: Number(entry?.rank) || index + 1,
    has: safe(String(entry?.what_they_have || '')), gap: safe(String(entry?.the_gap || '')), add: safe(String(entry?.what_to_add || ''))
  })).filter(entry => (entry.gap || entry.add) && !NOTHING_TO_ADD.test(entry.add));
  if (gaps.length) writer.competition_gaps = gaps;
  // A quick fact without a value tells the writer nothing (owner 2026-12-12: "Regulación Relevante (España)" with no value).
  if (Array.isArray(writer.quick_facts)) writer.quick_facts = writer.quick_facts.filter(f => !f || typeof f !== 'object' || String(f.value ?? '').trim());
  return writer;
}

function googleObservation(evidence, searchAnswerBox) {
  const source = evidence?.google_source || evidence?.source || null;
  return { source, answer: evidence?.checked ? 'captured' : 'unknown', overview: source === 'no_ai_overview' ? 'observed_absent'
    : source === 'ai_overview' && evidence.checked ? 'observed_present' : 'unknown', search_answer_box: Boolean(searchAnswerBox) };
}

function aiObservations(evidence, google) {
  return Object.fromEntries(['google_aio','chatgpt','perplexity','claude','copilot'].map(engine => {
    const row = evidence?.[engine];
    if (engine === 'google_aio') return [engine, { ...google, citation: 'unknown' }];
    const source = row?.checked ? row.source : null;
    const domains = source === 'automatic_fallback' ? (row.automatic_cited_domains || []) : [];
    return [engine, { source, answer: row?.checked ? 'captured' : 'unknown',
      citation: domains.length ? 'provider_listed_domain' : 'unknown', listed_domains: domains }];
  }));
}

const allowedIntents = ['informational','commercial','transactional','navigational'];
function selectIntent(automatic, requested) {
  const chosen = String(requested || '').toLowerCase();
  return { primary: allowedIntents.includes(chosen) ? chosen : automatic, auto_detected: automatic,
    overridden: allowedIntents.includes(chosen), user_override: allowedIntents.includes(chosen) ? chosen : null };
}

function zeroThinkingModel(model) {
  return /^gemini-2\.5-flash(?:-lite)?(?:-\d{3})?$/.test(String(model || '')) ? model : 'gemini-2.5-flash-lite';
}

function geminiUsage(model, response) {
  const usage = response?.usageMetadata || {};
  const token = value => Number.isFinite(value) && value >= 0 ? value : 0;
  const input = token(usage.promptTokenCount);
  const output = token(usage.candidatesTokenCount);
  const reasoning = token(usage.thoughtsTokenCount);
  const tool = token(usage.toolUsePromptTokenCount);
  const total = token(usage.totalTokenCount) || input + output + reasoning + tool;
  return { model, provider_model_version: response?.modelVersion || null, requested_thinking_budget: 0,
    input_tokens: input, output_tokens: output, thinking_tokens: reasoning, billable_output_tokens: output + reasoning,
    total_tokens: total, tool_input_tokens: tool, unclassified_tokens: Math.max(0, total - input - output - reasoning - tool),
    cached_input_tokens: token(usage.cachedContentTokenCount), reasoning_observed_with_zero_budget: reasoning > 0,
    usage_reported: Boolean(response?.usageMetadata), billing_verified: false };
}

module.exports = { softenPromise, privateUrl, stems, fold, siteWideStems, competitorPlaceholder, withoutAgeLimits, ownPageFromRead, metricRiskAnyLanguage, marketOfUrl, wholeAnchor, repairMetadata,
  serpFormats, websitePage, firstPartyOffers, offerResearch, seedResearch, intentPlan, imageBrief, publicDiscoveryUrl, readOwnPage, contentMatch, pricingEvidenceUrl, missingInformation, repairPricingDraft, alignOpening, overlappingPlan,
  prewritePublicationBlockers, metadataIssues, metadataRecommendations, gapReview, schemaAdvice, relevantInternalLinks, verifiedSourceTargets, sourceCaptureOrder, reviewSourceTargets, writerBrief, writerFilter, googleObservation, aiObservations,
  cutOff, isQuestionField, cleanPaa, sameSite, siteOf, suggestInternalLinks, linkResearch,
  competitorBrands, namedCompetitors, competitorFields, scrubCompetitorSentences, readerText, alignH1,
  selectIntent, zeroThinkingModel, geminiUsage
};
