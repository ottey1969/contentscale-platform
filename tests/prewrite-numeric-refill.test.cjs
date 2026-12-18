'use strict';
// Owner 2026-12-18, live (homepage, "content at scale"): every key takeaway and quick fact with an unverified price was
// removed, one takeaway was left, and the brief failed its check on ai_answer and quick_facts. The brief's own section
// sentences without a number fill them up again; nothing new is written.
const test = require('node:test'), assert = require('node:assert/strict');
const { refillAfterRemoval } = require('../src/prewrite-numeric-claims.cjs');

test('too few takeaways and quick facts are filled from the section sentences without a number', () => {
  const brief = {
    ai_answer: { direct_answer: 'Content at scale means making more useful content with repeatable methods.', key_takeaways: ['Cost depends on volume, complexity and human review.'] },
    quick_facts: [{ label: 'Cost factors', value: 'Volume, complexity, human review' }],
    definitive_outline: [
      { h2: 'What is Content at Scale?', citation_hook: 'Content at scale means making more useful content with repeatable methods.' },
      { h2: 'How Much Does It Cost?', citation_hook: 'Plans start at $49 per month.' },
      { h2: 'Ensuring Quality', citation_hook: 'A human review step keeps scaled content accurate and on brand.' },
      { h2: 'AI\'s Role', citation_hook: 'AI drafts quickly, but people check facts and voice before publishing.' },
      { h2: 'Short', citation_hook: 'Too short.' }]
  };
  const added = refillAfterRemoval(brief);
  assert.deepEqual(brief.ai_answer.key_takeaways, ['Cost depends on volume, complexity and human review.',
    'A human review step keeps scaled content accurate and on brand.', 'AI drafts quickly, but people check facts and voice before publishing.']);
  assert.deepEqual(brief.quick_facts.map(f => f.label), ['Cost factors', 'What is Content at Scale?', 'Ensuring Quality']);
  assert.deepEqual(added, { key_takeaways: 2, quick_facts: 2 });
  // Enough already: nothing changes.
  const full = { ai_answer: { key_takeaways: ['a one two three four five six', 'b one two three four five six', 'c one two three four five six'] }, quick_facts: [1, 2, 3].map(i => ({ label: 'L' + i, value: 'V' + i })), definitive_outline: brief.definitive_outline };
  assert.deepEqual(refillAfterRemoval(full), { key_takeaways: 0, quick_facts: 0 });
});
