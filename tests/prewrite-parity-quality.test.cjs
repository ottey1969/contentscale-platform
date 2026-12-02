'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const quality = require('../src/prewrite-quality.cjs');

const scan = 'https://publisher.example/nl/seo-scan/';
const services = 'https://publisher.example/nl/diensten/';
const homepage = 'https://publisher.example/nl/';
const topic = 'Wat kost SEO advies?';
const scanHtml = '<h1>SEO scan</h1><p>Controleer de SEO van je website.</p><form><input name="url" type="url"><button>Start de scan</button></form>';
const servicesHtml = '<h1>SEO advies en diensten</h1><h2>SEO advies op aanvraag</h2><p>Prijzen voor SEO advies op aanvraag.</p>';
const site = [quality.websitePage(scan, scanHtml), quality.websitePage(services, servicesHtml)];

test('PWB-01 — find mixed interactive and informational intent in the SEO check SERP', () => {
  const rows = [
    { url: 'https://first.example/seo-check/', title: 'Gratis SEO checker', snippet: 'Vul je URL in en start de scan' },
    { url: 'https://second.example/tool/', title: 'Website SEO checker', snippet: 'Enter your URL to check your website' },
    { url: 'https://third.example/guide/', title: 'Wat is SEO? Een gids', snippet: 'Uitleg en tips voor beginners' }
  ];
  const intent = quality.serpFormats(rows);
  assert.equal(intent.primary, 'interactive_tool');
  assert.equal(intent.secondary, 'editorial_help');
  assert.equal(quality.serpFormats([]).primary, null);
});

test('PWB-02 — find the first-party SEO scan from the live page and avoid calling a guide a tool', () => {
  assert.deepEqual(quality.firstPartyOffers('seo check', site).map(x => x.url), [scan]);
  assert.equal(quality.websitePage(homepage, '<h1>SEO checker explained</h1><p>Learn about scanners.</p>').type, 'content');
});

test('PWB-03 — keep competitor research outside the writer handoff', () => {
  const brief = { keyword: 'seo check', competitor_table: [{ domain: 'rival.example' }],
    opening_passage: { direct_answer: 'Try Rival.example https://rival.example/seo-scan/' },
    definitive_outline: [{ h2: 'How to use the scan' }], external_link_targets: [{ exact_url: 'https://rival.example/seo-scan/' }] };
  const writer = quality.writerBrief(brief);
  assert.doesNotMatch(JSON.stringify(writer), /rival\.example/i);
  assert.equal(brief.competitor_table.length, 1);
  assert.equal(writer.definitive_outline[0].h2, 'How to use the scan');
  assert.deepEqual(quality.writerBrief({ website_evidence: { origin: homepage }, first_party_offers: [{ url: scan }],
    competitor_table: [{ exact_url: scan, domain: 'publisher.example' }] }).first_party_offers, [{ url: scan }]);

});

test('PWB-04 — a discovered URL is not a verified source for the claimed statement', () => {
  const url = 'https://source.example/report/';
  const targets = [{ exact_url: url, supports_claim: 'Traffic rose 38%' }, { exact_url: url, supports_claim: 'Traffic rose 18%' }];
  assert.deepEqual(quality.verifiedSourceTargets(targets, new Map([[url, { text: 'Traffic rose 18% after the change.' }]])), [targets[1]]);
  assert.deepEqual(quality.verifiedSourceTargets(targets, new Map()), []);
});

test('PWB-05 — /diensten/ is a same-intent candidate for the Dutch price question based on visible content', () => {
  assert.equal(quality.contentMatch(topic, site, { region: 'nl' }).url, services);
  assert.equal(quality.contentMatch(topic, site, { region: 'es' }), null);
  assert.equal(quality.contentMatch('Hoe werkt SEO?', site, { region: 'nl' }), null);
});

