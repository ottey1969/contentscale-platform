'use strict';
// Owner 2026-12-29: the free Pre-Write end to end for "How do I get my website cited in AI answers?" (contentscale.site)
// linked primesolutionmedia.com and pushrank.io in the ready list section, proposed "…: The Ultimate Guide" and then called
// it hollow, repeated a sentence in the direct answer, matched 0 of 5 top-10 rows to a plan that covered them, let a
// student's question block the brief and showed "Attempt 1, sentence 2 – unmatched name, term or number" to a customer.
const test = require('node:test'), assert = require('node:assert/strict');
const view = require('../src/prewrite-writer-view.cjs'), merge = require('../src/prewrite-ai-merge.cjs');
const PLAIN = require('../src/prewrite-plain-language.cjs'), R = require('../src/prewrite-recovery.cjs');
const fp = require('../src/free-prewrite.cjs');

const GOOGLE = 'https://developers.google.com/search/docs/appearance/ai-features';
const o = (engine, a, urls) => ({ engine, checked: true, validation_status: 'valid', answer_excerpt: a, source_urls: urls || [] });
function brief(extra = {}) {
  const b = { language: 'en', keyword: 'how do i get my website cited in ai answers', definitive_outline: [{ h2: 'Technical foundations', purpose: 'x', cover: ['robots'] }], ...extra };
  b.ai_answer_merge = merge.resolve({ points: [{ point: 'Allow the search crawlers in robots.txt', h2: 'Technical foundations', sources: [{ engine: 'perplexity', excerpt: 'Allow the search crawlers in robots.txt' }] }] },
    [o('perplexity', 'Allow the search crawlers in robots.txt so AI can read the page.', [GOOGLE, 'https://pushrank.io/blog/geo', 'https://www.reddit.com/r/seo/1', 'https://x.example/guide.pdf', 'https://neutral.example/a'])], b.definitive_outline);
  return b;
}
const hosts = b => view.build(b, { language: 'en' }).ai.points[0].links.map(l => l.host);

test('links: competitors per business from the brief, forums and documents never, strict when the classification failed', () => {
  assert.deepEqual(hosts(brief()), ['developers.google.com', 'pushrank.io', 'neutral.example'], 'a brief without a classification (saved before 2026-12-29): only forums and documents out');
  assert.deepEqual(hosts(brief({ link_rivals: { ok: true, competitors: ['pushrank.io'] } })), ['developers.google.com', 'neutral.example'], 'pushrank.io sells what ContentScale sells');
  assert.deepEqual(hosts(brief({ link_rivals: { ok: false, competitors: [] } })), ['developers.google.com'], 'classification failed: only official sites');
});

test('title: a tail of only hollow words goes; real words stay', () => {
  assert.equal(PLAIN.plainTitle('Get Your Website Cited in AI Answers: The Ultimate Guide', 'en'), 'Get Your Website Cited in AI Answers');
  assert.equal(PLAIN.plainTitle('SEO voor dakdekkers | De ultieme gids', 'nl'), 'SEO voor dakdekkers');
  assert.equal(PLAIN.plainTitle('Consultor GEO: guía completa y precios', 'es'), 'Consultor GEO: guía completa y precios', '"precios" is a real word');
  assert.equal(PLAIN.plainTitle('Ultimate Guide', 'en'), 'Ultimate Guide', 'nothing left after it: the check still marks it');
  const v = view.build({ ...brief(), meta_package: { seo_title: 'Get Your Website Cited in AI Answers: The Ultimate Guide', meta_description: 'd', h1: 'h' } }, { language: 'en' });
  assert.equal(v.meta.title, 'Get Your Website Cited in AI Answers');
});

test('direct answer: a repeated sentence and a filler reason go', () => {
  const b = { ...brief(), opening_passage: { direct_answer: 'To get your website cited in AI answers, make it technically accessible. Build off-page authority through mentions on trusted third-party platforms. Consider building off-page authority by getting mentioned on trusted third-party platforms, as AI assistants lean on what is published elsewhere.' },
    answer_basis: { kind: 'synthesis', addition: 'Mentions on trusted platforms.', why: 'This suggestion helps by emphasizing the importance of external validation for AI citation.', sources: [] } };
  const v = view.build(b, { language: 'en' });
  assert.equal(v.answer.text, 'To get your website cited in AI answers, make it technically accessible. Build off-page authority through mentions on trusted third-party platforms.');
  assert.equal(v.answer.basis.why, ''); assert.doesNotMatch(view.text(v), /This suggestion helps/);
  assert.equal(PLAIN.fillerWhy('Turns separate sights into a plan.'), false);
});

test('top 10 and our plan: topics, not words that describe the page; an unrelated page stays out', () => {
  const plan = [{ h2: 'Content structure for AI', write: 'Explain how to structure content so AI can extract passages.', cover: ['Answer-first format', 'Headings phrased as questions'] },
    { h2: 'Evidence and original research', write: 'Verifiable data and unique insights for AI citation.', cover: ['Statistics', 'Citing named sources'] },
    { h2: 'Measuring AI visibility', write: 'Methods for monitoring AI citation performance.', cover: ['Monitoring AI crawler logs'] }];
  assert.ok(view.coverIn('A comprehensive guide covering how citations work, levers for AI citation, making pages worth citing, content structure, and monitoring. It also addresses common FAQs about AI citation.', plan, true));
  assert.equal(view.coverIn('Explains roof shingle colours, gutter cleaning schedules and chimney flashing repair costs.', plan, true), '');
});

