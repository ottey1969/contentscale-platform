'use strict';
// A sentence that rests on a competitor's page names that company, and is never written as our own practice (owner
// decision 2026-12-30; live AI writer lab run the same day: the judge approved "Varias agencias…" and "En mis proyectos
// evalúo…" on aviiperu.com and leveluperu.com). The prompt asks for it; this code makes sure.

const host = u => { try { return new URL(u).hostname.toLowerCase().replace(/^www\./, ''); } catch (_e) { return ''; } };
// Letters only, accents off, a doubled letter counted once: "LevelUp Perú" and leveluperu.com are the same name.
const flat = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '').replace(/(.)\1+/g, '$1');

// The text names the company of this page: by its domain (seo.pe), or by the name in the domain (Avii Perú).
function namesSource(text, url) {
  const h = host(url);
  if (!h) return false;
  const t = String(text || '').toLowerCase();
  if (t.includes(h)) return true;
  const parts = h.split('.');
  // The registrable name: "aviiperu" of aviiperu.com, "levelup" of levelup.com.pe.
  const stem = parts.length > 2 && /^(com|co|org|net|gob|edu)$/.test(parts[parts.length - 2]) ? parts[parts.length - 3] : parts[parts.length - 2] || parts[0];
  const s = flat(stem);
  // A short name ("seo") is an ordinary word: only the domain itself counts.
  return s.length >= 5 && flat(text).includes(s);
}

// A word of the company name in the domain: "Avii" and "Perú" of aviiperu.com (at least 3 letters, part of a name of 5+).
function nameWord(url) {
  const h = host(url), parts = h.split('.');
  const stem = flat(parts.length > 2 && /^(com|co|org|net|gob|edu)$/.test(parts[parts.length - 2]) ? parts[parts.length - 3] : parts[parts.length - 2] || parts[0]);
  return word => { const w = flat(word); return stem.length >= 5 && w.length >= 3 && stem.includes(w); };
}

// Our own practice in the first person (Spanish, Dutch, English).
const FIRST = /(^|[^\p{L}])(yo|mi|mis|me|conmigo|nosotros|nosotras|nuestro|nuestra|nuestros|nuestras|compruebo|evalúo|evaluo|reviso|analizo|recomiendo|ayudo|utilizo|verifico|ofrezco|aplico|mido|optimizo|audito|preparo|configuro|controlo|ik|mijn|mij|wij|onze|ons|i|my|me|we|our|us)(?=$|[^\p{L}])/iu;
const firstPerson = text => FIRST.test(String(text || ''));

// One item whose source is a competitor page: why it may not stay, or '' when it may.
function itemIssue(item, isCompetitor) {
  const ss = Array.isArray(item && item.sentences) ? item.sentences : [];
  const urls = [...new Set(ss.map(s => s && s.source_url).filter(u => u && isCompetitor(u)))];
  if (!urls.length) return '';
  const all = [item.heading, ...ss.map(s => s && s.text)].join(' ');
  // The heading may echo the question ("mi empresa"); a sentence on their page may not speak as us.
  if (ss.some(s => s && isCompetitor(s.source_url) && firstPerson(s.text))) return 'competitor_first_person';
  if (urls.some(u => !namesSource(all, u))) return 'competitor_not_attributed';
  return '';
}

// Keep the items that pass; tell `record(rule, item)` about the others.
function filterItems(items, isCompetitor, record = () => {}) {
  return (Array.isArray(items) ? items : []).filter(item => { const r = itemIssue(item, isCompetitor); if (r) record(r, item); return !r; });
}

const sameHost = list => { const hs = new Set((Array.isArray(list) ? list : []).map(host).filter(Boolean)); return u => hs.has(host(u)); };

module.exports = { nameWord, namesSource, firstPerson, itemIssue, filterItems, sameHost };
