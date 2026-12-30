# Handoff: Free Pre-Write end to end (2026-12-29)

From: Claude. To: Codex. Owner: Ottmar (writes Dutch; deliverables in English).
Read `AGENTS.md` first. Its rules apply to every change below, and they are not repeated here in full:
- Branch + PR. Never push to `main`.
- Merge only after green CI and the owner's "Squash and merge".
- A test that reproduces the bug comes before the fix.
- Keep `tests/golden-owner-cases.test.cjs` green.
- No invented data. No links to competitors. Internal data never goes to clients.
- Report honestly what was tested and how.

## 1. Goal

The free Pre-Write (`https://app.contentscale.site/free-pre-write?lang=nl`) must work properly end to end. A brief without a website (a site starter) must also be complete and correct. Owner: "een halve tool is geen tool". Never call something "working" until every section of a live brief has been checked.

## 2. Where the code lives

| Part | File |
|---|---|
| Generation pipeline (huge, around lines 61000 to 64500) | `src/index.js` |
| Free tool: routes, page, result, credits | `src/free-prewrite.cjs`, `public/free-prewrite.js` |
| What the page shows (sections, red cards, coverage, ready checks) | `src/prewrite-writer-view.cjs` |
| Final check, "Eindcontrole" (editor, check, recheck, marks) | `src/prewrite-editorial.cjs` |
| Checked list section (points, sources, verify) | `src/prewrite-list-section.cjs` |
| Official sites list, competitor links | `src/prewrite-competitor-links.cjs` |
| Competitor classification per business (also reused) | `src/ai-writer-lab.cjs` |
| Plain language, titles, instructions out of answers | `src/prewrite-plain-language.cjs` |
| Dutch form of address ("u"), `formalAddress` | `src/prewrite-language.cjs` |
| Answer addition with sources | `src/prewrite-answer-basis.cjs` |

## 3. What was merged today (#917 to #929, squash)

- **#917 to #923.** Competitors classified per business (`brief.link_rivals`), also without a website. Plain titles. Official fallback sources. Sources from the right market first. Final check gets more evidence. Official top-10 pages count as sources.
- **#924.** Public reference institutions count as official: thuisarts.nl, rivm.nl, nhg.org, uwv.nl, kvk.nl, belastingdienst.nl, cbs.nl, juridischloket.nl, rechtspraak.nl, nhs.uk, who.int and others. Neutral top-10 pages are list sources (`topSources()`). The H1 ends at its question. HTML entities are decoded. Quotes from competitors are not verified quotes. The page's own question is no FAQ.
- **#925.**
  - Parts rejected by the final check are shown **light red on their own card**, with the reason. `editorial.marks()` feeds `options.review` and `view.review`.
  - Unconfirmed AI points are numbered and marked red.
  - Check output raised to 4096 tokens, recheck to 1536. Check and recheck are exempt from the cost guard once the editor has run (at most 1 call over the 10-call cap).
  - Empty duplicate H2s are dropped. Headings use "u". A bare title under 30 characters fails. A short description takes the next sentence of the answer. Quotes count only from official sites or sites the classification called neutral (`link_rivals.neutral`).
- **#926.**
  - Sentences that instruct the writer ("Overweeg … toe te lichten") are removed from the direct answer.
  - Health topics: "Wat voegen wij toe" and "Waarmee we ons onderscheiden" are shown only with an official source.
  - A new sentence after "?" in a heading starts with a capital.
- **#927.** The final check reads up to 8 evidence pages (was 4). With 15 or more rejected parts the page shows one line instead of red cards everywhere. The replay path ("Herschrijf afgekeurde onderdelen") uses the same check limits.
- **#928.**
  - Top-10 coverage judged by meaning. The generator returns `in_our_plan` per competitor row, in the existing calls, with no extra call.
  - A title or H1 that is only the question is not evidence-checked.
- **#929.** A heading named from the proposed plan counts when half its words are in one final H2.