test('questions: citing AI output is another question; the page question in other words is answered by the opening', () => {
  const q = R.classifyQuestions(['How to get cited in AI answers?', 'How to cite an AI generated answer?', 'How do you cite ChatGPT in APA?'], 'How do I get my website cited in AI answers?', {});
  assert.deepEqual(q.optional, ['How to cite an AI generated answer?', 'How do you cite ChatGPT in APA?']);
  assert.deepEqual(R.classifyQuestions(['How to cite an AI generated answer?'], 'How do I cite ChatGPT in an essay?', {}).required, ['How to cite an AI generated answer?'], 'on a page about citing AI it is the question');
  const src = require('fs').readFileSync(require.resolve('../src/index.js'), 'utf8');
  assert.match(src, /const _byOpening=q=>/); assert.match(src, /!_byOpening\(q\)\);/);
});

test('reasons: a customer reads one plain reason per point; the owner keeps the check details', () => {
  const b = brief({ list_section: { items: [], checked: { missing: [1], gaps: { 1: 'validation' }, failures: [{ point: 1, attempt: 1, sentence: 2, rule: 'term' }] } } });
  const owner = view.build(b, { language: 'en' }).ai.style.join(' | '), customer = view.build(b, { language: 'en', technical: false }).ai.style.join(' | ');
  assert.match(owner, /Attempt 1, sentence 2 – unmatched name, term or number/);
  assert.doesNotMatch(customer, /Attempt|unmatched|sentence 2/);
  assert.match(customer, /Allow the search crawlers in robots\.txt \(the source pages do not confirm this word for word yet; write it yourself or leave it out\)/);
  assert.match(require('fs').readFileSync(require.resolve('../src/free-prewrite.cjs'), 'utf8'), /technical: ownerSessionValid\(req\)/);
});

test('Claude is fetched automatically when its field is empty; a pasted answer and PREWRITE_FREE_CLAUDE=0 win', async () => {
  const calls = [];
  const fetchAiAnswer = async (engine, question) => { calls.push(engine); return { status: 'SUCCESS', text: engine + ' answer to ' + question, provider: engine === 'claude' ? 'Claude with web search' : engine }; };
  const env = { ANTHROPIC_API_KEY: 'a', PERPLEXITY_API_KEY: 'p', GEMINI_API_KEY: 'g' };
  const out = await fp.withAutomaticAnswers({ ai_question: 'How do I get my website cited in AI answers?' }, { keyword: 'k', region: 'us', language: 'en', env, fetchAiAnswer });
  assert.deepEqual(calls.sort(), ['claude', 'google_aio', 'perplexity']);
  assert.match(out.claude, /^claude answer to How do I get/); assert.equal(out.automatic.claude, 'Claude with web search');
  calls.length = 0; const kept = await fp.withAutomaticAnswers({ ai_question: 'q', claude: 'pasted' }, { keyword: 'k', region: 'us', language: 'en', env, fetchAiAnswer });
  assert.equal(kept.claude, 'pasted'); assert.ok(!calls.includes('claude'));
  calls.length = 0; await fp.withAutomaticAnswers({ ai_question: 'q' }, { keyword: 'k', region: 'us', language: 'en', env: { ...env, PREWRITE_FREE_CLAUDE: '0' }, fetchAiAnswer });
  assert.ok(!calls.includes('claude'));
});

test('a status label is separated by a space on the page', () => {
  assert.match(require('fs').readFileSync(require.resolve('../public/free-prewrite.js'), 'utf8'), /parent\.append\(' '\); addText\(parent, 'span', t\.status\[status\]\)/);
});

test('the brief classifies its cited sites once, with the website as the business', () => {
  const src = require('fs').readFileSync(require.resolve('../src/index.js'), 'utf8');
  const at = src.indexOf("_lr.classifyPrompt({question:keyword,business:_lrBusiness.slice(0,600),hosts:_lrHosts,language})");
  assert.ok(at > 0 && at < src.indexOf("let _lsStage='points';"), 'before the list section is written');
  assert.match(src, /brief\.link_rivals=\{ok:_lrOut\.ok,competitors:_lrOut\.competitors,checked:_lrHosts\.length\}/);
  assert.match(src, /else brief\.link_rivals=\{ok:false,competitors:\[\],checked:_lrHosts\.length\}/, 'a failed call is strict, not open');
});

// Owner 2026-12-29: "wil ik een site starten moet dat goed kunnen schrijven zonder een website te geven".
test('without a website the brief still classifies, as a new site on the topic', () => {
  const src = require('fs').readFileSync(require.resolve('../src/index.js'), 'utf8');
  assert.match(src, /if\(geminiKey&&!_pwbSkipForBudget\('link_rivals'\)\)\{/, 'no website needed');
  assert.match(src, /:_lr\.NEW_SITE_BUSINESS;/);
  assert.match(require('../src/ai-writer-lab.cjs').NEW_SITE_BUSINESS, /Every site that sells a product or service on this topic competes with it \(practitioners, agencies, coaches, training companies/);
});
