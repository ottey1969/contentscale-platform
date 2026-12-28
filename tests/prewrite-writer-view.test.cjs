'use strict';
// Owner 2026-12-18: "van een onderzoeksrapport naar een schrijfklare contentbrief" — less, but what matters, every
// recommendation with a source that can be checked. Statuses come from the evidence, never from the model.
const test = require('node:test'), assert = require('node:assert/strict');
const view = require('../src/prewrite-writer-view.cjs');

const BRIEF = {
  language: 'en', keyword: 'mindelo cape verde things to do',
  content_decision: { recommended_treatment: 'CREATE_NEW_PAGE' },
  search_intent: { primary: 'informational', secondary_intents: ['commercial'], user_goal: 'Plan a day in Mindelo.' },
  meta_package: { seo_title: 'Things to Do in Mindelo, Cape Verde – 1-Day Itinerary', meta_description: 'Plan your day in Mindelo with a walking route, local markets, Laginha Beach and live music.', h1: 'Things to do in Mindelo', url_slug: '/mindelo-things-to-do/' },
  opening_passage: { direct_answer: 'The best things to do in Mindelo include the historic center, the markets, Laginha Beach and live morna music. With one day, combine the markets in the morning, the beach in the afternoon and music at night.' },
  answer_basis: { kind: 'potential', addition: 'With one day, combine the markets in the morning, the beach in the afternoon and music at night.', why: 'Turns separate sights into a plan.', sources: [{ rank: 1, url: 'https://www.tripguide.example/mindelo/', excerpt: 'Laginha Beach is a short walk from the centre.' }] },
  ai_answer: { key_takeaways: ['The best things to do in Mindelo include the historic center, the markets, Laginha Beach and live morna music.', 'Morna music is best heard in the old town bars after 9 pm.', 'Ferries to Santo Antão leave every morning.', 'Ferries to Santo Antão leave every morning!'], who_is_it_for: 'First-time visitors.' },
  definitive_outline: [
    { h2: 'How to spend one day in Mindelo', purpose: 'Help visitors with limited time.', cover: ['Morning: Mercado Municipal', 'Afternoon: Laginha Beach', 'Evening: morna music'], citation_hook: 'A day in Mindelo can combine the markets, Laginha Beach and live morna music.' },
    { h2: 'Live morna music in Mindelo', purpose: 'Where to hear morna.', cover: ['Old town bars'] }],
  section_basis: [{ h2: 'How to spend one day in Mindelo', kind: 'observed', why: 'Turns the sights of rank 1 into a route.', sources: [{ rank: 1, url: 'https://www.tripguide.example/mindelo/', excerpt: 'Laginha Beach is a short walk from the centre.' }] },
    { h2: 'Live morna music in Mindelo', kind: 'potential', why: 'No venue times in the observed answers.', sources: [] }],
  opportunities: [
    { saw: 'Separate sights on tripguide.example', add: 'A one-day walking route', why: 'Helps plan', h2: 'How to spend one day in Mindelo', kind: 'confirmed', sources: [{ rank: 1, url: 'https://www.tripguide.example/mindelo/', excerpt: 'Laginha Beach is a short walk from the centre.' }] },
    { saw: 'General music info', add: 'Current venues', why: 'Makes advice usable', kind: 'potential', sources: [] },
    { saw: 'x', add: 'Original checklist', why: 'y', kind: 'original', sources: [] }],
  competitor_table: [{ rank: 1, domain: 'tripguide.example', company_or_publisher: 'TripGuide', exact_url: 'https://www.tripguide.example/mindelo/' }],
  quick_facts: [{ label: 'Ferry to Santo Antão', value: 'about 1 hour', source_url: 'https://www.visitcaboverde.cv/ferries' }, { label: 'Population', value: '70,000' }, { label: 'Empty', value: '' }],
  evidence: { expert_quotes: [{ quote: 'Morna is the soul of Cape Verde.', person: 'Cesária Évora', source_url: 'https://www.unesco.org/morna' }, { quote: 'Copied from a rival.', person: 'Someone', source_url: 'https://www.tripguide.example/mindelo/' }] },
  entity_strategy: { primary: ['Mindelo', 'São Vicente', 'Cape Verde'], secondary: ['Morna', 'Cesária Évora'], supporting: ['Laginha Beach', 'Mercado Municipal'] },
  paa_questions: [{ q: 'Is Mindelo worth visiting?', a: 'Yes, for music and the old town.' }, { q: 'Is Mindelo safe?', a: 'Take normal care at night.' }, { q: 'No answer?', a: '' }],
  paa_source_review: [{ question: 'Is Mindelo safe?', url: 'https://travel.state.gov/cabo-verde', excerpt: 'Exercise normal precautions in Cabo Verde.' }],
  schema_advice: { existing: [], add: ['Article', 'Review', 'Product'] },
  click_review: { rows: [{ rank: 1, title: 'Mindelo Guide: Ultimate Tips', snippet: 'Top things to see', url: 'https://www.tripguide.example/mindelo/' }, { rank: 2, title: 'Ultimate Mindelo guide', snippet: 'Best guide' }, { rank: 3, title: 'Ultimate guide to Cape Verde', snippet: '' }],
    patterns: [{ key: 'ultimate guide', ranks: [1, 2, 3] }] }
};

test('the decision: at most four conclusions, the intent with its secondary, no sales step without an own offer', () => {
  const v = view.build(BRIEF, { targetUrl: 'https://example.com/mindelo-things-to-do/' });
  assert.equal(v.decision.action, 'Create a new page');
  assert.ok(v.decision.conclusions.length <= 4);
  assert.equal(v.decision.conclusions[0].text, 'informational · also: commercial investigation');
  assert.match(v.decision.conclusions.at(-1).text, /No own offer found/);
});

test('statuses follow the evidence: observed needs a passage, a gap without one stays a hypothesis', () => {
  const v = view.build(BRIEF);
  assert.equal(v.sections[0].basis.status, 'observed');
  assert.equal(v.sections[1].basis.status, 'potential');
  assert.deepEqual(v.opportunities.map(o => o.status), ['observed', 'potential', 'recommended']);
  assert.equal(v.sections[0].opportunity, 'A one-day walking route', 'the opportunity is shown in its H2');
  assert.ok(v.sections[0].basis.sources[0].research, 'a ranking page is research only');
});