test('PWB-06 — ask for essential pricing evidence and retain the quoted-only policy', () => {
  assert.equal(quality.missingInformation(topic, []).state, 'needs_input');
  const quote = quality.missingInformation(topic, [site[1]]);
  assert.equal(quote.state, 'complete');
  assert.equal(quote.pricing, 'on_request');
  const surfaces = { opening_passage: { direct_answer: 'A meaningful answer on request.' }, ai_answer: { direct_answer: 'Different advice.' } };
  quality.alignOpening(surfaces);
  assert.equal(surfaces.ai_answer.direct_answer, surfaces.opening_passage.direct_answer);
});

test('PWB-07 — indistinguishable unscheduled CREATEs need review; a separate market stays independent', () => {
  const plan = { keyword: 'SEO check', region: 'nl', brief_json: { content_decision: { recommended_treatment: 'CREATE_NEW_PAGE' } } };
  assert.equal(quality.overlappingPlan('seo check', 'nl', [plan]), true);
  assert.equal(quality.overlappingPlan('seo check', 'es', [plan]), false);
  assert.equal(quality.overlappingPlan('seo audit prijzen', 'nl', [plan]), false);
});

test('PWB-08 — reject stale, visibly truncated or off-topic metadata instead of inventing replacement copy', () => {
  assert.ok(quality.metadataIssues({ seo_title: 'SEO check 2020…', meta_description: 'Short' }, 'seo check', 2026).length >= 2);
  assert.deepEqual(quality.metadataIssues({ seo_title: 'Gratis SEO check', meta_description: 'Gebruik de SEO check om technische en inhoudelijke problemen op je website te onderzoeken.' }, 'seo check', 2026), []);
  assert.match(quality.metadataIssues({ seo_title: 'Roof repair', meta_description: 'A guide to repairing roofs and identifying the source of a leak.' }, 'seo check', 2026).join(), /topic/);
});

test('PWB-09 — preserve existing theme Article and only permit HowTo on relevant step-by-step content', () => {
  const page = quality.websitePage(services, '<script type="application/ld+json">{"@graph":[{"@type":"Article"}]}</script><article itemscope itemtype="https://schema.org/Service"><h1>SEO advies</h1></article>');
  assert.deepEqual(quality.schemaAdvice(['BlogPosting', 'Article', 'HowTo', 'Service'], page, { primary: 'interactive_tool' }).add, []);
  assert.deepEqual(quality.schemaAdvice(['HowTo'], page, { primary: 'editorial_help' }, true).add, ['HowTo']);
});

test('PWB-10 — only observed relevant internal pages become link targets', () => {
  const targets = [{ link_to: scan, anchor_text: 'SEO scan' }, { link_to: homepage, anchor_text: 'Home' },
    { link_to: services, anchor_text: 'SEO services', placement: 'Related services' }];
  assert.deepEqual(quality.relevantInternalLinks(targets, site, 'seo check', services), [targets[0]]);
});

test('PWB-11 — manual Gemini is not AIO, and snippet presence does not contradict observed absence', () => {
  assert.equal(quality.googleObservation({ source: 'gemini', checked: true }, true).overview, 'unknown');
  assert.equal(quality.googleObservation({ source: 'no_ai_overview', checked: false }, true).overview, 'observed_absent');
  assert.equal(quality.googleObservation(null, true).overview, 'unknown');
});

test('PWB-12 — record provider model and request, reasoning and tool tokens separately even with budget zero', () => {
  const usage = quality.geminiUsage('gemini-2.5-flash-lite', { modelVersion: 'gemini-2.5-flash-lite-001',
    usageMetadata: { promptTokenCount: 200, candidatesTokenCount: 30, thoughtsTokenCount: 7, toolUsePromptTokenCount: 12, totalTokenCount: 251 } });
  assert.equal(usage.requested_thinking_budget, 0);
  assert.equal(usage.reasoning_observed_with_zero_budget, true);
  assert.equal(usage.billable_output_tokens, 37);
  assert.equal(usage.tool_input_tokens, 12);
  assert.equal(usage.provider_model_version, 'gemini-2.5-flash-lite-001');
  assert.equal(usage.billing_verified, false);
  assert.equal(quality.zeroThinkingModel('gemini-2.5-pro'), 'gemini-2.5-flash-lite');
});

