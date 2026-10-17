# Home family illustration containment follow-up

User supplied a cropped family illustration showing the first sibling cut at the left edge. Check the actual localhost rendering before assuming the cropped image itself proves a full-page defect. Scope: Home large and compact illustrations only; keep current design, genealogy meanings, motion and unrelated dirty files.

1. Reproduce geometry at desktop widths, browser zoom-equivalent widths and constrained illustration containers; inspect sibling containment and centering rather than only connector continuity.
2. Fix confirmed internal clipping or alignment with layout-derived sizes, not hiding overflow to mask the issue.
3. Add a regression that fails on the reproduced condition and verify large/compact connector ports plus complete node bounds.
4. Build and run proportional Home/public motion tests; inspect final screenshots. Do not claim full-project verification from the scoped run.

Root owns Home CSS, implementation and geometry regression. A reviewer may inspect existing source/tests read-only and report missed internal containment conditions.

## Result

- No application source change: the actual full illustration frame does not reproduce the left-edge clipping visible in the supplied crop.
- Added `tests/e2e/home-family-containment.spec.ts` to check full parent/child node bounds, equal child sizes and centering for both large and compact illustrations at 12 viewport widths from 1920 to 320 pixels.
- Scoped Chromium run: 1 passed. ESLint for the new regression and project TypeScript check passed. The previous full-suite result is not counted as a new run.
- Inspected the full 1440-pixel viewport illustration screenshot: all five nodes and connector ports are visible, with symmetric child placement. Arbitrary host-container widths and browser zoom were not independently exercised; viewport resizing alone is not equivalent to every zoom configuration.
- A read-only delegation was attempted but unavailable because of agent capacity. Root performed the inspection.
- Ask which visual detail the user intends to change before altering a layout that currently passes the measured conditions.
