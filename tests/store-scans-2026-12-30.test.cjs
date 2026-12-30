'use strict';
// Owner 2026-12-30: "we moeten kijken dat stores wel de juiste scans krijgen, weinig text is volgens mij normaal" — "ik
// kreeg 4 sterren maar had ook 1 kunnen zijn". The CEO report for leandrahill.store scanned a $100 gift card, scored a
// 116-word product page as "Very Limited Main Content" (GRAAF 15/50, capped at 69), asked for H2s and 250+ words, and listed
// the same product twice because its address carried "&amp;" and tracking parameters.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm');
const P = require('../src/product-page.cjs');

const productHtml = ({ name = 'Booked Blessed: The Beauty Pro Booking Policy Kit', price = '29.00', availability = 'https://schema.org/InStock', rating = null, extra = '' } = {}) => `<html><head>
<meta property="og:type" content="product">
<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': [{ '@type': 'Product', name, description: 'A ready-to-use booking policy kit for beauty professionals with deposit, cancellation and late rules.',
  image: ['a.jpg', 'b.jpg'], sku: 'BB-01', brand: { '@type': 'Brand', name: 'Leandra Hill' },
  offers: { '@type': 'Offer', price, priceCurrency: 'USD', availability }, ...(rating ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: '4.8', reviewCount: rating } } : {}) }] })}</script>
</head><body><h1>${name}</h1><p>Set clear rules for your clients.</p><button>Add to cart</button>${extra}</body></html>`;

test('a product page is recognised, with what a buyer needs', () => {
  const s = P.signals(productHtml({ rating: 12, extra: '<p>Free shipping on orders over $50. Returns accepted within 14 days.</p>' }), 'https://leandrahill.store/shop/bccf6d8d');
  assert.equal(s.isProduct, true);
  assert.equal(s.hasPrice, true); assert.equal(s.hasCurrency, true); assert.equal(s.hasAvailability, true);
  assert.equal(s.hasBrand, true); assert.equal(s.hasSku, true); assert.equal(s.reviewCount, 12);
  assert.equal(s.hasShipping, true); assert.equal(s.hasReturns, true);
  assert.ok(s.descriptionWords >= 12);
  assert.equal(s.isGiftCard, false);
  const plain = P.signals('<html><body><h1>Our services</h1><p>We repair roofs.</p></body></html>', 'https://x.example/services');
  assert.equal(plain.isProduct, false);
});

test('a gift card is recognised as a gift card', () => {
  for (const name of ["It's All About U $100 Gift Card", 'Tarjeta regalo 50 €', 'Cadeaubon 25 euro'])
    assert.equal(P.signals(productHtml({ name }), 'https://shop.example/p/1').isGiftCard, true, name);
  assert.equal(P.signals('<h1>Gift card</h1>', 'https://shop.example/products/gift-card').isGiftCard, true);
});

test('shop addresses: "&amp;" decoded, tracking parameters dropped, the same page once', () => {
  const a = P.cleanUrl('https://leandrahill.store/shop/c640fd31?pageViewSource=lib_view&amp;referrer=https%3A%2F%2Fleandrahill.store%2F&amp;show_back_button=true');
  assert.equal(a, 'https://leandrahill.store/shop/c640fd31');
  assert.equal(P.cleanUrl('https://s.example/p?utm_source=x&id=7&fbclid=1'), 'https://s.example/p?id=7');
  assert.equal(P.cleanUrl('https://s.example/p?variant=123'), 'https://s.example/p?variant=123');
});

