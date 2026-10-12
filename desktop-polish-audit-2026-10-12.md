# Desktop fidelity and interaction audit — 2026-10-12

## Scope

Re-check the existing implementation against all 36 local Stitch HTML sources and available local rendered screenshots. Desktop first: 1280, 1440 and 1920px. Preserve original green/gold/cream branding and feature-first React/TypeScript architecture. Do not redesign, expand backend scope, or repeat the completed audit without new evidence.

Most source screenshots are failed-fetch files; use HTML composition and the single valid source screenshot. Live Stitch inspection is unavailable after the browser protocol security boundary; do not bypass it. No full pixel-perfect or WCAG certification claim.

Business rules: no chi/branch domain; stored Đời is distinct from relative bloodline Thế hệ; Manager manages content/events/public website, not genealogy approval or personnel; Member proposes only their own linked profile; independent reviewer; Guest receives public projection only. OAuth/email/payment/AI/server publication remain service integration boundaries.

## Ownership

- Member/genealogy agent: feature source, desktop screenshots, focused regressions, feature-only corrections.
- Events/heritage agent: feature source, desktop screenshots, focused regressions, feature-only corrections.
- Public/auth/administration agent: feature source, desktop screenshots, focused regressions, feature-only corrections.
- Root: shared shell/UI, semantics, focus/reduced motion, integration, tests and report. Shared/app files are root-only.

## Acceptance and progress

- [x] Review each feature group with concrete source/screenshot evidence and current interaction states.
- [x] Fix verified defects and add regression assertions; document intentional source differences.
- [x] Validate shared desktop semantics, keyboard and restrained reduced-motion-aware feedback.
- [x] Run build/typecheck, lint, formatting, unit and project desktop browser regression suite on the final integrated code.
- [x] Report only fresh results, actual fixes and remaining source/service limitations.

Integrated result: build/typecheck, lint and formatting passed; 224 unit tests in 37 files passed; final Chromium run passed 65 tests with 1 intentional skip. See `docs/desktop-verification-2026-10-12.md` for evidence and boundaries. Completion applies to this audit pass, not to server integration, mobile acceptance or full pixel equivalence.
