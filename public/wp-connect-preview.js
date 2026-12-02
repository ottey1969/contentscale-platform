(() => {
  'use strict';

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

  function mount(container, {url, source, token, fields = () => ({}), testDraftId}) {
    const panel = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = testDraftId ? 'WP Connect - test de SEO-titel' : 'WordPress-voorvertoning voor beheerders';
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
    const profile = field('profile', 'ContentScale-profiel-ID', 'number');
    const post = field('post', 'WordPress-pagina- of artikel-ID', 'number');
    let testDraftUrl;
    let testTitle;
    if (source.kind === 'free-growth' && new URL(url).origin === 'https://nl.contentscale.site') {
      testDraftUrl = field('test-draft', testDraftId ? 'URL van het NL-testconcept' : 'URL van het ingestelde NL-testconcept (optioneel)', 'url');
      testDraftUrl.required = Boolean(testDraftId);
      if (testDraftId) {
        post.value = String(testDraftId);
        post.readOnly = true;
        testDraftUrl.value = new URL('/?page_id=' + testDraftId,url).href;
        testTitle = field('test-title','Nieuwe SEO-titel voor de testpagina','text');
        testTitle.maxLength = 200;
      }
    }
    const admin = field('admin', 'Beheerderssessiesleutel', 'password');
    admin.autocomplete = 'new-password';
    admin.required = !sessionKey();
    admin.parentNode.hidden = !admin.required;
    const submit = document.createElement('button');
    submit.type = 'submit';
    submit.textContent = 'Vergelijk met WordPress';
    const approve = document.createElement('button');
    approve.type = 'submit';
    approve.textContent = 'Keur dit voorstel goed';
    approve.hidden = true;
    const apply = document.createElement('button');
    apply.type = 'submit';
    apply.textContent = 'Voer uit op de testpagina';
    const rollback = document.createElement('button');
    rollback.type = 'submit';
    rollback.textContent = 'Herstel de testpagina';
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
      if (!usesReview) {
        review = null;
        showAction();
      }
      const adminKey = admin.parentNode.hidden ? sessionKey() : admin.value.trim() || sessionKey();
      admin.value = '';
      try {
        if (!adminKey) throw Error('Open het ContentScale-beheerdersdashboard in deze browser en log opnieuw in.');
        const target = encodeURIComponent(profile.value) + '/' + encodeURIComponent(post.value);
        const draftUrl = testDraftUrl?.value.trim();
        const body = draftUrl
          ? {...(testTitle ? {title:testTitle.value} : fields()),url:draftUrl,source:{...source,kind:'test-draft',report_url:url}}
          : {...fields(),url,source};
        const serialized = JSON.stringify(body);
        if (usesReview && (target !== review.target || serialized !== review.serialized)) {
          review = null;
          showAction();
          throw Error('Het voorstel is gewijzigd. Vraag eerst een nieuwe voorvertoning op.');
        }
        if (!usesReview) output.textContent = 'WordPress-pagina wordt gecontroleerd…';
        const endpoint = '/api/growth/wordpress/metadata-' + action + '/' + target;
        const response = await fetch(endpoint, {
          method: 'POST', cache: 'no-store', redirect: 'error',
          headers: {'Content-Type':'application/json','X-Admin-Key':adminKey,Authorization:'Bearer '+token},
          body: usesReview ? JSON.stringify({...body,review_sha256:review.hash}) : serialized
        });
        const result = await response.json();
        if (result.issues?.some(issue=>['ADMIN_SESSION_INVALID','ADMIN_SESSION_REQUIRED'].includes(issue))) {
          admin.parentNode.hidden = false;
          throw Error('Je ContentScale-beheerderssessie is verlopen of ongeldig. Log opnieuw in bij het ContentScale-beheerdersdashboard.');
        }
        if (!response.ok || !result.success) throw Error(result.issues?.join(', ') || 'Voorvertoning niet beschikbaar.');
        if (action === 'approve') {
          if (result.approval?.staging_available) showAction(apply);
          else {
            review = null;
            showAction();
          }
          output.textContent = 'Goedkeuring opgeslagen in Bewijs en historie. WordPress is ongewijzigd.';
          return;
        }
        if (action === 'staging-apply' || action === 'staging-rollback') {
          const applied = action === 'staging-apply';
          showAction(applied && result.history_recorded ? rollback : null);
          if (!applied || !result.history_recorded) review = null;
          output.textContent = (applied ? 'Wijziging op de testpagina geverifieerd.' : 'Oorspronkelijke waarde op de testpagina hersteld.') +
            (result.history_recorded ? '' : ' De uitkomst kon niet worden opgeslagen in Bewijs en historie.');
          return;
        }
        const changes = Object.entries(result.preview.changes);
        if (changes.length && result.preview.review_sha256) {
          review = {target,serialized,hash:result.preview.review_sha256};
          showAction(approve);
        }
        output.textContent = changes.length ? changes.map(([name,value]) =>
          name + '\nHuidig: ' + value.before + '\nVoorgesteld: ' + value.after
        ).join('\n\n') : 'De voorgestelde waarden komen al overeen.';
      } catch (error) {
        output.textContent = error.message || 'Voorvertoning niet beschikbaar.';
      } finally {
        for (const button of buttons) button.disabled = false;
      }
    });
  }

  window.WordPressMetadataPreview = {mount,sessionKey};
})();