## 4. Live state after #928 (briefs 199 and 200, NL, no website)

The live check was run after #928. #929 was merged afterwards and has **not** been checked live.

### Mediation (brief 200): "Wanneer kies je voor mediation bij een scheiding?"

**Working:**
- Title "Wanneer mediation bij scheiding kiezen?"
- H1 "Wanneer kiest u voor mediation bij een scheiding?"
- 8 H2s, with no duplicates and no filler sections.
- Top-10 coverage 8/9.
- The answer is clean.

**Not working:**
- The final check rejected 4 parts: TL;DR 2 and 4, FAQ 3, and "Antwoord 3". They are marked red.
- The list section has only 3 items. AI points 1, 4 and 5 are unconfirmed.
- In an earlier run, 3 points got no list text at all ("Geen tekst voorgesteld").

### Burn-out (brief 199): "Hoe herstel je van een burn-out?"

**Working:**
- H1 "Hoe herstelt u van een burn-out?"
- The answer is clean.
- No unofficial health claims.
- The bare title is correctly flagged ("Herstel van een burn-out").

**Not working:**
- The final check rejected 13 parts, including "Te veel tekst letterlijk overgenomen". In run 198 only 3 were rejected, so results vary a lot per run.
- Coverage was 5/8; #929 should make it 7/8 (not checked live).
- AI points 1, 3 and 4 are unconfirmed.
- The list section rests on one or two sites (thuisarts.nl, arbo.nu).

### Always
- 2 of 5 AI systems are checked. Claude auto-fetch fails because the Anthropic API credit balance is too low. ChatGPT Search and Copilot have no API key.

## 5. What Codex must check end to end, and fix

Run real live briefs, not only unit tests: at least burn-out and mediation (NL, no website), one ES and one EN topic, and one brief *with* a website. For each, check every section on the page: decision, title, description, H1, direct answer, TL;DR, AI needs, AI systems table, list section, readiness rows, H2 plan, top 10 and our plan, facts and quotes, FAQ, schema, opportunities, and the "Eindcontrole" line (owner only).

### Open problems, most important first

1. **The final check varies too much per run** (3, 13 or 51 rejected parts on the same question). Find out why: number and quality of evidence pages (`_edPages` in `index.js`), `passageIndex`, the check prompt in `prewrite-editorial.cjs`, the copy check (`copies` in `prewrite-list-section.cjs`, and the editorial copy rule), and the "quantity_scope" abort.
   - When one suggested correction fails deterministic validation, `finish()` returns the problem and **nothing** is revised (`if(problem)return problem;` after `applyEdits(issues)`). One bad correction should not throw away every approved correction.
   - The goal is a stable result on a well-sourced topic, without weakening the evidence rule.
2. **List section: AI points without text.** The list model omits points ("Geen tekst voorgesteld"), and `retryMissing` / `list_retry` is often skipped by the cost guard (`_pwbBudgetReason`, `needed` values). Check the budget sequence of a free brief: which calls run, which are skipped and why. Usage is in `brief.generation_usage`, owner only.
3. **List section rests on one site** ("4 van de 5 punten rusten op één site"). More readable official or neutral pages per point. Also: an English kvk.nl/en page was used for a Dutch brief. Prefer pages in the brief's language.
4. **Coverage after #929.** Verify live that a named heading maps to the right final H2 and that real gaps still show as missing.
5. **Red cards in the browser.** They are only checked by source tests and one live read of the DOM. Check visually: meta rows, answer, TL;DR, sections, FAQ, AI point rows, and the "all" mode with 15 or more parts. Check NL, EN and ES labels. Also Free Growth, which reuses `renderWriter`.
6. **Dutch form of address.** `formalAddress` only converts the inverted subject in a question ("Hoe herstel je" → "Hoe herstelt u") and "jouw". Check H2s and FAQ questions for leftover "je/jij".
7. **Health topics.** Detection is `HEALTH` regex plus `Medical*` schema in `prewrite-writer-view.cjs`. Check that a non-health topic does not trigger it, and that "Waarom deze sectie" texts on health topics do not carry unsupported medical claims (section basis is not filtered yet).
8. **Known flaky CI test:** `tests/free-prewrite-intent-current.test.cjs` (`boundingBox` null on `#handoff`). It passes on rerun. Make it stable without weakening it.

