'use strict';

async function retrySearch(search, run) {
  await Promise.all(['statistics','expert_quotes'].map(async kind => {
    const meta = search[kind];
    if (meta?.attempted && !meta.successful && meta.queries?.[0]) await run(kind, meta.queries[0]);
  }));
}

async function recoverExtraction(first, retry) {
  if (first.ok || /budget|cost guard|skipped|quota|429/i.test(first.error)) return first;
  const next = await retry();
  return next?.ok ? next : first;
}

function coverage(meta, candidates, checked, limit, verified) {
  if (verified || !meta.successful) return 0;
  return Math.max(0, Math.min(limit, candidates) - checked);
}

// IDs belong to the submitted questions. Never let a generated rewrite replace a question or an earlier answer.
function mergeAnswers(existing, questions, rows, context) {
  const result = Array.isArray(existing) ? existing.slice() : [];
  const used = new Set();
  const numbers = s => s.match(/\d+(?:[.,]\d+)*%?/g) || [];
  for (const row of Array.isArray(rows) ? rows : []) {
    const id = row?.id;
    if (!Number.isInteger(id) || !questions[id-1] || used.has(id)) continue;
    if (typeof row.a !== 'string' || typeof row.support !== 'string') continue;
    const a = row.a.trim(), support = row.support.trim();
    if (!a || /^insufficient_data$/i.test(a) || support.length < 8 || !context.includes(support)) continue;
    if (numbers(a).some(n => !numbers(support).includes(n)) || /https?:\/\//i.test(a)) continue;
    result.push({q:questions[id-1],a});
    used.add(id);
  }
  return result;
}
module.exports = { retrySearch, recoverExtraction, coverage, mergeAnswers };
