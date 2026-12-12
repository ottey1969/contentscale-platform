'use strict';
// Owner 2026-12-12: "deze moet dan ook op owner pagina en de pagina moet knoppen animatie hebben ... en de site scant niet ...
// op de owner op alfabetische volgorde". The Site Audit (/audit) was missing from the owner overview, the cards were in no
// order and their buttons had no animation; the public scanner showed "SCAN RESPONSE INVALID — security or anti-bot page
// received" for a site whose firewall showed a security check, and the NL/ES pages showed their scan errors in English.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const request = require('supertest');
const KEY = 'owner-audit-secret-0123456789abcd';
process.env.GROWTH_FREE_ADMIN_KEY = KEY;
const { sign } = require('../src/owner-session.cjs');
const { registerOwnerOverview, AREAS } = require('../src/owner-overview.cjs');

test('the owner overview lists the Site Audit, all cards in alphabetical order', async () => {
  const audit = AREAS.find(a => a.url === '/audit');
  assert.ok(audit, 'Site Audit card'); assert.equal(audit.name, 'Site Audit');
  const names = AREAS.map(a => a.name);
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' })));
  const app = express(); registerOwnerOverview(app, null);
  const exp = Date.now() + 3600000, cookie = 'gf_admin=' + exp + '.' + sign(KEY, String(exp));
  const html = (await request(app).get('/owner').set('Cookie', cookie)).text;
  const shown = [...html.matchAll(/<section class="card" id="area-[^"]+"><h2>([^<]+)<\/h2>/g)].map(m => m[1].replace(/&amp;/g, '&'));
  assert.deepEqual(shown, names);
  assert.ok(shown.includes('Site Audit'));
});

test('the owner overview buttons are animated, and still when motion is reduced', async () => {
  const app = express(); registerOwnerOverview(app, null);
  const exp = Date.now() + 3600000, cookie = 'gf_admin=' + exp + '.' + sign(KEY, String(exp));
  const html = (await request(app).get('/owner').set('Cookie', cookie)).text;
  assert.match(html, /\.go\{[^}]*transition:[^}]*transform/);
  assert.match(html, /\.go:hover\{[^}]*transform:translateY\(-2px\)/);
  assert.match(html, /\.go:active\{[^}]*transform:/);
  assert.match(html, /\.go:before\{[^}]*linear-gradient/);
  assert.match(html, /\.go:focus-visible\{[^}]*outline/);
  assert.match(html, /@media\(prefers-reduced-motion:reduce\)\{[^}]*\.go/);
});

test('a security or anti-bot page gets a clear message in the language of the scanner page', () => {
  const pages = { 'public/index.html': /security check instead of the page/, 'public/unified-scan-page.html': /security check instead of the page/,
    'public/nl/index.html': /beveiligingscontrole in plaats van de pagina/, 'public/es/index.html': /control de seguridad en lugar de la página/ };
  for (const [file, message] of Object.entries(pages)) {
    const src = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
    assert.match(src, /const isSecurity = \/anti-bot\|security page\|invalid_response\|captcha\|challenge\/i\.test\(errMsg\);/, file);
    assert.match(src, message, file);
    if (file.includes('/nl/')) { assert.doesNotMatch(src, /This website is blocking automated scanners/); assert.match(src, /Opnieuw scannen/); }
    if (file.includes('/es/')) { assert.doesNotMatch(src, /This website is blocking automated scanners/); assert.match(src, /Volver a escanear/); }
  }
});
