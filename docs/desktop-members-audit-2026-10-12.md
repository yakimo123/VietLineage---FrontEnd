# Fresh desktop member/genealogy audit — 2026-10-12

## Evidence and scope

Reviewed current member repository, create/edit/detail/QR/list and tree/relationship/generation code; extracted heading/main composition from the ten assigned local Stitch HTML sources (IDs 5–7, 9–11, 25–26, 34–35). Inspected the valid source 7 screenshot and existing project screenshots for IDs 5–7, 9–11, 26, 34–35 at 1920px. These are earlier rendered evidence, not screenshots of this patch. The reference screenshots other than source 7 are failed-fetch placeholders; no live Stitch or pixel-perfect equivalence claim.

Source 7 is an own-account personal-profile state. Its existing admin capture of Hung is deliberately read-only, so it cannot establish visual equivalence with that own-account source. The source-like split own-account composition is visible in the source 6/An capture. Shared typography, branding and layout remain unchanged in this pass.

## Verified corrections

1. Relationship selection state was initialized from the URL once. Going Back/Forward after searching left selectors on the newer people and hid the historic result. Selectors now synchronize with changed URL selections, both people survive the relationship/generation mode switch, and reset uses explicit empty parameters so reload does not repopulate the default pair.
2. Proposal review checked only stale spouse links. A pending proposal for a local-new member could overwrite a newer direct update to occupation, biography, privacy or another field. Review now compares every persisted member field against the captured baseline before approval. A stale proposal remains pending, newer data stays intact, and the reviewer may reject it for resubmission. Legacy proposals without a baseline retain the existing conservative spouse guard; this is not server concurrency control.
3. Tree load-error recovery incorrectly required create permission, while the empty-tree add action did not. Retry is now available to any reader; add-member still requires create authority.
4. Source 10's privacy section was missing from creation despite the domain already supporting `familyVisibility`. Restored the same labeled preference control as edit and persist the choice with the new member. Its copy explicitly states it is a local BE-integration preference, not enforced Internet disclosure.

## Tests

- `npm.cmd run test -- src/features/members/repository.test.ts src/features/members/spouse-relationship.test.ts src/features/genealogy/relationship.test.ts src/features/genealogy/generation.test.ts src/features/genealogy/family-tree.test.ts`: **40 passed / 5 files**, including the new stale-profile regression. Windows sandbox Temp cache failed before assertions for two suites; the approved normal-Windows rerun passed.
- Scoped ESLint and typecheck passed after the final source/privacy edits; formatting applied only to owned files. The final integrated build remains owned by the root run.
- Added `tests/e2e/desktop-relationship-history.spec.ts`: history/result synchronization, mode preservation, reset/reload, and create-to-edit privacy persistence. **Not independently run by this agent** because the root owns the integrated build and preview; do not count these as passed until that run completes.

## Deliberate differences and remaining boundaries

No branch domain is reintroduced. Đời stays a stored ordinal and relative Thế hệ stays graph-derived. Parent/spouse data is shared across profiles, graph, relationships and proposals. Parent selectors currently use native controls rather than the source's rich search dropdown. Creation has no invented evidence-upload service; edit records the filename only, and a source-like creation evidence workflow needs a defined evidence association/persistence contract. Actual document upload, backend permissions/review concurrency, cross-device state and public disclosure enforcement are still backend integration work. No real identity/portrait is copied from the source mockups.