test('a manual change is available at high confidence and keeps the automatic decision and original query', async () => {
  assert.deepEqual(quality.selectIntent('transactional', 'informational'), {
    primary: 'informational', auto_detected: 'transactional', overridden: true, user_override: 'informational'
  });
  const source = require('node:fs').readFileSync(require('node:path').join(__dirname, '../src/index.js'), 'utf8');
  const start = source.indexOf("'<span style=\"font-weight:700;letter-spacing:.03em;\">SEARCH INTENT");
  const control = source.slice(start, source.indexOf('async function _pwbRegenWithIntent', start));
  assert.match(control, /Change search intent/);
  assert.doesNotMatch(control, /if \(si\.needs_confirmation\)/);
});

test('PWB-06 and PWB-08 — incomplete new briefs cannot confirm publication; historical reports remain readable', () => {
  const { publicationReport } = require('../src/prewrite-implementation.cjs');
  const entry = { schema: 'contentscale.implementation.v1', url: 'https://publisher.example/seo-check/', status: 'published',
    published_at: '2025-01-01T10:00:00Z', summary: 'Published SEO advice.', change_types: ['content'] };
  const brief = { content_decision: { recommended_treatment: 'CREATE_NEW_PAGE' }, meta_package: { url_slug: 'seo-check' } };
  assert.equal(publicationReport(entry, brief, homepage, 'nl').report.status, 'published');
  assert.throws(() => publicationReport(entry, { ...brief, missing_information: { state: 'needs_input' } }, homepage, 'nl'), /pricing/);
  assert.throws(() => publicationReport(entry, { ...brief, metadata_review: { issues: ['stale_year'] } }, homepage, 'nl'), /metadata/);
});

test('PWB-12 — Network compact repair does not bypass the bounded fallback model', () => {
  const source = require('node:fs').readFileSync(require('node:path').join(__dirname, '../src/index.js'), 'utf8');
  const start = source.indexOf('const _pwbBriefPrimary=_pwbQuality');
  const compact = source.slice(start, source.indexOf('const _decisionPrompt', start));
  assert.match(compact, /repairBody,'gemini-2\.5-flash-lite',fallback,1,false/);
  assert.doesNotMatch(compact, /gemini-3|GEMINI_MODEL_BRIEF_FALLBACK\|\|fallback/);
});

test('PWB-06 — a pricing correction accepts an exact public page on the verified website', () => {
  assert.equal(quality.pricingEvidenceUrl(homepage, services), services);
  assert.equal(quality.pricingEvidenceUrl(homepage, ''), null);
  assert.throws(() => quality.pricingEvidenceUrl(homepage, 'https://rival.example/nl/diensten/'), /same website/);
  assert.throws(() => quality.pricingEvidenceUrl(homepage, services + '?preview=1'), /same website/);
  assert.throws(() => quality.pricingEvidenceUrl(homepage, services + '#prices'), /same website/);
});

test('PWB-02 — recognize a scanner with a website field and scan button outside a form', () => {
  const html = '<title>GRAAF ContentScore Scanner</title><h1>SEO content check</h1>' +
    '<div><input type="text" aria-label="Enter website URL to scan" placeholder="https://your-website.example">' +
    '<button>Scan</button></div>';
  assert.equal(quality.websitePage(scan, html).type, 'interactive_tool');
  assert.equal(quality.websitePage(scan, html.replace('<button>Scan</button>', '<button>Subscribe</button>')).type, 'content');
});

