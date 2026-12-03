# ContentScale WP Connect

All WordPress tools are on one owner-only screen: **`/wp-connect`**, with the tabs Overview, Connect, Link audit, Place links, Internal links NL and SEO title and description (EN/NL/ES).

## Connecting a client site with a pairing code (no shared passwords)

1. The client installs the plugin from **`/wp-connect/contentscale-connect.zip`** (WordPress: Plugins → Add New → Upload Plugin). The zip is built from `wordpress/contentscale-connect` when the app starts serving it.
2. The owner creates a pairing code in the Connect tab (`POST /api/wp-connect/pairing-codes`). A code looks like `CS-ABCDE-FGHJK`, works once and expires after 15 minutes. Only its SHA-256 hash is stored.
3. A site administrator pastes the code under **Settings → ContentScale Connect**. The plugin creates an Application Password named "ContentScale Connect" for that administrator and sends it with `site_url` and `user_login` in the JSON body of `POST https://app.contentscale.site/api/wp-connect/pair`. The code is spent first; ContentScale then checks the credentials with `/wp-json/wp/v2/users/me?context=edit` (editor rights required), seals the password and a new per-site signing secret with the credential keyring, and answers `201 {site_id, signing_secret}`. On any failure the plugin deletes the Application Password again. Attempts are limited to 10 per address per 15 minutes.
4. Pairing the same origin again replaces the old connection. Disconnecting (`POST /api/wp-connect/sites/:id/disconnect`, the owner types the domain name) wipes the stored password and secret; the administrator can also click Disconnect in the plugin, which deletes the Application Password and the secret.

Tables: `wp_connect_pairings`, `wp_connect_sites` (one connected row per origin), `wp_connect_link_jobs`. Override the endpoint for a test installation with `define('CONTENTSCALE_CONNECT_ENDPOINT','https://…/api/wp-connect/pair')` in that site's wp-config.php (HTTPS only).

## Placing internal links on a connected site (incoming and outgoing)

- `POST /api/wp-connect/sites/:id/link-suggestions {direction:'incoming'|'outgoing', url, query?}` reads the first 25 published pages and 25 posts. Incoming: which pages can link to `url`. Outgoing: which other pages `url` can link to. A proposal is only made when the anchor appears exactly once in an existing plain paragraph; English, Dutch and Spanish connector words are ignored and accents are compared without diacritics.
- `POST /api/wp-connect/sites/:id/link-jobs` (owner approval) re-reads the source with the site's credentials, checks the review fingerprint, checks the destination publicly and stores a backup of the raw content (status `PREPARED`).
- `POST /api/wp-connect/link-jobs/:id/apply` and `/rollback` need `confirmation: 'publiceer'` (the screen asks for publish / publiceer / publicar). The job status is claimed first, then the request is signed with the site's own secret (`cs-link\n timestamp\n operation\n id\n body`) and sent to the plugin route `/wp-json/contentscale-connect/v1/link-(apply|rollback)/:id`. The plugin only accepts the paired user's Application Password, links on its own home host, the exact backed-up revision, and one use per review. Afterwards the normal public page is checked (`public_verified`). `/verify` re-checks later. Every step is kept in the job's `history`.
- The plugin's write logic is shared (`link-write-core.php`) with the existing nl.contentscale.site route, which keeps its own secret, host and option keys.

## Elementor pages (plugin 0.9.0)

- Elementor keeps a page in the post meta `_elementor_data` (JSON); `post_content` is only a fallback copy, so the classic route refuses Elementor pages. Since plugin 0.9.0 the job first asks the plugin (`GET /wp-json/contentscale-connect/v1/link-source/:id`, paired user only) which builder the page uses and, for Elementor, the exact stored JSON with its SHA-256.
- The link is placed in the one Text Editor widget whose HTML holds the reviewed paragraph as plain text (not inside a link, not in two widgets). It is an exact text operation on the stored JSON: the anchor in PHP `json_encode` form is replaced by the link in that form. Nothing else is re-encoded, so the backup is the complete original JSON and the after-hash is exact.
- The plugin route `/link-elementor-(apply|rollback)/:id` is signed with the site secret (`cs-elementor\n…`), checks the backed-up hash, does a compare-and-swap on the meta row, clears Elementor's element cache and the page cache (LiteSpeed, WP Rocket) for that page, and verifies the saved JSON. Restore puts back exactly the backed-up JSON.
- After every classic link write the plugin now also clears the page cache for that page.
- If a page does not meet these rules, the screen says so and the link is placed by hand.

## Search Console: links where they move rankings, and proof per link

