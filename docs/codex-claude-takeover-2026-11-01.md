# Codex verification after Claude c32–c37 — 1 November 2026

## Source and scope

Duy supplied Claude's shared conversation and screenshots to continue the existing FE–BE work. The share URL could not be fetched; the local `AI_HANDOFF.md`, c32–c37 manifests, actual source and independent tests were used instead. This is a verification and correction of the received work, not a claim that every feature is production-ready.

- FE base: `2ad66aa`, with Claude's uncommitted changes preserved. The initial manifest comparison matched all 54 remaining files. The older `api-pages.tsx` entry is intentionally deleted by a later package.
- Original FE changes were copied to `CAP/VietLineage-Claude-Takeover-2026-11-01/before/` before edits.
- The team's BE checkout remains clean at `a0d90c4`. Remote `main` and the isolated reference were verified at `9faa07804457f8784d6fdcd397ca95eead37b29b`.
- An isolated reference at `CAP/VietLineage-Claude-Takeover-2026-11-01/backend-reference/` was built from `9faa078`; no BE source or policy was edited. Maven package passed with tests skipped; this is not a new full BE test-suite result.
- Hùng is the leader on BE; Duy owns FE. No commit, push or deployment in this batch.

## Corrections

1. Relationship editing compares earliest/latest bounds for exact solar YEAR/MONTH/DAY dates. An end date known only as a year no longer blocks editing an otherwise valid relationship. Uncertain/lunar dates remain subject to BE validation; no calendar conversion is invented.
2. Removing a relationship confirms the persisted pair, even after an unsaved change in the person picker.
3. Fresh relationship reads must still include the profile being displayed. A concurrent retarget cannot silently rewrite a different relationship under the old profile. Guards apply to loading, editing and removal.
4. Removed-relationship reads keep the 20 × 100 budget and now return completeness metadata. Partial reads show a notice and cannot claim that no removed relationships exist.
5. Platform settings/plan/history dialogs pin their loaded baseline. Saving uses the version actually reviewed, preventing a reconnect/refetch from silently adopting a newer version while retaining old draft values.
6. Subscription version conflicts refresh server reads before the close/reopen recovery. Reopening no longer loops on stale cached settings/plans.
7. A catalogue row with null/omitted terms no longer breaks the entire plan list. Valid plans remain usable; invalid rows/history show explicit unreadable fields. No invented defaults, edits or rollback are offered for unreadable terms.

The cream, forest-green, heritage-gold palette and existing screen layout remain.

## Local verification

- TypeScript, ESLint and Prettier passed.
- Unit tests: **1,128/1,128**, 124 files.
- API build, mock build and API/mock isolation guard passed.
- Browser API suite extracted from CI: **243 passed, 12 opt-in skipped**.
- Final focused relationship/platform/member-delete run: **26/26 passed**, including two additional cases added after the broad run.
- Export encoder: **4/4 passed**; export dialog lifecycle: **2/2 passed**, covering the six non-capture opt-in cases skipped in the broad run.
- This covers **251 distinct API browser cases**; repeated focused cases are not added twice. Six optional media-capture cases were not requested/run.
- Four new relationship browser regressions failed before source changes, then passed after correction. Focused unit regressions also showed red-to-green for relationship bounds/endpoint guards and partial-read metadata.
- Real backend, no request interception: **10 distinct cases passed** — 8 existing live auth/genealogy/events/website cases, the seeded Stitch multi-clan/tree journey, and one new live relationship flow. The new flow verifies note-only editing preserves partial dates, removal/restoration persists, and ordinary member edits remain proposals. It passed again after final source changes; repeated runs are not additional unique cases.

The real integration tests use only an owned H2 RAM database, fictional accounts and the loopback test mailbox. They do not exercise production PostgreSQL, real mail/SMS, payments or an AI provider.

## Runtime and evidence

Evidence outside Git: `CAP/VietLineage-Claude-Takeover-2026-11-01/`, including before snapshots, red traces, final unit/API/build logs, focused screenshots and live results. Do not commit raw test logs or capabilities.

- H2: `127.0.0.1:18081`, database `codex_takeover_20261101`.
- Test mailbox: SMTP 1026, HTTP 18082, fictional `example.test` recipients only.
- FE test server: `http://127.0.0.1:5210/`; preview seed available on `http://127.0.0.1:5220/`.
- Ownership: `owned-processes.json` in the evidence directory. Verify live commands/PIDs before reusing/stopping. JVM shutdown removes H2 data.
- Seed account is the existing public fictional preview fixture in `tests/support/seed-backend-preview.mjs`; no real account credentials are stored here.

## Remaining boundaries

- Platform mutation behavior was checked with API contracts and source comparison to exact BE `9faa078`; no new live administrator provisioning was performed in this batch.
- Removed relationships still require a bounded scan until BE supplies a suitable filter/pagination contract. Other relation types beyond the main parents/partnership screen remain outside that editor.
- An invalid catalogue row is visible/read-only; correcting malformed persisted terms requires the BE team/operator. Do not fabricate benefits to populate the form.
- AI processing still needs configured provider/worker/storage/entitlement; real restoration output was not produced. Existing SMS/OAuth/payment/sharing availability and production-readiness limits remain in force.
- No guarantee of all endpoints, cross-browser/mobile acceptance, production security or market readiness follows from these tests.
