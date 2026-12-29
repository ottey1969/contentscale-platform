'use strict';
// Owner 2026-12-29: Free Pre-Write and Free Growth are not reliable enough to show customers yet. Visitors who open a
// tool's form go to the CEO report (/ceo) with a temporary redirect (302), so the URLs can come back later without harm.
// The owner (signed-in session) keeps full use. Private report links (/r…), result APIs and personal Free Growth
// invitations keep working: someone who already has a link or an invitation is not sent away. FREE_TOOLS_OPEN=1 reopens.
const { ownerSessionValid } = require('./owner-session.cjs');

const TARGET = '/ceo';
const FORMS = new Set(['/free-pre-write', '/free-growth']);
const STARTS = new Set(['/api/free-pre-write', '/api/free-growth/checks']);
const trim = p => (p.length > 1 ? p.replace(/\/+$/, '') : p);

function freeToolsGate({ env = process.env, isOwner = ownerSessionValid } = {}) {
  return (req, res, next) => {
    if (String(env.FREE_TOOLS_OPEN || '') === '1') return next();
    const path = trim(String(req.path || ''));
    const form = req.method === 'GET' && FORMS.has(path), start = req.method === 'POST' && STARTS.has(path);
    if (!form && !start) return next();
    if (isOwner(req)) return next();
    if (path === '/free-growth' && req.query && req.query.invite) return next();
    if (path === '/api/free-growth/checks' && req.body && req.body.invite) return next();
    res.set('Cache-Control', 'no-store');
    if (start) return res.status(403).json({ error: 'The free tools are closed for now.', redirect: TARGET });
    const lang = ['en', 'nl', 'es'].includes(req.query && req.query.lang) ? '?lang=' + req.query.lang : '';
    return res.redirect(302, TARGET + lang);
  };
}

module.exports = { freeToolsGate, TARGET };
