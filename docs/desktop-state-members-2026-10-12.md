# Desktop member state audit — 2026-10-12

Scope: member create/edit/personal profile, genealogy validation, local mutation authorization and portrait selection. This follows the earlier fidelity audit; the findings below are new state-transition defects, not a restatement of completed work. Desktop first. Existing Stitch composition and feature-first boundaries are preserved.

## Verified defects and fixes

1. **An ordinary Member could directly update a newly added, linked local profile.** The previous direct-edit check relied on `isDemoAddition` and an unchanged spouse. `requiresMemberReview` now enforces the actor's genealogy permission as well as record/link state, both in the edit UI and repository. A Member or content Manager can propose edits to their linked profile but cannot directly write it. Contributors/admins retain the existing direct-edit behavior for newly created local records; existing genealogy and spouse changes require review. Independent reviewer checks remain unchanged.
2. **Portrait files could have accepted metadata but invalid contents; an older asynchronous selection could replace a newer one or a restored draft.** Member create/edit now use the shared decoded-image reader, retain feature-specific PNG/JPG/WebP/nonempty/1 MB limits, show validation/pending feedback and ignore obsolete reads. Restoring a draft invalidates a pending image selection. Submit/save-draft actions wait for decoding; file controls keep stable accessible names and clear their selected-file value so retrying the same file works. The previous valid portrait stays intact when a later selection fails.
3. **Calendar limits used a UTC day instead of the user's local day.** Create/edit/personal date limits and member schema now use `localCalendarDate`. In UTC+7, a newborn's valid local birthday just after midnight is no longer rejected as a future date.
4. **Parent-role consistency existed only in native select options.** Schema validation now also rejects selecting a profile with contradictory parent-role gender metadata, or changing a profile's gender while leaving incompatible recorded father/mother references in children. This follows the existing picker policy; no new rule is inferred from spouses, age or stored Đời. Corrections to inconsistent relationships require explicit review rather than silent rewriting.
5. **Edit errors were visible without field descriptions; a missing reason left focus elsewhere.** Edit field errors have stable IDs and `aria-describedby`; the custom spouse input includes its own error alongside help. A short required reason is associated with its textarea and receives focus. Portrait error/pending messages wrap within the existing portrait column.

## Evidence and verification

- Focused approved Vitest run: **40 tests / 4 files passed** (`schema`, `access`, `repository`, `spouse-relationship`). Includes five new regressions for direct-write permission, swapped parent references, an existing parent's gender consistency, and local-calendar limits. An initial sandbox-only run encountered a Windows temporary SSR `ENOENT`; the approved rerun passed. Do not count that infrastructure failure as a product test failure.
- Scoped ESLint and project TypeScript check passed.
- Root built a fresh dist and ran all **3 cases** in `tests/e2e/desktop-member-state.spec.ts` against localhost: **3 passed**. These cover corrupt/empty portrait rejection, latest-selection race and pending actions, draft restoration invalidating a delayed read, field/reason error association and focus, overflow at 1280/1440/1920, and newborn creation just after midnight in `Asia/Bangkok`.
- Directly inspected `test-results/desktop-state-focused-ready/desktop-member-state-resto-b9137-rrors-identify-their-fields-chromium/member-edit-validation-1440.png`: form sections, portrait fallback, parent/spouse controls, privacy choice, reason error and final actions fit without overlap. The focused capture occurred after reason focus scrolled down, so its fixed sidebar appears at the current viewport's vertical offset in the full-page image. The final test now explicitly scrolls to the top **after** focus assertions before taking the screenshot; root's final suite provides that cleaner evidence.
- Root owns final whole-project build/lint/unit/format and full Chromium results; these focused numbers must not be added to the final suite count.

## Boundaries and remaining work

- This is local FE validation and authorization UX, not server security. The BE must independently authorize profile writes/reviews, enforce concurrent versions and handle uploaded files.
- Portraits are decoded and stored locally. Evidence attachments still store only a filename with an explicit “not uploaded” disclosure; no server upload is claimed.
- `familyVisibility` remains an integration preference, not an assertion that BE privacy enforcement exists. Guest/public projection remains separate.
- Đời is stored clan ordinal; relative Thế hệ follows bloodline paths and is not inferred from marriage or age. No chi/branch domain was reintroduced.
- The audit did not redesign tree/lookup behavior already covered in the prior pass, add a multi-marriage model or claim all genealogy edge cases are complete.
- Most exported Stitch source screenshots are failed fetches; no pixel-perfect claim is made. No live Stitch/browser workaround was attempted.
- App-builder guided the feature-scoped correction/test workflow; accessibility audit guided error association, focus and feedback checks. This is not full WCAG certification or screen-reader conformance testing. Mobile remains deferred.
