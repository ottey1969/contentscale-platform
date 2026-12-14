'use strict';
const { homeLanguage } = require('./home-language.cjs');
const { ownerSessionValid } = require('./owner-session.cjs');
const sources = ['direct', 'internal', 'search', 'social', 'ai', 'other'];
const events = ['view', 'scan', 'requested', 'rendered', 'growth', 'prewrite', 'tracker', 'ceo'];
const enabled = () => process.env.CS_HOME_TRAFFIC === 'true';
const schema = `CREATE TABLE IF NOT EXISTS cs_home_counts(
 day date NOT NULL, lang text NOT NULL, source text NOT NULL, event text NOT NULL,
 hits bigint NOT NULL DEFAULT 0, PRIMARY KEY(day,lang,source,event))`;
const today = "(CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date";
function register(app, pool, key, on = enabled()) {
  let ready;
  app.get('/home-traffic.js', (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!on || !homeLanguage(req.hostname) || ownerSessionValid(req, key))
      return res.type('js').send('');
    res.sendFile(__dirname + '/home-traffic.js', { cacheControl: false });
  });
  if (!on) return;
  const limit = require('express-rate-limit').rateLimit({
    windowMs: 60000,
    limit: 90,
    standardHeaders: false,
    legacyHeaders: false,
  });
  app.post(
    '/api/home-traffic',
    limit,
    require('express').json({ limit: '512b' }),
    async (req, res) => {
      const host = req.get('host'),
        lang = homeLanguage(host);
      if (
        !lang ||
        req.get('origin') !== 'https://' + host ||
        !req.is('application/json')
      )
        return res.sendStatus(403);
      if (
        ownerSessionValid(req, key) ||
        /bot|crawler|spider|headless/i.test(req.get('user-agent') || '')
      )
        return res.sendStatus(204);
      const b = req.body;
      if (
        !b ||
        b.analytics !== true ||
        Object.keys(b).length !== 3 ||
        !sources.includes(b.source) ||
        !events.includes(b.event)
      )
        return res.sendStatus(400);
      try {
        ready ??= pool.query(schema).catch((e) => {
          ready = null;
          throw e;
        });
        await ready;
        await pool.query(
          `WITH expired AS (DELETE FROM cs_home_counts WHERE day < ${today}-89)
 INSERT INTO cs_home_counts(day,lang,source,event,hits) VALUES(${today},$1,$2,$3,1)
 ON CONFLICT(day,lang,source,event) DO UPDATE SET hits=cs_home_counts.hits+1`,
          [lang, b.source, b.event],
        );
        res.sendStatus(204);
      } catch {
        res.sendStatus(503);
      }
    },
  );
}
function scanSummary(groups, lastDay) {
  if (!groups.size) return '';
  const counts = ['view', 'scan', 'requested', 'rendered'].map(event =>
    [...groups.values()].reduce((sum, values) => sum + (values.get(event) || 0), 0)
  );
  const labels = ['Klik per weergave', 'Verzoek per klik', 'Resultaat per verzoek'];
  const checks = [
    'Controleer op mobiel of de scanknop zichtbaar is en het voordeel duidelijk is.',
    'Test het invoerveld met een lege en een ongeldige URL. Controleer of de foutmelding helpt.',
    'Controleer de responstijd, scanfouten en de weergave van het resultaat.'
  ];
  const inconsistent = counts.some((n, i) => i > 0 && n > counts[i - 1]);
  const ratios = labels.map((_, i) =>
    counts[i] && !inconsistent ? counts[i + 1] / counts[i] : null
  );
  const lowest = Math.min(...ratios.filter(n => n !== null));
  const format = new Intl.NumberFormat('nl-NL', {style:'percent', maximumFractionDigits:1});
  const rows = labels.map((label,i) => {
    const ratio = ratios[i];
    const value = ratio === null ? '—' : format.format(ratio);
    return '<div>' + label + '<b>' + value + '</b></div>' +
      (ratio === null ? '' : '<small>' + counts[i+1] + ' van ' + counts[i] + '</small>');
  }).join('');
  const advice = inconsistent
    ? '<p>Controleer de meting. Een vervolgstap telt meer gebeurtenissen dan de voorafgaande stap. Percentages zijn daarom verborgen.</p>'
    : ratios.map((ratio,i) => ratio === lowest && ratio < 1 ? '<p>' + checks[i] + '</p>' : '').join('');
  return '<section><h2>Quick Scan · alle app-homepages</h2>' +
    (lastDay ? '<p>Laatste meetdag in deze periode · ' + lastDay + ' UTC</p>' : '') +
    rows + '<p>Dit zijn verhoudingen tussen tellingen. Je kunt hiermee geen individuele bezoekers volgen of vaststellen waarom iemand stopt.</p>' +
    (advice ? '<h3>Eerst controleren</h3>' + advice : '') + '</section>';
}

async function report(pool, days, on = enabled()) {
  if (!on) return '<p>Verkeersmeting op app-homepages is uitgeschakeld. Voor activering stel je CS_HOME_TRAFFIC=true in op de app-service en herstart je deze na controle van de cookiemelding.</p>';
  try {
    const { rows } = await pool.query(
      `SELECT lang,source,event,SUM(hits) AS hits,to_char(MAX(day), 'YYYY-MM-DD') AS last_day FROM cs_home_counts WHERE day BETWEEN ${today}-($1::int-1) AND ${today} GROUP BY lang,source,event ORDER BY lang,source`,
      [days],
    );
    const groups = new Map();
    let lastDay = '';
    for (const row of rows) {
      if (
        !['en', 'es', 'nl'].includes(row.lang) ||
        !sources.includes(row.source) ||
        !events.includes(row.event)
      )
        continue;
      if (/^\d{4}-\d{2}-\d{2}$/.test(row.last_day) && row.last_day > lastDay) lastDay = row.last_day;
      const id = row.lang + ' · ' + row.source;
      if (!groups.has(id)) groups.set(id, new Map());
      groups.get(id).set(row.event, Number(row.hits));
    }
    return (
      '<h2>App-homepages · ' +
      days +
      ' kalenderdagen (UTC)</h2><p>Alleen met toestemming. Per paginalading telt elke knopgroep maximaal één keer. Direct omvat ook onbekende herkomst. Bij de bovenste scanner telt elke stap één keer per paginalading. Een verzoek betekent dat de browser de scan aanroept. Alleen een succesvol weergegeven resultaat telt als getoond. Verschillen kunnen ook ontstaan door herladen, ingetrokken toestemming of gemiste metingen.</p>' +
      scanSummary(groups, lastDay) + '<main>' +
      ([...groups]
        .map(
          ([id, values]) =>
            '<section><h2>' +
            id +
            '</h2>' +
            events
              .map(
                (e, i) =>
                  '<div>' +
                  [
                    'Paginaweergaven',
                    'Scanknop bovenaan',
                    'Scanverzoek gestart',
                    'Resultaat getoond',
                    'Free Growth',
                    'Pre-Write',
                    'Rank Tracker',
                    'CEO',
                  ][i] +
                  '<b>' +
                  (values.get(e) || 0) +
                  '</b></div>',
              )
              .join('') +
            '</section>',
        )
        .join('') || 'Nog geen metingen.') +
      '</main>'
    );
  } catch (e) {
    return e.code === '42P01'
      ? '<p>Nog geen verkeersgegevens.</p>'
      : '<p>Verkeersgegevens niet beschikbaar.</p>';
  }
}
module.exports = { register, report };
