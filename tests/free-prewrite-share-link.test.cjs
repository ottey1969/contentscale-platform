'use strict';
// Owner 2026-12-20: "als ik de link doorstuur moet het verschijnen". An owner link (?owner_id=) works only with the owner
// session (12 hours), so a forwarded link showed "Research could not be completed". The owner makes a share link: a new
// private key whose hash is stored; anyone with the link reads the brief, nothing else (no approve, publish or edit).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const request = require('supertest');
const KEY = 'share-link-secret-0123456789abcdef';
process.env.GROWTH_FREE_ADMIN_KEY = KEY;
const { sign } = require('../src/owner-session.cjs');
const { registerFreePrewrite } = require('../src/free-prewrite.cjs');
const cookie = (exp = Date.now() + 3600000) => 'gf_admin=' + exp + '.' + sign(KEY, String(exp));
const sha = v => crypto.createHash('sha256').update(v).digest('hex');

const BRIEF = { id: 141, status: 'open', keyword: 'mindelo cape verde things to do', language: 'en', region: 'us', public_site: null,
  brief_json: { research_only: true, keyword: 'mindelo cape verde things to do' }, published_url: null, created_at: new Date('2026-12-19T15:42:35Z') };
const shares = new Map(), seen = [];
const pool = { query: async (sql, params = []) => {
  seen.push(sql);
  if (/CREATE TABLE IF NOT EXISTS free_prewrite_share_keys/.test(sql)) return { rows: [] };
  if (/INSERT INTO free_prewrite_share_keys/.test(sql)) { shares.set(params[0], params[1]); return { rows: [], rowCount: 1 }; }
  if (/DELETE FROM free_prewrite_share_keys/.test(sql)) { for (const [k, v] of shares) if (v === params[0]) shares.delete(k); return { rows: [] }; }
  if (/^\s*DELETE FROM prewrite_briefs/.test(sql)) return { rows: [], rowCount: params[0] === BRIEF.id ? 1 : 0 };
  if (/JOIN free_prewrite_share_keys/.test(sql)) return { rows: shares.get(params[0]) === BRIEF.id ? [BRIEF] : [] };
  if (/FROM prewrite_briefs/.test(sql) && /WHERE id=\$1/.test(sql)) return { rows: params[0] === BRIEF.id ? [BRIEF] : [] };
  return { rows: [] };
} };
function app() { const a = express(); a.use(express.json()); a.use(express.static(path.join(__dirname, '..', 'public'))); registerFreePrewrite(a, pool); return a; }

test('share link: only the owner makes one; anyone with it reads the brief, without the owner session', async () => {
  const a = app();
  await request(a).post('/api/free-pre-write/owner/briefs/141/share').expect(404);
  await request(a).post('/api/free-pre-write/owner/briefs/999/share').set('Cookie', cookie()).set('X-Owner-Edit', '1').expect(404);
  await request(a).post('/api/free-pre-write/owner/briefs/141/share').set('Cookie', cookie()).set('Sec-Fetch-Site', 'cross-site').set('X-Owner-Edit', '1').expect(404);
  const made = (await request(a).post('/api/free-pre-write/owner/briefs/141/share').set('Cookie', cookie()).set('X-Owner-Edit', '1').expect(200)).body;
  const m = /^\/free-pre-write\/r\?lang=en#([a-f0-9]{64})$/.exec(made.url);
  assert.ok(m, made.url);
  assert.ok(shares.has(sha(m[1])) && ![...shares.keys()].includes(m[1]), 'only the hash of the key is stored');
  // Forwarded: no cookie at all.
  const read = (await request(a).get('/api/free-pre-write/result').set('Authorization', 'Bearer ' + m[1]).expect(200)).body;
  assert.equal(read.keyword, 'mindelo cape verde things to do');
  assert.equal(read.shared_view, true);
  assert.ok(!read.owner_view && !read.owner_edit, 'no owner powers');
  // Reading only: approve and the other actions do not take a share key.
  await request(a).post('/api/free-pre-write/approve').set('Authorization', 'Bearer ' + m[1]).send({ text: 'x'.repeat(300) }).expect(404);
  // A wrong key reads nothing.
  await request(a).get('/api/free-pre-write/result').set('Authorization', 'Bearer ' + 'f'.repeat(64)).expect(404);
});

test('deleting a brief deletes its share links', async () => {
  const a = app();
  const made = (await request(a).post('/api/free-pre-write/owner/briefs/141/share').set('Cookie', cookie()).set('X-Owner-Edit', '1').expect(200)).body;
  const key = made.url.split('#')[1];
  await request(a).post('/api/free-pre-write/owner/briefs/141/delete').set('Cookie', cookie());
  assert.ok(seen.some(s => /DELETE FROM free_prewrite_share_keys/.test(s)));
  assert.ok(!shares.has(sha(key)));
});

test('the owner list and the owner report offer "Share link"', async () => {
  const src = require('node:fs').readFileSync(path.join(__dirname, '..', 'src', 'free-prewrite.cjs'), 'utf8');
  assert.match(src, /data-share="\$\{b\.id\}"/, 'a Share button per brief in the owner list');
  const js = require('node:fs').readFileSync(path.join(__dirname, '..', 'public', 'free-prewrite.js'), 'utf8');
  assert.match(js, /\/owner\/briefs\/'\+ownerId\+'\/share'/, 'the owner report makes a share link for this brief');
  assert.match(js, /if \(result\.shared_view\) document\.body\.classList\.add\('shared-view'\)/);
  assert.match(src, /body\.shared-view #approve/, 'a share link shows no approve or publish');
});