### Things that are fine as they are (do not "fix")
- Rejected parts stay red when the sources really do not support them. That is the intent.
- Check and recheck may go 1 call over the 10-call cap (owner was told).
- The SEO title in WordPress, the AI writer lab and other tools are not part of this handoff.

## 6. How to test

```bash
pg_ctlcluster 16 main start            # restart if "stale pid"
su postgres -c "createdb X"
DB=postgres://postgres:postgres@127.0.0.1:5432/X
PREWRITE_E2E_DATABASE_URL=$DB GROWTH_E2E_DATABASE_URL=$DB NODE_PATH=$(npm root -g) npm test
```

- Expect 21 suites and 0 failures. Without Postgres running, 5 tests fail with a connection error. That is not a bug.
- **Live:** open `/free-pre-write?lang=nl`. Fill `website` (empty), `keyword`, `email=test@example.com`, `country`, `search-language`. Clear the `ai-*` fields. Click "Maak een brief" and wait about 3 minutes.
- **Owner data:** `/api/free-pre-write/owner/briefs` lists the briefs; `/api/free-pre-write/result?owner_id=N` returns one (owner session). Never put the owner's personal data into external requests.

## 7. Hand back to Claude

When done, write under "Codex results" below:
- what you changed (PR numbers);
- what you tested and how (unit, server plus Postgres, browser, live briefs with ids);
- what still fails.

## Codex results

### First remediation pass, 2026-12-29

