(() => {
  'use strict';

  function mount(container, {url, source, token, fields = () => ({})}) {
    const panel = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = 'WordPress-voorvertoning voor beheerders';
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
    const admin = field('admin', 'Beheerderssessiesleutel', 'password');
    const submit = document.createElement('button');
    submit.type = 'submit';
    submit.textContent = 'Vergelijk met WordPress';
    const approve = document.createElement('button');
    approve.type = 'submit';
    approve.textContent = 'Keur dit voorstel goed';
    approve.hidden = true;
    let review;
    const output = document.createElement('pre');
    output.setAttribute('role', 'status');
    form.append(submit, approve, output);
    panel.append(form);
    container.append(panel);

    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (submit.disabled) return;
      const approving = event.submitter === approve;
      if (approving && !review) return;
      submit.disabled = approve.disabled = true;
      if (!approving) {
        review = null;
        approve.hidden = true;
      }
      const adminKey = admin.value;
      admin.value = '';
      try {
        const target = encodeURIComponent(profile.value) + '/' + encodeURIComponent(post.value);
        const body = {...fields(),url,source};
        const serialized = JSON.stringify(body);
        if (approving && (target !== review.target || serialized !== review.serialized)) {
          review = null;
          approve.hidden = true;
          throw Error('Het voorstel is gewijzigd. Vraag eerst een nieuwe voorvertoning op.');
        }
        if (!approving) output.textContent = 'WordPress-pagina wordt gecontroleerd…';
        const endpoint = '/api/growth/wordpress/metadata-' + (approving ? 'approve/' : 'preview/') + target;
        const response = await fetch(endpoint, {
          method: 'POST', cache: 'no-store', redirect: 'error',
          headers: {'Content-Type':'application/json','X-Admin-Key':adminKey,Authorization:'Bearer '+token},
          body: approving ? JSON.stringify({...body,review_sha256:review.hash}) : serialized
        });
        const result = await response.json();
        if (!response.ok || !result.success) throw Error(result.issues?.join(', ') || 'Voorvertoning niet beschikbaar.');
        if (approving) {
          review = null;
          approve.hidden = true;
          output.textContent = 'Goedkeuring opgeslagen in Bewijs en historie. WordPress is ongewijzigd.';
          return;
        }
        const changes = Object.entries(result.preview.changes);
        if (changes.length && result.preview.review_sha256) {
          review = {target,serialized,hash:result.preview.review_sha256};
          approve.hidden = false;
        }
        output.textContent = changes.length ? changes.map(([name,value]) =>
          name + '\nHuidig: ' + value.before + '\nVoorgesteld: ' + value.after
        ).join('\n\n') : 'De voorgestelde waarden komen al overeen.';
      } catch (error) {
        output.textContent = error.message || 'Voorvertoning niet beschikbaar.';
      } finally {
        submit.disabled = approve.disabled = false;
      }
    });
  }

  window.WordPressMetadataPreview = {mount};
})();
