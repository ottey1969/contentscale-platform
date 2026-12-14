(() => {
  if (
    !['/', '/index.html'].includes(location.pathname) ||
    window.top !== window ||
    navigator.globalPrivacyControl ||
    navigator.doNotTrack === '1'
  )
    return;
  const sent = new Set();
  function source() {
    if (!document.referrer) return 'direct';
    try {
      const h = new URL(document.referrer).hostname;
      if (/(^|\.)contentscale\.site$/.test(h)) return 'internal';
      if (
        /(^|\.)(google\.(com|nl|es|co\.uk)|bing\.com|duckduckgo\.com)$/.test(h)
      )
        return 'search';
      if (
        /(^|\.)(facebook\.com|linkedin\.com|instagram\.com|t\.co|x\.com)$/.test(
          h,
        )
      )
        return 'social';
      if (
        /(^|\.)(chatgpt\.com|perplexity\.ai|claude\.ai|gemini\.google\.com)$/.test(
          h,
        )
      )
        return 'ai';
    } catch {}
    return 'other';
  }
  function record(event) {
    try {
      if (
        sent.has(event) ||
        document.visibilityState !== 'visible' ||
        window.csConsent?.get()?.analytics !== true ||
        JSON.parse(localStorage.getItem('cs_cookie_consent_v1'))?.analytics !==
          true
      )
        return;
      sent.add(event);
      fetch('/api/home-traffic', {
        method: 'POST',
        mode: 'same-origin',
        referrerPolicy: 'no-referrer',
        keepalive: true,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ analytics: true, event, source: source() }),
      }).catch(() => {});
    } catch {}
  }
  function view() {
    record('view');
  }
  document.addEventListener('cs:consent', view);
  document.addEventListener('visibilitychange', view);
  window.addEventListener('storage', view);
  document.addEventListener(
    'click',
    (e) => {
      if (!e.isTrusted) return;
      const el = e.target.closest?.('a,button');
      if (!el) return;
      if (/^quick-single(Scan|Paste)Btn$/.test(el.id)) return record('scan');
      if (el.origin !== location.origin) return;
      const event = {
        '/free-growth': 'growth',
        '/free-pre-write': 'prewrite',
        '/rank-tracker': 'tracker',
        '/ceo': 'ceo',
      }[el.pathname.replace(/\/$/, '')];
      if (event) record(event);
    },
    true,
  );
  view();
})();
