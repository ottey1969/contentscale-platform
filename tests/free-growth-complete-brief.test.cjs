'use strict';
// Free Growth gives one complete brief, made like the Free Pre-Write brief (owner 2026-12-16: "een pagina met alles erin,
// welke competitors, betere ai recommendations", "met nadruk op ai en citation gaps", "de recommendations voor de graaf
// contentscore die automatisch moeten worden meegenomen"). Case: contentscale.site for "content scaling".
const test = require('node:test'), assert = require('node:assert/strict');
const cb = require('../src/growth-free/complete-brief.cjs');

const priorities = { items: [
  { kind: 'TOPIC', title: 'How do you use a content calendar to plan and manage scaled content?', where: 'After your section “What is content at scale?”', instruction: 'Add a section…', signals: { passed_evidence_check: true } },
  { kind: 'TOPIC', title: 'Automate Your Publishing Schedule', where: 'After your section “The AI Citations Tracker”', instruction: 'Extend…', signals: { passed_evidence_check: false } },
  { kind: 'PAGE_ELEMENT', title: 'Structured data: BreadcrumbList', where: 'On the page', instruction: 'Add…', signals: {} },
  { kind: 'PAGE_ELEMENT', title: 'Structured data: ReadAction', where: 'On the page', instruction: 'Add…', signals: {} },
  { kind: 'PAGE_ELEMENT', title: 'Structured data: EntryPoint', where: 'On the page', instruction: 'Add…', signals: {} },
  { kind: 'PAGE_ELEMENT', title: 'Structured data: FAQPage', where: 'On the page', instruction: 'Add…', signals: {} }
], keep: [{ heading: 'What is content at scale?' }] };
const scan = { score: 71, scanned_at: '2026-12-16T03:00:00Z', recommendations: [{ title: 'Add a direct answer under the H1', priority: 'high', action: 'Answer the question in 40–60 words.' }] };

test('only checked topics are advice; one-page observations stay observations', () => {
  const ctx = cb.growthContext({ url: 'https://contentscale.site/', customerQuestion: 'What is content at scale?', priorities, scan });
  assert.deepEqual(ctx.verified_topics.map(t => t.title), ['How do you use a content calendar to plan and manage scaled content?']);
  assert.deepEqual(ctx.unconfirmed_topics, ['Automate Your Publishing Schedule']);
});

test('a homepage gets no breadcrumb or site-search markup advice; other markup stays', () => {
  const home = cb.growthContext({ url: 'https://contentscale.site/', priorities, scan });
  assert.deepEqual(home.page_elements.map(e => e.title), ['Structured data: FAQPage']);
  const inner = cb.growthContext({ url: 'https://contentscale.site/blog/content-at-scale/', priorities, scan });
  assert.equal(inner.page_elements.length, 4);
});

