'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');

test('the public Pre-Write entry is available in EN, NL and ES without a Tracker session', async () => {
  const { registerFreePrewrite } = require('../src/free-prewrite.cjs');
  const app = express();
  app.use(express.json());
  registerFreePrewrite(app, { query: () => { throw Error('The public form must not query customer data'); } });
  for (const lang of ['en', 'nl', 'es']) {
    const page = await request(app).get('/free-pre-write?lang=' + lang).expect(200);
    assert.match(page.text, new RegExp('<html lang="' + lang + '"'));
    assert.match(page.text, /name="website"/);
    assert.match(page.text, /<h1>Free Pre-Write Brief<\/h1>/);
    const result = await request(app).get('/free-pre-write/r?lang=' + lang).expect(200);
    assert.match(result.text, /<h1>Free Pre-Write Brief<\/h1>/);
    assert.match(result.text, /id="private-report-link" hidden/);
    assert.match(result.text, /<a id="private-report-url"><\/a>/);
  }
  await request(app).get('/api/free-pre-write/result').expect(404);
  await request(app).post('/api/free-pre-write').send({ website: 'https://localhost/', keyword: 'test' }).expect(400);
});

const database = process.env.PREWRITE_E2E_DATABASE_URL || '';
const disposable = /^postgres(?:ql)?:\/\/[^@]+@(?:127\.0\.0\.1|localhost)(?::\d+)?\//.test(database);