test('competitor names never reach the writer text; their pages only as research', () => {
  const v = view.build(BRIEF), text = view.text(v);
  assert.doesNotMatch(v.opportunities[0].saw, /tripguide/i);
  assert.ok(!v.facts.some(f => /tripguide/.test(f.url)), 'a quote from a competitor page is not a researched quote');
  assert.match(text, /Google #1 \(https:\/\/www\.tripguide\.example\/mindelo\/, Research only\)/);
});

// Owner 2026-12-20 ("brief bekijken en problemen oplossen", after the list that said the unsourced facts do not belong
// there) and AGENTS.md "No invented data … without one it is left out": a fact without a source page is no longer shown
// as "needs verification"; it is left out of the researched facts.
test('facts and quotes: only with a source page; without one left out; empty facts dropped; placed in an H2', () => {
  const v = view.build(BRIEF);
  const byText = Object.fromEntries(v.facts.map(f => [f.text, f]));
  assert.equal(byText['“Morna is the soul of Cape Verde.” — Cesária Évora'].status, 'verified');
  assert.equal(byText['Ferry to Santo Antão: about 1 hour'].status, 'verified');
  assert.equal(byText['Population: 70,000'], undefined, 'a number without a source page is not a researched fact');
  assert.ok(v.facts.every(f => f.status === 'verified'));
  assert.ok(!v.facts.some(f => /Empty/.test(f.text)));
  assert.equal(byText['“Morna is the soul of Cape Verde.” — Cesária Évora'].place, 'Live morna music in Mindelo');
});

test('TL;DR does not repeat the opening and has no near-duplicates; FAQ only with an answer, with origin and source', () => {
  const v = view.build(BRIEF);
  assert.deepEqual(v.tldr, ['Morna music is best heard in the old town bars after 9 pm.', 'Ferries to Santo Antão leave every morning.']);
  assert.deepEqual(v.faq.map(q => q.q), ['Is Mindelo worth visiting?', 'Is Mindelo safe?']);
  const safe = v.faq[1];
  assert.equal(safe.status, 'verified');
  assert.equal(safe.origin, 'Google PAA');
  assert.equal(safe.excerpt, 'Exercise normal precautions in Cabo Verde.');
});

test('schema: no Review or Product without an own offer, FAQPage when the FAQ is on the page', () => {
  const v = view.build(BRIEF);
  assert.deepEqual(v.schema.add.map(x => x.type), ['Article', 'FAQPage']);
  assert.match(view.text(v), /No second Article next to the theme or Rank Math/);
});

test('metadata: what Google #1 shows and what the top 10 repeats', () => {
  const v = view.build(BRIEF);
  assert.equal(v.meta.leader.title, 'Mindelo Guide: Ultimate Tips');
  assert.deepEqual(v.meta.common, ['ultimate guide (3/3)']);
});

test('the copied brief reads in writing order and in the brief language', () => {
  const text = view.text(view.build(BRIEF));
  const order = ['# What to do', '# Title, description and H1', '# Direct answer', '# TL;DR', '# H2 plan', '# Researched facts and quotes', '# Entities', '# FAQ and People Also Ask', '# Schema markup', '# Top opportunities'];
  let at = -1; for (const h of order) { const i = text.indexOf(h); assert.ok(i > at, h); at = i; }
  assert.match(view.text(view.build({ ...BRIEF, language: 'nl' })), /# Wat te doen/);
  assert.doesNotMatch(text, /[{}]|"\w+":/, 'no JSON');
});

test('an older brief without the new fields still gives a usable writer brief', () => {
  const { section_basis, opportunities, answer_basis, ...old } = BRIEF;
  const v = view.build({ ...old, opening_review_needed: true });
  assert.equal(v.answer.check, true);
  assert.equal(v.sections.length, 2);
  assert.equal(v.sections[0].basis, null);
  assert.deepEqual(v.opportunities, []);
});

// Owner 2026-12-18: "kijken wat wij hebben, wat de top 10 heeft, wat het verschil is … ons content heeft in eigen woorden
// wat Google Search toont, maar ook alles wat hun content ontbreekt".
test('top 10 and our plan: what each ranking page covers, where it is in our plan, what they miss and we add', () => {
  const brief = { ...BRIEF, competitor_table: [
    { rank: 1, domain: 'tripguide.example', company_or_publisher: 'TripGuide', exact_url: 'https://www.tripguide.example/mindelo/', what_they_have: 'Lists Laginha Beach and the Mercado Municipal.', the_gap: 'No route for one day.', what_to_add: 'A one-day route.' },
    { rank: 2, domain: 'ferries.example', exact_url: 'https://ferries.example/santo-antao', what_they_have: 'Ferry times to Santo Antão and ticket prices.', the_gap: 'No tips for day trips.', what_to_add: 'Day-trip tips.' },
    { rank: 3, domain: 'empty.example', what_they_have: '' }] };
  const v = view.build(brief);
  assert.equal(v.coverage.length, 2, 'only pages with a finding');
  assert.equal(v.coverage[0].inPlan, 'How to spend one day in Mindelo');
  assert.equal(v.coverage[1].inPlan, '', 'ferries are not in our plan yet');
  assert.equal(v.coverage[1].add, 'Day-trip tips.');
  assert.ok(v.coverage[0].research && v.coverage[0].url, 'the ranking page is there to inspect, as research');
  const text = view.text(v);
  assert.match(text, /# Top 10 and our plan/);
  assert.match(text, /Google #2: Ferry times to Santo Antão and ticket prices\. → Not in our plan yet/);
  assert.ok(text.indexOf('# Top 10 and our plan') > text.indexOf('# H2 plan') && text.indexOf('# Top 10 and our plan') < text.indexOf('# Researched facts'));
});

test('a competitor domain that is also an ordinary word in the brief: only the domain is filtered, not the word', () => {
  const brief = { ...BRIEF, ai_answer: { key_takeaways: ['Morna music is best heard in the old town bars after 9 pm.', 'Ferries to Santo Antão leave every morning.', 'Check ferries.example for tickets.'] },
    definitive_outline: [...BRIEF.definitive_outline, { h2: 'Day trip to Santo Antão', purpose: 'The morning ferries leave from the port.', cover: [] }],
    competitor_table: [...BRIEF.competitor_table, { rank: 2, domain: 'ferries.example', exact_url: 'https://ferries.example/santo-antao' }] };
  const v = view.build(brief);
  assert.ok(v.tldr.includes('Ferries to Santo Antão leave every morning.'), JSON.stringify(v.tldr));
  assert.ok(!v.tldr.some(x => /ferries\.example/.test(x)), 'the domain itself is still filtered');
});

test('optional questions outside the main topic stay visible, apart from the FAQ to write', () => {
  const v = view.build({ ...BRIEF, ai_quality_check: { optional_questions: ['Which is the nicest Cape Verde island?', 'Is Mindelo safe?'] } });
  assert.deepEqual(v.optionalQuestions, ['Which is the nicest Cape Verde island?'], 'a question already in the FAQ is not repeated');
  assert.match(view.text(v), /Optional questions outside the main topic:\n- Which is the nicest Cape Verde island\?/);
});

test('"What to do": the fixes the checks found first, then the model steps that name something; at most five', () => {
  // Owner 2026-12-18 ("holle taal"): a check that says "fix" is the first step; generic model steps are left out.
  const b = JSON.parse(JSON.stringify(BRIEF));
  b.action_plan = [{ step: 1, action: 'Create the page.' }, { step: 2, action: 'Add the walking route.' }, { action: '' },
    { step: 3, action: 'Optimize meta tags, H1, and opening passage for target keyword and user intent.' },
    { step: 4, action: 'a' }, { step: 5, action: 'b' }, { step: 6, action: 'c' }];
  const v = view.build(b, { language: 'en' });
  assert.deepEqual(v.decision.steps, ['Fix what "Ready for the five AI systems" marks: answer in the first paragraph.',
    'Create the page.', 'Add the walking route.', 'a', 'b']);
  const txt = view.text(v);
  assert.ok(txt.indexOf('2. Create the page.') > txt.indexOf('# What to do') && txt.indexOf('2. Create the page.') < txt.indexOf('# Title'));
  assert.doesNotMatch(txt, /Optimize meta tags/, 'a generic step is left out');
  assert.deepEqual(view.build(BRIEF, { language: 'en' }).decision.steps, ['Fix what "Ready for the five AI systems" marks: answer in the first paragraph.']);
});

test('hollow words in the direct answer make it a fix, named in the check and in "What to do"', () => {
  const b = JSON.parse(JSON.stringify(BRIEF));
  b.opening_passage = { direct_answer: 'Things to do in Mindelo, Cape Verde: the vibrant Mercado Municipal, Laginha Beach and a rich tapestry of morna music.' };
  const v = view.build(b, { language: 'en' });
  const row = v.ready.find(x => x.check === 'Answer in the first paragraph');
  assert.equal(row.status, 'fix');
  assert.match(row.text, /Hollow words: rich tapestry, vibrant — give the concrete place, action or fact instead\./);
  assert.equal(v.decision.steps[0], 'Fix what "Ready for the five AI systems" marks: answer in the first paragraph.');
});

test('"What to do" names what the top 10 covers and our plan lacks; no step for a combined AI text (owner 2026-12-20)', () => {
  const merge = require('../src/prewrite-ai-merge.cjs');
  const b = JSON.parse(JSON.stringify(BRIEF));
  b.opening_passage = { direct_answer: 'Things to do in Mindelo, Cape Verde: the Mercado Municipal, Laginha Beach and live morna music at night.' };
  b.competitor_table = [{ rank: 4, what_they_have: 'A list of ferry operators with the daily crossing schedule to Porto Novo.', exact_url: 'https://rank.example/ferry' }];
  const P = 'Visit the Mercado Municipal in the morning and swim at Laginha Beach after lunch, then hear morna.';
  b.ai_answer_merge = merge.resolve({ points: [{ point: 'Mercado Municipal in the morning', h2: 'direct_answer', sources: [{ engine: 'perplexity', excerpt: 'Visit the Mercado Municipal in the morning' }] }],
    merged_text: 'Start at the Mercado Municipal in the morning before the beach.', place: 'direct_answer' },
    [{ engine: 'perplexity', checked: true, validation_status: 'valid', answer_excerpt: P, source_urls: [] }], b.definitive_outline);
  const steps = view.build(b, { language: 'en' }).decision.steps;
  assert.ok(steps.includes('Add the topic from the top 10 that is not in our plan yet (see "Top 10 and our plan").'), JSON.stringify(steps));
  assert.ok(!steps.some(x => /combined AI text/.test(x)), 'owner 2026-12-20: no combined text, so no step to place it');
});

test('five AI systems: form per system, points with how many systems show them; no combined text (owner 2026-12-20)', () => {
  const merge = require('../src/prewrite-ai-merge.cjs');
  const o = (engine, a, urls) => ({ engine, checked: true, validation_status: 'valid', answer_excerpt: a, source_urls: urls || [] });
  const P = 'Top things to do:\n1. Visit the Mercado Municipal in the morning.\n2. Swim at Laginha Beach.\n3. Hear live morna music.\n4. Walk up Monte Verde.\n5. Take the ferry to Santo Antão.\nAccording to travel writer Ana Lopes, carnival is the highlight.';
  const C = 'Mindelo is best explored on foot: the Mercado Municipal first, Laginha Beach after lunch and live morna music at night.';
  const b = JSON.parse(JSON.stringify(BRIEF));
  b.ai_answer_merge = merge.resolve({
    points: [
      { point: 'Mercado Municipal in the morning', h2: b.definitive_outline[0].h2, sources: [{ engine: 'perplexity', excerpt: 'Visit the Mercado Municipal in the morning.' }, { engine: 'claude', excerpt: 'the Mercado Municipal first, Laginha Beach after lunch' }] },
      { point: 'Ferry to Santo Antão', h2: 'direct_answer', sources: [{ engine: 'perplexity', excerpt: 'Take the ferry to Santo Antão.' }] }],
    attributions: [{ engine: 'perplexity', excerpt: 'According to travel writer Ana Lopes, carnival' }],
    merged_text: 'Start your day at the Mercado Municipal, then swim and listen to morna; keep a second day for the ferry to Santo Antão.',
    place: 'direct_answer'
  }, [o('perplexity', P, ['https://a.example/1', 'https://b.example/2']), o('claude', C)], b.definitive_outline);
  const v = view.build(b, { language: 'en' });
  assert.equal(v.ai.checked, 2);
  assert.deepEqual(v.ai.engines.map(e => [e.label, e.checked, e.form || '']), [['Google AI Overviews / Gemini', false, ''], ['ChatGPT Search', false, ''],
    ['Perplexity', true, 'Numbered list of 5'], ['Claude', true, 'Prose'], ['Microsoft Copilot', false, '']]);
  assert.equal(v.ai.engines[2].who, 'According to travel writer Ana Lopes, carnival');
  assert.deepEqual(v.ai.points.map(p => [p.point, p.count, p.place]), [['Mercado Municipal in the morning', 2, b.definitive_outline[0].h2], ['Ferry to Santo Antão', 1, '']]);
  assert.ok(v.ai.style.some(x => /list of 5 items \(1\/2 answer with a list\)/.test(x)), JSON.stringify(v.ai.style));
  assert.ok(v.ai.style.some(x => /Name who said it/.test(x)));
  assert.ok(!v.ai.style.some(x => /no system shows all/.test(x)), 'Perplexity shows both points');
  assert.equal(v.ai.merged, undefined, 'owner 2026-12-20: no combined text');
  assert.deepEqual(v.sections[0].ai, ['Mercado Municipal in the morning (2/2)']);
  const txt = view.text(v);
  const at = txt.indexOf('# AI systems');
  assert.ok(at > txt.indexOf('# TL;DR') && at < txt.indexOf('# H2 plan'), 'after the TL;DR, before the H2 plan');
  assert.match(txt, /Microsoft Copilot: Not checked/);
  assert.ok(!/Combined text/.test(txt), 'owner 2026-12-20: no combined text in the copy');
  assert.equal(view.build(BRIEF, { language: 'en' }).ai, null, 'no captured answers: no AI block');
});

test('ready for the five AI systems: a blocked bot is named with its rule; no website means check on publication', () => {
  const R = require('../src/prewrite-ai-readiness.cjs');
  const b = JSON.parse(JSON.stringify(BRIEF));
  const none = view.build(b, { language: 'en' }).ready;
  assert.deepEqual(none.map(x => [x.check, x.status]), [['Reachable', 'check'], ['Answer in the first paragraph', 'fix'], ['Title and description', 'ok'], ['Author and date', 'check']]);
  assert.match(none[0].text, /allow Googlebot, OAI-SearchBot, PerplexityBot, Claude-SearchBot, Bingbot/);
  assert.match(none[1].text, /misses the question's words: cape, verde/);
  b.ai_readiness = { url: 'https://example.com/mindelo/', existing_page: true,
    crawlers: R.crawlerAccess({ status: 200, text: 'User-agent: PerplexityBot\nDisallow: /' }, 'https://example.com/mindelo/'),
    trust: { author: 'Ana Lopes', modified: '2026-11-02T10:00:00Z', article: true, person: true } };
  const v = view.build(b, { language: 'en' });
  assert.equal(v.ready[0].status, 'fix');
  assert.match(v.ready[0].text, /Blocked: Perplexity \(PerplexityBot: Disallow: \/\)/);
  assert.equal(v.ready[3].status, 'ok'); assert.match(v.ready[3].text, /Author: Ana Lopes · updated 2026-11-02/);
  const txt = view.text(v);
  assert.ok(txt.indexOf('# Ready for the five AI systems') > txt.indexOf('# TL;DR') && txt.indexOf('# Ready for the five AI systems') < txt.indexOf('# H2 plan'));
  assert.match(txt, /- Reachable \[Fix\]: Blocked: Perplexity/);
  assert.equal(view.build({ ...b, language: 'nl' }).ready[0].check, 'Bereikbaar', 'the brief language decides');
});

test('Free Growth: the writer brief for an existing page keeps sections, lists the changes per place, and counts the page', () => {
  // Owner 2026-12-18: "de bestaande moet alles doen om betere content te geven".
  const b = JSON.parse(JSON.stringify(BRIEF));
  b.content_decision = { recommended_treatment: 'EXPAND_EXISTING_PAGE', closest_existing_url: 'https://contentscale.site/mindelo/' };
  b.preserve_sections = ['What is Mindelo known for?', { section: 'Getting there' }];
  b.surgical_changes = [
    { where: 'What is Mindelo known for?', change: 'Add a direct answer under the H1.', why: 'GRAAF: no direct answer.', complete_when: 'The first 60 words answer the question.' },
    { where: 'Getting there', change: 'Add the ferry operators with the daily crossing to Porto Novo.', why: 'Two ranking pages cover this.', complete_when: 'The section names the ferry.', source: 'growth_verified' },
    { where: 'x', change: '' }];
  b.competitor_table = [{ rank: 4, what_they_have: 'The ferry operators with the daily crossing to Porto Novo.', exact_url: 'https://rank.example/ferry' }];
  const v = view.build(b, { language: 'en', targetUrl: 'https://contentscale.site/mindelo/', growth: true });
  assert.equal(v.decision.action, 'Expand the existing page'); assert.equal(v.decision.url, 'https://contentscale.site/mindelo/');
  assert.deepEqual(v.page.keep, ['What is Mindelo known for?', 'Getting there']);
  assert.deepEqual(v.page.changes.map(c => [c.where, c.status]), [['What is Mindelo known for?', ''], ['Getting there', 'observed']]);
  assert.ok(v.decision.steps.includes('Make the 2 changes under "Change on the page".'), JSON.stringify(v.decision.steps));
  assert.equal(v.coverage[0].inPlan, 'Getting there', 'the top-10 topic is covered by a change on the page');
  const txt = view.text(v);
  assert.match(txt, /# Keep as it is\n- What is Mindelo known for\?\n- Getting there/);
  assert.match(txt, /2\. Under “Getting there”: Add the ferry operators with the daily crossing to Porto Novo\. \[Checked by Growth\]\n   Why: Two ranking pages cover this\.\n   Done when: The section names the ferry\./);
  assert.ok(txt.indexOf('# Change on the page') < txt.indexOf('# Title'), 'right after What to do');
  assert.equal(view.build(BRIEF, { language: 'en' }).page, null, 'a new page has no Keep/Change');
});

test('hollow words in an H2, the SEO title or the H1 are a fix', () => {
  const b = JSON.parse(JSON.stringify(BRIEF));
  b.definitive_outline[0].h2 = "Immerse Yourself in Mindelo's Music Scene";
  const row = view.build(b, { language: 'en' }).ready.find(x => x.check === 'Plain language');
  assert.equal(row.status, 'fix');
  assert.match(row.text, /Hollow words in "Immerse Yourself in Mindelo's Music Scene": immerse yourself/);
  assert.equal(view.build(BRIEF, { language: 'en' }).ready.find(x => x.check === 'Plain language'), undefined);
});

test('"use a list of N items" takes the usual list size of the answers, not the longest', () => {
  const merge = require('../src/prewrite-ai-merge.cjs');
  const list = n => 'Things:\n' + Array.from({ length: n }, (_, i) => '- item ' + i + ' in Mindelo').join('\n');
  const o = (engine, n) => ({ engine, checked: true, validation_status: 'valid', answer_excerpt: list(n), source_urls: [] });
  const b = JSON.parse(JSON.stringify(BRIEF));
  b.ai_answer_merge = merge.resolve({ points: [{ point: 'Item zero', h2: 'direct_answer', sources: [{ engine: 'google', excerpt: 'item 0 in Mindelo' }] }] },
    [o('google', 7), o('chatgpt', 21), o('perplexity', 10), o('claude', 10), o('copilot', 7)], b.definitive_outline);
  const style = view.build(b, { language: 'en' }).ai.style;
  assert.ok(style.some(x => /^Use a list of 10 items \(5\/5 answer with a list\)\.$/.test(x)), JSON.stringify(style));
});

test('hollow marketing words in the meta description are a fix too (owner 2026-12-18, "content at scale")', () => {
  const b = JSON.parse(JSON.stringify(BRIEF));
  // A description that answers stays (2026-12-29: one that only names the topic becomes the direct answer), so its hollow
  // words are still marked.
  b.meta_package.meta_description = 'Comprehensive plan: the historic center, the markets, Laginha Beach and live morna music in Mindelo.';
  const row = view.build(b, { language: 'en' }).ready.find(x => x.check === 'Plain language');
  assert.equal(row.status, 'fix');
  assert.match(row.text, /comprehensive/);
});

test('the own page Google ranks is named in What to do; competing own pages are listed with what to do', () => {
  // Owner 2026-12-18: the homepage ranks #1 for "content at scale"; /content-at-scale/ and two more pages target it too.
  const b = JSON.parse(JSON.stringify(BRIEF));
  b.content_decision = { recommended_treatment: 'EXPAND_EXISTING_PAGE', closest_existing_url: 'https://contentscale.site/' };
  b.ranking_owner = { url: 'https://contentscale.site/', rank: 1 };
  b.cannibalization = { owner: { url: 'https://contentscale.site/', rank: 1 },
    pages: [{ url: 'https://contentscale.site/content-at-scale/', rank: null, why: ['address'] }, { url: 'https://contentscale.site/content-scale-vs-content-at-scale/', rank: 7, why: ['ranks'] }],
    advice: 'These pages of your site target the same keyword.' };
  const v = view.build(b, { language: 'en' });
  assert.match(v.decision.ranking, /^This page is #1 in Google for this keyword\./);
  assert.deepEqual(v.compete.pages.map(p => [p.url, p.rank]), [['https://contentscale.site/content-at-scale/', null], ['https://contentscale.site/content-scale-vs-content-at-scale/', 7]]);
  const txt = view.text(v);
  assert.match(txt, /# Your own pages that compete for this keyword\n- https:\/\/contentscale\.site\/content-at-scale\/\n- https:\/\/contentscale\.site\/content-scale-vs-content-at-scale\/ \(Google #7\)\nThese pages/);
  assert.ok(txt.indexOf('This page is #1') < txt.indexOf('# Your own pages'));
  // Another page than the ranking one: no ranking line.
  b.content_decision.closest_existing_url = 'https://contentscale.site/content-at-scale/';
  assert.equal(view.build(b, { language: 'en' }).decision.ranking, undefined);
  assert.equal(view.build(BRIEF, { language: 'en' }).compete, null);
});

test('"Link the original sources": every AI point lists the pages to link to, once each, never a competitor (owner 2026-12-19)', () => {
  // Owner 2026-12-19: "in de text vind ik nergens de bronnen", then: "ik wil niet weten welke bronnen ik niet naar moet linken
  // maar waar ik naar moet linken", and the list must look professional: no duplicates, no ?utm_source=chatgpt.com.
  const merge = require('../src/prewrite-ai-merge.cjs');
  const o = (engine, a, urls) => ({ engine, checked: true, validation_status: 'valid', answer_excerpt: a, source_urls: urls || [] });
  const P = 'Swim at Laginha Beach in the afternoon, then hear live morna music in the bars.';
  const C = 'Laginha Beach is the city beach of Mindelo, with calm water close to the centre.';
  const G = 'Relax at Laginha Beach, the popular city beach with soft white sand.';
  const b = JSON.parse(JSON.stringify(BRIEF));
  b.ai_answer_merge = merge.resolve({ points: [{ point: 'Laginha Beach', h2: 'direct_answer', sources: [
    { engine: 'perplexity', excerpt: 'Swim at Laginha Beach in the afternoon' }, { engine: 'claude', excerpt: 'Laginha Beach is the city beach of Mindelo' },
    { engine: 'chatgpt', excerpt: 'Relax at Laginha Beach, the popular city beach' }] }] },
  [o('perplexity', P, ['https://en.wikivoyage.org/wiki/Mindelo', 'https://www.tripguide.example/mindelo/', 'javascript:alert(1)']), o('claude', C),
   o('chatgpt', G, ['https://en.wikivoyage.org/wiki/Mindelo?utm_source=chatgpt.com', 'https://visitcapverde.example/sao-vicente/', 'https://visitcapverde.example/sao-vicente/?utm_source=chatgpt.com'])],
  b.definitive_outline);
  const v = view.build(b, { language: 'en' });
  const p = v.ai.points[0];
  assert.deepEqual(p.links.map(x => [x.url, x.by]), [
    ['https://en.wikivoyage.org/wiki/Mindelo', ['ChatGPT Search', 'Perplexity']],
    ['https://visitcapverde.example/sao-vicente/', ['ChatGPT Search']]], 'once each, tracking removed, most cited first, no competitor, no javascript:');
  assert.equal(p.links[0].host, 'en.wikivoyage.org');
  assert.ok(!JSON.stringify(p).includes('tripguide'), 'a ranking competitor is not offered as a source at all');
  assert.deepEqual(p.sources.filter(x => x.excerpt).map(x => x.label), ['Perplexity', 'Claude', 'ChatGPT Search'], 'the passages stay');
  assert.ok(!p.sources.some(x => x.url), 'no link list inside the passages');
  assert.deepEqual(p.sources.filter(x => x.note).map(x => x.note), ['Claude cited no source pages in this answer.']);
  const txt = view.text(v);
  assert.match(txt, /Link to: https:\/\/en\.wikivoyage\.org\/wiki\/Mindelo \(cited by ChatGPT Search, Perplexity\)/);
  assert.ok(!/tripguide|utm_source/.test(txt.slice(txt.indexOf('# AI systems'), txt.indexOf('# H2 plan'))), 'the AI block names no competitor and no tracking');
  // Only competitors cited: say so, with no link to copy.
  const only = JSON.parse(JSON.stringify(b));
  only.ai_answer_merge = merge.resolve({ points: [{ point: 'Laginha Beach', h2: 'direct_answer', sources: [{ engine: 'perplexity', excerpt: 'Swim at Laginha Beach in the afternoon' }] }] },
    [o('perplexity', P, ['https://www.tripguide.example/mindelo/'])], b.definitive_outline);
  const q = view.build(only, { language: 'en' }).ai.points[0];
  assert.deepEqual(q.links, []);
  assert.ok(q.sources.some(x => x.note === 'Perplexity cited only competing pages from the Google ranking: no link to copy.'));
  // A brief saved before 2026-12-19 (no urls on the engines): the saved AI research, else a count that is never told as "none".
  for (const e of b.ai_answer_merge.engines) delete e.urls;
  assert.ok(view.build(b, { language: 'en' }).ai.points[0].sources.some(x => x.note === 'Perplexity cited 3 pages, but their links were not saved in this report. Run the brief again to see them.'));
  b.prewrite_ai_answer_research = { observations: [o('perplexity', P, ['https://en.wikivoyage.org/wiki/Mindelo'])] };
  assert.deepEqual(view.build(b, { language: 'en' }).ai.points[0].links.map(x => x.url), ['https://en.wikivoyage.org/wiki/Mindelo']);
});

test('"Write the list section yourself": the formula, the steps and a prompt for an external AI that combines the systems (owner 2026-12-20)', () => {
  // Owner 2026-12-19: "geef me een formule die er kan staan"; 2026-12-20 morning: "zonder ai prompt"; 2026-12-20 evening,
  // after the live brief "AI Overview optimalisatie": "ik moet voor externe ai hier een prompt hebben om de ai verschillen
  // te schrijven onder het mom schrijf het zelf". The prompt is back, with which systems show each point.
  const merge = require('../src/prewrite-ai-merge.cjs');
  const o = (engine, a, urls) => ({ engine, checked: true, validation_status: 'valid', answer_excerpt: a, source_urls: urls || [] });
  const P = 'Top things to do:\n1. Swim at Laginha Beach in the afternoon.\n2. Hear live morna music in the bars.\n3. Walk up Monte Verde.';
  const b = JSON.parse(JSON.stringify(BRIEF));
  b.ai_answer_merge = merge.resolve({ points: [
    { point: 'Laginha Beach', h2: 'direct_answer', sources: [{ engine: 'perplexity', excerpt: 'Swim at Laginha Beach in the afternoon.' }] },
    { point: 'Live morna music', h2: 'direct_answer', sources: [{ engine: 'perplexity', excerpt: 'Hear live morna music in the bars.' }] }] },
  [o('perplexity', P, ['https://en.wikivoyage.org/wiki/Mindelo?utm_source=chatgpt.com', 'https://www.tripguide.example/mindelo/'])], b.definitive_outline);
  const r = view.build(b, { language: 'en' }).ai.recipe;
  assert.equal(r.title, 'Write the list section yourself');
  assert.match(r.formula, /Question H2 → 1–2 sentence answer → 2 numbered items → each item: verb heading \+ 2–3 sentences \+ source link\./);
  assert.ok(r.steps.some(s => /open each link and confirm/.test(s)), 'the check before publishing is a step');
  assert.ok(r.steps.some(s => /Google top 10/.test(s)), 'never a competitor');
  assert.equal(r.promptLabel, 'Prompt for an external AI (ChatGPT, Gemini, Claude)');
  assert.equal(r.copy, 'Copy prompt');
  assert.match(r.prompt, /^Write a list section for a web page about ".+" in English\./);
  assert.match(r.prompt, /1\. Laginha Beach — shown by 1\/1 \(Perplexity\)/, 'how many systems show the point, and which');
  assert.match(r.prompt, /https:\/\/en\.wikivoyage\.org\/wiki\/Mindelo(?!\?utm)/, 'the links to use, without tracking');
  assert.match(r.prompt, /Combine what the AI systems say/);
  assert.match(r.prompt, /"Source: \[site name\]\(URL\)"/);
  assert.match(r.prompt, /never guess/);
  assert.match(r.prompt, /Google top 10|competitor/i);
  const nlRecipe = view.build({ ...b, language: 'nl' }, { language: 'nl' }).ai.recipe;
  assert.match(nlRecipe.prompt, / in het Nederlands\./); assert.match(nlRecipe.prompt, /"Bron: \[sitenaam\]\(URL\)"/);
  assert.match(nlRecipe.prompt, /AI-specifieke markup/);
  assert.match(nlRecipe.prompt, /aparte slotregel/);
  assert.doesNotMatch(nlRecipe.prompt, /NOT CONFIRMED|find an official page/);
  assert.equal(nlRecipe.promptLabel, 'Prompt voor een externe AI (ChatGPT, Gemini, Claude)');
  // Dutch report: the recipe in Dutch.
  const nl = view.build({ ...b, language: 'nl' }, { language: 'nl' }).ai.recipe;
  assert.equal(nl.title, 'Schrijf de lijst zelf');
  const txt = view.text(view.build(b, { language: 'en' }));
  assert.ok(txt.includes('Write the list section yourself'), 'the recipe in the copy text');
  assert.ok(txt.includes('Prompt for an external AI') && txt.includes('Write a list section for a web page about'), 'the prompt in the copy text too (owner 2026-12-20 evening)');
  assert.equal(view.build(BRIEF, { language: 'en' }).ai, null, 'no AI answers: no recipe');
});

test('"What the AI systems need": every checked system is shown, not only the first two (owner 2026-12-19, "staat alleen 2")', () => {
  // The live Mindelo report: ChatGPT, Perplexity, Claude and Copilot each gave 3 needs, Google none. The list stopped at 6,
  // so only ChatGPT and Perplexity were shown.
  const b = JSON.parse(JSON.stringify(BRIEF));
  const row = needs => ({ checked: true, answer_summary: 'An answer.', citation_needs: needs });
  b.ai_systems_analysis = {
    google_aio: row([]),
    chatgpt: row(['Details on the Cesária Évora Museum and its exhibits.', 'Venue types and typical days for live music.', 'Transport between Mindelo and Baía das Gatas.']),
    perplexity: row(['Water activities and reputable tour operators.', 'Opening hours of the Cesária Évora Museum.', 'How to get to Monte Verde.']),
    claude: row(['Dishes to try and where to find them.', 'Common scams and areas to avoid.', 'Venue types and typical days for live music.']),
    copilot: row(['The Maritime Museum in Torre de Belém.', 'Booking tours or ferries to Santo Antão.', 'Her legacy beyond her hometown.']) };
  const v = view.build(b, { language: 'en' });
  for (const s of ['ChatGPT Search', 'Perplexity', 'Claude', 'Microsoft Copilot'])
    assert.ok(v.needs.some(n => n.systems.includes(s)), s + ' is shown');
  assert.deepEqual(v.needs[0], { need: 'Venue types and typical days for live music.', systems: ['ChatGPT Search', 'Claude'] }, 'a shared need first, with both systems');
  assert.equal(v.needs.length, 11, 'all needs, the shared one once');
  assert.deepEqual(v.needs.slice(1, 5).map(n => n.systems[0]), ['ChatGPT Search', 'Perplexity', 'Claude', 'Microsoft Copilot'], 'one per system in turn, so a long list never hides a system');
  assert.deepEqual(v.needsNone, ['Google AI Overviews / Gemini'], 'a checked system without needs is named, not silently missing');
  const txt = view.text(v);
  assert.match(txt, /Microsoft Copilot/);
  assert.match(txt, /No need found in the answer of: Google AI Overviews \/ Gemini\./);
});

test('a competitor in another country domain is still left out of "Link to" (owner 2026-12-19)', () => {
  // Owner 2026-12-19, Codex run on the Mindelo prompt: every item was "[NOT CONFIRMED]" although another listed page confirmed it,
  // and tripadvisor.in (Perplexity) passed because the Google top 10 had tripadvisor.com.
  const merge = require('../src/prewrite-ai-merge.cjs');
  const o = (engine, a, urls) => ({ engine, checked: true, validation_status: 'valid', answer_excerpt: a, source_urls: urls || [] });
  const P = 'Top things to do:\n1. Swim at Laginha Beach in the afternoon.\n2. Hear live morna music in the bars.';
  const b = JSON.parse(JSON.stringify(BRIEF));
  b.competitor_table = [...b.competitor_table, { rank: 2, domain: 'tripadvisor.com', exact_url: 'https://www.tripadvisor.com/Attractions-g482855' }];
  b.ai_answer_merge = merge.resolve({ points: [{ point: 'Laginha Beach', h2: 'direct_answer', sources: [{ engine: 'perplexity', excerpt: 'Swim at Laginha Beach in the afternoon.' }] }] },
    [o('perplexity', P, ['https://www.tripadvisor.in/Attraction_Review-g482855', 'https://www.tripguide.co.uk/mindelo/', 'https://visitcapverde.example/sao-vicente/'])], b.definitive_outline);
  const v = view.build(b, { language: 'en' });
  assert.deepEqual(v.ai.points[0].links.map(l => l.url), ['https://visitcapverde.example/sao-vicente/'], 'tripadvisor.in and tripguide.co.uk are the same brands as ranking competitors');
  const t = view.text(v), aiAt = t.indexOf('# AI systems'), aiEnd = t.indexOf('\n# ', aiAt + 1);
  assert.ok(!/tripadvisor|tripguide/.test(t.slice(aiAt, aiEnd < 0 ? undefined : aiEnd)), 'no competitor brand in the AI block');
  // The brand is the name before the country or company ending; brands under 4 letters are never matched.
  assert.equal(view.brandOf('https://go.example/'), 'go');
  assert.equal(view.brandOf('https://www.tripadvisor.in/x'), 'tripadvisor');
  assert.equal(view.brandOf('https://shop.tripguide.co.uk/'), 'tripguide');
});

test('a checked list section is shown ready to paste, with what was checked; then the recipe is not shown (owner 2026-12-19)', () => {
  const merge = require('../src/prewrite-ai-merge.cjs');
  const o = (engine, a, urls) => ({ engine, checked: true, validation_status: 'valid', answer_excerpt: a, source_urls: urls || [] });
  const b = JSON.parse(JSON.stringify(BRIEF));
  b.ai_answer_merge = merge.resolve({ points: [{ point: 'Laginha Beach', h2: 'direct_answer', sources: [{ engine: 'perplexity', excerpt: 'Swim at Laginha Beach in the afternoon.' }] }] },
    [o('perplexity', 'Swim at Laginha Beach in the afternoon.', ['https://voja.example/mindelo/'])], b.definitive_outline);
  b.list_section = { h2: 'What to do in Mindelo?', intro: '', items: [{ heading: 'Relax at Laginha Beach', text: 'White sand beside dark rocks.', sources: [{ site: 'voja.example', url: 'https://voja.example/mindelo/' }] }],
    checked: { pages: 2, kept: 4, dropped: 3 } };
  const v = view.build(b, { language: 'en' });
  assert.equal(v.ai.ready.title, 'Ready to paste: list section');
  assert.equal(v.ai.ready.note, 'Every sentence was checked against the page it links to (2 pages read): 4 kept, 3 left out.');
  assert.match(v.ai.ready.markdown, /^## What to do in Mindelo\?\n\n1\. \*\*Relax at Laginha Beach\*\*\n   White sand beside dark rocks\.\n   Source: \[voja\.example\]\(https:\/\/voja\.example\/mindelo\/\)/);
  assert.equal(v.ai.recipe, null, 'owner 2026-12-19, after the first live run: "als firecrawl het doet moet dit niet zo blijven"');
  assert.match(view.text(v), /# Ready to paste: list section[\s\S]*1\. \*\*Relax at Laginha Beach\*\*/);
  delete b.list_section;
  assert.equal(view.build(b, { language: 'en' }).ai.ready, null, 'no checked section: nothing claimed');
  b.list_section = { items: [], checked: { pages: 0, kept: 0, dropped: 0 } };
  assert.equal(view.build(b, { language: 'en' }).ai.ready, null);
});

test('live run 2026-12-19: with a checked list section the recipe and prompt are not shown; without one they are', () => {
  const merge = require('../src/prewrite-ai-merge.cjs');
  const o = (engine, a, urls) => ({ engine, checked: true, validation_status: 'valid', answer_excerpt: a, source_urls: urls || [] });
  const b = JSON.parse(JSON.stringify(BRIEF));
  b.ai_answer_merge = merge.resolve({ points: [{ point: 'Laginha Beach', h2: 'direct_answer', sources: [{ engine: 'perplexity', excerpt: 'Swim at Laginha Beach in the afternoon.' }] }] },
    [o('perplexity', 'Swim at Laginha Beach in the afternoon.', ['https://voja.example/mindelo/'])], b.definitive_outline);
  assert.ok(view.build(b, { language: 'en' }).ai.recipe, 'no section: the recipe is the way to write it');
  b.list_section = { h2: 'What to do?', intro: '', items: [{ heading: 'Relax at Laginha Beach', text: 'White sand.', sources: [{ site: 'voja.example', url: 'https://voja.example/mindelo/' }] }], checked: { pages: 1, kept: 1, dropped: 0 } };
  const v = view.build(b, { language: 'en' });
  assert.equal(v.ai.recipe, null, 'owner: "als firecrawl het doet moet dit niet zo blijven"');
  assert.ok(!view.text(v).includes('Write the list section yourself'));
});

test('no combined AI text anywhere: no place, no sources (owner 2026-12-20, "waar zet je het? en er zijn dan geen bronnen")', () => {
  const merge = require('../src/prewrite-ai-merge.cjs');
  const b = JSON.parse(JSON.stringify(BRIEF));
  const P = 'Visit the Mercado Municipal in the morning and swim at Laginha Beach after lunch, then hear morna.';
  b.ai_answer_merge = merge.resolve({ points: [{ point: 'Mercado Municipal in the morning', h2: 'direct_answer', sources: [{ engine: 'perplexity', excerpt: 'Visit the Mercado Municipal in the morning' }] }],
    merged_text: 'Start at the Mercado Municipal in the morning before the beach.', place: 'direct_answer' },
    [{ engine: 'perplexity', checked: true, validation_status: 'valid', answer_excerpt: P, source_urls: ['https://voja.example/m/'] }], b.definitive_outline);
  assert.ok(b.ai_answer_merge.merged, 'a stored brief may still hold it');
  for (const withSection of [false, true]) {
    if (withSection) b.list_section = { h2: 'x', intro: '', items: [{ heading: 'Visit the market', text: 'A market.', sources: [{ site: 'voja.example', url: 'https://voja.example/m/' }] }], checked: { pages: 1, kept: 1, dropped: 0 } };
    const v = view.build(b, { language: 'en' });
    assert.equal(v.ai.merged, undefined, 'not in the view');
    assert.ok(!v.decision.steps.some(s => /combined AI text/.test(s)), 'not in What to do');
    const txt = view.text(v);
    assert.ok(!/Combined text|Covers \d+ of \d+ points|Not yet in the combined text|Start at the Mercado Municipal in the morning before the beach/.test(txt), 'not in the copy text');
    assert.ok(v.ai.points.length === 1 && v.ai.points[0].links.length === 1, 'the points and their sources stay');
  }
});

test('Audit: five excerpts, localized prompt and retry only missing points', () => {
  const engines = ['google','chatgpt','claude','perplexity','copilot'];
  const sources = engines.map(engine=>({engine,excerpt:'Passage '+engine+' '+ 'x'.repeat(181)+' einde'}));
  const ai_answer_merge = {checked:5,engines:engines.map(engine=>({engine,checked:true,urls:['https://example.org']})),
    points:['Eerste onderwerp','Tweede onderwerp'].map(point=>({point,engines,sources}))};
  for(const [language,start] of [['nl','Schrijf'],['es','Escribe'],['en','Write']]){
    const ai = view.build({...BRIEF,language,ai_answer_merge,list_section:{checked:{missing:[2]},items:[{heading:'Titel',text:'Tekst.',sources:[]}]}},{language}).ai;
    assert.ok(ai.ready && ai.recipe);
    assert.ok(ai.recipe.prompt.startsWith(start));
    assert.equal(ai.recipe.prompt.split(' einde').length,6);
    assert.ok(ai.recipe.prompt.includes('Tweede onderwerp'));
    assert.ok(!ai.recipe.prompt.includes('Eerste onderwerp'));
  }
});
