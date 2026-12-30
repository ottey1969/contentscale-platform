'use strict';
// Owner 2026-12-15: ask every CEO Report / Quick Scan reader to rate the free review.
// Google's review policy forbids "discouraging or prohibiting negative reviews, or
// selectively soliciting positive reviews". So the Google review link is offered to
// EVERY reader: in the email itself, after 👍, and as an equal button after 👎.
// 👎 additionally offers private feedback to Ottmar; it never replaces Google.

const DEFAULT_GOOGLE_REVIEW_URL = 'https://g.page/r/Cbo8U0czFI9HEBM/review';
const APP_URL = 'https://app.contentscale.site';

const TEXTS = {
  en: {
    trackerQuestion: 'How would you rate this free rank tracker?', trackerNote: 'Your rating helps me make the rank tracker better.',
    question: 'How would you rate this free review?',
    note: 'I check every report by hand. Your rating helps me make the next one better.',
    up: '👍 Useful', down: '👎 Not useful',
    direct: 'Or leave a review on Google directly',
    title: 'Thank you for your honest rating',
    intro: 'What should I have done better? Your message goes straight to me, Ottmar, and I read every one.',
    placeholder: 'What was missing, unclear or wrong?',
    email: 'Your email (optional, if you want a reply)',
    send: 'Send to Ottmar',
    or: 'You are just as welcome to share your experience publicly:',
    google: 'Leave a public review on Google',
    sent: 'Thank you — your message has been sent to Ottmar.',
    error: 'Your message could not be sent. Please try again.'
  },
  nl: {
    trackerQuestion: 'Hoe beoordeel je deze gratis rank tracker?', trackerNote: 'Je beoordeling helpt me de rank tracker beter te maken.',
    question: 'Hoe beoordeel je deze gratis review?',
    note: 'Ik controleer elk rapport met de hand. Je beoordeling helpt me het volgende beter te maken.',
    up: '👍 Nuttig', down: '👎 Niet nuttig',
    direct: 'Of laat direct een review achter op Google',
    title: 'Bedankt voor je eerlijke beoordeling',
    intro: 'Wat had ik beter moeten doen? Je bericht gaat rechtstreeks naar mij, Ottmar, en ik lees ze allemaal.',
    placeholder: 'Wat ontbrak, was onduidelijk of klopte niet?',
    email: 'Je e-mailadres (optioneel, als je antwoord wilt)',
    send: 'Stuur naar Ottmar',
    or: 'Je bent net zo welkom om je ervaring openbaar te delen:',
    google: 'Laat een openbare review achter op Google',
    sent: 'Bedankt — je bericht is naar Ottmar verstuurd.',
    error: 'Je bericht kon niet worden verstuurd. Probeer het opnieuw.'
  },
  es: {
    trackerQuestion: '¿Cómo valoras este rastreador de posiciones gratuito?', trackerNote: 'Tu valoración me ayuda a mejorar el rastreador de posiciones.',
    question: '¿Cómo valoras esta revisión gratuita?',
    note: 'Reviso cada informe a mano. Tu valoración me ayuda a mejorar el siguiente.',
    up: '👍 Útil', down: '👎 No útil',
    direct: 'O deja una reseña directamente en Google',
    title: 'Gracias por tu valoración sincera',
    intro: '¿Qué debería haber hecho mejor? Tu mensaje me llega directamente a mí, Ottmar, y leo todos.',
    placeholder: '¿Qué faltaba, no estaba claro o era incorrecto?',
    email: 'Tu correo (opcional, si quieres respuesta)',
    send: 'Enviar a Ottmar',
    or: 'También puedes compartir tu experiencia públicamente:',
    google: 'Dejar una reseña pública en Google',
    sent: 'Gracias — tu mensaje se ha enviado a Ottmar.',
    error: 'No se pudo enviar tu mensaje. Inténtalo de nuevo.'
  }
};