test('PWB-06 — repair an unpublished price draft from a captured page and retain its research snapshot', () => {
  const original = { keyword: topic, generation_usage: { input_tokens: 75 }, what_we_checked: { generation_usage: { input_tokens: 75 } }, missing_information: { state: 'needs_input', field: 'pricing' },
    search_scope: { query: topic }, ai_observations: { google_aio: { overview: 'unknown' } },
    content_decision: { recommended_treatment: 'CREATE_NEW_PAGE' }, meta_package: { url_slug: 'seo-prijzen' },
    opening_passage: { direct_answer: 'Pricing needs to be checked.' }, ai_answer: { direct_answer: 'Unknown.' } };
  const revised = quality.repairPricingDraft(original, site[1], { region: 'nl', sourceId: 41 });
  assert.notEqual(revised, original);
  assert.equal(original.missing_information.state, 'needs_input');
  assert.deepEqual(revised.search_scope, original.search_scope);
  assert.deepEqual(revised.ai_observations, original.ai_observations);
  assert.equal(revised.missing_information.pricing, 'on_request');
  assert.equal(revised.content_decision.closest_existing_url, services);
  assert.equal(revised.content_decision.recommended_treatment, 'EXPAND_EXISTING_PAGE');
  assert.equal(revised.opening_passage.direct_answer, revised.ai_answer.direct_answer);
  assert.equal(revised.pricing_repair.source_brief_id, 41);
  assert.equal(revised.generation_usage, undefined);
  assert.equal(revised.what_we_checked.generation_usage, undefined);
  assert.equal(original.generation_usage.input_tokens, 75);
  assert.throws(() => quality.repairPricingDraft(original, site[0], { region: 'nl', sourceId: 41 }), /price evidence/);
});

test('new publication blockers are shared with Network approval and accept historical snapshots', () => {
  const { prewritePublicationBlockers } = require('../src/prewrite-quality.cjs');
  assert.deepEqual(prewritePublicationBlockers({}), []);
  assert.deepEqual(prewritePublicationBlockers({
    missing_information: { state: 'needs_input' }, metadata_review: { issues: ['stale_year'] },
    cannibalization_review: { state: 'needs_review' }
  }).map(item => item.code), ['missing_pricing', 'seo_metadata', 'overlapping_plan']);
  const source = require('node:fs').readFileSync(require.resolve('../src/register-network.js'), 'utf8');
  const approval = source.slice(source.indexOf('function _networkBriefApprovalReadiness'), source.indexOf('async function _networkApproveBriefSnapshot'));
  assert.match(approval, /prewritePublicationBlockers\(b\)/);
});

test('PWB-04 and PWB-06 — a verified price excerpt preserves decimal and thousands separators', () => {
  const page = quality.websitePage(services, '<h1>SEO advies</h1><p>De prijs voor SEO advies is €1.299,95. Bekijk de voorwaarden.</p>');
  assert.equal(page.pricing.passage, 'De prijs voor SEO advies is €1.299,95.');
});

test('offer discovery distinguishes unobserved, partial and reviewed inputs', () => {
  const pages = [quality.websitePage(scan, '<h1>SEO checker</h1><form><input type="url"><button>Scan</button></form>')];
  const verified = quality.offerResearch('seo checker gratis', pages, 1);
  assert.equal(verified.state, 'relevant_offer_observed');
  assert.equal(verified.offers[0].url, scan);
  assert.equal(verified.offers[0].verification, 'page_observed');
  assert.equal(quality.offerResearch('seo checker', [], 2).state, 'discovery_failed');
  assert.equal(quality.offerResearch('seo checker', [], 0).state, 'discovery_incomplete');
  assert.equal(quality.offerResearch('roofing estimates', pages, 3).state, 'discovery_incomplete');
  assert.equal(quality.offerResearch('roofing estimates', pages, 1).state, 'no_relevant_offer_observed');
});

test('intent guidance keeps tool access primary and recommends only relevant complementary material', () => {
  const formats = quality.serpFormats([{ url: scan, title: 'SEO Checker', snippet: 'Enter your URL to see results' }]);
  const scanOffer = { url: scan, type: 'interactive_tool', verification: 'page_observed' };
  const tool = quality.intentPlan('transactional', formats, [scanOffer], 'CREATE_NEW_PAGE');
  assert.equal(tool.page_type, 'interactive_tool');
  assert.equal(tool.primary_action.url, scan);
  assert.equal(tool.primary_action.placement, 'above_the_fold');
  assert.equal(quality.intentPlan('transactional', formats, [], 'CREATE_NEW_PAGE').primary_action, null);
  const info = quality.intentPlan('informational', { evidence: [] }, [scanOffer], 'CREATE_NEW_PAGE');
  assert.equal(info.complementary, null, 'unobserved SERP cannot establish the strategy');
  const known = { primary: 'editorial_help', evidence: [{ url: scan, format: 'editorial_help' }] };
  assert.equal(quality.intentPlan('informational', known, [scanOffer], 'CREATE_NEW_PAGE').complementary.approximate_max_share, 0.25);
  assert.equal(quality.intentPlan('informational', known, [], 'CREATE_NEW_PAGE').complementary, null);
  assert.equal(quality.intentPlan('informational', known, [scanOffer], 'EXPAND_EXISTING_PAGE').complementary, null);
});

