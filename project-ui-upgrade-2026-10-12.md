# VietLineage — project-wide desktop UI and motion upgrade

## Request and scope

Duy requests a plan before execution, an overall UI/motion upgrade and careful display/business-logic verification for the graduation frontend. Continue React/TypeScript/Vite and the feature-based architecture. Keep Stitch's cream/forest-green/heritage-gold identity and approved screen composition. Desktop first (1440 and 1920); do not introduce a mobile redesign or replace the application with a demo catalog.

## Product invariants

- Home is the public entry point. Keep normal login/registration routes and preserved intended destinations.
- Do not add branch/chi domain, filters or permissions from obsolete export examples.
- Stored Đời is distinct from bloodline-relative Thế hệ; neither age nor marriage determines generation. All member/profile/tree/relationship views use the shared graph.
- Manager handles content, events and public website, not genealogy review or permission administration. Members propose their linked profile; contributors propose; independent administrators review without self-approval.
- Public pages use approved projections, not private DOB/contact data. Do not use Duy's face in imagery.
- Backend contracts, OAuth IDs and real delivery/payment/AI are unavailable. Keep local fixtures and honest UI descriptions; do not claim frontend guards are server security.

## Sequence and ownership

1. **Inventory and baseline (root):** read existing architecture, screen registry and prior evidence. Preserve all dirty work. Inspect actual desktop screenshots and route/state tests, not isolated crops alone.
2. **Shared foundation (root):** consistent focus, controls, validation, readable typography, loading/empty/error states and short purposeful feedback. Reuse local fonts/assets and existing primitives. Avoid layout-moving entrance animations on clickable controls/tree ports; respect reduced motion and cancellation.
3. **Module work in parallel where available:**
   - Events + heritage: calendar/list/detail/RSVP/forms/participants/library/restoration UI; safe empty/error/loading and clear local-state labels. Own only these feature folders and new focused tests/report.
   - Auth + settings + administration: consistent auth/onboarding header/forms, settings/edit/review UI and contextual feedback. Own only these feature folders and new focused tests/report.
   - Members + dashboard + notifications: dense list/profile/form/dashboard/notification hierarchy and interaction consistency. Own only these feature folders and new focused tests/report.
   - Root owns shared styles/UI/app shell, genealogy and already upgraded public surfaces. Do not overwrite existing public/tree changes.
4. **Integration and regression (root):** build, lint, typecheck, unit tests, targeted keyboard/motion/state tests, all 36 catalog URLs and full desktop Chromium suite. Capture meaningful 1440/1920 screenshots; inspect actual content/ports and internal clipping. Fix observed failures, do not weaken tests to hide defects.
5. **Handoff:** update coverage/evidence report. Distinguish route smoke, tested business journeys, visual inspection and external-service gaps. No pixel-perfect/live-Stitch or complete WCAG claim without corresponding evidence.

## Acceptance checklist

- [x] Shared controls, typography and focus are coherent without changing approved page structure.
- [x] Motion is purposeful, finite and does not shift hit targets or tree geometry; reduced-motion stays usable.
- [x] Auth/onboarding, dashboard, members, tree/relationships, events, heritage, notifications, settings and administration audited and recorded.
- [x] Public/Home changes from the preceding verified work remain intact.
- [x] Core state/permission/privacy regressions pass; errors and empty states give usable next actions.
- [x] Fresh build/typecheck/lint/unit and desktop E2E results recorded with exact totals.
- [x] Remaining backend and source-reference limitations clearly reported.

## Execution notes

This is a project-wide audit and incremental implementation, not proof that every conceivable interaction has production acceptance. Change only confirmed defects and concrete visual consistency improvements. If agents are unavailable, root continues serially and narrows claims to actual work performed.

## Integration outcome

Completed the scoped incremental pass. Fresh production Chromium run: 148 passed, 1 mobile-only case skipped, 0 failures (4.1 minutes); all 36 source routes checked. Fresh unit run: 283 passed in 45 files. Typecheck, lint, formatting, build and whitespace checks passed. Final evidence and qualifications: `docs/project-ui-upgrade-verification-2026-10-12.md`. No commit/push/deploy performed.
