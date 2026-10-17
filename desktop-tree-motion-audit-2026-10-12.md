# Desktop tree connectors and motion audit — 2026-10-12

## Scope and constraints

User reported incorrect family-tree connectors and requested a more polished interface/motion plus detailed display/logic checks. Fix tree geometry first, then targeted desktop states across features. Keep source composition, local brand/font, feature-first React/TypeScript architecture. Desktop 1280/1440/1920 first; no mobile redesign. Preserve unrelated edits and user data. No external publication or commits.

Do not retry live Stitch access through any workaround; inspect local references and localhost Playwright. Source screenshots are largely invalid; do not claim pixel-perfect equivalence. No fabricated BE, OAuth, payment, email or AI results. No chi/branch domain. Đời differs from bloodline-relative Thế hệ. Manager does not approve genealogy; Member proposes own linked-profile changes; Guest receives public projection.

## Ownership

- Tree specialist: genealogy tree layout/connectors/canvas and tree-scoped unit/browser regression tests. Own genealogy feature and a new dedicated tree E2E file. No shared/app edits.
- Form/content specialist: members/events/heritage visible states and concrete logic/display bugs; feature-only patches and dedicated regression tests. Coordinate if a genealogy helper change is necessary; do not edit genealogy/shared/app.
- Public/admin specialist: desktop auth/home/public/administration display and interaction audit; feature-only patches and dedicated tests. No shared/app edits.
- Root: shared desktop motion/UI primitives, integration, source boundaries, all-project verification and report. Only root edits app/shared.

## Acceptance

- [x] Reproduce tree connector defects; test parent/spouse/multiple-child layouts, zoom/pan/fit/search and selected state. No filter/density control exists in this tree UI; do not invent one during a connector repair.
- [x] Fix verified display/logic defects without inventing business policy.
- [x] Add restrained, non-looping, transform/opacity-based motion with reduced-motion support; preserve usability and focus.
- [x] Inspect fresh desktop screenshots and test interaction geometry, not only page overflow.
- [x] Run build/typecheck, lint, unit, formatting and full Chromium on final code; record exact results and limitations.

Final verification: build/typecheck/lint/format/diff checks passed; 264 unit tests across 43 files passed; Chromium 101 passed / 1 intentionally skipped / 0 failed (3.2 minutes). Details and source limitations: `docs/desktop-tree-motion-verification-2026-10-12.md`.

Skills: app-builder provides the plan/delegation workflow; accessibility audit guides keyboard/focus, semantic names, contrast and reduced motion. The Tailwind-specific baseline-ui was inspected but is not applied as a stack migration: this project uses existing plain CSS and native primitives. No new motion library is necessary for CSS-only polish.