- Per connected site the owner fills in its Search Console property (`sc-domain:example.com` or `https://example.com/`) in the Connect tab. It must belong to the site, and ContentScale checks access before saving (`POST /api/wp-connect/sites/:id/gsc`). Access goes through the existing service account (`GSC_SERVICE_ACCOUNT_JSON`); the Connect tab shows its e-mail address, which the site owner adds in Search Console as a user with restricted permissions.
- **Opportunities** (`GET /api/wp-connect/sites/:id/opportunities`, button "Kansen uit Search Console"): per page the query with the most impressions on an average position between 5 and 20 with at least 20 impressions, in the last final 28 days (ending 3 days ago). Clicking one searches incoming link proposals for that page with that query, and the query stays with the approved link.
- **Proof per link**: when a link is placed, `applied_at` is stored. The destination page is measured in Search Console in the 28 days before and the 28 days after that day (the same windows as Growth publications), each as soon as it is final (last day + 3 days): page clicks, impressions and position, and the exact query row. The Place links tab requests due measurements by itself. A missing row is shown as "no Search Console data", never as zero. A link restored during the after period is marked. The screen says that season and other changes also count.

## Free internal link audit (public)

**`/free-link-audit`** (`?lang=nl`, `?lang=es`) is the public entry: up to 5 public pages, incoming and outgoing proposals, read-only, no login. One free audit per person per week (`FREE_LINK_AUDIT_PER_WEEK`, default 1; failed runs are given back, the owner is exempt). Each language has its own canonical, hreflang (x-default → English) and FAQ data, and links to the two Fiverr gigs. The owner's Link audit tab now also lists outgoing proposals and adds a Direction column to the CSV.

## Older notes

A Free Growth report or a Free Pre-Write brief opens there from its link; the owner sees one "Open in WP Connect" link on those pages. The tools are no longer embedded in Free Growth or Free Pre-Write. The former address `/growth/wordpress/link-audit` redirects to `/wp-connect#audit`.

Install the WordPress plugin on the WordPress site. Its REST endpoint returns stored Rank Math values for posts and pages when the authenticated WordPress user can edit the exact resource. Use a dedicated WordPress account and a revocable Application Password over HTTPS.

The Growth super-admin route is `GET /api/growth/wordpress/audit/:clientId/:pageId`. It uses the existing Tracker page mapping and `content_profiles` connection. The client and page must match the reviewed mapping and source snapshot. Duplicate Tracker URLs and active case studies are blocked. The site and post ID come from the mapping and profile. The authenticated connection pins a validated public IPv4, verifies TLS, rejects redirects and bounds the JSON response.

The audit reports stored Rank Math title, description, focus keyword, canonical and social values. For published pages it also checks the exact public permalink for rendered canonical, hreflang, Open Graph and Twitter tags and outgoing same-origin links. A failed, redirected or truncated public read is reported as unverified. An observed public page does not establish that a particular edit has been published.

The live inventory at `GET /api/growth/wordpress/live-inventory/:clientId/:pageId?kind=pages&page=1` validates the reviewed anchor against WordPress. It reads the same site's public WordPress collection in 25-item pages. Use `kind=posts` for articles. The response rejects unexpected resource types, publication statuses and foreign permalinks.

The companion `GET /api/growth/wordpress/inventory/:clientId/:pageId` accepts the same reviewed page anchor and rechecks its WordPress identity. It returns up to 25 reviewed Tracker mappings for the same client, profile and exact origin. Incoming internal links are observations from eligible saved snapshots up to 150 KB each. The response reports the number of snapshots inspected and whether the mapping limit was reached.

`GET /api/growth/wordpress/content/:clientId/:pageId` uses the same permissions and reviewed page. It uses the authenticated WordPress edit context and returns raw content, post type and the exact revision fingerprint. This endpoint is for Growth administrators.

## Open integration gates

- The legacy profile list and save APIs expose credential presence only. Profile updates require the verified owner or an admin. Review legacy WordPress publishing paths before broadening access. The audit route is restricted to Growth super-admins.
- Inventory of unpublished WordPress items, live incoming-link coverage and native Hreflang Manager integration still need tenant-scoped sources.
- Writes require backups, revision and conflict checks, rollback, the case-study lock and the central Proof & History workflow. Publication requires the owner's explicit `publiceer` approval. Preserve existing ContentScale language-specific title rules and the Perfect Roofing Team baseline.
- External MCP access requires a revocable, tenant-scoped authentication and authorization flow with rate limits. Keep WordPress credentials and destinations server-side.

