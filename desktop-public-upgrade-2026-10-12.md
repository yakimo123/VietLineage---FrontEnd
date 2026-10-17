# Home and public clan desktop upgrade — 2026-10-12

## Scope

Improve the Home and public clan experience, fix reproduced rendering/interaction defects, and add intentional, polished motion while preserving the exported Stitch composition and existing green/cream/gold local branding. Desktop at 1280/1440/1920 first, no unrelated mobile redesign. Preserve existing dirty tree fixes. No external publication, commit, or new backend claims.

Use local Stitch exports and localhost browser evidence only; do not retry previously blocked live Stitch access through another route. Invalid source screenshots do not permit pixel-perfect claims.

Business boundaries: no chi/branch domain; Đời is stored and Thế hệ is bloodline-relative; Manager manages content/events, not genealogy approval; Member proposes linked-profile changes; Guest sees only approved public projections. Authentication, joining, RSVP, payment, OAuth, and AI must stay honest about local fixtures versus server integrations.

## Ownership and sequence

1. Home specialist: baseline screenshots, inspect Home composition/illustrations/links, implement Home-only layout/polish and regressions. Own HomePage.tsx/home.css and a dedicated Home test file.
2. Public clan specialist: baseline screenshots, fix public clan layout/nav/sections/dialog states and public-only display/motion. Own clan public files/clan.css and dedicated public-clan tests, not Home/shared.
3. Root: reusable progressive motion primitive and tests, integration/shared issues, accessibility and full project verification. Publish the motion contract to specialists before they use it.
4. Independent reviewer after integration: read-only business/logic review of public/auth/visible controls and changed code; no overlapping edits.

## Acceptance

- [x] Reproduce concrete display defects and inspect desktop before/after images.
- [x] Fix Home/public clan layout and ensure loaded images, local font, readable long/empty content, useful routes and privacy-safe public data.
- [x] Motion adds one-time scroll reveals and meaningful hover/focus feedback without infinite loops, parallax, hidden content without JS, keyboard interference, or reduced-motion movement.
- [x] Add targeted regressions for actual geometry, motion cancellation/reduced motion, anchors and interactions.
- [x] Run build, typecheck, lint, formatting, unit and full Chromium on the final build; record exact results and remaining limits.

Final verification: 278 unit tests / 44 files; 123 Chromium passed, 1 mobile-only test skipped; build/typecheck/lint/format/diff checks passed. Interactive reveals fade in place to keep hit targets stationary during pointer-down/focus/pointer-up; non-interactive artwork may translate. See `docs/desktop-public-upgrade-verification-2026-10-12.md` for evidence and remaining limits.

Skills: app-builder guides planning/delegation; accessibility audit guides keyboard/focus, semantics, contrast and reduced motion. Do not claim full WCAG conformance without an appropriate complete audit.
