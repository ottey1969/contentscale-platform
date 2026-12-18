'use strict';
// Owner 2026-12-18 ("allemaal, want allemaal zijn belangrijk"): can the five AI systems reach the page, and does the page
// give them what they cite? Four checks:
//  1. Crawler access per system, from the site's own robots.txt (RFC 9309 matching). A system whose search bot is blocked
//     cannot read the page, however good the text is.
//  2. The first paragraph: the answer in the first ~60 words, and the first sentence confirms the question.
//  3. Author and trust: a named author, a visible "updated" date, and author/dateModified in the theme's own Article schema
//     (never a second Article). Read from the own page when there is one; never invented.
//  4. Title and meta description as the snippet AI search reads before opening a page: the title names the question, the
//     description already gives the answer.

// Which bot each system reads with. The first bot of each system is the one that builds its index; a block there means the
// system cannot find the page. The others fetch a page when a user asks.
const SYSTEMS = [
  { engine: 'google', label: 'Google AI Overviews / Gemini', bots: ['Googlebot', 'Google-Extended'] },
  { engine: 'chatgpt', label: 'ChatGPT Search', bots: ['OAI-SearchBot', 'ChatGPT-User'] },
  { engine: 'perplexity', label: 'Perplexity', bots: ['PerplexityBot', 'Perplexity-User'] },
  // Claude searches through Brave; Brave's crawler follows the rules for Googlebot.
  { engine: 'claude', label: 'Claude', bots: ['Claude-SearchBot', 'Claude-User'], via: 'Googlebot' },
  { engine: 'copilot', label: 'Microsoft Copilot', bots: ['Bingbot'] }
];

// robots.txt groups: user-agent lines followed by rules; consecutive user-agent lines share one group.
function parseRobots(text) {
  const groups = [];
  let current = null, lastWasAgent = false;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    const m = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(line);
    if (!m) continue;
    const key = m[1].toLowerCase(), value = m[2].trim();
    if (key === 'user-agent') {
      if (!lastWasAgent || !current) { current = { agents: [], rules: [] }; groups.push(current); }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else if (key === 'allow' || key === 'disallow') {
      if (current) current.rules.push({ allow: key === 'allow', path: value });
      lastWasAgent = false;
    } else lastWasAgent = false;
  }
  return groups;
}

