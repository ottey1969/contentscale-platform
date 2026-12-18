'use strict';
// When has the Pre-Write looked far enough for statistics or expert sources? (owner 2026-12-18, choice A)
// Before: every candidate page had to be read. One page that refused access, showed a bot check or was a document (which
// no longer goes to Firecrawl) failed the brief for good ("pages checked: 9, more needed: 1"). Bot blocks and refusals are
// respected, never worked around, so such a page cannot be read by anyone. Now:
// - a candidate that was tried and could not be read is not counted against the brief; it is listed with its reason;
// - every readable candidate still has to be read, up to the usual cap;
// - and at least MIN_READ pages (or every candidate, when there are fewer) must really have been read.
const MIN_READ = 6;

function reasonOf(page, error) {
  const status = Number(page && page.status) || 0;
  if (status >= 400) return 'HTTP_' + status;
  const msg = String((page && page.error) || (error && (error.code || error.message)) || '');
  if (/NOT_HTML/i.test(msg)) return 'NOT_HTML';
  if (/bot|captcha|challenge/i.test(msg)) return 'BOT_CHECK';
  if (status === 200) return 'NO_READABLE_TEXT';
  return msg ? 'UNREACHABLE' : 'NO_READABLE_TEXT';
}

function coverage({ candidates, read, unreadable, cap, minRead = MIN_READ }) {
  const all = Array.from(candidates || []);
  const blocked = all.filter(u => unreadable && unreadable.has(u));
  const accessible = all.length - blocked.length;
  const required = Math.min(cap, accessible);
  const floor = Math.min(minRead, all.length);
  return {
    required, floor, read: Number(read) || 0,
    ok: (Number(read) || 0) >= required && (Number(read) || 0) >= floor,
    not_accessible: blocked.slice(0, 10).map(u => { let host = ''; try { host = new URL(u).hostname; } catch {} return { host, reason: unreadable.get(u) }; }),
    not_accessible_count: blocked.length
  };
}

module.exports = { coverage, reasonOf, MIN_READ };
