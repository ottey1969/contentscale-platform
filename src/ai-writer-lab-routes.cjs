'use strict';
// The AI writing lab page and its API (owner only; see ai-writer-lab.cjs). Nothing is stored. Every provider call goes
// through the deps the server passes in (the same Gemini call, page reader and AI fetch as the rest of the platform), so
// the tests run without network and the costs stay inside the existing guards.
const lab = require('./ai-writer-lab.cjs');
const { ownerSessionValid, adminKeyOf } = require('./owner-session.cjs');
// Owner decision 2026-12-30: competitors may be named (attributed, nofollow) unless this request asks to avoid them.
const nameOf = body => String(body && body.competitors || '') !== 'avoid';

const headers = res => res.set('Cache-Control', 'private, no-store').set('X-Robots-Tag', 'noindex').set('Referrer-Policy', 'no-referrer').set('Content-Security-Policy', "frame-ancestors 'none'");
const arr = x => Array.isArray(x) ? x : [];
const str = (x, n) => String(x == null ? '' : x).slice(0, n);
const MAX_PASTE = 30000;

function registerAiWriterLab(app, deps = {}) {
  const adminKey = deps.adminKey !== undefined ? deps.adminKey : adminKeyOf(process.env);
  const owner = (req, res) => { headers(res); if (ownerSessionValid(req, adminKey)) return true; res.status(404).json({ success: false, error: 'Not found' }); return false; };
  // Who the page is for and what only the business knows (owner 2026-12-27): on every call, so every prompt and check
  // uses the same facts and the same idea of who is a competitor.
  const input = b => ({ question: str(b && b.question, 300).trim(), language: lab.langOf(b && b.language), country: str(b && b.country, 2).toUpperCase(),
    business: lab.businessOf(str(b && b.business, 20), str(b && b.businessText, 300)), facts: lab.factsOf(str(b && b.facts, 6000)) });
  const withOwnPage = (pages, facts) => { const own = lab.ownPage(facts); return own ? arr(pages).filter(p => p.url !== lab.OWN_URL).concat([own]) : arr(pages); };
  const voiceOf = b => (b && b.voice === 'general' ? 'general' : 'i');
  // Points come back from the page: only the fields the prompt and the check use, cut to size.
  const pointsIn = list => arr(list).slice(0, 10).map((p, i) => ({ id: i + 1, point: str(p && p.point, 160), count: Math.max(0, Math.min(5, Number(p && p.count) || 0)),
    systems: arr(p && p.systems).slice(0, 5).map(s => str(s, 40)), said: arr(p && p.said).slice(0, 5).map(s => ({ system: str(s && s.system, 40), excerpt: str(s && s.excerpt, 220) })),
    links: arr(p && p.links).slice(0, 5).map(u => str(u, 500)).filter(u => /^https?:\/\//.test(u)), sent: p && p.kinds })).filter(p => p.point)
    // The kind of each listed page comes back with the point (live 2026-12-30: without it no page was a competitor page,
    // and "En mis proyectos…" on aviiperu.com was approved). Only listed pages, only known kinds.
    .map(p => { const k = p.sent; delete p.sent; return Object.assign(p, { kinds: Object.fromEntries(p.links.map(u => [u, k && typeof k === 'object' ? k[u] : '']).filter(([, v]) => ['official', 'competitor', 'neutral', 'own'].includes(v))) }); });
  const readAll = async urls => (await Promise.all(urls.filter(u => u !== lab.OWN_URL).map(async url => { try { return { url, text: String(await deps.readPage(url, lab.PAGE_CHARS) || '') } } catch (e) { return { url, text: '' } } }))).filter(p => p.text.trim().length >= 200);
  const fail = (res, e) => { console.error('[ai-writer-lab]', e && e.message); res.status(503).json({ success: false, error: 'Could not complete: ' + str(e && e.message, 160) }); };

  app.get('/owner/ai-writer', (req, res) => { headers(res); res.type('html').send(page(ownerSessionValid(req, adminKey))); });
  app.get('/api/owner/ai-writer/engines', (req, res) => {
    if (!owner(req, res)) return;
    const on = (deps.configuredEngines || (() => ({})))();
    res.json({ success: true, systems: lab.SYSTEMS.map(s => ({ id: s.id, label: s.label, automatic: !!on[s.id] })), writers: { gemini: !!deps.gemini, perplexity: !!(deps.perplexity && on.perplexity) } });
  });
  // The prompt to paste into each AI system: the same research prompt the platform sends itself (prewrite-ai-fetch).
  app.post('/api/owner/ai-writer/research-prompt', (req, res) => {
    if (!owner(req, res)) return;
    const { question, language, country } = input(req.body);
    res.json({ success: true, prompt: question ? require('./prewrite-ai-answer-research.cjs').buildCustomerResearchPrompt(question, { language, country }) : '' });
  });
  // An own-experience proposal for core points no official page states (owner 2026-12-25).
  app.post('/api/owner/ai-writer/own', async (req, res) => {
    if (!owner(req, res)) return;
    const { question, language, facts, business } = input(req.body), points = pointsIn(req.body && req.body.points);
    const ids = arr(req.body && req.body.ids).map(Number).filter(n => points.some(p => p.id === n)).slice(0, 10);
    if (!question || !ids.length) return res.status(400).json({ success: false, error: 'No point without a source.' });
    if (!deps.gemini) return res.status(400).json({ success: false, error: 'No Gemini API key.' });
    try { res.json({ success: true, items: lab.ownOf(await deps.gemini(lab.ownPrompt({ question, language, points, ids, facts, business }), { maxTokens: ids.length > 5 ? 3000 : 1500 })).filter(x => ids.includes(x.id)) }); }
    catch (e) { fail(res, e); }
  });
  // An H1 → three questions a searcher asks (owner 2026-12-25), in the language of the H1.
  app.post('/api/owner/ai-writer/question', async (req, res) => {
    if (!owner(req, res)) return;
    const heading = str(req.body && req.body.heading, 300).trim();
    if (!heading) return res.status(400).json({ success: false, error: 'Fill in the H1 first.' });
    if (!deps.gemini) return res.status(400).json({ success: false, error: 'No Gemini API key.' });
    try { res.json({ success: true, ...lab.questionsOf(await deps.gemini(lab.questionPrompt(heading), { json: true, maxTokens: 600 })) }); } catch (e) { fail(res, e); }
  });
  // One AI system's answer, fetched through its provider API (prewrite-ai-fetch.cjs).
  app.post('/api/owner/ai-writer/fetch', async (req, res) => {
    if (!owner(req, res)) return;
    const { question, language, country } = input(req.body), engine = str(req.body && req.body.engine, 20);
    if (!question || !lab.SYSTEMS.some(s => s.id === engine)) return res.status(400).json({ success: false, error: 'Question and system are required.' });
    try { const out = await deps.fetchAiAnswer(engine, question, { language, country });
      res.json(out && out.status === 'SUCCESS' ? { success: true, text: out.text, provider: out.provider || '' } : { success: false, error: (out && (out.message || out.status)) || 'No answer' });
    } catch (e) { fail(res, e); }
  });
  // The official pages among the sources so far: a free count, before the owner pastes the other systems by hand.
  // One classification per business, question and set of cited sites: the early check and the analysis share it.
  const CLASSIFIED = new Map();
  const classify = async ({ question, business, language }, hosts) => {
    const key = JSON.stringify([business, question, language, [...hosts].sort()]);
    if (CLASSIFIED.has(key)) return CLASSIFIED.get(key);
    let cls = { ok: false, competitors: [], brand: '', better_question: '', followups: [], questions: [] };
    try { cls = lab.classifyOf(await deps.gemini(lab.classifyPrompt({ question, business, hosts, language }), { json: true, maxTokens: 900 }), hosts); } catch (e) { return cls; }
    if (cls.ok) { if (CLASSIFIED.size >= 200) CLASSIFIED.delete(CLASSIFIED.keys().next().value); CLASSIFIED.set(key, cls); }
    return cls;
  };
  // Right after the first answer (owner 2026-12-27): does the question draw tools? Then a better one, before the rest.
  app.post('/api/owner/ai-writer/sources', async (req, res) => {
    if (!owner(req, res)) return;
    const b = input(req.body);
    const texts = Object.fromEntries(lab.SYSTEMS.map(s => [s.id, str(req.body && req.body.answers && req.body.answers[s.id], MAX_PASTE)]));
    const observations = lab.observationsOf(texts, b.question || 'x').observations, stats = lab.sourceStats(observations);
    const hosts = lab.citedHosts(observations);
    if (!b.question || !hosts.length) return res.json({ success: true, ...stats, competitors: [], rivals: 0, tool_heavy: false, questions: [] });
    const cls = await classify(b, hosts);
    if (!cls.ok) return res.json({ success: true, ...stats, competitors: null, rivals: 0, tool_heavy: false, questions: [] });
    const share = lab.rivalShare(observations, cls.competitors, { facts: b.facts });
    res.json({ success: true, ...stats, fits: cls.fits, competitors: cls.competitors, rivals: share.rivals, usable: share.usable, rival_hosts: share.rival_hosts, tool_heavy: share.tool_heavy, questions: share.tool_heavy ? cls.questions : [] });
  });
  // The answers → the points, and the prompt for an external AI.
  app.post('/api/owner/ai-writer/analyse', async (req, res) => {
    if (!owner(req, res)) return;
    const { question, language, country, business, facts } = input(req.body);
    if (!question) return res.status(400).json({ success: false, error: 'Question is required.' });
    const texts = Object.fromEntries(lab.SYSTEMS.map(s => [s.id, str(req.body && req.body.answers && req.body.answers[s.id], MAX_PASTE)]));
    const { observations, report } = lab.observationsOf(texts, question);
    if (!observations.length) return res.json({ success: true, report, points: [], prompt: '', checked: 0 });
    try {
      const proposed = JSON.parse(String(await deps.gemini(lab.pointsPrompt(question, language, observations), { json: true, maxTokens: 4000 }) || '{}').replace(/^```(?:json)?|```$/g, ''));
      const ranking = await Promise.resolve(deps.rankingHosts ? deps.rankingHosts(question, { language, country }) : []).catch(() => []);
      // Who sells what this business sells is never a source (owner 2026-12-26), ranking or not. When the classification
      // fails, every site that is not official counts as a competitor: no link rather than a wrong one.
      const hosts = lab.citedHosts(observations);
      const cls = await classify({ question, business, language }, hosts);
      const points = lab.withOwn(lab.pointsOf(proposed, observations, ranking, cls.ok ? { competitors: cls.competitors, nameCompetitors: nameOf(req.body) } : { officialOnly: true }), facts);
      // No point with a page you may use: an external AI can only answer NOT CONFIRMED ten times (owner 2026-12-26).
      const sourced = points.filter(p => p.links.length).length, no_sources = points.length > 0 && sourced === 0;
      // After the analysis the points decide: the question draws tools when fewer than half of them kept a source.
      const share0 = cls.ok ? lab.rivalShare(observations, cls.competitors, { facts }) : { rivals: 0, rival_hosts: [], sources: 0, usable: 0, tool_heavy: false };
      const share = Object.assign({}, share0, { tool_heavy: share0.rivals * 2 >= share0.sources && share0.rivals > 0 && points.filter(p => p.links.length).length * 2 < Math.max(1, points.length) });
      res.json({ success: true, report, checked: observations.length, ranking, points, sourced, no_sources, competitors: cls.ok ? cls.competitors : null,
        fits: cls.ok ? cls.fits : true, one_site: lab.oneSite(points), rivals: share.rivals, usable: share.usable, rival_sources: share.sources, tool_heavy: share.tool_heavy, questions: share.tool_heavy ? cls.questions : [],
        brand: cls.brand, better_question: cls.better_question, followups: cls.followups, own_facts: facts.length, named: nameOf(req.body),
        prompt: no_sources ? '' : lab.writePrompt({ question, language, points, checked: observations.length, voice: voiceOf(req.body), facts, business, nameCompetitors: nameOf(req.body) }) });
    } catch (e) { fail(res, e); }
  });
  // One pool (owner 2026-12-25: "afgekeurde punten van allemaal … onthouden werkt niet"): every earlier answer (Gemini,
  // external, repairs) comes along; per point the first approved item counts, and only the open points are written.
  const poolIn = list => arr(list).slice(-40).map(x => ({ by: str(x && x.by, 40) || 'Eerder', text: str(x && x.text, MAX_PASTE) })).filter(x => x.text.trim());
  const parse = x => Object.assign(lab.parseWritten(x.text), { by: x.by });
  // The check with a judge: is every approved item about its point? (owner 2026-12-25). Judgments are remembered.
  const DEDUPED = new Map(), JUDGED = new Map(), jkey = (points, i) => { const p = points.find(x => x.id === i.id) || {}; return p.point + '|' + i.heading + '|' + arr(i.texts).join(' '); };
  async function judgedCheck(drafts, ctx) {
    let r = lab.check(drafts, ctx), judged = {};
    if (!deps.gemini) return r;
    for (let round = 0; round < 3; round++) {
      const kept = r.items.filter(i => i.kept), open = kept.filter(i => !JUDGED.has(jkey(ctx.points, i)));
      if (open.length) {
        const prompt = lab.judgePrompt({ points: ctx.points, result: Object.assign({}, r, { items: open }), language: ctx.language, business: ctx.business, nameCompetitors: ctx.nameCompetitors !== false });
        let j = { off: [], drop: {}, same: {} };
        try { j = lab.judgeAll(await deps.gemini(prompt, { json: true, maxTokens: 1200 }), ctx.points.map(p => p.id)); } catch (e) { /* keep */ }
        for (const i of open) JUDGED.set(jkey(ctx.points, i), { off: j.off.includes(i.id), drop: j.drop[i.id] || [], same: j.same[i.id] || 0 });
      }
      const off = [], drop = {}, same = {};
      for (const i of kept) { const v = JUDGED.get(jkey(ctx.points, i)) || {}; if (v.off) off.push(i.id); else { if (arr(v.drop).length) drop[i.id] = v.drop; if (v.same && kept.some(k => k.id === v.same)) same[i.id] = v.same; } }
      if (!off.length && !Object.keys(drop).length && !Object.keys(same).length) break;
      judged = lab.judgedKeys(r, off, judged, drop, same);
      r = lab.check(drafts, Object.assign({}, ctx, { judged }));
    }
    // Then every approved item side by side, once per set of approved items (remembered): the best of each group stays.
    for (let round = 0; round < 2; round++) {
      const kept = r.items.filter(i => i.kept), sig = kept.map(i => i.id + '|' + i.heading).sort().join('\n');
      if (kept.length < 2) break;
      if (!DEDUPED.has(sig)) { let g = []; try { g = lab.dedupeOf(await deps.gemini(lab.dedupePrompt({ result: r, language: ctx.language }), { json: true, maxTokens: 400 }), kept.map(i => i.id)); } catch (e) { g = []; } DEDUPED.set(sig, g); }
      const groups = DEDUPED.get(sig), same = {};
      const score = i => lab.quality({ heading: i.heading, sentences: arr(i.texts).map(t => ({ text: t })) }, ctx.language);
      for (const g of groups) { const items = g.map(id => kept.find(i => i.id === id)).filter(Boolean); if (items.length < 2) continue;
        const best = items.reduce((a, b) => score(b) > score(a) ? b : a); for (const i of items) if (i !== best) same[i.id] = best.id; }
      if (!Object.keys(same).length) break;
      judged = lab.judgedKeys(r, [], judged, {}, same);
      r = lab.check(drafts, Object.assign({}, ctx, { judged }));
    }
    return r;
  }
  // The pool keeps only the answers that supplied an approved item, and the newest one (owner 2026-12-25: 18 answers,
  // only the last 12 were checked, so approved points fell out).
  const keepPool = (all, r) => all.filter((x, i) => arr(r.used).includes(i) || i === all.length - 1).map(x => ({ by: x.by, text: x.text }));
  // Write automatically: Gemini with the pages we read, or Perplexity with its own search. The same prompt, reader, check.
  app.post('/api/owner/ai-writer/write', async (req, res) => {
    if (!owner(req, res)) return;
    const { question, language, facts, business } = input(req.body), points = pointsIn(req.body && req.body.points), checked = Math.max(1, Math.min(5, Number(req.body && req.body.checked) || points.length));
    const writer = req.body && req.body.writer === 'perplexity' ? 'perplexity' : 'gemini';
    if (!question || !points.length) return res.status(400).json({ success: false, error: 'Analyse the answers first.' });
    if (writer === 'perplexity' && !deps.perplexity) return res.status(400).json({ success: false, error: 'No Perplexity API key.' });
    try {
      const pool = poolIn(req.body && req.body.pool), drafts = pool.map(parse), added = [];
      let pages = withOwnPage(await readAll([...new Set([...(writer === 'gemini' ? lab.pagesFor(points) : []), ...drafts.flatMap(d => lab.namedPages(d))])]), facts);
      if (writer === 'gemini' && !pages.length) return res.json({ success: false, error: 'None of the cited pages could be read.' });
      const label = writer === 'gemini' ? 'Gemini' : 'Perplexity', ctx = () => ({ pages, points, question, language, checked, business, nameCompetitors: nameOf(req.body) });
      let result = drafts.length ? await judgedCheck(drafts, ctx()) : null, rounds = 0;
      // The first round writes every point (or only the open ones when there is a pool); then up to two repair rounds.
      for (let round = 0; round < 3; round++) {
        const voice = voiceOf(req.body);
        const prompt = !result ? lab.writePrompt({ question, language, points, checked, pages: writer === 'gemini' ? pages : null, voice, facts, business, nameCompetitors: nameOf(req.body) })
          : lab.repairPrompt({ question, language, points, checked, result, pages: writer === 'gemini' ? pages : null, voice, facts, business, nameCompetitors: nameOf(req.body) });
        if (!prompt) break;
        const raw = writer === 'gemini' ? await deps.gemini(prompt, { maxTokens: 8192 }) : await deps.perplexity(prompt);
        const by = label + (round ? ' herstel ' + round : '');
        added.push({ by, text: str(raw, MAX_PASTE) }); drafts.push(parse({ by, text: raw }));
        if (round) rounds++;
        if (writer === 'perplexity') { const more = lab.namedPages(drafts[drafts.length - 1]).filter(u => !pages.some(p => p.url === u)); pages = pages.concat(await readAll(more)); }
        result = await judgedCheck(drafts, ctx());
      }
      res.json({ success: true, writer, rounds, added, keep_pool: result ? keepPool(pool.concat(added), result) : pool, raw: str(added.map(x => '--- ' + x.by + ' ---\n' + x.text).join('\n\n'), 30000), pages_read: pages.map(p => p.url),
        ...result, repair_prompt: lab.repairPrompt({ question, language, points, checked, result, voice: voiceOf(req.body), facts, business, nameCompetitors: nameOf(req.body) }) });
    } catch (e) { fail(res, e); }
  });
  // An answer of an external AI to the same prompt (or to the repair prompt): the same reader and the same check, together
  // with everything in the pool.
  app.post('/api/owner/ai-writer/check', async (req, res) => {
    if (!owner(req, res)) return;
    const { question, language, facts, business } = input(req.body), points = pointsIn(req.body && req.body.points), text = str(req.body && req.body.text, MAX_PASTE);
    if (!question || !text.trim()) return res.status(400).json({ success: false, error: 'Paste the answer of the external AI.' });
    try {
      const checked = Math.max(1, Math.min(5, Number(req.body && req.body.checked) || 5));
      const by = str(req.body && req.body.by, 40) || 'Extern';
      const all = [...poolIn(req.body && req.body.pool), { by, text }], drafts = all.map(parse);
      const pages = withOwnPage(await readAll([...new Set(drafts.flatMap(d => lab.namedPages(d)))]), facts);
      const result = await judgedCheck(drafts, { pages, points, question, language, checked, business, nameCompetitors: nameOf(req.body) });
      res.json({ success: true, writer: 'external', added: [{ by, text }], keep_pool: keepPool(all, result), pages_read: pages.map(p => p.url), ...result, repair_prompt: lab.repairPrompt({ question, language, points, checked, result, voice: voiceOf(req.body), facts, business, nameCompetitors: nameOf(req.body) }) });
    } catch (e) { fail(res, e); }
  });
  // The prompt for an external AI, again after the voice changed.
  app.post('/api/owner/ai-writer/prompt', (req, res) => {
    if (!owner(req, res)) return;
    const { question, language, facts, business } = input(req.body), points = pointsIn(req.body && req.body.points), checked = Math.max(1, Math.min(5, Number(req.body && req.body.checked) || 5));
    if (!question || !points.length) return res.status(400).json({ success: false, error: 'Analyse the answers first.' });
    res.json({ success: true, prompt: lab.writePrompt({ question, language, points, checked, voice: voiceOf(req.body), facts, business, nameCompetitors: nameOf(req.body) }) });
  });
}

// Owner 2026-12-25: "land in AI-systeem moet alle zijn, taal 3, waarom NL alleen". All countries by default; a country
// only when the answer should be the one a searcher there gets.
const COUNTRIES = [['NL', 'Nederland'], ['BE', 'België'], ['US', 'Verenigde Staten'], ['GB', 'Verenigd Koninkrijk'], ['CA', 'Canada'], ['AU', 'Australië'], ['IE', 'Ierland'],
  ['ES', 'Spanje'], ['MX', 'Mexico'], ['AR', 'Argentinië'], ['CO', 'Colombia'], ['CL', 'Chili'], ['PE', 'Peru'], ['DE', 'Duitsland'], ['FR', 'Frankrijk']];
function page(signedIn) {
  if (!signedIn) return '<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>AI-schrijflab</title></head><body style="font-family:system-ui;padding:40px"><h1>AI-schrijflab</h1><p>Log eerst in op <a href="/owner">/owner</a>.</p></body></html>';
  return `<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>AI-schrijflab</title>
<style>.steps{margin:0 0 8px 18px;padding:0}.steps li{margin:4px 0}.kind{font-size:11px;padding:1px 6px;border-radius:999px;border:1px solid #475569}.kind.official{border-color:#16a34a;color:#86efac}.kind.own{border-color:#2563eb;color:#93c5fd}.me{display:block;margin:6px 0}.nof{background:rgba(234,179,8,.12);border:1px solid #ca8a04;color:#fde68a;padding:10px 12px;border-radius:10px}#barGuide .chip{display:inline-block;padding:3px 10px;border-radius:999px;font-weight:600;font-size:13px;margin-right:6px}#barGuide .chip.ok{background:#16a34a;color:#fff}#barGuide .chip.bad{background:#b91c1c;color:#fff}#repairPrompt,#prompt,#researchPrompt{max-height:130px;overflow:auto;font-size:12px}.panel{display:none}.panel.show{display:block}#guide{position:sticky;top:0;z-index:6;background:#0f172a;padding:8px 0;margin:0 0 12px}#guide li{cursor:pointer;transition:border-color .2s,background .2s}#guide li.locked{opacity:.45;cursor:default}#guide li.active{background:#1e293b;border-color:#60a5fa;box-shadow:0 0 0 2px rgba(96,165,250,.35)}@keyframes csBlink{0%,100%{box-shadow:0 0 0 0 rgba(239,68,68,.95),0 0 0 0 rgba(239,68,68,.5)}50%{box-shadow:0 0 0 6px rgba(239,68,68,.35),0 0 18px 6px rgba(239,68,68,.45)}}#actionBar button.next,#guide li.current,textarea.next{animation:csBlink 1.1s ease-in-out infinite}#actionBar button.next{outline:2px solid #fca5a5;outline-offset:2px;opacity:1}textarea.next{border-color:#ef4444}.verdict{display:flex;flex-direction:column;gap:2px;padding:12px 14px;border-radius:10px;margin:0 0 12px}.verdict strong{font-size:18px}.verdict span{font-size:13px;opacity:.9}.verdict.ok{background:rgba(22,163,74,.15);border:1px solid #16a34a;color:#bbf7d0}.verdict.bad{background:rgba(239,68,68,.12);border:1px solid #ef4444;color:#fecaca}table.result td:first-child{width:28px}details.more{margin-top:10px}details.more summary{cursor:pointer;color:#93c5fd}#guide{display:flex;gap:6px;flex-wrap:wrap;list-style:none;padding:0;margin:12px 0}#guide li{flex:1 1 120px;padding:8px 10px;border-radius:8px;background:#111a2e;border:1px solid #2a3550;font-size:13px;color:#94a3b8}#guide li b{display:block;color:#cbd5e1}#guide li.done{border-color:#166534;color:#86efac}#guide li.done b::before{content:'✓ '}#guide li.current{border-color:#ef4444;background:#1f1630;color:#fecaca}#barGuide{flex:1 1 100%;font-size:14px;color:#e2e8f0}#barGuide strong{color:#fca5a5}@keyframes csPulse{0%,100%{box-shadow:0 0 0 0 rgba(239,68,68,.6)}50%{box-shadow:0 0 0 8px rgba(239,68,68,0)}}@keyframes csSpin{to{transform:rotate(360deg)}}#actionBar button{transition:transform .15s,opacity .15s}#actionBar button:hover:not(:disabled){transform:translateY(-1px)}#actionBar button:active:not(:disabled){transform:scale(.97)}#actionBar button:not(.next):not(.busy){opacity:.75}#actionBar button.busy{opacity:1}#actionBar button.busy::before{content:'';display:inline-block;width:.8em;height:.8em;margin-right:.4em;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;vertical-align:-1px;animation:csSpin .8s linear infinite}#actionBar button.ready{background:#16a34a}#actionBar{position:sticky;bottom:0;z-index:5;display:flex;gap:8px;flex-wrap:wrap;align-items:center;padding:10px 12px;margin-top:16px;background:#0b1220;border-top:1px solid #2a3550;box-shadow:0 -6px 16px rgba(0,0,0,.35)}#actionBar[hidden]{display:none}body{font-family:system-ui,sans-serif;background:#0f172a;color:#e2e8f0;margin:0}main{max-width:1100px;margin:0 auto;padding:24px}h1{margin:0 0 4px}h2{margin:28px 0 8px;font-size:20px}
.card{background:#111c33;border:1px solid #23304d;border-radius:12px;padding:16px;margin:12px 0}.muted{color:#94a3b8}label{display:block;font-weight:600;margin:8px 0 4px}
input,select,textarea{width:100%;box-sizing:border-box;background:#0b1326;color:#e2e8f0;border:1px solid #334155;border-radius:8px;padding:8px;font:inherit}textarea{min-height:130px}
button{background:#ef4444;color:#fff;border:0;border-radius:8px;padding:9px 14px;font-weight:700;cursor:pointer;margin:6px 6px 0 0}button.ghost{background:#1e293b;border:1px solid #475569}button:disabled{opacity:.5;cursor:default}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:12px}table{width:100%;border-collapse:collapse;font-size:14px}td,th{border-bottom:1px solid #23304d;padding:7px;text-align:left;vertical-align:top}
pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#0b1326;border:1px solid #334155;border-radius:8px;padding:12px;font-size:13px;max-height:520px;overflow:auto}
.ok{color:#4ade80;font-weight:700}.bad{color:#f87171;font-weight:700}.row{display:grid;grid-template-columns:2fr 1fr 1fr;gap:12px}small{color:#94a3b8}a{color:#93c5fd}</style></head>
<body><main><div class="nof" id="sessionGone" role="alert" hidden><strong>Je sessie is verlopen.</strong> <a href="/owner" target="_blank" rel="noopener">Log opnieuw in op /owner</a> (in een nieuw tabblad), kom dan hier terug en klik nog eens. Je werk in het lab blijft bewaard.</div><h1>AI-schrijflab</h1><p class="muted">Alleen voor de eigenaar. Niets wordt op de server opgeslagen en niets gaat naar een klantbrief. Eén prompt voor automatisch en extern, één controle per zin.</p>
<ol id="guide"><li data-go="q"><b>1. Vraag</b>De vraag van je lezer</li><li data-go="fetchAll"><b>2. AI-systemen</b>Antwoorden ophalen of plakken</li><li data-go="analyse"><b>3. Analyse</b>Wat de systemen zeggen</li><li data-go="extHead"><b>4. Schrijven</b>Prompt naar ChatGPT of Claude</li><li data-go="repairBox"><b>5. Herstellen</b>Alleen de open punten</li><li data-go="analysis"><b>6. Klaar</b>Kopieer de sectie</li></ol>
<p><button type="button" class="ghost" id="clearResults">Wis antwoorden en resultaten</button> <button type="button" class="ghost" id="resetLab">Formulier leegmaken</button><br><small class="muted"><strong>Wis antwoorden en resultaten:</strong> een schone analyse; je vraag, bedrijf, taal en eigen feiten blijven staan. <strong>Formulier leegmaken:</strong> alles weg. Alles blijft in deze browser staan, ook na herladen.</small></p>
<div class="card"><div class="row"><div><label for="q">Vraag (of je H1)</label><input id="q" placeholder="hoe optimaliseer ik voor AI Overviews"><p id="qHelp" hidden><small>Dit is geen vraag. AI-systemen beantwoorden vragen; maak er een van.</small> <button type="button" class="ghost" id="toQuestion">Maak er een vraag van</button> <small id="qStatus" role="status"></small></p><div id="qChoices"></div><div id="qTool"></div><div id="qChanged" class="nof" hidden><strong>Je vraag is anders dan de vraag van de analyse.</strong> <small id="qWas"></small><br><button type="button" id="qHeadOnly">Alleen de kop aanpassen</button><button type="button" class="ghost" id="qRestart">Nieuwe vraag: opnieuw beginnen</button><br><small>Kop aanpassen: de antwoorden, punten en goedgekeurde tekst blijven staan, alleen de kop van de sectie verandert (zelfde betekenis, andere woorden). Opnieuw beginnen: de antwoorden van de AI-systemen en alles daarna worden gewist; taal, land en instellingen blijven.</small></div></div>
<div><label for="lang">Taal</label><select id="lang"><option value="nl">Nederlands</option><option value="en">English</option><option value="es">Español</option></select></div>
<div><label for="country">Land</label><select id="country"><option value="">Alle landen</option>${COUNTRIES.map(([c, n]) => `<option value="${c}">${n}</option>`).join('')}</select></div></div><div class="row"><div><label for="business">Voor wie schrijf je?</label><select id="business"><option value="contentscale">ContentScale (SEO/GEO)</option><option value="roofing">Perfect Roofing Team (dakdekker NJ)</option><option value="drain">New Jersey Drain Pro (riool/afvoer NJ)</option><option value="giethoorn">Taxi Amsterdam–Giethoorn</option><option value="other">Anders…</option></select><input id="businessText" placeholder="Wat verkoop je, en waar? Bijv. kapsalon in Utrecht" hidden></div><div><label for="competitors">Concurrenten</label><select id="competitors"><option value="name">Noemen: hun feiten toegeschreven, link met nofollow</option><option value="avoid">Weglaten: nooit als bron of bij naam</option></select></div></div><p class="muted"><small>Links gaan alleen naar officiële en neutrale bronnen. Wie verkoopt wat jij verkoopt, is een concurrent: nooit een link en nooit bij naam in de tekst.</small></p><label for="facts">Eigen feiten <small class="muted">(één per regel: prijzen, werkwijze, plaatsen, resultaten. Alleen wat klopt. Een regel met [ ] die je nog niet hebt ingevuld, telt niet mee.)</small></label><textarea id="facts" placeholder=""></textarea><p class="muted"><small>Dit maakt je pagina uniek: wat andere pagina's niet kunnen zeggen. Een punt mag op een eigen feit rusten; dat feit staat dan in de tekst zonder link.</small></p></div>
<h2>1. De antwoorden van de vijf AI-systemen</h2><p class="muted">Plak elk antwoord met de bronnen (ANSWER / RESOURCES), of haal het automatisch op waar een API-sleutel is.</p>
<div class="card"><strong>Prompt om in elk AI-systeem te plakken</strong> <small>Nieuwe chat, met webzoeken aan. Plak daarna het volledige antwoord met de bronnen hieronder.</small><pre id="researchPrompt"><small>Vul eerst de vraag in.</small></pre><button type="button" class="ghost" id="copyResearch">Kopieer prompt</button></div>
<p><button type="button" class="ghost" id="fetchAll">Alles ophalen</button> <small id="fetchAllStatus"></small></p><div id="srcNote"></div><div class="grid" id="systems"></div>
<p><button type="button" id="analyse">Analyseer antwoorden</button> <small id="analyseStatus" role="status"></small></p>
<div id="analysis" hidden><section class="panel" data-step="3"><h2>Wat de AI-systemen tonen</h2><div class="card" id="report"></div><div class="card nof" id="brandNote" hidden></div><div class="card" id="followups" hidden></div><div class="card"><table id="points"><thead><tr><th>#</th><th>Punt</th><th>Samen</th><th>Pagina's om naar te linken</th></tr></thead><tbody></tbody></table></div>
</section><section class="panel" data-step="4"><div id="noSrc" class="card" hidden></div><div class="card"><label for="voice">Stem</label><select id="voice"><option value="i">Ik-vorm: jij als consultant (jouw eigen dienstenpagina)</option><option value="general">Algemeen: advies aan de lezer</option></select></div>
<h2 id="extHead">Schrijven met ChatGPT of Claude (aanbevolen)</h2><div class="card" id="extCard"><ol class="steps"><li><button type="button" id="copyPrompt">Kopieer de prompt</button> <small id="copyPromptStatus" role="status"></small></li><li>Plak hem in ChatGPT of Claude, met zoeken op het web aan.</li><li>Plak het antwoord hieronder en klik <strong>Controleer</strong>. Dezelfde controle keurt elke zin.</li></ol>
<label for="external">Antwoord van ChatGPT of Claude</label><textarea id="external"></textarea><button type="button" id="check">Controleer</button> <small id="checkStatus" role="status"></small>
<details class="more"><summary>Toon de prompt</summary><pre id="prompt"></pre></details></div>
<h2>Of automatisch</h2><div class="card"><label for="writer">Schrijver</label><select id="writer"><option value="gemini">Gemini · wij lezen de geciteerde pagina's</option><option value="perplexity">Perplexity · zoekt zelf, daarna lezen wij de pagina's die het noemt</option></select>
<button type="button" id="write">Schrijf automatisch</button> <small id="writeStatus" role="status"></small></div></section><section class="panel" data-step="5"><h2>Resultaat en herstellen</h2><div id="writeResult"></div><div id="checkResult"></div><div id="repairBox" class="card" hidden><strong>Herschrijf alleen de open punten</strong> <small id="repairCount"></small><p class="muted">Plak deze prompt in een externe AI. Alleen de punten die nog niet zijn goedgekeurd gaan terug (afgekeurd of niet geschreven, door Gemini of extern), met de reden. Wat goedgekeurd is, blijft staan.</p><pre id="repairPrompt"></pre><button type="button" class="ghost" id="copyRepair">Kopieer herstelprompt</button><label for="repairText">Antwoord op de herstelprompt</label><textarea id="repairText"></textarea><button type="button" id="checkRepair">Controleer herstel</button></div></section><section class="panel" data-step="6"><h2>Klaar om te publiceren</h2><div class="card"><p id="readyIntro">Alle kernpunten zijn goedgekeurd. Kopieer de sectie en plak die op je pagina. Meet na publicatie opnieuw met dezelfde vraag.</p><div id="readyNote"></div><div id="ownBox" hidden><h3>Zelf schrijven, uit eigen ervaring</h3><p class="muted">Voor deze punten vond geen enkel systeem een officiële bron. Hier staat een voorstel zonder bron en zonder cijfers: pas het aan op wat je echt doet. Het komt op de juiste plek in de sectie.</p><div id="ownItems"></div><button type="button" class="ghost" id="ownSuggest">Stel een tekst voor</button> <small id="ownStatus" role="status"></small></div><div id="meNote"></div><div id="meBox" hidden><h3>Doe je dit echt?</h3><p class="muted">Deze punten staan in de ik-vorm. Vink alleen aan wat je echt zo doet; wat niet is aangevinkt, komt niet in de sectie.</p><div id="meItems"></div></div><pre id="readyText" class="ready"></pre><button type="button" id="copyReadyMain">Kopieer sectie</button></div></section></div>
<details class="card" id="labHelp"><summary><strong>Wat dit lab doet, waarom, en waarom het kan werken</strong></summary>
<p><strong>Wat het doet.</strong> Je stelt één echte zoekvraag aan meerdere AI-systemen (Google AI Overview, ChatGPT, Perplexity, Gemini, Claude). Het lab haalt uit hun antwoorden de punten die ze noemen, telt hoeveel systemen elk punt noemen en welke pagina's ze als bron gebruiken. Daarna schrijft een AI één sectie die die punten beter en vollediger dekt, en alleen met feiten uit de pagina's die echt gelezen zijn. Een controle keurt elke zin: wat niet in een gelezen bron staat, gaat eruit. Of je nu automatisch schrijft of de prompt in een externe AI plakt, het is dezelfde prompt en dezelfde controle.</p>
<p><strong>Waarom.</strong> AI-systemen citeren pagina's die hun antwoord het duidelijkst en het best onderbouwd geven. Wat meerdere systemen samen noemen, is wat zij als het kernantwoord zien; wat maar één systeem noemt, is een kans om vollediger te zijn dan de rest. Daarom zie je per punt "x van y" en de bronnen: je weet wat erin moet en wat je extra kunt geven.</p>
<p><strong>Waarom het kan werken.</strong> Je schrijft voor de vraag die mensen echt stellen (daarom "Maak er een vraag van" bij een H1), in hun taal en eventueel hun land. Je dekt alle punten die de systemen samen belangrijk vinden, in één heldere sectie met een kop als vraag, korte direct bruikbare zinnen en een officiële bron waar die er is. Dat is precies het soort passage dat een AI-systeem letterlijk kan overnemen en citeren. Omdat elke zin te controleren is, staat er niets op je pagina wat een systeem als onjuist kan afwijzen.</p>
<p><strong>Wat het niet belooft.</strong> Een citatie is nooit gegarandeerd: systemen veranderen hun antwoorden en bronnen. Meet daarom na publicatie opnieuw met dezelfde vraag en vergelijk.</p>
<p class="muted"><small>Je invoer wordt in deze browser onthouden. "Formulier leegmaken" (bovenaan, twee keer klikken) wist alles.</small></p></details>
<div id="actionBar"><div id="barGuide" role="status"></div><button type="button" class="ghost" id="barGo">Ga naar deze stap</button><button type="button" id="barFinish" hidden title="Schrijft, herstelt de afgekeurde punten en voegt dubbele samen tot het oordeel Klaar is (hoogstens 3 rondes)">Maak af</button><button type="button" id="barAnalyse" hidden>Analyseer antwoorden</button><button type="button" id="barCopyPrompt">Kopieer prompt</button><button type="button" id="barWrite">Schrijf automatisch</button><button type="button" id="barCheck">Controleer</button><button type="button" class="ghost" id="barCopyRepair" hidden>Kopieer herstelprompt</button><button type="button" id="barRepair" hidden title="Controleert het antwoord dat je externe AI op de herstelprompt gaf">Controleer herstel</button><button type="button" id="barCopyReady" class="ready" hidden>Kopieer sectie</button><small id="barStatus" class="muted" role="status"></small></div>
<script>
var API='/api/owner/ai-writer',state={points:[],checked:0};
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function $(id){return document.getElementById(id)}
function base(){return {question:$('q').value.trim(),language:$('lang').value,country:$('country').value.trim(),voice:$('voice').value,business:$('business').value,businessText:$('businessText').value.trim(),facts:$('facts').value,competitors:$('competitors').value}}
// The example in the facts field is a form to fill, never a fact (owner 2026-12-27): per business, with [ ] gaps.
var FACT_FORM={contentscale:'Voorbeeld (vul in, of wis):\\nEen SEO- en GEO-optimalisatie kost vanaf €[prijs] per pagina en bevat [wat je levert].\\nIk meet merkvermeldingen en URL-citaties per AI-systeem, vóór en na een aanpassing.',
 roofing:'Voorbeeld (vul in, of wis):\\nA roof inspection costs $[price] and includes [what you check].\\nWe work in [towns or counties].',
 drain:'Voorbeeld (vul in, of wis):\\nDrain cleaning starts at $[price] and includes [what you do].\\nWe serve [towns or counties].',
 giethoorn:'Voorbeeld (vul in, of wis):\\nA return trip Amsterdam–Giethoorn costs €[price] including [hours] hours of waiting.\\nPick-up at [Schiphol / hotel / address].',
 other:'Voorbeeld (vul in, of wis):\\n[Dienst] kost vanaf €[prijs] en bevat [wat je levert].\\nIk werk in [plaats of regio].'};
function factForm(){$('facts').placeholder=FACT_FORM[$('business').value]||FACT_FORM.other}
$('business').addEventListener('change',function(){$('businessText').hidden=$('business').value!=='other';factForm()});factForm();
// Owner 2026-12-28 ("werkt niet"): after the session expired every call answered "Not found". The server keeps hiding
// its owner API; the page says what happened and how to go on, and the work stays.
var SESSION_GONE='Je sessie is verlopen. Log opnieuw in op /owner en klik dan nog eens; je werk blijft bewaard.';
function sessionGone(on){$('sessionGone').hidden=!on;if(on)window.scrollTo({top:0})}
function post(path,body){return fetch(API+path,{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify(body)}).then(function(r){if(r.status===404||r.status===401){sessionGone(true);return {success:false,error:SESSION_GONE,session:true}}sessionGone(false);return r.json()}).catch(function(){return {success:false,error:'Verbinding mislukt. Probeer het opnieuw.'}})}
// An H1 without a question mark: offer to turn it into questions (owner 2026-12-25).
function qCheck(){var v=$('q').value.trim();$('qHelp').hidden=!v||/\\?\\s*$/.test(v)}
$('q').addEventListener('input',qCheck);
// The question changed after the analysis (owner 2026-12-26: "als ik nu intussen de vraag wil wijzigen kan dat niet"):
// only the heading, or a new start with new answers.
function qChanged(){var v=$('q').value.trim(),on=!!(saved.analysis&&v&&saved.analysisQ&&v!==saved.analysisQ);$('qChanged').hidden=!on;if(on)$('qWas').textContent='Analyse: "'+saved.analysisQ+'"'}
$('q').addEventListener('input',qChanged);
$('qHeadOnly').onclick=function(){var v=$('q').value.trim();if(!v)return;saved.analysisQ=v;saved.headQ=v;if(saved.result&&saved.result.own_only)saved.result.head='## '+v;saved.analysisKey=answersKey();save();qChanged();composeReady();
 $('qWas').textContent='';$('analyseStatus').textContent='Kop aangepast: "'+v+'". De punten en goedgekeurde tekst blijven staan.'};
// Answers and everything after them, nothing before (owner 2026-12-28: "ik wil niet elke keer compleet beginnen vanaf
// het begin"): the question, business, own facts, language, country and settings stay.
function clearResults(msg){systems.forEach(function(s){$('a_'+s.id).value='';$('st_'+s.id).textContent=''});
 saved.analysis=null;saved.analysisKey='';saved.analysisQ='';saved.headQ='';saved.pool=[];saved.result=null;saved.own={};saved.me={};saved.written=null;saved.checked=null;state={points:[],checked:0};ownAsked=false;
 $('external').value='';$('repairText').value='';$('qTool').innerHTML='';$('brandNote').hidden=true;$('followups').hidden=true;$('meBox').hidden=true;$('meNote').innerHTML='';
 $('analysis').hidden=true;$('points').querySelector('tbody').innerHTML='';$('report').innerHTML='';$('prompt').textContent='';['writeResult','checkResult','srcNote'].forEach(function(id){$(id).innerHTML=''});$('noSrc').hidden=true;$('ownBox').hidden=true;$('readyText').textContent='';
 $('repairBox').hidden=true;$('barRepair').hidden=true;$('barCopyRepair').hidden=true;$('analyseStatus').textContent='';$('fetchAllStatus').textContent=msg;save();qChanged();researchPrompt();barState()}
$('qRestart').onclick=function(){clearResults('Nieuwe vraag: haal de antwoorden opnieuw op of plak ze.')};
var clearArmed=null;$('clearResults').onclick=function(){var b=$('clearResults');
 if(!clearArmed){b.textContent='Zeker? Klik nog eens';clearArmed=setTimeout(function(){clearArmed=null;b.textContent='Wis antwoorden en resultaten'},4000);return}
 clearTimeout(clearArmed);clearArmed=null;b.textContent='Wis antwoorden en resultaten';clearResults('Gewist. Vraag, bedrijf en eigen feiten staan er nog: haal de antwoorden opnieuw op of plak ze.');viewStep=2;guide();goTo('fetchAllStatus')};
// The research prompt follows the question, language and country (owner 2026-12-25: "ik mis de knop voor prompt kopiëren").
var rpTimer=null;function researchPrompt(){clearTimeout(rpTimer);rpTimer=setTimeout(function(){var b=base();if(!b.question){$('researchPrompt').textContent='Vul eerst de vraag in.';return}
 post('/research-prompt',b).then(function(v){if(v.success&&v.prompt)$('researchPrompt').textContent=v.prompt})},300)}
['q','lang','country'].forEach(function(id){$(id).addEventListener(id==='q'?'input':'change',researchPrompt)});
$('copyResearch').onclick=function(){var t=$('researchPrompt').textContent;if(!base().question)return;navigator.clipboard.writeText(t).then(function(){$('copyResearch').textContent='Gekopieerd';setTimeout(function(){$('copyResearch').textContent='Kopieer prompt'},1500)})};
$('toQuestion').onclick=function(){var h=$('q').value.trim();$('qStatus').textContent='Bezig…';$('toQuestion').disabled=true;
 post('/question',{heading:h}).then(function(v){$('toQuestion').disabled=false;if(!v.success||!v.questions.length){$('qStatus').textContent=v.error||'Geen vraag gevonden.';return}
  $('qStatus').textContent='Kies een vraag:';$('qChoices').innerHTML=v.questions.map(function(q){return '<button type="button" class="ghost qChoice" data-lang="'+esc(v.language)+'">'+esc(q)+'</button>'}).join('')})};
document.addEventListener('click',function(e){var b=e.target.closest('button.qUse');if(!b)return;$('q').value=b.dataset.q;save();qCheck();qChanged();researchPrompt();goTo('q');
 $('qTool').innerHTML='';if(!saved.analysis)$('srcNote').innerHTML='<p class="nof" id="qNew"><strong>Nieuwe vraag.</strong> De antwoorden hieronder horen bij de oude vraag: haal ze opnieuw op of plak de nieuwe.</p>'});
document.addEventListener('click',function(e){var b=e.target.closest('button.qChoice');if(!b)return;$('q').value=b.textContent;if(b.dataset.lang)$('lang').value=b.dataset.lang;save();$('qChoices').innerHTML='';$('qStatus').textContent='';qCheck();researchPrompt()});
var systems=[],KEY='cs-ai-writer-lab-v1',saved={};
try{saved=JSON.parse(localStorage.getItem(KEY)||'{}')||{}}catch(e){saved={}}
function save(){var d={fields:{},answers:{},analysis:saved.analysis||null,written:saved.written||null,checked:saved.checked||null,pool:saved.pool||[],result:saved.result||null,own:saved.own||{},analysisKey:saved.analysisKey||'',analysisQ:saved.analysisQ||'',headQ:saved.headQ||'',me:saved.me||{}};['q','lang','country','writer','external','voice','business','businessText','facts','repairText','competitors'].forEach(function(id){d.fields[id]=$(id).value});
 systems.forEach(function(s){var t=$('a_'+s.id);if(t)d.answers[s.id]=t.value});saved=d;try{localStorage.setItem(KEY,JSON.stringify(d))}catch(e){}if(typeof guide==='function'&&$('guide'))setTimeout(guide,0)}
(function(){var f=saved.fields||{};['q','lang','country','writer','external','voice','business','businessText','facts','repairText','competitors'].forEach(function(id){if(f[id]!=null&&f[id]!==''){var el=$(id);
 if(el.tagName!=='SELECT'||el.querySelector('option[value="'+String(f[id]).replace(/"/g,'')+'"]'))el.value=f[id]}});$('businessText').hidden=$('business').value!=='other';factForm();qCheck();if(f.q)researchPrompt()})();
document.addEventListener('input',function(e){if(e.target.closest('input,textarea'))save()});
document.addEventListener('change',function(e){if(e.target.closest('select,input,textarea'))save()});
var resetArmed=null;$('resetLab').onclick=function(){var b=$('resetLab');if(!resetArmed){b.textContent='Zeker? Klik nogmaals';resetArmed=setTimeout(function(){resetArmed=null;b.textContent='Formulier leegmaken'},4000);return}
 clearTimeout(resetArmed);resetArmed=null;b.textContent='Formulier leegmaken';try{localStorage.removeItem(KEY)}catch(e){}saved={pool:[],result:null,own:{},me:{}};
 ['q','external','repairText'].forEach(function(id){$(id).value=''});$('lang').value='nl';$('country').value='';$('business').value='contentscale';$('businessText').value='';$('businessText').hidden=true;$('facts').value='';factForm();$('writer').selectedIndex=0;
 systems.forEach(function(s){$('a_'+s.id).value='';$('st_'+s.id).textContent=''});state={points:[],checked:0};
 $('analysis').hidden=true;$('points').querySelector('tbody').innerHTML='';$('report').innerHTML='';$('prompt').textContent='';['writeResult','checkResult'].forEach(function(id){$(id).innerHTML=''});$('repairBox').hidden=true;$('barRepair').hidden=true;$('barCopyRepair').hidden=true;
 ['qChoices','qStatus','analyseStatus','fetchAllStatus'].forEach(function(id){var el=$(id);if(el)el[id==='qChoices'?'innerHTML':'textContent']=''});qCheck();$('researchPrompt').textContent='Vul eerst de vraag in.';barState()};
fetch(API+'/engines',{credentials:'same-origin'}).then(function(r){return r.json()}).then(function(d){systems=d.systems||[];
 $('systems').innerHTML=systems.map(function(s){return '<div class="card"><label for="a_'+s.id+'">'+esc(s.label)+'</label><textarea id="a_'+s.id+'" data-system="'+s.id+'"></textarea>'+
  (s.automatic?'<button type="button" class="ghost fetch" data-id="'+s.id+'">Automatisch ophalen</button>':'<small>Geen API-sleutel: plak het antwoord.</small>')+' <small id="st_'+s.id+'"></small></div>'}).join('');
 var a=saved.answers||{};systems.forEach(function(s){if(a[s.id])$('a_'+s.id).value=a[s.id]});if(saved.analysis)showAnalysis(saved.analysis);if(saved.written)render($('writeResult'),saved.written);if(saved.checked){render($('checkResult'),saved.checked);repairBox(saved.checked)}else if(saved.written)repairBox(saved.written);if(saved.result&&saved.result.own_only){ownBox(saved.result);composeReady()}if(saved.analysis&&!saved.analysisQ)saved.analysisQ=(saved.fields||{}).q||'';composeReady();qChanged();barState();
 if(!(d.writers||{}).perplexity){var o=$('writer').querySelector('option[value=perplexity]');o.disabled=true;o.textContent+=' (geen API-sleutel)'}
});
function fetchOne(id){var b=base();if(!b.question){$('st_'+id).textContent='Vul eerst de vraag in.';return Promise.resolve()}
 $('st_'+id).textContent='Bezig…';return post('/fetch',Object.assign(b,{engine:id})).then(function(v){if(v.success){$('a_'+id).value=v.text;save();$('st_'+id).textContent='Opgehaald'+(v.provider?' · '+v.provider:'');srcCheck()}else $('st_'+id).textContent=v.error||'Mislukt'})}
document.addEventListener('click',function(e){var b=e.target.closest('button.fetch');if(b)fetchOne(b.dataset.id)});
// Official sources so far (owner 2026-12-26): warn before the other systems are pasted by hand.
var srcTimer=null;function srcCheck(){clearTimeout(srcTimer);srcTimer=setTimeout(function(){var b=base(),answers={},n=0;systems.forEach(function(s){var t=$('a_'+s.id);answers[s.id]=t?t.value:'';if(answers[s.id].trim().length>20)n++});
 if(!n||!b.question){$('srcNote').innerHTML='';$('qTool').innerHTML='';return}var own=$('facts').value.trim().length>=15;
 post('/sources',{question:b.question,language:b.language,business:b.business,businessText:b.businessText,competitors:b.competitors,answers:answers}).then(function(v){if(!v.success||!v.answers){$('srcNote').innerHTML='';return}
  $('qTool').innerHTML=fitWarn(v)+toolWarn(v,'toolWarnQ');
  $('srcNote').innerHTML=(v.official?'<p><small class="ok">'+v.official+' officiële bron'+(v.official>1?'nen':'')+' in de antwoorden</small> <small>('+esc(v.official_hosts.join(', '))+')</small></p>'
   :own?'<p><small class="muted">Geen officiële bron in de antwoorden; je eigen feiten zijn de bron. Neutrale bronnen tellen mee als ze geen concurrent zijn.</small></p>'
   :'<p class="nof" id="srcWarn"><strong>Nog geen enkele officiële bron in '+v.answers+' antwoord'+(v.answers>1?'en':'')+'</strong> ('+v.sources+' bronnen, geen van Google, een overheid of een standaard). Dan mogen alleen neutrale bronnen die geen concurrent zijn, en vaak zijn dat er geen. Doe eerst dit, vóór je de andere systemen met de hand plakt: vul je eigen feiten in, of stel de vraag zonder merk- of toolnaam. Of ga door: na de analyse schrijf je de punten als eigen praktijk.</p>')})},600)}
// A question that does not fit the business (live 2026-12-27: "Hoe kies je voor verzoening in een conflict?" for
// ContentScale): the competitors, the own facts and the voice are then all wrong.
function fitWarn(v){if(!v||v.fits!==false)return '';var o=$('business').selectedOptions[0];return '<div class="nof" id="fitWarn"><strong>Deze vraag past niet bij '+esc(o?o.textContent:'dit bedrijf')+'.</strong> Kies bij "Voor wie schrijf je?" het bedrijf dat deze pagina publiceert, of "Anders…" met wat het verkoopt. Daarvan hangt af wie een concurrent is.</div>'}
$('business').addEventListener('change',srcCheck);$('businessText').addEventListener('change',srcCheck);
// A question that draws tools (owner 2026-12-27: "tools wil ik niet hebben"): half or more of the cited pages are competitors.
function toolWarn(v,id){if(!v||!v.tool_heavy)return '';return '<div class="nof" id="'+id+'"><strong>Deze vraag trekt tools aan:</strong> '+v.rivals+' van de '+(v.rival_sources||v.sources)+' geciteerde pagina\\'s zijn van concurrenten'+(v.rival_hosts&&v.rival_hosts.length?' ('+esc(v.rival_hosts.join(', '))+')':'')+'. Die worden nooit een link, dus je punten houden weinig bronnen over. Vraag hoe of waarom, niet waarmee.'+((v.questions||[]).length?'<br>'+v.questions.map(function(q){return '<button type="button" class="ghost qUse" data-q="'+esc(q)+'">'+esc(q)+'</button>'}).join(' '):'')+'</div>'}
document.addEventListener('input',function(e){if(e.target.closest('#systems textarea'))srcCheck()});
$('facts').addEventListener('input',srcCheck);
// Answers kept from an earlier visit are checked too (owner 2026-12-27: "geen tool waarschuwing").
srcCheck();
$('fetchAll').onclick=function(){var ids=systems.filter(function(s){return s.automatic}).map(function(s){return s.id});$('fetchAllStatus').textContent=ids.length?'Bezig…':'Geen systeem met een API-sleutel.';
 Promise.all(ids.map(fetchOne)).then(function(){if(ids.length)$('fetchAllStatus').textContent='Klaar'})};
// The same answers give the same analysis (owner 2026-12-25: "moet ik 50 draaien en elke keer iets anders"): when
// nothing changed since the last analysis, it stays, and so does everything written for it.
function answersKey(){var b=base(),a={};systems.forEach(function(s){a[s.id]=$('a_'+s.id).value.trim()});return JSON.stringify([b.question,b.language,b.country,b.business,b.businessText,b.facts.trim(),b.competitors,a])}
var reArmed=null;$('analyse').onclick=function(){if(saved.analysis&&saved.analysisKey===answersKey()){$('analyseStatus').textContent='De antwoorden zijn niet veranderd: de analyse en alles wat is goedgekeurd blijven staan.';return}if((saved.pool||[]).length&&!reArmed){$('analyseStatus').textContent='Opnieuw analyseren begint opnieuw: je geschreven punten passen niet bij nieuwe punten. Klik nogmaals om door te gaan.';reArmed=setTimeout(function(){reArmed=null;$('analyseStatus').textContent=''},6000);return}clearTimeout(reArmed);reArmed=null;var b=base(),answers={};systems.forEach(function(s){answers[s.id]=$('a_'+s.id).value});
 if(!b.question){$('analyseStatus').textContent='Vul eerst de vraag in.';return}$('analyseStatus').textContent='Bezig: punten uit de antwoorden halen…';
 post('/analyse',Object.assign(b,{answers:answers})).then(function(v){if(!v.success){$('analyseStatus').textContent=v.error||'Mislukt';return}
  // A new analysis is a new start: answers written for the old points do not fit the new ones (owner 2026-12-25).
  saved.analysis=v;saved.analysisKey=answersKey();saved.analysisQ=b.question;saved.headQ=null;saved.pool=[];saved.result=null;saved.own={};saved.me={};saved.written=null;saved.checked=null;$('repairText').value='';['writeResult','checkResult'].forEach(function(id){$(id).innerHTML=''});$('repairBox').hidden=true;save();showAnalysis(v)})};
function showAnalysis(v){
  state.points=v.points;state.checked=v.checked;$('analysis').hidden=false;$('analyseStatus').textContent=v.points.length+' punten uit '+v.checked+' antwoorden'+(v.sourced!=null?' · '+v.sourced+' met een bron':'')+'.';
  $('noSrc').hidden=!v.no_sources;$('noSrc').innerHTML=v.no_sources?'<p class="nof"><strong>Geen enkel punt heeft een bron die je mag gebruiken.</strong> Een externe AI kan dan alleen NOT CONFIRMED schrijven, daarom is er geen prompt. Kies: vul je eigen feiten in en analyseer opnieuw, stel de vraag zonder merk- of toolnaam, of schrijf alle punten als eigen praktijk (zonder bron; cijfers en namen alleen uit je eigen feiten; jij past ze aan).</p><button type="button" id="ownAll">Schrijf alle punten als eigen praktijk</button>':'';
  $('report').innerHTML='<strong>Antwoorden:</strong> '+v.report.map(function(r){return esc(r.label)+': '+(r.status==='OK'?'<span class="ok">ok</span> · '+r.words+' woorden · '+r.sources+' bronnen':r.status==='EMPTY'?'leeg':'<span class="bad">geen antwoord</span> '+esc(r.reason||''))}).join(' · ')+
   (v.ranking&&v.ranking.length?'<br><small>Rankt in Google ('+(v.named?'mag genoemd en gelinkt met nofollow, feiten toegeschreven':'nooit een link, tenzij officieel')+'): '+esc(v.ranking.slice(0,10).join(', '))+'</small>':'')+
   (v.competitors===undefined?'':v.competitors?(v.competitors.length?'<br><small>Concurrenten ('+(v.named?'mogen genoemd worden; hun feiten worden aan hen toegeschreven, link met nofollow':'nooit een link, nooit bij naam')+'): '+esc(v.competitors.slice(0,12).join(', '))+'</small>':''):'<br><small class="bad">Concurrenten konden niet worden bepaald: alleen officiële bronnen en je eigen feiten mogen.</small>');
  $('report').insertAdjacentHTML('beforeend',(v.fits===false?fitWarn(v).replace('id="fitWarn"','id="fitWarnA"'):'')+(v.tool_heavy?toolWarn(v,'toolWarnA'):v.rivals?'<p class="muted" id="rivalInfo"><small>'+v.rivals+' van de '+v.rival_sources+' geciteerde pagina\\'s zijn van concurrenten'+(v.named?': ze tellen mee als bron, toegeschreven aan dat bedrijf.':' en vallen weg. Dat is normaal bij dit onderwerp: je punten rusten op officiële en neutrale bronnen'+(v.own_facts?' en je eigen feiten':'')+'.')+'</small></p>':'')+(v.one_site?'<div class="nof" id="oneSite"><strong>'+v.one_site.points+' van de '+v.one_site.sourced+' punten rusten alleen op '+esc(v.one_site.host)+'.</strong> Eén site achter de meeste punten maakt de sectie zwak. Haal antwoorden op van meer AI-systemen, of vul je eigen feiten in.</div>':''));
  $('brandNote').hidden=!v.brand;$('brandNote').innerHTML=v.brand?'<strong>Je vraag noemt "'+esc(v.brand)+'".</strong> Een merknaam in de vraag trekt de antwoorden naar dat merk en zijn concurrenten, en die naam mag niet op je pagina.'+(v.better_question?'<br>Voorstel: <em>'+esc(v.better_question)+'</em> <button type="button" class="ghost qUse" data-q="'+esc(v.better_question)+'">Gebruik deze vraag</button>':''):'';
  $('followups').hidden=!(v.followups&&v.followups.length);$('followups').innerHTML=(v.followups||[]).length?'<strong>Vervolgvragen</strong> <small class="muted">die zoekers hierna stellen. AI-systemen zoeken die mee; geef elk een eigen sectie (een eigen analyse per vraag).</small><br>'+v.followups.map(function(q){return '<button type="button" class="ghost qUse" data-q="'+esc(q)+'">'+esc(q)+'</button>'}).join(' '):'';
  $('points').querySelector('tbody').innerHTML=v.points.map(function(p){return '<tr><td>'+p.id+'</td><td>'+esc(p.point)+'<br><small>'+p.said.map(function(s){return esc(s.system)+': “'+esc(s.excerpt)+'”'}).join('<br>')+'</small></td><td><strong>'+p.count+'/'+v.checked+'</strong><br><small>'+esc(p.systems.join(', '))+'</small></td><td>'+(p.links.map(function(u){var k=(p.kinds||{})[u];if(k==='own')return '<span class="kind own">eigen feit</span>';return '<a href="'+esc(u)+'" target="_blank" rel="noopener noreferrer">'+esc(u.replace(/^https?:\\/\\/(www\\.)?/,'').slice(0,60))+'</a>'+(k?' <span class="kind '+k+'">'+(k==='official'?'officieel':k==='competitor'?'concurrent':'neutraal')+'</span>':'')}).join('<br>')||'<span class="bad">geen bron</span>')+'</td></tr>'}).join('');
  $('prompt').textContent=v.no_sources?'Geen prompt: geen enkel punt heeft een bron die je mag gebruiken (zie de analyse).':v.prompt}
$('copyPrompt').onclick=function(){navigator.clipboard.writeText($('prompt').textContent).then(function(){$('copyPromptStatus').textContent='Gekopieerd. Plak hem nu in ChatGPT of Claude.'},function(){$('copyPromptStatus').textContent='Kopiëren lukte niet: open "Toon de prompt" en kopieer hem met de hand.'})};
var WHY={competitor_not_attributed:'bron is een concurrent maar wordt niet genoemd',competitor_first_person:'ik-zin op de pagina van een concurrent',quote:'citaat staat niet woordelijk op de pagina',meta:'zin over "de pagina" in plaats van het feit',own_fact:'citaat is niet woordelijk een van je eigen feiten',quote_length:'citaat te lang of te kort',heading_support:'kop niet onderbouwd door de pagina',heading_term:'woord in de kop staat niet op de pagina',heading_short:'kop te kort',term:'woord staat niet op de pagina',necessity:'zin niet onderbouwd door het citaat',quantity:'getal staat niet in het citaat',copied:'zin letterlijk overgenomen',not_a_listed_page:'bron komt niet uit de analyse',no_source:'geen bron',off_point:'gaat over een ander punt',duplicate:'zegt hetzelfde als een ander punt',overclaim:'zegt meer dan de bron',page:'pagina niet leesbaar',short:'te kort',too_few:'te kort',length:'zin te lang'};
function render(box,v){if(!v.success){box.innerHTML='<p class="bad">'+esc(v.error||'Mislukt')+'</p>';return}
 var kept=v.items.filter(function(i){return i.kept}).length,total=v.items.length+(v.missing||[]).length;
 var nof=(v.no_official||[]),nofTxt=nof.length?'<p class="nof"><strong>Geen officiële bron voor punt '+nof.join(', ')+'.</strong> Gemini en je externe AI vonden het op geen enkele officiële pagina. Schrijf '+(nof.length>1?'die punten':'dat punt')+' zelf, uit eigen ervaring en zonder bronlink: dat is precies wat AI-systemen als eigen inzicht waarderen.</p>':'';
 var head=v.ready?'<div class="verdict ok"><strong>Klaar om te publiceren</strong><span>'+kept+' van '+total+' punten goedgekeurd · alle kernpunten erin'+(nof.length?' · zonder officiële bron: '+nof.join(', '):'')+'</span></div>'+nofTxt
  :'<div class="verdict bad"><strong>Nog niet klaar</strong><span>'+kept+' van '+total+' punten goedgekeurd'+((v.core_missing||[]).length?' · kernpunten open: '+v.core_missing.join(', '):' · minder dan 3 punten')+'</span></div>';
 var rows=v.items.map(function(i){return '<tr><td>'+i.id+'</td><td>'+esc(i.heading)+'</td><td>'+(i.kept?'<span class="ok">goedgekeurd</span>':i.covered_by?'<span class="ok">gedekt door punt '+i.covered_by+'</span> <small>zegt hetzelfde, staat één keer in de sectie</small>':'<span class="bad">weggelaten</span> <small>'+esc((i.reasons||[]).map(function(r){return WHY[r]||r}).join(', ')||(!i.source?'geen bron':i.read?'':'pagina niet leesbaar'))+'</small>')+'</td></tr>'}).join('')
  +(v.missing||[]).map(function(id){return '<tr><td>'+id+'</td><td class="muted">Nog niet geschreven</td><td><small class="muted">geen pagina bevestigt dit punt</small></td></tr>'}).join('');
 var details='<details class="more"><summary>Details</summary><table><thead><tr><th>#</th><th>Door</th><th>Bron</th></tr></thead><tbody>'+v.items.map(function(i){return '<tr><td>'+i.id+'</td><td><small>'+esc(i.by||'')+(i.versions>1?' · beste van '+i.versions:'')+'</small></td><td><small>'+esc(i.source)+'</small></td></tr>'}).join('')+'</tbody></table>'
  +'<p><small>'+v.pages_read.length+' pagina\\'s gelezen'+(v.rounds?' · afgekeurde punten automatisch herschreven: '+v.rounds+' ronde'+(v.rounds>1?'s':''):'')+'. Klaar = elk kernpunt goedgekeurd (een punt dat minstens de helft van de AI-systemen noemt) en minstens 3 punten. Per punt gaat de best leesbare goedgekeurde versie op de pagina.</small></p>'
  +(v.markdown?'<label>Sectie tot nu toe</label><pre class="ready">'+esc(v.markdown)+'</pre>':'')+(v.raw?'<details><summary>Ruwe uitvoer van de schrijver</summary><pre>'+esc(v.raw)+'</pre></details>':'')+'</details>';
 box.innerHTML=head+'<table class="result"><thead><tr><th>#</th><th>Kop</th><th>Uitkomst</th></tr></thead><tbody>'+rows+'</tbody></table>'+(kept?'':'<p class="bad">Geen enkel punt kwam door de controle.</p>')+details;
 $('readyNote').innerHTML=nofTxt;ownBox(v);composeReady()}
$('copyReadyMain').onclick=function(){var t=$('readyText').textContent;if(!t)return;navigator.clipboard.writeText(t).then(function(){$('copyReadyMain').textContent='Gekopieerd';setTimeout(function(){$('copyReadyMain').textContent='Kopieer sectie'},1500)})};
// One pool for every writer (owner 2026-12-25): what is approved anywhere stays; only open points are written again.
function addPool(list){saved.pool=saved.pool||[];(list||[]).forEach(function(x){if(x&&x.text&&!saved.pool.some(function(y){return y.text===x.text}))saved.pool.push(x)})}
function done(v,box,other){viewStep=null;lastStep=0;if(v.success){if(Array.isArray(v.keep_pool))saved.pool=v.keep_pool;else addPool(v.added);saved.result=v}save();render($(box),v);$(other).innerHTML='';repairBox(v);barState()}
function poolBody(extra){return Object.assign(base(),{points:state.points,checked:state.checked,pool:saved.pool||[]},extra)}
$('write').onclick=function(){$('writeStatus').textContent='Bezig: pagina\\'s lezen en schrijven…';$('write').disabled=true;busy('barWrite',true);
 post('/write',poolBody({writer:$('writer').value})).then(function(v){busy('barWrite',false);$('write').disabled=false;$('writeStatus').textContent='';saved.written=v;saved.checked=null;done(v,'writeResult','checkResult')})};
$('check').onclick=function(){$('checkStatus').textContent='Bezig: genoemde pagina\\'s lezen en controleren…';busy('barCheck',true);
 post('/check',poolBody({text:$('external').value,by:'Extern'})).then(function(v){busy('barCheck',false);$('checkStatus').textContent='';saved.checked=v;saved.written=null;done(v,'checkResult','writeResult')})};
// Every open point (rejected or not written, by anyone) to the external AI (owner 2026-12-25: "afgekeurde punten van allemaal").
function repairBox(v){var b=$('repairBox'),on=!!(v&&v.success&&v.repair_prompt);$('barRepair').hidden=!on;$('barCopyRepair').hidden=!on;if(!on){b.hidden=true;return}b.hidden=false;$('repairPrompt').textContent=v.repair_prompt;if(window.barState)barState();
 var n=(saved.pool||[]).filter(function(x){return /herstel/.test(x.by)}).length;$('repairCount').textContent=n?'Herstelronde '+(n+1)+'.':''}
$('copyRepair').onclick=function(){navigator.clipboard.writeText($('repairPrompt').textContent).then(function(){$('copyRepair').textContent='Gekopieerd';setTimeout(function(){$('copyRepair').textContent='Kopieer herstelprompt'},1500)})};
$('checkRepair').onclick=function(){var t=$('repairText').value.trim();if(!t)return;var n=(saved.pool||[]).filter(function(x){return /^Extern herstel/.test(x.by)}).length+1;$('checkStatus').textContent='Bezig: herstel controleren…';busy('barRepair',true);
 post('/check',poolBody({text:t,by:'Extern herstel '+n})).then(function(v){busy('barRepair',false);$('checkStatus').textContent='';
  // A pasted answer stays until it is checked (owner 2026-12-27: "onthouden text"): only a checked answer leaves the box.
  if(v&&v.success)$('repairText').value='';saved.checked=v;saved.written=null;done(v,'checkResult','writeResult')})};
// A sticky bar at the bottom: write, check and repair without scrolling (owner 2026-12-25).
$('barWrite').onclick=function(){finishMsg='';$('write').click()};
// Tabs and one next step (owner 2026-12-25: "zaken onder tabs zetten, alleen laten zien wat ik echt moet doen …
// sticky … het knipperen duidelijker"). The question and the five AI systems are always shown; Analyse, Schrijven,
// Herstellen and Klaar are tabs; the bar shows only the buttons of the current step and the next one pulses.
var busyId=null,copiedRepair=false,viewStep=null,lastStep=0;
var GUIDE=[
 ['q','Vul de vraag in die je lezer in Google typt. Heb je alleen je H1? Vul die in en klik "Maak er een vraag van".'],
 ['systems','Klik "Alles ophalen", of kopieer de prompt en plak de antwoorden van minstens 2 AI-systemen in de vakken.'],
 ['analyse','Klik "Analyseer antwoorden".'],
 ['extHead','Klik "Kopieer prompt", plak hem in ChatGPT of Claude (zoeken aan), plak het antwoord in stap 4 en klik "Controleer". Of klik "Maak af" voor Gemini.'],
 ['repairBox','Nog niet klaar. Klik "Schrijf open punten (Gemini)", of kopieer de herstelprompt naar je externe AI.'],
 ['readyText','Klaar. Klik "Kopieer sectie" en plak de sectie op je pagina.']];
function guideStep(){var r=saved.result,ans=systems.filter(function(x){var t=$('a_'+x.id);return t&&t.value.trim().length>20}).length;
 if($('q').value.trim().length<8)return 1;if(!saved.analysis&&ans<2)return 2;if(!saved.analysis)return 3;
 if(!(r&&r.success))return 4;return r.ready?6:5}
function showPanel(k){document.querySelectorAll('.panel').forEach(function(p){p.classList.toggle('show',Number(p.dataset.step)===k)})}
function guide(){var n=guideStep();if(n!==lastStep){viewStep=null;lastStep=n}
 var view=viewStep||Math.max(3,n);if(view>n&&!(view===6&&n===6))view=Math.max(3,n);showPanel(view);
 document.querySelectorAll('#guide li').forEach(function(li,i){var k=i+1;li.classList.toggle('done',k<n);li.classList.toggle('current',k===n);li.classList.toggle('active',k===view&&k>=3);li.classList.toggle('locked',k>n)});
 var extra=n===5&&saved.result&&(saved.result.core_missing||[]).length?' Kernpunten open: '+saved.result.core_missing.join(', ')+'.':'';
 var msg=finishMsg||GUIDE[n-1][1]+extra;if(n===5&&copiedRepair)msg='Plak de herstelprompt in je externe AI, plak het antwoord in "Antwoord op de herstelprompt" en klik "Controleer herstel".';
 var r=saved.result,chip='';
 // The verdict stays in view (owner 2026-12-25: "sticky klaar niet klaar?").
 if(r&&r.success){var k=r.items.filter(function(i){return i.kept}).length,t=r.items.length+(r.missing||[]).length;
  var mo=typeof meOpen==='function'?meOpen():[],ok=r.ready&&!mo.length;if(n===6&&mo.length)msg='Vink bij elk punt in de ik-vorm aan of je het echt zo doet; pas dan is de sectie klaar.';
  chip='<span id="barVerdict" class="chip '+(ok?'ok':'bad')+'">'+(ok?'Klaar':'Nog niet klaar')+' · '+k+' van '+t+(mo.length?' · ik-vorm niet bevestigd: '+mo.join(', '):'')+((r.core_missing||[]).length?' · kernpunt'+(r.core_missing.length>1?'en':'')+' open: '+r.core_missing.join(', '):'')+((r.no_official||[]).length?' · zelf schrijven: '+r.no_official.join(', '):'')+'</span> '}
 $('barGuide').innerHTML=chip+'<strong>Stap '+n+' van 6</strong> · '+esc(msg);$('barGo').dataset.go=GUIDE[n-1][0];
 var reply=!!$('repairText').value.trim(),ext=!!$('external').value.trim(),pool=(saved.pool||[]).length;
 var show={barCopyPrompt:n===4&&!ext&&!!$('prompt').textContent,barAnalyse:n===3,barFinish:n===4||n===5,barWrite:n===4||n===5,barCheck:n===4&&ext,barCopyRepair:n===5,barRepair:n===5&&(copiedRepair||reply),barCopyReady:n===6};
 Object.keys(show).forEach(function(id){$(id).hidden=!show[id]});
 if(!busyId){$('barWrite').textContent=pool?'Schrijf open punten (Gemini)':'Schrijf automatisch';$('barCheck').textContent='Controleer';$('barRepair').textContent='Controleer herstel'}
 $('write').textContent=pool?'Schrijf open punten':'Schrijf automatisch';
 var next=busyId?null:n===3?'barAnalyse':n===4?(ext?'barCheck':$('prompt').textContent?'barCopyPrompt':'barFinish'):n===5?((copiedRepair||reply)?'barRepair':'barFinish'):n===6?'barCopyReady':'barGo';
 ['barGo','barCopyPrompt','barAnalyse','barFinish','barWrite','barCheck','barCopyRepair','barRepair','barCopyReady'].forEach(function(id){$(id).classList.toggle('next',id===next);$(id).classList.toggle('busy',id===busyId)});
 $('repairText').classList.toggle('next',n===5&&copiedRepair&&!reply)}
function barState(){guide()}
function busy(id,on){busyId=on?id:null;if(on)$(id).textContent='Bezig…';['barAnalyse','barFinish','barWrite','barCheck','barRepair'].forEach(function(x){$(x).disabled=!!busyId});if(!on)$('barFinish').textContent='Maak af';guide()}
function goTo(id){var el=$(id);if(!el)return;var p=el.closest('.panel');if(p){viewStep=Number(p.dataset.step);guide()}
 el.scrollIntoView({behavior:'smooth',block:'center'});if(/^(INPUT|TEXTAREA)$/.test(el.tagName))el.focus({preventScroll:true})}
$('barGo').onclick=function(){goTo(this.dataset.go)};
document.querySelectorAll('#guide li').forEach(function(li,i){li.onclick=function(){var k=i+1,n=guideStep();if(k>n)return;
 if(k<=2){goTo(k===1?'q':'systems');return}viewStep=k;guide();$('guide').scrollIntoView({block:'start'})}});
$('barAnalyse').onclick=function(){$('analyse').click()};
$('barWrite').onclick=function(){$('write').click()};
$('barCopyPrompt').onclick=function(){$('copyPrompt').click();viewStep=4;guide();goTo('external')};
$('barCopyRepair').onclick=function(){navigator.clipboard.writeText($('repairPrompt').textContent).then(function(){copiedRepair=true;guide();goTo('repairText')})};
$('copyRepair').addEventListener('click',function(){copiedRepair=true;guide()});
$('barCopyReady').onclick=function(){$('copyReadyMain').click()};
$('barCheck').onclick=function(){$('check').click()};
$('barRepair').onclick=function(){if(!$('repairText').value.trim()){goTo('repairText');$('barGuide').innerHTML='<strong>Stap 5 van 6</strong> · Plak eerst het antwoord van je externe AI in "Antwoord op de herstelprompt".';return}copiedRepair=false;$('checkRepair').click()};
document.addEventListener('input',guide);document.addEventListener('change',guide);
setTimeout(guide,0);
// Own-experience items for points without an official source, in the section at their place (owner 2026-12-25).
// All points without a source (owner 2026-12-26): straight to own practice, every point, no external round.
document.addEventListener('click',function(e){if(!e.target.closest('#ownAll'))return;var q=base().question;
 saved.result={success:true,ready:true,own_only:true,items:[],missing:[],blocks:[],core_missing:[],head:'## '+q,no_official:(state.points||[]).map(function(p){return p.id})};
 saved.own={};ownAsked=false;save();ownBox(saved.result);composeReady();guide()});
// First person is a claim about the owner (owner 2026-12-27): it goes on the page only after "Dit doe ik echt".
var ME=/(^|[^\\wÀ-ÿ])(I|I'm|I've|my|me|ik|mijn|mij|yo|mis?|reviso|compruebo|analizo|uso|utilizo|mido|trabajo|hago|ofrezco)(?=[^\\wÀ-ÿ]|$)/i;
function meText(md){return String(md||'').replace(/\\n\\s*(Source|Bron|Fuente):[^\\n]*/g,'').replace(/\\*\\*/g,'')}
function meIds(r){return (r&&r.blocks||[]).filter(function(b){return ME.test(meText(b.md).replace(/^\\d+\\.\\s*/,''))}).map(function(b){return b.id})}
function meBox(){var r=saved.result,ids=meIds(r);saved.me=saved.me||{};$('meBox').hidden=!ids.length;
 $('meItems').innerHTML=ids.map(function(id){var b=(r.blocks||[]).find(function(x){return x.id===id})||{};return '<label class="me"><input type="checkbox" class="meOk" data-id="'+id+'"'+(saved.me[id]?' checked':'')+'> <strong>Dit doe ik echt</strong> · <small>'+esc(meText(b.md).replace(/^\\d+\\.\\s*/,'').slice(0,240))+'</small></label>'}).join('')}
function meOpen(){var r=saved.result;return meIds(r).filter(function(id){return !(saved.me||{})[id]})}
document.addEventListener('change',function(e){var c=e.target.closest('input.meOk');if(!c)return;saved.me=saved.me||{};saved.me[Number(c.dataset.id)]=c.checked;save();composeReady()});
function composeReady(){var r=saved.result;if(!r||!r.success){$('readyText').textContent='';$('meBox').hidden=true;return}
 if(!$('meItems').querySelector('.meOk')||$('meItems').querySelectorAll('.meOk').length!==meIds(r).length)meBox();var open=meOpen();
 var own=(r.no_official||[]).map(function(id){var o=(saved.own||{})[id];return o&&o.text?{id:id,md:'1. **'+o.heading+'**\\n   '+o.text}:null}).filter(Boolean);
 var all=(r.blocks||[]).filter(function(b){return open.indexOf(b.id)<0}).map(function(b){return {id:b.id,md:String(b.md||'').trim()}}).concat(own).sort(function(a,b){return a.id-b.id});
 var body=all.map(function(b,i){return b.md.replace(/^\\d+\\./,(i+1)+'.')}).join('\\n');
 var head=String(r.head||'').trim();if(saved.headQ)head=/^##[^\\n]*/.test(head)?head.replace(/^##[^\\n]*/,'## '+saved.headQ):'## '+saved.headQ+(head?'\\n'+head:'');
 $('readyText').textContent=open.length&&!body?'':[head,body].filter(Boolean).join('\\n\\n')||(r.markdown||'');
 $('meNote')&&($('meNote').innerHTML=open.length?'<p class="nof"><strong>Nog niet klaar: '+open.length+' punt'+(open.length>1?'en':'')+' in de ik-vorm niet bevestigd</strong> ('+open.join(', ')+'). Die staan niet in de sectie tot je ze aanvinkt.</p>':'');if(typeof barState==='function')barState()}
function ownBox(v){var ids=(v&&v.success&&v.no_official)||[];$('readyIntro').textContent=v&&v.own_only?'Geen enkel punt heeft een officiële bron. Pas het voorstel aan op wat je echt doet, en kopieer daarna de sectie.':'Alle kernpunten zijn goedgekeurd. Kopieer de sectie en plak die op je pagina. Meet na publicatie opnieuw met dezelfde vraag.';$('ownBox').hidden=!ids.length;if(!ids.length)return;saved.own=saved.own||{};
 $('ownItems').innerHTML=ids.map(function(id){var o=saved.own[id]||{heading:'',text:''},p=(state.points||[]).find(function(x){return x.id===id})||{};
  return '<div class="card own" data-id="'+id+'"><small class="muted">Punt '+id+': '+esc(p.point||'')+'</small><label>Kop</label><input class="ownHead" value="'+esc(o.heading)+'"><label>Tekst</label><textarea class="ownText">'+esc(o.text)+'</textarea></div>'}).join('');
 if(ids.some(function(id){return !(saved.own[id]&&saved.own[id].text)})&&!ownAsked){ownAsked=true;$('ownSuggest').click()}}
var ownAsked=false;
$('ownItems').addEventListener('input',function(e){var c=e.target.closest('.own');if(!c)return;var id=Number(c.dataset.id);saved.own=saved.own||{};
 saved.own[id]={heading:c.querySelector('.ownHead').value.trim(),text:c.querySelector('.ownText').value.trim()};save();composeReady()});
$('ownSuggest').onclick=function(){var r=saved.result;if(!r||!(r.no_official||[]).length)return;$('ownStatus').textContent='Bezig: voorstel schrijven…';
 post('/own',Object.assign(base(),{points:state.points,ids:r.no_official})).then(function(v){$('ownStatus').textContent=v.success?'':(v.error||'Mislukt');if(!v.success)return;
  saved.own=saved.own||{};(v.items||[]).forEach(function(x){saved.own[x.id]={heading:x.heading,text:x.text}});save();ownBox(saved.result);composeReady()})};
// One button (owner 2026-12-25: "het duurt lang het voor elkaar te krijgen"): write, repair rounds, duplicates merged,
// until Klaar or three rounds; the progress stays in the bar.
var finishMsg='';
$('barFinish').onclick=function(){if(busyId||!saved.analysis)return;var round=0;busy('barFinish',true);
 function step(){round++;finishMsg='Maak af · ronde '+round+' van 3: schrijven en controleren…';guide();
  post('/write',poolBody({writer:$('writer').value})).then(function(v){saved.written=v;saved.checked=null;done(v,'writeResult','checkResult');
   var r=saved.result||{},k=(r.items||[]).filter(function(i){return i.kept||i.covered_by}).length,t=(r.items||[]).length+((r.missing||[]).length);
   if(v.success&&!r.ready&&round<3&&(r.core_missing||[]).length){finishMsg='Maak af · ronde '+round+': '+k+' van '+t+' goedgekeurd, verder…';guide();return step()}
   busy('barFinish',false);
   finishMsg=!v.success?'Maak af gestopt: '+(v.error||'mislukt'):r.ready?'Maak af klaar na '+round+' ronde'+(round>1?'s':'')+': Klaar, '+k+' van '+t+'.':'Maak af klaar na '+round+' ronde'+(round>1?'s':'')+': '+k+' van '+t+'. Nog open: '+(r.core_missing||[]).join(', ')+' (probeer de herstelprompt in een externe AI).';
   guide()})}
 step()};
$('voice').addEventListener('change',function(){if(!state.points||!state.points.length)return;post('/prompt',Object.assign(base(),{points:state.points,checked:state.checked})).then(function(v){if(v.success)$('prompt').textContent=v.prompt})});
</script></main></body></html>`;
}

module.exports = { registerAiWriterLab, page, COUNTRIES };
