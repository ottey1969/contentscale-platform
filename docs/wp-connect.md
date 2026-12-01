# ContentScale WP Connect

Install the WordPress plugin on the WordPress site. Its REST endpoint returns stored Rank Math values for posts and pages when the authenticated WordPress user can edit the exact resource. Use a dedicated WordPress account and a revocable Application Password over HTTPS.

The Growth super-admin route is `GET /api/growth/wordpress/audit/:clientId/:pageId`. It uses the existing Tracker page mapping and `content_profiles` connection. The client and page must match the reviewed mapping and source snapshot. Duplicate Tracker URLs and active case studies are blocked. The site and post ID come from the mapping and profile. The authenticated connection pins a validated public IPv4, verifies TLS, rejects redirects and bounds the JSON response.

The audit reports stored Rank Math title, description, focus keyword, canonical and social values. For published pages it also checks the exact public permalink for rendered canonical, hreflang, Open Graph and Twitter tags and outgoing same-origin links. A failed, redirected or truncated public read is reported as unverified. An observed public page does not establish that a particular edit has been published.

## Open integration gates

- The legacy profile list and save APIs expose credential presence only. Profile updates require the verified owner or an admin. Migrate existing Application Passwords out of plaintext application storage and review legacy WordPress publishing and mapping paths before broadening access. The audit route is restricted to Growth super-admins.
- Inventory, incoming links and native Hreflang Manager integration still need tenant-scoped sources.
- Writes require backups, revision and conflict checks, rollback, the case-study lock and the central Proof & History workflow. Publication requires the owner's explicit `publiceer` approval. Preserve existing ContentScale language-specific title rules and the Perfect Roofing Team baseline.
- External MCP access requires a revocable, tenant-scoped authentication and authorization flow with rate limits. Keep WordPress credentials and destinations server-side.

The six Content Scaling and SEO Checker pages in EN, NL and ES form the first live pilot. Public rendered checks and authenticated WordPress checks provide different evidence. Verify mappings and credentials on all three WordPress origins before running the authenticated pilot.
