'use strict';
const { parse } = require('parse5');
const {
  fetchPublicGrowthHtml,
  validateUrl,
} = require('./growth-public-html-reader.cjs');
const { ownerSessionValid } = require('./owner-session.cjs');
const action =
  /contact|offerte|quote|estimate|afspraak|book|reserv|buy|koop|comprar|presupuesto|aanvrag|request|sign up|registr|scan starten|start scan|demo|checkout|cita|consult|pricing|prijzen|precios/i;

function target(raw) {
  if (
    typeof raw !== 'string' ||
    (/^[a-z][a-z0-9+.-]*:/i.test(raw.trim()) &&
      !raw.trim().toLowerCase().startsWith('https://')) ||
    !raw.trim() ||
    raw.length > 1500
  )
    throw Error('URL');
  const url = validateUrl(
    /^https?:/i.test(raw.trim()) ? raw.trim() : 'https://' + raw.trim(),
  );
  if (url.search || !url.hostname.includes('.')) throw Error('URL');
  return url.href;
}
function inspect({ html, final_url, truncated }) {
  const url = new URL(final_url);
  url.search = url.hash = '';
  const p = {
    url: url.href,
    partial: !!truncated,
    h1: 0,
    viewport: false,
    forms: [],
    buttons: 0,
    tel: 0,
    email: 0,
    chat: 0,
    actions: [],
    tags: [],
    trust: false,
    consent: false,
    nav: 0,
  };
  const signals = new Set();
  let base = url,
    seenBase = false;
  const stack = [[parse(html), -1]];
  while (stack.length) {
    const [node, parentForm] = stack.pop();
    const a = Object.fromEntries(
      (node.attrs || []).map((x) => [x.name, x.value]),
    );
    const t = node.tagName;
    let form = parentForm;
    if (t === 'base' && !seenBase && a.href) {
      seenBase = true;
      try {
        base = new URL(a.href, url);
      } catch {}
    }
    if (t === 'script') {
      const s = (a.src || '') + ' ' + (node.childNodes[0]?.value || '');
      if (/\bG-[A-Z0-9]{6,}\b/.test(s)) signals.add('GA4');
      if (/GTM-[A-Z0-9]+/.test(s)) signals.add('GTM');
      if (/clarity\.ms\/tag/i.test(s)) signals.add('Clarity');
      if (/tawk\.to|crisp\.chat|intercom\.io/i.test(s)) p.chat++;
      if (/cookiebot|cookieyes|onetrust|consent[. (]/i.test(s))
        p.consent = true;
      continue;
    }
    if (
      ['style', 'template', 'noscript', 'svg'].includes(t) ||
      a.hidden !== undefined
    )
      continue;
    if (
      t === 'meta' &&
      a.name?.toLowerCase() === 'viewport' &&
      /width\s*=\s*device-width/i.test(a.content)
    )
      p.viewport = true;
    if (t === 'h1') p.h1++;
    if (t === 'nav') p.nav++;
    if (t === 'form') form = p.forms.push(0) - 1;
    if (
      form >= 0 &&
      ['input', 'select', 'textarea'].includes(t) &&
      a.required !== undefined &&
      a.disabled === undefined &&
      !/^(hidden|button|submit|reset|image)$/i.test(a.type)
    )
      p.forms[form]++;
    if (t === 'button' || (t === 'input' && /^(submit|button)$/i.test(a.type)))
      p.buttons++;
    if (
      /reviews?|testimonials?|ervaringen|opiniones|reseñas|garantie|warranty|garantía/i.test(
        node.value || '',
      )
    )
      p.trust = true;
    if (/cookies?|consentimiento/i.test(node.value || '')) p.consent = true;
    if (t === 'a' && a.href) {
      if (/^tel:/i.test(a.href)) p.tel++;
      else if (/^mailto:/i.test(a.href)) p.email++;
      else if (/wa\.me\/|whatsapp\.com\//i.test(a.href)) p.chat++;
      else if (p.actions.length < 12) {
        const label = (
          a['aria-label'] || node.childNodes.map((c) => c.value || '').join(' ')
        )
          .trim()
          .replace(/\s+/g, ' ')
          .slice(0, 80);
        try {
          const link = new URL(a.href, base);
          if (
            link.protocol === 'https:' &&
            !link.username &&
            !link.password &&
            !link.search &&
            action.test(label + ' ' + link.pathname)
          ) {
            link.hash = '';
            if (!p.actions.some((x) => x.href === link.href))
              p.actions.push({
                label,
                href: link.href,
                internal: link.origin === url.origin,
              });
          }
        } catch {}
      }
    }
    for (let i = (node.childNodes?.length || 0) - 1; i >= 0; i--)
      stack.push([node.childNodes[i], form]);
  }
  p.tags = [...signals];
  return p;
}
async function audit(raw, read = fetchPublicGrowthHtml) {
  const start = target(raw);
  const get = async (url) =>
    inspect(await read(url, { limit: 1500000, timeout: 5500, redirects: 3 }));
  const first = await get(start);
  const links = first.actions
    .filter(
      (x) =>
        x.internal &&
        x.href !== first.url &&
        !/logout|delete|remove|unsubscribe|cart\/add|signout/i.test(x.href),
    )
    .slice(0, 3);
  const pages = [first],
    failed = [];
  const results = await Promise.allSettled(
    links.map(async (x) => get(target(x.href))),
  );
  results.forEach((r, i) => {
    if (
      r.status === 'rejected' ||
      new URL(r.value.url).origin !== new URL(first.url).origin
    )
      failed.push({
        url: links[i].href,
        status: /^HTTP_\d{3}$/.test(r.reason?.code) ? r.reason.code : '?',
      });
    else if (!pages.some((p) => p.url === r.value.url)) pages.push(r.value);
  });
  return { start, at: new Date().toISOString(), pages, failed };
}
function register(app, key, read) {
  const guard = (req, res, next) => {
    res.set({
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy':
        "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
    });
    if (!ownerSessionValid(req, key)) return res.sendStatus(404);
    next();
  };
  app.get('/owner/cro', guard, (_, res) =>
    res.sendFile(__dirname + '/cro-audit.html', { cacheControl: false }),
  );
  let busy = false;
  app.post(
    '/api/owner/cro',
    guard,
    require('express').json({ limit: '4kb' }),
    async (req, res) => {
      if (
        !req.is('application/json') ||
        req.get('sec-fetch-site') === 'cross-site'
      )
        return res.sendStatus(403);
      if (busy) return res.sendStatus(429);
      busy = true;
      try {
        res.json(await audit(req.body?.url, read));
      } catch (e) {
        res
          .status(422)
          .json({
            error: /^HTTP_\d{3}$/.test(e.code)
              ? e.code
              : 'Check public HTTPS URL without query parameters or site availability.',
          });
      } finally {
        busy = false;
      }
    },
  );
}
module.exports = { audit, register };