test('private public briefs in Chromium use the canonical publication history for CREATE and exact EXPAND', {
  skip: !disposable && 'Requires disposable PostgreSQL and Chromium', timeout: 90000
}, async () => {
  const { randomBytes } = require('node:crypto');
  const { Pool } = require('pg');
  const { chromium } = require('playwright');
  const { registerFreePrewrite, resolveGrowthSource, sourceForGrowth } = require('../src/free-prewrite.cjs');
  const schema = 'free_prewrite_' + randomBytes(8).toString('hex');
  const admin = new Pool({ connectionString: database });
  const pool = new Pool({ connectionString: database, options: '-c search_path=' + schema });
  let server, browser;
  try {
    await admin.query('CREATE SCHEMA ' + schema);
    await pool.query(`CREATE TABLE prewrite_briefs (
      id SERIAL PRIMARY KEY, client_id INT, status TEXT, keyword TEXT, language TEXT, region TEXT,
      brief_json JSONB, specialist_html TEXT, tracker_page_id INT, approved_at TIMESTAMPTZ,
      published_at TIMESTAMPTZ, published_url TEXT, created_at TIMESTAMP DEFAULT (NOW() AT TIME ZONE 'UTC'),
      public_site TEXT, public_access_hash TEXT UNIQUE, implementation_reports JSONB NOT NULL DEFAULT '[]')`);
    const site = 'https://new-prewrite.example/';
    const existingUrl = site + 'existing/';
    const publishedUrl = site + 'planning-guide/';
    const article = 'Start by listing the questions a visitor needs answered before making a decision. Collect the original sources and confirm the publication requirements before choosing headings. Use the information to write clearly and show readers where to verify it.';
    const app = express();
    app.use(express.json());
    app.use(express.static(require('node:path').join(__dirname, '../public')));
    let generationCalls = 0;
    const reason = 'Create a new page that answers the planning question.';
    const competitorGap = 'De nummer één laat geen voorbeeld zien van een uitgevoerde controle.';
    const proposedAddition = 'Voeg een uitgewerkt voorbeeld toe met de uitkomst en de volgende stap.';
    const priceTopic = 'Wat kost SEO advies?';
    const pricePage = '<h1>SEO advies en diensten</h1><p>Prijzen voor SEO advies op aanvraag.</p>';
    registerFreePrewrite(app, pool, {
      dailyLimit: 8,
      discover: async () => ({ site, urls: [existingUrl] }),
      generate: async ({ id, keyword, intentOverride, pricingSource, seedRevision, manualAiEvidence }) => {
        generationCalls++;
        const decision = keyword === 'Existing' ? { recommended_treatment: 'EXPAND_EXISTING_PAGE', closest_existing_url: existingUrl }
          : { recommended_treatment: 'CREATE_NEW_PAGE', reason };
        await pool.query("UPDATE prewrite_briefs SET status='open',brief_json=$2 WHERE id=$1", [
          id, { keyword, seed_research: require('../src/prewrite-quality.cjs').seedResearch(keyword, [{ query: 'Planning guide' }], seedRevision),
            research_ai_fixture: manualAiEvidence, search_intent: { primary: intentOverride || 'transactional', user_override: intentOverride }, pricing_fixture: pricingSource, search_scope: { query: keyword },
            ...(keyword === 'Existing' ? { competitor_table: [{ rank: 1, domain: 'rival.example', exact_url: 'https://rival.example/',
              what_they_have: 'Uitleg over de controle.', the_gap: competitorGap, what_to_add: proposedAddition }] } : {}),
            ...(keyword === priceTopic ? { missing_information: { state: 'needs_input', field: 'pricing' } } : {}), content_decision: decision, meta_package: { url_slug: 'planning-guide' }, generation_usage: { tokens: 123 } }
        ]);
      },
      verification: { fetchHtml: async url => ({
        status: 200, final_url: url, retrieved_at: new Date().toISOString(), html: url === existingUrl ? pricePage : '<main>' + article + '</main>'
      }) }
    });
    const { registerFreeGrowth, freeGrowthConfig } = require('../src/growth-free/routes.cjs');
    const growth = registerFreeGrowth(app, pool, {
      config: freeGrowthConfig({ GROWTH_FREE_ACCESS_KEYS: JSON.stringify([
        { key: 'public-test-key', label: 'public test', hosts: ['test.example'] }
      ]) }),
      engine: async () => ({ statusCode: 200, report: {
        success: true, editorial_decision_gate: { decision: 'NO_CHANGE' }
      } }),
      engineDeps: { questionFetch: async () => new Response('{}', { status: 200 }), aiGapModel: null }
    });
    server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    const origin = 'http://127.0.0.1:' + server.address().port;
    const endpoint = '/api/free-pre-write';
    const api = request(app);
    browser = await chromium.launch({ args: ['--no-sandbox'] });
    // The weekly free limit is on (one brief per person per week). The first brief is a visitor's; the same computer is
    // then refused with the message in the page; the remaining briefs are made by the signed-in owner, who is not limited.
    const ownerKey = 'public-owner-secret-0123456789';
    process.env.GROWTH_FREE_ADMIN_KEY = ownerKey;
    const ownerCookie = () => { const exp = String(Date.now() + 3600000); return { name: 'gf_admin', value: exp + '.' + require('../src/owner-session.cjs').sign(ownerKey, exp), url: origin }; };
    async function start(lang, topic, { owner = true } = {}) {
      const page = await browser.newPage({ viewport: lang === 'en' ? { width: 1280, height: 900 } : { width: 390, height: 844 } });
      if (owner) await page.context().addCookies([ownerCookie()]);
      await page.goto(origin + '/free-pre-write?lang=' + lang);
      await page.locator('[name=website]').fill(site);
      await page.locator('[name=keyword]').fill(topic);
      await page.locator('[name=email]').fill('visitor-' + lang + '@new-prewrite.example');
      await page.locator('#intake button[type=submit]').click();
      await page.locator('#decision h2').waitFor();
      return page;
    }
    for (const [lang, heading] of [['en', 'Proof & History'], ['nl', 'Bewijs en historie'], ['es', 'Evidencias e historial']]) {
      const page = await start(lang, 'Planning', { owner: lang !== 'en' });
      await page.getByRole('heading', { name: heading, exact: true }).waitFor();
      // The brief to copy is the first thing under the decision, with its copy button.
      await page.locator('#handoff #copy-brief').waitFor();
      assert.ok((await page.locator('#editor').inputValue()).length > 100);
      if (lang === 'en') {
        const original = page.url();
        await page.locator('#intent-adjust select[name=intent]').selectOption('informational');
        await page.locator('#intent-adjust [name=pricing-source]').fill(existingUrl);
        await page.locator('#intent-adjust button[type=submit]').click();
        await page.waitForURL(url => url.href !== original);
        await page.locator('#intent-adjust select[name=intent]').waitFor();
        assert.equal(await page.locator('#intent-adjust select[name=intent]').inputValue(), 'informational');
        const key = new URL(page.url()).hash.slice(1);
        const updated = await api.get(endpoint + '/result').set('Authorization', 'Bearer ' + key).expect(200);
        assert.equal(updated.body.brief.pricing_fixture, existingUrl);
      }
      if (lang === 'nl') {
        const original = page.url();
        const originalKey = new URL(original).hash.slice(1);
        const nextKey = randomBytes(32).toString('hex');
        await api.post(endpoint).set('Authorization', 'Bearer ' + nextKey).send({
          website: 'https://different.example/', keyword: 'Planning guide', language: 'nl', region: 'nl',
          revisionOf: originalKey
        }).expect(400);
        const adjustment = page.locator('#intent-adjust');
        await adjustment.getByRole('button', { name: 'Planning guide', exact: true }).click();
        await adjustment.getByRole('button', { name: 'Behoud het huidige zoekwoord', exact: true }).click();
        assert.equal(await adjustment.locator('[name=refined-seed]').inputValue(), 'Planning');
        assert.equal(page.url(), original);
        await adjustment.locator('[name=ai-chatgpt]').fill('Previous query evidence.');
        await adjustment.getByRole('button', { name: 'Planning guide', exact: true }).click();
        assert.equal(await adjustment.locator('[name=ai-chatgpt]').isDisabled(), true);
        await adjustment.locator('button[type=submit]').click();
        await page.waitForURL(url => url.href !== original);
        await page.locator('#decision h2').waitFor();
        const active = new URL(page.url()).hash.slice(1);
        const updated = (await api.get(endpoint + '/result').set('Authorization', 'Bearer ' + active).expect(200)).body;
        assert.equal(updated.brief.search_scope.query, 'Planning guide');
        assert.equal(updated.brief.seed_research.original_seed, 'Planning');
        assert.equal(updated.brief.seed_research.approved_seed, 'Planning guide');
        assert.equal(updated.brief.research_ai_fixture.chatgpt, '');
        const previous = (await api.get(endpoint + '/result').set('Authorization', 'Bearer ' + originalKey).expect(200)).body;
        assert.equal(previous.brief.search_scope.query, 'Planning');
      }
      const privateUrl = page.url();
      assert.match(privateUrl, /#[a-f0-9]{64}$/);
      const privateLink = page.locator('#private-report-url');
      await privateLink.waitFor();
      assert.equal(await privateLink.getAttribute('href'), privateUrl);
      assert.equal(await privateLink.textContent(), privateUrl);
      assert.equal(await page.getByText(reason, { exact: true }).count(), 1);
      assert.equal(await page.locator('#decision').getByText(reason, { exact: true }).count(), 1);
      const auth = 'Bearer ' + new URL(privateUrl).hash.slice(1);
      await api.get(endpoint + '/implementation-report').expect(404);
      await api.get(endpoint + '/result').set('Authorization', 'Bearer ' + randomBytes(32).toString('hex')).expect(404);
      assert.doesNotMatch(await page.locator('#editor').inputValue(), /generation_usage|tokens/);
      await page.locator('#copy').fill(article);
      await page.locator('#approve').click();
      await page.locator('#save:enabled').waitFor();
      const report = { schema: 'contentscale.implementation.v1', url: publishedUrl, status: 'implemented',
        summary: 'Added an editorial planning guide.', change_types: ['content'] };
      await page.locator('#report').fill(JSON.stringify(report));
      await page.locator('#save').click();
      await page.locator('#entries summary').first().waitFor();
      const publication = { ...report, status: 'published', published_at: '2026-01-01T10:00:00Z' };
      await api.post(endpoint + '/publish').set('Authorization', auth).send({ report: { ...publication, url: publishedUrl + 'other' } }).expect(400);
      const actualUrl = lang === 'es' ? site + 'planning-guide-free/' : publishedUrl;
      await page.locator('#report').fill(JSON.stringify(lang === 'es'
        ? { ...publication, url: actualUrl, original_target_url: publishedUrl }
        : publication));
      await page.locator('#publish').click();
      await page.locator('#verify:enabled').waitFor();
      await page.locator('#verify').click();
      await page.waitForFunction(() => document.querySelector('#entries').textContent.includes('LIVE_PUBLIC_HTTPS'));
      const evidence = await api.get(endpoint + '/implementation-report').set('Authorization', auth).expect(200);
      assert.equal((await api.get(endpoint + '/result').set('Authorization', auth).expect(200)).body.target.url, publishedUrl);
      assert.equal(evidence.body.history.find(item => item.report.status === 'published').live_verification.url, actualUrl);
      const savedUrl = await privateLink.getAttribute('href');
      await page.close();
      const reopened = await browser.newPage();
      await reopened.goto(savedUrl);
      await reopened.waitForFunction(() => document.querySelector('#entries').textContent.includes('LIVE_PUBLIC_HTTPS'));
      if (lang === 'es') {
        const handoff = reopened.locator('#decision a[href*="#prewrite="]');
        assert.equal(await handoff.count(),0);
        await reopened.context().addCookies([ownerCookie()]);
        await reopened.reload();
        await handoff.waitFor();
        const growthUrl = new URL(await handoff.getAttribute('href'),origin);
        assert.equal(growthUrl.searchParams.get('url'),actualUrl);
      }
      await reopened.close();
      if (lang === 'en') {
        // The visitor's second brief this week, from the same computer: refused before the form is even filled in
        // (owner 2026-11-28: nobody has to guess), with the date and "let Ottmar do it"; Generate brief is disabled.
        const again = await browser.newPage();
        await again.goto(origin + '/free-pre-write?lang=nl');
        await again.waitForFunction(() => /Je hebt je gratis Pre-Write Brief voor deze week gebruikt\. Wacht tot .+ of laat Ottmar het voor je doen/.test(document.getElementById('availability').textContent));
        assert.equal(await again.locator('#intake button[type=submit]').isDisabled(), true);
        assert.equal(new URL(again.url()).pathname, '/free-pre-write', 'no brief was started');
        await again.close();
      }
    }
    const expand = await start('nl', 'Existing');
    const link = new URL(await expand.locator('#decision a').getAttribute('href'), origin);
    assert.equal(link.pathname, '/free-growth');
    assert.equal(link.searchParams.get('url'), existingUrl);
    const key = new URLSearchParams(link.hash.slice(1)).get('prewrite');
    const id = await resolveGrowthSource(pool, key, existingUrl, 'Existing');
    assert.ok(id);
    assert.equal(await resolveGrowthSource(pool, key, existingUrl.slice(0, -1), 'Existing'), null);
    assert.equal(await resolveGrowthSource(pool, key, existingUrl, 'Other question'), null);
    assert.equal((await sourceForGrowth(pool, id, existingUrl, 'Existing')).brief.keyword, 'Existing');
    // Owner 2026-12-20: "naar free growth moet alles overgaan dus zeker de ai search tekst". The AI answers saved with the
    // Pre-Write brief become the Growth check's answers when nothing new is pasted; the page has not changed yet.
    const carriedAnswer = 'ANSWER:\nExisting is the planning check a visitor needs before deciding.\n\nRESOURCES:\nhttps://source.example/existing-guide';
    await pool.query('UPDATE prewrite_briefs SET brief_json=brief_json||$2::jsonb WHERE id=$1', [id, JSON.stringify({
      ai_system_evidence: { perplexity: { text: carriedAnswer, checked_at: '2026-12-20T03:00:00.000Z' }, chatgpt: { text: '' } } })]);
    const input = { url: existingUrl, query: 'Existing', consent: true, no_gsc: true, prewrite_ref: key,
      email: 'standalone-grower@new-prewrite.example', key: 'public-test-key', lang: 'nl' };
    await api.post('/api/free-growth/checks').send({ ...input, url: existingUrl + 'other/' }).expect(409);
    const accepted = await api.post('/api/free-growth/checks').send(input).expect(202);
    await growth.idle();
    const growthPath = '/api/free-growth/checks/' + accepted.body.id;
    await api.get(growthPath).expect(404);
    const result = await api.get(growthPath + '?k=' + accepted.body.key).expect(200);
    assert.equal(result.body.status, 'DONE');
    const { rows: carriedAnswers } = await pool.query(`SELECT a.engine, a.raw_text FROM growth_free_ai_answers a JOIN growth_free_checks c ON c.id=a.check_id
      WHERE c.public_id=$1 ORDER BY a.engine`, [accepted.body.id]);
    assert.deepEqual(carriedAnswers.map(r => [r.engine, r.raw_text]), [['perplexity', carriedAnswer]], 'the Pre-Write AI answer is in Growth, the empty one is not');
    assert.equal(result.body.proof_history.prewrite.target.url, existingUrl);
    assert.equal(result.body.proof_history.prewrite.brief.keyword, 'Existing');
    assert.deepEqual(result.body.proof_history.prewrite.additions, [{
      position: 1, has: 'Uitleg over de controle.', gap: competitorGap, add: proposedAddition
    }]);
    const growthResult = await browser.newPage();
    await growthResult.goto(new URL(accepted.body.result_url, origin).href);
    const carried = growthResult.locator('#growthOneBrief #prewriteAdditions');
    await carried.getByText(proposedAddition, { exact: false }).waitFor();
    assert.equal(await carried.getByText(competitorGap, { exact: false }).isVisible(), true);
    assert.equal(await carried.locator('a').count(), 0);
    await growthResult.close();
    const report = await api.get(growthPath + '/report.json?k=' + accepted.body.key).expect(200);
    assert.deepEqual(report.body.proof_history.prewrite, result.body.proof_history.prewrite);

    // A brief that was made but did not pass (an unanswered price question) still hands over: Growth finishes it.
    await pool.query(`UPDATE prewrite_briefs SET status='failed', brief_json=brief_json||'{"ai_quality_check":{"ready_for_generation":false,"missing":["paa_answers"]}}'::jsonb WHERE id=$1`, [id]);
    assert.equal(await resolveGrowthSource(pool, key, existingUrl, 'Existing'), id);
    await pool.query(`UPDATE prewrite_briefs SET status='open' WHERE id=$1`, [id]);
    const { rows } = await pool.query('SELECT client_id, tracker_page_id, keyword FROM prewrite_briefs');
    assert.equal(rows.length, 6);
    assert.equal(rows.filter(row => row.keyword === 'Planning guide').length, 1);
    const draft = await start('nl', priceTopic);
    const original = draft.url();
    await draft.locator('#intent-adjust [name=pricing-source]').fill(existingUrl);
    const beforeRepair = generationCalls;
    await draft.locator('#repair-pricing').click();
    await draft.waitForURL(url => url.href !== original);
    await draft.getByRole('heading', { name: /EXPAND/ }).waitFor();
    assert.equal(generationCalls, beforeRepair);
    const oldKey = new URL(original).hash.slice(1), revisedKey = new URL(draft.url()).hash.slice(1);
    const oldAuth = 'Bearer ' + oldKey, revisedAuth = 'Bearer ' + revisedKey;
    const savedOld = await api.get(endpoint + '/result').set('Authorization', oldAuth).expect(200);
    const savedNew = await api.get(endpoint + '/result').set('Authorization', revisedAuth).expect(200);
    assert.equal(savedOld.body.brief.missing_information.state, 'needs_input');
    assert.deepEqual(savedNew.body.brief.search_scope, savedOld.body.brief.search_scope);
    assert.equal(savedNew.body.brief.missing_information.pricing, 'on_request');
    assert.equal(savedNew.body.target.url, existingUrl);
    await api.post(endpoint + '/repair-pricing').set('Authorization', oldAuth)
      .send({ pricingSource: existingUrl, revisionKey: revisedKey }).expect(200);
    const { rows: finalRows } = await pool.query('SELECT client_id, tracker_page_id, keyword FROM prewrite_briefs');
    assert.equal(finalRows.length, rows.length + 2);
    assert.equal(finalRows.filter(row => row.keyword === priceTopic).length, 2);
    assert.ok(finalRows.every(row => row.client_id === null && row.tracker_page_id === null));
  } finally {
    await browser?.close();
    if (server) await new Promise(resolve => server.close(resolve));
    await pool.end();
    await admin.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE');
    await admin.end();
  }
});

test('a published CREATE brief transfers five dated AI answers only through the owner Growth handoff', {
  skip: !disposable && 'Requires disposable PostgreSQL', timeout: 30000
}, async () => {
  const { randomBytes, createHash } = require('node:crypto');
  const { Pool } = require('pg');
  const { registerFreePrewrite } = require('../src/free-prewrite.cjs');
  const { registerFreeGrowth, freeGrowthConfig } = require('../src/growth-free/routes.cjs');
  const { sign } = require('../src/owner-session.cjs');
  const schema = 'prewrite_handoff_' + randomBytes(8).toString('hex');
  const admin = new Pool({ connectionString: database });
  const pool = new Pool({ connectionString: database, options: '-c search_path=' + schema });
  const adminKey = 'handoff-owner-fixture-123456';
  const previous = process.env.GROWTH_FREE_ADMIN_KEY;
  process.env.GROWTH_FREE_ADMIN_KEY = adminKey;
  try {
    await admin.query('CREATE SCHEMA ' + schema);
    await pool.query(`CREATE TABLE prewrite_briefs (
      id SERIAL PRIMARY KEY, client_id INT, status TEXT, keyword TEXT, language TEXT, region TEXT,
      brief_json JSONB, public_site TEXT, public_access_hash TEXT UNIQUE, published_url TEXT, created_at TIMESTAMPTZ)`);
    const publicSite = 'https://handoff.example/';
    const url = publicSite + 'published-guide/';
    const query = 'Hoe maak je een planning?';
    const key = 'a'.repeat(64);
    const timestamp = '2026-01-01T12:00:00.000Z';
    const engines = ['google_aio','chatgpt','perplexity','claude','copilot'];
    const brief = {
      content_decision:{recommended_treatment:'CREATE_NEW_PAGE'},meta_package:{url_slug:'original-plan'},
      customer_question:{text:query},
      ai_system_evidence:Object.fromEntries(engines.map(engine=>[engine,{
        text:'Opgeslagen nulmeting voor '+engine+'. Maak eerst een planning en verdeel het werk in afzonderlijke stappen.',
        checked_at:timestamp
      }]))
    };
    await pool.query(`INSERT INTO prewrite_briefs(status,keyword,language,region,brief_json,public_site,public_access_hash,published_url,created_at)
      VALUES ('published',$1,'nl','nl',$2,$3,$4,$5,$6)`,
    ['Planning',brief,publicSite,createHash('sha256').update(key).digest('hex'),url,timestamp]);
    const app = express();
    app.use(express.json());
    registerFreePrewrite(app,pool);
    const growth = registerFreeGrowth(app,pool,{
      config:freeGrowthConfig({GROWTH_FREE_ADMIN_KEY:adminKey,GROWTH_FREE_ACCESS_KEYS:JSON.stringify([
        {key:'public-test-key',label:'public',hosts:['test.example']}
      ])}),
      engine:async()=>({statusCode:200,report:{success:true,editorial_decision_gate:{decision:'NO_CHANGE'}}}),
      engineDeps:{aiGapModel:null,groundedAnswer:async()=>({status:'NOT_CONFIGURED'})}
    });
    const api = request(app);
    const exp = String(Date.now()+60000);
    const cookie = 'gf_admin='+exp+'.'+sign(adminKey,exp);
    const result = () => api.get('/api/free-pre-write/result').set('Authorization','Bearer '+key);
    assert.equal((await result().expect(200)).body.growth_handoff_url,undefined);
    const {growth_handoff_url:handoff} = (await result().set('Cookie',cookie).expect(200)).body;
    const link = new URL(handoff,'https://app.example');
    assert.equal(link.searchParams.get('url'),url);
    assert.equal(link.searchParams.get('query'),query);
    const input = {prewrite_ref:key,url,query,market:'NL',language:'nl',consent:true,no_gsc:true,
      email:'handoff@example.test',key:'public-test-key'};
    const start = body=>api.post('/api/free-growth/checks').set('Cookie',cookie)
      .set('X-Requested-With','growth-free-admin').send(body);
    const unauthorized = await api.post('/api/free-growth/checks').send(input);
    assert.ok([403,409].includes(unauthorized.status),unauthorized.text);
    await start({...input,url:publicSite+'original-plan/'}).expect(409);
    await start({...input,query:'Andere vraag'}).expect(409);
    await start({...input,market:'ES'}).expect(409);
    const accepted = await start(input).expect(202);
    await growth.idle();
    const report = () => api.get('/api/free-growth/checks/'+accepted.body.id+'?k='+accepted.body.key);
    const owner = (await report().set('Cookie',cookie).expect(200)).body;
    assert.equal(owner.proof_history.prewrite.target.url,url);
    assert.deepEqual(owner.proof_history.prewrite_ai_baseline.map(x=>x.engine).sort(),engines.sort());
    assert.ok(owner.proof_history.prewrite_ai_baseline.every(x=>new Date(x.recorded_at).toISOString()===timestamp));
    assert.equal(owner.ai.saved_answers.length,0);
    assert.equal(owner.ai.ai_question.text,query);
    const {saveAiAnswer} = require('../src/growth-free/store.cjs');
    const {rows:[{id:checkId}]} = await pool.query('SELECT id FROM growth_free_checks WHERE public_id=$1',[accepted.body.id]);
    await saveAiAnswer(pool,{checkId,engine:'chatgpt',rawText:'Nieuwe meting',parsed:{answer:'Nieuwe meting'}});
    const after = (await report().set('Cookie',cookie).expect(200)).body;
    assert.equal(after.ai.saved_answers.length,1);
    assert.equal(after.proof_history.prewrite_ai_baseline.length,5);
    const visitor = (await report().expect(200)).body;
    assert.equal(visitor.proof_history.prewrite,null);
    assert.deepEqual(visitor.proof_history.prewrite_ai_baseline,[]);
  } finally {
    if(previous===undefined) delete process.env.GROWTH_FREE_ADMIN_KEY;
    else process.env.GROWTH_FREE_ADMIN_KEY = previous;
    await pool.end();
    await admin.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE');
    await admin.end();
  }
});