test('tool schema is suggested only for functionality on the exact page', () => {
  const tool = quality.websitePage(scan, '<h1>SEO checker</h1><form><input type="url"><button>Scan</button></form>');
  assert.deepEqual(quality.schemaAdvice(['Service', 'Product'], tool, { primary: 'interactive_tool' }).add, ['WebApplication']);
  assert.deepEqual(quality.schemaAdvice(['WebApplication', 'Service'], undefined, { primary: 'interactive_tool' }).add, []);
  const already = { ...tool, schema: ['SoftwareApplication'] };
  assert.deepEqual(quality.schemaAdvice(['WebApplication'], already, { primary: 'interactive_tool' }).add, []);
});

test('a verified tool page gets an actionable image brief with no synthetic results', () => {
  const plan = quality.intentPlan('transactional', { primary: 'interactive_tool', evidence: [{}] },
    [{ type: 'interactive_tool', url: scan, verification: 'page_observed' }], 'CREATE_NEW_PAGE');
  const [image] = quality.imageBrief(plan, 'es');
  assert.equal(image.kind, 'actual_product_screenshot');
  assert.equal(image.language, 'es');
  assert.equal(image.source_url, scan);
  assert.equal(image.filename, 'herramienta.webp');
  assert.match(image.instructions, /sin datos personales/);
  assert.deepEqual(quality.imageBrief({ ...plan, primary_action: null }, 'es'), []);
  assert.deepEqual(quality.imageBrief({ ...plan, preserve_existing: true }, 'es'), []);
});

test('own page reads retain a large application shell without treating a partial capture as a verified offer', async () => {
  const html = '<style>' + ' '.repeat(440000) + '</style><h1>SEO checker</h1><form><input type="url"><button>Scan</button></form>';
  const reader = async (url, { limit }) => ({ status: 200, final_url: url, html: html.slice(0, limit), truncated: html.length > limit });
  assert.equal((await quality.readOwnPage(scan, reader)).type, 'interactive_tool');
  assert.equal(await quality.readOwnPage(scan, async () => ({ ...(await reader(scan, { limit: 500000 })), truncated: true })), null);
});

test('seed suggestions come from the exact Google related queries and do not silently change the active seed', () => {
  const research = quality.seedResearch('seo checker', [
    { query: 'SEO Checker' }, { query: 'seo checker gratis' }, { query: 'seo checkers reviews' },
    { query: 'seo checker gratis' }, { query: 'unrelated free tool' }, { query: 'mejor seo checker' }
  ]);
  assert.equal(research.approved_seed, 'seo checker');
  assert.equal(research.original_seed, 'seo checker');
  assert.deepEqual(research.suggestions.map(item => item.query), ['seo checker gratis', 'mejor seo checker']);
  assert.ok(research.suggestions.every(item => item.source === 'google_related_search'));
  const revised = quality.seedResearch('seo checker gratis', [], { original_seed: 'seo checker', previous_seed: 'seo checker' });
  assert.equal(revised.approved_seed, 'seo checker gratis');
  assert.equal(revised.original_seed, 'seo checker');
  assert.equal(revised.previous_seed, 'seo checker');
});