function lang(v) { const l = String(v || '').toLowerCase().slice(0, 2); return TEXTS[l] ? l : 'en'; }
function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function googleUrl(env) { const u = String((env || process.env).GOOGLE_REVIEW_URL || '').trim(); return /^https:\/\//.test(u) ? u : DEFAULT_GOOGLE_REVIEW_URL; }
function cleanRef(v) { const r = String(v || '').trim(); return /^[a-z0-9_-]{1,80}$/i.test(r) ? r : 'manual'; }
function rateUrl(ref, vote, language, base) { return (base || APP_URL) + '/rate/' + encodeURIComponent(cleanRef(ref)) + '?v=' + vote + '&lang=' + lang(language); }

// Email-safe block (inline styles, table-free). The Google link is always visible.
// kind 'tracker' (owner 2026-12-30): the weekly rank tracker e-mail. It is automatic, so it never says "I check every report by hand".
function ratingBlockHtml({ ref, language, base, env, kind } = {}) {
  const l = lang(language), t0 = TEXTS[l], t = kind === 'tracker' ? { ...t0, question: t0.trackerQuestion, note: t0.trackerNote } : t0;
  const btn = 'display:inline-block;padding:11px 18px;border-radius:8px;text-decoration:none;font-weight:bold;margin:4px 8px 4px 0;';
  return '<div class="cs-rate" style="margin:28px 0 8px;padding:18px 20px;border:1px solid #d8d2c4;border-radius:12px;background:#faf8f3;font-family:Arial,sans-serif;color:#111;line-height:1.5">' +
    '<p style="margin:0 0 4px;font-weight:bold;font-size:16px">' + esc(t.question) + '</p>' +
    '<p style="margin:0 0 12px;font-size:13px;color:#555">' + esc(t.note) + '</p>' +
    '<a href="' + esc(rateUrl(ref, 'up', l, base)) + '" style="' + btn + 'background:#0f5132;color:#fff">' + esc(t.up) + '</a>' +
    '<a href="' + esc(rateUrl(ref, 'down', l, base)) + '" style="' + btn + 'background:#fff;color:#111;border:1px solid #999">' + esc(t.down) + '</a>' +
    '<p style="margin:10px 0 0;font-size:13px"><a href="' + esc(googleUrl(env)) + '" style="color:#0f5132">' + esc(t.direct) + ' ↗</a></p>' +
    '</div>';
}

function feedbackPageHtml({ ref, language, env } = {}) {
  const l = lang(language), t = TEXTS[l], g = googleUrl(env), r = cleanRef(ref);
  const big = 'display:block;width:100%;box-sizing:border-box;padding:14px 18px;border-radius:10px;font-weight:bold;font-size:15px;text-align:center;text-decoration:none;cursor:pointer;';
  return '<!doctype html><html lang="' + l + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>' + esc(t.title) + ' · ContentScale</title></head>' +
    '<body style="margin:0;background:#0b1220;font-family:Arial,sans-serif;color:#111">' +
    '<main style="max-width:560px;margin:40px auto;padding:28px;background:#fff;border-radius:16px">' +
    '<h1 style="font-size:22px;margin:0 0 8px">' + esc(t.title) + '</h1>' +
    '<p style="margin:0 0 16px;color:#444;line-height:1.55">' + esc(t.intro) + '</p>' +
    '<form id="fb" data-ref="' + esc(r) + '" data-lang="' + l + '">' +
    '<textarea name="message" required maxlength="4000" rows="6" placeholder="' + esc(t.placeholder) + '" style="width:100%;box-sizing:border-box;padding:12px;border:1px solid #bbb;border-radius:8px;font:inherit"></textarea>' +
    '<input name="email" type="email" maxlength="200" placeholder="' + esc(t.email) + '" style="width:100%;box-sizing:border-box;margin:10px 0;padding:12px;border:1px solid #bbb;border-radius:8px;font:inherit">' +
    '<button type="submit" style="' + big + 'border:0;background:#111;color:#fff">' + esc(t.send) + '</button>' +
    '<p id="fbmsg" role="status" style="margin:10px 0 0;font-size:14px"></p></form>' +
    '<p style="margin:22px 0 10px;color:#444">' + esc(t.or) + '</p>' +
    '<a class="cs-google" href="' + esc(g) + '" rel="noopener" style="' + big + 'background:#0f5132;color:#fff">' + esc(t.google) + ' ↗</a>' +
    '</main><script>(function(){var f=document.getElementById("fb"),m=document.getElementById("fbmsg");f.addEventListener("submit",async function(e){e.preventDefault();var b=f.querySelector("button");b.disabled=true;try{var r=await fetch("/api/rate/"+encodeURIComponent(f.dataset.ref)+"/feedback",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({message:f.message.value,email:f.email.value,lang:f.dataset.lang})});var d=await r.json().catch(function(){return{}});if(!r.ok||!d.success)throw 0;m.textContent=' + JSON.stringify(t.sent) + ';f.message.value="";}catch(_){m.textContent=' + JSON.stringify(t.error) + ';b.disabled=false;}});})();</script></body></html>';
}

function feedbackSubject(ref) { return /^rank-/.test(ref) ? 'Feedback on the rank tracker e-mail (' + ref + ')' : 'Feedback on a free review (' + ref + ')'; }

function cleanFeedback(body) {
  const b = body || {};
  const message = String(b.message || '').replace(/\r\n/g, '\n').trim().slice(0, 4000);
  const email = String(b.email || '').trim().slice(0, 200);
  return { message, email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : '', language: lang(b.lang) };
}

// deps: { pool (optional), notify: async ({subject, html, replyTo}) => void, env }
function register(app, deps = {}) {
  const env = deps.env || process.env;
  let ready = null;
  async function ensure() {
    if (!deps.pool) return false;
    if (!ready) ready = deps.pool.query(`CREATE TABLE IF NOT EXISTS review_ratings (
      id BIGSERIAL PRIMARY KEY, ref TEXT NOT NULL, vote TEXT NOT NULL, message TEXT, email TEXT,
      language TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`).then(() => true, e => { ready = null; throw e; });
    return ready;
  }
  async function save(ref, vote, extra = {}) {
    try { if (await ensure()) await deps.pool.query('INSERT INTO review_ratings(ref,vote,message,email,language) VALUES($1,$2,$3,$4,$5)', [ref, vote, extra.message || null, extra.email || null, extra.language || null]); }
    catch (e) { console.warn('[review-rating] save:', e.message); }
  }
  const hits = new Map();
  function limited(req) { const k = String(req.ip || 'x'), now = Date.now(), a = (hits.get(k) || []).filter(x => now - x < 3600000); if (a.length >= 5) return true; a.push(now); hits.set(k, a); return false; }

  app.get('/rate/:ref', async (req, res) => {
    const ref = cleanRef(req.params.ref), vote = req.query.v === 'down' ? 'down' : req.query.v === 'up' ? 'up' : '';
    if (vote) save(ref, vote, { language: lang(req.query.lang) });
    res.set('X-Robots-Tag', 'noindex, nofollow');
    if (vote === 'up') return res.redirect(302, googleUrl(env));
    res.type('html').send(feedbackPageHtml({ ref, language: req.query.lang, env }));
  });

  app.post('/api/rate/:ref/feedback', async (req, res) => {
    const ref = cleanRef(req.params.ref), f = cleanFeedback(req.body);
    if (f.message.length < 3) return res.status(400).json({ success: false, error: 'Message is empty' });
    if (limited(req)) return res.status(429).json({ success: false, error: 'Too many messages' });
    await save(ref, 'feedback', f);
    try {
      if (deps.notify) await deps.notify({
        subject: feedbackSubject(ref),
        html: '<div style="font-family:Arial,sans-serif;line-height:1.6"><p><b>Report:</b> ' + esc(ref) + '<br><b>Language:</b> ' + f.language + '<br><b>Reply to:</b> ' + (f.email ? esc(f.email) : '—') + '</p><p style="white-space:pre-wrap">' + esc(f.message) + '</p></div>',
        replyTo: f.email || ''
      });
    } catch (e) { console.warn('[review-rating] notify:', e.message); return res.status(502).json({ success: false, error: 'Could not send' }); }
    res.json({ success: true });
  });
}

module.exports = { DEFAULT_GOOGLE_REVIEW_URL, TEXTS, ratingBlockHtml, feedbackSubject, feedbackPageHtml, cleanFeedback, cleanRef, rateUrl, googleUrl, register };
