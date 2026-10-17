# Frontend architecture and team conventions

VietLineage is a standalone React + TypeScript + Vite SPA. Backend is a separate teammate-owned service. This repository does not add a database, API server, real OAuth provider, payment gateway or AI engine.

## Feature-first structure

```text
src/
  app/
    App.tsx                 # Provider composition only
    providers/              # Query client and application-wide providers
    routes/                 # Lazy route tree, guards, 36-screen registry
    layouts/                # Shared authenticated shell
  features/
    auth/                   # Login/register/recovery/OAuth/session/offline accounts
    dashboard/
    members/                # List/detail/create/edit/proposals/QR
    genealogy/              # Family graph and relationship logic
    family-records/         # Extended unions, precise parentage, flexible dates, local review
    requests/               # Member reports/outcomes and correction review queue
    subscription/           # Proposed plans and local simulated order lifecycle
    donations/              # Fictional pledges, reconciliation states and history
    platform/               # Separate platform-service administration console
    public/                 # Public clan, contextual join, public projection
    administration/         # Committee, approvals, activity, page editor
    events/                 # Calendar, forms, detail, participants
    heritage/               # Gallery, uploads, AI request UI
    notifications/
    settings/
  shared/
    api/                    # Typed HTTP transport and normalized errors
    config/                 # Public environment configuration
    lib/                    # Generic storage and local file helpers only
    styles/                 # Tokens, local fonts, shared primitives
    ui/                     # Reusable non-domain UI
  mocks/                    # Explicit development adapters/fixtures
tests/e2e/                  # Browser flows and responsive screen coverage
docs/                       # Architecture, source mapping, BE handoff
public/assets/              # Local reference images and fonts
```

Small features may keep pages/types/repository alongside each other. Split into `pages/`, `components/`, `hooks/`, `api/` when their size warrants it, not merely to add directory depth. Existing typed repositories are the feature boundary; their local adapter may be in `mocks/` or named inside the feature until extracted. Do not scatter domain logic into shared utilities.

## Dependencies and state

- Route/layout composition imports feature public exports; shared modules never import app routing.
- Related features integrate through explicit typed exports (member proposals → administration approvals; published page configuration → public clan page).
- React Query owns async/server-shaped state and invalidation. `useState`/React Hook Form own temporary UI/form state. Avoid a parallel global store for the same records.
- Zod validates user input, persisted development data and HTTP responses. Server must validate again.
- Use `@/` imports, strict TypeScript, no `any` shortcuts, named feature exports and lazy page loading.
- Shared CSS tokens and original local logo/font apply everywhere. Domain CSS uses prefixed classes; do not redefine global colors per page.

## Backend boundary

The team has not provided Swagger/OpenAPI. Local adapters are for FE development, not the production backend. Do not replace adapters piecemeal with arbitrary fetch calls inside components. Agree request/response/error schemas, implement an HTTP adapter behind the same interface, then update feature queries. See [backend handoff](backend-handoff.md).

Auth has a proposed HTTP adapter that requires contract confirmation. Other new domain adapters deliberately report an integration-required error in API mode rather than silently use fixtures. Production release is blocked until all required adapters, authorization and public projection are server-backed.

## Quality gate

`npm run check` runs typecheck, ESLint and unit tests. `npm run build` verifies production bundling. `npm run test:e2e` runs browser tests for desktop and mobile, all 36 reference IDs, broken images and horizontal overflow. New domain changes require tests for validation and state transitions. Screenshots are visual evidence, not a guarantee of pixel-perfect fidelity.

Never commit secrets or `.env.local`. Client-side role guards are UX only. Permission enforcement, session revocation, CSRF protection, approval audit, image disclosure and AI-processing consent must be checked by the backend.

## Product entry and offline account model

The root URL is Home. Registration leads to join onboarding, not an automatically
privileged seed session. Screen catalog access is development-only and opt-in;
it is not the app's navigation model. All normal flows use explicit account
identity, remembered/temporary sessions and role-aware UI.

Offline credentials are salted password verifiers for fictional FE testing only.
Never treat localStorage roles, invitation codes, public projections or local
approvals as an authorization boundary. One seeded clan is currently supported;
new-clan setup requests remain pending until a scoped workspace adapter exists.
Do not render another clan's fixtures as if they belonged to a newly created clan.
