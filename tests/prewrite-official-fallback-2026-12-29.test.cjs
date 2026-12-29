'use strict';
// Owner 2026-12-29 (free Pre-Write, perfectroofingteam.com, "How often should you get a roof inspection in New Jersey?"):
// all 17 sites the AI systems cited were roofers, so the list section had no page to link to; and the brief proposed a
// description that only named the topic, which its own check then rejected.
const test = require('node:test'), assert = require('node:assert/strict');
const LS = require('../src/prewrite-list-section.cjs'), lab = require('../src/ai-writer-lab.cjs');
const view = require('../src/prewrite-writer-view.cjs');

test('a point without links gets the official pages of the brief search; never a competitor, forum or document', () => {
  const ok = u => lab.isOfficialLink(u) && !lab.isForum(u) && !lab.isDocument(u);
  const cands = [{ exact_url: 'https://www.fema.gov/roof-inspection', source_type: 'official_search' }, { exact_url: 'https://summitcrestroofing.com/blog' },
    { exact_url: 'https://www.nj.gov/dca/codes/guide.pdf' }, { exact_url: 'https://www.nj.gov/dca/codes/' }, { exact_url: 'https://www.fema.gov/roof-inspection' }];
  const pts = LS.withOfficial([{ point: 'Inspect once a year', links: [] }, { point: 'After storms', links: [{ url: 'https://www.weather.gov/x', host: 'weather.gov' }] }], cands, ok);
  assert.deepEqual(pts[0].links.map(l => l.url), ['https://www.fema.gov/roof-inspection', 'https://www.nj.gov/dca/codes/']);
  assert.equal(pts[0].links[0].official, true);
  assert.deepEqual(pts[1].links.map(l => l.url), ['https://www.weather.gov/x'], 'a point with its own links keeps them');
  assert.deepEqual(LS.pagesToRead(pts), ['https://www.fema.gov/roof-inspection', 'https://www.weather.gov/x', 'https://www.nj.gov/dca/codes/']);
  assert.equal(LS.withOfficial(pts, [{ exact_url: 'https://summitcrestroofing.com/' }], ok), pts, 'nothing official found: unchanged');
  const src = require('fs').readFileSync(require.resolve('../src/index.js'), 'utf8');
  // Since 2026-12-29 (mediation) official top-10 pages come first and go to every point.
  // Since 2026-12-29 (burn-out, owner approved) also top-10 pages the classification calls neutral; official pages always.
  assert.match(src, /const _lsTopOfficial=_lsMod\.topSources\(\(typeof top10!=='undefined'\?top10:\[\]\)\.map\(r=>r&&r\.url\),brief\.link_rivals\);/);
  assert.deepEqual(LS.topSources(['https://www.fema.gov/roof-inspection', 'https://summitcrestroofing.com/blog'], { ok: false }), ['https://www.fema.gov/roof-inspection']);
  assert.match(src, /_lsMod\.withOfficial\(\(require\('\.\/prewrite-writer-view\.cjs'\)\.build\(brief,\{language\}\)\.ai\|\|\{\}\)\.points\|\|\[\],\s*\[\.\.\._lsTopOfficial\.map/);
});

test('the description gives the answer: the first sentence of the direct answer when it only named the topic', () => {
  const b = { language: 'en', keyword: 'how often should you get a roof inspection in new jersey',
    meta_package: { seo_title: 'How Often to Inspect Your Roof in New Jersey', meta_description: 'Discover the ideal frequency for roof inspections in New Jersey. Learn when to schedule checks and what to look for after storms.', h1: 'h' },
    opening_passage: { direct_answer: 'In New Jersey, get a professional roof inspection at least once a year, ideally in spring or fall. After major storms, inspect right away.' } };
  const v = view.build(b, { language: 'en' });
  assert.equal(v.meta.description, 'In New Jersey, get a professional roof inspection at least once a year, ideally in spring or fall.');
  const row = v.ready.find(x => /Title and description/.test(x.check));
  assert.equal(row.status, 'ok', JSON.stringify(row));
  const good = { ...b, meta_package: { ...b.meta_package, meta_description: 'Get a professional roof inspection at least once a year, ideally in spring or fall, and after every major storm.' } };
  assert.equal(view.build(good, { language: 'en' }).meta.description, good.meta_package.meta_description, 'a description that answers stays');
  const long = { ...b, opening_passage: { direct_answer: 'In New Jersey, it is generally recommended to get a professional roof inspection at least once a year, with many experts advising twice-yearly checks in spring and fall. More.' } };
  const d = view.build(long, { language: 'en' }).meta.description;
  assert.equal(d,b.meta_package.meta_description,'no complete answer sentence fits; retain the original draft, not a clipped claim');
  assert.ok(d.length <= 155 && !d.endsWith('…'), d);
  assert.equal(view.build(long,{language:'en'}).ready.find(x=>/Title and description/.test(x.check)).status,'fix');
});

// Live 2026-12-29 (nl.contentscale.site, "Hoe verbeter ik mijn CTR in Google Search Console?"): the fallback chose three
// support.google.com help pages, none gave usable text, and the list section stayed empty.
test('readable documentation first: Search Central before help pages, one help page at most, up to five', () => {
  const ok = u => lab.isOfficialLink(u);
  const c = ['https://support.google.com/webmasters/answer/7042828?hl=nl', 'https://support.google.com/webmasters/answer/9133276?hl=nl',
    'https://www.nj.gov/x', 'https://developers.google.com/search/docs/appearance/snippet', 'https://support.google.com/webmasters/answer/10267942',
    'https://developers.google.com/search/docs/appearance/title-link', 'https://www.fema.gov/a', 'https://www.usa.gov/b'].map(exact_url => ({ exact_url }));
  assert.deepEqual(LS.withOfficial([{ point: 'p', links: [] }], c, ok)[0].links.map(l => l.url), ['https://developers.google.com/search/docs/appearance/snippet',
    'https://developers.google.com/search/docs/appearance/title-link', 'https://www.nj.gov/x', 'https://www.fema.gov/a', 'https://www.usa.gov/b']);
  assert.deepEqual(LS.withOfficial([{ point: 'p', links: [] }], c.slice(0, 2), ok)[0].links.map(l => l.url), ['https://support.google.com/webmasters/answer/7042828?hl=nl'], 'only help pages: one');
});

test('a sentence said again in other words goes; different sentences stay', () => {
  const PLAIN = require('../src/prewrite-plain-language.cjs');
  const t = "Uw CTR in Google Search Console verbeteren doet u door het Prestaties-rapport te analyseren en uw zoekresultaten te optimaliseren. Identificeer pagina's met veel vertoningen en een lage CTR, en pas vervolgens uw titels en meta-omschrijvingen aan. Optimaliseer uw titels en meta-omschrijvingen, zoals beschreven in het Prestaties-rapport, om aantrekkelijker te worden voor zoekers.";
  assert.equal(PLAIN.dropRepeats(t, () => false), "Uw CTR in Google Search Console verbeteren doet u door het Prestaties-rapport te analyseren en uw zoekresultaten te optimaliseren. Identificeer pagina's met veel vertoningen en een lage CTR, en pas vervolgens uw titels en meta-omschrijvingen aan.");
  for (const keep of ['The best things to do in Mindelo include the historic center, the markets, Laginha Beach and live morna music. With one day, combine the markets in the morning, the beach in the afternoon and music at night.',
    'In New Jersey, get a professional roof inspection at least once a year, ideally in spring or fall. After major storms, inspect right away.'])
    assert.equal(PLAIN.dropRepeats(keep, () => false), keep);
});

test('trade press stays neutral even when it sells courses', () => {
  assert.match(lab.classifyPrompt({ question: 'q?', business: 'B', hosts: ['frankwatching.com'], language: 'nl' }), /trade press \(also when they sell events or courses: Search Engine Land, Search Engine Journal, Frankwatching, Marketingfacts\)/);
});

// Owner 2026-12-29 ("bouwen"): a Singapore government page led the list of a Dutch page on verzoening.
test('the search country first: its own domains, then pages without a country, then other countries', () => {
  assert.deepEqual(['https://familyassist.msf.gov.sg/x', 'https://www.learnit.nl/b', 'https://www.verywellmind.com/c', 'https://www.rijksoverheid.nl/a', 'https://brainapps.io/x']
    .map(u => view.marketFit(u, 'nl')), [2, 0, 1, 0, 1]);
  assert.equal(view.marketFit('https://www.gov.uk/x', 'gb'), 0); assert.equal(view.marketFit('https://x.example/', ''), 1);
  const merge = require('../src/prewrite-ai-merge.cjs');
  const o = (engine, a, urls) => ({ engine, checked: true, validation_status: 'valid', answer_excerpt: a, source_urls: urls });
  const b = { language: 'nl', keyword: 'hoe kies je voor verzoening in een conflict', search_scope: { country: 'nl' }, definitive_outline: [{ h2: 'Afstand nemen', purpose: 'x', cover: ['pauze'] }] };
  b.ai_answer_merge = merge.resolve({ points: [{ point: 'Neem afstand om te kalmeren bij ruzie', h2: 'Afstand nemen', sources: [{ engine: 'perplexity', excerpt: 'Neem afstand om te kalmeren' }] }] },
    [o('perplexity', 'Neem afstand om te kalmeren wanneer de ruzie oploopt.', ['https://familyassist.msf.gov.sg/x', 'https://www.verywellmind.com/c', 'https://www.grenswijs.nl/z'])], b.definitive_outline);
  assert.deepEqual(view.build(b, { language: 'nl' }).ai.points[0].links.map(l => l.host), ['grenswijs.nl', 'verywellmind.com', 'familyassist.msf.gov.sg']);
  const ok = u => lab.isOfficialLink(u);
  assert.deepEqual(LS.withOfficial([{ point: 'p', links: [] }], ['https://www.usa.gov/b', 'https://www.rijksoverheid.nl/a'].map(exact_url => ({ exact_url })), ok, 5, 'nl')[0].links.map(l => l.url),
    ['https://www.rijksoverheid.nl/a', 'https://www.usa.gov/b']);
});