function matches(pattern, path) {
  if (!pattern) return false;
  const anchored = pattern.endsWith('$');
  const body = (anchored ? pattern.slice(0, -1) : pattern).split('*').map(s => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*');
  return new RegExp('^' + body + (anchored ? '$' : '')).test(path);
}

// RFC 9309: the group naming the bot (all such groups merged), else "*"; the longest matching rule wins, Allow on a tie.
function allowed(groups, bot, path) {
  const token = bot.toLowerCase();
  let rules = groups.filter(g => g.agents.includes(token)).flatMap(g => g.rules);
  if (!groups.some(g => g.agents.includes(token))) rules = groups.filter(g => g.agents.includes('*')).flatMap(g => g.rules);
  let best = null;
  for (const r of rules) {
    if (!r.path) continue; // "Disallow:" with nothing blocks nothing
    if (!matches(r.path, path)) continue;
    const len = r.path.replace(/\$$/, '').length;
    if (!best || len > best.len || (len === best.len && r.allow && !best.allow)) best = { len, allow: r.allow, rule: (r.allow ? 'Allow: ' : 'Disallow: ') + r.path };
  }
  return best ? { allowed: best.allow, rule: best.allow ? '' : best.rule } : { allowed: true, rule: '' };
}

// From what the robots.txt request returned. status: 200 read; 4xx = no rules (everything allowed, RFC 9309);
// anything else = unknown (a 5xx or no answer is not proof of access).
function crawlerAccess(robots, pageUrl) {
  let path = '/', url = '';
  try { const u = new URL(pageUrl); path = u.pathname + u.search; url = u.origin + '/robots.txt'; } catch { return null; }
  const status = Number(robots?.status) || 0;
  const state = status === 200 ? 'read' : status >= 400 && status < 500 ? 'none' : 'unreadable';
  const groups = state === 'read' ? parseRobots(robots.text) : [];
  const systems = SYSTEMS.map(s => {
    if (state === 'unreadable') return { engine: s.engine, label: s.label, status: 'unknown', bots: [] };
    const bots = s.bots.map(bot => ({ bot, ...allowed(groups, bot, path) }));
    const via = s.via ? { bot: s.via, ...allowed(groups, s.via, path) } : null;
    const status = !bots[0].allowed || (via && !via.allowed) ? 'blocked' : bots.some(b => !b.allowed) ? 'partial' : 'allowed';
    return { engine: s.engine, label: s.label, status, bots: via ? [...bots, { ...via, via: true }] : bots };
  });
  return { state, url, path, http_status: status || null, systems };
}

const clean = s => typeof s === 'string' ? s.replace(/\s+/g, ' ').trim() : '';
const fold = s => clean(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
const STOP = new Set(['what', 'which', 'when', 'where', 'does', 'with', 'from', 'that', 'this', 'your', 'have', 'there', 'their', 'about', 'into',
  'wat', 'welke', 'waar', 'wanneer', 'voor', 'naar', 'mijn', 'zijn', 'heeft', 'deze', 'over', 'met', 'que', 'cual', 'cuales', 'como', 'donde',
  'para', 'sobre', 'esta', 'este', 'tiene', 'things', 'best', 'beste', 'mejor', 'mejores']);
const stems = s => [...new Set((fold(s).match(/[\p{L}\p{N}]{4,}/gu) || []).filter(w => !STOP.has(w)).map(w => w.slice(0, 5)))];
const share = (needles, hay) => { const h = fold(hay); return needles.length ? needles.filter(w => h.includes(w)).length / needles.length : 0; };
const firstSentence = s => (clean(s).match(/^.*?[.!?](?=\s|$)/) || [clean(s)])[0];

// 2. The answer up front: the first sentence names the question's main words, the whole opening stays within 60 words.
function firstParagraph(answer, keyword) {
  const text = clean(answer);
  if (!text) return null;
  const words = (text.match(/[\p{L}\p{N}]+/gu) || []).length;
  const key = stems(keyword), first = fold(firstSentence(text));
  const confirms = share(key, first) >= 0.6;
  // The question's own words that the first sentence leaves out, as the visitor typed them.
  const missing = [...new Set((clean(keyword).match(/[\p{L}\p{N}]{4,}/gu) || []).filter(w => !STOP.has(fold(w)) && !first.includes(fold(w).slice(0, 5))))];
  return { words, confirms, missing, ok: words <= 60 && confirms };
}

// 4. The snippet read before a page is opened.
function snippet(meta, answer, keyword) {
  const title = clean(meta?.seo_title), description = clean(meta?.meta_description);
  if (!title && !description) return null;
  const key = stems(keyword);
  const core = stems(firstSentence(answer)).filter(w => !key.includes(w));
  const titleNames = share(key, title) >= 0.6;
  const answers = core.length >= 2 && core.filter(w => fold(description).includes(w)).length >= 2;
  return { titleNames, answers, ok: titleNames && answers };
}

// 3. Author and trust, from the own page when it exists (author, modified date, schema types as read).
function trust(page) {
  const found = page && typeof page === 'object';
  const schema = found && Array.isArray(page.schema) ? page.schema : [];
  return { page: found ? page.url || '' : '', author: found ? clean(page.author) : '', modified: found ? clean(page.modified) : '',
    article: schema.some(t => /^(?:Article|BlogPosting|NewsArticle)$/.test(t)), person: schema.includes('Person') };
}

const instructions = `
For AI search: opening_passage.direct_answer starts with a sentence that repeats the main words of the question and answers it; the whole direct answer stays within 60 words. meta_package.meta_description gives the answer itself in one sentence (not only the topic); meta_package.seo_title names the question's main words.
`;

module.exports = { SYSTEMS, parseRobots, allowed, crawlerAccess, firstParagraph, snippet, trust, instructions };