PR: [#931](https://github.com/ottey1969/contentscale-platform/pull/931). Branch: `fix/free-prewrite-editorial-stability`. This is a reviewable **partial fix**, not an end-to-end acceptance. The owner authenticated in the browser, which explicitly permits owner-mode tests without the public daily limit. No production deployment or merge was performed.

Changes (regressions written and reproduced before the respective fixes):
- A mixed editorial repair batch now validates corrections individually, independently rechecks the valid replacements, restores original text for unresolved fields and saves partial improvements only after readiness passes. The brief remains `review_needed`; unresolved card marks remain. Failed/malformed rechecks and readiness failures cannot release the partial changes. Same behavior in initial generation and replay; trace references use original text rather than unapproved proposals.
- Prefer explicit query/path language markers from the requested language when choosing official sources; an unmarked URL is treated as unknown, and foreign sources remain possible fallbacks. Do not turn a URL hint into proof of language or evidence.
- Health-section rationales require a captured official-source passage; an official URL alone is not evidence. Non-health rationales remain unchanged.
- Explicit missing AI-point IDs are marked even if the entire checked list is absent; preserve the previous behavior for completed or older list reports.
- Apply the existing formal Dutch address conversion to FAQ questions, maintaining source matching.
- New regression suites are included in npm test and the Pre-Write CI workflow.

#### Test evidence

- Current main baseline, same broad focused test set without the nine new tests: 153 tests, 144 passed, 8 failed, 1 skipped. Current branch: 162 tests, 154 passed, 7 failed, 1 skipped. Every remaining failure also occurred on main: three legacy budget expectations, four-page editorial-evidence source test, trace-shape expectation, official top-source ordering expectation, and short meta-description expectation. The rejected-proposal trace regression now passes. No existing test was deleted, skipped or changed. The golden owner suite is green (8/8); the nine new regressions pass. Two temporary writer-view regressions discovered by the broader pass were fixed and rerun.
- Real local Postgres integration and local Playwright browser suites could not be completed: Postgres tools are absent and the installed Chromium launcher has no executable binary. The known flaky intent test was not changed without a runnable reproduction. CI must still run; do not consider the branch green merely on the basis of these local tests.
- Five real owner-mode live production baseline briefs created on 2026-12-29; these exercise deployed code, **not** the unmerged branch. The four readable briefs were inspected across decision, metadata, direct answer, TL;DR, AI needs/systems, list, readiness, outline, coverage, facts/quotes, FAQ, schema and opportunities (absent sections recorded as absent). The fifth failed before any result could be inspected.

| ID | Input / market | Observed live outcome |
| --- | --- | --- |
| 201 | Burn-out; NL, no website | Research decision, clean formal H1, short SEO title rejected in final check and recheck. Six H2s, 7/8 coverage after #929 (one actionable tips gap); five of six checked list items, point 2 unconfirmed. Facts/quote, FAQ and schema rendered. Not passed. |
| 202 | Mediation; NL, no website | Decision, title, H1, answer, seven H2s, 8/9 coverage, FAQ and schema present. Only two TL;DR items, no facts/quotes section, all seven list points unconfirmed, no usable list section and no red point flags despite the warning. The owner result showed editorial status revised, not list completion. Not passed. |
| 203 | FNMT digital certificate renewal; ES, no website | Research decision, title/H1/direct answer absent, only meta description. Three of seven list items unconfirmed; four items all from one official site. Nine H2s, 5/6 text coverage, FAQ/schema/opportunities rendered, facts/quotes absent. Not passed. |
| 204 | How does a heat pump work? EN, no website | Decision/opening/TL;DR present; title and H1 identical/short, seven of nine list items, two unconfirmed, nine H2s, 6/7 coverage (one irrelevant snippet treated as a gap), PAA questions unanswered, FAQ/facts/schema sections absent. Not passed. |
| 205 | AI Overview optimisation; NL, with nl.contentscale.site | Production failed HTTP 502 at step 5 (facts, links and quality); no completed brief exists to inspect. |

All four readable briefs had 2/5 AI engines checked. NL, ES and EN missing-point labels were observed in the live DOM; the NL report screenshot showed the top warning and the metadata warning had a light-red computed background. Full visual validation of every rejected card type, the 15+ summary mode, and Free Growth remains outstanding. The owner-specific result endpoint confirms list status and editorial status, but strips raw generation usage, including for owner view; the exact budget call sequence cannot be verified via that endpoint. No private report URL, personal data, raw prompt, provider output or usage snapshot is included here.

#### Still open

- No live proof of the new patches until deployed with owner approval; no claim of publication readiness.
- Diagnose live missing list items and unavailable list review/budget sequence using authorised server-side diagnostics, without increasing the approved cap or weakening evidence. One-site dependence remains where only one site was successfully read.
- Investigate Spanish missing title/H1/opening and English unanswered PAA/absent required sections; distinguish irrelevant SERP excerpts from true coverage gaps. Verify every named coverage mapping, not just totals.
- Diagnose HTTP 502 for with-website generation and rerun the full case. Confirm medical content with captured official evidence, not only the domain filter. Check remaining Dutch pronouns and other languages.
- Run full CI, server + Postgres, visual browser regression including all red-card types and Free Growth, then re-run all five live cases on the approved deployment. No merge without green CI and explicit owner squash approval.

### Second remediation pass (same PR #931)

- Fixed the failing research-contract CI setup: dependencies are installed before the unit tests import parse5. Added the existing editor and budget suites to that step.
- Free Pre-Write no longer buys a standalone merged-passage retry (the checked list is the displayed output); an evidence retry reserves the classifier, checked list pair and editorial pair. The check/recheck exception applies to an editor that actually ran and cannot exceed the approved one-extra-call boundary or run the same review twice. Existing limit tests are now green without changing their assertions.
- List generation examines every numbered point independently, distinguishes informational explanations from actions, and prefers distinct eligible domains within the requested language. Explicitly classified neutral hosts are accepted, unclassified hosts are not. Evidence checks and the legacy classification contract remain unchanged.
- Recompute the free brief's readiness after the final cleanup; no reuse of an outdated readiness calculation.
- Authenticated owner-id results expose a bounded call-label sequence, budget skip reasons and safe failure category, never raw provider data, prompt, pages, token counts or credentials. The bearer and unauthenticated result paths do not expose these diagnostics. On an unexpected free brief exception, retain the private usage trace if available for the owner investigation.
- Stabilise the browser test for intent correction by waiting for visible handoff and implementation elements before measuring their bounding boxes, without changing their order assertions. Strengthen the old editorial trace assertion to include the original reviewed field reference.

Local verification after this pass: the exact newly extended research-contract unit step passed **107/107** tests; focused golden/list/source tests passed **55/55** (including all eight golden owner cases). Three owner-route authorization/diagnostics tests passed; server syntax and git diff whitespace checks passed. Reproduced new regression failures before their respective fixes. The earlier CI research-contract unit failure was a missing dependency; its staging server/Postgres/browser job passed before the second pass. The new browser test and full CI still need to run on the new commit.

No live retest of the patched branch is possible until owner-approved deployment. The exact cause of the production #205 HTTP 502 is still unverified; the new owner diagnostic helps determine it if reproduced. Missing ES metadata/answer, EN PAA, variable final-review results, missing list items and all visual/live acceptance cases still require verification. Do not claim the tool is fully working until each is checked. Missing Anthropic balance and ChatGPT Search/Copilot credentials are external prerequisites.

### Live acceptance after squash merge of #931

The owner explicitly approved the squash merge. All 10 pull-request CI jobs passed before merging. Squash commit `f2e8486a29f0707d9626adfeebd06168cf022f24` was confirmed deployed by the production version endpoint; all six post-merge push workflows completed successfully.

Five new production cases were generated through the normal owner workflow without bypassing the concurrency cap. Four yielded readable briefs; none passed the quality gate.

| ID | Topic / market | Live result |
| --- | --- | --- |
| 206 | AI Overview optimization, NL, with own website | HTTP 422 during finalize (earlier #205 was HTTP 502). No completed brief or owner diagnostic was returned. The unverified-existing-page persistence path is consistent with this behavior, but the exact selected target was not available. |
| 207 | Burn-out, NL, no site | 4/7 list points checked, two sources, nine editorial marks; eight H2s, 6/8 coverage, five FAQs, schema and opportunities. Title ends with an incomplete adjective; description is clipped. Light-red metadata and FAQ highlighting observed. |
| 208 | Mediation, NL, no site | 4/7 points checked, two sources, three editorial marks; seven H2s, 9/9 coverage, five FAQs, schema and opportunities. Description clipped mid-sentence. |
| 209 | FNMT digital certificate renewal, ES, no site | Five list items, seven H2s, 3/6 coverage, four FAQs, schema and three opportunities. SEO title and H1 empty. The gate reports missing meta package, definitive outline and use cases. Readiness correctly shows metadata and first-paragraph fixes; no final editorial review returned. |
| 210 | Heat pump, EN, no site | Eight list items, seven H2s, 6/7 coverage, schema and three opportunities. PAA answers absent, no FAQ rendered. Title and H1 identical, title readiness flags fix; no final editorial review returned. |

The four readable results were inspected for decision, metadata, answer, TL;DR, AI needs and systems, list, readiness, H2 plan, coverage, facts/quotes, FAQ, schema and opportunities. Empty facts/quotes are not treated as inventions. Only 2/5 AI systems were checked. The list retry was skipped by the editorial reserve after eight calls; ES also skipped brief review, EN skipped PAA answer filling. The diagnostic allowlist omitted some calls, so a complete accounting cannot yet be claimed. All-card red mode and visual Free Growth were not fully verified.

A local follow-up branch, `fix/free-prewrite-verified-target`, contains **unmerged experimental work**, based on the #931 squash SHA: test-first verified own ranking page handling for exact same host/path, private failure reason, earlier eligible readable-page fallback for list evidence, and non-truncated metadata. The target tests passed with the golden owner suite (21 pass, two DB-dependent skipped). The broader focused metadata/list test run is not green (46/50 pass); some legacy assertions conflict with incomplete-metadata behavior and at least one result requires investigation. No follow-up PR has been opened and none of these changes is deployed. Do not claim full acceptance. Priority next: stabilize missing ES mandatory sections and EN PAA, ensure the mandatory repair stages have budget, finish the metadata/list regression work without weakening the tests, and repeat the live acceptance suite after owner-approved deployment.

### Novel-question acceptance and follow-up branch

The owner asked specifically for a new question, rather than further tuning the two original examples. Production brief **211** used "Hoe voorkomt u condens op ramen in huis?" (NL, Netherlands, no website). This was generated through the regular owner workflow on the already deployed #931 squash commit. The browser showed the decision and populated SEO title, description, H1, answer, TL;DR, AI needs and systems, checked list, readiness, H2 plan, top-10 coverage, FAQ, schema, and opportunities. Seven of seven list points were present (14 retained sentences, none dropped, four sources), with seven H2s, 7/7 coverage, five FAQ answers and three opportunities. No verified facts or quotes were shown; 2/5 engines were checked. Author/date and access checks properly remain for publication. The direct opening was rejected by the final check, with one light-red card and the owner's screenshot confirming one rejected part. The proposed repair was rejected for excessive literal copying; the opening was not approved. The brief status alone ("Done") is therefore not a quality acceptance.

Follow-up changes on the branch (not deployed):
- Complete only missing/malformed required draft fields in one bounded model call, validate each field independently, keep valid metadata and the selected target, and run existing fact, link and readiness gates. Use an existing complete sentence rather than a clipped or teaser meta description, and permit an identical literal question as SEO title/H1. Mark incomplete metadata as a fix rather than OK.
- Reserve PAA completion before optional review, combine comparison evidence and explicit host classification in a single call when possible, retain fallback classification, and keep the existing cost limit. Unclassified hosts are never treated as neutral. Fill sparse list evidence from unused eligible pages within the existing page cap. Tell both editorial calls the deterministic copying limit (ten consecutive words). No source, quantity or approval rule is weakened.
- Verify real own ranking-page targets, not arbitrary model URLs; preserve the diagnostic on a rejected target. Include full-brief/language-repair call labels only in owner-side usage.
- Test-first regressions for missing metadata and sections, PAA call order, classification, list evidence, copy rule, and incomplete descriptions. Updated historical tests that explicitly required truncated output to assert complete sentences and visible readiness instead. An outdated source-string assertion now exercises actual capped editor check/recheck behavior.

Local verification: 108/109 focused tests passed (one required an isolated PostgreSQL database and was skipped), including all golden owner cases, editorial, evidence, implementation, writer, localized source and red-card regressions. The broader npm test run before the final locale/teaser fix reached 1,250 passing tests, 101 environment-dependent skips and one failing unrelated Elementor-format test; the identical failure was reproduced in a separate clean checkout of deployed main. The remaining npm suite after the failure did not run. The final locale/teaser regression reproduces before its fix and passes in the focused batch. Server syntax and git diff checks pass. Local Postgres, PHP and Playwright requirements are not met in this workspace; CI must run the configured server/browser suites.

After green CI and owner-authorised squash merge, repeat live acceptance on genuinely new NL, ES, EN and own-site questions, checking every section, the actual evidence, the final editorial verdict and the specific rejected cards. Repeat a topic to measure variance. Do not hide or approve unsupported claims. The provider credential/balance limitations, prior ES and EN failed mandatory sections, the with-site 422 and remaining visual Free Growth acceptance are not verified fixed by local tests alone. No change to the production branch without owner approval.

### PR #932 CI follow-up

The first PR run had seven successful workflows, including the broad test and Free Growth. The Pre-Write research/browser job passed; the isolated server + PostgreSQL job failed 1 of 5 tests because the combined four-key evidence prompt changed the identifying phrase used by the Gemini test stub. The existing server assertion that a separate evidence call occurred correctly caught this. Kept the same evidence-call phrase for both the three-key and four-key requests, without changing the requested schema, budget, or evidence rules. Added a reproducing four-key prompt regression; it failed before the fix and passed afterwards. Focused evidence, regional/health, editorial and golden owner tests: 36/36 passed locally. The server CI must pass again. PR #932 remains open, not merged or live-tested on the new version.

### PR #932 post-merge live acceptance (29 December 2026 UTC)

All eight PR workflows (11 jobs) passed. Owner authorised squash merge; deployed version confirmed at `7f1edbc2504da80dc473be6d04d66c47d8928036`. Four fresh questions entered through the normal production form, with empty manual AI fields, and reviewed through the owner session; no publication or approval was performed.

| Brief | Question / market / site | Result |
| --- | --- | --- |
| 212 | Hoe verwijdert u mos van terrastegels zonder de tegels te beschadigen? NL/NL, no site | Not passed. 6/6 top-10 coverage, 3/6 checked list points, 33 rejected text fields, clean direct answer, 6 H2s, 4 FAQ. One coverage cell literally displayed true. All-mode warning correctly displayed. |
| 213 | ¿Cómo solicitar un certificado de empadronamiento en España? ES/ES, no site | Not passed. 8/8 coverage, 1/5 checked list points, 3 editorial rejections (title, description, answer), 6 H2s, 5 FAQ. Red card background confirmed visually/DOM. España was lowercased in title/H1. |
| 214 | How do you choose the right dehumidifier for a small apartment? EN/US, no site | Not passed: required PAA answers missing (0/4), 5/7 checked list points, 5/5 coverage, 7 H2s; FAQ/schema withheld; editorial not run. |
| 215 | Wat is het verschil tussen SEO en GEO voor AI-zoekmachines? NL/NL, nl.contentscale.site | Not passed despite dashboard Ready to approve: one SEO-title rejected, 4/4 list points all from one site, 7/8 coverage, 8 H2s, 5 FAQ flagged to check, schema and opportunities shown. |

All four had 2/5 AI systems checked; external provider balance/credentials remain unresolved. Zero verified explicit facts/quotes in the reviewed results is not evidence of successful fact verification. Every accessible section was checked, including readiness, plan, coverage, opportunities, and owner verdict. No claim of full acceptance. Repeated original burnout/mediation and visual Free Growth acceptance still outstanding.

### Follow-up branch: evidence selection, list completion and truthful readiness

- Test-first: map positive coverage signals to an actual final H2 (never display boolean true); preserve real gaps.
- Prioritise relevant exact source passages for each editorial item within existing caps (rather than losing relevant sentences behind the first 18 of each page); distinguish claim-free labels/questions/instructions from factual assertions without exempting any factual statement from evidence.
- Reuse unused eligible same-market/language links for sparse list-page reads; bounded by the existing 12-page cap. No competitor links or fabricated evidence. Reserve list retry by deferring optional opening polish after language repair.
- Track missing PAA ids even when absent in the model output; request an explicit result per id, retry only missing ids when budget permits. Keep the same total cost limit and editorial check reserve.
- Owner list must report Made – not passed when the final editorial status is review_needed, even if the structural readiness and list checks passed; tested for site and research-only results, plus positive checked/revised controls.
- Local tests: 174/174 targeted tests green (including golden owner cases), owner-list suite 10 passed, one Playwright-dependent test skipped. All new regressions failed before their fix. Syntax and diff checks passed. No local PostgreSQL/browser environment for the full server suite; CI and post-merge live tests still required.
- Remaining: these changes have not been deployed or live-tested. Verify on brand-new questions again; do not declare fully working. Spanish proper-name casing needs separate repair if reproduced. A complete multi-source list, consistent editorial results, provider coverage, and the original handoff's remaining tests are not guaranteed by these tests.
