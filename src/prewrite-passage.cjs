'use strict';
// Does a quoted passage appear in a captured text? The words must match exactly, in order; formatting does not count.
// Owner 2026-12-18 (first real Mindelo brief): AI answers come as markdown (**bold**, list markers, [1] citation markers)
// with curly quotes and en dashes, and a passage the model quoted without them was dropped as "not found".

function plainText(value) {
  return String(value || '').normalize('NFKC')
    .replace(/\[\d{1,3}\]|【\d{1,3}】/g, ' ')        // citation markers
    .replace(/[*_`~]+/g, '')                        // markdown emphasis and code
    .replace(/^\s{0,3}(?:#{1,6}|>|[-+•·]|\d{1,2}[.)])\s+/gm, '') // headings, quotes, list markers at line start
    .replace(/[\u2018\u2019\u201A\u201B\u2032]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F\u2033]/g, '"')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\s+/g, ' ').trim().toLowerCase();
}

function contains(text, excerpt) {
  const needle = plainText(excerpt);
  return needle.length > 0 && plainText(text).includes(needle);
}

module.exports = { plainText, contains };
