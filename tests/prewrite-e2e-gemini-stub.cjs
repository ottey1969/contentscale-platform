'use strict';
// TEST ONLY — loaded with --require after tests/staging-boot-no-egress.cjs in the Pre-Write staging e2e. Outside network
// stays denied. Calls to the Gemini API and to Serper are answered locally with fixed TEST replies (example.org results),
// and every Gemini request body is written to PREWRITE_E2E_CAPTURE, so the test can read the prompt the Brief generator
// really sent. No real AI answer or search result is claimed.
const fs = require('node:fs');
const denied = globalThis.fetch;
const capture = process.env.PREWRITE_E2E_CAPTURE || '';
// A complete TEST Brief, so the generation passes the quality gate and is saved like a real one. Every value says TEST.
const H2 = ['TEST What it means', 'TEST How it works', 'TEST Costs', 'TEST Risks', 'TEST Next steps'];
const TEST_BRIEF = { test_stub: 'TEST reply from the e2e Gemini stub; not a real model answer',
  meta_package: { seo_title: 'TEST title', meta_description: 'TEST description' }, opening_passage: { direct_answer: 'TEST direct answer' },
  definitive_outline: H2.map(h => ({ h2: h, purpose: 'TEST purpose', cover: ['TEST'] })), recommended_structure: { must_have_h2s: H2 },
  ai_answer: { direct_answer: 'TEST', key_takeaways: ['TEST a', 'TEST b', 'TEST c'] }, quick_facts: [1, 2, 3].map(i => ({ label: 'TEST ' + i, value: 'TEST value' })),
  entity_strategy: { primary: ['TEST e1', 'TEST e2'], relationships: [{ subject: 'TEST s', relation: 'TEST r', object: 'TEST o' }, { subject: 'TEST s2', relation: 'TEST r2', object: 'TEST o2' }] },
  evidence: { trust_signals: ['TEST t1', 'TEST t2'], experience_to_include: 'TEST x', official_sources: ['https://example.org/a', 'https://example.org/b', 'TEST AI-only lead — https://example.com/ai-only-lead?utm_source=chatgpt.com'] },
  balance: { limitations: ['TEST limitation'] }, use_cases: [1, 2].map(i => ({ audience: 'TEST audience ' + i, scenario: 'TEST scenario', benefit: 'TEST benefit' })),
  // Owner 2026-12-18: why each H2 and opportunity beats the results; the passage is invented, so the server must drop it.
  conclusion: { recap: 'TEST recap', recommendation: 'TEST recommendation' }, action_plan: [1, 2, 3].map(i => ({ step: i, action: 'TEST action ' + i })) };
const livePage = require('../src/growth-public-html-reader.cjs');
const fetchPublic = livePage.fetchPublicGrowthHtml;
livePage.fetchPublicGrowthHtml = async (url, options) => {
  if (url === 'https://test-free-prewrite.example/' || url === 'https://test-free-prewrite.example/sitemap.xml') {
    const html = url.endsWith('.xml') ? '<urlset><url><loc>https://test-free-prewrite.example/previous-topic/</loc></url></urlset>'
      : '<main><h1>TEST publication website</h1><a href="/previous-topic/">Previous topic</a></main>';
    return { html, status: 200, final_url: url, retrieved_at: new Date().toISOString(), redirect_chain: [] };
  }
  // Owner 2026-12-18: the site's robots.txt blocks one AI search bot; the brief must name it.
  if (url === 'https://test-free-prewrite.example/robots.txt') return { html: 'User-agent: PerplexityBot\nDisallow: /\n', status: 200, final_url: url, retrieved_at: new Date().toISOString(), redirect_chain: [] };
  return fetchPublic(url, options);
};
// The separate evidence call (owner 2026-12-18): passages that no ranking page or AI answer contains.
const TEST_EVIDENCE = {
  section_basis: [{ h2: H2[0], kind: 'observed', why: 'TEST why this section', sources: [{ rank: 1, excerpt: 'TEST passage that no ranking page contains anywhere.' }] }],
  opportunities: [{ saw: 'TEST seen', add: 'TEST added', why: 'TEST reason', h2: H2[1], kind: 'confirmed', sources: [{ rank: 1, excerpt: 'TEST passage that no ranking page contains anywhere.' }] }],
  ai_answer_merge: { points: [{ point: 'TEST point', h2: H2[0], sources: [{ engine: 'claude', excerpt: 'TEST passage that no AI answer contains anywhere.' }] }], merged_text: 'TEST merged text', place: H2[0] },
};
globalThis.fetch = async function (url, init) {
  const u = String(url && url.url || url || '');
  if (/generativelanguage\.googleapis\.com\/v1beta\/models\/[^/]+:generateContent/.test(u)) {
    if (capture) fs.appendFileSync(capture, JSON.stringify({ url: u.replace(/key=[^&]+/, 'key=TEST'), body: init && init.body ? String(init.body) : '' }) + '\n');
    // The small "answer the People Also Ask questions" call: answer exactly the questions it was given (TEST text).
    const prompt = (() => { try { return JSON.parse(String(init && init.body || '{}')).contents[0].parts[0].text; } catch (e) { return ''; } })();
    const paa = /Answer each People Also Ask question/.test(prompt) ? (() => { try { return JSON.parse(prompt.split('QUESTIONS:\n')[1].split('\n\nBRIEF CONTEXT')[0]); } catch (e) { return []; } })() : null;
    const text = /Return the evidence for this content brief/.test(prompt) ? JSON.stringify(TEST_EVIDENCE) : paa ? JSON.stringify({ paa_questions: paa.map(({id,q}) => ({ id, support: TEST_BRIEF.opening_passage.direct_answer, a: 'TEST answer from the Brief for: ' + q })) }) : JSON.stringify(TEST_BRIEF);
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1, totalTokenCount: 2 } }), { status: 200, headers: { 'content-type': 'application/json' } });
  }
  if (/^https:\/\/google\.serper\.dev\/search/.test(u)) {
    const organic = [1, 2, 3, 4, 5].map(i => ({ position: i, link: 'https://example.org/test-result-' + i, title: 'TEST result ' + i, snippet: 'TEST snippet ' + i + ' from the e2e Serper stub.' }));
    // A query with "TEST paa" gets two People Also Ask questions (the Brief stub has no answers for them).
    const q = (() => { try { return String(JSON.parse(String(init && init.body || '{}')).q || ''); } catch (e) { return ''; } })();
    const peopleAlsoAsk = /TEST paa/i.test(q) ? [{ question: 'TEST what is a paa question?' }, { question: 'TEST how is it answered?' }] : [];
    return new Response(JSON.stringify({ organic, peopleAlsoAsk }), { status: 200, headers: { 'content-type': 'application/json' } });
  }
  return denied(url, init);
};
