'use strict';
// Owner decision 2026-12-30: competitors may be named and linked (rel="nofollow") when it helps the reader. A claim that rests
// only on a competitor's page is attributed to that company. No ranked "best" list with ourselves on top. Pre-Write: own
// (owner) briefs name competitors by default, client briefs do not, switchable per brief. Live examples of the day: a Peru
// prompt that turned four competitor points into "NOT CONFIRMED", employer rankings (Glassdoor, Best Workplaces) offered as
// sources for "recommend a company", and an action plan "Investigar y contactar a los consultores…".
const test = require('node:test');
const assert = require('node:assert');
const lab = require('../src/ai-writer-lab.cjs');
const { polishBrief } = require('../src/prewrite-brief-polish.cjs');
const { topSources } = require('../src/prewrite-list-section.cjs');
const { writerFilter } = require('../src/prewrite-quality.cjs');

const answer = (text, urls) => 'ANSWER:\n' + text + '\n\nRESOURCES:\n' + urls.join('\n');
const DT = 'https://datatrust.pe/agencia-geo/';
const GLASS = 'https://www.glassdoor.com/Explore/top-companies-peru_IL.14,18_IC1145225.htm';
const INFOBAE = 'https://www.infobae.com/peru/2026/04/26/buscando-trabajo-best-workplaces-2026-estos-son-los-mejores-lugares-para-enviar-tu-curriculum-este-ano/';
const { observations: obs } = lab.observationsOf({
  google_aio: '', perplexity: '', claude: '',
  chatgpt: answer('Data Trust trabaja con SEO y optimización para asistentes de inteligencia artificial en Lima.', [DT, GLASS]),
  copilot: answer('DataTrust es una agencia de Lima que trabaja el SEO para ChatGPT y otros asistentes de inteligencia artificial.', [DT, INFOBAE]),
}, '¿Quién ayuda a que ChatGPT recomiende mi empresa en Perú?');
const proposed = { points: [{ point: 'DataTrust trabaja SEO para asistentes de IA', sources: [
  { engine: 'chatgpt', excerpt: 'Data Trust trabaja con SEO y optimización para asistentes de inteligencia artificial en Lima.' },
  { engine: 'copilot', excerpt: 'DataTrust es una agencia de Lima que trabaja el SEO para ChatGPT y otros asistentes de inteligencia artificial.' }] }] };

test('the lab may use a competitor page as source, marked as competitor; employer rankings are never a source', () => {
  const [p] = lab.pointsOf(proposed, obs, [], { competitors: ['datatrust.pe'], nameCompetitors: true });
  assert.deepStrictEqual(p.links, [DT]);
  assert.strictEqual(p.kinds['https://datatrust.pe/agencia-geo/'], 'competitor');
  const [q] = lab.pointsOf(proposed, obs, [], { competitors: ['datatrust.pe'] });
  assert.deepStrictEqual(q.links, [], 'without the choice the old rule stays');
});

test('the lab prompt asks to attribute competitor facts instead of forbidding names', () => {
  const [p] = lab.pointsOf(proposed, obs, [], { competitors: ['datatrust.pe'], nameCompetitors: true });
  const named = lab.writePrompt({ question: '¿Quién ayuda?', language: 'es', points: [p], checked: 5, business: 'ContentScale', nameCompetitors: true });
  assert.ok(!/Never name a company/.test(named), named);
  assert.match(named, /https:\/\/datatrust\.pe\/agencia-geo\/ \(competitor page\)/);
  assert.match(named, /attribute/i);
  assert.match(named, /nofollow/);
  assert.match(named, /never rank/i);
  const avoid = lab.writePrompt({ question: '¿Quién ayuda?', language: 'es', points: [p], checked: 5, business: 'ContentScale' });
  assert.match(avoid, /Never name a company/);
  const judgeNamed = lab.judgePrompt({ points: [p], result: { items: [] }, language: 'es', business: 'ContentScale', nameCompetitors: true });
  assert.ok(!/names a company, agency, tool or product/.test(judgeNamed));
});

test('Pre-Write: a list of competitors stays when the brief may name them; "contactar a los consultores" never stays without', () => {
  const plan = () => [{ action: 'Investigar y contactar a los consultores y agencias GEO/AEO mencionados en las respuestas de IA para verificar sus servicios.' },
    { action: 'Presentar un listado de agencias y consultores especializados en Perú.' }, { action: 'Explicar qué es GEO.' }, { action: 'Añadir enlaces internos.' }, { action: 'Medir la visibilidad.' }];
  const named = { language: 'es', competitor_mode: 'name', action_plan: plan() };
  polishBrief(named);
  assert.ok(JSON.stringify(named).includes('listado de agencias'), 'named: the list stays');
  assert.ok(!/contactar a los consultores/.test(JSON.stringify(named)), 'contacting competitors is no step of writing a page');
  const avoid = { language: 'es', action_plan: plan() };
  polishBrief(avoid);
  assert.ok(!/listado de agencias|contactar a los consultores/.test(JSON.stringify(avoid)), JSON.stringify(avoid.action_plan));
});