function loadComputeScore() {
  const src = fs.readFileSync(require.resolve('../src/index.js'), 'utf8');
  const start = src.indexOf('const CONTENTSCORE_SCORING_VERSION');
  const fn = src.indexOf('function computeScore(', start);
  const end = src.indexOf('\nreturn result;\n}', fn) + '\nreturn result;\n}'.length;
  const ctx = { console: { log() {}, warn() {}, error() {} }, URL, CONTENTSCORE_SCANNER_VERSION: 'test' };
  vm.createContext(ctx);
  vm.runInContext(src.slice(start, end) + '\nthis.computeScore=computeScore;this.version=CONTENTSCORE_SCORING_VERSION;', ctx);
  return { computeScore: ctx.computeScore, version: ctx.version };
}
// The page of the report: 116 words, one H1, no H2, two images, schema and canonical.
const shopPage = { wordCount: 116, statsFound: 2, h1Count: 1, h1VisibleCount: 1, h1Text: 'Booked Blessed: The Beauty Pro Booking Policy Kit', h2Count: 0, listItemCount: 0,
  metaTitleLength: 50, metaDescriptionLength: 120, hasCanonical: true, hasMetaViewport: true, hasSchema: true, images: 2, imagesWithAlt: 2, hasOpenGraph: true, robotsMeta: [] };

test('a good product page with little text scores as a good product page, not as thin content', () => {
  const { computeScore, version } = loadComputeScore();
  assert.notEqual(version, 'graaf-page-type-v3-critical-cap-2026.11.28', 'new scoring version: product scores are never compared with older ones');
  const product = P.signals(productHtml({ rating: 12, extra: '<p>Free shipping. Returns within 14 days.</p>' }), 'https://leandrahill.store/shop/b');
  const r = computeScore('https://leandrahill.store/shop/bccf6d8d', { ...shopPage, product });
  assert.equal(r.page_type, 'product');
  assert.ok(r.score >= 75, 'score ' + r.score);
  assert.equal(r.score_cap.applied, false);
  const titles = r.recommendations.all.map(x => x.title).join(' | ');
  assert.doesNotMatch(titles, /Very Limited Main Content|Content Depth|Real-World Proof|Decide Whether This Product Page Should Exist/);
  const before = computeScore('https://leandrahill.store/shop/bccf6d8d', { ...shopPage });
  assert.ok(before.score < r.score, 'without product signals it is scored as before: ' + before.score);
});

test('a product page without price, reviews or shipping information gets those as recommendations', () => {
  const { computeScore } = loadComputeScore();
  const product = P.signals(productHtml({ price: '', availability: '' }), 'https://s.example/p');
  const r = computeScore('https://s.example/p', { ...shopPage, product });
  const titles = r.recommendations.all.map(x => x.title).join(' | ');
  assert.match(titles, /price/i);
  assert.match(titles, /review/i);
  assert.match(titles, /shipping|returns/i);
  assert.ok(r.score < 75, String(r.score));
});

