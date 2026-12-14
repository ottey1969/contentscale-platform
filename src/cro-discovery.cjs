'use strict';
const { randomUUID } = require('node:crypto');
const {
  parseRobots,
  robotsAllows,
  sitemapLocs,
} = require('./gsc-report/site-audit.cjs');
const { fetchPublicGrowthHtml } = require('./growth-public-html-reader.cjs');
const MAX = 500;
const categories = [
  [
    'Registratie',
    /register|registr|sign[-_]?up|aanmeld|open[-_]?(an[-_]?)?account|abrir[-_]cuenta/,
  ],
  [
    'Contact',
    /contact|call-us|offerte|quote|afspraak|booking|presupuesto|consulta/,
  ],
  ['Prijzen', /pricing|prices?|fees|tarie|prijzen|precio|tarifa/],
  [
    'Juridisch',
    /privacy|legal|cookie|disclaimer|terms|voorwaarden|condiciones/,
  ],
  ['Blog', /blog|news|nieuws|noticias|artic|insight|kennisbank/],
  ['Producten', /product|shop|winkel|tienda|funds?|fondsen|fondos/],
  [
    'Diensten',
    /service|dienst|servicio|invest|beleggen|inversi|trading|solutions/,
  ],
  [
    'Landingspagina’s',
    /landing|campaign|campagne|oferta|aanbieding|demo|trial/,
  ],
];
function classify(path) {
  if (/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/?)?$/.test(path)) return 'Homepage';
  return categories.find(([, pattern]) => pattern.test(path))?.[0] || 'Overig';
}
function safe(raw, origin, robots) {
  try {
    const url = new URL(raw);
    const path = decodeURIComponent(url.pathname).toLowerCase();
    if (
      url.origin !== origin ||
      url.username ||
      url.password ||
      url.search ||
      url.href.length > 600 ||
      /logout|delete|remove|unsubscribe|signout|log-out|wp-admin|wp-login|login|cart|reset|confirm|activate|token|\/api\/|\/admin\b|password|checkout|add-to-|%[a-f0-9]{2}/i.test(
        path,
      ) ||
      /\.(pdf|png|jpe?g|webp|svg|zip|xlsx?|docx?|mp4|css|js|gz|txt)$/i.test(
        path,
      ) ||
      !robotsAllows(robots, url.pathname)
    )
      return null;
    url.hash = '';
    return url.href;
  } catch {
    return null;
  }
}
const blocked = (e) => ['HTTP_429', 'HTTP_403'].includes(e.code);
async function discover(job, raw, { read, inspect, target }) {
  const start = target(raw),
    origin = new URL(start).origin;
  const items = new Map(),
    maps = new Set(),
    visited = new Set();
  const edges = new Map();
  const totals = job.totals = {maps:0,links:0,both:0,duplicates:0,excluded:0};
  job.checks = [];
  function check(kind,url){
    job.phase=kind;
    const row={kind,url,status:'Bezig',added:0};
    job.checks.push(row);
    return row;
  }
  function failure(e){
    return /^HTTP_\d{3}$/.test(e.code)?e.code:e.code==='REDIRECT_LIMIT'?'Redirect':'Leesfout';
  }
  let robots = parseRobots(''),
    partial = false,
    validMaps = 0;
  const get = (url, opts = {}) =>
    read(url, { limit: 1500000, timeout: 6000, redirects: 0, ...opts });
  const robotCheck=check('robots.txt',origin+'/robots.txt');
  try {
    const file = await get(origin + '/robots.txt', {
      allowText: true,
      limit: 262144,
    });
    if (file.truncated) throw Error('robots');
    robots = parseRobots(file.html);
    robotCheck.status='Gelezen · '+robots.sitemaps.length+' sitemapverwijzingen';
    if (
      robots.rules.length > 1000 ||
      robots.rules.some(
        (r) => r.path.length > 500 || r.path.split('*').length > 4,
      )
    )
      throw Error('robots');
  } catch (e) {
    robotCheck.status=failure(e);
    if (!['HTTP_404', 'HTTP_410'].includes(e.code)) throw Error('robots');
  }
  // Count candidates after the HTML reader has deduplicated links on each page.
  function add(raw, source, priority=0, row){
    const url=safe(raw,origin,robots);
    if(!url||/\.xml$/i.test(url)){totals.excluded++;return}
    let entry=items.get(url);
    if(!entry){
      if(items.size>=MAX){partial=true;return}
      const type=classify(decodeURIComponent(new URL(url).pathname).toLowerCase());
      const commercial=!['Blog','Juridisch','Overig'].includes(type);
      entry={url,type,commercial,sources:[],rank:url===start?10:commercial?5:priority,depth:null};
      items.set(url,entry);
      if(row)row.added++;
      job.found=items.size;
    }else{
      totals.duplicates++;
      entry.rank=Math.max(entry.rank,priority);
    }
    if(!entry.sources.includes(source)){
      entry.sources.push(source);
      if(source==='Link')totals.links++;
      if(source==='Sitemap'){totals.maps++;entry.mapUrl=row.url}
      if(source!=='Start'&&entry.sources.includes('Link')&&entry.sources.includes('Sitemap'))totals.both++;
    }
    return url;
  }
  add(start,'Start');
  const pushMap = (raw) => {
    const url = safe(raw, origin, robots);
    if (!url || visited.has(url)) return;
    if (maps.size < 50) maps.add(url);
    else partial = true;
  };
  robots.sitemaps.forEach(pushMap);
  const fallback = [
    origin + '/sitemap.xml',
    origin + '/sitemap_index.xml',
    origin + '/wp-sitemap.xml',
  ];
  const readPage = async (url) => {
    const row=check('Interne crawl',url);
    try {
      const page = await get(url);
      const parsed=inspect(page);
      const limited=page.truncated||parsed.linksLimited;
      if(limited)partial=true;
      row.status=limited?'Gedeeltelijk gelezen':'Gelezen';
      const links=[];
      edges.set(url,links);
      for(const [href,rank] of parsed.discovery){
        const dest=add(href,'Link',rank,row);
        if(dest)links.push([dest,parsed.linkLabels.get(href)||'']);
      }
    } catch (e) {
      row.status=failure(e);
      if (blocked(e)) throw e;
      partial = true;
    }
  };
  if (items.has(start) && !job.stop) await readPage(start);
  while (visited.size < 16 && items.size < MAX && !job.stop) {
    if (!maps.size) {
      if (validMaps || !fallback.length) break;
      pushMap(fallback.shift());
      if (!maps.size) continue;
    }
    const url = maps.values().next().value;
    maps.delete(url);
    visited.add(url);
    const row=check('Sitemap',url);
    try {
      const file = await get(url, { allowSitemapXml: true, limit: 3000000 });
      if (file.truncated) partial = true;
      const parsed = sitemapLocs(file.html);
      row.status=file.truncated?'Gedeeltelijk gelezen':parsed.sitemaps.length?'Index · '+parsed.sitemaps.length:parsed.urls.length?'URL’s · '+parsed.urls.length:'Geen bruikbare vermeldingen';
      if (parsed.urls.length || parsed.sitemaps.length) validMaps++;
      parsed.sitemaps.forEach(pushMap);
      for (const page of parsed.urls) {
        add(page.url, 'Sitemap',0,row);
        if (items.size >= MAX) break;
      }
    } catch (e) {
      row.status=failure(e);
      if (blocked(e)) throw e;
      if (!fallback.includes(url) && !['HTTP_404', 'HTTP_410'].includes(e.code))
        partial = true;
    }
    job.done++;
  }
  // Sample internal navigation even when a sitemap exists.
  const crawled = new Set([start]);
  while (!job.stop && items.size < MAX && crawled.size < (validMaps ? 4 : 12)) {
    const next = [...items.values()]
      .filter((x) => x.sources.includes('Link') && !crawled.has(x.url))
      .sort((a, b) => b.rank - a.rank)[0];
    if (!next) break;
    crawled.add(next.url);
    await readPage(next.url);
    job.done++;
  }
  if (
    [...items.values()].some(
      (x) => x.sources.includes('Link') && !crawled.has(x.url),
    )
  )
    job.navigationSample = true;
  if (!items.size) throw Error('empty');
  // Shortest observed link path, independent of priority-based crawl order.
  const queue=[];
  if(items.has(start)){items.get(start).depth=0;queue.push(start)}
  for(const parent of queue){
    for(const [href,anchor] of edges.get(parent)||[]){
      const child=items.get(href);
      if(child.depth!==null)continue;
      child.depth=items.get(parent).depth+1;
      child.parent=parent;
      child.anchor=anchor;
      queue.push(href);
    }
  }
  job.items = [...items.values()].sort((a, b) => b.rank - a.rank);
  job.start = start;
  job.validMaps = validMaps;
  job.partial = partial || maps.size > 0 || items.size === MAX;
}
async function scan(job, inventory, indices, { read, inspect }) {
  const pages = [],
    failed = [];
  const urls = indices.map((i) => inventory.items[i].url);
  job.total = urls.length;
  for (let i = 0; i < urls.length && !job.stop; i += 2) {
    const batch = urls.slice(i, i + 2);
    const results = await Promise.allSettled(
      batch.map(async (url) => {
        const page = inspect(
          await read(url, { limit: 1500000, timeout: 6500, redirects: 0 }),
        );
        if (page.url !== url) throw Error('redirect');
        delete page.discovery;
        return page;
      }),
    );
    results.forEach((r, j) => {
      if (r.status === 'fulfilled') pages.push(r.value);
      else {
        const code = r.reason?.code || '';
        failed.push({
          url: batch[j],
          status: require('./cro-paths.cjs').failureStatus(code),
        });
        if (blocked(r.reason)) {
          job.stop = true;
          job.refused = true;
        }
      }
    });
    job.done += batch.length;
    job.failed = failed.length;
    if (job.done < job.total && !job.stop)
      await new Promise((resolve) => setTimeout(resolve, 350));
  }
  if (!pages.length && !job.stop) throw Error('empty');
  if (pages.length)
    job.result = require('./cro-paths.cjs').attachPaths({
      start: inventory.start,
      at: new Date().toISOString(),
      pages,
      failed,
      attempts: job.done,
      limit: urls.length,
      remaining: urls.length - job.done,
      inventorySize: inventory.items.length,
      partialInventory: inventory.partial,
    },inventory.items);
}
function registerJobs(
  app,
  { guard, read = fetchPublicGrowthHtml, inspect, target, busy },
) {
  const path = '/api/owner/cro/jobs',
    deps = { read, inspect, target };
  let inventory, current;
  function expire(id) {
    setTimeout(() => {
      if (current?.id === id) current = null;
      if (inventory?.id === id) inventory = null;
    }, 3600000).unref();
  }
  const running = () => current?.state === 'running';
  const lookup = (id) => [current, inventory].find((j) => j && j.id === id);
  app.get(path + '/:id', guard, (req, res) => {
    const j = lookup(req.params.id);
    if (!j) return res.sendStatus(404);
    if (j.state === 'running')
      return res.json({
        state: j.state,
        done: j.done,
        total: j.total,
        found: j.found,
        phase:j.phase,totals:j.totals,
        failed: j.failed,
      });
    res.json(j);
  });
  const json = require('express').json({ limit: '12kb' });
  const check = (req, res, next) =>
    req.is('application/json') && req.get('sec-fetch-site') !== 'cross-site'
      ? next()
      : res.sendStatus(403);
  app.post(path + '/:id/stop', guard, check, (req, res) => {
    if (!running() || req.params.id !== current.id) return res.sendStatus(404);
    current.stop = true;
    res.sendStatus(202);
  });
  app.post(path, guard, check, json, (req, res) => {
    if (running() || busy()) return res.sendStatus(429);
    const { url, selection, inventory: id } = req.body || {};
    if (id !== undefined) {
      if (!inventory || id !== inventory.id) return res.sendStatus(409);
      if (
        !Array.isArray(selection) ||
        !selection.length ||
        selection.length > MAX ||
        new Set(selection).size !== selection.length ||
        selection.some(
          (i) => !Number.isInteger(i) || i < 0 || i >= inventory.items.length,
        )
      )
        return res.sendStatus(400);
    } else {
      try {
        target(url);
      } catch {
        return res.sendStatus(400);
      }
    }
    const job = (current = {
      id: randomUUID(),
      state: 'running',
      done: 0,
      found: 0,
    });
    res.status(202).json({ id: job.id });
    const task = id
      ? scan(job, inventory, selection, deps)
      : discover(job, url, deps);
    task
      .then(() => {
        job.state = job.stop ? 'stopped' : 'ready';
        if (!id && !job.stop) inventory = job;
      })
      .catch((e) => {
        job.state = 'error';
        job.error =
          e.message === 'robots'
            ? 'robots.txt kon niet veilig worden gelezen.'
            : blocked(e)
              ? 'Website weigert de controle.'
              : 'Geen pagina’s gelezen. Controleer de exacte HTTPS-URL, inclusief eventuele www en afsluitende slash.';
      })
      .finally(() => {
        expire(job.id);
      });
  });
  return running;
}
module.exports = { registerJobs, classify };
