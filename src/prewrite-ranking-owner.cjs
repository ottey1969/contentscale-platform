'use strict';
// Pre-Write Brief: which page of this site does Google already rank for the keyword? (owner 2026-12-18, "content at scale":
// the homepage ranked #1 in the US, but the Brief advised to expand /content-at-scale/ because its address holds every word
// of the keyword. Strengthening that second page would compete with the page that already earns the clicks.)
// The page Google ranks highest in this market is the one to improve. Other own pages for the same keyword are listed as
// pages that compete with it (cannibalisation), with what to do about them.
const { marketOf, normUrl, sameUrl } = require('./prewrite-existing-page.cjs');

const SYSTEMS = { google_aio: 'Google AI Overview', chatgpt: 'ChatGPT', perplexity: 'Perplexity', claude: 'Claude', copilot: 'Copilot' };
// Which AI systems cite this exact page in the answers of this brief, and which checked systems do not (owner 2026-12-18:
// Google AI Overview linked contentscale.site/content-at-scale/ for "What does content at scale mean?").
function citedBy(brief, url) {
  const b = brief && typeof brief === 'object' ? brief : {};
  const cited = [], notCited = [];
  for (const [key, label] of Object.entries(SYSTEMS)) {
    const row = b.ai_systems_analysis && b.ai_systems_analysis[key];
    const urls = [].concat(row && Array.isArray(row.exact_page_citations) ? row.exact_page_citations : [],
      row && Array.isArray(row.citation_sources) ? row.citation_sources.map(x => x && x.exact_url) : [],
      (Array.isArray(b.ai_source_leads) ? b.ai_source_leads : []).filter(l => l && l.system === key).map(l => l.url))
      .map(x => typeof x === 'string' ? x : x && (x.url || x.exact_url)).filter(Boolean);
    if (urls.some(u => sameUrl(u, url))) cited.push(label);
    else if (row && row.checked === true) notCited.push(label);
  }
  return { cited, notCited };
}
const host = url => { try { return new URL(url).hostname.toLowerCase().replace(/^www\./, ''); } catch (e) { return ''; } };
const pathOf = url => { try { return new URL(url).pathname || '/'; } catch (e) { return ''; } };

