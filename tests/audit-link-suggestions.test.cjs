'use strict';
// Owner 2026-12-12 ("interlink suggestions?" → "ja"): internal-link suggestions with the real sentence to link in, the
// target's search phrase as anchor, pages at Google position 4–20 first, orphan pages always linked, sitemap-only pages as
// targets (marked not scanned), menu links not counted as contextual links, nothing invented.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ls = require('../src/audit-link-suggestions.cjs');

const BASE = 'https://ikstavoorverzoening.nl/';
const nav = '<nav><a href="/">Home</a><a href="/verzoengesprek/">Verzoengesprek</a><a href="/familiebemiddeling/">Familiebemiddeling</a><a href="/tarieven/">Tarieven</a></nav>';
const doc = body => `<!DOCTYPE html><html><head><title>x</title></head><body><header>${nav}</header><main>${body}</main><footer>${nav}</footer></body></html>`;
const HOME = doc('<h1>Ik Sta Voor Verzoening</h1><p>Wij helpen ouders na een scheiding weer met elkaar te praten over de kinderen. Een verzoengesprek is vaak de eerste stap.</p><p>Bij familiebemiddeling kijken we samen naar de kinderen.</p>');
const GESPREK = doc('<h1>Verzoengesprek</h1><p>In een verzoengesprek praten ouders over wat er is gebeurd. Soms is bemiddeling voor de hele familie nodig, zeker als grootouders betrokken zijn.</p><p>Lees meer over <a href="/tarieven/">de tarieven</a> van een gesprek.</p>');
const FAMILIE = doc('<h1>Familiebemiddeling</h1><p>Familiebemiddeling helpt families met een conflict.</p>');

const pages = [
  { url: 'https://ikstavoorverzoening.nl/', title: 'Ik Sta Voor Verzoening', h1: 'Ik Sta Voor Verzoening', pageType: 'homepage', indexable: true, score: 74, outboundInternal: [] },
  { url: 'https://ikstavoorverzoening.nl/verzoengesprek', title: 'Verzoengesprek | Ik Sta Voor Verzoening', h1: 'Verzoengesprek', pageType: 'supporting', indexable: true, score: 70, orphan: false },
  { url: 'https://ikstavoorverzoening.nl/familiebemiddeling', title: 'Familiebemiddeling | Ik Sta Voor Verzoening', h1: 'Familiebemiddeling', pageType: 'supporting', indexable: true, score: 60, orphan: true },
];
const html = new Map([['https://ikstavoorverzoening.nl/', HOME], ['https://ikstavoorverzoening.nl/verzoengesprek', GESPREK], ['https://ikstavoorverzoening.nl/familiebemiddeling', FAMILIE]]);
const evidence = { google_positions: [{ keyword: 'verzoengesprek', status: 'FOUND', position: 8, url: 'https://ikstavoorverzoening.nl/verzoengesprek/' }] };

test('sentences come from the content, not from menu, header or footer, and skip sentences that already hold a link', () => {
  const s = ls.sentencesOf(GESPREK);
  assert.ok(s.includes('In een verzoengesprek praten ouders over wat er is gebeurd.'));
  assert.ok(!s.some(x => /tarieven/i.test(x)), 'a sentence with a link is not offered again');
  assert.ok(!s.some(x => /^Home/.test(x)));
  assert.deepEqual([...ls.contextualLinks(GESPREK, pages[1].url, BASE)], ['https://ikstavoorverzoening.nl/tarieven'], 'menu links are not contextual links');
});

test('suggestions: real sentence, phrase as anchor, position 4–20 first, orphan linked, sitemap-only target marked', () => {
  const out = ls.suggestLinks({ base: BASE, pages, pageHtml: html, searchEvidence: evidence, brands: ['Ik Sta Voor Verzoening'], domain: 'ikstavoorverzoening.nl',
    inventory: [BASE, 'https://ikstavoorverzoening.nl/tarieven/', 'https://ikstavoorverzoening.nl/privacy/', 'https://ikstavoorverzoening.nl/scheiding-en-kinderen/'] });
  assert.equal(out[0].to, pages[1].url); assert.equal(out[0].reason, 'POSITION_4_20'); assert.equal(out[0].position, 8);
  assert.equal(out[0].from, BASE); assert.equal(out[0].match, 'exact'); assert.equal(out[0].anchor, 'verzoengesprek');
  assert.equal(out[0].sentence, 'Een verzoengesprek is vaak de eerste stap.');
  const orphan = out.find(x => x.to === pages[2].url);
  assert.ok(orphan, 'the orphan page gets a link'); assert.equal(orphan.reason, 'ORPHAN');
  assert.equal(orphan.sentence, 'Bij familiebemiddeling kijken we samen naar de kinderen.');
  assert.ok(!out.some(x => /privacy/.test(x.to)), 'legal pages are no link targets');
  const notScanned = out.find(x => /scheiding-en-kinderen/.test(x.to));
  assert.ok(notScanned && notScanned.to_scanned === false && notScanned.match !== 'none');
  for (const x of out) if (x.sentence) assert.ok([...html.values()].some(h => ls.sentencesOf(h).includes(x.sentence)), 'every sentence is quoted from a page');
});

test('a partial match quotes the sentence and keeps the phrase as anchor; no sentence for an ordinary page = no suggestion', () => {
  const s = ls.sentencesOf(GESPREK);
  const hit = ls.bestSentence(['Soms is bemiddeling voor de hele familie nodig.', 'Ouders praten over familie en bemiddeling samen.'], 'familie bemiddeling');
  assert.equal(hit.match, 'partial'); assert.equal(hit.anchor, 'familie bemiddeling');
  assert.equal(ls.bestSentence(s, 'zwembad onderhoud'), null);
});

test('the Audit returns link_suggestions, uses them as the link plan and the report shows and copies them', () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/index.js'), 'utf8');
  const a = src.indexOf('async function _auditSiteHandler'), part = src.slice(a, src.indexOf("app.post('/api/audit-site'", a));
  assert.match(part, /const _auditLinks = require\('\.\/audit-link-suggestions\.cjs'\);/);
  assert.match(part, /_pageHtmlForLinks\.set\(/);
  assert.match(part, /_linkSuggestions = _auditLinks\.suggestLinks\(\{/);
  assert.match(part, /link_suggestions: _linkSuggestions,/);
  const m = src.match(/_AUDIT_CLIENT_JS_B64 = '([^']+)'/);
  const client = Buffer.from(m[1], 'base64').toString('utf8');
  assert.match(client, /id="auditLinkSuggestions"/);
  assert.match(client, /function _auditCopyLinks\(/);
});
