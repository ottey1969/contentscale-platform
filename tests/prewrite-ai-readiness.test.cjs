'use strict';
// Owner 2026-12-18: can the five AI systems reach the page, and does it give them what they cite?
const test = require('node:test'), assert = require('node:assert/strict');
const r = require('../src/prewrite-ai-readiness.cjs');
const { websitePage } = require('../src/prewrite-quality.cjs');

const ROBOTS = `# example
User-agent: *
Disallow: /wp-admin/
Allow: /wp-admin/admin-ajax.php

User-agent: GPTBot
User-agent: PerplexityBot
Disallow: /

User-agent: Claude-User
Disallow: /blog/
Allow: /blog/open-$
`;

test('robots.txt per system: the bot group wins over *, longest rule wins, Allow on a tie, wildcards', () => {
  const g = r.parseRobots(ROBOTS);
  assert.equal(r.allowed(g, 'PerplexityBot', '/blog/x/').allowed, false, 'a shared user-agent group applies to both');
  assert.equal(r.allowed(g, 'PerplexityBot', '/blog/x/').rule, 'Disallow: /');
  assert.equal(r.allowed(g, 'OAI-SearchBot', '/blog/x/').allowed, true, 'GPTBot (training) is not OAI-SearchBot (search)');
  assert.equal(r.allowed(g, 'Googlebot', '/wp-admin/x').allowed, false);
  assert.equal(r.allowed(g, 'Googlebot', '/wp-admin/admin-ajax.php').allowed, true, 'longer Allow wins');
  assert.equal(r.allowed(g, 'Claude-User', '/blog/open-').allowed, true, '$ anchors the end');
  assert.equal(r.allowed(g, 'Claude-User', '/blog/open-x').allowed, false);
  assert.equal(r.allowed(r.parseRobots('User-agent: *\nDisallow:'), 'Bingbot', '/').allowed, true, 'an empty Disallow blocks nothing');
  assert.equal(r.allowed(r.parseRobots('User-agent: *\nDisallow: /*.pdf$'), 'Bingbot', '/a/b.pdf').allowed, false);
});

test('crawler access for the five systems; a blocked index bot blocks the system, Claude also needs Googlebot (Brave)', () => {
  const a = r.crawlerAccess({ status: 200, text: ROBOTS }, 'https://example.com/blog/mindelo/');
  assert.equal(a.state, 'read'); assert.equal(a.path, '/blog/mindelo/'); assert.equal(a.url, 'https://example.com/robots.txt');
  const by = Object.fromEntries(a.systems.map(s => [s.engine, s.status]));
  assert.deepEqual(by, { google: 'allowed', chatgpt: 'allowed', perplexity: 'blocked', claude: 'partial', copilot: 'allowed' });
  const google = r.crawlerAccess({ status: 200, text: 'User-agent: Googlebot\nDisallow: /' }, 'https://example.com/x');
  assert.equal(google.systems.find(s => s.engine === 'claude').status, 'blocked', 'Brave follows Googlebot');
  assert.equal(r.crawlerAccess({ status: 404 }, 'https://example.com/x').systems.every(s => s.status === 'allowed'), true, 'no robots.txt: all allowed');
  const down = r.crawlerAccess({ status: 503 }, 'https://example.com/x');
  assert.equal(down.state, 'unreadable'); assert.ok(down.systems.every(s => s.status === 'unknown'), 'a 5xx proves nothing');
  assert.equal(r.crawlerAccess({ status: 200, text: '' }, 'not a url'), null);
});

test('first paragraph: the answer within 60 words and the first sentence confirms the question', () => {
  const ok = r.firstParagraph('The best things to do in Mindelo are the markets, Laginha Beach and live morna music. Start early.', 'mindelo cape verde things to do');
  assert.equal(ok.confirms, false, 'cape verde missing: 2 of 4 main words is not enough');
  assert.deepEqual(ok.missing, ['cape', 'verde'], 'the missing words, as the visitor typed them');
  const yes = r.firstParagraph('Things to do in Mindelo, Cape Verde: the markets, Laginha Beach and live morna music.', 'mindelo cape verde things to do');
  assert.equal(yes.ok, true);
  const long = r.firstParagraph('Things to do in Mindelo, Cape Verde. ' + 'word '.repeat(70), 'mindelo cape verde things to do');
  assert.equal(long.ok, false); assert.ok(long.words > 60);
  assert.equal(r.firstParagraph('', 'x'), null);
});

test('snippet: the title names the question, the description already gives the answer', () => {
  const answer = 'Things to do in Mindelo, Cape Verde: the markets, Laginha Beach and live morna music.';
  const good = r.snippet({ seo_title: 'Things to Do in Mindelo, Cape Verde', meta_description: 'Visit the markets, swim at Laginha Beach and hear live morna music.' }, answer, 'mindelo cape verde things to do');
  assert.deepEqual([good.titleNames, good.answers, good.ok], [true, true, true]);
  const topicOnly = r.snippet({ seo_title: 'Mindelo guide', meta_description: 'Everything you need to know about Mindelo in Cape Verde.' }, answer, 'mindelo cape verde things to do');
  assert.deepEqual([topicOnly.titleNames, topicOnly.answers], [false, false]);
});

test('author and date are read from the page itself: JSON-LD, meta and <time>; nothing is invented', () => {
  const page = websitePage('https://example.com/a/', '<html><head><meta name="author" content="Ana Lopes"><meta property="article:modified_time" content="2026-11-02T10:00:00Z">' +
    '<script type="application/ld+json">{"@type":"Article","author":{"@type":"Person","name":"Ana Lopes"}}</script></head><body><h1>A</h1><p>x</p></body></html>');
  assert.equal(page.author, 'Ana Lopes'); assert.equal(page.modified, '2026-11-02T10:00:00Z');
  const t = r.trust(page);
  assert.deepEqual([t.author, t.article, t.person], ['Ana Lopes', true, true]);
  const bare = r.trust(websitePage('https://example.com/b/', '<html><body><h1>B</h1><time datetime="2025-01-01">1 Jan</time></body></html>'));
  assert.deepEqual([bare.author, bare.modified, bare.article], ['', '2025-01-01', false]);
  assert.equal(r.trust(null).author, '', 'no page, no author');
});

test('the generator asks for an AI-ready opening and snippet, and stores crawler access', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '../src/index.js'), 'utf8');
  assert.match(src, /readinessGuide\.instructions/);
  assert.match(src, /brief\.ai_readiness=/);
});