The six Content Scaling and SEO Checker pages in EN, NL and ES form the first live pilot. Public rendered checks and authenticated WordPress checks provide different evidence. Verify mappings and credentials on all three WordPress origins before running the authenticated pilot.

## Credential deployment and rotation

WordPress passwords use AES-256-GCM with a fresh nonce in the existing `content_profiles.wp_app_password` column. Authentication binds the ciphertext to the stored WordPress site URL and username. Configure `WP_CONNECT_CREDENTIAL_KEYS` as a JSON object mapping key IDs to Base64-encoded 32-byte random keys, and set `WP_CONNECT_ACTIVE_KEY` to the destination key ID. Keep the keyring in the deployment secret store.

Deploy all credential readers and writers together. New password saves require a configured key. During a rolling migration, `WP_CONNECT_ALLOW_PLAINTEXT=true` temporarily allows reads of older rows. After the new code is active on every instance, run `node scripts/migrate-wordpress-credentials.cjs` with the target deployment's `DATABASE_URL` and keyring. The script commits batches of at most 100 locked rows and can be rerun after an interruption. Disable plaintext reads once the migration has finished. Previously retained database backups may still contain plaintext.

For rotation, distribute the old and new keys to every instance before changing the active key. Update the active ID on all instances, rerun the migration, and confirm older ciphertext is absent before removing old keys from the running service. Retain old keys according to the encrypted database backup retention policy. Use the authenticated Growth admin endpoint `POST /api/growth/wordpress/profile/:profileId/disconnect` to remove the stored credential. To invalidate the password at its source, revoke the Application Password in WordPress.

## Production pilot observations

On 2 December 2026, the normal Dutch and Spanish Content Scaling URLs returned a LiteSpeed cache hit with no hreflang tags. A request to each same URL with a distinct query string returned a cache miss and all four expected links. The English page returned a cache miss and the same four links in both requests. The three fresh responses linked reciprocally to the correct EN, NL and ES URLs, with x-default pointing to EN. Each of the three SEO Checker pages showed its four language tags on both requests. The six pages had self-referencing canonicals.

The proposed first intervention is a targeted cache purge of the affected Content Scaling URLs followed by public checks of both a cache miss and a warm-cache response. The rendered checks do not establish the saved Hreflang Manager configuration or the prior WPVibe observation. No cache purge or page edit was performed.

The following backlink candidates were checked in live HTML. Each candidate lacked an exact link to the listed target. The anchors and placements are proposals for owner review.

