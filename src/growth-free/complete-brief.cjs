'use strict';
// The complete brief of a Free Growth check (owner 2026-12-16: "ik wil het hetzelfde principe laten hebben als de free pre
// write, een pagina met alles erin, welke competitors, betere ai recommendations"). Growth hands its research to the
// Pre-Write brief generator for the existing page: the checked findings, the GRAAF ContentScore findings, the AI answers and
// the customer question. The generator returns one brief for the page; this module builds what goes in and checks what
// comes out. Nothing here writes page text or publishes.

// On a homepage these are site-search and breadcrumb markup, not something a homepage needs (owner review 2026-12-16).
const HOME_SCHEMA_NOISE = /^structured data:\s*(?:breadcrumblist|readaction|entrypoint|searchaction)\b/i;
const isHome = url => { try { return new URL(url).pathname.replace(/\/+$/, '') === ''; } catch { return false; } };
const text = (v, n = 300) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);

// What Growth already knows, in the shape the generator reads.
function growthContext({ url, searchTerm = '', customerQuestion = '', aiQuestion = '', priorities = null, scan = null } = {}) {
  const items = Array.isArray(priorities?.items) ? priorities.items : [];
  const home = isHome(url);
  const verified = [], unconfirmed = [], facts = [], elements = [];
  for (const x of items) {
    if (!x || !x.title) continue;
    const item = { title: text(x.title, 200), where: text(x.where, 200), instruction: text(x.instruction, 400) };
    if (x.kind === 'PAGE_ELEMENT') { if (!(home && HOME_SCHEMA_NOISE.test(x.title))) elements.push(item); continue; }
    if (x.kind === 'FACT') { facts.push(item); continue; }
    // Only a topic that passed the evidence check (two ranking pages) is advice; the rest is an observation.
    if (x.signals?.passed_evidence_check) verified.push(item); else unconfirmed.push(item.title);
  }
  const graaf = (Array.isArray(scan?.recommendations) ? scan.recommendations : []).filter(r => r && r.title).slice(0, 20)
    .map(r => ({ title: text(r.title, 200), priority: text(r.priority, 40), action: text(r.action || r.description, 400) }));
  return {
    page_url: url, home_page: home, search_term: text(searchTerm, 300), customer_question: text(customerQuestion, 300), ai_question: text(aiQuestion, 300),
    verified_topics: verified.slice(0, 12), unconfirmed_topics: unconfirmed.slice(0, 12), owner_facts: facts.slice(0, 8), page_elements: elements.slice(0, 8),
    keep_sections: (Array.isArray(priorities?.keep) ? priorities.keep : []).map(k => text(k && k.heading, 200)).filter(Boolean).slice(0, 20),
    graaf: { score: Number.isFinite(Number(scan?.score)) ? Number(scan.score) : null, scanned_at: scan?.scanned_at || null, recommendations: graaf }
  };
}

// The instructions for the generator. It already researches Google, the ranking pages and the AI answers itself; this block
// fixes the page, says what Growth checked and asks for the audience check.
function promptBlock(ctx) {
  if (!ctx || !ctx.page_url) return '';
  const lines = ['', '', 'GROWTH TARGET PAGE (the owner improves this existing page; this supersedes STEP 0):',
    '- The page: ' + ctx.page_url + '. content_decision.recommended_treatment MUST be EXPAND_EXISTING_PAGE (or OPTIMIZE_EXISTING_PAGE when only focused edits are justified) with closest_existing_url exactly this URL. Never CREATE_NEW_PAGE.',
    '- Return preserve_sections (what stays as it is) and surgical_changes [{"where":"the exact current H2 or place on this page","change":"what to add or change","why":"the evidence","complete_when":"observable result"}]. Every new section names the existing H2 it goes under or after.',
    '- Put the AI citation gaps first: for every AI system with an answer, say who it cites, whether this page is cited, and in citation_needs what this page must add to be cited.'];
  if (ctx.customer_question) lines.push('- Customer question researched by Growth: "' + ctx.customer_question + '".');
  if (ctx.verified_topics.length) lines.push('- Topics two ranking pages cover and this page does not (checked): ' + ctx.verified_topics.map(t => t.title + ' (' + t.where + ')').join('; ') + '.');
  if (ctx.unconfirmed_topics.length) lines.push('- Observed on one ranking page only, NOT checked (use only if the audience matches): ' + ctx.unconfirmed_topics.join('; ') + '.');
  if (ctx.keep_sections.length) lines.push('- Sections of this page that already answer the search: ' + ctx.keep_sections.join('; ') + '.');
  if (ctx.graaf.recommendations.length) lines.push('- GRAAF ContentScore of this page' + (ctx.graaf.score != null ? ' (' + ctx.graaf.score + '/100)' : '') + ': fold these findings into surgical_changes where they apply: ' +
    ctx.graaf.recommendations.map(r => r.title + (r.action ? ' — ' + r.action : '')).join('; ') + '.');
  lines.push('- AUDIENCE CHECK: compare who this page is for with who the ranking pages are for. Return growth_audience_check {"same_audience":true|false,"page_audience":"<who this page serves>","ranking_audience":"<who the ranking pages serve>","why":"<one sentence of evidence>","better_queries":["<up to 3 searches this page\'s own audience types>"]}. When the audiences differ, do not turn the ranking pages\' topics into advice for this page.');
  return lines.join('\n');
}

