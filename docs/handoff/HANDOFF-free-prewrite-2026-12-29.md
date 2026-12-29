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

(to be filled in by Codex)
