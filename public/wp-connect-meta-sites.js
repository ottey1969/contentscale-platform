/* WP Connect · SEO title and meta description on a connected client site (owner 2026-12-03: "ja bouwen").
   Read the current Rank Math values and what the public page shows, approve a new value per field (the current value is
   the backup), place it after the confirmation word, check the public page, restore per field.
   Texts are Dutch in the code and translated by wp-connect-i18n.js. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const L = text => (typeof window.WPConnectT === 'function' ? window.WPConnectT(text) : text);
  const CONFIRM_WORD = ({ en: 'publish', es: 'publicar' })[(window.WPConnectT && window.WPConnectT.lang) || 'nl'] || 'publiceer';
  const el = (tag, props = {}, ...children) => { const n = Object.assign(document.createElement(tag), props); n.append(...children.filter(c => c != null)); return n; };
  const pathOf = url => { try { const u = new URL(url); return decodeURI(u.pathname + u.search) || '/'; } catch (error) { return url; } };
  const pageLink = url => Object.assign(document.createElement('a'), { href: url, target: '_blank', rel: 'noopener', textContent: pathOf(url), title: url });
  const ISSUES = {
    VERIFIED_ADMIN_REQUIRED: 'Log in als beheerder (beheerderssleutel ontbreekt of is onjuist).',
    WP_CONNECT_SITE_NOT_FOUND: 'Deze site is niet (meer) gekoppeld.',
    WP_CONNECT_PAGE_REQUIRED: 'Vul het adres van een pagina in.',
    WP_CONNECT_META_SCOPE: 'Deze pagina hoort niet bij de gekozen site.',
    WP_CONNECT_META_PAGE_NOT_FOUND: 'Op dit adres staat geen gepubliceerde pagina of bericht. Gebruik het exacte adres, met de slash aan het eind.',
    WP_CONNECT_PLUGIN_UPDATE_REQUIRED: 'Werk de plugin ContentScale Connect op deze site bij naar 0.10.0 of hoger.',
    WP_CONNECT_META_READ_FAILED: 'De plugin kon de waarden niet aanleveren. Controleer of ContentScale Connect actief en gekoppeld is.',
    WP_CONNECT_META_RANK_MATH_REQUIRED: 'Deze site gebruikt geen Rank Math (alleen). Titels en beschrijvingen kunnen hier alleen worden gelezen.',
    WP_CONNECT_META_SITE_BLOCKED: 'Voor deze site staat het aanpassen van titels en beschrijvingen uit. Lezen kan wel.',
    WP_CONNECT_META_PROPOSAL_INVALID: 'Gebruik gewone tekst zonder < of >, anders dan de huidige waarde (titel max. 200, beschrijving max. 500 tekens).',
    WP_CONNECT_META_CHANGED: 'De waarde is in WordPress veranderd sinds je hem las. Er is niets gewijzigd; lees de waarden opnieuw.',
    WP_CONNECT_META_WRITE_UNVERIFIED: 'WordPress bevestigde de wijziging niet. Controleer de pagina in WordPress.',
    WORDPRESS_LINK_WRITE_CONFIRMATION_REQUIRED: 'Typ eerst het bevestigingswoord.',
    WORDPRESS_LINK_WRITE_STATE_INVALID: 'Dit kan in de huidige status niet.',
    WORDPRESS_LINK_PUBLIC_READ_UNAVAILABLE: 'De openbare pagina kon nu niet worden gelezen. Probeer het later opnieuw.'
  };
  const STATUS = {
    PREPARED: 'Goedgekeurd, back-up gemaakt', APPLY_REQUESTED: 'Bezig met plaatsen', APPLIED: 'Geplaatst',
    ROLLBACK_REQUESTED: 'Bezig met herstellen', ROLLED_BACK: 'Hersteld', WRITE_UNVERIFIED: 'Niet bevestigd, controleer in WordPress'
  };
  const FIELD = { title: 'SEO-titel', description: 'Metabeschrijving' };
  // end texts
  let current = null;

  function adminKey() {
    const stored = window.WordPressMetadataPreview && window.WordPressMetadataPreview.sessionKey && window.WordPressMetadataPreview.sessionKey();
    return stored || ($('sites-admin-key') && $('sites-admin-key').value.trim()) || '';
  }
  async function api(path, body) {
    const response = await fetch(path, {
      method: body === undefined ? 'GET' : 'POST', cache: 'no-store',
      headers: Object.assign({ 'X-Admin-Key': adminKey() }, body === undefined ? {} : { 'Content-Type': 'application/json' }),
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.success) {
      const issue = (data.issues || [])[0] || '';
      throw Error(ISSUES[issue] ? L(ISSUES[issue]) : L('Dat lukte niet.') + (issue ? ' (' + issue + ')' : ''));
    }
    return data;
  }
  const say = (id, text) => { $(id).textContent = text; };
  const siteId = () => Number($('meta-site').value) || 0;

  async function loadSites() {
    try {
      const sites = (await api('/api/wp-connect/sites')).sites;
      const select = $('meta-site'), was = select.value;
      select.replaceChildren(el('option', { value: '', textContent: L('Kies een gekoppelde site') }),
        ...sites.map(site => el('option', { value: String(site.id), textContent: site.label ? site.origin + ' · ' + site.label : site.origin })));
      if (sites.some(site => String(site.id) === was)) select.value = was;
      if (!sites.length) say('meta-site-status', L('Nog geen gekoppelde sites.'));
    } catch (error) { say('meta-site-status', error.message); }
  }

  const shownValue = f => f.state === 'present' ? f.value : f.state === 'absent' ? L('(leeg: Rank Math gebruikt de standaardinstelling)') : L('(meerdere of ongeldige waarden: pas dit in WordPress aan)');
  function counter(input, limit) {
    const out = el('span', { className: 'count' });
    const update = () => { const n = [...input.value.trim()].length; out.textContent = n + ' / ' + limit + L(' tekens aanbevolen'); out.classList.toggle('over', n > limit); };
    input.addEventListener('input', update); update();
    return out;
  }
  async function read() {
    const box = $('meta-site-current'); box.replaceChildren(); current = null;
    if (!siteId()) { say('meta-site-status', L('Kies eerst een gekoppelde site.')); return; }
    say('meta-site-status', L('Bezig…'));
    try {
      const page = (await api('/api/wp-connect/sites/' + siteId() + '/meta?url=' + encodeURIComponent($('meta-site-url').value.trim()))).page;
      current = page;
      say('meta-site-status', page.writable ? L('Huidige waarden gelezen. Pas een veld aan en keur het goed.') : L(ISSUES[page.blocked_reason] || 'Dat lukte niet.'));
      for (const field of ['title', 'description']) {
        const stored = page.fields[field];
        const shown = page.public.status === 'observed' ? (page.public[field] || L('(niets)')) : L('(openbare pagina niet leesbaar)');
        const input = field === 'title'
          ? el('input', { maxLength: 200, value: stored.state === 'present' ? stored.value : '', autocomplete: 'off' })
          : el('textarea', { rows: 3, maxLength: 500, value: stored.state === 'present' ? stored.value : '' });
        input.id = 'meta-site-new-' + field;
        const approve = el('button', { type: 'button', className: 'small', textContent: L('Goedkeuren en back-up maken') });
        approve.disabled = !page.writable || stored.state === 'unsupported';
        approve.addEventListener('click', () => prepare(field, input.value, approve));
        box.append(el('div', { className: 'meta-field' }, el('h3', { textContent: L(FIELD[field]) }),
          el('dl', {}, el('dt', { textContent: L('Nu in Rank Math') }), el('dd', { textContent: shownValue(stored) }),
            el('dt', { textContent: L('Openbare pagina toont') }), el('dd', { textContent: shown })),
          el('label', {}, L('Nieuwe waarde'), input), counter(input, page.limits[field]), el('div', {}, approve)));
      }
    } catch (error) { say('meta-site-status', error.message); }
    loadJobs();
  }
  async function prepare(field, value, button) {
    button.disabled = true;
    try {
      await api('/api/wp-connect/sites/' + siteId() + '/meta-jobs', { url: current.url, post_id: current.post_id, field, current: current.fields[field], proposed: value });
      button.textContent = L('Goedgekeurd');
      say('meta-site-status', L('Goedgekeurd. Plaats de wijziging hieronder met het bevestigingswoord.'));
      await loadJobs();
    } catch (error) { button.disabled = false; say('meta-site-status', error.message); }
  }
  async function loadJobs() {
    const body = $('meta-site-jobs');
    body.replaceChildren();
    $('meta-site-jobs-box').hidden = !siteId();
    if (!siteId()) return;
    try {
      const jobs = (await api('/api/wp-connect/meta-jobs?site_id=' + siteId())).jobs;
      body.replaceChildren(...jobs.map(job => {
        const actions = el('td', {});
        if (job.status === 'PREPARED') actions.append(el('button', { type: 'button', className: 'small', textContent: L('Plaatsen'), onclick: () => act(job, 'apply') }));
        if (job.status === 'APPLIED') actions.append(el('button', { type: 'button', className: 'small', textContent: L('Herstellen'), onclick: () => act(job, 'rollback') }));
        if (['APPLIED', 'ROLLED_BACK'].includes(job.status)) actions.append(el('button', { type: 'button', className: 'small', textContent: L('Opnieuw controleren'), onclick: () => act(job, 'verify') }));
        const checked = job.public_verified === true ? L('openbare pagina klopt') : job.public_verified === false ? L('openbare pagina nog niet bijgewerkt')
          : ['APPLIED', 'ROLLED_BACK'].includes(job.status) ? L('niet exact te controleren (variabelen zoals %title%)') : '';
        return el('tr', {}, el('td', { className: 'path' }, pageLink(job.source)), el('td', { textContent: L(FIELD[job.field] || job.field) }),
          el('td', { textContent: job.before === null ? L('(leeg)') : job.before }), el('td', { textContent: job.proposed }),
          el('td', {}, L(STATUS[job.status] || job.status), checked ? el('div', { className: 'note', textContent: checked }) : null), actions);
      }));
      $('meta-site-jobs-empty').hidden = jobs.length > 0;
    } catch (error) { say('meta-site-jobs-status', error.message); }
  }
  async function act(job, operation) {
    if (operation !== 'verify' && $('meta-site-confirm').value.trim().toLowerCase() !== CONFIRM_WORD) {
      say('meta-site-jobs-status', L('Typ ') + CONFIRM_WORD + L(' in het bevestigingsveld en klik opnieuw.')); $('meta-site-confirm').focus(); return;
    }
    say('meta-site-jobs-status', L('Bezig…'));
    try {
      const data = await api('/api/wp-connect/meta-jobs/' + job.id + '/' + operation, operation === 'verify' ? {} : { confirmation: 'publiceer' });
      $('meta-site-confirm').value = '';
      say('meta-site-jobs-status', data.public_verified === true ? L('Klaar. De openbare pagina is gecontroleerd en klopt.')
        : data.public_verified === null ? L('Opgeslagen in WordPress. De waarde bevat variabelen, dus de openbare pagina is niet exact te vergelijken.')
        : L('Opgeslagen in WordPress. De openbare pagina toont het nog niet (cache?); controleer later opnieuw.'));
    } catch (error) { say('meta-site-jobs-status', error.message); }
    await loadJobs();
  }

  function start() {
    if (!$('meta-site')) return;
    $('meta-confirm-word').textContent = CONFIRM_WORD;
    $('meta-site-load').addEventListener('click', read);
    $('meta-site').addEventListener('change', () => { $('meta-site-current').replaceChildren(); say('meta-site-status', ''); loadJobs(); });
    if (adminKey()) loadSites();
    if ($('sites-admin-key')) $('sites-admin-key').addEventListener('change', loadSites);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
