/* WP Connect · connected client sites (owner 2026-12-03): a pairing code instead of a shared password, the list of
   connected sites, and internal links (incoming and outgoing) placed with backup, confirmation, public check and restore.
   Texts are Dutch in the code and translated by wp-connect-i18n.js. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const L = text => (typeof window.WPConnectT === 'function' ? window.WPConnectT(text) : text);
  const CONFIRM_WORD = ({ en: 'publish', es: 'publicar' })[(window.WPConnectT && window.WPConnectT.lang) || 'nl'] || 'publiceer';
  const el = (tag, props = {}, ...children) => { const n = Object.assign(document.createElement(tag), props); n.append(...children.filter(c => c != null)); return n; };
  const ISSUES = {
    VERIFIED_ADMIN_REQUIRED: 'Log in als beheerder (beheerderssleutel ontbreekt of is onjuist).',
    WP_CONNECT_SITE_NOT_FOUND: 'Deze site is niet (meer) gekoppeld.',
    WORDPRESS_LINK_SCOPE: 'Deze pagina hoort niet bij de gekozen site.',
    WP_CONNECT_PAGE_NOT_IN_SITE: 'Deze pagina staat niet tussen de gepubliceerde pagina\'s die WordPress teruggeeft.',
    WORDPRESS_INVENTORY_READ_FAILED: 'De pagina\'s van deze site konden niet worden gelezen.',
    WORDPRESS_LINK_REVIEW_CHANGED: 'De pagina is intussen veranderd. Zoek de voorstellen opnieuw.',
    WORDPRESS_LINK_TARGET_UNVERIFIED: 'De doelpagina kon niet openbaar worden gecontroleerd.',
    WORDPRESS_LINK_ALREADY_LINKED: 'Deze pagina linkt al naar de doelpagina.',
    WORDPRESS_LINK_RAW_PLACEMENT: 'Deze alinea kan niet veilig automatisch worden aangepast (bijvoorbeeld een pagebuilder).',
    WORDPRESS_LINK_RAW_UNSUPPORTED: 'Deze pagina kan niet veilig automatisch worden aangepast (bijvoorbeeld Elementor).',
    WORDPRESS_LINK_ANCHOR_NOT_UNIQUE: 'De ankertekst staat niet precies één keer in één alinea.',
    WORDPRESS_LINK_WRITE_CONFIRMATION_REQUIRED: 'Typ eerst het bevestigingswoord.',
    WORDPRESS_LINK_REVISION_CONFLICT: 'De pagina is in WordPress veranderd sinds de back-up. Er is niets gewijzigd.',
    WORDPRESS_LINK_WRITE_UNVERIFIED: 'WordPress bevestigde de wijziging niet. Controleer de pagina in WordPress.',
    WORDPRESS_LINK_WRITE_STATE_INVALID: 'Dit kan in de huidige status niet.',
    WORDPRESS_LINK_PUBLIC_READ_UNAVAILABLE: 'De openbare pagina kon nu niet worden gelezen. Probeer het later opnieuw.'
  };
  const STATUS = {
    PREPARED: 'Goedgekeurd, back-up gemaakt', APPLY_REQUESTED: 'Bezig met plaatsen', APPLIED: 'Geplaatst',
    ROLLBACK_REQUESTED: 'Bezig met herstellen', ROLLED_BACK: 'Hersteld', WRITE_UNVERIFIED: 'Niet bevestigd, controleer in WordPress'
  };
  let sites = [];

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

  // ---- Connect tab ----
  async function makeCode() {
    say('pair-status', L('Bezig…'));
    try {
      const data = await api('/api/wp-connect/pairing-codes', { label: $('pair-label').value.trim() });
      const until = new Date(data.expires_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      $('pair-code').textContent = data.code;
      $('pair-result').hidden = false;
      say('pair-status', L('Geldig tot ') + until + L('. De code werkt één keer.'));
    } catch (error) { say('pair-status', error.message); }
  }
  async function loadSites() {
    try {
      sites = (await api('/api/wp-connect/sites')).sites;
      say('sites-status', sites.length ? '' : L('Nog geen gekoppelde sites.'));
    } catch (error) { sites = []; say('sites-status', error.message); }
    const body = $('sites-list');
    body.replaceChildren(...sites.map(site => el('tr', {},
      el('td', {}, site.origin, site.label ? el('div', { className: 'note', textContent: site.label }) : null),
      el('td', { textContent: site.wp_user }),
      el('td', { textContent: String(site.links_live) }),
      el('td', {}, el('button', { type: 'button', className: 'small', textContent: L('Ontkoppelen'), onclick: () => disconnect(site) })))));
    $('sites-table').hidden = !sites.length;
    const select = $('place-site'), current = select.value;
    select.replaceChildren(el('option', { value: '', textContent: L('Kies een gekoppelde site') }),
      ...sites.map(site => el('option', { value: String(site.id), textContent: site.label ? site.origin + ' · ' + site.label : site.origin })));
    if (sites.some(site => String(site.id) === current)) select.value = current;
  }
  async function disconnect(site) {
    if ($('sites-confirm').value.trim().toLowerCase() !== site.origin.replace(/^https:\/\//, '')) {
      say('sites-status', L('Typ de domeinnaam (bijvoorbeeld ') + site.origin.replace(/^https:\/\//, '') + L(') in het veld om te ontkoppelen.'));
      $('sites-confirm-row').hidden = false; $('sites-confirm').focus(); return;
    }
    try { await api('/api/wp-connect/sites/' + site.id + '/disconnect', {}); $('sites-confirm').value = ''; $('sites-confirm-row').hidden = true; await loadSites(); }
    catch (error) { say('sites-status', error.message); }
  }

  // ---- Place links tab ----
  const siteId = () => Number($('place-site').value) || 0;
  async function findProposals() {
    const box = $('place-suggestions'); box.replaceChildren();
    if (!siteId()) { say('place-status', L('Kies eerst een gekoppelde site.')); return; }
    const direction = document.querySelector('input[name="place-direction"]:checked').value;
    say('place-status', L('Pagina\'s van de site lezen…'));
    try {
      const data = await api('/api/wp-connect/sites/' + siteId() + '/link-suggestions', { direction, url: $('place-url').value.trim(), query: $('place-query').value.trim() });
      const existing = data.existing.length
        ? (direction === 'incoming' ? L('Linkt al naar deze pagina: ') : L('Deze pagina linkt al naar: ')) + data.existing.join(', ')
        : (direction === 'incoming' ? L('Nog geen andere pagina linkt hierheen.') : L('Deze pagina linkt nog naar geen andere pagina van de site.'));
      say('place-status', L('Gecontroleerd: ') + data.checked + L(' pagina\'s. ') + existing);
      if (!data.suggestions.length) { box.append(el('p', { className: 'note', textContent: L('Geen voorstel gevonden waarbij de ankertekst natuurlijk in een bestaande alinea staat.') })); return; }
      box.append(el('table', {}, el('thead', {}, el('tr', {}, ...[L('Van'), L('Naar'), L('Ankertekst in de alinea'), ''].map(t => el('th', { textContent: t })))),
        el('tbody', {}, ...data.suggestions.map(s => {
          const parts = s.paragraph.split(s.anchor);
          return el('tr', {}, el('td', { textContent: s.source }), el('td', { textContent: s.target }),
            el('td', {}, parts[0], el('mark', { textContent: s.anchor }), parts.slice(1).join(s.anchor)),
            el('td', {}, el('button', { type: 'button', className: 'small', textContent: L('Goedkeuren en back-up maken'), onclick: event => approve(s, direction, event.target) })));
        }))));
    } catch (error) { say('place-status', error.message); }
  }
  async function approve(suggestion, direction, button) {
    button.disabled = true;
    try {
      await api('/api/wp-connect/sites/' + siteId() + '/link-jobs', Object.assign({}, suggestion, { direction }));
      button.textContent = L('Goedgekeurd');
      await loadJobs();
    } catch (error) { button.disabled = false; say('place-status', error.message); }
  }
  async function loadJobs() {
    const body = $('place-jobs');
    body.replaceChildren();
    $('place-jobs-box').hidden = !siteId();
    if (!siteId()) return;
    try {
      const jobs = (await api('/api/wp-connect/link-jobs?site_id=' + siteId())).jobs;
      body.replaceChildren(...jobs.map(job => {
        const actions = el('td', {});
        if (job.status === 'PREPARED') actions.append(el('button', { type: 'button', className: 'small', textContent: L('Plaatsen'), onclick: () => act(job, 'apply') }));
        if (job.status === 'APPLIED') actions.append(el('button', { type: 'button', className: 'small', textContent: L('Herstellen'), onclick: () => act(job, 'rollback') }));
        if (['APPLIED', 'ROLLED_BACK'].includes(job.status)) actions.append(el('button', { type: 'button', className: 'small', textContent: L('Opnieuw controleren'), onclick: () => act(job, 'verify') }));
        const checked = job.public_verified === true ? L('openbare pagina klopt') : job.public_verified === false ? L('openbare pagina nog niet bijgewerkt') : '';
        return el('tr', {}, el('td', { textContent: job.source }), el('td', { textContent: job.target }), el('td', { textContent: job.anchor }),
          el('td', {}, L(STATUS[job.status] || job.status), checked ? el('div', { className: 'note', textContent: checked }) : null), actions);
      }));
      $('place-jobs-empty').hidden = jobs.length > 0;
    } catch (error) { say('place-jobs-status', error.message); }
  }
  async function act(job, operation) {
    if (operation !== 'verify' && $('place-confirm').value.trim().toLowerCase() !== CONFIRM_WORD) {
      say('place-jobs-status', L('Typ ') + CONFIRM_WORD + L(' in het bevestigingsveld en klik opnieuw.')); $('place-confirm').focus(); return;
    }
    say('place-jobs-status', L('Bezig…'));
    try {
      const data = await api('/api/wp-connect/link-jobs/' + job.id + '/' + operation, operation === 'verify' ? {} : { confirmation: 'publiceer' });
      $('place-confirm').value = '';
      say('place-jobs-status', data.public_verified ? L('Klaar. De openbare pagina is gecontroleerd en klopt.')
        : L('Opgeslagen in WordPress. De openbare pagina toont het nog niet (cache?); controleer later opnieuw.'));
    } catch (error) { say('place-jobs-status', error.message); }
    await loadJobs(); loadSites();
  }

  function start() {
    if (!$('tab-connect') || !$('tab-place')) return;
    $('confirm-word').textContent = CONFIRM_WORD;
    $('sites-admin-row').hidden = Boolean(adminKey());
    $('pair-make').addEventListener('click', makeCode);
    $('sites-refresh').addEventListener('click', loadSites);
    $('place-find').addEventListener('click', findProposals);
    $('place-site').addEventListener('change', () => { $('place-suggestions').replaceChildren(); say('place-status', ''); loadJobs(); });
    for (const radio of document.querySelectorAll('input[name="place-direction"]')) radio.addEventListener('change', () => {
      $('place-url-label').firstChild.textContent = radio.value === 'incoming' && radio.checked ? L('Pagina die links moet krijgen') : L('Pagina die moet doorlinken');
    });
    if (adminKey()) loadSites();
    $('sites-admin-key').addEventListener('change', loadSites);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
