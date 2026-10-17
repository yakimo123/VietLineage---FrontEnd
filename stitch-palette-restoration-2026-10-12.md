# Restore Stitch imagery and heritage palette

## User request

Restore the previous family photograph in Home's image-comparison section and bring back the missing gold accents throughout the frontend, using the supplied Stitch export as evidence. Preserve working interactions and prior correctness fixes. Desktop first.

## Plan

- [x] Compare the existing palette and component roles with the local Stitch HTML/design references; record concrete discrepancies.
- [x] Restore `stitch-family-memory.jpg` and keep the comparison explicitly illustrative, not an actual AI result.
- [x] Restore coordinated gold/green/cream tokens and scoped accents without recoloring unrelated semantic states or undoing functional fixes.
- [x] Verify representative desktop pages, loaded assets, contrast-sensitive text and interaction regressions; run source checks and build.
- [x] Record the exact changes, evidence and verification limits.

## Ownership

Root owns Home/public, shared tokens/styles, integration and tests. Parallel reviewers inspect auth/admin/settings, members/dashboard/notifications, and events/heritage/genealogy. Review is read-only first; implementation ownership will be assigned after palette decisions.

## Acceptance

- Home comparison uses the previous family image, not the ceremony photo.
- Decorative warm gold and legible gold text are distinct, consistently used roles.
- Stitch green/gold/cream identity is recognizable across representative screens.
- Existing permissions, mock-service boundaries, geometry and keyboard fixes remain intact.
- No claim of pixel-perfect comparison with the inaccessible live Stitch project.

## Completion — 2026-10-13

Implemented the scoped restoration and preserved saved public-page customization. Production Chromium: 156 passed, 1 intentionally skipped mobile-only case, 0 failures. Unit: 284 passed across 45 files. Build/typecheck, lint, formatting and whitespace checks passed. See `docs/stitch-palette-restoration-2026-10-13.md` for source references, screenshots, commands and limits.
