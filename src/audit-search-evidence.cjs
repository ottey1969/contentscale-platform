'use strict';
// Owner 2026-12-12: "audit zou positie google search, ai systemen, contentscore scan, en me moeten aangeven wat er beter
// kan aan de structuur, linking, pages etc" and "je vertelde me ook dat ik source code kon plakken maar dat is niet het
// geval in audit". Owner choices: Google positions for the keywords he enters (max 10), or derived from the scanned pages'
// titles/H1 when he enters none; AI answers fetched automatically only when nothing was pasted (pasted answers always
// win; Perplexity is fetched only because its manual answer is empty).
// Nothing is estimated: a keyword outside Google's top 30 is "not in top 30", a failed provider call is "not checked".
const rank = require('./rank-free/engine.cjs');
const { countryLanguage } = require('./country-language.cjs');
const aiFetch = require('./prewrite-ai-fetch.cjs');

const MAX_ENTERED = 10;
const MAX_DERIVED = 5;

function normUrl(raw, base) {
  try { const x = new URL(String(raw || '').trim(), base); let p = x.pathname || '/'; if (p.length > 1) p = p.replace(/\/+$/, ''); return x.origin + p; }
  catch { return ''; }
}

// One or more pasted pages (View Page Source). Each document is matched to its canonical (or og:url); a document without
// one, or with a canonical on another site, belongs to the audited URL. Later duplicates of the same URL are ignored.
function splitPastedPages(text, base) {
  const src = String(text || '');
  const out = new Map();
  if (src.trim().length < 100) return out;
  // Document starts, ignoring text inside scripts, styles, templates and comments (a script may hold "<html>").
  const masked = src.replace(/<!--[\s\S]*?-->|<(script|style|template|textarea)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, x => ' '.repeat(x.length));
  const doctypes = [...masked.matchAll(/<!doctype\s+html/gi)].map(x => x.index);
  const starts = doctypes.length ? doctypes : [...masked.matchAll(/<html[\s>]/gi)].map(x => x.index);
  const docs = starts.length > 1 ? starts.map((s, i) => src.slice(s, starts[i + 1] ?? src.length)) : [src];
  const baseUrl = normUrl(base);
  let host = ''; try { host = new URL(base).hostname.replace(/^www\./, ''); } catch {}
  for (const doc of docs) {
    if (doc.trim().length < 100) continue;
    const head = doc.replace(/<!--[\s\S]*?-->/g, ' ');
    const can = (head.match(/<link[^>]+rel=["'][^"']*canonical[^"']*["'][^>]+href=["']([^"']+)["']/i) || head.match(/<link[^>]+href=["']([^"']+)["'][^>]+rel=["'][^"']*canonical[^"']*["']/i) ||
      head.match(/<meta[^>]+property=["']og:url["'][^>]+content=["']([^"']+)["']/i) || [])[1];
    let url = can ? normUrl(can, base) : '';
    try { if (url && new URL(url).hostname.replace(/^www\./, '') !== host) url = ''; } catch { url = ''; }
    url = url || baseUrl;
    if (url && !out.has(url)) out.set(url, doc);
  }
  return out;
}

// Market of the audit: the page language the owner chose, else the site's country domain.
const TLD_COUNTRY = { nl: 'nl', be: 'be', es: 'es', de: 'de', fr: 'fr', it: 'it', pt: 'pt', uk: 'gb', ie: 'ie', at: 'at', ch: 'ch', mx: 'mx', ar: 'ar', co: 'co', cl: 'cl', pe: 'pe', br: 'br', au: 'au', ca: 'ca', nz: 'nz', in: 'in', sa: 'sa', ae: 'ae', jp: 'jp', se: 'se', dk: 'dk', no: 'no', fi: 'fi', pl: 'pl' };
const LANGUAGE_COUNTRY = { nl: 'nl', es: 'es', fr: 'fr', ja: 'jp', ar: 'sa', 'en-gb': 'gb', 'en-us': 'us', en: 'us' };
function auditMarket(base, pageLanguage) {
  let tld = '';
  try { tld = new URL(base).hostname.split('.').pop().toLowerCase(); } catch {}
  const lang = String(pageLanguage || 'auto').toLowerCase();
  let gl = TLD_COUNTRY[tld] || (lang !== 'auto' && LANGUAGE_COUNTRY[lang]) || 'us';
  if (!rank.COUNTRIES.includes(gl)) gl = 'us';
  const hl = lang !== 'auto' ? lang.slice(0, 2) : (countryLanguage(gl) || 'en');
  return { gl, hl };
}

function brandWords(brands, domain) {
  const label = String(domain || '').replace(/^www\./, '').split('.')[0];
  return [...new Set([...(brands || []), label].map(b => String(b || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')).filter(b => b.length > 2))];
}
const squash = s => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

// A search phrase from a page: the title part (split on | – — : ·) that is not the brand, else the H1.
function keywordOfPage(page, brands) {
  const parts = String(page.title || '').split(/\s[|–—·:]\s|\s-\s/).map(s => s.trim()).filter(Boolean);
  const notBrand = s => { const q = squash(s); return q && !brands.some(b => q === b || q.includes(b) || b.includes(q)); };
  const pick = parts.find(notBrand) || (notBrand(page.h1 || '') ? page.h1 : '');
  const k = rank.readKeyword(String(pick || '').replace(/[?¿!¡"“”]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 80));
  return k && k.keyword ? k.keyword : '';
}

function auditKeywords(raw, pages, { brands = [], domain = '' } = {}) {
  const entered = rank.readKeywords(String(raw || '').split(/[\n,;]+/).join('\n'), MAX_ENTERED);
  if (entered.keywords.length) return { source: 'entered', keywords: entered.keywords, over_limit: entered.over_limit };
  const words = brandWords(brands, domain);
  const ordered = [...(pages || [])].sort((a, b) => (a.pageType === 'homepage') - (b.pageType === 'homepage'));
  const out = [];
  for (const p of ordered) { const k = keywordOfPage(p, words); if (k && !out.includes(k)) out.push(k); if (out.length >= MAX_DERIVED) break; }
  return { source: out.length ? 'derived' : 'none', keywords: out, over_limit: 0 };
}

async function googlePositions({ keywords, host, gl, hl, env = process.env, fetchImpl = global.fetch, cancelled = () => false }) {
  const key = String(env.SERPER_API_KEY || env.SERPAPI_KEY || '').trim();
  const rows = [];
  for (const keyword of keywords) {
    if (cancelled()) break;
    const r = await rank.checkRank({ keyword, host, gl, hl, key, fetchImpl });
    rows.push({ keyword, status: r.status === 'FOUND' ? 'FOUND' : (r.status === 'NOT_IN_RESULTS' ? 'NOT_IN_TOP' : 'NOT_CHECKED'),
      position: r.status === 'FOUND' ? r.position : null, depth: r.depth || null, url: r.url || null,
      top: (r.top || []).map(t => ({ position: t.position, host: t.host })), ai_overview: r.ai_overview ?? null,
      reason: r.status === 'FOUND' || r.status === 'NOT_IN_RESULTS' ? null : (r.reason || r.status) });
  }
  return rows;
}

const ENGINE_HEADING = { google_aio: 'Google AI Overviews', chatgpt: 'ChatGPT', claude: 'Claude', copilot: 'Copilot', perplexity: 'Perplexity' };
// The answers go into the audit's own AI-answer analysis in the paste format it already reads ("=== Engine ===").
async function automaticAiAnswers({ question, language, country, env = process.env, fetchImpl = global.fetch, cancelled = () => false }) {
  const configured = aiFetch.configuredEngines(env);
  const engines = aiFetch.ENGINES.filter(e => configured[e]);
  const results = await Promise.all(engines.map(e => cancelled() ? { engine: e, status: 'STOPPED' } : aiFetch.fetchAiAnswer(e, question, { env, fetchImpl, language, country })));
  const ok = results.filter(r => r && r.status === 'SUCCESS' && r.text);
  return {
    question,
    engines: results.map(r => ({ engine: r.engine, name: ENGINE_HEADING[r.engine] || r.engine, status: r.status, provider: r.provider || null })),
    not_configured: aiFetch.ENGINES.filter(e => !configured[e]).map(e => ENGINE_HEADING[e]),
    paste_text: ok.map(r => '=== ' + ENGINE_HEADING[r.engine] + ' ===\n' + r.text).join('\n\n'),
  };
}

async function collect({ base, domain, pages, keywordsRaw, pageLanguage, brands, aiAnswersGiven, env = process.env, fetchImpl = global.fetch, cancelled = () => false }) {
  const market = auditMarket(base, pageLanguage);
  const host = String(domain || '').toLowerCase().replace(/^www\./, '');
  const kw = auditKeywords(keywordsRaw, pages, { brands, domain });
  const google = kw.keywords.length ? await googlePositions({ keywords: kw.keywords, host, gl: market.gl, hl: market.hl, env, fetchImpl, cancelled }) : [];
  let ai = { mode: 'manual' };
  if (!aiAnswersGiven) {
    ai = kw.keywords.length
      ? { mode: 'automatic', ...(await automaticAiAnswers({ question: kw.keywords[0], language: market.hl, country: market.gl, env, fetchImpl, cancelled })) }
      : { mode: 'none' };
  }
  return { market, keyword_source: kw.source, keywords_over_limit: kw.over_limit, google_positions: google, ai,
    google_not_main: rank.GOOGLE_NOT_MAIN[market.gl] || null };
}

module.exports = { splitPastedPages, auditMarket, auditKeywords, keywordOfPage, googlePositions, automaticAiAnswers, collect, normUrl, MAX_ENTERED, MAX_DERIVED };
