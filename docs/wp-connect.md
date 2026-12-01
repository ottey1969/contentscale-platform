# ContentScale WP Connect — read-only foundation

This is a deliberately unregistered adapter and installable WordPress plugin, not a production MCP service. It reads explicit Rank Math title, description and focus keyword without confusing them with rendered fallback metadata.

## Integration
Use existing canonical content_profiles WordPress credentials, verified Tracker page mapping and growth WordPress authorization; never accept arbitrary destinations or credentials from an external AI. Do not add a parallel credential store or Proof & History database. Before exposing any route, resolve canonical tenant/page identity server-side, enforce authorization and public-network egress restrictions (including DNS rebinding), and avoid logging credentials. Use native WordPress Application Passwords over HTTPS; revoke independently. Install plugin on a staging site first. No writes or publishing are implemented.

## Review and next slices
- Run node --test tests/wp-connect-audit.test.cjs and golden owner cases; PHP lint and real WordPress REST authorization tests (anonymous, wrong user, authorized editor).
- Wire read-only audit into existing admin connection/mapping routes, with per-site credential isolation and safe egress. Verify existing credential storage protection before extending access.
- Add bounded inventory of same-site posts and links, Rank Math social metadata, and Hreflang Manager read support. Compare actual rendered HTML with stored metadata.
- Add approval-bound changes only after backups, revision/conflict checks, case-study lock and canonical Proof & History integration. No live publication without owner saying publiceer. Keep ContentScale WP title empty, but preserve Perfect Roofing Team title and immutable baseline.
- Use native plugin APIs; no generic SQL, PHP execution or arbitrary REST proxy. Add safe Elementor handling separately.
- Add MCP only after scoped auth, revocation, rate limits, tenant isolation and integration tests. No public endpoints for secrets or arbitrary site access.
- Codex: review implementation and complete integration in separate reviewed slices; do not merge without green CI and owner's explicit squash approval.

No WordPress site has been modified or connected by this PR.
