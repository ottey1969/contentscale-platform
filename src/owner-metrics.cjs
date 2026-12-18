'use strict';
const { ownerSessionValid } = require('./owner-session.cjs');
// Only fixed identifiers and predicates. No customer input or individual rows.
const sources = [
  [
    'Quick Scan',
    'prospect_quick_scans',
    'Created',
    'TRUE',
    {
      Started: 'scan_started_at IS NOT NULL',
      'Started with results ready':
        'scan_started_at IS NOT NULL AND scan_completed_at IS NOT NULL',
      'Failed': "status='failed'",
    },
  ],
  [
    'Free Growth',
    'growth_free_checks',
    'Uncached checks',
    'cached_from IS NULL',
    { Completed: "status='DONE'", Failed: "status='FAILED'" },
  ],
  [
    'Free Pre-Write',
    'prewrite_briefs',
    'Public briefs',
    'public_access_hash IS NOT NULL AND client_id IS NULL',
    {
      Open: "status='open'",
      Published: "status='published'",
      Failed: "status='failed'",
    },
  ],
  [
    'Rank Tracker',
    'rank_free_accounts',
    'Registrations',
    'TRUE',
    { 'Email confirmed': 'verified_at IS NOT NULL' },
  ],
  [
    'Free Growth · Contact',
    'growth_free_hire_requests',
    'Enquiries',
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
        'Results per scan start',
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
    return '<section><h2>' + name + '</h2>Unavailable</section>';
  }
}
function register(app, pool, key) {
  const traffic = require("./home-traffic.cjs");
  traffic.register(app,pool,key);
  const sites=require('./site-conversions.cjs');
  const intelligence=require('./conversion-intelligence.cjs');
  sites.register(app,pool);
  const profiles=require('./conversion-profile.cjs');
  profiles.register(app,pool,key);
  require('./cro-share.cjs').register(app,pool,key);
  require('./cro-assessment.cjs').register(app,pool,key);
  app.get('/owner/metrics', async (req, res) => {
    const nonce = require('node:crypto').randomBytes(18).toString('base64');
    res.set({
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex',
      'Content-Security-Policy':
        `default-src 'none'; connect-src 'self'; form-action 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; frame-ancestors 'none'`,
    });
    if (!ownerSessionValid(req, key)) return res.sendStatus(404);
    const days = req.query.days ?? '7';
    if (!['7', '30', '90'].includes(days)) return res.sendStatus(400);
    const site=req.query.site??'';
    if(site!=='' && !sites.projects().has(site))return res.sendStatus(400);
    const at = new Date().toISOString();
    const cards = site?[]:await Promise.all(
      sources.map((s) => card(pool, Number(days), at, s)),
    );
    res.send(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <title>Conversion Intelligence · ContentScale</title>
 <style>body{max-width:980px;margin:4vh auto;padding:16px;background:#f1f6f8;color:#173349;font:16px/1.55 system-ui}h1{font-size:clamp(25px,5vw,38px)}a{color:#00685f;margin-right:15px}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,290px),1fr));gap:16px;margin:24px 0}section{background:white;border-radius:14px;padding:20px}h2{font-size:19px;margin-top:0}div{display:flex;justify-content:space-between;gap:12px;border-top:1px solid #dde7ef;padding:9px 0}b{color:#00685f}
 .case{border-top:4px solid #00685f;margin:16px 0}.case label{display:block;font-weight:650;margin-top:12px}.case textarea{display:block;box-sizing:border-box;width:100%;font:inherit;border:1px solid #9db6c7;border-radius:8px;padding:10px}
 #form-scenario{border-left:4px solid #00685f;padding:16px;background:white;margin:16px 0}
 #form-scenario label{display:block;margin:12px 0}#form-scenario input{display:block;width:8em;padding:8px;font:inherit}
 #form-scenario output{display:block;background:#e4f5ef;color:#064d46;font-weight:650;padding:12px;overflow-wrap:anywhere}
 .case button{background:#00685f;color:white;padding:12px;font:inherit;border:0;border-radius:8px;cursor:pointer}
 @media(prefers-reduced-motion:no-preference){.case button{transition:transform .15s}.case button:hover{transform:translateY(-2px)}.case button:active{transform:scale(.97)}}
 #intake{border:1px solid #bed7da;border-radius:14px;background:white;padding:18px;margin:18px 0}
 #intake summary{cursor:pointer;font-size:19px;font-weight:700;color:#00685f}
 #profile fieldset{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,245px),1fr));gap:14px;border:0;border-top:1px solid #cddde1;padding:14px 0;margin:12px 0;min-width:0}
 #profile legend{font-weight:750;padding:0 8px 0 0}
 #profile label{font-size:14px;font-weight:600}
 #profile label:has(textarea){grid-column:1/-1}
 #profile input,#profile textarea{display:block;width:100%;box-sizing:border-box;border:1px solid #9db6c7;border-radius:8px;padding:10px;font:400 16px system-ui;margin-top:5px}
 #profile button{background:#00685f;color:white;padding:12px;border:0;border-radius:8px;cursor:pointer;font:inherit}
 #profile button[aria-busy]::before{content:'';display:inline-block;width:.8em;height:.8em;border:2px solid;border-right-color:transparent;border-radius:50%;margin-right:8px;animation:rotate .75s linear infinite}
 @media(prefers-reduced-motion:no-preference){#profile button{transition:transform .15s}#profile button:hover{transform:translateY(-2px)}#profile button:active{transform:scale(.97)}}
 @media(prefers-reduced-motion:reduce){#profile button[aria-busy]::before{content:none}}
 #profileRoute{color:#00685f;font-weight:650;overflow-wrap:anywhere}
 article{overflow:auto;background:white;border-radius:12px}table{width:100%;border-collapse:collapse;font-size:14px}td,th{padding:12px;text-align:left;border-bottom:1px solid #dde7ef;vertical-align:top;overflow-wrap:anywhere;min-width:90px}th{background:#e1f2ee;color:#11504e}td:first-child{min-width:160px}h2{margin-top:30px}nav{margin-bottom:12px}
 .periods{display:flex;gap:8px;flex-wrap:wrap}
 .periods a{display:inline-flex;align-items:center;gap:7px;margin:0;background:white;border:1px solid #b6ccd3;border-radius:10px;padding:10px 14px;text-decoration:none;font-weight:650;transition:transform .16s,background .16s,box-shadow .16s}
 .periods a:hover{transform:translateY(-2px);box-shadow:0 4px 10px #1234;background:#d9f3ef}
 .periods a:active{transform:scale(.97)}
 .periods a:focus-visible{outline:3px solid #13679e;outline-offset:3px}
 .periods [aria-current],.periods [aria-busy],.periods a[aria-current]:hover,.periods a[aria-busy]:hover{background:#00685f;color:white}
 .periods [aria-current]::before{content:'✓'}
 .periods [aria-busy]::before{content:'';width:.85em;height:.85em;border:2px solid;border-right-color:transparent;border-radius:50%;animation:rotate .75s linear infinite}
 @keyframes rotate{to{transform:rotate(360deg)}}
 @media(prefers-reduced-motion:reduce){.periods a,.periods a:hover,.periods a:active{transition:none;transform:none}.periods [aria-busy]::before{animation:none}}
 #periodStatus{display:block;color:#00685f;min-height:1.55em}
 </style>
 ${site?require('./cro-workspace.cjs').shell('metrics',nonce):'<a href="/owner">← Owner overview</a> · <a href="/owner/cro/dashboard">CRO-dashboard</a>'}<h1>Conversion Intelligence</h1>
 ${intelligence.navigation(days,site)}
 <p>ContentScale · Last ${days} days ending ${at.slice(0, 16).replace('T', ' ')} UTC</p>
 <nav class="periods" aria-label="Reporting period">
 ${[7, 30, 90].map((n) => '<a href="?days=' + n + (site?'&amp;site='+site:'') + '"' + (n===Number(days)?' aria-current="page"':'') + '>' + n + ' days</a>').join('')}
 </nav>
 <span id="periodStatus" role="status"></span>
 <script nonce="${nonce}">
 ${site?'window.addEventListener("DOMContentLoaded",'+profiles.bindProfile.toString()+');':''}
 const periods=document.querySelectorAll('.periods');
 const note=document.getElementById('periodStatus');
 let loading,timer;
 function resetPeriod(){
   clearTimeout(timer);
   if(loading) loading.removeAttribute('aria-busy');
   loading=null;
   note.textContent='';
 }
 periods.forEach(nav=>nav.addEventListener('click',event=>{
   const link=event.target.closest('a');
   if(!link || event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)return;
   if(loading){event.preventDefault();return}
   loading=link;
   link.setAttribute('aria-busy','true');
   note.textContent='Loading results for '+link.textContent+'…';
   timer=setTimeout(()=>{resetPeriod();note.textContent='Loading is taking longer. Select the period again if the page does not open.'},20000);
 }));
 window.addEventListener('pageshow',resetPeriod);
 window.addEventListener('DOMContentLoaded',()=>{
   const scenario=document.getElementById('form-scenario');
   const profile=document.getElementById('profile');
   if(scenario && profile){
     const [recover,close]=scenario.querySelectorAll('input');
     const value=profile.elements.namedItem('value'),currency=profile.elements.namedItem('currency');
     const output=scenario.querySelector('output');
     const update=()=>{
       if(!recover.validity.valid || !close.validity.valid){
         output.textContent='Enter both percentages from 0 to 100.';
         return;
       }
       const extra=Number(scenario.dataset.gap)*recover.valueAsNumber/100*Number(scenario.dataset.yield);
       const customers=extra*close.valueAsNumber/100;
       const format=n=>n.toLocaleString('en-GB',{maximumFractionDigits:2});
       output.textContent='Estimated additional confirmations · '+format(extra)+' · Expected customers · '+format(customers);
       const amount=value.value.trim().replace(',','.');
       if(!amount || !value.validity.valid || !currency.value || !currency.validity.valid){
         output.textContent+=' · Enter customer value and currency in step 01 to estimate value.';
         return;
       }
       output.textContent+=' · Potential value · '+currency.value.toUpperCase()+' '+format(customers*Number(amount));
     };
     for(const field of [recover,close,value,currency])field.addEventListener('input',update);
     update();
   }
   const box=document.querySelector('.case');
   if(!box)return;
   const status=box.querySelector('[role=status]');
   box.querySelector('button').onclick=()=>{
     try{
       const body=[box.querySelector('h2').textContent,box.querySelector('p').textContent,new Date().toISOString(),
         ...Array.from(box.querySelectorAll('#proofTest output'),el=>box.querySelector('#proofTest select').selectedOptions[0].textContent+' · '+el.textContent),
         ...Array.from(box.querySelectorAll('textarea'),el=>el.labels[0].innerText+' — '+el.value)];
       const a=document.createElement('a');
       a.href=URL.createObjectURL(new Blob([body.join('\\n\\n')],{type:'text/plain;charset=utf-8'}));
       a.download='CRO-'+box.dataset.site+'.txt';
       a.click();
       setTimeout(()=>URL.revokeObjectURL(a.href),30000);
       status.textContent='✓ Download requested';
     }catch{status.textContent='Copy your notes before leaving the page.'}
   };
 });
 </script>
 ${site?await intelligence.report(pool,site,Number(days)):`<main>${cards.join('')}</main>
 ${await traffic.report(pool,days)}
 <p>Counts reflect the current status of records created during this period. Scan results may be ready before the AI check finishes. Rates are blank when no scans were started.</p>
 <p>Ook eigen tests kunnen meetellen. Dit overzicht telt geen unieke bezoekers. Enquiries zijn afzonderlijk geteld en kunnen niet aan een specifieke verkeersbron worden toegeschreven.</p>`}</html>`);
  });
}
module.exports = { register };