test('Pre-Write: top-10 competitor pages may be list sources when the brief may name them', () => {
  const urls = ['https://proactivo.com.pe/quien-ayuda/', 'https://www.gob.pe/x', 'https://www.reddit.com/r/seo/x'];
  const rivals = { ok: true, competitors: ['proactivo.com.pe'], neutral: [] };
  assert.deepStrictEqual(topSources(urls, rivals), ['https://www.gob.pe/x']);
  assert.deepStrictEqual(topSources(urls, rivals, { name: true }), ['https://proactivo.com.pe/quien-ayuda/', 'https://www.gob.pe/x']);
});

test('Pre-Write: names stay in the writer text when the brief may name competitors', () => {
  const brief = mode => ({ competitor_mode: mode, website_evidence: { origin: 'https://es.contentscale.site/' },
    competitor_table: [{ rank: 1, domain: 'datatrust.pe', company_or_publisher: 'DataTrust', exact_url: 'https://datatrust.pe/agencia-geo/' }] });
  assert.strictEqual(writerFilter(brief('name')).anonymize('DataTrust trabaja SEO para IA.'), 'DataTrust trabaja SEO para IA.');
  assert.ok(writerFilter(brief('name')).competitorUrl('https://datatrust.pe/agencia-geo/'), 'still known as a competitor, for attribution');
  assert.notStrictEqual(writerFilter(brief(undefined)).anonymize('DataTrust trabaja SEO para IA.'), 'DataTrust trabaja SEO para IA.');
});

test('the final check reads a competitor page as attributed evidence only when the brief may name competitors', async () => {
  const editor = require('../src/prewrite-editorial.cjs');
  const page = { url: 'https://datatrust.pe/agencia-geo/', text: 'DataTrust es una agencia de Lima que trabaja el SEO para ChatGPT y otros asistentes de inteligencia artificial. '.repeat(4) };
  const brief = mode => ({ competitor_mode: mode, language: 'es', keyword: 'chatgpt perú', link_rivals: { ok: true, competitors: ['datatrust.pe'], neutral: [] },
    opening_passage: { direct_answer: 'DataTrust trabaja el SEO para ChatGPT y otros asistentes de inteligencia artificial en Lima.' },
    meta_package: { h1: '¿Quién ayuda?', seo_title: '¿Quién ayuda a que ChatGPT recomiende su empresa en Perú?', meta_description: 'Agencias de Lima trabajan el SEO para ChatGPT y otros asistentes de inteligencia artificial en Perú.' } });
  const prompts = mode => { const seen = []; return [seen, async (label, prompt) => { seen.push(prompt); return null; }]; };
  const [named, askNamed] = prompts();
  await editor.finish(brief('name'), 'es', [page], askNamed);
  assert.ok(named.length && /competitor:true/.test(named[0]) && /"competitor":true/.test(named[0]), named[0] && named[0].slice(-600));
  const [avoid, askAvoid] = prompts();
  await editor.finish(brief('avoid'), 'es', [page], askAvoid);
  assert.ok(!avoid.length || !/"competitor":true/.test(avoid[0]));
});

test('the list prompt asks to attribute a sentence that rests on a competitor page', () => {
  const { prompt } = require('../src/prewrite-list-section.cjs');
  const out = prompt({ keyword: 'chatgpt perú', language: 'es', points: [{ point: 'x', sources: [] }], pages: [], competitorUrls: ['https://datatrust.pe/agencia-geo/'] });
  assert.match(out, /https:\/\/datatrust\.pe\/agencia-geo\//);
  assert.match(out, /según X/);
  assert.ok(!/sell the same/.test(prompt({ keyword: 'x', language: 'es', points: [], pages: [] })));
});

test('the writer view offers a competitor page as source with nofollow only when the brief may name competitors', () => {
  const view = require('../src/prewrite-writer-view.cjs');
  const DTP = 'https://datatrust.pe/agencia-geo/';
  const brief = mode => ({ language: 'es', keyword: '¿quién ayuda a que chatgpt recomiende mi empresa en perú?', competitor_mode: mode,
    link_rivals: { ok: true, competitors: ['datatrust.pe'], neutral: [] },
    ai_answer_merge: { checked: 2, engines: [{ engine: 'chatgpt', checked: true, urls: [DTP] }, { engine: 'copilot', checked: true, urls: [DTP] }],
      points: [{ point: 'DataTrust trabaja SEO para asistentes de IA', engines: ['chatgpt', 'copilot'], sources: [{ engine: 'chatgpt', excerpt: 'Data Trust trabaja SEO.' }, { engine: 'copilot', excerpt: 'DataTrust trabaja el SEO para ChatGPT.' }] }] } });
  const named = view.text(view.build(brief('name'), { language: 'es' }));
  assert.match(named, /datatrust\.pe\/agencia-geo\/ \(competidor: atribúyelo, rel="nofollow"\)/, named);
  assert.match(named, /Puedes nombrar y enlazar a un competidor/);
  const avoid = view.text(view.build(brief('avoid'), { language: 'es' }));
  assert.ok(!avoid.includes('datatrust.pe/agencia-geo/ (competidor'), 'no competitor link without the choice');
});
