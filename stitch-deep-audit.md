# Stitch deep UI and product audit — 2026-10-11

## Scope

Review all 36 source designs against the current React implementation, using the supplied Stitch export and the online project if accessible. Preserve green/gold/cream identity, local original logo and Be Vietnam Pro. Do not copy fake OAuth pickers, obsolete branch scopes or unsafe disclosure from source mockups.

User authorizes UI/logic corrections and restrained motion, not a redesign or backend implementation. Source chat business constraints: branch/chi model removed; đời and relative thế hệ distinct; clan administrators, managers/contributors, members and public guests have different authority; OAuth/email/AI require services not yet supplied.

## Work streams

1. Member/genealogy: source composition, profiles/forms/list/QR/relationship lookup, family semantics, validation and permissions.
2. Events/heritage: source composition, calendar dates, list/detail/forms/RSVP/materials/AI consent and personal data handling.
3. Public/auth/admin/settings/notifications: source composition, common brand, actor-specific actions, form logic and approval workflow.
4. Root: shared shell/UI, keyboard/focus/reduced motion, responsive checks, source inventory, integration and regression evidence.

Ownership is per feature; root owns shared/app files. Changes must be evidence-backed and keep existing user work.

## Acceptance

- Record individual source-screen review, concrete corrections and intentional differences.
- No broken assets, horizontal page overflow, clipped controls, misleading success or inaccessible closed mobile drawer.
- Tests cover found regressions and critical role/data invariants; run typecheck, lint, formatting, unit, build and desktop/mobile browser checks.
- Handoff distinguishes verified local export fidelity from any inaccessible live project; no pixel-perfect claim without evidence.

## Status

- [x] Reference access and inventory — 36 HTML sources; partial live Home/public-page and design-token inspection only. Most exported screenshots are failed-fetch placeholders; subsequent live inspection is unavailable.
- [x] Feature-specific review and corrections — individual findings recorded in `docs/audit-members-genealogy.md`, `docs/audit-events-heritage.md`, `docs/audit-public-admin.md`.
- [x] Shared UX and motion corrections — native modal mobile navigation, route focus, reduced-motion support, shared branding and container-aware event date/time/agenda layout.
- [x] Integrated verification and evidence for the current local desktop audit — final Chromium 52 passed + 1 intentional skip / 53 selected; unit 199 / 33 files; build/typecheck, lint and formatting passed. This does not close backend integration, mobile acceptance or full live pixel comparison.

## Integration follow-up

- [x] Split Manager content/events/public-site authority from Clan Administrator genealogy review/personnel authority, following the supplied team note. Navigation, route gates and local mutations covered; Manager E2E passes on desktop/mobile.
- [x] Earlier audit verification: build/typecheck, lint, formatting and 157 unit tests / 31 files passed before the latest desktop changes. Baseline E2E: 61 pass + 1 intentional desktop skip; Manager: 2/2; expanded suite: 8 pass + 8 intentional duplicate-project skips. These are historical results, not a new aggregate for current code. Counts and limits are in `docs/deep-ui-verification-2026-10-11.md`.
- [x] Fix actual Activity date-filter overflow found at 320px (`scrollWidth=330px`); the full expanded rerun passes. This is completed regression work, not a commitment to expand mobile scope now.
- [x] Individually confirm the 36-route 1920px matrix and desktop Activity date-filter test at 1024/1280/1440/1920px: 2 tests passed. Keep these separate from the earlier suite totals.
- [x] Implement shared route/mode breadcrumbs and browser titles, centered desktop member-form alignment, safe authentication destination preservation and legal links that do not discard the registration form. Latest navigation tests: 4/4 passed, including OAuth/legal assertions.
- [x] Implement functional source-34 generation lookup: draft/apply name/code, independent ordinal/relative filters, explicit anchor, selectable results and reset/no-results. Implement source-9 searchable single-spouse edits with pending proposals and reciprocal, conflict-checked independent review; no creation-spouse or multi-marriage expansion.
- [x] Verify generation lookup and spouse workflows in focused runs, then the final integrated suite. Unit 199 tests / 33 files and Chromium 52 passed + 1 intentional skip / 53 selected are the current totals; focused and earlier runs are not added again. Build/typecheck 2180 modules, lint, full-project formatting and diff checks passed.
- [x] Correct spouse native-select test locators; fix the actual stretched-avatar and off-screen-popup defects found in screenshots. Scoped copy selector, square-avatar and viewport-bounds assertions pass in the final integrated run; the inspected 1440px popup opens above the input and retains a round avatar.
- [x] Complete the current desktop visual pass and documented handoff. **Latest user priority: desktop first; further mobile optimization deferred.** Source HTML is the primary reference; no claim of full live pixel-perfect comparison, WCAG certification, production services or mobile acceptance.
