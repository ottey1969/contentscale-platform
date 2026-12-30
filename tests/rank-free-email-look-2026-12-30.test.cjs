'use strict';
// Owner 2026-12-30: the rank tracker e-mails must look like ContentScale (a header, a fixed width, one font), the
// suggested searches must really be one click away, the legend example must fit the language, the change must not
// break over two lines on a phone, and the weekly e-mail gets the same rating option as the CEO Report e-mail.
// The rating text may not claim a hand check: the weekly e-mail is automatic.
const test = require('node:test');
const assert = require('node:assert');
const X = require('../src/rank-free/texts.cjs');
const rr = require('../src/review-request.cjs');

const rows = [
  { keyword: 'google positie checker', curr: { status: 'FOUND', position: 4 }, change: { kind: 'UP', from: 9, to: 4 } },
  { keyword: 'zoekwoord positie', curr: { status: 'NOT_IN_RESULTS', depth: 30 }, change: null },
];
const digest = (lang, extra = {}) => X.digestEmail(lang, { host: 'voorbeeld.nl', countryLabel: 'Nederland', rows, suggestions: ['serp checker', 'positie <checker>'],
  dashboard: 'https://app.contentscale.site/rank-tracker/d/tok', stop: 'https://app.contentscale.site/rank-tracker/stop/tok', ...extra });

for (const lang of ['nl', 'en', 'es']) {
  test(lang + ': every rank tracker e-mail has the ContentScale header, a 600 px width and one font', () => {
    const mails = [digest(lang), X.verifyEmail(lang, { host: 'voorbeeld.nl', link: 'https://x/v/1' }), X.accessEmail(lang, { host: 'voorbeeld.nl', link: 'https://x/d/1' })];
    for (const m of mails) {
      assert.match(m.html, /max-width:600px/);
      assert.match(m.html, /font-family:Arial,Helvetica,sans-serif/);
      assert.match(m.html, />ContentScale</);
      assert.match(m.html, new RegExp(X.t(lang).title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    }
  });

  test(lang + ': the suggested searches are links to the dashboard, escaped', () => {
    const h = digest(lang).html;
    assert.match(h, /<a href="https:\/\/app\.contentscale\.site\/rank-tracker\/d\/tok"[^>]*>serp checker<\/a>/);
    assert.ok(h.includes('>positie &lt;checker&gt;</a>'));
  });

  test(lang + ': the change stays on one line', () => {
    assert.match(digest(lang).html, /<td style="[^"]*white-space:nowrap[^"]*">[^<]*\(9 → 4\)<\/td>/);
  });

  test(lang + ': the weekly e-mail has the rating block, with no claim of a hand check', () => {
    const h = digest(lang, { rating: { ref: 'rank-42', base: 'https://app.contentscale.site' } }).html;
    assert.ok(h.includes('/rate/rank-42?v=up&amp;lang=' + lang));
    assert.ok(h.includes('/rate/rank-42?v=down&amp;lang=' + lang));
    assert.ok(h.includes(rr.DEFAULT_GOOGLE_REVIEW_URL), 'the Google link is offered to every reader');
    assert.doesNotMatch(h, /by hand|met de hand|a mano/);
    assert.ok(h.includes(rr.TEXTS[lang].trackerQuestion));
    // Without a ref (old callers) there is no block.
    assert.doesNotMatch(digest(lang).html, /\/rate\//);
  });
}

test('the legend example names a place that fits the language', () => {
  assert.doesNotMatch(X.t('nl').mapsLegendDash, /hackensack/);
  assert.doesNotMatch(X.t('es').mapsLegendDash, /hackensack/);
  assert.match(X.t('en').mapsLegendDash, /hackensack/);
});

test('the CEO rating block keeps its own wording', () => {
  const h = rr.ratingBlockHtml({ ref: 'tok', language: 'nl' });
  assert.ok(h.includes(rr.TEXTS.nl.question));
  assert.ok(h.includes(rr.TEXTS.nl.note));
});

test('the runner passes the project as the rating ref', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'rank-free', 'runner.cjs'), 'utf8');
  assert.match(src, /rating: \{ ref: 'rank-' \+ p\.id, base: baseUrl \}/);
});

test('feedback on a rank tracker e-mail is labelled as such for the owner', () => {
  assert.strictEqual(rr.feedbackSubject('rank-42'), 'Feedback on the rank tracker e-mail (rank-42)');
  assert.strictEqual(rr.feedbackSubject('tok9'), 'Feedback on a free review (tok9)');
});
