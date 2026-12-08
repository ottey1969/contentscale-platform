/* ContentScale box in the editor: score, core answer, a better core answer to copy, Google positions.
   Talks only to this site (admin-ajax). All text from ContentScale is set with textContent. Nothing on the page changes. */
(function () {
  var box = document.getElementById('contentscale-insights-app');
  if (!box || !box.getAttribute('data-post') || !window.ContentScaleInsights) { return; }
  var cfg = window.ContentScaleInsights;
  function el(tag, text, style) { var e = document.createElement(tag); if (text != null) { e.textContent = text; } if (style) { e.setAttribute('style', style); } return e; }
  function call(action, extra) {
    var body = new URLSearchParams({ action: 'contentscale_insights_' + action, nonce: cfg.nonce, post: box.getAttribute('data-post') });
    Object.keys(extra || {}).forEach(function (k) { body.append(k, extra[k]); });
    return fetch(cfg.ajax, { method: 'POST', credentials: 'same-origin', body: body }).then(function (r) {
      return r.json().catch(function () { return { success: false, error: 'Unexpected answer' }; }).then(function (d) {
        if (!r.ok || !d.success) { throw new Error(d.error || 'Failed'); } return d;
      });
    });
  }
  function button(label, onClick) { var b = el('button', label); b.type = 'button'; b.className = 'button'; b.style.margin = '4px 4px 4px 0'; b.onclick = onClick; return b; }
  var pos = function (x) { return x == null ? 'not in top 100' : '#' + x; };
  var status = el('p', '', 'color:#646970');
  function busy(text) { status.textContent = text; }
  function render(d) {
    box.textContent = '';
    if (d.score) {
      box.appendChild(el('p', 'GRAAF ContentScore', 'margin:0;font-weight:600'));
      box.appendChild(el('p', d.score.score + ' / 100', 'font-size:22px;font-weight:700;margin:2px 0 6px'));
      (d.score.findings || []).forEach(function (f) { box.appendChild(el('p', '• ' + f.title, 'margin:2px 0;font-size:12px')); });
    } else {
      box.appendChild(el('p', 'GRAAF ContentScore: not measured right now.', 'color:#646970'));
    }
    box.appendChild(el('p', 'Core answer' + (d.question ? ' · “' + d.question + '”' : ''), 'margin:12px 0 2px;font-weight:600'));
    box.appendChild(el('p', d.core_answer.text || '—', 'font-size:12px;background:#f6f7f7;padding:6px;margin:0'));
    (d.core_answer.issues || []).forEach(function (x) { box.appendChild(el('p', '⚠ ' + x, 'margin:4px 0;font-size:12px;color:#996800')); });
    if (!(d.core_answer.issues || []).length && d.core_answer.text) {
      box.appendChild(el('p', '✓ This answer passes the checks (length, names the subject first). Change it only for a clear reason.', 'margin:4px 0;font-size:12px;color:#00762e'));
    }
    var warn = 'margin:6px 0;padding:6px;font-size:12px;background:#fcf0f1;border-left:4px solid #d63638';
    // A page in the top 3 of Google: the warning is shown before anything is written.
    if (d.guard) { box.appendChild(el('p', '⚠ ' + d.guard.text, warn)); }
    var draftArea = el('div');
    function showDraft(x) {
      busy(''); draftArea.textContent = '';
      // The top-of-Google warning is already shown above the button; it is repeated only when it was not.
      if (x.guard && !d.guard) { draftArea.appendChild(el('p', '⚠ ' + x.guard.text, warn)); }
      if (x.guard && !x.draft) {
        draftArea.appendChild(el('p', 'Read the warning first. No draft was written.', 'margin:4px 0;font-size:12px'));
        draftArea.appendChild(button('I understand: write a draft anyway', function () { write('draft_confirmed'); }));
        return;
      }
      var c = x.changes || {};
      (c.warnings || []).forEach(function (n) { draftArea.appendChild(el('p', '⚠ ' + n, warn)); });
      if (c.verdict === 'same') { draftArea.appendChild(el('p', '✓ No change needed', 'margin:6px 0 2px;font-weight:600;color:#00762e')); }
      (c.notes || []).forEach(function (n) { draftArea.appendChild(el('p', n, 'margin:2px 0;font-size:12px')); });
      var t = el('textarea'); t.value = x.draft; t.rows = 6; t.style.width = '100%'; t.readOnly = true; draftArea.appendChild(t);
      if (c.verdict !== 'same' && ((c.added || []).length || (c.removed || []).length)) {
        draftArea.appendChild(el('p', 'What changes', 'margin:6px 0 2px;font-weight:600;font-size:12px'));
        if ((c.added || []).length) { draftArea.appendChild(el('p', '+ in: ' + c.added.join(', '), 'margin:2px 0;font-size:12px;color:#00762e')); }
        if ((c.removed || []).length) { draftArea.appendChild(el('p', '− out: ' + c.removed.join(', '), 'margin:2px 0;font-size:12px;color:#b32d2e')); }
      }
      (x.issues || []).forEach(function (i) { draftArea.appendChild(el('p', '⚠ ' + i, 'margin:4px 0;font-size:12px;color:#996800')); });
      draftArea.appendChild(button('Copy', function () { t.select(); try { navigator.clipboard.writeText(t.value); } catch (e) { document.execCommand('copy'); } }));
      draftArea.appendChild(el('p', x.note, 'font-size:11px;color:#646970'));
    }
    function write(action) {
      busy('Writing from this page’s own text…');
      call(action).then(showDraft).catch(function (e) { busy(e.message); });
    }
    box.appendChild(button('Write a better core answer', function () { write('draft'); }));
    box.appendChild(draftArea);
    box.appendChild(el('p', 'Google positions', 'margin:12px 0 2px;font-weight:600'));
    if (d.positions && d.positions.tracked) {
      if (!d.positions.questions.length) { box.appendChild(el('p', 'Tracked. No position could be read right now; the next check follows within two days.', 'font-size:12px')); }
      d.positions.questions.forEach(function (q) {
        var change = '';
        if (q.measured && q.before) { var a = q.before.position == null ? 101 : q.before.position, b = q.now == null ? 101 : q.now; change = a === b ? ' (=)' : (b < a ? ' (▲' + (a - b) + ')' : ' (▼' + (b - a) + ')'); }
        box.appendChild(el('p', q.query + ': ' + (q.measured ? pos(q.now) + change : 'first check follows'), 'margin:2px 0;font-size:12px'));
      });
    } else {
      box.appendChild(button('Track positions', function () {
        busy('Finding the searches of this page…');
        call('track', { country: box.getAttribute('data-country') || '', language: box.getAttribute('data-language') || '' })
          .then(function (x) { busy(''); render(Object.assign(d, { positions: x.positions })); }).catch(function (e) { busy(e.message); });
      }));
    }
    box.appendChild(button('Check again', load));
    box.appendChild(status);
  }
  function load() {
    box.textContent = ''; box.appendChild(status); busy('Reading the public page…');
    call('page').then(render).catch(function (e) {
      box.textContent = ''; box.appendChild(el('p', e.message)); box.appendChild(button('Try again', load));
    });
  }
  box.appendChild(button('Analyze this page', load));
}());