const TREATMENTS = ['EXPAND_EXISTING_PAGE', 'OPTIMIZE_EXISTING_PAGE'];
// After generation: the brief is for the Growth page, whatever the model chose, and carries what Growth checked.
function applyTarget(brief, ctx) {
  if (!brief || typeof brief !== 'object' || !ctx || !ctx.page_url) return brief;
  const cd = brief.content_decision && typeof brief.content_decision === 'object' ? brief.content_decision : {};
  const treatment = String(cd.recommended_treatment || '').toUpperCase();
  const keep = TREATMENTS.includes(treatment) && cd.closest_existing_url === ctx.page_url;
  if (!keep) {
    brief.content_decision = { ...cd, recommended_treatment: 'EXPAND_EXISTING_PAGE', closest_existing_url: ctx.page_url,
      previous_recommendation: treatment || 'none', reason: cd.reason && treatment === 'EXPAND_EXISTING_PAGE' ? cd.reason : 'Free Growth: this brief improves the existing page ' + ctx.page_url + '.' };
    delete brief.hub_spoke_plan;
    if (brief.meta_package && typeof brief.meta_package === 'object') { try { brief.meta_package.url_slug = new URL(ctx.page_url).pathname; } catch {} }
  }
  brief.growth_context = { page_url: ctx.page_url, customer_question: ctx.customer_question, verified_topics: ctx.verified_topics,
    owner_facts: ctx.owner_facts, page_elements: ctx.page_elements, graaf: ctx.graaf };
  brief.growth_audience_check = audienceCheck(brief.growth_audience_check);
  return brief;
}
function audienceCheck(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.same_audience !== 'boolean') return null;
  const queries = [...new Set((Array.isArray(raw.better_queries) ? raw.better_queries : []).map(q => text(q, 120)).filter(q => q.length >= 3))].slice(0, 3);
  return { same_audience: raw.same_audience, page_audience: text(raw.page_audience, 200), ranking_audience: text(raw.ranking_audience, 200),
    why: text(raw.why, 300), better_queries: raw.same_audience ? [] : queries };
}

// AI answers for the generator. Sources the reader cannot open are left out: Google's grounding redirects (they say nothing
// about the page) and the same page in other interface languages (?hl=he, ?hl=cs, ?hl=no).
const REDIRECT = /^https:\/\/vertexaisearch\.cloud\.google\.com\/grounding-api-redirect\//i;
function sourceKey(u) {
  try { const x = new URL(u); for (const p of ['hl', 'lang', 'gl']) x.searchParams.delete(p); x.hash = ''; return x.href.replace(/\?$/, ''); } catch { return u; }
}
function cleanAnswer(raw) {
  const seen = new Set();
  // Only lines that are a source on their own (a URL, or a markdown link to one) are checked; sentences stay as written.
  return String(raw || '').split('\n').filter(line => {
    const bare = line.trim().replace(/\\:/g, ':');
    const m = /^(?:[-*•]\s*)?(?:\[[^\]]*\]\()?(https?:\/\/[^\s)\]>]+)\)?$/.exec(bare);
    if (!m) return true;
    const url = m[1].replace(/[.,;]+$/, '');
    if (REDIRECT.test(url)) return false;
    const key = sourceKey(url);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
const ENGINES = ['google_aio', 'chatgpt', 'perplexity', 'claude', 'copilot'];
function aiEvidence(rows, question) {
  const out = { ai_question: text(question, 300), google_source: '' };
  for (const e of ENGINES) out[e] = '';
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row || !ENGINES.includes(row.engine) || row.parsed?.validation_status === 'invalid') continue;
    out[row.engine] = cleanAnswer(row.raw_text).slice(0, 12000);
    if (row.engine === 'google_aio') out.google_source = /GEMINI/i.test(String(row.parsed?.source || '')) ? 'gemini' : 'ai_overview';
  }
  return out;
}

module.exports = { growthContext, promptBlock, applyTarget, audienceCheck, cleanAnswer, aiEvidence, isHome, HOME_SCHEMA_NOISE };
