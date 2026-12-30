(() => {
  'use strict';

  const root = '/free-pre-write';
  const api = '/api/free-pre-write';
  const lang = document.documentElement.lang;
  const labels = window.prewriteLabels;
  const status = document.getElementById('status');
  const intake = document.getElementById('intake');
  const validKey = value => /^[a-f0-9]{64}$/.test(value);
  let key = location.hash.slice(1);
  // The owner opens a brief from /owner/pre-write by id. The server checks the owner session.
  const ownerId = (/^\d{1,12}$/.exec(new URLSearchParams(location.search).get('owner_id') || '') || [])[0] || '';
  let downloadUrl;
  const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), value => value.toString(16).padStart(2, '0')).join('');
  const element = id => document.getElementById(id);
  // The Free Growth result shows the same readable brief, without the Pre-Write form (owner 2026-12-16).
  if (window.prewriteEmbedOnly) {
    window.renderPrewriteReadable = (box, editor, result, options) => renderReadable(editor, result, box, options || {});
    document.dispatchEvent(new Event('prewrite-readable-ready'));
    return;
  }
  // A different document URL makes each revision load its own brief and form state.
  const openRevision = revisionKey => location.replace(root + '/r?lang=' + lang + (new URLSearchParams(location.search).get('rl') === '1' ? '&rl=1' : '') + '&revision=' + Date.now() + '#' + revisionKey);
  // Switching language keeps the brief (its private key in the address) and the half-filled form (owner 2026-11-29).
  document.querySelectorAll('[data-lang-switch]').forEach(link => link.addEventListener('click', () => {
    // The reader's own choice wins over the language of the brief (see render): rl=1 stays in the link.
    const chosen = new URLSearchParams(link.search); if (/\/r$/.test(link.pathname)) chosen.set('rl', '1');
    if(ownerId && !validKey(key) && /\/r$/.test(link.pathname))chosen.set('owner_id',ownerId);
    link.href = link.pathname + '?' + chosen + (/^#[a-f0-9]{64}$/.test(location.hash) ? location.hash : '');
  }));
  // Every button shows it is working while its request runs (owner 2026-11-28: "generate brief en alle andere knoppen
  // animatie").
  const busy = (button, on) => { if (!button) return; button.disabled = on; if (on) button.setAttribute('aria-busy', 'true'); else button.removeAttribute('aria-busy'); };
  async function call(path, body) {
    const byOwner = ownerId && !validKey(key);
    const headers = byOwner ? {} : { Authorization: 'Bearer ' + key };
    // Owner edits use their own session-only endpoint. No approval or publication by id.
    if (byOwner && path !== '/result') return { history: [] };
    if (byOwner) path += (path.includes('?') ? '&' : '?') + 'owner_id=' + ownerId;
    const options = { headers, cache: 'no-store' };
    if (body !== undefined) {
      options.method = 'POST';
      headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
    }
    const response = await fetch(api + path, options);
    if (!response.ok) {
      // The weekly limit says until when, in the page language (owner 2026-11-28).
      const failure = Error('Request failed');
      // The weekly limit and an invalid field say what is wrong, in the page language (owner 2026-11-28).
      try { const body = await response.json(); failure.code = body?.code; if (body && typeof body.error === 'string' && body.error) failure.message = body.error, failure.limit = true; } catch {}
      throw failure;
    }
    return response.json();
  }

  // Pasted text is remembered in this browser until the brief has started (owner 2026-11-28: "de tekst die ik plak moet
  // onthouden worden"), so a refresh or an error never loses the AI answers.
  function remember(form, storageKey) {
    if (!form) return { clear() {} };
    const fields = () => Array.from(form.querySelectorAll('input[name], textarea[name], select[name]')).filter(el => el.type !== 'checkbox' && el.type !== 'hidden');
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || '{}');
      for (const el of fields()) if (typeof saved[el.name] === 'string' && saved[el.name] && !el.value) el.value = saved[el.name];
    } catch {}
    const save = () => { try { const data = {}; for (const el of fields()) if (el.value) data[el.name] = el.value; localStorage.setItem(storageKey, JSON.stringify(data)); } catch {} };
    form.addEventListener('input', save);
    form.addEventListener('change', save);
    return { clear() { try { localStorage.removeItem(storageKey); } catch {} } };
  }
  // The research prompt of the Tracker Pre-Write, filled in for the question (or the topic when the question is empty),
  // so the owner only copies and pastes it into each AI system (owner 2026-11-28).
  // The prompt names the language and market of the search country (owner 2026-12-12).
  // A search language chosen in the form wins over the country's language (owner 2026-12-12).
  function marketOfCountry(code, chosen) {
    const country = String(code || '').trim().toLowerCase(), map = window.prewriteCountryLanguage || {};
    return { language: chosen || map[country === 'uk' ? 'gb' : country] || '', country };
  }
  const chosenLanguageOf = form => () => (form.querySelector('[name=search-language]') || {}).value || '';
  function wirePrompt(form, topic, country = () => (form.querySelector('[name=country]') || {}).value || '', language = chosenLanguageOf(form)) {
    if (!form) return;
    const box = form.querySelector('.ai-prompt'), question = form.querySelector('[name=ai-question]');
    const copy = form.querySelector('.ai-prompt-copy'), note = form.querySelector('.ai-prompt-status');
    const lib = window.PrewriteAiAnswerResearch;
    if (!box || !question || !lib || !lib.buildCustomerResearchPrompt) return;
    const texts = window.prewritePromptTexts || [];
    const update = () => { box.value = lib.buildCustomerResearchPrompt(question.value.trim() || topic(), marketOfCountry(country(), language())); };
    const languageField = form.querySelector('[name=search-language]');
    if (languageField) languageField.addEventListener('change', update);
    question.addEventListener('input', update);
    const countryField = form.querySelector('[name=country]');
    if (countryField) { countryField.addEventListener('input', update); countryField.addEventListener('change', update); }
    const keyword = form.querySelector('[name=keyword]');
    if (keyword) keyword.addEventListener('input', update);
    update();
    form.__updatePrompt = update;
    copy.addEventListener('click', async () => {
      update();
      copy.classList.remove('done'); void copy.offsetWidth; copy.classList.add('done');
      try { await navigator.clipboard.writeText(box.value); note.textContent = texts[2] || 'Copied.'; }
      catch { box.focus(); box.select(); note.textContent = texts[3] || ''; }
    });
  }
  // The owner fetches the answers instead of pasting them (owner 2026-11-28: "per vraag moet ik de search in AI kunnen
  // opvragen"). The server says whether this browser is the owner and which systems have a key; visitors see nothing.
  const ownerEngines = fetch(api + '/ai-answer/engines', { cache: 'no-store' }).then(r => r.ok ? r.json() : { owner: false }).catch(() => ({ owner: false }));
  function wireFetch(form, topic, country, language = chosenLanguageOf(form)) {
    if (!form || form.__fetchWired) return;
    form.__fetchWired = true;
    const t = window.prewriteFetchTexts || [];
    ownerEngines.then(info => {
      if (!info || !info.owner) return;
      form.querySelectorAll('.ai-fetch-row').forEach(row => { row.hidden = false; });
      form.querySelectorAll('.ai-fetch').forEach(button => {
        if (!info.engines || !info.engines[button.dataset.engine]) { button.disabled = true; button.title = t[3] || ''; const note = form.querySelector('.ai-fetch-note[data-engine="' + button.dataset.engine + '"]'); if (note) note.textContent = t[3] || ''; }
      });
    });
    const context = () => ({question: ((form.querySelector('[name=ai-question]') || {}).value || '').trim() || topic(), language:lang, searchLanguage:language(), country:country()});
    async function one(button) {
      const engine = button.dataset.engine, note = form.querySelector('.ai-fetch-note[data-engine="' + engine + '"]');
      const field = form.querySelector('[name="ai-' + engine + '"]');
      const request=context(), question=request.question, previous=field.value;
      if (!question) { note.textContent = t[5] || ''; return; }
      busy(button, true); note.textContent = t[2] || '';
      try {
        const response = await fetch(api + '/ai-answer', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ engine, question, language: lang, searchLanguage: language(), country: country() }) });
        const body = await response.json().catch(() => ({}));
        if (!response.ok || !body.success) throw Error([body.status || String(response.status), body.code, body.detail, body.note].filter(Boolean).join(' · '));
        if (field.value !== previous || JSON.stringify(request)!==JSON.stringify(context())) { note.textContent=''; return; }
        if (!body.text?.trim() && (previous.trim() || body.status !== 'NO_AI_OVERVIEW')) {
          note.textContent=body.note || t[4]; return;
        }
        field.value = body.text || '';
        if (engine === 'google_aio' && body.google_source) { const select = form.querySelector('[name=google-source]'); if (select) select.value = body.google_source; }
        field.dispatchEvent(new Event('input', { bubbles: true }));
        note.textContent = [body.provider, body.note].filter(Boolean).join(' · ');
      } catch (error) {
        note.textContent = (t[4] || 'Could not fetch') + ' (' + error.message + '). ' + (t[7] || '');
      } finally { busy(button, false); }
    }
    form.querySelectorAll('.ai-fetch').forEach(button => button.addEventListener('click', () => one(button)));
    const all = form.querySelector('.ai-fetch-all');
    if (!all) return;
    const fields = () => Array.from(form.querySelectorAll('.ai-fetch'));
    const fieldFor = b => form.elements['ai-' + b.dataset.engine];
    const labels = ({
      nl:['Gebruik opgeslagen antwoorden','Haal alleen ontbrekende antwoorden op','Opgeslagen antwoorden gevonden','Opzoeken mislukt','Lege velden aangevuld'],
      en:['Use saved answers','Fetch missing answers only','Saved answers found','Lookup failed','Empty fields filled'],
      es:['Usar respuestas guardadas','Obtener solo las respuestas pendientes','Respuestas guardadas encontradas','Error de consulta','Campos vacíos completados']
    })[lang];
    const action = (cls,text) => {
      const button=document.createElement('button');
      button.type='button'; button.className=cls; button.textContent=text;
      all.before(button); return button;
    };
    const restore=action('ai-restore',labels[0]), missing=action('ai-missing',labels[1]);
    const status=document.createElement('span');
    status.setAttribute('role','status'); all.after(status);
    const run = async fn => {
      for(const b of [restore,missing,all]) busy(b,true);
      status.textContent=t[2] || '';
      try { status.textContent=await fn() || ''; }
      catch { status.textContent=labels[3]; }
      finally { for(const b of [restore,missing,all]) busy(b,false); }
    };
    restore.addEventListener('click',()=>run(async()=>{
      const request=context();
      if (!request.question) return t[5];
      const response=await fetch(api+'/ai-answer/saved',{method:'POST',cache:'no-store',
        headers:{'Content-Type':'application/json'},body:JSON.stringify(request)});
      const data=await response.json();
      if (!response.ok || !data.success) return labels[3];
      if (JSON.stringify(request)!==JSON.stringify(context())) return '';
      let added=0;
      for(const b of fields()){
        const id=b.dataset.engine, field=fieldFor(b), answer=data.answers[id];
        if (!answer || field.value.trim() || b.hasAttribute('aria-busy')) continue;
        if (id==='google_aio') {
          const source=form.elements['google-source'];
          if (source.value && source.value!==data.google_source) continue;
          source.value=data.google_source;
          source.dispatchEvent(new Event('change',{bubbles:true}));
        }
        field.value=answer; field.dispatchEvent(new Event('input',{bubbles:true})); added++;
      }
      return labels[2]+': '+Object.keys(data.answers).length+'. '+labels[4]+': '+added+'.';
    }));
    const fetchGroup = onlyMissing => run(async()=>{
      const available=fields().filter(b=>!b.disabled && (!onlyMissing || !fieldFor(b).value.trim()));
      await Promise.all(available.map(one));
      return available.length ? '' : labels[4]+': 0.';
    });
    missing.addEventListener('click',()=>fetchGroup(true));
    all.addEventListener('click',()=>fetchGroup(false));

  }
  // The copied and downloaded brief ends with where it was made (owner 2026-12-14), in the report language, marked as not
  // part of the page so a writer or an AI does not publish it.
  const briefFooter = () => ({
    nl: '\n\n---\nNiet voor de pagina. Deze brief is gemaakt met de gratis Pre-Write Brief van ContentScale:\nGratis Pre-Write Brief: zoekwoord- en AI-onderzoek | ContentScale\nhttps://app.contentscale.site/pre-write-intelligence/nl\n',
    es: '\n\n---\nNo forma parte de la página. Este brief se ha hecho con el Pre-Write Brief gratuito de ContentScale:\nPre-Write Brief gratis: investigación de palabras clave e IA | ContentScale\nhttps://app.contentscale.site/pre-write-intelligence/es\n'
  })[lang] || '\n\n---\nNot part of the page. This brief was made with the free Pre-Write Brief by ContentScale:\nFree Pre-Write Brief: Keyword & AI Search Research | ContentScale\nhttps://app.contentscale.site/pre-write-intelligence/en-us\n';
  // A Google/Gemini answer needs its source, or the research rejects it (owner 2026-12-13: the brief said nothing was
  // added). Asked here, before sending, instead of a silent "not researched" in the report.
  function googleSourceMissing(form) {
    const field = form.querySelector('[name="ai-google_aio"]'), select = form.querySelector('[name=google-source]');
    if (!field || !select || !field.value.trim() || select.value) return false;
    select.setCustomValidity(select.dataset.missing || 'Choose the Google source.');
    select.reportValidity();
    select.addEventListener('change', () => select.setCustomValidity(''), { once: true });
    select.focus();
    return true;
  }
  // The five AI systems (owner 2026-11-28), sent with a new brief and with a correction afterwards.
  // The business's own practice knowledge (owner 2026-12-14, "Informatiewinst"), optional.
  const expert = form => ({ practice: String(form.get('expert-practice') || '').trim(), mistakes: String(form.get('expert-mistakes') || '').trim() });
  const evidence = form => ({
    ai_question: form.get('ai-question') || '', google_source: form.get('google-source') || '',
    google_aio: form.get('ai-google_aio') || '', chatgpt: form.get('ai-chatgpt') || '', perplexity: form.get('ai-perplexity') || '',
    claude: form.get('ai-claude') || '', copilot: form.get('ai-copilot') || ''
  });
  if (intake) {
    // One draft for all page languages, so switching language keeps what was filled in (older per-language drafts are read once).
    try { if (!localStorage.getItem('cs-free-prewrite:intake')) { const old = localStorage.getItem('cs-free-prewrite:intake:' + lang); if (old) localStorage.setItem('cs-free-prewrite:intake', old); } } catch {}
    const draft = remember(intake, 'cs-free-prewrite:intake');
    // "Clear form": every field empty (the country back to its default), the draft and the "Start again" data forgotten, and
    // the website and topic taken out of the address so a reload does not bring them back (owner 2026-12-12).
    const clearButton = intake.querySelector('button.clear-form');
    if (clearButton) clearButton.addEventListener('click', () => {
      if (!confirm(clearButton.dataset.confirm || '')) return;
      for (const el of intake.querySelectorAll('input[name], textarea[name], select[name]')) {
        // A list goes back to its default choice (the country of the page), or to the first option.
        if (el.tagName === 'SELECT') { const first = Array.from(el.options).find(o => o.defaultSelected) || el.options[0]; el.value = first ? first.value : ''; }
        else if (el.name === 'country') el.value = el.defaultValue;
        else el.value = '';
      }
      draft.clear();
      try { localStorage.removeItem('cs-free-prewrite:sent'); } catch {}
      try { history.replaceState(null, '', location.pathname + '?lang=' + encodeURIComponent(lang)); } catch {}
      if (intake.__updatePrompt) intake.__updatePrompt();
      const status = element('status'); if (status) status.textContent = '';
    });
    // "Start again" after a failed brief fills in everything that was sent (owner 2026-12-10: "start again is alles weer
    // leeg"). The draft is cleared when a brief starts, so what was sent is kept apart, in this browser only.
    if (new URLSearchParams(location.search).get('again') === '1') {
      try {
        const sent = JSON.parse(localStorage.getItem('cs-free-prewrite:sent') || '{}');
        for (const el of intake.querySelectorAll('input[name], textarea[name], select[name]')) {
          // The link's own website and topic win: after a redirect it carries the new address.
          if ((el.name === 'website' || el.name === 'keyword') && new URLSearchParams(location.search).get(el.name)) continue;
          if (typeof sent[el.name] === 'string' && sent[el.name]) el.value = sent[el.name];
        }
        intake.dispatchEvent(new Event('change'));
      } catch {}
    }
    // Before anyone fills in the form: how many free briefs are left today and whether this computer may start one.
    let quotaRefused = false;
    (async () => {
      const box = element('availability');
      if (!box) return;
      try {
        const response = await fetch(api + '/availability?lang=' + lang, { cache: 'no-store' });
        const info = await response.json();
        if (quotaRefused || !info || !info.message) return;
        let text = info.message;
        if (info.reason === 'DAILY_TOTAL' && info.daily_resets_at) {
          const at = new Date(info.daily_resets_at);
          if (!Number.isNaN(at.getTime())) text += ' (' + at.toLocaleString(document.documentElement.lang, { weekday: 'long', hour: '2-digit', minute: '2-digit' }) + ')';
        }
        box.textContent = text;
        box.className = info.can_start ? 'note' : 'note blocked';
        if (!info.can_start) intake.querySelector('button[type=submit]').disabled = true;
      } catch {}
    })();
    wirePrompt(intake, () => (intake.querySelector('[name=keyword]').value || '').trim());
    wireFetch(intake, () => (intake.querySelector('[name=keyword]').value || '').trim(), () => (intake.querySelector('[name=country]').value || '').trim());
    intake.addEventListener('submit', async event => {
      event.preventDefault();
      if (googleSourceMissing(intake)) return;
      const submit = intake.querySelector('button[type=submit]');
      busy(submit, true);
      status.textContent = labels[6];
      if (!validKey(key)) {
        key = newKey();
      }
      const form = new FormData(intake);
      try { const sent = {}; for (const [name, value] of form) if (typeof value === 'string' && value) sent[name] = value; localStorage.setItem('cs-free-prewrite:sent', JSON.stringify(sent)); } catch {}
      // The report language chosen in the form (default: the language of the brief, set when the report opens).
      const reportLang = /^(en|nl|es)$/.test(form.get('report-language') || '') ? form.get('report-language') : '';
      const resultPath = root + '/r?lang=' + (reportLang || lang) + (reportLang ? '&rl=1' : '') + '#' + key;
      try {
        await call('', { website: form.get('website'), keyword: form.get('keyword'), slug: form.get('slug') || '', email: form.get('email'), region: form.get('country'), language: lang, searchLanguage: form.get('search-language') || '', pricingSource: form.get('pricing-source'), manualAiEvidence: evidence(form), expertInput: expert(form), competitors: form.get('competitors') || '' });
        draft.clear();
        location.assign(resultPath);
      } catch (error) {
        status.textContent = error.limit ? error.message : labels[7];
        if (error.limit) key = '';
        if (['WEEKLY_LIMIT','DAILY_TOTAL','BUSY'].includes(error.code)) {
          quotaRefused = true;
          const box = element('availability');
          if (box) { box.textContent = error.message; box.className = 'note blocked'; }
        }
        busy(submit, false);
      }
    });
    element('reopen').addEventListener('submit', event => {
      event.preventDefault();
      try {
        const url = new URL(new FormData(event.target).get('link'));
        if (url.origin !== location.origin || url.pathname !== root + '/r' || !validKey(url.hash.slice(1))) throw Error();
        location.assign(url.href);
      } catch {
        status.textContent = labels[7];
      }
    });
    return;
  }

  function addText(parent, tag, text) {
    const child = document.createElement(tag);
    child.textContent = text;
    parent.append(child);
    return child;
  }
  function renderHistory(history) {
    const entries = element('entries');
    entries.replaceChildren();
    for (const entry of history) {
      const details = document.createElement('details');
      addText(details, 'summary', entry.recorded_at + ' · ' + entry.report.status);
      addText(details, 'pre', entry.owner_report);
      for (const proof of [...(entry.live_verification_history || []), ...[entry.live_verification].filter(Boolean)]) {
        addText(details, 'p', proof.observed_at + ' · ' + proof.source + ' · ' + proof.url);
      }
      entries.append(details);
    }
  }
  // The brief in plain words above the copy buttons: for the owner and for a human writer (owner 2026-11-29).
  // The writer brief (owner 2026-12-18): only what helps to write, every recommendation with a status and checkable passages.
  // The full research follows, folded, under "Research and sources".
  function renderWriter(v, box) {
    const t = v.labels, arr = x => Array.isArray(x) ? x : [];
    // A space before the label, so copied text reads "… context. Potential gap", not "context.Potential gap" (owner 2026-12-29).
    const badge = (parent, status) => { if (status && t.status[status]) { parent.append(' '); addText(parent, 'span', t.status[status]).className = 'wb-status wb-' + status; } };
    const head = (text, status) => { const h = addText(box, 'h3', text); badge(h, status); return h; };
    const pairs = rows => { const dl = document.createElement('dl'); for (const [k, val] of rows) if (k && val) { addText(dl, 'dt', k); addText(dl, 'dd', val); } if (dl.children.length) box.append(dl); return dl; };
    const evidence = (parent, sources, label, short) => {
      if (!arr(sources).length) return;
      const d = document.createElement('details'); d.className = 'wb-evidence';
      addText(d, 'summary', short ? label : label + ' · ' + sources.map(s => s.label).filter(Boolean).join(' · '));
      for (const s of sources) {
        // An AI answer that cited no pages says so, instead of an empty box (owner 2026-12-19).
        if (s.note) { addText(d, 'p', s.note).className = 'note'; continue; }
        if (s.url) { const a = addText(d, 'a', s.label + ' ↗'); a.href = s.url; a.target = '_blank'; a.rel = 'noopener noreferrer nofollow'; if (s.research) addText(d, 'small', ' ' + t.researchNote); }
        else addText(d, 'strong', s.label);
        if (s.excerpt) addText(d, 'blockquote', s.excerpt);
      }
      parent.append(d);
    };
    // The parts the final check rejected: a light red card with the reason (owner 2026-12-29: "wanneer er een fout staat
    // weet ik niet welke dat zijn, wellicht de card lichtrood maken"). Inline styles, so Free Growth shows it too.
    const rv = v.review || null;
    const flag = (el, why) => {
      if (!el || !why) return el;
      el.classList.add('wb-flag');
      Object.assign(el.style, { background: '#fef2f2', borderInlineStart: '3px solid #f87171', paddingInlineStart: '8px', borderRadius: '4px' });
      const n = document.createElement('small'); n.className = 'wb-flag-note'; n.textContent = ' ⚠ ' + why;
      Object.assign(n.style, { display: 'block', color: '#b91c1c', fontWeight: '600' });
      el.append(n);
      return el;
    };
    if (rv && rv.note) { const p = addText(box, 'p', '⚠ ' + rv.note); Object.assign(p.style, { background: '#fef2f2', border: '1px solid #fca5a5', color: '#991b1b', padding: '8px 10px', borderRadius: '6px' }); p.className = 'wb-flag-summary'; }
    head(t.decision);
    pairs([[v.decision.action, v.decision.url]]);
    const ul = document.createElement('ul');
    for (const c of v.decision.conclusions) { const li = addText(ul, 'li', ''); addText(li, 'strong', c.label + ': '); li.append(c.text); badge(li, c.status); }
    if (ul.children.length) box.append(ul);
    if (v.decision.ranking) addText(box, 'p', v.decision.ranking).className = 'wb-ranking';
    const steps = document.createElement('ol');
    for (const x of v.decision.steps || []) addText(steps, 'li', x);
    if (steps.children.length) box.append(steps);
    if (v.compete) {
      // Own pages that compete for the keyword (owner 2026-12-18).
      head(v.pageLabels.compete);
      const l = document.createElement('ul');
      for (const p of v.compete.pages) addText(l, 'li', p.url + (p.rank ? ' (' + v.pageLabels.ranks.replace('§', p.rank) + ')' : '')
        + (p.cited && p.cited.length ? ' — ' + v.pageLabels.citedPage.replace('§', p.cited.join(', ')) : ''));
      box.append(l);
      if (v.compete.advice) addText(box, 'p', v.compete.advice);
      if (v.compete.citedAdvice) addText(box, 'p', v.compete.citedAdvice);
    }
    if (v.answered && v.answered.length) {
      // Questions the page already answers: no writing task, with which AI systems cite the page (owner 2026-12-18).
      head(v.pageLabels.answered);
      const l = document.createElement('ul');
      for (const a of v.answered) addText(l, 'li', a.q + ' (' + v.pageLabels.answeredUnder.replace('§', a.where) + ')'
        + (a.cited.length ? '; ' + v.pageLabels.citedBy.replace('§', a.cited.join(', ')) : '') + (a.notCited.length ? '; ' + v.pageLabels.notCitedBy.replace('§', a.notCited.join(', ')) : ''));
      box.append(l);
    }
    if (v.page) {
      // Existing page: what stays and what changes where (Free Growth, owner 2026-12-18).
      const pl = v.pageLabels;
      if (v.page.keep.length) { head(pl.keep); const l = document.createElement('ul'); for (const x of v.page.keep) addText(l, 'li', x); box.append(l); }
      if (v.page.changes.length) {
        head(pl.change);
        const ol = document.createElement('ol'); ol.className = 'wb-changes';
        for (const c of v.page.changes) {
          const li = document.createElement('li');
          if (c.whereText) addText(li, 'strong', c.whereText + ': ');
          li.append(c.change);
          if (c.status) { li.append(' '); addText(li, 'span', pl.checked).className = 'wb-status wb-observed'; }
          if (c.why || c.done) { const dl = document.createElement('dl'); if (c.why) { addText(dl, 'dt', pl.why); addText(dl, 'dd', c.why); } if (c.done) { addText(dl, 'dt', pl.done); addText(dl, 'dd', c.done); } li.append(dl); }
          ol.append(li);
        }
        box.append(ol);
      }
      if (v.page.graaf) {
        head(pl.graaf + (v.page.graaf.score != null ? ' ' + pl.graafOf.replace('§', v.page.graaf.score) : ''));
        const l = document.createElement('ul');
        for (const r of v.page.graaf.items) { const li = addText(l, 'li', ''); addText(li, 'strong', r.title); if (r.action) li.append(': ' + r.action); }
        if (l.children.length) box.append(l);
      }
    }
    head(t.meta);
    const metaDl = pairs([[t.title, v.meta.title], [t.description, v.meta.description], [t.h1, v.meta.h1], [t.slug, v.meta.slug],
      [t.leader, v.meta.leader?.title || ''], [t.common, v.meta.common.join(', ')]]);
    if (rv) for (const [key, label] of [['title', t.title], ['description', t.description], ['h1', t.h1]]) {
      const dt = [...metaDl.querySelectorAll('dt')].find(x => x.textContent === label);
      if (dt && rv.meta[key]) flag(dt.nextElementSibling, rv.meta[key]);
    }
    if (v.answer) {
      head(t.answer);
      flag(addText(box, 'p', v.answer.text), rv && rv.answer);
      if (v.answer.basis) {
        if (v.answer.basis.why) { const p = addText(box, 'p', ''); addText(p, 'strong', t.why + ': '); p.append(v.answer.basis.why + ' (' + t.kinds[v.answer.basis.kind] + ')'); }
        evidence(box, v.answer.basis.sources, t.source);
      }
      if (v.answer.check) addText(box, 'p', t.check).className = 'note';
    }
    if (v.tldr.length) { head(t.tldr); const l = document.createElement('ul'); v.tldr.forEach((x, i) => flag(addText(l, 'li', x), rv && rv.tldr[i])); box.append(l); }
    if (v.needs && v.needs.length) {
      // What each AI system needs to cite this page, once per need (owner 2026-12-18).
      head(v.pageLabels.needs);
      const l = document.createElement('ul');
      for (const n of v.needs) { const li = addText(l, 'li', n.need + ' '); addText(li, 'span', n.systems.join(', ')).className = 'note'; }
      box.append(l);
      if (Array.isArray(v.needsNone) && v.needsNone.length) addText(box, 'p', v.pageLabels.needsNone.replace('§', v.needsNone.join(', '))).className = 'note';
    }
    if (v.ai) {
      // The five AI systems: form per system, the points with how many systems show them, and one combined text.
      const a = v.aiLabels;
      head(a.title);
      addText(box, 'p', a.checked.replace('§', v.ai.checked)).className = 'note';
      const grid = (cols, rows, parent) => {
        const wrap = document.createElement('div'); wrap.className = 'readable-table'; const tb = document.createElement('table');
        const tr = addText(tb, 'tr', ''); for (const h of cols) addText(tr, 'th', h);
        for (const r of rows) { const row = addText(tb, 'tr', ''); r(row); }
        wrap.append(tb); (parent || box).append(wrap); return tb;
      };
      const notChecked = v.ai.engines.filter(e => !e.checked).map(e => e.label);
      if (notChecked.length) { const p = addText(box, 'p', ''); addText(p, 'span', a.notChecked).className = 'wb-status wb-potential'; p.append(' ' + notChecked.join(', ')); }
      // The measured form per system, folded: the conclusions are in "How to write it".
      const per = document.createElement('details'); addText(per, 'summary', a.perSystem); box.append(per);
      grid([a.system, a.form, a.sources, a.who], v.ai.engines.filter(e => e.checked).map(e => row => {
        addText(row, 'td', e.label);
        addText(row, 'td', e.form + ' · ' + e.words + ' ' + a.words.toLowerCase());
        addText(row, 'td', String(e.sources));
        addText(row, 'td', e.who ? '“' + e.who + '”' : '—');
      }), per);
      if (v.ai.style.length) { addText(box, 'h4', a.write); const l = document.createElement('ul'); for (const x of v.ai.style) addText(l, 'li', x); box.append(l); }
      if (v.ai.recipe) {
        // Write the list section yourself (owner 2026-12-19): the formula and the steps; no AI prompt (owner 2026-12-20).
        // Folded, so the AI block stays short; one click opens it.
        const r = v.ai.recipe, wrap = document.createElement('details'); wrap.className = 'wb-recipe';
        addText(wrap, 'summary', r.title);
        addText(wrap, 'p', r.formula).className = 'wb-formula';
        const ol = document.createElement('ol'); for (const x of r.steps) addText(ol, 'li', x); wrap.append(ol);
        // The prompt for an external AI, filled with the points, what each system said and the links (owner 2026-12-20 evening).
        if (r.prompt) {
          const head = addText(wrap, 'p', ''); addText(head, 'strong', r.promptLabel);
          const pre = addText(wrap, 'pre', r.prompt); pre.className = 'wb-prompt';
          Object.assign(pre.style, { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxWidth: '100%' });
          const btn = addText(wrap, 'button', '📋 ' + r.copy); btn.type = 'button'; btn.className = 'wb-prompt-copy';
          btn.addEventListener('click', async () => {
            try { await navigator.clipboard.writeText(r.prompt); btn.textContent = '✓ ' + r.copied; }
            catch { const range = document.createRange(); range.selectNodeContents(pre); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range); btn.textContent = 'Ctrl+C'; }
          });
        }
        box.append(wrap);
      }
      // Per point (owner 2026-12-19): first the pages to link to, once each with who cited them, then what each system said.
      const pointSources = (cell, p) => {
        const links = arr(p.links), d = document.createElement('details'); d.className = 'wb-evidence wb-point-sources';
        addText(d, 'summary', links.length ? a.linkTo + ' (' + links.length + ')' : t.source);
        if (links.length) {
          const ul = document.createElement('ul'); ul.className = 'wb-links';
          for (const l of links) {
            const li = document.createElement('li'), link = addText(li, 'a', l.host + ' ↗');
            link.href = l.url; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.title = l.url;
            addText(li, 'span', ' · ' + a.citedBy.replace('§', l.by.join(', '))).className = 'wb-cited-by';
            ul.append(li);
          }
          d.append(ul);
        }
        const said = arr(p.sources);
        if (said.length) {
          addText(d, 'h5', a.says).className = 'wb-says';
          for (const s of said) {
            if (s.note) { addText(d, 'p', s.note).className = 'note'; continue; }
            addText(d, 'strong', s.label);
            if (s.excerpt) addText(d, 'blockquote', s.excerpt);
          }
        }
        cell.append(d);
      };
      if (v.ai.points.length) {
        // Numbered, so "Nog niet bevestigde punten — 4, 6" points at rows 4 and 6, which are marked (owner 2026-12-29).
        const tb = grid([a.point, a.shownBy, a.place], v.ai.points.map((p, i) => row => {
          const c = addText(row, 'td', (i + 1) + '. ' + p.point);
          if (p.unconfirmed) flag(c, a.unconfirmedRow || 'Not confirmed by the source pages yet');
          pointSources(c, p);
          addText(row, 'td', p.count + '/' + v.ai.checked + (p.systems.length ? ' · ' + p.systems.join(', ') : ''));
          addText(row, 'td', p.place || a.direct);
        }));
        tb.className = 'wb-ai-points';
      }
    }
    if (v.ai && v.ai.ready) {
      // Its own section, right after the AI block (owner 2026-12-19): the deliverable, open, not folded.
      // Checked by code against the pages it links to (owner 2026-12-19): ready to paste, open, with a copy button.
      const r = v.ai.ready, wrap = document.createElement('div'); wrap.className = 'wb-list-ready';
      head(r.title);
      addText(wrap, 'p', r.note).className = 'note';
      const pre = addText(wrap, 'pre', r.markdown); pre.className = 'wb-prompt';
      // Long lines wrap inside the box, also in Free Growth, which has no Pre-Write stylesheet (owner 2026-12-20).
      Object.assign(pre.style, { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxWidth: '100%' });
      const btn = addText(wrap, 'button', '📋 ' + r.copy); btn.type = 'button'; btn.className = 'wb-list-ready-copy';
      btn.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(r.markdown); btn.textContent = '✓ ' + r.copied; }
        catch { const range = document.createRange(); range.selectNodeContents(pre); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range); btn.textContent = 'Ctrl+C'; }
      });
      box.append(wrap);
    }
    if (v.ready && v.ready.length) {
      // Ready for the five AI systems: four checks, the status decided by the code.
      const r = v.readyLabels;
      head(r.title);
      const l = document.createElement('ul'); l.className = 'wb-ready';
      for (const x of v.ready) {
        const li = addText(l, 'li', ''); addText(li, 'strong', x.check + ' ');
        addText(li, 'span', r[x.status]).className = 'wb-status wb-' + ({ ok: 'verified', fix: 'needs_verification', check: 'potential' })[x.status];
        li.append(' ' + x.text);
      }
      box.append(l);
    }
    if (v.sections.length) {
      head(t.plan);
      v.sections.forEach((s, i) => {
        const div = document.createElement('div'); div.className = 'wb-section';
        const sr = rv && rv.sections[i];
        addText(div, 'h4', (i + 1) + '. ' + s.h2);
        if (s.write) { const p = addText(div, 'p', ''); addText(p, 'strong', t.write + ': '); p.append(s.write); flag(p, sr && sr.write); }
        if (s.cover.length) { addText(div, 'strong', t.cover); const l = document.createElement('ul'); for (const c of s.cover) addText(l, 'li', c); div.append(l); flag(l, sr && sr.cover); }
        if (s.quote) { addText(div, 'strong', t.quote); const q = addText(div, 'blockquote', s.quote); q.className = 'wb-quote'; flag(q, sr && sr.quote); }
        if (sr) Object.assign(div.style, { outline: '1px solid #fca5a5', borderRadius: '6px' });
        if (s.entities.length) { const p = addText(div, 'p', ''); addText(p, 'strong', t.entities + ': '); p.append(s.entities.join(', ')); }
        if (s.basis) { const p = addText(div, 'p', ''); addText(p, 'strong', t.basis + ': '); p.append(s.basis.why); badge(p, s.basis.status); evidence(div, s.basis.sources, t.source); }
        if (s.opportunity) { const p = addText(div, 'p', ''); addText(p, 'strong', t.add + ': '); p.append(s.opportunity); }
        if (s.convert) { const p = addText(div, 'p', ''); addText(p, 'strong', t.convertHere + ': '); p.append(s.convert); }
        box.append(div);
      });
    }
    if (v.coverage && v.coverage.length) {
      head(t.coverage);
      addText(box, 'p', t.inPlanCount.replace('§', v.coverage.filter(c => c.inPlan).length).replace('#', v.coverage.length));
      const table = (rows, cols) => {
        const wrap = document.createElement('div'); wrap.className = 'readable-table'; const tb = document.createElement('table');
        const tr = addText(tb, 'tr', ''); for (const h of cols) addText(tr, 'th', h);
        for (const c of rows) {
          const row = addText(tb, 'tr', ''); const pos = addText(row, 'td', '');
          if (c.url) { const a = addText(pos, 'a', 'Google #' + c.rank + ' ↗'); a.href = c.url; a.target = '_blank'; a.rel = 'noopener noreferrer nofollow'; a.title = t.researchNote; }
          else addText(pos, 'span', 'Google #' + c.rank);
          addText(row, 'td', c.has);
          const plan = addText(row, 'td', c.inPlan || '');
          if (!c.inPlan) addText(plan, 'span', t.missing).className = 'wb-status wb-needs_verification';
        }
        wrap.append(tb); return wrap;
      };
      // Visible: only what still needs a place in our plan; the full comparison folded.
      const missing = v.coverage.filter(c => !c.inPlan);
      if (missing.length) box.append(table(missing, [t.rank, t.covers, t.inPlan]));
      if (v.coverageGaps.length) {
        addText(box, 'h4', t.theyMiss);
        const l = document.createElement('ul');
        for (const g of v.coverageGaps) addText(l, 'li', [g.gap, g.add].filter(Boolean).join(' → ') + ' (Google #' + g.ranks.join(', #') + ')');
        box.append(l);
      }
      const all = document.createElement('details'); addText(all, 'summary', t.allRows); all.append(table(v.coverage, [t.rank, t.covers, t.inPlan]));
      addText(all, 'p', t.researchNote).className = 'note'; box.append(all);
    }
    if (v.facts.length) {
      head(t.facts);
      const wrap = document.createElement('div'); wrap.className = 'readable-table'; const table = document.createElement('table');
      const tr = addText(table, 'tr', ''); for (const h of [t.fact, t.source, t.place]) addText(tr, 'th', h);
      for (const f of v.facts) {
        const row = addText(table, 'tr', ''); const c = addText(row, 'td', f.text); badge(c, f.status);
        const sc = addText(row, 'td', ''); if (f.url) { const a = addText(sc, 'a', f.source || f.url); a.href = f.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; }
        addText(row, 'td', f.place || '—');
      }
      wrap.append(table); box.append(wrap);
    }
    const e = v.entities;
    if (e.core.length || e.secondary.length || e.supporting.length) { head(t.ents); pairs([[t.core, e.core.join(', ')], [t.second, e.secondary.join(', ')], [t.support, e.supporting.join(', ')]]); }
    if (v.faq.length || arr(v.optionalQuestions).length) {
      head(t.faq);
      v.faq.forEach((q, i) => {
        const h = addText(box, 'h4', q.q); addText(h, 'small', ' · ' + q.origin); badge(h, q.status);
        const why = rv && rv.faq[i];
        if (why) Object.assign(h.style, { background: '#fef2f2', borderInlineStart: '3px solid #f87171', paddingInlineStart: '8px' });
        flag(addText(box, 'p', q.a), why);
        if (q.url) evidence(box, [{ label: (q.research ? 'Google' : (new URL(q.url).hostname.replace(/^www\./, ''))), url: q.url, excerpt: q.excerpt, research: q.research }], t.source);
      });
      if (arr(v.optionalQuestions).length) {
        addText(box, 'h4', t.optional);
        const l = document.createElement('ul'); for (const q of v.optionalQuestions) addText(l, 'li', q); box.append(l);
        addText(box, 'p', t.optionalNote).className = 'note';
      }
    }
    if (v.schema && (v.schema.add.length || v.schema.existing.length)) {
      head(t.schema);
      pairs([[t.schemaHas, v.schema.existing.join(', ')]]);
      const l = document.createElement('ul');
      for (const x of v.schema.add) { const li = addText(l, 'li', ''); addText(li, 'strong', x.type); if (x.why) li.append(' — ' + x.why); }
      if (l.children.length) box.append(l);
      addText(box, 'p', t.schemaRule).className = 'note';
    }
    if (v.opportunities.length) {
      head(t.opps);
      const wrap = document.createElement('div'); wrap.className = 'readable-table'; const table = document.createElement('table');
      const tr = addText(table, 'tr', ''); for (const h of [t.saw, t.add, t.because]) addText(tr, 'th', h);
      for (const o of v.opportunities) {
        const row = addText(table, 'tr', ''); addText(row, 'td', o.saw);
        const add = addText(row, 'td', o.add); if (o.h2) addText(add, 'small', ' (' + o.h2 + ')');
        const why = addText(row, 'td', o.why + (['confirmed', 'original'].includes(o.kind) ? ' · ' + t.kinds[o.kind] : '')); badge(why, o.status); evidence(why, o.sources, t.source);
      }
      wrap.append(table); box.append(wrap);
    }
  }

  // Free Growth: the ranking pages serve another audience than this page (owner 2026-12-16, "melden + betere zoekvraag").
  function audienceWarning(b, t, options) {
    const arr = value => Array.isArray(value) ? value.filter(x => x !== null && x !== undefined && x !== '') : [];
    const str = value => typeof value === 'string' ? value.trim() : '';
    const textOf = x => typeof x === 'string' ? x : (x && (x.name || x.text || x.value || x.title || x.url || x.question || x.q)) || '';
    const audience = b && b.growth_audience_check;
    if (!(audience && audience.same_audience === false && t && t.audience)) return null;
    const warn = document.createElement('div'); warn.className = 'not-passed audience-check';
    addText(warn, 'strong', t.audience);
    const dl = document.createElement('dl');
    for (const [k, v] of [[t.audiencePage, str(audience.page_audience)], [t.audienceRanking, str(audience.ranking_audience)]]) if (k && v) { addText(dl, 'dt', k); addText(dl, 'dd', v); }
    if (dl.children.length) warn.append(dl);
    if (str(audience.why)) addText(warn, 'p', audience.why);
    addText(warn, 'p', t.audienceAdvice);
    const queries = arr(audience.better_queries).map(textOf).filter(Boolean);
    if (queries.length) {
      addText(warn, 'p', t.betterQueries + ':');
      const ul = document.createElement('ul');
      for (const q of queries) {
        const li = document.createElement('li');
        const href = typeof options.questionLink === 'function' ? options.questionLink(q) : '';
        if (href) { const a = addText(li, 'a', q); a.href = href; } else li.textContent = q;
        ul.append(li);
      }
      warn.append(ul);
    }
    return warn;
  }

  function renderReadable(editor, result, target, options = {}) {
    const box = target || element('brief-readable'), t = window.prewriteReadable;
    if (!box || !t) return;
    if (result && result.writer && !options.research) {
      box.replaceChildren();
      renderWriter(result.writer, box);
      // Free Growth (owner 2026-12-18): the same writer brief for the existing page; the audience warning on top.
      const warn = audienceWarning(Object.assign({}, editor || {}, result.brief || {}), t, options);
      if (warn) box.prepend(warn);
      const research = document.createElement('details'); research.className = 'wb-research';
      addText(research, 'summary', result.writer.labels.researchTitle);
      const inner = document.createElement('div'); research.append(inner); box.append(research);
      renderReadable(editor, result, inner, Object.assign({}, options, { research: true }));
      return;
    }
    const b = Object.assign({}, editor || {}, result.brief || {});
    box.replaceChildren();
    if (!result.growth_url && !result.growth) addText(box, 'p', t.intro).className = 'note';
    const arr = value => Array.isArray(value) ? value.filter(x => x !== null && x !== undefined && x !== '') : [];
    const str = value => typeof value === 'string' ? value.trim() : '';
    const section = title => addText(box, 'h3', title);
    const pairs = (rows, parent = box) => { const dl = document.createElement('dl'); for (const [k, v] of rows) if (k && v) { addText(dl, 'dt', k); addText(dl, 'dd', v); } if (dl.children.length) parent.append(dl); };
    const list = (items, ordered, parent = box) => { const el = document.createElement(ordered ? 'ol' : 'ul'); for (const item of items) if (item) addText(el, 'li', item); if (el.children.length) parent.append(el); return el; };
    const textOf = x => typeof x === 'string' ? x : (x && (x.name || x.text || x.value || x.title || x.url || x.question || x.q)) || '';
    const create = !result.growth && !/^(EXPAND|OPTIMI[SZ]E)_EXISTING_PAGE$/i.test(b.content_decision?.recommended_treatment || '');
    section(t.decision);
    pairs([[create ? t.create : t.expand, result.target?.url || '']]);
    // What a reader would stumble over, right after the decision (owner 2026-12-14, "Kwaliteit + presentatie").
    const flags = arr(b.brief_review?.flags).map(f => f && f.message).filter(Boolean);
    if (flags.length && t.review) { section(t.review); list(flags); }
    // Free Growth: the ranking pages serve another audience than this page (owner 2026-12-16, "melden + betere zoekvraag").
    // With the writer brief on top it is shown there, not again in the folded research.
    if (!(options.research && result.writer)) { const warn = audienceWarning(b, t, options); if (warn) box.append(warn); }
    const tr=(en,nl,es)=>({nl,es})[String(result.language||lang).slice(0,2)]||en;
    const review=b.click_review;
    const angles={
      price:tr('price','prijs','precio'),example:tr('example','voorbeeld','ejemplo'),
      compare:tr('comparison','vergelijking','comparación'),steps:tr('steps','stappen','pasos'),
      time:tr('time needed','doorlooptijd','plazo')
    };
    const namesOf=keys=>arr(keys).map(k=>angles[k]).filter(Boolean).join(', ');
    const firstAnswer=str(b.opening_passage?.direct_answer)||str(b.ai_answer?.direct_answer);
    const proposed=b.meta_package||{};
    const ourSide=()=>pairs([
      [tr('Current headings','Huidige koppen','Encabezados actuales'),[review.own?.h1,...arr(review.own?.headings)].filter(Boolean).slice(0,4).join(' · ')],
      [tr('Our proposed answer','Ons voorgestelde antwoord','Nuestra respuesta propuesta'),firstAnswer||proposed.h1||b.recommended_title_h1]
    ]);
    const ranked=Array.isArray(review?.rows);
    const aligned=!(result.growth || b.growth_context) ||
      (b.growth_audience_check?.same_audience===true && b.growth_context?.target_fit?.state!=='page_other_topic' && !!review?.own);
    const cleanFinding=v=>/^(insufficient_data|analysis unavailable|page body could not)/i.test(str(v))?'':str(v);
    if(ranked){
      const rows=review.rows;
      const lead=rows.find(r=>r.rank===1);
      const unavailable=tr('Not verified','Niet geverifieerd','Sin verificar');
      const missing=tr('Not found in HTML','Niet in HTML gevonden','No encontrado en el HTML');
      const field=(row,key)=>row.html?(row.html[key]||missing):unavailable;
      section(tr('Why choose this result?','Waarom op dit resultaat klikken?','¿Por qué elegir este resultado?'));
      const p=review.performance;
      const scope=b.search_scope;
      if(scope?.query) addText(box,'p',[scope.query,scope.country,scope.language].filter(Boolean).join(' · '));
      if(result.growth || b.growth_context){
        if(p){
          const ctr=(100*p.clicks/p.impressions).toLocaleString(lang,{maximumFractionDigits:2})+'%';
          pairs([[tr('Search Console period','Search Console-periode','Periodo de Search Console'),p.period],
            [tr('Impressions · clicks · CTR · average position','Vertoningen · klikken · CTR · gemiddelde positie','Impresiones · clics · CTR · posición media'),
             [p.impressions,p.clicks,ctr,p.position??'—'].join(' · ')]]);
          if(!p.clicks) addText(box,'p',tr('No clicks. Check visibility by device and intent before testing the title. Compare similar positions over equal periods.',
            'Geen klikken. Controleer eerst zichtbaarheid per apparaat en zoekintentie. Test daarna de titel en vergelijk gelijke periodes bij vergelijkbare posities.',
            'Sin clics. Revisa visibilidad por dispositivo e intención. Prueba el título y compara periodos iguales con posiciones similares.'));
        } else addText(box,'p',tr('Comparison based on visible results only.','Vergelijking op basis van zichtbare resultaten.','Comparación basada en resultados visibles.'));
      }
      if(review.own) pairs([[tr('Current title','Huidige titel','Título actual'),review.own.title||missing],
        [tr('Current description','Huidige beschrijving','Descripción actual'),review.own.description||missing]]);
      else if(result.growth || /^(EXPAND|OPTIMI)/.test(b.content_decision?.recommended_treatment||'')) addText(box,'p',tr('Current page not verified.','Huidige pagina niet geverifieerd.','Página actual sin verificar.'));
      addText(box,'h4',tr('Our proposed search result','Ons voorgestelde zoekresultaat','Nuestro resultado propuesto'));
      if(proposed.seo_title) addText(box,'strong',proposed.seo_title);
      if(proposed.meta_description) addText(box,'p',proposed.meta_description);
      section(tr('Top 10 · HTML versus Google','Top 10 · HTML en Google','Top 10 · HTML y Google'));
      addText(box,'p',tr('Google may rewrite both fields. Matches are wording signals, not proof of ranking or click impact.',
        'Google kan beide velden herschrijven. Woordoverlap verklaart de ranking of het klikgedrag niet.',
        'Google puede cambiar ambos campos. Las coincidencias no explican posiciones ni clics.')).className='note';
      const scroll=document.createElement('div'),table=document.createElement('table'),head=table.insertRow();
      scroll.className='readable-table';scroll.tabIndex=0;
      for(const h of ['#','HTML · '+t.title,'HTML · '+t.description,tr('Observed Google result','Waargenomen Google-resultaat','Resultado observado en Google')]) addText(head,'th',h);
      for(let n=1;n<=10;n++){
        const r=rows.find(x=>x.rank===n),line=table.insertRow();
        addText(line,'td','#'+n+' '+(r?.domain||'—'));
        if(!r){addText(line,'td',tr('Not returned','Niet teruggegeven','Sin resultado')).colSpan=3;continue;}
        addText(line,'td',field(r,'title'));addText(line,'td',field(r,'description'));
        const cell=addText(line,'td','');
        addText(cell,'strong',r.title||unavailable);addText(cell,'div',r.snippet||unavailable);
      }
      scroll.append(table);box.append(scroll);
      addText(box,'h4',tr('What stands out in the search results?','Wat valt op in de zoekresultaten?','¿Qué destaca en los resultados?'));
      addText(box,'p',tr('Based on Google titles and snippets. Check the promise against our proposed title and description.',
        'Gebaseerd op de titels en fragmenten in Google. Vergelijk de belofte met onze voorgestelde titel en beschrijving.',
        'Basado en títulos y fragmentos de Google. Compara la promesa con el título y la descripción propuestos.')).className='note';
      if(!lead) addText(box,'p',tr('No result at #1.','Positie 1 ontbreekt.','No hay resultado en el primer puesto.'));
      else if(lead.own) addText(box,'p',tr('Your domain holds #1.','Je eigen domein staat op 1.','Tu dominio ocupa el primer puesto.'));
      if(lead && !lead.own && aligned){
        const leader=arr(review.leader);
        const baseline=review.own?review.current:review.draft;
        const toCheck=leader.filter(k=>!arr(baseline).includes(k));
        const ownEdge=arr(review.draft).filter(k=>!leader.includes(k));
        pairs([[tr('Our signals','Onze signalen','Nuestras señales'),namesOf(baseline)],
          [tr('Promised by #1','Belofte van #1','Promesa del n.º 1'),namesOf(leader)],
          [tr('Check in our content','Controleer in onze inhoud','Revisa en nuestro contenido'),namesOf(toCheck)],
          [tr('Our angle beyond the #1 snippet','Onze invalshoek buiten het fragment van #1','Nuestro enfoque adicional al fragmento del n.º 1'),namesOf(ownEdge)]]);
        const tests={
          price:tr('Show what is included with a worked cost example and its assumptions. Only use verified amounts.',
            'Laat met een uitgewerkt kostenvoorbeeld zien wat inbegrepen is. Vermeld de aannames en gebruik alleen gecontroleerde bedragen.',
            'Muestra qué incluye el precio con un ejemplo de coste y sus supuestos. Usa solo importes verificados.'),
          compare:tr('Compare the options on the same criteria and explain when each is a poor fit.',
            'Vergelijk opties op dezelfde criteria en laat zien wanneer elke optie afvalt.',
            'Compara las opciones con los mismos criterios y explica cuándo descartar cada una.'),
          example:tr('Show an original case with the starting point, method and limits.',
            'Werk een eigen casus uit met beginsituatie, aanpak en beperkingen.',
            'Documenta un caso propio con punto de partida, método y límites.'),
          steps:tr('Include one completed step and a way to check the result.',
            'Werk één stap volledig uit en laat zien hoe je het resultaat controleert.',
            'Desarrolla un paso y explica cómo verificar el resultado.'),
          time:tr('Break the timeline into stages and explain what can delay each one.',
            'Splits de doorlooptijd uit per fase en benoem wat vertraging veroorzaakt.',
            'Desglosa los plazos por fase e indica posibles retrasos.')
        };
        const test=toCheck[0]||ownEdge[0]||leader[0];
        if(test) pairs([[tr('How to support the click promise','Zo maak je de klikbelofte waar','Cómo cumplir la promesa del resultado'),tests[test]]]);
      }
      const ranks=a=>arr(a).map(n=>'#'+n).join(', ');
      const duplicates=[review.titleMatches,review.descriptionMatches].map(ranks);
      if(duplicates.some(Boolean)) pairs([[tr('Rewrite matching title','Herschrijf overeenkomende titel','Reescribe el título coincidente'),duplicates[0]],
        [tr('Rewrite matching description','Herschrijf overeenkomende beschrijving','Reescribe la descripción coincidente'),duplicates[1]]]);
      const patterns=arr(review.patterns);
      const common=patterns.filter(x=>x.ranks.length>=2).map(x=>angles[x.key]+' ('+ranks(x.ranks)+')');
      const supported=rows.some(r=>!r.own && (r.title||r.snippet)) && aligned ? arr(review.draft).filter(k=>!arr(review.promise).includes(k)&&patterns.some(x=>x.key===k&&!x.ranks.length)):[];
      const check=arr(review.promise).filter(k=>!arr(review.draft).includes(k));
      pairs([[tr('Recurring search angles','Terugkerende invalshoeken','Enfoques repetidos'),common.join(' · ')],
        [tr('Test in the title if supported by the draft','Test in de titel als het concept dit waarmaakt','Prueba en el título si el borrador lo respalda'),namesOf(supported)],
        [tr('Check that the page delivers this promise','Controleer of de pagina dit waarmaakt','Comprueba que la página cumpla esta promesa'),namesOf(check)]]);

    }
    const strategy = b.growth_context?.strategy;
    if (result.growth && strategy) {
      const tr = (en,nl,es) => ({nl,es})[String(result.language || lang).slice(0,2)] || en;
      const rows = arr(strategy.rows);
      const levels = {low:tr('Low','Laag','Bajo'),medium:tr('Medium','Middel','Medio'),high:tr('High','Hoog','Alto')};
      const states = {strong:tr('Keep','Behouden','Conservar'),weak:tr('Improve','Verbeteren','Mejorar'),
        missing:tr('Check gap','Controleer lacune','Verificar carencia'),opportunity:tr('Opportunity','Kans','Oportunidad'),
        unnecessary:tr('Review relevance','Toets relevantie','Revisar relevancia')};
      const priorities = rows.filter(r=>r.action && r.status !== 'strong').slice(0,5);
      if (priorities.length) {
        section(tr('Priority edits','Belangrijkste verbeteringen','Mejoras prioritarias'));
        list(priorities.map(r=>[r.where || r.topic,r.action].join(' — ')),true);
      }
      section(tr('Search intent and top 10','Zoekintentie en top 10','Intención y top 10'));
      if (strategy.intent) addText(box,'p',strategy.intent);
      addText(box,'p',tr('Organic results · comparable texts · AI answers','Organische resultaten · vergelijkbare teksten · AI-antwoorden','Resultados orgánicos · textos comparables · respuestas de IA')
        + ' — ' + [strategy.observed,strategy.readable,strategy.answers].join(' · '));
      addText(box,'p',tr('Positions read','Gelezen posities','Posiciones leídas')+' — '+(arr(strategy.positions).join(', ') || '—'));
      addText(box,'p',tr('Counts show phrase matches in excerpts. A missing match does not prove a gap. Impact is an estimate.',
        'De telling toont termen in fragmenten. Geen treffer bewijst niet dat iets ontbreekt. Impact is een inschatting.',
        'Se cuentan términos en fragmentos. Sin coincidencia no implica ausencia. El impacto es estimado.')).className='note';
      if (!strategy.ready || !rows.length) addText(box,'p',tr('Insufficient evidence for a prioritized comparison.','Onvoldoende bewijs voor een vergelijking met prioriteiten.','Faltan pruebas para priorizar mejoras.'));
      if (rows.length) {
        const scroll = document.createElement('div');
        scroll.className='readable-table';
        scroll.tabIndex=0;
        const table=document.createElement('table'), head=table.insertRow();
        for (const h of [tr('Topic','Onderwerp','Tema'),'Google',tr('Your excerpt','Jouw fragment','Tu fragmento'),'AI',tr('Assessment','Beoordeling','Evaluación')]) addText(head,'th',h);
        const ratio=(n,total)=>total ? n+'/'+total : '—';
        for (const r of rows) {
          const line=table.insertRow();
          for (const v of [r.topic,ratio(r.ranks.length,strategy.readable),r.present == null ? '—' : r.present ? tr('Found','Gevonden','Encontrado') : tr('No match','Geen treffer','Sin coincidencia'),ratio(r.systems.length,strategy.answers),states[r.status] || '—']) addText(line,'td',v);
        }
        scroll.append(table);
        box.append(scroll);
        for (const r of rows) {
          const detail=document.createElement('details');
          addText(detail,'summary',r.topic);
          pairs([[tr('Terms','Termen','Términos'),r.terms.join(', ')],['Google',r.ranks.map(n=>'#'+n).join(', ')],['AI',r.systems.join(', ')],
            [tr('Why','Waarom','Por qué'),r.why],[r.where || tr('Edit','Aanpassing','Cambio'),r.action],
            [tr('Verify','Controleren','Verificar'),r.proof],
            ...['Search','AI',tr('Sales','Verkoop','Ventas'),tr('Effort','Inspanning','Esfuerzo')].map((k,i)=>[k,levels[r.impact[i]]])],detail);
          box.append(detail);
        }
      }
      if (strategy.ready && strategy.gain) section(tr('From answer to sale','Van antwoord naar verkoop','De la respuesta a la venta'));
      pairs([[tr('Original contribution','Eigen meerwaarde','Aporte original'),strategy.gain],
        [tr('Suggested answer','Voorbeeldantwoord','Respuesta propuesta'),strategy.answer],
        [tr('Evidence needed','Benodigd bewijs','Pruebas necesarias'),strategy.evidence],
        [tr('Learn','Informatie','Información'),strategy.learn],[tr('Compare','Vergelijken','Comparación'),strategy.compare],
        [tr('Next step','Vervolgstap','Próximo paso'),strategy.cta],[tr('Measure','Meten','Medición'),strategy.measure]]);
    }
    const aiAnchor = document.createComment('ai');
    box.append(aiAnchor);
    // An existing page: what stays and what changes where (an EXPAND or OPTIMIZE brief).
    const changes = arr(b.surgical_changes).filter(x => x && str(x.change));
    const keepSections = arr(b.preserve_sections).map(textOf).filter(Boolean);
    if (!create && t.changes && (changes.length || keepSections.length)) {
      section(t.changes);
      changes.forEach((x, i) => {
        addText(box, 'h4', (i + 1) + '. ' + (str(x.where) || t.where));
        addText(box, 'p', x.change);
        if (str(x.why)) addText(box, 'p', t.changeWhy + ': ' + x.why).className = 'note';
        if (str(x.complete_when)) addText(box, 'p', t.doneWhen + ': ' + x.complete_when).className = 'note';
      });
      if (keepSections.length) { addText(box, 'h4', t.keep); list(keepSections); }
    }
    // The GRAAF ContentScore findings of the page, taken into the brief automatically (owner 2026-12-16).
    const graaf = b.growth_context?.graaf;
    if (graaf && arr(graaf.recommendations).length && t.graaf) {
      section(t.graaf + (Number.isFinite(graaf.score) ? ' · ' + graaf.score + '/100' : ''));
      list(arr(graaf.recommendations).map(r => [r.title, r.priority ? '(' + r.priority + ')' : '', r.action ? '— ' + r.action : ''].filter(Boolean).join(' ')));
    }
    const m = b.meta_package || {};
    section(t.page);
    pairs([[t.h1, m.h1 || b.recommended_title_h1 || ''], [t.title, m.seo_title || ''], [t.description, m.meta_description || ''], [t.slug, m.url_slug || ''],
      [t.intent, (window.prewriteIntentTexts?.labels?.[b.search_intent?.primary] || b.search_intent?.primary || '')]]);
    const quality = window.prewriteQuality;
    if (quality && m.recommendations?.status === 'proposed') {
      const details = document.createElement('details');
      const { open_graph, twitter, canonical } = m.recommendations;
      addText(details, 'summary', quality.metadata);
      pairs([['Open Graph', [open_graph?.title, open_graph?.description, open_graph?.image_brief].filter(Boolean).join(' · ')],
        ['X / Twitter', [twitter?.title, twitter?.description, twitter?.image_brief].filter(Boolean).join(' · ')],
        [quality.canonical, canonical]], details);
      box.append(details);
    }
    if (quality && b.gap_review) {
      const details = document.createElement('details');
      addText(details, 'summary', quality.gaps);
      const categories = ['content', 'search_intent', 'entities', 'competitors', 'ai_answers_and_citations',
        'commercial', 'actionability', 'evidence', 'conversion'];
      const statuses = { evidence_observed: quality.observed, proposed: quality.proposed, limited: quality.limited };
      pairs(categories.map((key, index) => [quality.categories[index], statuses[b.gap_review[key]]]), details);
      box.append(details);
    }
    const a = b.ai_answer || {};
    const opening = str(b.opening_passage?.direct_answer) || str(a.direct_answer);
    if (opening || arr(a.key_takeaways).length) {
      section(t.opening);
      if (opening) addText(box, 'p', opening);
      const basis=b.answer_basis;
      if(!result.growth && b.opening_review_needed && !basis){
        const reasons={
          empty:tr('No usable passages found.','Geen bruikbare passages gevonden.','No hay fragmentos utilizables.'),
          skipped:tr('The rewrite was skipped.','De herschrijving is overgeslagen.','Se omitió la reescritura.'),
          unavailable:tr('No rewrite was available.','Geen herschrijving beschikbaar.','No se obtuvo una nueva versión.'),
          source:tr('No matching source for the suggestion.','Geen passende bron voor de suggestie.','Falta una fuente para la sugerencia.'),
          length:tr('The rewrite fell outside the word limit.','De herschrijving viel buiten de woordlimiet.','La respuesta no cumple el límite de palabras.'),
          copy:tr('The rewrite failed the wording checks.','De formulering doorstond de controle niet.','La redacción no superó la revisión.'),
          changed:tr('The final text no longer matches the evidence.','De eindtekst wijkt af van de onderbouwing.','El texto final ya no coincide con la evidencia.')
        };
        addText(box,'p',reasons[b.opening_review_reason] || tr(
        'Check the opening. No source-backed addition could be confirmed.',
        'Controleer het openingsantwoord. Er is geen onderbouwde toevoeging gevonden.',
        'Revisa la respuesta inicial. No se pudo confirmar una aportación con fuentes.')).className='note';
      }
      if (!result.growth && str(basis?.addition) && opening.replace(/\s+/g,' ').includes(basis.addition)) {
        const details=document.createElement('details');
        const kind=basis.kind==='potential' ? tr('Possible gap','Mogelijke lacune','Posible carencia') : tr('Editorial suggestion','Redactioneel voorstel','Propuesta editorial');
        addText(details,'summary',kind+' · '+tr('Why this helps','Waarom dit helpt','Por qué ayuda'));
        addText(details,'strong',basis.addition);
        addText(details,'p',basis.why);
        addText(details,'small',tr('Research excerpts only. Check the interpretation.','Onderzoeksfragmenten. Controleer de interpretatie.','Fragmentos de investigación. Verifica la interpretación.'));
        for(const ref of arr(basis.sources)){
          if(/^https?:[/][/]/i.test(ref.url)){
            const link=addText(details,'a','Google #'+ref.rank+' ↗');
            link.href=ref.url; link.target='_blank'; link.rel='noopener noreferrer';
          } else addText(details,'p',ref.engine);
          addText(details,'blockquote',ref.excerpt);
        }
        box.append(details);
      }
      if (arr(a.key_takeaways).length) { addText(box, 'h4', t.takeaways); list(arr(a.key_takeaways).map(textOf)); }
      if(result.growth || !basis) pairs([[t.who, str(a.who_is_it_for)], [t.why, str(a.why_it_matters)]]);
    }
    const offerText = window.prewriteOffers;
    // Research only: no website was given, so there are no offers of a site to show (owner 2026-12-12).
    if (offerText && !(result && result.research_only) && b.offer_research && Object.hasOwn(offerText, b.offer_research.state)) {
      section(offerText.title);
      addText(box, 'p', offerText[b.offer_research.state]).className = 'note';
      for (const offer of arr(b.first_party_offers)) {
        if (offer?.verification !== 'page_observed') continue;
        const p = addText(box, 'p', offer.heading || offer.url);
        if (offer.url === b.intent_plan?.primary_action?.url && /^https?:\/\//i.test(offer.url)) {
          p.append(' ');
          addText(p, 'a', offerText.access).href = offer.url;
          addText(box, 'p', offerText.position);
        }
      }
      if (b.intent_plan?.complementary) addText(box, 'p', offerText.focus);
      const images = arr(b.image_brief);
      if (images.length) {
        section(offerText.image);
        for (const image of images) {
          addText(box, 'h4', image.filename);
          addText(box, 'p', image.instructions);
          addText(box, 'p', [image.caption, image.aspect_ratio].filter(Boolean).join(' · '));
        }
      }
    }
    const facts = arr(b.quick_facts).filter(f => f && (f.label || f.value));
    if (facts.length) { section(t.facts); pairs(facts.map(f => [f.label || '', f.value || ''])); }
    const outline = arr(b.definitive_outline).length ? arr(b.definitive_outline) : arr(b.page_blueprint);
    if (outline.length) {
      section(t.outline);
      outline.forEach((x, i) => {
        addText(box, 'h4', (i + 1) + '. ' + (x.h2 || '') + (x.target_words ? ' · ' + t.words.replace('§', x.target_words) : ''));
        if (str(x.purpose)) addText(box, 'p', x.purpose);
        if (arr(x.cover).length) addText(box, 'p', t.cover + ': ' + arr(x.cover).map(textOf).join(' · '));
        if (str(x.citation_hook)) addText(box, 'p', t.hook + ': ' + x.citation_hook);
      });
    }
    function foldResearch(start){
      if(result.growth || box.childNodes.length===start) return;
      const nodes=Array.from(box.childNodes).slice(start);
      if(nodes.reduce((n,node)=>n+node.textContent.length,0) < 1800) return;
      const details=document.createElement('details');
      addText(details,'summary',tr('Research and sources','Onderzoek en bronnen','Investigación y fuentes'));
      details.append(...nodes);
      box.append(details);
    }
    const competitors = arr(b.competitor_table).filter(c => c && (c.what_they_have || c.the_gap || c.what_to_add));
    const comparisonsStart=box.childNodes.length;
    if (competitors.length) {
      section(ranked?tr('Content comparison by position','Inhoud vergelijken per positie','Comparación de contenido por posición'):t.competitors);
      if(ranked){
        ourSide();
        addText(box,'p',tr('The headings come from the page. The assessment uses a text excerpt. Check the full page before treating a gap as confirmed.',
          'De koppen komen van de pagina. Het advies is gebaseerd op een tekstfragment. Controleer de hele pagina voordat je een verschil als bewezen beschouwt.',
          'Los encabezados proceden de la página. El análisis usa un extracto. Revisa la página completa antes de confirmar una carencia.')).className='note';
      }
      // Owner decision 2026-12-30: a brief that may name competitors may link to them (nofollow), attributed.
      addText(box, 'p', b.competitor_mode === 'name' ? ({ nl: 'Concurrenten mag je noemen en linken (rel="nofollow"); schrijf wat van hun pagina komt aan hen toe.', es: 'Puedes nombrar y enlazar a los competidores (rel="nofollow"); atribúyeles lo que viene de su página.' }[lang] || 'You may name and link competitors (rel="nofollow"); attribute what comes from their page to them.') : t.research).className = 'note';
      const table = document.createElement('table'), head = table.insertRow();
      for (const h of ranked?['#',tr('Source and headings','Bron en koppen','Fuente y encabezados'),tr('Observed in excerpt','In het fragment','En el extracto'),tr('Question to check','Te controleren vraag','Pregunta por verificar'),tr('Proposed change and rationale','Voorstel en reden','Propuesta y motivo')]:['#', '', t.has, t.gap, t.add]) addText(head, 'th', h);
      competitors.forEach((c, i) => {
        const row = table.insertRow();
        addText(row, 'td', String(c.rank || i + 1));
        const who = document.createElement('td');
        addText(who, 'strong', c.page_title || c.domain || '');
        // Plain text, never a link: competitors are research only.
        if (/^https:[/][/]/i.test(String(c.exact_url || ''))) addText(who, 'div', c.exact_url).className = 'url'; else if (c.domain) addText(who, 'div', c.domain).className = 'url';
        row.append(who);
        if(ranked){
          const source=review.rows.find(r=>r.rank===Number(c.rank));
          if(!source?.readable || source.own || !aligned){
            const note=source?.own?tr('Own domain','Eigen domein','Dominio propio'):!source?.readable?
              tr('No verified excerpt','Geen geverifieerd fragment','Sin extracto verificado'):
              tr('Check audience fit first','Controleer eerst de doelgroep','Verifica primero el público');
            addText(row,'td',note).colSpan=3;
            return;
          }
          const headings=[source.html?.h1,...arr(source.html?.headings)].filter(h=>h && !/newsletter|nieuwsbrief|followers|boletín|seguidores/i.test(h));
          if(headings.length) addText(who,'div',headings.slice(0,4).join(' · '));
          addText(row,'td',cleanFinding(c.what_they_have)||'—');
          addText(row,'td',cleanFinding(c.the_gap)||'—');
          addText(row,'td',cleanFinding(c.what_to_add)||'—');
          return;
        }
        addText(row, 'td', c.what_they_have || ''); addText(row, 'td', c.the_gap || ''); addText(row, 'td', c.what_to_add || '');
      });
      const scroll = document.createElement('div');
      scroll.className = 'readable-table';
      scroll.tabIndex = 0;
      scroll.setAttribute('role', 'region');
      scroll.setAttribute('aria-label', t.competitors);
      scroll.append(table);
      box.append(scroll);
    }
    const ai = b.ai_systems_analysis && typeof b.ai_systems_analysis === 'object' ? b.ai_systems_analysis : null;
    // The Google AI Overview gap: a list of cited sources from the generator ({source, what_they_do_well, our_gap, what_to_do}),
    // or plain text in older briefs.
    const gapLine = g => typeof g === 'string' ? g.trim() : g && typeof g === 'object'
      ? [g.source ? g.source + ': ' + (g.what_they_do_well || '') : str(g.what_they_do_well), g.our_gap ? t.ourGap + ': ' + g.our_gap : '', g.what_to_do ? t.toDo + ': ' + g.what_to_do : '']
        .map(x => String(x || '').trim()).filter(Boolean).join(' ') : '';
    const aioGap = [...(Array.isArray(b.aio_citation_gap) ? b.aio_citation_gap : [b.aio_citation_gap]).map(gapLine),
      str(typeof b.ai_overview_citation_strategy === 'string' ? b.ai_overview_citation_strategy : '')].filter(Boolean);
    const hostOf = u => { try { return new URL(String(u)).hostname.replace(/^www\./, '').toLowerCase(); } catch { return String(u || '').replace(/^https?:\/\//i, '').replace(/\/.*$/, '').replace(/^www\./, '').toLowerCase(); } };
    const own = result.website ? hostOf(result.website) : '';
    const aiFrom = box.childNodes.length;
    if (ai || aioGap.length) {
      section(t.ai);
      if(review) ourSide();
      const names = { google_aio: 'Google AI Overview / Gemini', chatgpt: 'ChatGPT Search', perplexity: 'Perplexity', claude: 'Claude', copilot: 'Microsoft Copilot' };
      // Why a pasted answer was not used (owner 2026-12-13): the research keeps the reason per system.
      const observed = Object.fromEntries(arr(b.prewrite_ai_answer_research?.observations).map(o => [o && o.engine === 'google' ? 'google_aio' : o && o.engine, o]));
      // A new page cannot be cited yet (owner 2026-12-13: "het kan niet, is een nieuwe page"); research only has no own site.
      const newPage = !/^(EXPAND|OPTIMI[SZ]E)_EXISTING_PAGE$/.test(String(b.content_decision?.recommended_treatment || '').toUpperCase());
      for (const key of Object.keys(names)) {
        const x = ai && ai[key];
        const extra = key === 'google_aio' ? aioGap : [];
        const o = observed[key];
        const notUsed = !(x && x.checked) && o && o.validation_status === 'invalid' && o.error_reason;
        if (!x && !extra.length && !notUsed) continue;
        const checked = !!(x && x.checked);
        addText(box, 'h4', names[key] + (checked || extra.length ? '' : ' · ' + (notUsed ? t.aiNotUsed : t.notChecked)));
        if (notUsed) addText(box, 'p', t.aiNotUsed + ': ' + ((t.aiReasons || {})[o.error_reason] || o.error_message || o.error_reason));
        if (checked) {
          if (str(x.answer_summary)) addText(box, 'p', x.answer_summary.replace(/!?\[[^\]]*\]\(https?:\/\/images\.openai\.com\/[^)]*(?:\)|$)/gi,''));
          if(review){
            const signals=arr(review.systems?.[key]);
            if(review.own) pairs([[tr('In the current headings and the AI answer','In de huidige koppen én het AI-antwoord','En los encabezados actuales y en la respuesta de IA'),namesOf(signals.filter(k=>arr(review.current).includes(k)))]]);
            pairs([[tr('Also in our draft','Ook in ons concept','También en el borrador'),namesOf(signals.filter(k=>arr(review.draft).includes(k)))],
              [tr('Check coverage in our draft','Controleer in ons concept','Revisar en nuestro borrador'),namesOf(signals.filter(k=>!arr(review.draft).includes(k)))]]);
          }
          const recommends = arr(x.recommended_companies).map(textOf).join(', ');
          if (recommends) addText(box, 'p', t.recommends + ': ' + recommends);
          // Cited means the own domain among the cited domains or pages; a competitor page is not your site.
          const cited = !!own && [...arr(x.domain_citations), ...arr(x.exact_page_citations)].some(d => hostOf(d) === own);
          if (own && !newPage) addText(box, 'p', t.ownCited + ': ' + (cited ? t.yes : t.no));
          else if (own && newPage) addText(box, 'p', cited ? t.citedOther : t.newPageCite);
          const sources = arr(x.citation_sources).filter(s=>hostOf(s.exact_url)!=="images.openai.com").map(s => [s.source_name, s.exact_url].filter(Boolean).join(' · ')).filter(Boolean);
          if (sources.length) { addText(box, 'p', t.sources + ':'); list(sources); }
        }
        const needs = [...(checked ? arr(x.citation_needs).map(textOf) : []), ...extra].filter(Boolean);
        // One list per system, headed with its name ("To be cited by Claude, the page needs:").
        if (needs.length) { addText(box, 'p', t.citedBy ? t.citedBy.replace('§', names[key].split(' /')[0]) : t.aiGap + ':').className = 'label'; list(needs); }
      }
    }
    // Free Growth puts the AI citation gaps first, right after the decision (owner 2026-12-16: "met nadruk op ai en citation gaps").
    foldResearch(competitors.length === 1 ? aiFrom : comparisonsStart);
    if (result.growth) { const moved = Array.from(box.childNodes).slice(aiFrom); aiAnchor.after(...moved); }
    aiAnchor.remove();
    const links = arr(b.internal_link_targets).filter(x => x && x.link_to);
    if (links.length) { section(t.links); list(links.map(x => (x.anchor_text ? x.anchor_text + ' → ' : '') + x.link_to + (str(x.why || x.reason) ? ' (' + str(x.why || x.reason) + ')' : ''))); }
    const external = arr(b.external_link_targets).filter(x => x && (x.exact_url || x.url));
    if (external.length) { section(t.external); list(external.map(x => [x.anchor_text || x.source_name || x.page_title || '', x.exact_url || x.url, x.supports_claim || x.supports || ''].filter(Boolean).join(' · '))); }
    const e = b.entity_strategy || {};
    if (arr(e.primary).length || arr(e.secondary).length || arr(e.relationships).length) {
      section(t.entities);
      pairs([[t.core, arr(e.primary).map(textOf).join(', ')], [t.secondary, arr(e.secondary).map(textOf).join(', ')], [t.supporting, arr(e.supporting).map(textOf).join(', ')]]);
      const rels = arr(e.relationships).filter(r => r && r.subject && r.object);
      if (rels.length) { addText(box, 'h4', t.relations); list(rels.map(r => r.subject + ' → ' + (r.relation || '') + ' → ' + r.object)); }
    }
    const paa = arr(b.paa_questions).filter(x => x && x.q);
    const ideas = [...new Set([...arr(b.faq_questions).map(textOf), ...arr(a.secondary_questions).map(textOf)].filter(q => q && !arr(b.ai_quality_check?.optional_questions).includes(q) && !paa.some(p => p.q === q)))];
    if (paa.length || ideas.length) {
      section(t.questions);
      paa.forEach(x => {
        addText(box, 'h4', x.q);
        if (!str(x.a)) return;
        addText(box, 'p', x.a);
        for (const evidence of arr(b.paa_source_review).filter(item => item?.question === x.q).slice(0,2)) {
          if (!evidence.excerpt || !/^https:[/][/]/i.test(evidence.url)) continue;
          addText(box,'p',tr('Source for review','Bron ter controle','Fuente para revisar') + ' — ' + evidence.url).className='url';
          addText(box,'p',evidence.excerpt).className='note';
        }
      });
      if (ideas.length) { addText(box, 'h4', t.faqIdeas); list(ideas); }
    }
    const optional = arr(b.ai_quality_check?.optional_questions);
    if (optional.length) {
      section(tr('Optional questions outside the main topic','Optionele vragen buiten het hoofdonderwerp','Preguntas opcionales fuera del tema principal'));
      list(optional);
      addText(box,'p',tr('No supported recommendation was found. These questions can be left out.',
        'Er is geen onderbouwde aanbeveling gevonden. Je kunt deze vragen weglaten.',
        'No se encontró una recomendación fundamentada. Puedes omitir estas preguntas.')).className='note';
    }
    const evidenceStart=box.childNodes.length;
    const ev = b.evidence || {};
    const leads = arr(b.ai_source_leads).filter(s=>hostOf(s.url||s)!=="images.openai.com").map(x => typeof x === 'string' ? x : x && x.url).filter(u => /^https:[/][/]/i.test(String(u || '')));
    if (arr(ev.trust_signals).length || str(ev.experience_to_include) || leads.length) {
      section(t.eeat);
      if (arr(ev.trust_signals).length) { addText(box, 'h4', t.trust); list(arr(ev.trust_signals).map(textOf)); }
      if (str(ev.experience_to_include)) { addText(box, 'h4', t.experience); addText(box, 'p', ev.experience_to_include); }
      if (leads.length) { addText(box, 'h4', t.leads); list([...new Set(leads)]); }
    }
    const bal = b.balance || {};
    const comparisons = arr(bal.comparisons).filter(c => c && (c.a || c.b));
    if (arr(bal.limitations).length || arr(bal.who_should_not_use_it).length || comparisons.length) {
      section(t.balance);
      if (arr(bal.limitations).length) { addText(box, 'h4', t.limits); list(arr(bal.limitations).map(textOf)); }
      if (arr(bal.who_should_not_use_it).length) { addText(box, 'h4', t.notFor); list(arr(bal.who_should_not_use_it).map(textOf)); }
      if (comparisons.length) { addText(box, 'h4', t.compare); list(comparisons.map(c => (c.a || '') + ' vs ' + (c.b || '') + (c.why_it_matters ? ': ' + c.why_it_matters : ''))); }
    }
    const uses = arr(b.use_cases).filter(u => u && (u.audience || u.scenario));
    if (uses.length) { section(t.useCases); list(uses.map(u => [u.audience, u.scenario].filter(Boolean).join(': ') + (u.benefit ? ' → ' + u.benefit : ''))); }
    // What the page adds that the AI answers do not say, and where each point comes from.
    const aiNames = { google_aio: 'Google AI Overview / Gemini', chatgpt: 'ChatGPT', perplexity: 'Perplexity', claude: 'Claude', copilot: 'Copilot' };
    const gain = arr(b.information_gain).filter(x => x && str(x.point));
    if (gain.length && t.gain) {
      section(t.gain);
      list(gain.map(x => {
        const basis = String(x.basis || ''), single = basis.startsWith('single_ai:') ? aiNames[basis.slice(10)] || basis.slice(10) : '';
        const from = basis === 'owner_practice' ? t.gainOwner : single ? t.gainSingle.replace('§', single) : t.gainNone;
        return x.point + ' (' + from + (str(x.use_in) ? ' · ' + t.gainUnder + ': ' + x.use_in : '') + ')';
      }));
    }
    foldResearch(evidenceStart);
    // Which AI cites which site; without a website: is one of these yours?
    const overlap = arr(b.citation_overlap).filter(e => e && e.domain && e.domain!=="images.openai.com" && arr(e.system_names).length);
    if (overlap.length && t.overlap) {
      section(t.overlap);
      list(overlap.map(e => e.domain + ' · ' + e.system_names.join(', ')));
      addText(box, 'p', t.overlapNote).className = 'note';
      if (str(b.brief_review?.own_page_question)) addText(box, 'p', b.brief_review.own_page_question).className = 'note';
    }
    // Numbers that were found on a source page, with that page.
    const checked = [...arr(b.measurement_facts).map(x => x && [x.measurement, x.source_url]), ...arr(b.price_facts).map(x => x && [x.amount, x.source_url])].filter(x => x && x[0] && x[1]);
    if (checked.length && t.checkedNumbers) { section(t.checkedNumbers); list(checked.map(([v, u]) => v + ' — ' + t.foundOn + ' ' + u)); }
    const c = b.conclusion || {};
    if (str(c.recap) || str(c.outlook) || str(c.recommendation)) { section(t.conclusion); pairs([[t.recap, str(c.recap)], [t.outlook, str(c.outlook)], [t.recommendation, str(c.recommendation)]]); }
    // A named quality warning (owner 2026-11-28): fewer than 2 official sources no longer fails the brief, but is said here.
    const warnings = arr(b.ai_quality_check?.quality_warnings).includes('official_sources') && t.noOfficial ? [t.noOfficial] : [];
    const verify = [...warnings, ...arr(b.fact_safety?.verify_first).map(textOf)];
    if (verify.length) { section(t.verify); list(verify); }
    const plan = arr(b.action_plan).map(x => x && x.action).filter(Boolean);
    if (plan.length) { section(t.plan); list(plan, true); }
  }
  // The waiting page: the real research step from the server, with a moving bar so the visitor sees it works.
  // Research without a website shows only its own steps (owner 2026-12-10: "Reading your website / Checking facts, links
  // and quality" must not be shown): Google, the ranking pages and writing, numbered 1 to 3. Server step 2..4 → 1..3.
  function qualityNotices(result, np, language) {
    const tr = (en,nl,es) => ({nl,es})[String(language).slice(0,2)] || en;
    const b = result.brief || {}, research = b.evidence_research || {};
    const messages = new Set(), missing = result.not_passed.missing || [];
    for (const code of missing) {
      const label = np.names?.[code] || np.other;
      if (code === 'list_section' && b.list_section?.checked?.missing?.length) {
        messages.add(tr('Unverified points', 'Nog niet bevestigde punten', 'Puntos sin verificar') + ' — ' + b.list_section.checked.missing.join(', ')
          + tr(' (marked light red in the table of AI points)', ' (lichtrood gemarkeerd in de tabel met AI-punten)', ' (marcados en rojo claro en la tabla de puntos de IA)'));
        continue;
      }
      if (code === 'evidence_quality' && missing.includes('evidence_research')) continue;
      if (code === 'evidence_research' || code === 'evidence_quality') {
        const details = [];
        if (research.extraction?.ok === false) details.push(tr('Source analysis incomplete','Bronanalyse onvolledig','Análisis de fuentes incompleto'));
        for (const [key,name] of [['statistics',tr('Statistics','Statistieken','Estadísticas')],['expert_quotes',tr('Expert sources','Expertbronnen','Fuentes expertas')]]) {
          const data = research[key], n = research.remaining?.[key];
          if (!data) continue;
          if (data.searched === false || ['search_failed','not_searched'].includes(data.status)) {
            details.push(name + tr(' — search incomplete',' — zoekopdracht onvolledig',' — búsqueda incompleta'));
          } else if (n > 0) {
            const count = data.source_pages_checked;
            const blocked = Array.isArray(data.not_accessible) ? data.not_accessible.length : 0;
            details.push(name + tr(' — pages checked: '+count+', more needed: '+n,' — gecontroleerde pagina’s: '+count+', nog nodig: '+n,' — páginas revisadas: '+count+', se necesitan '+n+' más')
              + (blocked ? tr(' (not accessible, not counted: '+blocked+')',' (niet toegankelijk, niet meegeteld: '+blocked+')',' (no accesibles, no contadas: '+blocked+')') : ''));
          } else if (['source_verification_failed','verification_incomplete'].includes(data.status)) {
            details.push(name + tr(' — verification incomplete',' — controle onvolledig',' — verificación incompleta'));
          }
        }
        if (details.length) { messages.add(details.join(' · ')); continue; }
      }
      const questions = b.ai_quality_check?.unanswered_questions;
      if (code === 'paa_answers' && Array.isArray(questions) && questions.length) {
        for (const question of questions) messages.add(tr('Unanswered','Onbeantwoord','Sin respuesta') + ' — ' + question);
      } else messages.add(label);
    }
    return [...messages];
  }

  function plan(result) {
    const all = window.prewriteSteps || [];
    // The Google step names the AI systems that are really checked, and only when there are any (owner 2026-12-11).
    const names = { google_aio: 'Google AI', chatgpt: 'ChatGPT', perplexity: 'Perplexity', claude: 'Claude', copilot: 'Copilot' };
    const ai = (Array.isArray(result && result.progress && result.progress.ai) ? result.progress.ai : []).filter(x => names[x]).map(x => names[x]);
    const label = n => (n === 2 && ai.length && all[7] ? all[7].replace('§', ai.join(', ')) : all[n - 1]) || '';
    if (!(result && result.research_only)) return { shown: [1, 2, 3, 4, 5], of: all[5] || '§', at: step => step, label };
    return { shown: [2, 3, 4], of: String(all[5] || '§').replace(/5\s*$/, '3'), at: step => Math.min(3, Math.max(1, step - 1)), label };
  }
  function showProgress(progress, result) {
    const box = element('progress');
    if (!box) return;
    const steps = window.prewriteSteps || [];
    const p = plan(result);
    const step = Math.min(5, Math.max(1, Number(progress && progress.step) || 1));
    const at = p.at(step);
    box.hidden = false;
    element('progress-step').textContent = p.of.replace('§', at) + ' · ' + p.label(p.shown[at - 1]);
    Array.from(element('progress-list').children).forEach((item, index) => {
      const shown = p.shown.indexOf(index + 1);
      item.hidden = shown < 0;
      if (shown >= 0 && item.textContent !== p.label(index + 1)) item.textContent = p.label(index + 1);
      item.className = shown < 0 ? '' : shown + 1 < at ? 'done' : shown + 1 === at ? 'now' : '';
    });
    element('progress-bar').style.width = Math.round(((at - 1) + 0.5) / p.shown.length * 100) + '%';
    const seconds = Number(progress && progress.elapsed_seconds);
    if (Number.isFinite(seconds)) element('progress-time').textContent = (steps[6] || '') + ' ' + Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
  }
  // Why the research stopped, in plain words, with a link that starts again with the same site and topic (owner 2026-12-10).
  function showFailure(result) {
    const f = window.prewriteFailures || {};
    const failure = result.failure || {};
    const reason = String(failure.reason || 'UNKNOWN');
    let website = result.website || '';
    let why;
    if (failure.stage === 'website' && (/^HTTP_(401|403|406|429)$/.test(reason) || reason === 'BOT_CHECK')) why = f.blocked;
    else if (failure.stage === 'website' && /^HTTP_(404|410)$/.test(reason)) why = f.notFound;
    else if (failure.stage === 'website' && reason === 'OTHER_DOMAIN' && failure.redirected_to) {
      why = (f.otherDomain || '').replace('§', failure.redirected_to);
      website = 'https://' + failure.redirected_to + '/';
    } else if (failure.stage === 'website') why = f.unreachable;
    else if (reason === 'NO_GOOGLE_RESULTS') why = f.noResults;
    else if (reason === 'GOOGLE_UNAVAILABLE') why = f.googleUnavailable;
    else if (reason === 'UNVERIFIED_EXISTING_PAGE') why = f.unverifiedTarget;
    else {
      const p = plan(result), at = p.at(Number(failure.step) || 1);
      why = (f.step || '').replace('§', at + ' (' + p.label(p.shown[at - 1]) + ')');
    }
    status.textContent = labels[7] + ' ' + (why || '') + ' (' + reason + ') ';
    if (result.owner_view) return;
    const retry = document.createElement('a');
    retry.id = 'retry';
    retry.className = 'button-link';
    retry.href = root + '?' + new URLSearchParams({ lang, website, keyword: result.keyword || '', again: '1' }).toString();
    retry.textContent = f.retry || 'Start again';
    status.append(retry);
  }
  function wireCopyBrief() {
    const copyBrief = element('copy-brief');
    if (copyBrief && !copyBrief.__wired) {
      copyBrief.__wired = true;
      copyBrief.addEventListener('click', async () => {
        const note = element('copy-brief-status');
        try { await navigator.clipboard.writeText(element('editor').value); note.textContent = (window.prewriteWorkflow || {}).copied || 'Copied.'; }
        catch { element('editor').focus(); element('editor').select(); }
        copyBrief.classList.remove('done'); void copyBrief.offsetWidth; copyBrief.classList.add('done');
      });
    }
  }
  function ownerEditor(result,card) {
    const edit = result.owner_edit;
    const t = (en,nl,es)=>({nl,es})[lang]||en;
    if (!edit) {
      addText(card,'p',t('This version is locked.','Deze versie is vergrendeld.','Esta versión está bloqueada.'));
      return;
    }
    document.body.classList.add('owner-can-edit');
    const panel=addText(card,'details','');
    panel.id='owner-edit';
    panel.open=new URLSearchParams(location.search).get('edit')==='1';
    const toggle=addText(panel,'summary',t('Edit brief','Brief bewerken','Editar informe'));
    toggle.className='button-link';
    const form=addText(panel,'form','');
    addText(form,'p',t('Save changes to this brief for everyone with its link. The original quality check stays in place.',
      'Je wijzigingen zijn zichtbaar voor iedereen met de link. De oorspronkelijke kwaliteitscontrole blijft staan.',
      'Los cambios se verán en el enlace del informe. Se conserva la evaluación original.')).className='note';
    const labels={
      seo_title:t('SEO title','SEO-titel','Título SEO'),meta_description:t('Meta description','Metabeschrijving','Metadescripción'),
      h1:'H1',h2:'H2',purpose:t('Section purpose','Doel van dit onderdeel','Objetivo de la sección'),
      opening_passage:t('Opening answer','Openingsantwoord','Respuesta inicial'),ai_answer:t('Short answer','Kort antwoord','Respuesta breve')
    };
    const correction=addText(form,'a',t('Change topic, intent or AI input in a new version','Onderwerp, zoekintentie of AI-invoer aanpassen in een nieuwe versie','Cambiar tema, intención o datos de IA en una nueva versión'));
    correction.href='#intent-adjust';
    const inputs=edit.fields.map(f=>{
      const label=addText(form,'label',f.question || (labels[f.key]||labels[f.group])+(f.index===null?'':' '+(f.index+1)));
      const input=addText(label,f.limit>350?'textarea':'input','');
      input.name=f.name;
      input.value=f.value;
      input.maxLength=f.limit;
      input.rows=f.limit>1000?4:2;
      return input;
    });
    const save=addText(form,'button',t('Save changes','Wijzigingen opslaan','Guardar cambios'));
    save.type='submit';
    const cancel=addText(form,'button',t('Cancel','Annuleren','Cancelar'));
    cancel.type='button';
    const note=addText(form,'p','');
    note.setAttribute('role','status');
    save.disabled=true;
    const changes=()=>Object.fromEntries(inputs.filter((el,i)=>el.value!==edit.fields[i].value).map(el=>[el.name,el.value]));
    form.oninput=()=>{save.disabled=!Object.keys(changes()).length;note.textContent='';};
    cancel.onclick=()=>{
      inputs.forEach((el,i)=>{el.value=edit.fields[i].value;});
      form.oninput();panel.open=false;toggle.focus();
    };
    form.onsubmit=async event=>{
      event.preventDefault();
      const updates=changes();
      if(!Object.keys(updates).length)return;
      busy(save,true);cancel.disabled=true;
      inputs.forEach(el=>{el.readOnly=true;});
      try {
        const response=await fetch(api+'/owner/briefs/'+ownerId+'/edit',{
          method:'POST',headers:{'Content-Type':'application/json','X-Owner-Edit':'1'},
          body:JSON.stringify({version:edit.version,changes:updates})
        });
        if(response.ok && (await response.json()).success){
          const url=new URL(location.href);
          url.searchParams.delete('edit');
          url.searchParams.set('saved','1');
          location.replace(url.href);
          return;
        }
        note.textContent=response.status===409?t('This version changed. Copy your edits before reloading.','De versie is gewijzigd. Kopieer je tekst voor je herlaadt.','La versión cambió. Copia tus cambios antes de recargar.'):
          response.status===400?t('Use plain text without links. Changed fields cannot be empty.','Gebruik platte tekst zonder links. Gewijzigde velden mogen niet leeg zijn.','Usa texto sin enlaces. No dejes campos modificados vacíos.'):
          t('Save failed. Check your owner login.','Opslaan mislukt. Controleer je eigenaarslogin.','Error al guardar. Comprueba tu sesión.');
      }catch{note.textContent=t('Save failed. Try again.','Opslaan mislukt. Probeer opnieuw.','No se guardó. Inténtalo de nuevo.');}
      busy(save,false);cancel.disabled=false;
      inputs.forEach(el=>{el.readOnly=false;});
    };
    const url=new URL(location.href);
    if(url.searchParams.has('saved')){
      addText(card,'p',t('Changes saved.','Wijzigingen opgeslagen.','Cambios guardados.')).setAttribute('role','status');
      url.searchParams.delete('saved');history.replaceState(null,'',url.href);
    }
  }

  async function render() {
    const result = await call('/result');
    // The report speaks the language of the brief (owner 2026-12-13: a Dutch brief opened with ?lang=en showed
    // "Search intent: Commercial: compare options before buying"), unless the reader picked a language himself.
    const chosen = new URLSearchParams(location.search).get('rl') === '1';
    const briefLang = String(result.language || '');
    if (/^(en|nl|es)$/.test(briefLang) && briefLang !== lang && !chosen) {
      const next = new URL(location.href); next.searchParams.set('lang', briefLang);
      location.replace(next.pathname + next.search + location.hash);
      return;
    }
    if (result.owner_view) document.body.classList.add('owner-view');
    // A share link only reads (owner 2026-12-20): no approve, publish, correct or reopen.
    if (result.shared_view) document.body.classList.add('shared-view');
    // Share link (owner 2026-12-20: "als ik de link doorstuur moet het verschijnen"): an owner link needs the owner session.
    if (result.owner_view && ownerId && !element('share-link')) {
      const row = element('copy-brief') && element('copy-brief').parentElement;
      if (row) {
        const b = document.createElement('button'); b.type = 'button'; b.id = 'share-link'; b.textContent = 'Share link';
        b.addEventListener('click', async () => {
          b.disabled = true;
          try {
            const r = await fetch(api+'/owner/briefs/'+ownerId+'/share', { method: 'POST', credentials: 'same-origin', headers: { 'X-Owner-Edit': '1' } });
            if (!r.ok) throw Error('share');
            const url = location.origin + (await r.json()).url;
            try { await navigator.clipboard.writeText(url); b.textContent = '✓ Link copied'; }
            catch { window.prompt('Share link (anyone with it can read this brief):', url); }
          } catch { b.textContent = 'Sign in again on /owner'; }
          finally { b.disabled = false; }
        });
        row.insertBefore(b, element('copy-brief-status'));
      }
    }
    const privateLink = element('private-report-url');
    privateLink.href = location.href;
    privateLink.textContent = privateLink.href;
    element('private-report-link').hidden = false;
    if (result.status === 'generating') {
      status.textContent = labels[6];
      showProgress(result.progress, result);
      setTimeout(() => render().catch(reportError), 2500);
      return;
    }
    if (element('progress')) element('progress').hidden = true;
    // The research is done: "Research in progress…" no longer applies (owner 2026-12-18).
    if (status.textContent === labels[6]) status.textContent = '';
    if (!result.target) {
      if (result.failure) { showFailure(result); return; }
      if (Object.keys(result.brief || {}).length) {
        element('research').textContent = JSON.stringify(result.brief, null, 2);
        element('history').hidden = false;
      }
      throw Error('Brief unavailable');
    }
    element('decision').hidden = false;
    const card = element('decision');
    card.replaceChildren();
    addText(card, 'h2', result.target.mode + ' · ' + result.target.url);
    if (result.editorial_note) addText(card, 'p', 'Eindcontrole (alleen eigenaar) · ' + result.editorial_note);
    if(result.owner_view)ownerEditor(result,card);
    if (['EXPAND','OPTIMIZE'].includes(result.target.mode) && ['open','approved'].includes(result.status) && !result.not_passed) {
      const sourceKey = key;
      // The WordPress preview lives in WP Connect (owner 2026-12-03); the owner gets one link that takes this brief along.
      ownerEngines.then(info => {
        if (!info?.owner || key !== sourceKey) return;
        const existing = element('wp-connect-open');
        if (existing) { existing.querySelector('a').href = '/wp-connect#metadata&brief=' + encodeURIComponent(sourceKey); return; }
        // Below the decision card, so the card's own links stay as they were.
        const p = document.createElement('p'); p.className = 'wp-connect-open'; p.id = 'wp-connect-open';
        const a = document.createElement('a'); a.href = '/wp-connect#metadata&brief=' + encodeURIComponent(sourceKey); a.textContent = 'Open in WP Connect →';
        p.append(a); card.after(p);
      });
    }
    const reason = result.brief.content_decision?.reason;
    if (reason) addText(card, 'p', reason);
    // An existing page goes to Free Growth (owner 2026-12-20: "expand is voor growth … waarom in free pre write uitschrijven
    // wat anders is en niet compleet?"): only the decision, why, and one clear button. No research, no not-passed list.
    const toGrowth = !!result.growth_url && !result.growth;
    if (toGrowth) {
      const why = { en: 'This page already exists. Improve it in Free Growth: there you get the full writing brief next to what is on your page now — the direct answer, the AI points with their sources and the checked list section.',
        nl: 'Deze pagina bestaat al. Verbeter hem in Free Growth: daar krijg je de volledige schrijfbrief naast wat nu op je pagina staat — het directe antwoord, de AI-punten met bronnen en de gecontroleerde lijst.',
        es: 'Esta página ya existe. Mejórala en Free Growth: allí tienes el brief completo junto a lo que hay ahora en tu página — la respuesta directa, los puntos de IA con sus fuentes y la lista comprobada.' };
      addText(card, 'p', why[result.language] || why[lang] || why.en).className = 'growth-why';
      const go = addText(card, 'a', labels[8]); go.className = 'button-link growth-go'; go.href = result.growth_url + '#prewrite=' + key;
    }
    // Made, but not passed: say so and why, in plain words, above the brief (owner 2026-11-28).
    const notPassedBox = element('not-passed'), np = window.prewriteNotPassed;
    if (notPassedBox) {
      notPassedBox.replaceChildren();
      notPassedBox.hidden = toGrowth || !(result.not_passed && np);
      if (!toGrowth && result.not_passed && np) {
        addText(notPassedBox, 'strong', np.title);
        const names = qualityNotices(result, np, result.language || lang);
        if (names.length) { addText(notPassedBox, 'p', np.missing + ':'); const ul = document.createElement('ul'); names.forEach(n => addText(ul, 'li', n)); notPassedBox.append(ul); }
        addText(notPassedBox, 'p', np.next);
      }
    }
    // Why links are or are not in the brief (owner 2026-11-28): never a silent empty list.
    for (const side of toGrowth ? [] : ['internal', 'external']) {
      const research = result.brief.link_research?.[side];
      if (research?.reason && research.state !== 'ok') addText(card, 'p', research.reason);
    }
        const pricing = result.brief.missing_information;
    if (!toGrowth && pricing?.state === 'needs_input') addText(card, 'p', window.prewritePricingHelp);
    const adjust = element('intent-adjust');
    // An existing page: everything, the AI answers too, goes to Free Growth (owner 2026-12-20); no correction form here.
    adjust.hidden = result.status === 'published' || toGrowth;
    if (!adjust.__updatePrompt) { adjust.__draft = remember(adjust, 'cs-free-prewrite:adjust:' + (key || 'owner:'+ownerId)); wirePrompt(adjust, () => result.keyword || '', () => result.region || '', () => result.language || ''); wireFetch(adjust, () => result.keyword || '', () => result.region || '', () => result.language || ''); }
    const seedField = adjust.elements['refined-seed'];
    if (!seedField.value) seedField.value = result.keyword || '';
    const seedResearch = result.brief.seed_research;
    const seedText = window.prewriteSeeds;
    const original = element('seed-original');
    original.hidden = !seedResearch?.original_seed || seedResearch.original_seed === result.keyword;
    if (!original.hidden) original.textContent = seedText.original + ': ' + seedResearch.original_seed;
    const suggestions = element('seed-suggestions');
    suggestions.replaceChildren();
    suggestions.hidden = !seedResearch?.suggestions?.length;
    if (!suggestions.hidden) {
      addText(suggestions, 'p', seedText.suggested);
      for (const item of seedResearch.suggestions) {
        const option = addText(suggestions, 'button', item.query);
        option.type = 'button';
        option.onclick = () => { seedField.value = item.query; seedField.dispatchEvent(new Event('input', { bubbles: true })); };
      }
      const keep = addText(suggestions, 'button', seedText.keep);
      keep.type = 'button';
      keep.onclick = () => { seedField.value = result.keyword; seedField.dispatchEvent(new Event('input', { bubbles: true })); };
    }
    adjust.elements.intent.value = result.brief.search_intent?.user_override || '';
    // A correction starts from the AI answers of this brief (owner 2026-11-28: "weer handmatig plakken is niet slim").
    // Only empty fields are filled, so a draft the visitor already changed is kept; every answer can still be replaced.
    const saved = result.brief.ai_system_evidence || {};
    const fill = (name, value) => { const el = adjust.elements[name]; if (el && !el.value && typeof value === 'string' && value.trim()) el.value = value; };
    for (const engine of ['google_aio', 'chatgpt', 'perplexity', 'claude', 'copilot']) if (saved[engine]?.checked) fill('ai-' + engine, saved[engine].text);
    fill('google-source', saved.google_aio?.google_source);
    fill('expert-practice', result.brief.expert_input?.practice);
    fill('expert-mistakes', result.brief.expert_input?.mistakes);
    fill('ai-question', result.brief.customer_question?.text || result.brief.prewrite_ai_answer_research?.ai_question?.text);
    // The intent the brief uses now, whether it follows Google or the owner, and the evidence for it.
    const current = element('intent-current'), it = window.prewriteIntentTexts, si = result.brief.search_intent;
    if (current && it && si && si.primary) {
      const name = value => (it.labels && it.labels[value]) || value;
      const parts = [it.now + ': ' + name(si.primary) + ' (' + (si.user_override || si.overridden ? it.owner : it.auto) + ')'];
      const also = (si.secondary_intents || []).filter(value => value && value !== si.primary);
      if (also.length) parts.push(it.also + ': ' + also.map(name).join(', '));
      if ((si.evidence || []).length) parts.push(it.why + ': ' + si.evidence.join('; '));
      current.textContent = parts.join(' · ');
    }
    const delta = result.brief.research_changes;
    if(delta && !element('research-delta')){
      const labels = ({nl:['Nieuwe concurrenten','Verdwenen concurrenten'],es:['Competidores nuevos','Competidores anteriores']})[document.documentElement.lang.slice(0,2)] || ['New competitors','Removed competitors'];
      const box = document.createElement('details');
      box.id='research-delta';
      addText(box,'summary',labels[0]+' ('+delta.added.length+') · '+labels[1]+' ('+delta.removed.length+')');
      for(const url of delta.added)addText(box,'p','+ '+url);
      for(const url of delta.removed)addText(box,'p','− '+url);
      adjust.before(box);
    }
    const repair = element('repair-pricing');
    const rewrite = element('rewrite-saved');
    const refresh = adjust.querySelector('button[type=submit]');
    if (rewrite) {
      rewrite.hidden = !result.can_rewrite;
      if(result.can_rewrite)refresh.textContent = ({nl:'Onderzoek vernieuwen',es:'Actualizar investigación',en:'Refresh research'})[document.documentElement.lang.slice(0,2)] || 'Refresh research';
      adjust.oninput = event => { if(event.target.id!=='revision-email')rewrite.hidden = true; };
    }
    seedField.oninput = () => {
      const changed = seedField.value.trim() !== result.keyword;
      element('same-seed-adjustments').disabled = changed;
      repair.hidden = changed || pricing?.state !== 'needs_input' || result.status !== 'open' || !!result.research_only;
    };
    seedField.oninput();
    repair.onclick = async () => {
      const source = adjust.elements['pricing-source'];
      if (!source.value || !source.reportValidity()) { source.focus(); return; }
      busy(repair, true);
      const revisionKey = newKey();
      try {
        await call('/repair-pricing', { pricingSource: source.value, revisionKey });
        openRevision(revisionKey);
      } catch {
        reportError();
        busy(repair, false);
      }
    };
    adjust.onsubmit = async event => {
      event.preventDefault();
      const reuseResearch = !!rewrite && !rewrite.hidden && event.submitter === rewrite;
      if (!reuseResearch) { if (googleSourceMissing(adjust)) return; }
      // Unnamed so the draft saved by remember() never stores the address.
      const revisionEmail = element('revision-email');
      const previousKey = key;
      key = newKey();
      busy(refresh,true); busy(rewrite,true);
      try {
        await call('', { reuseResearch, ...(revisionEmail && !revisionEmail.disabled ? {email: revisionEmail.value.trim()} : {}), website: result.website, keyword: seedField.value.trim(), region: result.region, language: result.language, searchLanguage: result.language,
          intentOverride: adjust.elements.intent.value, pricingSource: adjust.elements['pricing-source'].value, manualAiEvidence: evidence(new FormData(adjust)), expertInput: expert(new FormData(adjust)),
          // A correction keeps the page address of the brief it corrects.
          slug: result.target && result.target.mode === 'RESEARCH' ? result.target.url
            : result.target && result.target.mode === 'CREATE' ? (() => { try { return new URL(result.target.url).pathname; } catch { return ''; } })() : '',
          // A correction of this brief, not a new one: it does not use the weekly free brief.
          ...(result.owner_view ? {ownerRevisionId:ownerId} : {revisionOf: previousKey}) });
        if (adjust.__draft) adjust.__draft.clear();
        openRevision(key);
      } catch (error) {
        key = previousKey;
        if (error.code === 'EMAIL' && revisionEmail) {
          element('revision-limit').hidden = false;
          revisionEmail.disabled = false;
          revisionEmail.focus();
        }
        if (error.limit) status.textContent = error.message; else reportError();
        busy(refresh,false); busy(rewrite,false);
      }
    };
    // An existing page: the research and its history go to Free Growth, not shown here (owner 2026-12-20).
    element('research').textContent = toGrowth ? '' : JSON.stringify(result.brief, null, 2);
    element('history').hidden = toGrowth;
    // Research only (no website, owner 2026-12-10): the brief to read, copy and download; no approval or publication steps.
    if (result.research_only || (result.owner_view && !result.growth_url)) {
      // Once: the decision card already says it when the decision's reason is the same note (live brief 2026-12-20).
      const said = String(result.brief?.content_decision?.reason || '').trim().slice(0, 60);
      if (result.research_note && !(said && result.research_note.startsWith(said))) addText(card, 'p', result.research_note).className = 'note';
      element('implementation').hidden = true;
      element('handoff').hidden = false;
      renderReadable(result.editor_brief || {}, result);
      // The writer brief first, readable; the instructions and data for AI tools after it (owner 2026-12-18).
      const text = (result.writer_text ? result.writer_text + '\n---\n\n' : '') + (result.instructions || '') + '\n\n' + JSON.stringify(result.editor_brief || {}, null, 2) + briefFooter();
      element('editor').value = text;
      wireCopyBrief();
      if (downloadUrl) URL.revokeObjectURL(downloadUrl);
      downloadUrl = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
      element('download').href = downloadUrl;
      return;
    }
    if (result.growth_url) {
      // The button is in the decision card; the research is for Free Growth, not repeated here (owner 2026-12-20).
      element('expand-reading').hidden = true;
      return;
    }
    if (result.growth_handoff_url) {
      const link = addText(card, 'a', labels[8]);
      link.href = result.growth_handoff_url + '#prewrite=' + key;
      link.className = 'button-link';
    }
    const display = await call('/implementation-report');
    renderHistory(display.history);
    const feedback = window.prewriteWorkflow;
    const history = display.history || [];
    const published = history.find(item => item.report?.status === 'published');
    const approved = ['approved', 'published'].includes(result.status);
    const confirmed = result.status === 'published';
    const lastReport = published?.report || history.at(-1)?.report;
    if (!element('report').value.trim() && lastReport) element('report').value = JSON.stringify(lastReport, null, 2);
    workflowStatus('approve', approved ? feedback.approved : feedback.awaitingApproval, approved ? 'success' : 'pending');
    workflowStatus('save', history.length ? feedback.saved : feedback.awaitingReport, history.length ? 'success' : 'pending');
    workflowStatus('publish', confirmed ? feedback.published : pricing?.state === 'needs_input' ? feedback.pricingBlocked : feedback.awaitingPublish, confirmed ? 'success' : 'pending');
    if (published?.live_verification) showVerification(published.live_verification);
    else workflowStatus('verify', confirmed ? feedback.verifyReady : feedback.verifyLocked, 'pending');
    element('implementation').hidden = false;
    element('handoff').hidden = false;
    renderReadable(display.editor_brief || {}, result);
    const editorText = (result.writer_text ? result.writer_text + '\n---\n\n' : '') + result.instructions + '\n\n' + JSON.stringify(display.editor_brief, null, 2) + briefFooter();
    element('editor').value = editorText;
    wireCopyBrief();
    if (downloadUrl) URL.revokeObjectURL(downloadUrl);
    downloadUrl = URL.createObjectURL(new Blob([editorText], { type: 'text/plain;charset=utf-8' }));
    element('download').href = downloadUrl;
    element('verify').disabled = result.status !== 'published';
    element('publish').disabled = result.status !== 'approved' || pricing?.state === 'needs_input';
    element('save').disabled = result.status !== 'approved';
    element('approve').disabled = published?.live_verification?.content_check === true || !!result.not_passed;
  }
  const reportError = () => { status.textContent = labels[7]; };
  function workflowStatus(id, message, kind) {
    const note = element(id + '-status');
    note.textContent = message;
    note.dataset.kind = kind;
    note.hidden = false;
    if (kind !== 'pending') element(id).dataset.complete = String(kind === 'success');
  }
  function showVerification(verification) {
    const matches = verification?.content_check === true;
    workflowStatus('verify', matches ? window.prewriteWorkflow.verified : window.prewriteWorkflow.mismatch, matches ? 'success' : 'error');
  }
  function action(id, path, payload, success, failure) {
    const button = element(id);
    button.addEventListener('click', async () => {
      const feedback = window.prewriteWorkflow;
      busy(button, true);
      workflowStatus(id, id === 'verify' ? feedback.checking : feedback.working, 'pending');
      try {
        const result = await call(path, payload());
        if (!result.success) throw Error(labels[failure]);
        if (id === 'verify') showVerification(result.verification);
        else workflowStatus(id, feedback[success], 'success');
        if (id === 'publish' && result.published_url) {
          workflowStatus('save', feedback.saved, 'success');
          workflowStatus('verify', feedback.verifyReady, 'pending');
          element('verify').disabled = false;
        }
      } catch (error) {
        const message = id === 'verify' && (feedback.verificationErrors[error.code] || (!error.limit && feedback.verificationErrors.LIVE_PROOF_UNAVAILABLE));
        workflowStatus(id, message || (error.limit ? error.message : labels[failure]), 'error');
        busy(button, false);
        return;
      }
      busy(button, false);
      try { await render(); }
      catch { workflowStatus(id, feedback.retry, 'success'); }
    });
  }
  const validationError = message => Object.assign(Error(message), { limit: true });
  const report = publishing => {
    const text = element('report').value.trim();
    const feedback = window.prewriteWorkflow;
    let data;
    try {
      data = JSON.parse(text);
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error();
    } catch { throw validationError(publishing ? feedback.publishReport : feedback.json); }
    if (publishing && data.status !== 'published') throw validationError(feedback.publishReport);
    if (!publishing && data.status === 'published') throw validationError(feedback.useConfirm);
    return { report: text };
  };
  action('approve', '/approve', () => {
    const text = element('copy').value.trim();
    if (text.length < 200 || text.length > 12000) throw validationError(window.prewriteWorkflow.short);
    return { text };
  }, 'approved', 7);
  action('save', '/implementation-report', () => report(false), 'saved', 7);
  action('publish', '/publish', () => report(true), 'published', 7);
  action('verify', '/verify-live', () => ({}), null, 18);
  if (validKey(key) || ownerId) render().catch(reportError);
  else reportError();
})();