test('the GRAAF ContentScore findings go into the brief automatically', () => {
  const ctx = cb.growthContext({ url: 'https://contentscale.site/', priorities, scan });
  assert.equal(ctx.graaf.score, 71);
  assert.equal(ctx.graaf.recommendations[0].title, 'Add a direct answer under the H1');
  const prompt = cb.promptBlock(ctx);
  assert.match(prompt, /GRAAF ContentScore of this page \(71\/100\)/);
  assert.match(prompt, /Add a direct answer under the H1 — Answer the question in 40–60 words\./);
  assert.match(prompt, /EXPAND_EXISTING_PAGE/);
  assert.match(prompt, /https:\/\/contentscale\.site\//);
  assert.match(prompt, /AI citation gaps first/);
  assert.match(prompt, /growth_audience_check/);
  const brief = cb.applyTarget({ content_decision: { recommended_treatment: 'EXPAND_EXISTING_PAGE', closest_existing_url: 'https://contentscale.site/' } }, ctx);
  assert.equal(brief.growth_context.graaf.recommendations.length, 1);
});

test('the brief is always for the Growth page, never a new page', () => {
  const ctx = cb.growthContext({ url: 'https://contentscale.site/', priorities, scan });
  const brief = cb.applyTarget({ content_decision: { recommended_treatment: 'CREATE_NEW_PAGE', closest_existing_url: 'none' }, meta_package: { url_slug: 'content-scaling' }, hub_spoke_plan: {} }, ctx);
  assert.equal(brief.content_decision.recommended_treatment, 'EXPAND_EXISTING_PAGE');
  assert.equal(brief.content_decision.closest_existing_url, 'https://contentscale.site/');
  assert.equal(brief.meta_package.url_slug, '/');
  assert.equal(brief.hub_spoke_plan, undefined);
  const optimize = cb.applyTarget({ content_decision: { recommended_treatment: 'OPTIMIZE_EXISTING_PAGE', closest_existing_url: 'https://contentscale.site/' } }, ctx);
  assert.equal(optimize.content_decision.recommended_treatment, 'OPTIMIZE_EXISTING_PAGE');
});

test('another audience in Google is said, with better searches', () => {
  const ctx = cb.growthContext({ url: 'https://contentscale.site/', priorities, scan });
  const brief = cb.applyTarget({ content_decision: {}, growth_audience_check: { same_audience: false, page_audience: 'Businesses that buy SEO content',
    ranking_audience: 'Social media creators', why: 'Two of three ranking pages sell creator tools.',
    better_queries: ['content at scale for SEO', 'content at scale for SEO', 'scale SEO content without losing quality', 'x', 'AI content at scale agency', 'fourth'] } }, ctx);
  assert.equal(brief.growth_audience_check.same_audience, false);
  assert.deepEqual(brief.growth_audience_check.better_queries, ['content at scale for SEO', 'scale SEO content without losing quality', 'AI content at scale agency']);
  assert.equal(cb.audienceCheck({ same_audience: 'no' }), null);
});

test('AI sources: grounding redirects and the same page in other interface languages leave the evidence', () => {
  const raw = 'ANSWER:\nScaled content abuse is a spam policy. See https://developers.google.com/search/docs/essentials/spam-policies in the text.\n\nRESOURCES:\n' +
    'https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGQ\n' +
    'https://developers.google.com/search/docs/fundamentals/using-gen-ai-content?hl=he\n' +
    'https://developers.google.com/search/docs/fundamentals/using-gen-ai-content?hl=cs\n' +
    'https\\://developers.google.com/search/docs/fundamentals/creating-helpful-content\n' +
    '[https://yoast.com/scaling-content-creation/](https://yoast.com/scaling-content-creation/)';
  const out = cb.cleanAnswer(raw);
  assert.doesNotMatch(out, /vertexaisearch/);
  assert.equal((out.match(/using-gen-ai-content/g) || []).length, 1);
  assert.match(out, /creating-helpful-content/);
  assert.match(out, /yoast\.com/);
  assert.match(out, /See https:\/\/developers\.google\.com\/search\/docs\/essentials\/spam-policies in the text\./);
  const ev = cb.aiEvidence([{ engine: 'google_aio', raw_text: raw, parsed: { source: 'GEMINI_GOOGLE_SEARCH_GROUNDING_NOT_AIO' } },
    { engine: 'claude', raw_text: 'ANSWER:\nA\n\nRESOURCES:\nhttps://a.example/', parsed: {} },
    { engine: 'copilot', raw_text: 'bad', parsed: { validation_status: 'invalid' } }], 'What is content at scale?');
  assert.equal(ev.google_source, 'gemini');
  assert.equal(ev.copilot, '');
  assert.match(ev.claude, /a\.example/);
  assert.equal(ev.ai_question, 'What is content at scale?');
});

{
  const assert = require('node:assert/strict');
  const { strategy } = require('../src/growth-free/complete-brief.cjs');
  const pages = ['one','two','three','four','mine','one'].map((host,i)=>({rank:i+1,url:'https://'+host+'.org/'}));
  const body = 'Editorial review and pricing. '.repeat(14);
  const input = { pages, reads:[body,body,'','repricing '.repeat(35),body,body].map(text=>({text})),
    own:body, answers:{chatgpt:'Pricing',gemini:'',claude:'Other'}, url:pages[4].url };
  const plan = { intent:'Compare options', gaps:[{topic:'Pricing',terms:['pricing'],where:'Costs',action:'Explain scope',status:'weak',ranks:[99]}] };
  test('counts observed phrases once per readable result and answer, excluding self, duplicates and partial words',()=>{
    const s=strategy(plan,input,true);
    assert.equal(s.readable,3);
    assert.deepEqual(s.rows[0].ranks,[1,2]);
    assert.deepEqual(s.rows[0].systems,['chatgpt']);
    assert.equal(s.answers,2);
    assert.equal(s.rows[0].present,true);
    assert.equal(s.rows[0].action,'Explain scope');
  });
  test('unknown target or mismatched audience cannot trigger competitor edits',()=>{
    for(const s of [strategy(plan,input,false),strategy(plan,{...input,own:''},true),strategy(plan,input,null)]){
      assert.equal(s.rows[0].action,'');
    }
  });
  test('ignore unsupported fields, URLs and numeric claims in generated advice',()=>{
    const s=strategy({...plan,cta:'https://bad.org',gain:'Increase by 90%',secret:'hidden'},input,true);
    assert.equal(s.cta,'');
    assert.equal(s.gain,'');
    assert.equal(s.secret,undefined);
  });
  test('Growth export includes measured evidence but not raw model fields or page bodies',()=>{
    const { applyTarget, growthContext, promptBlock } = require('../src/growth-free/complete-brief.cjs');
    const ctx = growthContext({url:input.url});
    assert.match(promptBlock(ctx,body),/growth_strategy/);
    const result = applyTarget({growth_strategy:plan,growth_audience_check:{same_audience:true}},ctx,input);
    assert.equal(result.growth_strategy,undefined);
    const writer = require('../src/prewrite-quality.cjs').writerBrief(result);
    assert.deepEqual(writer.growth_context.strategy.rows[0].ranks,[1,2]);
    assert.ok(!JSON.stringify(writer).includes(body));
  });
}

// Owner 2026-12-18, live: the homepage brief for "content at scale" became a pricing page, because Growth asked the AI systems
// the Google question "How much does content at scale cost?" and the prompt said the page must answer it first. And the
// brief came back without one change on the page.
test('without a customer question, the Google question Growth asked is one section, not the topic of the page', () => {
  const q = { text: 'How much does content at scale cost?', source: 'GOOGLE_PAA' };
  const growth = cb.questionBlock(q, { keyword: 'content at scale', growthContext: { page_url: 'https://contentscale.site/', customer_question: '' } });
  assert.match(growth, /^AI QUESTION/);
  assert.match(growth, /This is ONE question on the page: answer it in its own section or in the FAQ\. The main topic, the direct answer, ai_answer\.primary_question and most H2s stay the KEYWORD "content at scale"/);
  assert.doesNotMatch(growth, /directly and early/);
  // A customer question (typed in Growth, or Free Pre-Write) is still answered first.
  for (const ctx of [{ page_url: 'https://contentscale.site/', customer_question: 'How much does content at scale cost?' }, undefined]) {
    const first = cb.questionBlock(q, { keyword: 'content at scale', growthContext: ctx });
    assert.match(first, /^CUSTOMER QUESTION \(the real search question for this keyword, GOOGLE_PAA; the AI answers below answer it\): "How much does content at scale cost\?"\nThe page must answer this question directly and early/);
  }
  assert.equal(cb.questionBlock(null, {}), '');
});

test('a Growth brief without changes gets the sections of its plan that the page does not have yet', () => {
  const ctx = cb.growthContext({ url: 'https://contentscale.site/', priorities: { items: [] }, scan: null });
  const brief = cb.applyTarget({ language: 'en', keyword: 'content at scale',
    content_decision: { recommended_treatment: 'EXPAND_EXISTING_PAGE', closest_existing_url: 'https://contentscale.site/' },
    surgical_changes: [],
    definitive_outline: [
      { h2: 'What is Content at Scale?', purpose: 'Define it.' },
      { h2: 'Common Questions About Content at Scale Costs', purpose: 'Answer the price question with sourced ranges only.' },
      { h2: 'How Human Review Keeps Quality at Scale', purpose: 'Show the review step.' },
      { h2: 'Measuring AI Citations for Scaled Content', purpose: '' }] },
    ctx, { pages: [], reads: [], answers: {}, own: '', url: 'https://contentscale.site/', ownPages: [{ url: 'https://contentscale.site/', h1: 'Content at Scale Done Right', heading: 'What is content at scale? Can ContentScale Recover Lost SEO Traffic?' }] });
  assert.deepEqual(brief.surgical_changes.map(c => c.change), [
    'Add the section "Common Questions About Content at Scale Costs": Answer the price question with sourced ranges only.',
    'Add the section "How Human Review Keeps Quality at Scale": Show the review step.',
    'Add the section "Measuring AI Citations for Scaled Content".']);
  assert.ok(brief.surgical_changes.every(c => c.where === 'New section on this page' && c.source === 'brief_plan' && c.complete_when));
  assert.equal(cb.surgicalCoverage(brief, ctx).ok, true);
  // Three good changes of the model stay as they are.
  const three = [1, 2, 3].map(i => ({ where: 'Under “What is content at scale?”', change: 'Change ' + i, why: 'x', complete_when: 'y' }));
  const kept = cb.applyTarget({ content_decision: { recommended_treatment: 'EXPAND_EXISTING_PAGE', closest_existing_url: 'https://contentscale.site/' }, surgical_changes: three,
    definitive_outline: [{ h2: 'Measuring AI Citations for Scaled Content' }] }, ctx, { pages: [], reads: [], answers: {}, own: '', url: 'https://contentscale.site/', ownPages: [] });
  assert.deepEqual(kept.surgical_changes, three);
});

// Owner 2026-12-18, live after #808: the H2 plan was right again, but the primary question stayed the price question and
// only two changes were made, because the homepage already had most sections.
test('the Google question Growth asked is not the primary question; it moves to the secondary questions', () => {
  const ctx = cb.growthContext({ url: 'https://contentscale.site/', aiQuestion: 'How much does content at scale cost?', priorities: { items: [] }, scan: null });
  const brief = cb.applyTarget({ keyword: 'content at scale', content_decision: { recommended_treatment: 'EXPAND_EXISTING_PAGE', closest_existing_url: 'https://contentscale.site/' },
    ai_answer: { primary_question: 'How much does content at scale cost?', secondary_questions: ['What factors influence the cost?'] } }, ctx);
  assert.equal(brief.ai_answer.primary_question, 'content at scale');
  assert.deepEqual(brief.ai_answer.secondary_questions, ['How much does content at scale cost?', 'What factors influence the cost?']);
  // A customer question stays the primary question.
  const asked = cb.growthContext({ url: 'https://contentscale.site/', customerQuestion: 'How much does content at scale cost?', aiQuestion: 'How much does content at scale cost?', priorities: { items: [] }, scan: null });
  const kept = cb.applyTarget({ keyword: 'content at scale', content_decision: { recommended_treatment: 'EXPAND_EXISTING_PAGE', closest_existing_url: 'https://contentscale.site/' },
    ai_answer: { primary_question: 'How much does content at scale cost?' } }, asked);
  assert.equal(kept.ai_answer.primary_question, 'How much does content at scale cost?');
});

test('sections the page already has: what the plan says they must cover becomes a change under the page\'s own heading', () => {
  const ctx = cb.growthContext({ url: 'https://contentscale.site/', priorities: { items: [], keep: [{ heading: 'What is content at scale?' }, { heading: 'How AI helps you scale content' }] }, scan: null });
  const brief = cb.applyTarget({ language: 'en', keyword: 'content at scale',
    content_decision: { recommended_treatment: 'EXPAND_EXISTING_PAGE', closest_existing_url: 'https://contentscale.site/' }, surgical_changes: [],
    definitive_outline: [
      { h2: 'What is Content at Scale?', cover: ['Definition', 'Difference with publishing more'] },
      { h2: 'AI\'s Role in Content at Scale', cover: ['Drafting', 'Human review'] },
      { h2: 'Ensuring Quality in Scaled Content', purpose: 'Show the review step.' },
      { h2: 'Strategies for Content at Scale' }] },
    ctx, { pages: [], reads: [], answers: {}, own: '', url: 'https://contentscale.site/', ownPages: [{ url: 'https://contentscale.site/', h1: 'Content at Scale Done Right', heading: 'What is content at scale? How AI helps you scale content Strategies for content at scale' }] });
  assert.deepEqual(brief.surgical_changes.map(c => [c.where, c.change]), [
    ['New section on this page', 'Add the section "Ensuring Quality in Scaled Content": Show the review step.'],
    ['Under “What is content at scale?”', 'Deepen this section: cover Definition; Difference with publishing more.'],
    ['Under “How AI helps you scale content”', 'Deepen this section: cover Drafting; Human review.']]);
  assert.equal(cb.surgicalCoverage(brief, ctx).ok, true);
});

// Owner 2026-12-18: "als deze al beantwoord is … zou het niet moeten verschijnen of verschijnen en afvallen tonen". A question
// the page answers is no writing task; for the question asked of the AI systems, the brief shows who cites the page, and
// where they do not, one change makes the answer citeable.
test('a question the page already answers: listed apart, with the AI systems that do and do not cite the page', () => {
  const ctx = cb.growthContext({ url: 'https://contentscale.site/', aiQuestion: 'What is content at scale?', priorities: { items: [], keep: [{ heading: 'What is content at scale?' }, { heading: 'Can ContentScale Recover Lost SEO Traffic?' }] }, scan: null });
  const brief = cb.applyTarget({ language: 'en', keyword: 'content at scale',
    content_decision: { recommended_treatment: 'EXPAND_EXISTING_PAGE', closest_existing_url: 'https://contentscale.site/' },
    surgical_changes: [1, 2, 3].map(i => ({ where: 'Under “Can ContentScale Recover Lost SEO Traffic?”', change: 'Change ' + i, why: 'x', complete_when: 'y' })),
    paa_questions: [{ q: 'What is content at scale?', a: 'x' }, { q: 'How much does content at scale cost?', a: 'y' }],
    ai_source_leads: [{ url: 'https://contentscale.site/content-at-scale/', system: 'google_aio' }],
    ai_systems_analysis: { google_aio: { checked: true }, perplexity: { checked: true } } },
    ctx, { pages: [], reads: [], answers: {}, own: '', url: 'https://contentscale.site/', ownPages: [{ url: 'https://contentscale.site/', h1: 'Content at Scale Done Right', heading: 'What is content at scale? Can ContentScale Recover Lost SEO Traffic?' }] });
  assert.deepEqual(brief.answered_on_page, [{ q: 'What is content at scale?', where: 'What is content at scale?', cited_by: [], not_cited_by: ['Google AI Overview', 'Perplexity'] }]);
  const added = brief.surgical_changes.find(c => c.source === 'answered_not_cited');
  assert.equal(added.where, 'Under “What is content at scale?”');
  assert.match(added.change, /^Start with a direct answer to "What is content at scale\?" in 40 to 60 words/);
  assert.equal(added.why, 'Your page answers this question, but Google AI Overview, Perplexity do not cite it.');
  // The writer brief: not in the FAQ to write, listed under "Already answered on your page".
  const view = require('../src/prewrite-writer-view.cjs');
  const v = view.build(brief, { language: 'en', targetUrl: 'https://contentscale.site/', growth: true });
  assert.ok(!v.faq.some(x => /What is content at scale/.test(x.q)));
  assert.match(view.text(v), /# Already answered on your page\n- What is content at scale\? \(under “What is content at scale\?”\); not cited by Google AI Overview, Perplexity/);
});

// Owner 2026-12-18, live: "What is content at scale?" was placed under "What Is the Content Scale GRAAF Framework?", and only
// two of the five checked AI systems were listed, because the AI analysis is completed after the brief is fitted to the page.
test('an answered question goes under the heading that is the question, and its AI citations come from the final brief', () => {
  const ctx = cb.growthContext({ url: 'https://contentscale.site/', aiQuestion: 'What is content at scale?', priorities: { items: [], keep: [{ heading: 'What Is the Content Scale GRAAF Framework?' }, { heading: 'Can ContentScale Recover Lost SEO Traffic?' }] }, scan: null });
  const brief = cb.applyTarget({ language: 'en', keyword: 'content at scale',
    content_decision: { recommended_treatment: 'EXPAND_EXISTING_PAGE', closest_existing_url: 'https://contentscale.site/' },
    surgical_changes: [1, 2, 3].map(i => ({ where: 'Under “Can ContentScale Recover Lost SEO Traffic?”', change: 'Change ' + i, why: 'x', complete_when: 'y' })),
    ai_systems_analysis: { google_aio: { checked: true } } },
    ctx, { pages: [], reads: [], answers: {}, own: '', url: 'https://contentscale.site/', ownPages: [{ url: 'https://contentscale.site/', h1: 'Content at Scale Done Right', heading: 'What is content at scale? What Is the Content Scale GRAAF Framework?' }] });
  assert.equal(brief.answered_on_page[0].where, 'What is content at scale?');
  assert.deepEqual(brief.answered_on_page[0].not_cited_by, ['Google AI Overview']);
  // Later the analysis has all five systems; Google cites the page.
  brief.ai_systems_analysis = { google_aio: { checked: true, exact_page_citations: ['https://contentscale.site/'] }, chatgpt: { checked: true }, perplexity: { checked: true }, claude: { checked: true }, copilot: { checked: true } };
  cb.refreshAnswered(brief);
  assert.deepEqual(brief.answered_on_page[0].cited_by, ['Google AI Overview']);
  assert.deepEqual(brief.answered_on_page[0].not_cited_by, ['ChatGPT', 'Perplexity', 'Claude', 'Copilot']);
  assert.equal(brief.surgical_changes.find(c => c.source === 'answered_not_cited').why, 'Your page answers this question, but ChatGPT, Perplexity, Claude, Copilot do not cite it.');
  // All five cite it: the citeable-answer change is no longer needed.
  for (const k of ['chatgpt', 'perplexity', 'claude', 'copilot']) brief.ai_systems_analysis[k].exact_page_citations = ['https://contentscale.site/'];
  cb.refreshAnswered(brief);
  assert.equal(brief.surgical_changes.filter(c => c.source === 'answered_not_cited').length, 0);
});
