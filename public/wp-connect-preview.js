(() => {
  'use strict';
  // Page language (EN/NL/ES): texts are written in Dutch and translated by wp-connect-i18n.js when it is loaded.
  const L = text => (typeof window.WPConnectT === 'function' ? window.WPConnectT(text) : text);
  const CONFIRM_WORD = ({en:'publish',es:'publicar'})[String(document.documentElement.lang||'').slice(0,2)] || 'publiceer';

  function sessionKey(){
   var preferred=['super_admin_session_token','superAdminToken','super_admin_token','adminToken','admin_token','adminKey','admin_key','lc_admin_key','lcAdminKey','engineAdminKey'];
   function candidate(value){
    if(typeof value!=='string')return '';
    if(/^[a-f0-9]{64}$/i.test(value.trim()))return value.trim();
    try{var data=JSON.parse(value);if(data&&typeof data==='object'){
     for(var prop of ['session_token','sessionToken','token','admin_token','adminToken','key']){
      if(typeof data[prop]==='string'&&/^[a-f0-9]{64}$/i.test(data[prop]))return data[prop];
     }
    }}catch(e){}
    return '';
   }
   for(var storageName of ['localStorage','sessionStorage']){
    try{
     var store=window[storageName];
     for(var name of preferred){var token=candidate(store.getItem(name));if(token)return token;}
     for(var i=0;i<store.length;i++){
      var name=store.key(i);
      if(!/admin|super|session|auth/i.test(name||''))continue;
      var token=candidate(store.getItem(name));if(token)return token;
     }
    }catch(e){}
   }
   return '';
  }

  const rankMathFields = {
    title: {label: L('SEO-titel'), maxLength: 200},
    description: {label: L('SEO-beschrijving'), maxLength: 500},
    focus_keyword: {label: L('Focuskeyword'), maxLength: 200}
  };

  function mount(container, {url, source, token, fields = () => ({}), testDraftId}) {
    const panel = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = testDraftId ? L('WP Connect - test Rank Math') : L('WordPress-voorvertoning voor beheerders');
    panel.append(summary);
    const form = document.createElement('form');
    form.method = 'post';
    function field(name, label, type) {
      const wrapper = document.createElement('label');
      const input = document.createElement('input');
      input.name = name;
      input.type = type;
      input.required = true;
      input.autocomplete = 'off';
      if (type === 'number') {
        input.min = '1';
        input.step = '1';
      }
      wrapper.append(label, input);
      form.append(wrapper);
      return input;
    }
    const profile = field('profile', L('ContentScale-profiel-ID'), 'number');
    const post = field('post', L('WordPress-pagina- of artikel-ID'), 'number');
    let testDraftUrl;
    let testField;
    let testValue;
    if (source.kind === 'free-growth' && new URL(url).origin === 'https://nl.contentscale.site') {
      testDraftUrl = field('test-draft', testDraftId ? L('URL van het NL-testconcept') : L('URL van het ingestelde NL-testconcept (optioneel)'), 'url');
      testDraftUrl.required = Boolean(testDraftId);
      if (testDraftId) {
        post.value = String(testDraftId);
        post.readOnly = true;
        testDraftUrl.value = new URL('/?page_id=' + testDraftId,url).href;
        const fieldLabel = document.createElement('label');
        testField = document.createElement('select');
        testField.name = 'test-field';
        for (const [name, spec] of Object.entries(rankMathFields)) {
          const option = document.createElement('option');
          option.value = name;
          option.textContent = spec.label;
          testField.append(option);
        }
        fieldLabel.append(L('Rank Math-veld'), testField);
        form.append(fieldLabel);
        const note = document.createElement('p');
        note.textContent = L('Kies één veld met een bestaande waarde op het testconcept.');
        form.append(note);
        testValue = field('test-value', L('Nieuwe waarde voor de testpagina'), 'text');
        testValue.maxLength = rankMathFields[testField.value].maxLength;
        testField.addEventListener('change', () => {
          testValue.value = '';
          testValue.maxLength = rankMathFields[testField.value].maxLength;
          review = null;
          showAction();
          output.textContent = '';
        });
      }
    }
    const admin = field('admin', L('Beheerderssessiesleutel'), 'password');
    admin.autocomplete = 'new-password';
    admin.required = !sessionKey();
    admin.parentNode.hidden = !admin.required;
    const submit = document.createElement('button');
    submit.type = 'submit';
    submit.textContent = L('Vergelijk met WordPress');
    const approve = document.createElement('button');
    approve.type = 'submit';
    approve.textContent = L('Keur dit voorstel goed');
    approve.hidden = true;
    const apply = document.createElement('button');
    apply.type = 'submit';
    apply.textContent = L('Voer uit op de testpagina');
    const rollback = document.createElement('button');
    rollback.type = 'submit';
    rollback.textContent = L('Herstel de testpagina');
    const buttons = [submit, approve, apply, rollback];
    let review;
    function showAction(button) {
      for (const candidate of buttons.slice(1)) candidate.hidden = candidate !== button;
    }
    showAction();
    const output = document.createElement('pre');
    output.setAttribute('role', 'status');
    form.append(...buttons, output);
    panel.append(form);
    container.append(panel);

    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (submit.disabled) return;
      const action = event.submitter === approve ? 'approve'
        : event.submitter === apply ? 'staging-apply'
        : event.submitter === rollback ? 'staging-rollback' : 'preview';
      const usesReview = action !== 'preview';
      if (usesReview && (!review || event.submitter.hidden)) return;
      for (const button of buttons) button.disabled = true;
      if (testField) testField.disabled = true;
      if (!usesReview) {
        review = null;
        showAction();
      }
      const adminKey = admin.parentNode.hidden ? sessionKey() : admin.value.trim() || sessionKey();
      admin.value = '';
      try {
        if (!adminKey) throw Error(L('Open het ContentScale-beheerdersdashboard in deze browser en log opnieuw in.'));
        const target = encodeURIComponent(profile.value) + '/' + encodeURIComponent(post.value);
        const draftUrl = testDraftUrl?.value.trim();
        const body = draftUrl
          ? {...(testField ? {[testField.value]:testValue.value} : fields()),url:draftUrl,source:{...source,kind:'test-draft',report_url:url}}
          : {...fields(),url,source};
        const serialized = JSON.stringify(body);
        if (usesReview && (target !== review.target || serialized !== review.serialized)) {
          review = null;
          showAction();
          throw Error(L('Het voorstel is gewijzigd. Vraag eerst een nieuwe voorvertoning op.'));
        }
        if (!usesReview) output.textContent = L('WordPress-pagina wordt gecontroleerd…');
        const endpoint = '/api/growth/wordpress/metadata-' + action + '/' + target;
        const response = await fetch(endpoint, {
          method: 'POST', cache: 'no-store', redirect: 'error',
          headers: {'Content-Type':'application/json','X-Admin-Key':adminKey,Authorization:'Bearer '+token},
          body: usesReview ? JSON.stringify({...body,review_sha256:review.hash}) : serialized
        });
        const result = await response.json();
        if (result.issues?.some(issue=>['ADMIN_SESSION_INVALID','ADMIN_SESSION_REQUIRED'].includes(issue))) {
          admin.parentNode.hidden = false;
          throw Error(L('Je ContentScale-beheerderssessie is verlopen of ongeldig. Log opnieuw in bij het ContentScale-beheerdersdashboard.'));
        }
        if (!response.ok || !result.success) throw Error(result.issues?.join(', ') || L('Voorvertoning niet beschikbaar.'));
        if (action === 'approve') {
          if (result.approval?.staging_available) showAction(apply);
          else {
            review = null;
            showAction();
          }
          output.textContent = L('Goedkeuring opgeslagen in Bewijs en historie. WordPress is ongewijzigd.') +
            (result.approval?.staging_available ? '' : L(' Uitvoeren is niet beschikbaar voor dit voorstel. De testpagina en het gekozen veld moeten geschikt zijn voor een herstelbare wijziging.'));
          return;
        }
        if (action === 'staging-apply' || action === 'staging-rollback') {
          const applied = action === 'staging-apply';
          showAction(applied && result.history_recorded ? rollback : null);
          if (!applied || !result.history_recorded) review = null;
          output.textContent = (applied ? L('Wijziging op de testpagina geverifieerd.') : L('Oorspronkelijke waarde op de testpagina hersteld.')) +
            (result.history_recorded ? '' : L(' De uitkomst kon niet worden opgeslagen in Bewijs en historie.'));
          return;
        }
        const changes = Object.entries(result.preview.changes);
        if (changes.length && result.preview.review_sha256) {
          review = {target,serialized,hash:result.preview.review_sha256};
          showAction(approve);
        }
        output.textContent = changes.length ? changes.map(([name,value]) =>
          (rankMathFields[name]?.label || name) + L('\nHuidig: ') + value.before + L('\nVoorgesteld: ') + value.after
        ).join('\n\n') : L('De voorgestelde waarden komen al overeen.');
      } catch (error) {
        output.textContent = error.message || L('Voorvertoning niet beschikbaar.');
      } finally {
        for (const button of buttons) button.disabled = false;
        if (testField) testField.disabled = false;
      }
    });
  }

  function addPublicLinkRecheck(parent, {publicId, token, profile_id, review_sha256, source}) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = L('Controleer openbare link opnieuw');
    if (source) button.setAttribute('aria-label',button.textContent+': '+source);
    const status = document.createElement('span');
    status.setAttribute('role','status');
    parent.append(button,status);
    button.addEventListener('click',async()=>{
      button.disabled = true;
      status.textContent = L(' Openbare bronpagina wordt gecontroleerd…');
      try {
        const key = sessionKey();
        if (!key) throw Error(L('Log opnieuw in bij het ContentScale-beheerdersdashboard.'));
        const response = await fetch('/api/growth/wordpress/internal-links-verify/'+encodeURIComponent(publicId),{
          method:'POST',cache:'no-store',redirect:'error',
          headers:{'Content-Type':'application/json','X-Admin-Key':key,Authorization:'Bearer '+token},
          body:JSON.stringify({profile_id,review_sha256})
        });
        const result = await response.json();
        if (!response.ok || !result.success) throw Error(L('De openbare link kon niet worden gecontroleerd.'));
        status.textContent = result.public_verified ? L(' Bevestigd op de gewone openbare URL.') : L(' De link is nog niet zichtbaar op de gewone openbare URL.');
        if (result.public_verified && !result.history_recorded) status.textContent += L(' Bewijs en historie kon niet worden bijgewerkt.');
      } catch (error) {
        status.textContent = ' '+error.message;
      } finally {
        button.disabled = false;
      }
    });
  }

  function mountLinks(container, {publicId, token}) {
    const panel = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = L('WP Connect · Interne links');
    const form = document.createElement('form');
    const field = (label, type) => {
      const wrapper = document.createElement('label');
      const input = document.createElement(type);
      wrapper.append(label, input);
      form.append(wrapper);
      return input;
    };
    const kind = field(L('WordPress-inhoud'), 'select');
    for (const [value,label] of [['pages',L('Pagina’s')],['posts',L('Artikelen')]]) {
      kind.add(new Option(label,value));
    }
    const page = field(L('Batchnummer'), 'input');
    Object.assign(page,{type:'number',min:'1',max:'1000',value:'1',required:true});
    const scan = document.createElement('button');
    scan.textContent = L('Bekijk interne links');
    form.append(scan);
    const output = document.createElement('pre');
    output.setAttribute('role','status');
    output.style.whiteSpace = 'pre-wrap';
    const source = field(L('Bronpagina voor een inkomend linkvoorstel'), 'select');
    const anchor = field(L('Ankertekst die al op de bronpagina staat'), 'input');
    anchor.maxLength = 160;
    const preview = document.createElement('button');
    preview.textContent = L('Bekijk linkvoorstel');
    const approveLink = document.createElement('button');
    approveLink.textContent = L('Keur het linkvoorstel goed');
    approveLink.hidden = true;
    form.append(preview,approveLink);
    const profile = field(L('ContentScale-profiel-ID voor de back-up (optioneel bij één NL-verbinding)'), 'input');
    Object.assign(profile,{type:'number',min:'1',step:'1'});
    const prepare = document.createElement('button');
    prepare.type = 'submit';
    prepare.textContent = L('Controleer bron en maak back-up');
    form.append(prepare);
    const confirmation = field(L('Typ publiceer om de wijziging op de openbare bron te bevestigen'), 'input');
    confirmation.autocomplete = 'off';
    const write = document.createElement('button');
    write.type = 'submit';
    write.textContent = L('Plaats de link in WordPress');
    form.append(write);
    let reviewedLink;
    let approvedLink;
    let preparedLink;
    let writeOperation;
    const suggestionsOutput = document.createElement('div');
    const recoveryOutput = document.createElement('div');
    const proposalOutput = document.createElement('pre');
    proposalOutput.setAttribute('role','status');
    proposalOutput.style.whiteSpace = 'pre-wrap';
    const fields = [source.parentNode,anchor.parentNode,preview];
    const describe = ({source,target,anchor,heading,paragraph}) =>
      [L('Bron: ')+source,L('Doel: ')+target,L('Ankertekst: ')+anchor,
        ...(heading ? [L('Onder kop: ')+heading] : []),L('Alinea: ')+paragraph].join('\n');
    function clearReview() {
      reviewedLink = undefined;
      approvedLink = undefined;
      preparedLink = undefined;
      confirmation.value = '';
      confirmation.parentNode.hidden = write.hidden = true;
      approveLink.hidden = true;
      profile.parentNode.hidden = prepare.hidden = true;
      proposalOutput.textContent = '';
    }
    function reset() {
      clearReview();
      for (const element of fields) element.hidden = true;
      source.replaceChildren();
      anchor.value = '';
      output.textContent = '';
      suggestionsOutput.textContent = '';
      recoveryOutput.textContent = '';
    }
    reset();
    kind.addEventListener('change',reset);
    page.addEventListener('input',reset);
    source.addEventListener('change',clearReview);
    anchor.addEventListener('input',clearReview);
    scan.type = preview.type = approveLink.type = 'submit';
    form.append(proposalOutput);
    form.insertBefore(output,source.parentNode);
    form.insertBefore(suggestionsOutput,source.parentNode);
    form.insertBefore(recoveryOutput,source.parentNode);
    panel.append(summary,form);
    container.append(panel);
    mountLinkBatch(panel,{publicId,token,describe});

    form.addEventListener('submit',async event=>{
      event.preventDefault();
      const writing = event.submitter === write;
      const preparing = event.submitter === prepare;
      const approving = event.submitter === approveLink;
      const propose = event.submitter === preview;
      if ((approving && !reviewedLink) || (preparing && !approvedLink) || (writing && !preparedLink)) return;
      const status = propose || approving || preparing || writing ? proposalOutput : output;
      if (propose) clearReview();
      if (!propose && !approving && !preparing && !writing) reset();
      if (writing && confirmation.value.trim().toLowerCase() !== CONFIRM_WORD) {
        status.textContent = L('Typ publiceer om de wijziging te bevestigen.');
        return;
      }
      const request = writing ? {...preparedLink,operation:writeOperation,confirmation:'publiceer'} :
        preparing ? {...approvedLink,profile_id:profile.value ? Number(profile.value) : 'auto'} :
        approving ? reviewedLink : {kind:kind.value,page:Number(page.value)};
      if (preparing && request.profile_id !== 'auto' && (!Number.isSafeInteger(request.profile_id) || request.profile_id <= 0)) {
        status.textContent = L('Vul het ContentScale-profiel-ID van je NL WordPress-verbinding in.');
        return;
      }
      if (propose) {
        if (!anchor.value.trim()) {
          status.textContent = L('Vul de exacte ankertekst in.');
          return;
        }
        Object.assign(request,{source:source.value,anchor:anchor.value});
      }
      for (const control of form.elements) control.disabled = true;
      status.textContent = L('WordPress wordt gecontroleerd…');
      try {
        const key = sessionKey();
        if (!key) throw Error(L('Log opnieuw in bij het ContentScale-beheerdersdashboard.'));
        const endpoint = writing ? 'internal-links-write' : 'internal-links';
        const response = await fetch('/api/growth/wordpress/'+endpoint+'/'+encodeURIComponent(publicId),{
          method:'POST',cache:'no-store',redirect:'error',
          headers:{'Content-Type':'application/json','X-Admin-Key':key,Authorization:'Bearer '+token},
          body:JSON.stringify(request)
        });
        const result = await response.json();
        if (!response.ok || !result.success) {
          const messages = {
            ADMIN_SESSION_INVALID:L('Log opnieuw in bij het ContentScale-beheerdersdashboard.'),
            WORDPRESS_LINK_ANCHOR_NOT_UNIQUE:L('Kies tekst die precies één keer voorkomt in een alinea zonder inline opmaak.'),
            WORDPRESS_LINK_REVISION_CONFLICT:L('De WordPress-revisie is veranderd. Controleer de bron.'),
            WORDPRESS_LINK_WRITE_UNVERIFIED:L('Controleer WordPress voordat je een nieuwe wijziging start.'),
            WORDPRESS_LINK_PROFILE_REQUIRED:L('Gebruik het profiel-ID van je NL WordPress-verbinding.'),
            WORDPRESS_LINK_RAW_PLACEMENT:L('De alinea kon niet veilig worden aangepast in de WordPress-bron.'),
            WORDPRESS_LINK_RAW_UNSUPPORTED:L('Deze WordPress-bron ondersteunt deze wijziging nog niet.'),
            WORDPRESS_LINK_REVIEW_CHANGED:L('De bron is gewijzigd. Bekijk het linkvoorstel opnieuw.'),
            WORDPRESS_LINK_ALREADY_LINKED:L('Deze bron linkt al naar de doelpagina.'),
            WORDPRESS_LINK_TARGET_UNVERIFIED:L('De openbare doelpagina kon niet worden gecontroleerd.')
          };
          throw Error(messages[result.issues?.[0]] || L('De links konden niet worden gecontroleerd.'));
        }
        if (writing) {
          const restoring = writeOperation === 'rollback';
          confirmation.value = '';
          confirmation.parentNode.hidden = write.hidden = restoring || !result.history_recorded;
          writeOperation = 'rollback';
          write.textContent = L('Herstel de oorspronkelijke bron');
          if (restoring) recoveryOutput.textContent = '';
          status.textContent = (restoring ? L('Oorspronkelijke bron hersteld in WordPress.') : L('Link opgeslagen en teruggelezen uit WordPress.')) +
            (result.public_verified ? L(' Ook bevestigd op de openbare pagina.') : L(' Openbare weergave nog niet bevestigd.')) +
            (result.history_recorded ? '' : L(' De bevestiging kon niet worden opgeslagen in Bewijs en historie.'));
          if (!restoring && !result.public_verified && result.history_recorded) {
            addPublicLinkRecheck(recoveryOutput,{publicId,token,...preparedLink});
          }
          return;
        }
        if (preparing) {
          if (result.approval?.write_enabled) {
            preparedLink = {profile_id:result.approval.profile_id,review_sha256:request.review_sha256};
            writeOperation = 'apply';
            write.textContent = L('Plaats de link in WordPress');
            confirmation.parentNode.hidden = write.hidden = false;
            profile.parentNode.hidden = prepare.hidden = true;
          }
          status.textContent = L('Bron gecontroleerd en back-up opgeslagen in Bewijs en historie. WordPress is ongewijzigd.');
          return;
        }
        if (approving) {
          approvedLink = reviewedLink;
          reviewedLink = undefined;
          approveLink.hidden = true;
          profile.parentNode.hidden = prepare.hidden = false;
          status.textContent = L('Linkvoorstel opgeslagen in Bewijs en historie. WordPress is ongewijzigd.');
          return;
        }
        const links = result.links;
        if (propose) {
          reviewedLink = {...request,review_sha256:links.review_sha256};
          approveLink.hidden = false;
          status.textContent = describe(links.proposal);
        } else {
          status.textContent = [L('Uitgaand op de openbare pagina'),...links.outgoing,
            '', L('Inkomend in de WordPress-inhoud van deze batch'),...links.incoming,
            '', links.checked+L(' items gecontroleerd.')+(links.may_have_next_page ? L(' Controleer ook de volgende batch.') : '')].join('\n');
          for (const url of links.sources.filter(url=>!links.incoming.includes(url))) source.add(new Option(url,url));
          suggestionsOutput.textContent = links.suggestions?.length ?
            L('Automatische linkvoorstellen voor deze batch') : L('Geen passende automatische linkvoorstellen in deze batch.');
          for (const suggestion of links.suggestions || []) {
            const detail = document.createElement('pre');
            detail.style.whiteSpace = 'pre-wrap';
            detail.textContent = describe(suggestion);
            const choose = document.createElement('button');
            choose.type = 'button';
            choose.textContent = L('Controleer dit voorstel: ')+suggestion.anchor;
            choose.addEventListener('click',()=>{
              source.value = suggestion.source;
              anchor.value = suggestion.anchor;
              form.requestSubmit(preview);
            });
            suggestionsOutput.append(detail,choose);
          }
          for (const element of fields) element.hidden = !source.options.length;
          for (const recovery of result.recoverable || []) {
            const choose = document.createElement('button');
            choose.type = 'button';
            choose.textContent = L('Selecteer herstel: ')+recovery.source;
            choose.addEventListener('click',()=>{
              clearReview();
              preparedLink = {profile_id:recovery.profile_id,review_sha256:recovery.review_sha256};
              writeOperation = 'rollback';
              write.textContent = L('Herstel de oorspronkelijke bron');
              confirmation.parentNode.hidden = write.hidden = false;
              proposalOutput.textContent = L('Te herstellen bron: ')+recovery.source;
            });
            const row = document.createElement('div');
            if (recovery.rollback_enabled) row.append(choose);
            addPublicLinkRecheck(row,{publicId,token,...recovery});
            recoveryOutput.append(row);
          }
        }
      } catch (error) {
        if (approving || writing) clearReview();
        status.textContent = error.message;
      } finally {
        for (const control of form.elements) control.disabled = false;
      }
    });
  }

  function mountLinkBatch(panel, {publicId, token, describe}) {
    const form = document.createElement('form');
    const search = document.createElement('button');
    search.type = 'button';
    search.textContent = L('Zoek meerdere linkvoorstellen');
    const results = document.createElement('div');
    const status = document.createElement('p');
    status.setAttribute('role','status');
    const controls = document.createElement('div');
    controls.hidden = true;
    const profile = document.createElement('input');
    Object.assign(profile,{type:'number',min:'1',step:'1'});
    const profileLabel = document.createElement('label');
    profileLabel.append(L('ContentScale-profiel-ID (optioneel als er één NL-verbinding is)'),profile);
    const confirmation = document.createElement('input');
    confirmation.autocomplete = 'off';
    const label = document.createElement('label');
    label.append(L('Typ publiceer om de geselecteerde links te plaatsen'),confirmation);
    const apply = document.createElement('button');
    apply.textContent = L('Plaats geselecteerde links');
    controls.append(profileLabel,label,apply);
    form.append(search,status,results,controls);
    panel.append(form);
    let choices = [];

    async function request(endpoint, body) {
      const key = sessionKey();
      if (!key) throw Error(L('Log opnieuw in bij het ContentScale-beheerdersdashboard.'));
      const response = await fetch('/api/growth/wordpress/'+endpoint+'/'+encodeURIComponent(publicId),{
        method:'POST',cache:'no-store',redirect:'error',
        headers:{'Content-Type':'application/json','X-Admin-Key':key,Authorization:'Bearer '+token},
        body:JSON.stringify(body)
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        const issue = result.issues?.[0];
        const messages = {
          WORDPRESS_LINK_PROFILE_REQUIRED:L('Vul het profiel-ID van de juiste NL WordPress-verbinding in.'),
          WORDPRESS_LINK_REVIEW_CHANGED:L('Het voorstel is gewijzigd. Zoek opnieuw naar voorstellen.'),
          WORDPRESS_LINK_ALREADY_LINKED:L('De bron linkt inmiddels al naar deze pagina.'),
          WORDPRESS_LINK_RAW_PLACEMENT:L('De alinea kan niet veilig in WordPress worden aangepast.'),
          WORDPRESS_LINK_RAW_UNSUPPORTED:L('Deze WordPress-bron ondersteunt de wijziging nog niet.'),
          WORDPRESS_LINK_REVISION_CONFLICT:L('De WordPress-bron is intussen gewijzigd.'),
          WORDPRESS_LINK_WRITE_DISABLED:L('Schrijven naar WordPress is uitgeschakeld.')
        };
        throw Error(messages[issue] || L('De actie kon niet worden bevestigd.'));
      }
      return result;
    }

    function addChoice(proposal, kind, page) {
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.style.width = 'auto';
      const detail = document.createElement('pre');
      detail.style.whiteSpace = 'pre-wrap';
      detail.textContent = describe(proposal);
      const row = document.createElement('label');
      row.append(checkbox,detail);
      const outcome = document.createElement('p');
      outcome.setAttribute('role','status');
      choices.push({proposal,kind,page,checkbox,outcome});
      results.append(row,outcome);
    }

    search.addEventListener('click',async()=>{
      search.disabled = true;
      choices = [];
      results.replaceChildren();
      controls.hidden = true;
      confirmation.value = '';
      status.textContent = L('WordPress-pagina’s en artikelen worden gecontroleerd…');
      const sources = new Set();
      const unavailable = [];
      try {
        for (const kind of ['pages','posts']) {
          for (let page=1; page<=3 && choices.length<5; page++) {
            let links;
            try { ({links} = await request('internal-links',{kind,page,suggestion_limit:5})); }
            catch { unavailable.push(kind==='pages'?'pagina’s':'artikelen'); break; }
            for (const proposal of links.suggestions || []) {
              if (sources.has(proposal.source)) continue;
              sources.add(proposal.source);
              addChoice(proposal,kind,page);
              if (choices.length === 5) break;
            }
            if (!links.may_have_next_page) break;
          }
        }
        controls.hidden = choices.length === 0;
        status.textContent = choices.length ? L('Vink de links aan die je wilt plaatsen.') : L('Geen passende voorstellen gevonden in de gecontroleerde batches.');
        if (unavailable.length) status.textContent += L(' Een batch met ')+unavailable.join(L(' of '))+L(' kon niet worden gecontroleerd.');
      } finally {
        search.disabled = false;
      }
    });

    form.addEventListener('submit',async event=>{
      event.preventDefault();
      const selected = choices.filter(({checkbox})=>checkbox.checked && !checkbox.disabled);
      if (!selected.length || confirmation.value.trim().toLowerCase() !== CONFIRM_WORD) {
        status.textContent = L('Vink minstens één voorstel aan en typ publiceer.');
        return;
      }
      const profile_id = profile.value ? Number(profile.value) : 'auto';
      const enabled = [...form.elements].filter(control=>!control.disabled);
      for (const control of enabled) control.disabled = true;
      const completed = new Set();
      confirmation.value = '';
      status.textContent = L('De geselecteerde links worden één voor één verwerkt…');
      try {
        for (const {proposal,kind,page,checkbox,outcome} of selected) {
          let writing = false;
          try {
            outcome.textContent = L('Voorstel en bron worden gecontroleerd…');
            const requestBody = {kind,page,source:proposal.source,anchor:proposal.anchor};
            const {links} = await request('internal-links',requestBody);
            if (!links.proposal || Object.keys(proposal).some(key=>proposal[key] !== links.proposal[key])) {
              throw Error(L('De getoonde plaatsing is gewijzigd. Zoek opnieuw naar voorstellen.'));
            }
            const review = {...requestBody,review_sha256:links.review_sha256};
            await request('internal-links',review);
            const {approval} = await request('internal-links',{...review,profile_id});
            if (!approval.write_enabled) throw Error(L('Schrijven naar WordPress is uitgeschakeld.'));
            writing = true;
            const result = await request('internal-links-write',{
              operation:'apply',confirmation:'publiceer',review_sha256:links.review_sha256,profile_id:approval.profile_id
            });
            completed.add(checkbox);
            outcome.textContent = L('Opgeslagen in WordPress.') +
              (result.public_verified ? L(' Openbaar bevestigd.') : L(' Openbare weergave nog niet bevestigd.')) +
              (result.history_recorded ? '' : L(' De uitvoering kon niet worden bevestigd in Bewijs en historie.'));
            if (!result.public_verified && result.history_recorded) {
              addPublicLinkRecheck(outcome,{publicId,token,profile_id:approval.profile_id,
                review_sha256:links.review_sha256,source:proposal.source});
            }
          } catch (error) {
            if (writing) completed.add(checkbox);
            outcome.textContent = error.message + (writing ? L(' Controleer deze bron voordat je opnieuw plaatst.') : '');
          }
        }
      } finally {
        for (const control of enabled) control.disabled = completed.has(control);
        status.textContent = L('Verwerking klaar. Bekijk de uitkomst per bron.');
      }
    });
  }

  function mountClientLinkAudit(container) {
    const form = document.createElement('form');
    const field = (name, tag) => {
      const label = document.createElement('label');
      const input = document.createElement(tag);
      input.required = true;
      label.append(name,input);
      form.append(label);
      return input;
    };
    const site = field(L('Website van de klant'), 'input');
    site.type = 'url';
    site.placeholder = 'https://voorbeeld.nl/';
    const priority = field(L('Prioriteitspagina’s, één volledige URL per regel'), 'textarea');
    priority.rows = 4;
    const tier = field(L('Fiverr-pakket'), 'select');
    tier.add(new Option(L('Basic · 5 pagina’s, maximaal 5 voorstellen'),'basic'));
    tier.add(new Option(L('Standard · 15 pagina’s, maximaal 12 voorstellen'),'standard'));
    tier.add(new Option(L('Premium · 30 pagina’s, maximaal 25 voorstellen'),'premium'));
    const run = document.createElement('button');
    run.textContent = L('Voer linkaudit uit');
    const download = document.createElement('button');
    download.type = 'button';
    download.hidden = true;
    download.textContent = L('Download linkplan (CSV)');
    download.className = 'secondary';
    form.append(run,download);
    const status = document.createElement('p');
    status.setAttribute('role','status');
    const results = document.createElement('div');
    container.append(form,status,results);
    let report;
    let selected = [];

    const cell = value => {
      const text = String(value || '');
      const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(text) ? "'"+text : text;
      return '"'+safe.replaceAll('"','""')+'"';
    };
    download.addEventListener('click',()=>{
      if (!report) return;
      const rows = [['Direction','Source URL','Destination URL','Anchor text','Heading','Exact placement'],
        ...selected.filter(({checkbox})=>checkbox.checked).map(({direction,item:{source,target,anchor,heading,paragraph}})=>
          [direction,source,target,anchor,heading,paragraph])];
      const csv = rows.map(row=>row.map(cell).join(',')).join('\r\n');
      const url = URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'wp-connect-linkplan.csv';
      link.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    });

    // Owner 2026-12-03: "moet beter overzichtelijk en professioneel". Summary tiles, proposal tables and one page table
    // with counts; full URL lists only on request. Paths are shown relative to the site, the full URL is the link.
    const node = (tag, props = {}, ...children) => {
      const n = Object.assign(document.createElement(tag), props);
      n.append(...children.filter(child => child !== null && child !== undefined && child !== false));
      return n;
    };
    const pathOf = url => { try { const u = new URL(url); return decodeURI(u.pathname + u.search) || '/'; } catch { return url; } };
    const pageLink = url => node('a', {href:url, target:'_blank', rel:'noopener', textContent:pathOf(url), title:url});
    const paragraphWithMark = (paragraph, anchor) => {
      const at = paragraph.indexOf(anchor);
      if (at < 0) return node('span', {textContent:paragraph});
      return node('span', {}, paragraph.slice(0,at), node('mark', {textContent:anchor}), paragraph.slice(at+anchor.length));
    };
    const linkList = urls => urls.length
      ? node('details', {className:'audit-list'}, node('summary', {textContent:L('Toon pagina’s')}),
        node('ul', {}, ...urls.map(url => node('li', {}, pageLink(url)))))
      : null;

    function proposalTable(title, items, direction) {
      const section = node('section', {className:'audit-section'}, node('h3', {textContent:title+' ('+items.length+')'}));
      if (!items.length) {
        section.append(node('p', {className:'note', textContent:L('Geen voorstel waarbij de ankertekst natuurlijk in een bestaande alinea staat.')}));
        return section;
      }
      const all = node('input', {type:'checkbox', checked:true, title:L('Alles selecteren')});
      all.setAttribute('aria-label', L('Alles selecteren'));
      const body = node('tbody');
      const boxes = [];
      for (const item of items) {
        const checkbox = node('input', {type:'checkbox', checked:true});
        checkbox.setAttribute('aria-label', L('Opnemen in het linkplan'));
        boxes.push(checkbox);
        selected.push({item,checkbox,direction});
        checkbox.addEventListener('change',()=>{
          download.disabled = !selected.some(choice=>choice.checkbox.checked);
          all.checked = boxes.every(box=>box.checked);
        });
        body.append(node('tr', {},
          node('td', {className:'audit-check'}, checkbox),
          node('td', {className:'path'}, pageLink(item.source)),
          node('td', {className:'path'}, pageLink(item.target)),
          node('td', {}, node('strong', {textContent:item.anchor})),
          node('td', {className:'audit-paragraph'}, item.heading ? node('div', {className:'note', textContent:L('Onder kop: ')+item.heading}) : null,
            paragraphWithMark(item.paragraph, item.anchor))));
      }
      all.addEventListener('change',()=>{
        for (const box of boxes) box.checked = all.checked;
        download.disabled = !selected.some(choice=>choice.checkbox.checked);
      });
      section.append(node('div', {className:'audit-scroll'}, node('table', {className:'audit-table'},
        node('thead', {}, node('tr', {}, node('th', {className:'audit-check'}, all),
          ...[L('Van'), L('Naar'), L('Ankertekst'), L('Plaats in de tekst')].map(text=>node('th', {textContent:text})))),
        body)));
      return section;
    }

    function renderAuditReport(report) {
      const checked = report.pages.filter(page=>page.status==='checked');
      const outgoing = report.outgoing_proposals || [];
      const priority = new Set(report.priority || []);
      const priorityWithoutIncoming = checked.filter(page=>priority.has(page.url) && page.incoming_from_audited_pages.length === 0);
      status.textContent = report.discovery_incomplete ? L('Een deel van de WordPress-inventaris was niet beschikbaar.') : '';
      download.hidden = report.proposals.length + outgoing.length === 0;
      download.disabled = false;

      const tile = (value, label, note) => node('div', {className:'audit-tile'}, node('b', {textContent:String(value)}),
        node('span', {textContent:label}), note ? node('small', {textContent:note}) : null);
      results.append(node('div', {className:'audit-head'},
        node('h3', {textContent:L('Linkaudit voor ')+new URL(report.site).hostname}),
        node('p', {className:'note', textContent:L('Alleen openbare pagina’s. Aantallen gelden binnen de gecontroleerde pagina’s.')})),
        node('div', {className:'audit-tiles'},
          tile(checked.length+' / '+report.pages.length, L('pagina’s gecontroleerd')),
          tile(report.proposals.length, L('inkomende voorstellen'), L('naar de prioriteitspagina’s')),
          tile(outgoing.length, L('uitgaande voorstellen'), L('vanaf de prioriteitspagina’s')),
          tile(priorityWithoutIncoming.length, L('prioriteitspagina’s zonder inkomende link'), L('binnen deze audit'))));

      results.append(proposalTable(L('Inkomende links naar de prioriteitspagina’s'), report.proposals, 'incoming'));
      results.append(proposalTable(L('Uitgaande links vanaf de prioriteitspagina’s'), outgoing, 'outgoing'));

      // Page overview: priority pages first, then checked pages with the fewest incoming links, then pages not checked.
      const pages = [...report.pages].sort((a,b)=>(priority.has(b.url)-priority.has(a.url)) ||
        ((b.status==='checked')-(a.status==='checked')) ||
        ((a.incoming_from_audited_pages||[]).length-(b.incoming_from_audited_pages||[]).length));
      const body = node('tbody');
      for (const page of pages) {
        const ok = page.status === 'checked';
        const incoming = ok ? page.incoming_from_audited_pages : [];
        const out = ok ? page.outgoing : [];
        body.append(node('tr', {className:ok ? '' : 'audit-muted'},
          node('td', {}, pageLink(page.url), priority.has(page.url) ? node('span', {className:'badge', textContent:L('Prioriteit')}) : null),
          node('td', {}, ok ? node('span', {className:incoming.length ? 'count' : 'count zero', textContent:String(incoming.length)}) : L('Niet gecontroleerd'), linkList(incoming)),
          node('td', {}, ok ? node('span', {className:'count', textContent:String(out.length)}) : null, linkList(out))));
      }
      results.append(node('section', {className:'audit-section'},
        node('h3', {textContent:L('Gecontroleerde pagina’s en linkoverzicht')}),
        node('div', {className:'audit-scroll'}, node('table', {className:'audit-table audit-pages'},
          node('thead', {}, node('tr', {}, ...[L('Pagina'), L('Inkomende links (uit deze audit)'), L('Uitgaande interne links')].map(text=>node('th', {textContent:text})))),
          body))));
    }

    form.addEventListener('submit',async event=>{
      event.preventDefault();
      if (run.disabled) return;
      run.disabled = true;
      download.hidden = true;
      report = null;
      selected = [];
      results.replaceChildren();
      status.textContent = L('Openbare WordPress-pagina’s worden gecontroleerd…');
      try {
        const key = sessionKey();
        if (!key) throw Error(L('Open het ContentScale-beheerdersdashboard en log opnieuw in.'));
        const response = await fetch('/api/growth/wordpress/client-link-audit',{
          method:'POST',cache:'no-store',redirect:'error',
          headers:{'Content-Type':'application/json','X-Admin-Key':key},
          body:JSON.stringify({site:site.value,tier:tier.value,priority:priority.value.split(/\r?\n/).map(line=>line.trim()).filter(Boolean)})
        });
        const result = await response.json();
        if (!response.ok || !result.success) {
          if (result.issues?.includes('WORDPRESS_CLIENT_AUDIT_INPUT')) {
            throw Error(L('Gebruik openbare HTTPS-URL’s op hetzelfde domein. Geef één tot vijf prioriteitspagina’s op, maximaal vier bij Basic.'));
          }
          throw Error(L('De linkaudit kon niet worden uitgevoerd. Controleer de WordPress-verbinding en je beheerderssessie.'));
        }
        report = result.report;
        renderAuditReport(report);
      } catch (error) {
        status.textContent = error.message;
      } finally {
        run.disabled = false;
      }
    });
  }

  const clientAudit = document.getElementById('wpClientLinkAudit');
  if (clientAudit) mountClientLinkAudit(clientAudit);
  window.WordPressMetadataPreview = {mount,mountLinks,mountClientLinkAudit,sessionKey};
})();
