'use strict';
// Owner 2026-12-12: "kijk de brief na, de brief zou niet gemengd moeten zijn". A Spanish brief ("language": "es") had
// English key takeaways, outline points, competitor gaps, citation needs, trust signals, limitations and action plan, and
// "Describes a ranking page AI" in a Spanish sentence. The prompt now names every readable Pre-Write field, English
// leftovers are translated in one extra call (only when found), and the competitor placeholder follows the brief language.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const lang = require('../src/prewrite-language.cjs');

const MIXED = {
  keyword: 'Chat IA para adultos', language: 'es',
  ai_answer: { direct_answer: 'Un chat IA para adultos es una plataforma de conversación para mayores de edad.',
    key_takeaways: ['Offer features like character customization and uncensored content.', 'Requieren un uso responsable.'],
    who_is_it_for: 'Users seeking to understand what adult AI chat services are, their functionalities, risks, and ethical considerations.',
    why_it_matters: 'This direct answer clearly defines the core concept and sets the stage for the page.' },
  page_blueprint: [{ h2: '¿Qué es un Chat IA para Adultos?', purpose: 'Definir el término clave.',
    cover: ['Definition of adult AI chat', 'Purpose and scope', 'Distinction from general AI assistants (ChatGPT, Gemini)'], citation_hook: '' }],
  competitor_table: [{ rank: 2, what_they_have: 'Provides NSFW AI character chat with a wide variety of character types.', the_gap: 'Lacks a clear explanation of the technology.', what_to_add: 'A clear explanation of the AI technology used.' }],
  ai_systems_analysis: { chatgpt: { answer_summary: 'Los chats de IA para adultos son plataformas para mayores de 18 años.',
    citation_needs: ['Detail the specific recommendations from the AEPD regarding AI chatbot usage for adults.'],
    citation_sources: [{ exact_url: 'https://www.aepd.es/guia.pdf', source_name: 'aepd.es' }] } },
  evidence: { trust_signals: ['Clear and comprehensive privacy policy.'], experience_to_include: 'The writer must include a section on responsible usage.' },
  balance: { limitations: ['Potential for inaccurate or inappropriate AI responses.'], who_should_not_use_it: ['Minors or individuals under 18 years of age.'],
    comparisons: [{ a: 'Chats IA para adultos', b: 'Asistentes de IA generales', why_it_matters: 'To clarify that adult AI chats are specialized for intimate content.' }] },
  use_cases: [{ audience: 'Usuarios curiosos', scenario: 'Buscan entender qué son.', benefit: 'Obtienen una definición clara.' }],
  action_plan: [{ step: 1, action: "Develop the '¿Qué es un Chat IA para Adultos?' section, ensuring a clear definition.", priority: 'high' }],
  fact_safety: { verify_first: ['Details about the client\'s privacy policy and data handling practices.'],
    output_validation: { removed_claims: ['Platforms designed for users 18+ for intimate/erotic/roleplay conversations.'] } },
  quick_facts: [{ label: 'Audiencia Principal', value: 'Usuarios adultos (18+)' }],
  paa_questions: [{ q: '¿Qué es un chat IA para adultos?', a: 'Es una plataforma para adultos.' }],
  search_intent: { primary: 'commercial', moment_mindset: 'The searcher is comparing before deciding.' },
  link_research: { external: { reason: 'No primary source was verified: an external link is kept only when its claim is on that page.' } },
  meta_package: { url_slug: 'chat-ia-para-adultos', h1: 'Chat IA para Adultos' }
};

