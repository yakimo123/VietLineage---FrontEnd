# VietLineage 36-screen frontend scope

## User scope

The React + TypeScript + Vite frontend now maps all 36 screen IDs from the supplied Stitch export to routes or meaningful variants/states. Backend is another teammate's responsibility. The UI preserves source composition, shared branding, responsive behavior and functional navigation without treating mock persistence as backend security, OAuth, notification delivery, publishing or AI processing.

## Architecture

- `src/app`: routing, providers, layouts, global startup.
- `src/features/<domain>`: pages, components, hooks, schemas, types and API/repository adapters belonging to that feature.
- `src/shared`: reusable UI, HTTP client, configuration, generic utilities and tokens.
- `src/mocks`: explicit development fixtures/adapters, never mixed into HTTP transport.
- `tests`: integration/E2E; unit tests alongside pure feature logic.
- `docs`: screen inventory, backend contract, architecture and verification.

Retain the established feature-first structure; do not introduce Next.js, server code, redundant abstraction layers, or an unrelated visual design. Backend endpoint paths remain provisional until the team supplies its contract.

## Work packages

1. Auth: login/register/recovery forms and Google/Facebook handoff/callback UI; no copied provider account picker or fake email delivery.
2. Administration: overview, committee/permissions, local approvals, activity history and public-page draft/apply.
3. Members/public: edit proposal, QR, separate public projection, family page and contextual join request.
4. Events/heritage: create/edit/participants, RSVP, library, notifications and AI request/settings/review UI that reports the missing service.
5. Foundation: lazy route tree, 36-ID registry, mock/API boundary, accessible error/loading states and BE handoff documentation.
6. Verification: desktop/mobile route/asset/overflow smoke for all 36 catalog URLs, plus current typecheck/lint/unit/build/E2E gate before delivery.

## Acceptance

- Every Stitch source ID has an active frontend route or justified variant/state, with provider/service limitations labeled where applicable.
- Source-specific fields and main layout retained, shared font/logo/tokens used, no deprecated branch scopes.
- Form validation, empty/error/loading/success states and local mock interactions where appropriate; no simulated AI result or server success.
- Production auth, authorization, public disclosure, notifications, AI and uploads require BE integration; frontend cannot enforce these alone.
- No secrets, personal photos, GitHub push, or deployment without request.

## Progress

- [x] Preserve all 36 source identifiers in `docs/stitch-screen-map.md` and `src/app/routes/stitch-screens.ts`.
- [x] Implement the 36 route/state mappings, including dedicated event creation, administration, public family/QR and auth handoff pages.
- [x] Keep fictional mock adapters separate from the transport. API mode does not silently serve mock records for unmapped domains and remains explicitly incomplete.
- [x] Record [frontend architecture](docs/frontend-architecture.md), [BE handoff](docs/backend-handoff.md) and [visual differences](stitch-fidelity.md).
- [x] Exercise 36 catalog URLs on desktop/mobile for route rendering, assets and horizontal overflow.
- [x] Record the final integrated check/build/E2E run in [verification evidence](docs/verification-2026-10-11.md); production services remain separate BE work.