test('a product page without a description is still capped', () => {
  const { computeScore } = loadComputeScore();
  const product = P.signals(productHtml().replace(/"description":"[^"]*",/, ''), 'https://s.example/p');
  const r = computeScore('https://s.example/p', { ...shopPage, wordCount: 8, product });
  assert.ok(r.score_cap.reasons.includes('NO_PRODUCT_DESCRIPTION'));
  assert.ok(r.score <= 69, String(r.score));
});

test('the scanner, the page choice and the CEO report use the product signals', () => {
  const src = fs.readFileSync(require.resolve('../src/index.js'), 'utf8');
  assert.match(src, /const _productPage = require\('\.\/product-page\.cjs'\);/);
  const paste = src.slice(src.indexOf("app.post('/api/scan/paste'"), src.indexOf("app.post('/api/scan/paste'") + 30000);
  assert.match(paste, /product: _productPage\.signals\(/);
  const live = src.slice(src.indexOf("app.post('/api/scan', async"), src.indexOf("app.post('/api/scan', async") + 40000);
  assert.match(live, /analysis\.product = _productPage\.signals\(/);
  const sel = src.slice(src.indexOf('function _pqsSelectorScore('), src.indexOf('function _pqsSelectorScore(') + 6000);
  assert.match(sel, /_productPage\.signals\(/);
  assert.match(sel, /isGiftCard/);
  const pick = src.slice(src.indexOf('async function _pqsSelectBestScanPage('), src.indexOf('async function _pqsSelectBestScanPage(') + 3000);
  assert.match(pick, /_productPage\.cleanUrl\(/);
});

// Live 2026-12-30 (leandrahill.store is a Beacons shop): a digital kit ("Download instantly", "delivered to your inbox"),
// the price on the Product as priceSpecification and an Offer without @type, a return policy in the Offer.
test('a digital product: delivery by download counts, the Beacons price and return policy are read', () => {
  const ld = [{ '@context': 'schema.org', '@type': 'Product', name: 'Booking Policy Kit', description: 'Get this product delivered directly to your inbox!',
    image: ['k.webp'], brand: { '@type': 'Brand', name: 'shop' }, priceSpecification: { '@type': 'PriceSpecification', price: '27.00', priceCurrency: 'USD' },
    offers: { availability: 'schema.org/InStock', hasMerchantReturnPolicy: { returnPolicyCategory: 'schema.org/MerchantReturnNotPermitted' } }, aggregateRating: { '@type': 'AggregateRating', ratingValue: 5, reviewCount: 1 } }];
  const html = '<html><head><meta property="og:type" content="website"><script type="application/ld+json">' + JSON.stringify(ld) + '</script></head><body><h1>Booking Policy Kit</h1><p>$27</p><button>Buy now</button><p>Download instantly, fill in your details, and start using it today.</p></body></html>';
  const s = P.signals(html, 'https://shop.example/shop/abc');
  assert.equal(s.isProduct, true);
  assert.equal(s.hasPrice, true, 'price on the Product');
  assert.equal(s.hasCurrency, true);
  assert.equal(s.hasAvailability, true);
  assert.equal(s.hasReturns, true);
  assert.equal(s.hasShipping, true, 'a download is the delivery');
  assert.equal(s.reviewCount, 1);
});

// Live 2026-12-30 (allbirds.com, Shopify + Yotpo): the rating is a separate JSON-LD block (AggregateRating with
// itemReviewed Product), not on the ProductGroup; the scan said "Show Customer Reviews" on a page with 4.6 stars.
test('a rating in a separate review block counts', () => {
  const group = { '@context': 'https://schema.org', '@type': 'ProductGroup', name: "Men's Dasher NZ", description: 'A running shoe made with natural materials for everyday runs and walks.', brand: { '@type': 'Brand', name: 'Allbirds' }, productGroupID: '1',
    hasVariant: [{ '@type': 'Product', sku: 'A1', offers: { '@type': 'Offer', price: '135.00', priceCurrency: 'USD', availability: 'https://schema.org/InStock' } }] };
  const rating = { aggregateRating: { '@type': 'AggregateRating', itemReviewed: { '@type': 'Product', name: "Men's Dasher NZ" }, ratingValue: '4.6', reviewCount: '312' } };
  const html = '<script type="application/ld+json">' + JSON.stringify(group) + '</script><script type=\'application/ld+json\'>' + JSON.stringify(rating) + '</script><h1>Dasher</h1>';
  const s = P.signals(html, 'https://www.allbirds.com/products/mens-dasher-nz-blizzard');
  assert.equal(s.isProduct, true);
  assert.equal(s.reviewCount, 312);
  assert.equal(s.hasPrice, true);
});

// Live 2026-12-30 (porterandyork.com, WooCommerce): a long product page was asked for a table of contents.
test('a long product page is never asked for a table of contents', () => {
  const { computeScore } = loadComputeScore();
  const product = P.signals(productHtml({ rating: 3, extra: '<p>Shipping and returns policy.</p>' }), 'https://s.example/product/steak/');
  const r = computeScore('https://s.example/product/steak/', { ...shopPage, wordCount: 1100, h2Count: 6, hasTOC: false, product });
  assert.doesNotMatch(r.recommendations.all.map(x => x.title).join(' | '), /Table of Contents/);
});