test('English leftovers in a Spanish brief are found; Spanish, names, URLs and server fields are left alone', () => {
  const found = lang.englishLeftovers(MIXED, 'es').map(x => x.path);
  for (const p of ['ai_answer.key_takeaways.0', 'ai_answer.who_is_it_for', 'ai_answer.why_it_matters', 'page_blueprint.0.cover.0', 'page_blueprint.0.cover.1',
    'competitor_table.0.what_they_have', 'competitor_table.0.the_gap', 'competitor_table.0.what_to_add', 'ai_systems_analysis.chatgpt.citation_needs.0',
    'evidence.trust_signals.0', 'evidence.experience_to_include', 'balance.limitations.0', 'balance.who_should_not_use_it.0', 'balance.comparisons.0.why_it_matters',
    'action_plan.0.action', 'fact_safety.verify_first.0']) assert.ok(found.includes(p), p);
  for (const p of ['ai_answer.direct_answer', 'ai_answer.key_takeaways.1', 'page_blueprint.0.h2', 'ai_systems_analysis.chatgpt.answer_summary',
    'fact_safety.output_validation.removed_claims.0', 'search_intent.moment_mindset', 'link_research.external.reason', 'meta_package.url_slug',
    'ai_systems_analysis.chatgpt.citation_sources.0.source_name', 'balance.comparisons.0.a', 'quick_facts.0.value']) assert.ok(!found.includes(p), p);
  // An English brief has nothing to repair.
  assert.deepEqual(lang.englishLeftovers({ ...MIXED, language: 'en' }, 'en'), []);
  assert.deepEqual(lang.englishLeftovers(MIXED, 'English'), []);
});

test('one repair call translates every leftover in place; a failed call leaves the brief as it was', async () => {
  const brief = JSON.parse(JSON.stringify(MIXED));
  const asked = [];
  const out = await lang.repairLanguage(brief, 'es', async (items, name) => { asked.push({ n: items.length, name });
    return Object.fromEntries(items.map(i => [i.id, 'ES: ' + i.text])); });
  assert.equal(asked.length, 1); assert.equal(asked[0].name, 'Spanish');
  assert.equal(out.found, asked[0].n); assert.equal(out.translated, out.found);
  assert.match(brief.ai_answer.who_is_it_for, /^ES: Users seeking/);
  assert.match(brief.page_blueprint[0].cover[2], /^ES: Distinction/);
  assert.equal(brief.ai_answer.direct_answer, MIXED.ai_answer.direct_answer);
  assert.deepEqual(lang.englishLeftovers(brief, 'es').filter(x => !/^ES: /.test(x.text)), []);
  const kept = JSON.parse(JSON.stringify(MIXED));
  const failed = await lang.repairLanguage(kept, 'es', async () => { throw Error('down'); });
  assert.equal(failed.translated, 0); assert.deepEqual(kept, MIXED);
  const none = await lang.repairLanguage(JSON.parse(JSON.stringify(MIXED)), 'en', async () => { throw Error('must not be called'); });
  assert.equal(none.found, 0);
  // Only strings of the same item are replaced; a translation that is empty or not a string is ignored.
  const partial = JSON.parse(JSON.stringify(MIXED));
  await lang.repairLanguage(partial, 'es', async items => ({ [items[0].id]: '', [items[1].id]: 42 }));
  assert.deepEqual(partial, MIXED);
});

test('the prompt names every readable Pre-Write field; nothing for English', () => {
  assert.equal(lang.contract('en'), '');
  const es = lang.contract('es');
  assert.match(es, /Spanish/);
  for (const field of ['key_takeaways', 'who_is_it_for', 'cover', 'competitor_table', 'citation_needs', 'trust_signals', 'limitations', 'action_plan', 'verify_first'])
    assert.ok(es.includes(field), field);
  assert.match(es, /Do not mix languages/);
});

test('the competitor placeholder follows the brief language', () => {
  const q = require('../src/prewrite-quality.cjs');
  assert.equal(q.competitorPlaceholder('es'), 'una página del ranking');
  assert.equal(q.competitorPlaceholder('nl'), 'een pagina uit de ranking');
  assert.equal(q.competitorPlaceholder('en'), 'a ranking page');
  assert.equal(q.competitorPlaceholder(''), 'a ranking page');
});

test('the generator uses the contract and repairs the language right after parsing', () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/index.js'), 'utf8');
  assert.equal((src.match(/_langPrefix\(language\)\+_pwbLanguage\.contract\(language\)\+finalPrompt/g) || []).length, 4);
  assert.match(src, /Generated Prewrite Brief was not a valid object\.'\}\);\n\s*\/\/ One language for the whole brief[\s\S]{0,400}_pwbLanguage\.repairLanguage\(brief,language,/);
});