| Language | Source | Target | Proposed anchor and placement |
| --- | --- | --- | --- |
| EN | [SEO content optimization services](https://contentscale.site/seo-content-optimization-services/) | [Content Scaling](https://contentscale.site/content-scaling/) | “how to scale content” in the discussion of applying optimization across more pages |
| NL | [SEO-contentoptimalisatie](https://nl.contentscale.site/seo-content-optimalisatie/) | [Content Scaling-gids](https://nl.contentscale.site/content-scaling-gids/) | “content opschalen” in the explanation of repeating the optimization process |
| ES | [Optimización de contenido SEO](https://es.contentscale.site/optimizacion-de-contenido-seo/) | [Escalar contenido](https://es.contentscale.site/escalar-contenido-sin-perder-calidad/) | “escalar contenido sin perder calidad” where the workflow can be repeated across pages |
| EN | [SEO ContentScore](https://contentscale.site/seo-contentscore/) | [Free SEO Checker](https://contentscale.site/free-seo-checker/) | “free SEO checker” where a reader can run a broader SEO check after scoring content |
| NL | [Websiteverkeer gedaald](https://nl.contentscale.site/website-verkeer-gedaald/) | [SEO Check](https://nl.contentscale.site/seo-check/) | “gratis SEO-check” in the diagnostic steps for affected pages |
| ES | [Caída de tráfico web](https://es.contentscale.site/caida-de-trafico-web/) | [SEO Checker gratis](https://es.contentscale.site/seo-checker-gratis/) | “comprobador SEO gratuito” in the diagnostic steps for affected pages |

## Rank Math change preview

`POST /api/growth/wordpress/metadata-preview/:profileId/:postId` uses the existing Growth admin permission and WordPress credentials stored on the ContentScale profile. Submit the exact WordPress permalink as `url` plus one or more of `title`, `description` and `focus_keyword`. The endpoint verifies the same origin, exact post ID and permalink using authenticated WordPress reads. It returns a before/after diff and a SHA-256 review fingerprint scoped to the profile, WordPress revision and stored Rank Math values. This read-only preview works without a Tracker mapping or snapshot. Perfect Roofing Team is excluded independently of its Tracker status.

The fingerprint represents the observed review input. It grants no approval or publication rights. WordPress content and metadata are read separately. The staging apply path revalidates both against fresh data and persists approval and backup evidence in the canonical history before sending a write.

The preview also accepts an optional proposal source. For Free Pre-Write, send `source: { "kind": "free-prewrite" }`, the exact `url`, and the private brief key as an Authorization Bearer token alongside Growth admin authorization. The server reads the saved SEO metadata from an eligible brief for that existing page. For Free Growth, send `source: { "kind": "free-growth", "public_id": "..." }` with the check key as the Bearer token, plus the exact `url` and the editor's proposed metadata fields. The server verifies the completed check and its target. The preview fingerprint includes the source record ID. Source tokens stay out of preview responses.

The signed-in Free tools owner can open the WordPress preview on eligible Free Pre-Write results for existing pages and in the Free Growth CMS package after the source page has loaded. Enter the connected ContentScale profile ID, the WordPress page or post ID, and the existing Growth super-admin session key. The form clears the key after submission and displays the stored and proposed values as text.

After reviewing a sourced preview, the owner can choose **Keur dit voorstel goed**. The admin endpoint `POST /api/growth/wordpress/metadata-approve/:profileId/:postId` takes the same request as the preview plus `review_sha256`. It repeats the source authorization and both WordPress reads. A changed proposal, WordPress revision or stored Rank Math value invalidates the preview. Approval requires a verified Free Pre-Write or Free Growth source.

The existing source Proof & History stores the approval with its exact diff, WordPress revision and observed original Rank Math values. The public history shows the approval summary. The provenance, approver and captured values are internal. This capture is the backup for the currently supported single-field staging change. The staging apply endpoint repeats the revision and metadata checks before dispatch.

WordPress plugin 0.3.0 adds the storage state of the three Rank Math fields. The approval route requires each changed field to be either absent or a single stored string. An explicitly empty string and an absent value have different review fingerprints. Approval refuses a plugin response without verifiable storage state and refuses duplicate or non-string metadata for changed fields.

Before staging execution, `POST /api/growth/wordpress/metadata-execution-check/:profileId/:postId` accepts the same request as approval. It repeats the live WordPress reads and requires the identical approval in the source Proof & History, under the same admin identity. The response describes the expected original state and the proposed values of the changed fields. This is a read-only execution preflight. It does not certify the environment or reserve the revision for a future write.

### WordPress staging write and restore

Plugin 0.5.1 includes a PHP worker for applying and restoring one existing, non-empty Rank Math field on an existing staging page or post. Published staging pages are supported so an existing Free Tools result can target their public permalink. The worker never changes the publication status. Loopback local fixtures only support drafts. The worker requires `CONTENTSCALE_ENABLE_STAGING_METADATA=true` in WordPress, a WordPress environment type of `staging` (or a loopback `local` fixture), and the current user's edit capability. It checks the exact permalink, post status, revision timestamp, raw content hash and current field value before using the native conditional metadata update. It verifies the stored result after the update. Rollback requires the applied value still to be present.

Staging apply and rollback are exposed from the owner preview when the exact WordPress origin matches `WP_CONNECT_STAGING_ORIGIN` and the deployment has a matching 32-byte-or-longer `WP_CONNECT_STAGING_METADATA_SECRET`. Set the same site-specific secret as `CONTENTSCALE_STAGING_METADATA_SECRET` in WordPress. The plugin registers the write routes only in the WordPress `staging` environment with opt-in enabled. WordPress requires edit access and a fresh request signature, and claims each operation once per review. ContentScale records each dispatch and its verified or uncertain outcome in the source Proof & History. Rollback checks the recorded apply and the current field before restoring the original.

If a response or history write is lost, inspect the staging page and reconcile Proof & History. The system does not automatically resend a write. The WordPress metadata condition does not lock the entire draft against simultaneous editing. Absent, empty and multi-field edits are outside the present contract.

To run the fixture against a disposable loopback WordPress installation with the plugin active and an Editor named `fixture-editor`:

```sh
php tests/wordpress/staging-metadata.php /path/to/local/wordpress/wp-load.php
```

### External staging pilot setup

Download the `contentscale-connect-installation` artifact from the pull request's **test** workflow and extract its inner `contentscale-connect.zip`. Upload that ZIP through WordPress Plugins and activate it on the staging site. It contains the plugin code and no deployment secrets.

Set the exact HTTPS staging origin and the signing secret in ContentScale. Set the matching secret, staging environment type and opt-in in the staging WordPress configuration. Create a dedicated ContentScale profile whose domain exactly matches that origin. Connect it through `/growth/wordpress/connect` using a dedicated WordPress Application Password. This staging connection checks the profile domain and authenticates against WordPress directly. A Tracker page or mapping is unnecessary.

Use a Free Pre-Write or Free Growth result for an existing page on that exact staging origin. Record the original value, compare and approve the proposal, apply one existing Rank Math field, and verify that Proof & History shows the outcome. Test restore on the same page and verify the original value. A changed page or a changed Rank Math value must be refused.

### One unpublished test page on the NL site

Plugin 0.6.0 supports a single unpublished WordPress page on `https://nl.contentscale.site/` as an alternative pilot target. Create a dedicated draft page with existing test Rank Math metadata. Set its numeric ID in ContentScale as `WP_CONNECT_TEST_DRAFT_ID` and in WordPress as the integer constant `CONTENTSCALE_TEST_DRAFT_ID`. The signed write configuration and a connected ContentScale profile for the exact NL origin are required. The connection can be verified directly against WordPress.

In the owner panel on a completed Free Growth report for the same NL origin, enter the test draft’s exact WordPress URL and ID. Choose SEO title, SEO description or focus keyword and supply a proposed value. The report holds the approval and its history record. The write targets the configured draft, independently verified through WordPress. ContentScale and WordPress both reject other page IDs and refuse the request if the configured page is published. Use the same panel to verify the result and restore the original value. Test one field at a time. The field must already contain a value on the draft.

### NL internal links

An owner can open **WP Connect · Interne links** on a completed Free Growth report for `https://nl.contentscale.site`. Outgoing links are observed on the public report URL, including navigation links. Incoming links are checked against public WordPress body content, by batch of up to 25 pages or posts. Check both collections and their subsequent batches for wider coverage. Links injected only by the theme or by JavaScript on source pages are outside the incoming scan.

The scan suggests up to three source pages per batch. Suggestions use existing anchor phrases that match the report query and skip pages that already link to the target. Choose a source in the current batch and enter existing anchor text to preview the source, target, heading and paragraph. The proposal requires a unique match in a plain-text paragraph and a source that does not already link to the target. Review an automatic or manual proposal before approving it. Approval rereads the source and records the exact proposal in Proof & History only if the source still matches the preview.

After approval, a verified owner can supply the connected NL profile and prepare a backup. ContentScale checks the exact source ID and permalink with the authenticated WordPress reader, rechecks the reviewed rendered content, and captures the original raw content and revision fingerprint in the private history entry. Preparation supports a uniquely identifiable plain-text paragraph in classic HTML or a standard Gutenberg paragraph block. It leaves WordPress unchanged.

For approved published NL link changes, use plugin 0.7.0 or newer. Enable the writer with `WP_CONNECT_ENABLE_NL_LINK_WRITES=true` in ContentScale and `CONTENTSCALE_ENABLE_NL_LINK_WRITES=true` in WordPress. The existing signing secret must match on both sides. The owner confirms each operation with `publiceer`. The writer updates a single anchor only when the stored revision still matches, verifies the saved content, and separately checks the public HTML. It clears the WordPress post cache. External page caches can still serve the previous HTML. A successful write can be selected for restoration from a new scan of the same report.

Run the destructive cases only on a disposable local WordPress fixture:

```sh
php tests/wordpress/nl-link-write.php /path/to/local/wordpress/wp-load.php wordpress/contentscale-connect/nl-link-write.php
```

The owner can search several batches from the same report and select up to five distinct sources for one `publiceer` confirmation. Each selected placement is rechecked against what was shown, approved, backed up, written and verified separately. Keep the report open until it displays the outcome per source. Successful writes remain recoverable individually from the existing scan. When exactly one connected NL profile exists, WordPress preparation selects it automatically. An ambiguous connection requires an explicit profile ID.

Owners can use **Controleer openbare link opnieuw** after a write or a repeat scan of the same report. It reads the ordinary public URL and checks the approved destination, anchor and paragraph. A successful recheck is recorded in Proof & History. The recheck does not write to WordPress or purge the page cache.

### Admin link audit for customer sites

Open the **Linkaudit** tab in `/wp-connect`. Enter a public HTTPS WordPress site and priority URLs on the exact same origin. The package limits are 5 pages / 5 proposals, 15 / 12 and 30 / 25. Priority pages count toward the page limit. The audit samples the native public page and post collections, reads only public HTML, and reports incoming links within the sample. An unavailable page is marked separately. Suggested anchor text must occur in a plain-text paragraph and match the target topic. Review every suggestion before exporting the CSV. The audit sends no WordPress writes and requires no WordPress credentials.
