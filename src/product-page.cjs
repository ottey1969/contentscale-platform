'use strict';
// Product pages of a shop (owner 2026-12-30: "we moeten kijken dat stores wel de juiste scans krijgen, weinig text is
// volgens mij normaal"). Read from the HTML only: Product structured data, og:type product, a buy button, and the words a
// buyer looks for (shipping, returns). The scanner scores a product page on what a buyer needs, not on word count.

const arr = x => Array.isArray(x) ? x : x == null ? [] : [x];
const strip = h => String(h || '').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>/gi, ' ')
  .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, "'").replace(/\s+/g, ' ').trim();
const words = t => String(t || '').split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w)).length;
const types = n => arr(n && n['@type']).map(String);

function jsonLd(html) {
  const out = [];
  for (const m of String(html || '').matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { out.push(JSON.parse(m[1].trim())); } catch (e) { /* skip broken block */ }
  }
  return out;
}
// Every node of the structured data, also inside @graph, mainEntity and offers.
function nodes(data, depth = 0, list = []) {
  if (!data || depth > 8) return list;
  if (Array.isArray(data)) { for (const x of data) nodes(x, depth + 1, list); return list; }
  if (typeof data !== 'object') return list;
  if (data['@type']) list.push(data);
  for (const [k, v] of Object.entries(data)) if (k !== '@type' && v && typeof v === 'object') nodes(v, depth + 1, list);
  return list;
}

const GIFT = /\b(?:gift\s*-?\s*cards?|gift\s*certificates?|e-?gift|tarjetas?\s+(?:de\s+)?regalo|vales?\s+(?:de\s+)?regalo|cheques?\s+regalo|cadeau(?:bon|kaart)s?|kadobon|geschenkgutschein|gutschein|carte\s+cadeau)\b/i;
// A digital product is delivered by download or e-mail (live 2026-12-30, leandrahill.store: "Download instantly",
// "delivered directly to your inbox"): that is its delivery information.
const SHIPPING = /\b(?:shipping|deliver(?:y|ed)|dispatch|ships?\s+(?:in|within|to)|instant(?:ly)?\s+download|download(?:able)?\s+(?:instantly|immediately|now)|download\s+instantly|to\s+your\s+inbox|env[ií]os?|entrega|descarga\s+(?:inmediata|instantánea)|verzend\w*|bezorg\w*|levering|lever(?:tijd|ing)|direct\s+downloaden|versand|sofort\s+herunterladen|livraison|t[ée]l[ée]chargement\s+imm[ée]diat)\b/i;
const RETURNS = /\b(?:returns?|refunds?|exchanges?|devoluci[oó]n(?:es)?|reembolsos?|cambios|retour\w*|terugsturen|ruil\w*|r[uü]ckgabe|widerruf|remboursement)\b/i;
const BUY = /\b(?:add\s+to\s+(?:cart|bag|basket)|buy\s+now|a[ñn]adir\s+al\s+carrito|comprar(?:\s+ahora)?|in\s+(?:de\s+)?winkel(?:wagen|mand)|bestel\s+nu|in\s+den\s+warenkorb|ajouter\s+au\s+panier)\b/i;

function signals(html, url = '') {
  const h = String(html || '');
  const all = nodes(jsonLd(h));
  const product = all.find(n => types(n).some(t => /^(?:Product|ProductGroup|IndividualProduct|ProductModel|Book|Vehicle)$/.test(t)));
  const offers = product ? nodes(product.offers || product.hasVariant || []).filter(n => types(n).some(t => /Offer$/.test(t))) : [];
  if (product && !offers.length && product.offers && typeof product.offers === 'object') offers.push(product.offers);
  const ogProduct = /<meta\b[^>]*property=["']og:type["'][^>]*content=["'](?:og:)?product(?:\.item)?["']/i.test(h) || /<meta\b[^>]*content=["'](?:og:)?product["'][^>]*property=["']og:type["']/i.test(h);
  const metaPrice = /<meta\b[^>]*property=["'](?:product|og):price:amount["'][^>]*content=["'][\d.,]+["']/i.test(h);
  const text = strip(h);
  const buy = BUY.test(text);
  // The price in an Offer, or on the Product itself as priceSpecification (Beacons shops).
  const spec = n => arr(n && n.priceSpecification).some(p => p && p.price != null && String(p.price).trim() !== '');
  const price = offers.some(o => String(o.price ?? o.lowPrice ?? o.highPrice ?? '').trim() !== '' || spec(o)) || spec(product) || metaPrice;
  const isProduct = !!product || ogProduct || (metaPrice && buy);
  const rating = product && product.aggregateRating || {};
  // Review apps (Yotpo, Judge.me, Okendo) publish the rating as a separate block (live 2026-12-30, allbirds.com): every
  // AggregateRating and Review of the page counts, not only the one on the Product.
  const ratings = [rating, ...all.filter(n => types(n).includes('AggregateRating'))];
  const reviewCount = Math.max(0, ...ratings.map(r => Math.max(Number(r && r.reviewCount) || 0, Number(r && r.ratingCount) || 0)),
    arr(product && product.review).length, all.filter(n => types(n).includes('Review')).length);
  const name = String(product && product.name || (h.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || '').replace(/<[^>]+>/g, ' ').trim();
  let path = ''; try { path = decodeURIComponent(new URL(url).pathname); } catch (e) { path = ''; }
  const description = String(product && product.description || '');
  return {
    isProduct,
    isGiftCard: GIFT.test(name) || GIFT.test(path.replace(/[-_/]+/g, ' ')),
    hasProductSchema: !!product,
    hasOffer: offers.length > 0,
    hasPrice: price,
    hasCurrency: offers.some(o => !!(o.priceCurrency || arr(o.priceSpecification).some(p => p && p.priceCurrency))) || arr(product && product.priceSpecification).some(p => p && p.priceCurrency),
    hasAvailability: offers.some(o => !!o.availability),
    hasBrand: !!(product && product.brand),
    hasSku: !!(product && (product.sku || product.gtin || product.gtin8 || product.gtin12 || product.gtin13 || product.gtin14 || product.mpn)),
    reviewCount,
    imageCount: arr(product && product.image).length,
    descriptionWords: words(description),
    hasShipping: SHIPPING.test(text) || offers.some(o => o.shippingDetails),
    hasReturns: RETURNS.test(text) || offers.some(o => o.hasMerchantReturnPolicy) || !!(product && product.hasMerchantReturnPolicy),
    hasBuyButton: buy,
  };
}

// Shop addresses carry tracking: "&amp;" from HTML attributes and parameters that do not change the page
// (live CEO report 2026-12-28: ?pageViewSource=lib_view&amp;referrer=…&amp;show_back_button=true, the same page twice).
const TRACKING = /^(?:utm_[a-z_]+|gclid|gbraid|wbraid|fbclid|msclkid|mc_cid|mc_eid|yclid|igshid|srsltid|_ga|_gl|ref|ref_|referrer|referer|source|pageviewsource|show_back_button|_pos|_sid|_ss|_psq|_fid|_bt|spm|si)$/i;
function cleanUrl(raw) {
  try {
    const u = new URL(String(raw || '').trim().replace(/&amp;/gi, '&').replace(/&#38;/g, '&'));
    for (const k of [...u.searchParams.keys()]) if (TRACKING.test(k.replace(/^amp;/i, ''))) u.searchParams.delete(k);
    u.hash = '';
    return u.toString().replace(/\?$/, '');
  } catch (e) { return String(raw || ''); }
}

module.exports = { signals, cleanUrl, GIFT };
