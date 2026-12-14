'use strict';
const { ownerSessionValid } = require('./owner-session.cjs');
// Only fixed identifiers and predicates. No customer input or individual rows.
const sources = [
  [
    'Quick Scan',
    'prospect_quick_scans',
    'Aangemaakt',
    'TRUE',
    {
      Gestart: 'scan_started_at IS NOT NULL',
      'Gestart en scanresultaat gereed':
        'scan_started_at IS NOT NULL AND scan_completed_at IS NOT NULL',
      'Status mislukt': "status='failed'",
    },
  ],
  [
    'Free Growth',
    'growth_free_checks',
    'Checks zonder cache',
    'cached_from IS NULL',
    { Gereed: "status='DONE'", Mislukt: "status='FAILED'" },
  ],
  [
    'Free Pre-Write',
    'prewrite_briefs',
    'Publieke briefs',
    'public_access_hash IS NOT NULL AND client_id IS NULL',
    {
      Open: "status='open'",
      Gepubliceerd: "status='published'",
      Mislukt: "status='failed'",
    },
  ],
  [
    'Rank Tracker',
    'rank_free_accounts',
    'Registraties',
    'TRUE',
    { 'E-mail bevestigd': 'verified_at IS NOT NULL' },
  ],
  [
    'Free Growth · Contact',
    'growth_free_hire_requests',
    'Aanvragen',
    'TRUE',
    {},
  ],
];
async function card(pool, days, at, [name, table, label, where, metrics]) {
  const counts = Object.values(metrics)
    .map(
      (filter, i) => ', COUNT(*) FILTER (WHERE ' + filter + ')::int AS m' + i,
    )
    .join('');
  const end =
    table === 'prewrite_briefs'
      ? "($2::timestamptz AT TIME ZONE current_setting('TimeZone'))"
      : '$2::timestamptz';
  const sql =
    'SELECT COUNT(*)::int AS total' +
    counts +
    ' FROM ' +
    table +
    ' WHERE ' +
    where +
    ' AND created_at >= ' +
    end +
    " - $1::int * interval '24 hours' AND created_at < " +
    end;
  try {
    const {
      rows: [r],
    } = await pool.query(sql, [days, at]);
    const rows = [
      [label, Number(r.total)],
      ...Object.keys(metrics).map((key, i) => [key, Number(r['m' + i])]),
    ];
    if (table === 'prospect_quick_scans')
      rows.push([
        'Resultaat per gestarte scan',
        r.m0 ? Math.round((100 * r.m1) / r.m0) + '%' : '—',
      ]);
    return (
      '<section><h2>' +
      name +
      '</h2>' +
      rows.map(([k, v]) => '<div>' + k + '<b>' + v + '</b></div>').join('') +
      '</section>'
    );
  } catch {
    return '<section><h2>' + name + '</h2>Niet beschikbaar</section>';
  }
}
function register(app, pool, key) {
  const traffic = require("./home-traffic.cjs");
  traffic.register(app,pool,key);
  app.get('/owner/metrics', async (req, res) => {
    res.set({
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex',
      'Content-Security-Policy':
        "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
    });
    if (!ownerSessionValid(req, key)) return res.sendStatus(404);
    const days = req.query.days ?? '7';
    if (!['7', '30', '90'].includes(days)) return res.sendStatus(400);
    const at = new Date().toISOString();
    const cards = await Promise.all(
      sources.map((s) => card(pool, Number(days), at, s)),
    );
    res.send(`<!doctype html><html lang="nl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <title>Conversion Intelligence · ContentScale</title>
 <style>body{max-width:980px;margin:4vh auto;padding:16px;background:#f1f6f8;color:#173349;font:16px/1.55 system-ui}h1{font-size:clamp(25px,5vw,38px)}a{color:#00685f;margin-right:15px}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,290px),1fr));gap:16px;margin:24px 0}section{background:white;border-radius:14px;padding:20px}h2{font-size:19px;margin-top:0}div{display:flex;justify-content:space-between;gap:12px;border-top:1px solid #dde7ef;padding:9px 0}b{color:#00685f}</style>
 <a href="/owner">← Owner overview</a><h1>Conversion Intelligence</h1>
 <p>ContentScale · afgelopen ${days} dagen tot ${at.slice(0, 16).replace('T', ' ')} UTC</p>
 ${[7, 30, 90].map((n) => '<a href="?days=' + n + '">' + n + ' dagen</a>').join('')}
 <main>${cards.join('')}</main>
 ${await traffic.report(pool,days)}
 <p>De cijfers tonen de huidige status van records die binnen de periode zijn aangemaakt. Een scanresultaat kan gereed zijn terwijl de AI-controle nog loopt. Bij nul starts blijft het percentage leeg.</p>
 <p>Ook eigen tests kunnen meetellen. Dit overzicht telt geen unieke bezoekers. Aanvragen zijn afzonderlijk geteld en kunnen niet aan een specifieke verkeersbron worden toegeschreven.</p></html>`);
  });
}
module.exports = { register };
