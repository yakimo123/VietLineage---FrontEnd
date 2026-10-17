# Members, dashboard and notifications desktop upgrade — 2026-10-12

## Scope

Incremental changes to `src/features/members/**`, `src/features/dashboard/**` and `src/features/notifications/**`, plus the new focused browser suite. The approved cream, forest-green and gold composition and local fonts remain in use. The applicable baseline-ui guidance informed readable data, native controls, stable labels, loading/empty feedback and reduced-motion behavior; no Tailwind or animation dependency was added.

## Implemented behavior and presentation

- Member list no longer displays zero-valued statistics while its query is pending or failed. Collection, profile, edit and QR loading states reuse the shared workspace placeholder. Query failures expose a retry action.
- Member results show the number of active conditions; reset is disabled when no condition applies. A genuinely empty collection has a role-appropriate next action, separately from the no-search-match state. Table names, metadata and status badges are more readable; numbers use tabular figures and long member IDs wrap within their column. Column headers have scope and repeated profile links identify the member.
- Personal-profile invalid reasons receive focus and an associated inline error. Label text stays stable when validation appears. A new edit clears an earlier submission success message, and cancel clears mutation feedback. Submission still creates a proposal and leaves the saved family record unchanged.
- QR confirmation uses the shared native-dialog backdrop helper. Clicking inside dialog padding leaves the confirmation open; Escape returns focus to the opener.
- Dashboard lineage now uses the same `traceLineage` helper as generation lookup. Bên nội/Bên ngoại are explicit selections; missing parent data does not silently change sides. A cycle is reported, recorded Đời is labeled as a stored value, and the tree action focuses the signed-in member. Side controls stay in place and use pressed state. Data/date hierarchy and explanatory line spacing are more consistent.
- Notification summary actions clear unrelated search/family constraints and reset pagination. Read status appears as text as well as color. Result counts and selected summary state are exposed to assistive technology. Empty account data has a useful destination. Load-more copy works for either sorting direction. Timestamp sorting now compares actual instants, including timestamps with different UTC offsets. Preference descriptions are more readable and switch transitions respect reduced motion.

No change was made to member schema, parent/child recorded Đời validation, role checks, local proposal storage, shared tree layout or approved public projections. Marriage and age do not calculate relative generations in this work. No chi/branch domain was added.

## Verification

- Scoped ESLint: passed for all three feature directories and the new browser suite.
- Scoped Vitest: **52 tests passed in 7 files**, using `--pool=threads --maxWorkers=1`. The first default-fork attempt hit a Windows sandbox temporary-file ENOENT; the thread-pool run completed normally. The new regression proves actual timestamp ordering across different UTC offsets.
- Focused desktop Chromium suite: **5 passed in 10.4s**, against current source at `http://127.0.0.1:5177`. Tests cover explicit lineage/tree focus, notification summary/read update/reduced motion, personal-profile validation/proposal/status freshness, member list/grid/no-match recovery, and QR dialog padding/Escape/focus restoration.
- Browser assertions confirm page-level horizontal containment at **1440 and 1920** for dashboard, notifications and member list. Screenshots capture both widths for those screens, 1920 member grid, and 1440 own profile. Fullpage captures use completed animations, scroll to the top, and decode dashboard lazy thumbnails before capture.
- Visual inspection confirmed readable and contained desktop dashboard, notifications, member table/grid and own-profile composition. No live Stitch comparison or pixel-perfect claim is made.

The focused source suite is `tests/e2e/desktop-members-dashboard-notifications-upgrade.spec.ts`. Final captured evidence is under `test-results/members-dashboard-module/`:

- `desktop-members-dashboard--68f83-ens-the-personal-tree-focus-chromium/dashboard-maternal-{1440,1920}.png`
- `desktop-members-dashboard--6c2cc-the-remaining-unread-result-chromium/notifications-unread-{1440,1920}.png`
- `desktop-members-dashboard--dba70-and-recover-from-no-matches-chromium/members-list-{1440,1920}.png`
- `desktop-members-dashboard--dba70-and-recover-from-no-matches-chromium/members-grid-1920.png`
- `desktop-members-dashboard--4db08-le-success-after-a-new-edit-chromium/personal-profile-review-1440.png`

Sandbox Chrome initially denied localhost access; a host-accessible approved browser/server run resolved the environment problem. That failed preflight produced no application behavior result. Generated preflight artifacts were moved into ignored `test-results/members-dashboard-network-preflight/` without deleting source files.

## Integration limits

This module pass did not run a full build, typecheck or the complete desktop suite; those remain the root integration step. Loading/error composition was inspected in source and reuses existing shared primitives; the local repositories resolve immediately and the focused browser suite does not claim fault-injected backend coverage. Email delivery, backend permissions, API synchronization and production QR revocation remain outside the local FE adapter. Existing unit tests continue to cover member validation/repository/review and notification account/role boundaries.

## Final integration follow-up

A read-only source review identified that editable personal-profile fields could accept changes while an asynchronous proposal was pending, then `reset(form)` could overwrite those later edits. This is observable with the current adapter because the query client's default online-mode mutation pauses when the browser goes offline. Root applied the minimal fix: every registered profile control and the reason textarea are disabled while the proposal is pending; submit and cancel were already disabled.

The appended sixth browser case, `personal profile locks a paused proposal and preserves submitted values on reconnect`, passed **1/1 in 3.9s against the fresh production build at port 5176**. It uses real browser offline/reconnect behavior, confirms the seven editable controls plus submit/cancel remain disabled while `aria-busy` is true, then confirms the submitted name/reason survive completion. The header and a subsequent reload retain the original saved genealogy, since a pending proposal has not been approved. This is separate from the earlier five-case source run and from root's complete integration suite. The new case's ESLint check passed. Output is under `test-results/members-dashboard-offline-proposal/`.

The initial standalone browser probe was rejected by automatic approval review because the then-assigned spot-check was read-only and a submission would modify isolated demo state. No probe executed. Root subsequently explicitly assigned implementation and execution of the isolated regression, and the approved test above completed. No further application source was edited by this module worker during the follow-up.