// Own pages in the organic top 10, best rank first. Only the site's own host, and only pages of the requested market
// (a page without a market marker is the site's default market).
function ownRanking(organic, ownOrigin, { region } = {}) {
  const own = host(ownOrigin);
  if (!own) return [];
  const market = String(region || '').toLowerCase().slice(0, 2);
  const seen = new Set();
  return (Array.isArray(organic) ? organic : [])
    .map(r => ({ url: String(r && (r.url || r.link) || ''), rank: Number(r && (r.rank || r.position)) }))
    .filter(r => r.url && r.rank >= 1 && r.rank <= 10 && host(r.url) === own)
    .filter(r => { const m = marketOf(r.url); return !m || m === market; })
    .filter(r => { const k = normUrl(r.url); if (!k || seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => a.rank - b.rank);
}

const REASON = {
  en: (u, r) => 'Google already ranks ' + u + ' at #' + r + ' for this keyword in this market. Improve that page: a stronger second page for the same keyword would compete with it.',
  nl: (u, r) => 'Google toont ' + u + ' al op #' + r + ' voor dit zoekwoord in deze markt. Verbeter die pagina: een sterkere tweede pagina voor hetzelfde zoekwoord zou ermee concurreren.',
  es: (u, r) => 'Google ya muestra ' + u + ' en el puesto #' + r + ' para esta palabra clave en este mercado. Mejore esa página: una segunda página más fuerte para la misma palabra clave competiría con ella.'
};
const ADVICE = {
  en: o => 'These pages of your site target the same keyword. Give each its own question (for example a definition, a comparison or a news page), link from each to ' + o + ' with the keyword as anchor text, and do not optimise them for the keyword itself. A page without its own question: merge it into ' + o + ' and redirect it (301).',
  nl: o => 'Deze pagina’s van uw site richten zich op hetzelfde zoekwoord. Geef elke pagina een eigen vraag (bijvoorbeeld een definitie, een vergelijking of een nieuwspagina), link vanaf elke pagina naar ' + o + ' met het zoekwoord als linktekst, en optimaliseer ze niet op het zoekwoord zelf. Een pagina zonder eigen vraag: voeg hem samen met ' + o + ' en stuur hem door (301).',
  es: o => 'Estas páginas de su sitio apuntan a la misma palabra clave. Dé a cada una su propia pregunta (por ejemplo una definición, una comparación o una noticia), enlace desde cada una a ' + o + ' con la palabra clave como texto del enlace y no las optimice para la palabra clave. Una página sin pregunta propia: fusiónela con ' + o + ' y rediríjala (301).'
};
const CITED = {
  en: 'A page an AI system already cites is not a competitor to remove: keep its own role (for example the definition or the name change), keep it accurate and dated, and link it and the main page to each other.',
  nl: 'Een pagina die een AI-systeem al citeert is geen concurrent om weg te halen: behoud haar eigen rol (bijvoorbeeld de definitie of de naamswijziging), houd haar juist en gedateerd, en laat haar en de hoofdpagina naar elkaar linken.',
  es: 'Una página que un sistema de IA ya cita no es una competidora que haya que quitar: mantenga su propio papel (por ejemplo la definición o el cambio de nombre), manténgala correcta y fechada, y enlace entre ella y la página principal.'
};
const NO_OWNER = {
  en: 'These pages of your site target the same keyword and none of them is in the top 10 yet. Choose one page for the keyword and link the others to it.',
  nl: 'Deze pagina’s van uw site richten zich op hetzelfde zoekwoord en geen ervan staat al in de top 10. Kies één pagina voor het zoekwoord en link de andere ernaartoe.',
  es: 'Estas páginas de su sitio apuntan a la misma palabra clave y ninguna está aún en el top 10. Elija una página para la palabra clave y enlace las demás a ella.'
};

// organic: the live top 10 ({url, rank}); sameIntent: findSameIntentPages(); fixedTarget: the page Free Growth checks (the
// decision then stays on that page, but competing own pages are still reported).
function applyRankingOwner(brief, { organic, ownOrigin, region, sameIntent, fixedTarget, researchOnly } = {}) {
  if (!brief || typeof brief !== 'object' || researchOnly) return brief;
  const lang = ({ nl: 'nl', es: 'es' })[String(brief.language || '').slice(0, 2).toLowerCase()] || 'en';
  const ranking = ownRanking(organic, ownOrigin, { region });
  const owner = ranking[0] || null;
  const cd = brief.content_decision && typeof brief.content_decision === 'object' ? brief.content_decision : {};
  const market = String(region || '').toLowerCase().slice(0, 2);
  const candidates = (Array.isArray(sameIntent) ? sameIntent : []).filter(x => x && x.full && (!x.market_requested || x.market_match || x.default_market));
  const chosen = cd.closest_existing_url && cd.closest_existing_url !== 'none' ? cd.closest_existing_url : '';
  // Without a ranking page, the page the address check will choose (the best full match) is the focus.
  const focus = fixedTarget || (owner && owner.url) || chosen || (candidates[0] && candidates[0].url) || '';

  if (owner && !fixedTarget) {
    brief.ranking_owner = { url: owner.url, rank: owner.rank };
    if (!sameUrl(cd.closest_existing_url, owner.url)) {
      const treatment = String(cd.recommended_treatment || '').toUpperCase();
      brief.content_decision = Object.assign({}, cd, {
        recommended_treatment: /^(EXPAND|OPTIMI[SZ]E)_EXISTING_PAGE$/.test(treatment) ? treatment : 'EXPAND_EXISTING_PAGE',
        closest_existing_url: owner.url,
        previous_existing_url: cd.closest_existing_url && cd.closest_existing_url !== 'none' ? cd.closest_existing_url : null,
        previous_recommendation: cd.previous_recommendation || treatment || 'none',
        reason: REASON[lang](owner.url, owner.rank),
        existing_page_check: { method: 'own_page_in_google_top_10', url: owner.url, rank: owner.rank }
      });
      if (brief.meta_package && typeof brief.meta_package === 'object') {
        if (!brief.meta_package.proposed_new_slug) brief.meta_package.proposed_new_slug = brief.meta_package.url_slug || null;
        brief.meta_package.url_slug = pathOf(owner.url);
      }
      delete brief.hub_spoke_plan;
    }
  } else if (owner) brief.ranking_owner = { url: owner.url, rank: owner.rank };

  // Own pages that compete for the keyword: other own pages in the top 10, same-intent addresses, and the page the Brief
  // first chose. Pages of another market never compete.
  const pages = [];
  const add = (url, rank, why) => {
    if (!url || url === 'none' || (focus && sameUrl(url, focus))) return;
    const m = marketOf(url); if (m && market && m !== market) return;
    const hit = pages.find(p => sameUrl(p.url, url));
    if (hit) { if (rank && !hit.rank) hit.rank = rank; if (!hit.why.includes(why)) hit.why.push(why); return; }
    pages.push({ url, rank: rank || null, why: [why] });
  };
  (fixedTarget ? ranking : ranking.slice(1)).forEach(r => add(r.url, r.rank, 'ranks'));
  candidates.forEach(x => add(x.url, null, 'address'));
  if (brief.content_decision && brief.content_decision.previous_existing_url) add(brief.content_decision.previous_existing_url, null, 'address');
  // A page an AI system already cites keeps its own role: it is not optimised away (owner 2026-12-18).
  for (const p of pages) { const c = citedBy(brief, p.url).cited; if (c.length) p.cited_by = c; }
  if (pages.length) {
    const ownerUrl = focus || null;
    brief.cannibalization = {
      owner: ownerUrl ? { url: ownerUrl, rank: owner && sameUrl(owner.url, ownerUrl) ? owner.rank : null } : null,
      pages: pages.slice(0, 6),
      advice: ownerUrl ? ADVICE[lang](ownerUrl) : NO_OWNER[lang],
      ...(pages.some(p => p.cited_by) ? { cited_advice: CITED[lang] } : {})
    };
    if (brief.content_decision) brief.content_decision.cannibalization_risk = 'high';
  }
  return brief;
}

module.exports = { ownRanking, applyRankingOwner, citedBy, SYSTEMS };
