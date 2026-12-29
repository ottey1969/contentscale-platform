'use strict';
// Owner 2026-12-29: the free tools are closed for visitors, so the app home pages promise what visitors get now: the free
// CEO Report and a page brief by Ottmar (WhatsApp). No link to /free-pre-write or /free-growth stays on these pages.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

const PAGES = { 'public/index.html': ['Free CEO Report', '/ceo?lang=en', 'Page brief by Ottmar', 'the free CEO Report for a first review'],
  'public/nl/index.html': ['Gratis CEO Report', '/nl-ceo', 'Paginabrief door Ottmar', 'het gratis CEO Report voor een eerste beoordeling'],
  'public/es/index.html': ['CEO Report gratuito', '/es-ceo', 'Brief de página por Ottmar', 'el CEO Report gratuito para una primera revisión'] };

test('the app home pages link to the CEO Report and to Ottmar, not to the closed tools', () => {
  for (const [file, [ceo, href, brief, faq]] of Object.entries(PAGES)) {
    const s = read(file);
    assert.ok(!/\/free-(?:pre-write|growth)/.test(s), file + ' still links to a closed tool');
    assert.ok(!/>Free Growth<|>Free Pre-Write Brief</.test(s), file + ' still has a card for a closed tool');
    assert.ok(s.includes('>' + ceo + '</h3>') && s.includes('href="' + href + '"'), file + ' CEO card');
    assert.ok(s.includes('>' + brief + '</h3>') && s.includes('https://wa.me/31628073996?text='), file + ' brief card');
    assert.strictEqual(s.split(faq).length - 1, 2, file + ': the FAQ text and its JSON-LD stay identical');
  }
});
