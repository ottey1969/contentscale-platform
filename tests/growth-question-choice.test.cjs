'use strict';
// Owner 2026-12-20: "ik heb mijn h1 genomen, maar kon de h1 van allemaal zijn, top 3 bijvoorbeeld en er een vraag van laten
// maken". A broad term ("content at scale") mixes audiences; a specific question gives one. Candidate questions come from
// three places (your H1, the titles of the top 3 Google results, People also ask); each is searched once and labelled:
// fits your page, partly, or another audience. All pages, titles and answers below are TEST fixtures.
const test = require('node:test'), assert = require('node:assert/strict');
const Q = require('../src/growth-free/question-choice.cjs');

const REPORT = {
  page_content: { headings: { h1: ['Content at scale for SEO and AI answers'], h2: ['What is content at scale?', 'Track your AI citations', 'The GRAAF score'] } },
  search_discovery: { leads: [
    { url: 'https://dam1.example/a', title: 'What Is Content at Scale? | DAM Dictionary', serp_position: 1 },
    { url: 'https://ops.example/b', title: 'How enterprises scale content creation workflows - Ops Blog', serp_position: 2 },
    { url: 'https://seo.example/c', title: 'Scaling content without losing rankings', serp_position: 3 },
    { url: 'https://four.example/d', title: 'Not in the top 3', serp_position: 4 }] },
  customer_question: { text: 'What is content at scale?', others: [{ text: 'How do I track if AI tools cite my content?' }, { text: 'Is content at scale worth it?' }] } };

test('the inputs: your H1 and H2s, the top 3 Google titles without the site name, the People-also-ask questions', () => {
  const i = Q.inputs(REPORT);
  assert.equal(i.own_h1, 'Content at scale for SEO and AI answers');
  assert.deepEqual(i.top3, ['What Is Content at Scale?', 'How enterprises scale content creation workflows', 'Scaling content without losing rankings']);
  assert.deepEqual(i.paa, ['What is content at scale?', 'How do I track if AI tools cite my content?', 'Is content at scale worth it?']);
});

test('with the model: three questions, one from each source, each searched once and labelled by the model', async () => {
  const prompts = [], searched = [];
  const model = { call: async p => { prompts.push(p);
    if (/Write candidate questions/.test(p)) return JSON.stringify({ questions: [
      { text: 'How do I scale content without losing Google rankings?', from: 'YOUR_H1' },
      { text: 'What is content at scale and how do enterprises manage it?', from: 'TOP3' },
      { text: 'How do I track if AI tools cite my content?', from: 'PAA' },
      { text: 'no question mark', from: 'PAA' }] });
    return JSON.stringify({ labels: [{ i: 0, fit: 'FITS', reason: 'SEO pages for content teams' }, { i: 1, fit: 'OTHER', reason: 'Digital asset management vendors' }, { i: 2, fit: 'FITS', reason: 'AI visibility tools' }] }); } };
  const search = async q => { searched.push(q); return { leads: [{ title: 'Result for ' + q, url: 'https://r.example/' + searched.length }] }; };
  const out = await Q.choose({ report: REPORT, query: 'content at scale', search, model, language: 'en' });
  assert.deepEqual(out.questions.map(q => [q.from, q.fit]), [['YOUR_H1', 'FITS'], ['TOP3', 'OTHER'], ['PAA', 'FITS']], 'invalid ones are dropped');
  assert.equal(searched.length, 3, 'one Google search per question');
  assert.match(prompts[0], /What Is Content at Scale\?/); assert.match(prompts[0], /How do I track if AI tools cite my content\?/);
  assert.match(prompts[1], /Result for How do I track/, 'the labels are judged on what Google shows for each question');
  assert.equal(out.questions[1].reason, 'Digital asset management vendors');
  assert.equal(out.status, 'DONE');
  // The search term itself is never offered again.
  assert.ok(!out.questions.some(q => q.text.toLowerCase() === 'content at scale'));
});

test('without a model: People-also-ask questions and a question-shaped H1, labelled by shared words with your page', async () => {
  const search = async q => ({ leads: /track/i.test(q)
    ? [{ title: 'Track AI citations of your content' }, { title: 'AI citation tracker for SEO' }, { title: 'How to track if ChatGPT cites you' }]
    : [{ title: 'Digital asset management glossary' }, { title: 'Enterprise DAM software' }, { title: 'Asset workflows' }] });
  const out = await Q.choose({ report: REPORT, query: 'content at scale', search, model: null });
  const by = Object.fromEntries(out.questions.map(q => [q.text, q.fit]));
  assert.equal(by['How do I track if AI tools cite my content?'], 'FITS');
  assert.equal(by['Is content at scale worth it?'], 'OTHER');
  assert.ok(out.questions.length <= 3);
  assert.ok(!('What is content at scale?' in by), 'the question already used is not offered again');
});

test('a failed search marks the question as not checked instead of guessing', async () => {
  const out = await Q.choose({ report: REPORT, query: 'content at scale', search: async () => { throw Error('TEST down'); }, model: null });
  assert.ok(out.questions.length >= 1);
  assert.ok(out.questions.every(q => q.fit === 'UNCHECKED'));
});
