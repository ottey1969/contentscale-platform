'use strict';
// Owner 2026-12-12 ("interlink suggestions?" → "ja"): internal-link suggestions that can be carried out as they are.
// Per suggestion: the real sentence on the source page where the link goes, the words to link (the target's search phrase),
// and why. Pages at Google position 4–20 come first, orphan pages always get a link, and pages known only from the sitemap
// can be targets too (marked as not scanned). Nothing is invented: a sentence is quoted from the page or left empty.
const { visibleHtml } = require('./paste-html-source.cjs');
const se = require('./audit-search-evidence.cjs');

const STOP = new Set(('the and for with from this that your our you are was were has have into what how why who where when about more ' +
  'een het de van voor met naar zijn dit dat deze die wat hoe waarom waar wie bij ook als dan maar over meer onze uw jouw je ' +
  'el la los las del para con por que una uno sus nuestro como mas').split(' '));
const SKIP_PATH = /\/(tag|tags|category|categorie|categoria|author|auteur|page|feed|wp-|cart|checkout|account|login|privacy|cookie|terms|voorwaarden|disclaimer|sitemap)(\/|$|[-_])/i;
const MAX_PER_SOURCE = 3, MAX_PER_TARGET = 3, MAX_TOTAL = 40;

const norm = (u, base) => se.normUrl(u, base);
const words = s => String(s || '').toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, ' ').split(' ').filter(w => w.length > 2 && !STOP.has(w));
const decode = s => String(s || '').replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&quot;/gi, '"').replace(/&#0?39;|&apos;|&#8217;|&rsquo;/gi, "'").replace(/&[a-z]+;|&#\d+;/gi, ' ');
const text = html => decode(String(html || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

// Content of a page without menu, header, footer and sidebar: the place for contextual links.
function contentHtml(html) {
  let s = visibleHtml(html).replace(/<(nav|header|footer|aside|form)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ');
  const main = s.match(/<(main|article)\b[^>]*>([\s\S]*)<\/\1\s*>/i);
  if (main) s = main[2];
  else { const b = s.match(/<body[^>]*>([\s\S]*)<\/body>/i); if (b) s = b[1]; }
  return s;
}

// Sentences from paragraphs and list items (20–300 characters), without the ones that already hold a link.
function sentencesOf(html) {
  const out = [];
  for (const m of contentHtml(html).matchAll(/<(p|li|td|dd)\b[^>]*>([\s\S]*?)<\/\1\s*>/gi)) {
    for (const part of m[2].split(/(?<=[.!?])\s+(?=[A-ZÀ-ÝÑ¿¡])/)) {
      const t = text(part);
      if (t.length >= 20 && t.length <= 300 && !/<a\b/i.test(part)) out.push(t);
    }
  }
  return [...new Set(out)];
}

// Internal targets already linked from the content (menu and footer links do not count as contextual links).
function contextualLinks(html, pageUrl, base) {
  const host = (() => { try { return new URL(base).hostname.replace(/^www\./, ''); } catch { return ''; } })();
  const out = new Set();
  for (const m of contentHtml(html).matchAll(/<a\b[^>]*href=["']([^"'#]+)["']/gi)) {
    try { const x = new URL(m[1], pageUrl); if (x.hostname.replace(/^www\./, '') === host) out.add(norm(x.href, base)); } catch {}
  }
  return out;
}

const slugPhrase = url => { try { const seg = new URL(url).pathname.split('/').filter(Boolean).pop() || ''; return decodeURIComponent(seg).replace(/\.[a-z]{2,5}$/i, '').replace(/[-_]+/g, ' ').trim().toLowerCase(); } catch { return ''; } };

// The sentence where the link fits: the exact phrase (link those words), else most of the phrase's words.
function bestSentence(sentences, phrase) {
  const want = words(phrase);
  if (!want.length) return null;
  const esc = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const exact = new RegExp('(^|[^\\p{L}\\p{N}])(' + esc + ')(?=$|[^\\p{L}\\p{N}])', 'iu');
  let best = null;
  for (const s of sentences) {
    const m = s.match(exact);
    if (m) return { sentence: s, anchor: m[2], match: 'exact' };
    const have = new Set(words(s));
    const hit = want.filter(w => have.has(w)).length;
    const need = want.length === 1 ? 1 : Math.max(2, Math.ceil(want.length * 0.6));
    if (hit >= need && (!best || hit > best.hit || (hit === best.hit && s.length < best.sentence.length))) best = { sentence: s, anchor: phrase, match: 'partial', hit };
  }
  if (best) delete best.hit;
  return best;
}

function suggestLinks({ base, pages = [], inventory = [], pageHtml = new Map(), searchEvidence = null, brands = [], domain = '' }) {
  const rows = (searchEvidence && searchEvidence.google_positions) || [];
  const brandList = [...(brands || []), String(domain || '').replace(/^www\./, '').split('.')[0]].map(b => String(b).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')).filter(b => b.length > 2);
  const scanned = new Map(pages.map(p => [norm(p.url, base), p]));
  const targets = [];
  for (const [key, p] of scanned) {
    if (p.indexable === false || p.pageType === 'utility' || p.pageType === 'homepage' || SKIP_PATH.test(key)) continue;
    const ranked = rows.filter(r => r.status === 'FOUND' && r.url && norm(r.url, base) === key).sort((a, b) => a.position - b.position)[0];
    const keyword = (ranked && ranked.keyword) || se.keywordOfPage(p, brandList) || slugPhrase(key);
    const position = ranked ? ranked.position : (Number(p.gsc_position) || null);
    const priority = position && position > 3 && position <= 20 ? 'POSITION_4_20' : (p.orphan ? 'ORPHAN' : 'CLUSTER');
    if (keyword) targets.push({ url: p.url, key, keyword, position, priority, scanned: true });
  }
  for (const u of inventory) {
    const key = norm(u, base);
    if (!key || scanned.has(key) || SKIP_PATH.test(key) || key === norm(base, base)) continue;
    const keyword = slugPhrase(key);
    if (words(keyword).length) targets.push({ url: u, key, keyword, position: null, priority: 'NOT_SCANNED', scanned: false });
  }
  const rank = { POSITION_4_20: 0, ORPHAN: 1, CLUSTER: 2, NOT_SCANNED: 3 };
  targets.sort((a, b) => rank[a.priority] - rank[b.priority] || (a.position || 99) - (b.position || 99));

  const sources = [...scanned.entries()].filter(([, p]) => p.indexable !== false && p.pageType !== 'utility').map(([key, p]) => {
    const html = pageHtml.get(key) || '';
    return { key, page: p, sentences: html ? sentencesOf(html) : [],
      linked: html ? contextualLinks(html, p.url, base) : new Set((p.outboundInternal || []).map(l => norm(l.url, base))) };
  });

  const candidates = [];
  for (const t of targets) for (const s of sources) {
    if (s.key === t.key || s.linked.has(t.key)) continue;
    const found = bestSentence(s.sentences, t.keyword);
    if (!found && !['POSITION_4_20', 'ORPHAN'].includes(t.priority)) continue;
    const strength = found ? (found.match === 'exact' ? 0 : 1) : 2;
    candidates.push({ from: s.page.url, to: t.url, to_scanned: t.scanned, keyword: t.keyword, anchor: found ? found.anchor : t.keyword,
      sentence: found ? found.sentence : null, match: found ? found.match : 'none', reason: t.priority, position: t.position,
      _order: [rank[t.priority], strength, s.page.pageType === 'homepage' ? 0 : 1, -(Number(s.page.score) || 0)] });
  }
  candidates.sort((a, b) => { for (let i = 0; i < a._order.length; i++) if (a._order[i] !== b._order[i]) return a._order[i] - b._order[i]; return 0; });

  const perSource = new Map(), perTarget = new Map(), out = [];
  const take = c => { out.push(c); perSource.set(c.from, (perSource.get(c.from) || 0) + 1); perTarget.set(c.to, (perTarget.get(c.to) || 0) + 1); };
  // Every orphan (and every page at position 4–20) first gets its best link, then the rest by order.
  for (const t of targets.filter(x => x.priority === 'ORPHAN' || x.priority === 'POSITION_4_20')) {
    const c = candidates.find(x => x.to === t.url && (perSource.get(x.from) || 0) < MAX_PER_SOURCE);
    if (c && !out.includes(c)) take(c);
  }
  for (const c of candidates) {
    if (out.length >= MAX_TOTAL) break;
    if (out.includes(c) || c.match === 'none' || (perSource.get(c.from) || 0) >= MAX_PER_SOURCE || (perTarget.get(c.to) || 0) >= MAX_PER_TARGET) continue;
    take(c);
  }
  return out.map(({ _order, ...c }) => c);
}

module.exports = { suggestLinks, sentencesOf, contextualLinks, bestSentence, slugPhrase, contentHtml };
