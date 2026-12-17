'use strict';

async function retrySearch(search, run) {
  await Promise.all(['statistics','expert_quotes'].map(async kind => {
    const meta = search[kind];
    if (meta?.attempted && !meta.successful && meta.queries?.[0]) await run(kind, meta.queries[0]);
  }));
}

async function recoverExtraction(first, retry) {
  if (first.ok || /budget|cost guard|skipped|quota|429/i.test(first.error)) return first;
  const next = await retry();
  return next?.ok ? next : first;
}

function coverage(meta, candidates, checked, limit, verified) {
  if (verified || !meta.successful) return 0;
  return Math.max(0, Math.min(limit, candidates) - checked);
}

// IDs belong to the submitted questions. Never let a generated rewrite replace a question or an earlier answer.
function mergeAnswers(existing, questions, rows, context, sources = {}) {
  const result = Array.isArray(existing) ? existing.slice() : [];
  const used = new Set();
  const numbers = s => s.match(/\d+(?:[.,]\d+)*%?/g) || [];
  for (const row of Array.isArray(rows) ? rows : []) {
    const id = row?.id;
    if (!Number.isInteger(id) || !questions[id-1] || used.has(id)) continue;
    if (typeof row.a !== 'string' || typeof row.support !== 'string') continue;
    const a = row.a.trim(), support = row.support.trim();
    if (!a || /^insufficient_data$/i.test(a) || support.length < 8) continue;
    const source = sources[id-1];
    const fromPage = source?.text.includes(support);
    if (!fromPage && (safety(questions[id-1]) || !context.includes(support))) continue;
    if (safety(questions[id-1])) {
      // A country advisory cannot establish conditions in a named city it never mentions.
      const names = questions[id-1].split(/\s+/).slice(1).filter(w=>/^\p{Lu}/u.test(w))
        .map(w=>w.toLowerCase().replace(/[^\p{L}]/gu,'')).filter(w=>w.length>=3);
      if (names.some(w=>a.toLowerCase().includes(w) && !support.toLowerCase().includes(w))) continue;
      if (/\b(is safe|completely safe|risk.free|is veilig|es segur[oa]|sin riesgo)\b/i.test(a)) continue;
    }
    if (numbers(a).some(n => !numbers(support).includes(n)) || /https?:\/\//i.test(a)) continue;
    result.push({q:questions[id-1],a,...(fromPage ? {source_url:source.url,source_excerpt:support} : {})});
    used.add(id);
  }
  return result;
}
module.exports = { retrySearch, recoverExtraction, coverage, mergeAnswers };

async function extendStats(candidates, corpus, attempted, search, read) {
  const count = () => [...candidates].filter(u => corpus.has(u)).length;
  if (candidates.size < 8 || count() >= 8) return;
  const fresh = await search().catch(() => []);
  const pool = [...new Set([...fresh,...candidates])].filter(u => !attempted.has(u) && !corpus.has(u));
  const pages = await Promise.all(pool.slice(0,4).map(u => read(u).catch(() => null)));
  for (const page of pages) {
    if (!page || !pool.includes(page.url) || corpus.has(page.url)) continue;
    candidates.add(page.url);
    corpus.set(page.url,page);
    if (count() >= 8) break;
  }
}

const safety = q => /\b(safe|safety|careful|dangerous|veilig|veiligheid|oppassen|gevaarlijk|segur[oa]|seguridad|cuidado|peligros[oa])\b/i.test(q);
const government = host => /(^|\.)(gov(\.[a-z]{2})?|gob\.[a-z]{2}|travel\.gc\.ca|nederlandwereldwijd\.nl|rijksoverheid\.nl|exteriores\.gob\.es|govt\.nz)$/i.test(host);
async function questionSources(questions, search, read) {
  const cache = new Map();
  const selected = questions.map((q,i)=>({q,i})).sort((a,b)=>Number(safety(b.q))-Number(safety(a.q))).slice(0,3);
  const sources = {};
  await Promise.all(selected.map(async ({q,i}) => {
    const urls = await search(q,safety(q)).catch(()=>[]);
    const valid = [...new Set(urls)].filter(u=>{
      try {
        const link = new URL(u);
        return link.protocol==='https:' && (!safety(q) || government(link.hostname));
      } catch { return false; }
    });
    const names = q.split(/\s+/).slice(1).filter(w=>/^\p{Lu}/u.test(w))
      .map(w=>w.toLowerCase().replace(/[^\p{L}]/gu,'')).filter(w=>w.length>=3);
    const matches = text => names.filter(name=>text.toLowerCase().includes(name)).length;
    for (const url of valid.slice(0,2)) {
      if (!cache.has(url)) cache.set(url,read(url).catch(()=>null));
      const page = await cache.get(url);
      if (!page?.text || page.url !== url) continue;
      const words = q.toLowerCase().match(/[\p{L}]{4,}/gu) || [];
      const chunks = page.text.replace(/\s+/g,' ').match(/.{1,650}/gu) || [];
      const score = s => 3*matches(s) + words.filter(w=>s.toLowerCase().includes(w)).length;
      const text = chunks.sort((a,b)=>score(b)-score(a)).slice(0,2).join('\n');
      if (!score(text)) continue;
      if (!sources[i] || matches(text)>matches(sources[i].text)) sources[i]={url,text};
      if (!safety(q) || matches(text)===names.length) break;
    }
  }));
  return sources;
}
module.exports.extendStats = extendStats;
module.exports.questionSources = questionSources;
