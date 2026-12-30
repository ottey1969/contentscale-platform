'use strict';
// Live brief #221 (2026-12-30, owner): "Crear una página nueva" at es.contentscale.site/quien-ayuda-chatgpt-recomiende-empresa-peru/
// while that page was published the same day; and the decision's reason was an English sentence in a Spanish brief.
const test = require('node:test');
const assert = require('node:assert/strict');
const X = require('../src/prewrite-existing-page.cjs');
const PAGE = 'https://es.contentscale.site/quien-ayuda-chatgpt-recomiende-empresa-peru/';

test('a proposed new address that is an existing page of the site means: expand that page', () => {
  const brief = { content_decision: { recommended_treatment: 'CREATE_NEW_PAGE', closest_existing_url: 'none', reason: 'none focus on who can help' },
    meta_package: { url_slug: 'quien-ayuda-chatgpt-recomiende-empresa-peru' } };
  const candidates = [{ url: PAGE, score: 0.7, full: false, market_match: true }];
  X.applyExistingPageDecision(brief, candidates, [PAGE, 'https://es.contentscale.site/chatgpt-recomiende-mi-empresa/']);
  assert.equal(brief.content_decision.recommended_treatment, 'EXPAND_EXISTING_PAGE');
  assert.equal(brief.content_decision.closest_existing_url, PAGE);
  assert.equal(brief.content_decision.existing_page_check.method, 'proposed_address_is_existing_page');
  assert.equal(brief.meta_package.url_slug, '/quien-ayuda-chatgpt-recomiende-empresa-peru/');
});

test('also as a path or full address; another address stays a new page', () => {
  for (const slug of ['/quien-ayuda-chatgpt-recomiende-empresa-peru/', PAGE, 'https://es.contentscale.site/quien-ayuda-chatgpt-recomiende-empresa-peru']) {
    const b = { content_decision: { recommended_treatment: 'CREATE_NEW_PAGE' }, meta_package: { url_slug: slug } };
    X.applyExistingPageDecision(b, [], [PAGE]);
    assert.equal(b.content_decision.recommended_treatment, 'EXPAND_EXISTING_PAGE', slug);
  }
  const other = { content_decision: { recommended_treatment: 'CREATE_NEW_PAGE' }, meta_package: { url_slug: 'quien-ayuda-chatgpt-recomiende-empresa-mexico' } };
  X.applyExistingPageDecision(other, [], [PAGE]);
  assert.equal(other.content_decision.recommended_treatment, 'CREATE_NEW_PAGE');
});

test('the reason of the decision is in the language of the brief', () => {
  const b = { language: 'es', content_decision: { recommended_treatment: 'CREATE_NEW_PAGE', reason: 'The keyword asks about who can help a business get recommended by ChatGPT. Creating a new page will avoid cannibalization and directly address the searcher\'s intent.' } };
  X.reasonInLanguage(b, 'es');
  assert.doesNotMatch(b.content_decision.reason, /cannibalization|keyword/i);
  assert.match(b.content_decision.reason, /página/);
  const kept = { content_decision: { recommended_treatment: 'CREATE_NEW_PAGE', reason: 'Ninguna página del sitio responde a esta pregunta en Perú.' } };
  X.reasonInLanguage(kept, 'es');
  assert.equal(kept.content_decision.reason, 'Ninguna página del sitio responde a esta pregunta en Perú.');
  const en = { content_decision: { recommended_treatment: 'CREATE_NEW_PAGE', reason: 'No page answers this.' } };
  X.reasonInLanguage(en, 'en');
  assert.equal(en.content_decision.reason, 'No page answers this.');
});

test('the generator passes the site addresses and keeps the reason in the brief language', () => {
  const src = require('node:fs').readFileSync(require.resolve('../src/index.js'), 'utf8');
  assert.match(src, /_prewriteExistingPage\.applyExistingPageDecision\(brief,_pwbSameIntent,clientSitemapUrls\)/);
  assert.match(src, /_prewriteExistingPage\.reasonInLanguage\(brief,language\)/);
});
