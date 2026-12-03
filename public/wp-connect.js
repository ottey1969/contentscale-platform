/* WP Connect · one screen for the WordPress tools (owner 2026-12-03). Tabs, and opening a Free Growth report or a Free
   Pre-Write brief from its link. The tools are window.WordPressMetadataPreview from wp-connect-preview.js. The report key
   stays in the address hash: it is never sent to the server as part of the page address. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const L = text => (typeof window.WPConnectT === 'function' ? window.WPConnectT(text) : text);
  const tools = () => window.WordPressMetadataPreview || {};
  const tabs = [...document.querySelectorAll('[data-tab]')];
  const names = tabs.map(t => t.dataset.tab);
  const mounted = {};

  function hashState() {
    const parts = location.hash.replace(/^#/, '').split('&');
    const state = { tab: names.includes(parts[0]) ? parts[0] : 'overview' };
    for (const part of parts.slice(1)) { const i = part.indexOf('='); if (i > 0) state[part.slice(0, i)] = decodeURIComponent(part.slice(i + 1)); }
    return state;
  }
  function show(tab, keepHash) {
    for (const button of tabs) {
      const on = button.dataset.tab === tab;
      button.setAttribute('aria-selected', String(on));
      $('tab-' + button.dataset.tab).hidden = !on;
    }
    if (!keepHash) history.replaceState(null, '', '#' + tab);
    if (tab === 'audit' && !mounted.audit && tools().mountClientLinkAudit) { mounted.audit = true; tools().mountClientLinkAudit($('audit-tool')); }
  }
  // A Free Growth report link (…/free-growth/r/ID?k=KEY) or a Free Pre-Write brief link (…/free-pre-write/r…#KEY).
  function parseSource(value) {
    let url;
    try { url = new URL(String(value || '').trim(), location.origin); } catch { return null; }
    const growth = /\/free-growth\/r\/([A-Za-z0-9_-]{6,40})\/?$/.exec(url.pathname);
    const key = url.searchParams.get('k');
    if (growth && key && /^[A-Za-z0-9_-]{8,80}$/.test(key)) return { kind: 'growth', report: growth[1], k: key };
    const brief = url.hash.replace(/^#/, '');
    if (/\/free-pre-write\/r\/?$/.test(url.pathname) && /^[a-f0-9]{64}$/.test(brief)) return { kind: 'brief', brief };
    return null;
  }

  function openLinks(report, k) {
    const box = $('links-tool');
    box.replaceChildren();
    $('links-status').textContent = '';
    if (!tools().mountLinks) { $('links-status').textContent = L('De WP Connect-tools zijn niet geladen. Ververs de pagina.'); return; }
    tools().mountLinks(box, { publicId: report, token: k });
    const panel = box.querySelector('details'); if (panel) panel.open = true;
    history.replaceState(null, '', '#links&report=' + encodeURIComponent(report) + '&k=' + encodeURIComponent(k));
  }

  async function openMetadata(source) {
    const box = $('meta-tool'), status = $('meta-status');
    box.replaceChildren(); status.textContent = L('Bezig met openen…');
    $('meta-fields').hidden = source.kind !== 'growth';
    try {
      let options;
      if (source.kind === 'brief') {
        const response = await fetch('/api/free-pre-write/result', { cache: 'no-store', headers: { Authorization: 'Bearer ' + source.brief } });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || !result.target) throw Error(L('Deze brief kon niet worden geopend.'));
        if (!['EXPAND', 'OPTIMIZE'].includes(result.target.mode)) throw Error(L('Deze brief is voor een nieuwe pagina; er is nog geen bestaande pagina om te vergelijken.'));
        options = { url: result.target.url, source: { kind: 'free-prewrite' }, token: source.brief };
        history.replaceState(null, '', '#metadata&brief=' + encodeURIComponent(source.brief));
      } else {
        const response = await fetch('/api/free-growth/checks/' + encodeURIComponent(source.report) + '?identity=page&k=' + encodeURIComponent(source.k), { cache: 'no-store' });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || !result.url) throw Error(L('Dit rapport kon niet worden geopend.'));
        const draft = $('tab-metadata').dataset.testDraft;
        options = { url: result.url, source: { kind: 'free-growth', public_id: source.report }, token: source.k,
          fields: () => { const f = {}; const t = $('meta-title').value.trim(), d = $('meta-description').value.trim(); if (t) f.title = t; if (d) f.description = d; return f; },
          ...(draft ? { testDraftId: Number(draft) } : {}) };
        history.replaceState(null, '', '#metadata&report=' + encodeURIComponent(source.report) + '&k=' + encodeURIComponent(source.k));
      }
      if (!tools().mount) throw Error(L('De WP Connect-tools zijn niet geladen. Ververs de pagina.'));
      const page = document.createElement('p'); page.className = 'note'; page.textContent = L('Pagina: ') + options.url; box.append(page);
      tools().mount(box, options);
      const panel = box.querySelector('details'); if (panel) panel.open = true;
      status.textContent = '';
    } catch (error) { status.textContent = error.message; }
  }

  function start() {
    for (const button of tabs) button.addEventListener('click', () => show(button.dataset.tab));
    for (const card of document.querySelectorAll('[data-go]')) card.addEventListener('click', () => show(card.dataset.go));
    // Switching language keeps the open tab and report (they are in the hash).
    for (const link of document.querySelectorAll('[data-lang]')) link.addEventListener('click', () => { link.href = '/wp-connect?lang=' + link.dataset.lang + location.hash; });
    $('links-open').addEventListener('click', () => {
      const source = parseSource($('links-report').value);
      if (!source || source.kind !== 'growth') { $('links-status').textContent = L('Plak de volledige link van een Free Growth-rapport, met ?k=… erin.'); return; }
      openLinks(source.report, source.k);
    });
    $('meta-open').addEventListener('click', () => {
      const source = parseSource($('meta-source').value);
      if (!source) { $('meta-status').textContent = L('Plak de volledige link van een Free Pre-Write-brief of een Free Growth-rapport.'); return; }
      openMetadata(source);
    });
    route();
    // A link to another tab or report on this page (or Back) works without reloading.
    window.addEventListener('hashchange', route);
  }
  function route() {
    const state = hashState();
    show(state.tab, true);
    if (state.tab === 'links' && state.report && state.k) { $('links-report').value = location.origin + '/free-growth/r/' + state.report + '?k=' + state.k; openLinks(state.report, state.k); }
    if (state.tab === 'metadata' && state.brief) openMetadata({ kind: 'brief', brief: state.brief });
    if (state.tab === 'metadata' && state.report && state.k) openMetadata({ kind: 'growth', report: state.report, k: state.k });
  }
  // wp-connect-preview.js is loaded first (both deferred, in order).
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