test('source verification prioritizes selected official pages and reports candidate limits', () => {
  const official = 'https://developers.google.com/search/docs/appearance/';
  const second = 'https://www.w3.org/TR/example/';
  const unsupported = 'https://schema.org/WebApplication';
  const candidates = [
    { exact_url: second, source_type: 'official_search' },
    { exact_url: official, source_type: 'official_search' },
    { exact_url: unsupported, source_type: 'official_search' }
  ];
  const proposed = [
    { exact_url: official, supports_claim: 'The published documentation establishes this claim.' },
    { exact_url: unsupported, supports_claim: 'The documentation says nothing about this.' }
  ];
  assert.deepEqual(quality.sourceCaptureOrder(candidates, proposed), [official, unsupported, second]);
  const captures = new Map([
    [official, { text: 'The published documentation establishes this claim.', title: 'Captured title' }],
    [unsupported, { text: 'Other evidence.' }]
  ]);
  const { links, coverage } = quality.reviewSourceTargets(candidates, proposed, captures);
  assert.equal(links.length, 1);
  assert.equal(links[0].exact_url, official);
  assert.equal(links[0].source_name, 'Captured title');
  assert.equal(links[0].verification, 'claim_found_on_source');
  assert.equal(coverage.state, 'partial');
  assert.equal(coverage.discovered_count, 3);
  assert.equal(coverage.read_count, 2);
  assert.equal(coverage.unverified_count, 1);
  assert.equal(quality.reviewSourceTargets(candidates, [], captures).coverage.state, 'no_sources_selected');
});

test('metadata for a new brief proposes social text and preserves existing canonical decisions', () => {
  const metadata = { seo_title: 'Free SEO checker', meta_description: 'Use the site checker to review a page.', url_slug: 'seo-checker' };
  const draft = quality.metadataRecommendations(metadata, { language: 'es', treatment: 'CREATE_NEW_PAGE' });
  assert.equal(draft.open_graph.title, metadata.seo_title);
  assert.equal(draft.twitter.description, metadata.meta_description);
  assert.equal(draft.canonical, null);
  assert.equal(draft.robots, 'check_indexability_on_publication');
  assert.equal(quality.metadataRecommendations(metadata, {
    treatment: 'CREATE_NEW_PAGE', ownerTarget: scan
  }).canonical, scan);
  const existing = quality.metadataRecommendations(metadata, { treatment: 'EXPAND_EXISTING_PAGE', ownerTarget: scan });
  assert.equal(existing.canonical, null);
  assert.equal(existing.robots, 'preserve_current_directives');
  assert.equal(existing.language, null);
});

test('gap review identifies observed evidence separately from proposals and missing research', () => {
  const report = quality.gapReview({
    competitor_gap_evidence: { status: 'page_specific_grounded' },
    ai_observations: { chatgpt: { answer: 'unknown', citation: 'unknown' } },
    offer_research: { state: 'discovery_failed' },
    intent_plan: { primary_action: { url: scan, verification: 'page_observed' }, evidence_status: 'serp_formats_observed' },
    source_review: { state: 'missing_evidence', verified_count: 0 },
    definitive_outline: [{ h2: 'Use the scanner', purpose: 'Help the reader start' }]
  });
  assert.equal(report.search_intent, 'evidence_observed');
  assert.equal(report.competitors, 'evidence_observed');
  assert.equal(report.ai_answers_and_citations, 'limited');
  assert.equal(report.commercial, 'limited');
  assert.equal(report.actionability, 'proposed');
  assert.equal(report.evidence, 'limited');
  assert.equal(report.conversion, 'proposed');
});

test('the SEO Checker SERP distinguishes actionable tools from roundups', () => {
  const rows = [
    { url: 'https://test-tool.example/', title: 'SEO Checker | Test your website for free', snippet: 'The SEO checker scans any web page' },
    { url: 'https://test-analyzer.example/', title: 'SEO Analyzer', snippet: 'Analyze your website SEO for free' },
    { url: 'https://test-review.example/', title: 'Las mejores herramientas SEO gratuitas', snippet: 'Las 10 mejores herramientas para analizar tu web' }
  ];
  const formats = quality.serpFormats(rows);
  assert.equal(formats.primary, 'interactive_tool');
  assert.deepEqual(formats.evidence.filter(item => item.format === 'interactive_tool').map(item => item.url), rows.slice(0, 2).map(item => item.url));
});
