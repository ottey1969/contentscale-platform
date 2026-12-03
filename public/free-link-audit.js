/* Free internal link audit (owner 2026-12-03). Texts come from the page (#fla-text) in the page language. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const t = JSON.parse($('fla-text').textContent);
  const lang = document.documentElement.lang || 'en';
  const el = (tag, props = {}, ...children) => { const n = Object.assign(document.createElement(tag), props); n.append(...children.filter(c => c != null)); return n; };

  function proposals(title, list) {
    const box = el('section', { className: 'card' }, el('h2', { textContent: title }));
    if (!list.length) { box.append(el('p', { className: 'note', textContent: t.noProposals })); return box; }
    box.append(el('table', {}, el('thead', {}, el('tr', {}, ...[t.from, t.to, t.anchor].map(h => el('th', { textContent: h })))),
      el('tbody', {}, ...list.map(p => {
        const parts = p.paragraph.split(p.anchor);
        return el('tr', {}, el('td', { textContent: p.source }), el('td', { textContent: p.target }),
          el('td', {}, parts[0], el('mark', { textContent: p.anchor }), parts.slice(1).join(p.anchor)));
      }))));
    return box;
  }

  function show(report) {
    const results = $('fla-results');
    const chosen = report.priority[0];
    const pages = el('section', { className: 'card' }, el('h2', { textContent: t.checked + ' (' + report.pages.length + ')' }));
    pages.append(el('table', {}, el('tbody', {}, ...report.pages.map(page => el('tr', {},
      el('td', { textContent: page.url }),
      el('td', {}, page.status !== 'checked' ? t.unavailable : [
        page.url === chosen ? el('div', { textContent: t.incoming + ': ' + (page.incoming_from_audited_pages.length || t.none) }) : null,
        el('div', { textContent: t.outgoingL + ': ' + page.outgoing.length })
      ].filter(Boolean)))))));
    results.replaceChildren(proposals(t.proposalsIn, report.proposals), proposals(t.proposalsOut, report.outgoing_proposals), pages);
    results.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  $('fla-form').addEventListener('submit', async event => {
    event.preventDefault();
    const button = $('fla-run');
    if (button.disabled) return;
    button.disabled = true;
    $('fla-results').replaceChildren();
    $('fla-status').textContent = t.working;
    try {
      const response = await fetch('/api/free-link-audit', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ site: $('fla-site').value.trim(), page: $('fla-page').value.trim(), lang }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.success) throw Error(data.message || t.errors.FAILED);
      $('fla-status').textContent = '';
      show(data.report);
    } catch (error) { $('fla-status').textContent = error.message; }
    finally { button.disabled = false; }
  });
})();
