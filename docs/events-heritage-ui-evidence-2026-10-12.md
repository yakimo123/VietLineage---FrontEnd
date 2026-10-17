# Events and heritage desktop audit — 2026-10-12

Scope: events/calendar, event detail, creation form, participant management, heritage library and restoration. Work follows `project-ui-upgrade-2026-10-12.md` and preserves the existing cream/forest-green/gold composition. Source and actual Chromium desktop output were inspected; no live Stitch reference was available.

## Confirmed defects and changes

- Restoration errors and local-settings success messages rendered above the whole workspace, far above the lower controls that triggered them. Source-file errors now render in the image section, request/consent/integration errors beside Start, and settings errors/success beside Save. The visible action retains focus after validation. The source picker is removed from the tab order because visible source buttons already expose it. Named sections and error descriptions make these relationships available to assistive technology.
- Restoration kept an old service error after changing the requested options. Option changes reset that request state. Removing an image also clears obsolete feedback and consent for that image. The unavailable AI service remains explicitly unavailable; no generated result or transmission is simulated.
- Heritage uploads retained an active document/image filter, so a successfully stored new file could remain hidden. Successful uploads, including partially successful batches, now clear that type filter while retaining the selected album.
- Heritage deletion failures closed the confirmation and moved their error to the page header. The confirmation now remains open with its own error and a working retry. Cancel stays disabled during deletion, and Escape cannot dismiss an operation in progress. The original file on the user's computer is untouched.
- Heritage viewer clicks on the dialog border/padding could be confused with backdrop clicks. The viewer now uses the shared bounds-based backdrop helper; an inner edge click stays open and an actual backdrop click closes.
- Participant empty results had no direct recovery action. Empty invitation lists now focus the member picker; filtered empty results clear only the filters and retain unsaved edits. Filtered/total counts and the unsaved label clarify which rows are visible. Member selection/export are unavailable while member data is loading or failed. The page explicitly says local invitation edits send no messages.
- Heritage edit icons used the same danger color as deletion. Editing now uses the normal forest-green action color; deletion retains danger styling. The image hover transform is shortened to 180 ms, the animated card shadow is removed, and feature feedback/dialog entrances use finite 160 ms opacity motion with reduced-motion rules.

The strict normal-motion check also exposed a shared `dialog-content-enter` translateY entrance overriding feature opacity motion. Root removed that transform in its owned shared stylesheet; the strict check then passed.

## Verification

- `npm run typecheck`: passed after final scoped edits.
- `npx eslint src/features/events src/features/heritage tests/e2e/desktop-events-heritage-upgrade.spec.ts`: passed after final scoped edits.
- `npx vitest run src/features/events src/features/heritage --maxWorkers=1 --no-file-parallelism`: 9 files, 47 tests passed. The initial sandbox run could not open Vitest temporary SSR files; the approved host run passed.
- New focused desktop suite: five state/layout tests passed together. The sixth exposed the shared moving-dialog defect. After root's fix, that strict test passed on its targeted rerun. Thus all six checks have passed on the current implementation path; the complete six-test file has not yet been rerun as one batch after that shared fix.
- Live-source browser verification used `http://127.0.0.1:5177`, Chromium/Chrome, product-form sign-in and isolated contexts. Initial attempts against a sandbox-only listener failed before loading the app; the root restarted a host-visible listener and checks proceeded.
- Layout test captured and visually inspected all six routes at 1440×1000 and 1920×1000, after fonts and images were ready with reduced motion. All twelve route/width combinations fit the document width. The creation form's native date/time inputs fit their real column, detail/RSVP/material panels remain readable, and library image/metadata/actions stay in their existing grid. These screenshots are visual evidence, not a pixel-comparison assertion.
- Focused flows cover local settings validation/no fake AI result, new-upload visibility, deletion fault/retry, invitation empty/filter recovery without losing edits, dialog inner/backdrop clicks, normal-motion position and reduced-motion duration.

Evidence directories:

- `test-results/events-heritage-upgrade/desktop-events-heritage-up-45386-eir-layout-at-1440-and-1920-chromium/` — twelve full-page desktop screenshots.
- `test-results/events-heritage-upgrade/desktop-events-heritage-up-7473c-k-stay-beside-their-actions-chromium/` — restoration flow screenshot.
- `test-results/events-heritage-upgrade-motion/` — strict modal rerun output location.

## Limits and integration handoff

This is scoped desktop/state evidence. Root still owns the fresh production build and full project-wide regression run. No commits, pushes or external messages were sent. Event/member permissions, event schemas, genealogy generations and branch/chi domain were not changed. Local fixtures and browser storage do not establish backend access control, delivery or AI acceptance. Full accessibility conformance and live Stitch fidelity are not claimed.

Changed sources: `src/features/events/EventParticipantsPage.tsx`, `src/features/events/event-form.css`, `src/features/heritage/HeritagePage.tsx`, `src/features/heritage/RestorationPage.tsx`, `src/features/heritage/heritage.css`, `src/features/heritage/restoration.css`.

New regression file: `tests/e2e/desktop-events-heritage-upgrade.spec.ts`. Shared helper dependency: `src/shared/lib/dialog-backdrop.ts`, supplied by root.
