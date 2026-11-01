# Durable project context

## Owner and priority

Duy owns the frontend. Lê Quang Hùng is the team leader and works on the backend; do not assign backend implementation to Duy or edit the team's backend checkout during frontend work.

Duy is responsible for VietLineage's frontend; teammates own the backend. On 17 October 2026 Duy explicitly asked to finish the frontend first so he can examine and exercise the interface, then integrate BE and refine contracts later. This is a large graduation project and must be maintained carefully, not converted into a screen gallery.

## Agreed implementation constraints

- React + TypeScript + Vite; feature-owned models, repositories, validation, components and styles.
- Real website entry at Home, normal login and role-aware navigation. No public role-switch bypass.
- Desktop first; maintain basic narrow-screen containment but do not claim full mobile acceptance.
- Follow existing Stitch visuals: cream surfaces, dark green and visible gold accents, shared original tree logo and local Be Vietnam Pro. Keep the family memory image; do not replace it with ceremonial portraits or the user's face.
- Fictional fixtures and browser persistence are explicitly allowed to complete FE interactions before BE. They are not trustworthy accounts, actual money, AI results or production ACLs.
- Provider IDs, endpoints, service-plan fees/quotas, donation settlement and AI provider/cost policies remain team decisions. Proposed UI settings must be labeled and isolated from production entitlements.
- Council did not mandate ten generations or a new mobile application. Do not silently turn those into requirements.
- Platform Administrator is distinct from clan governance. Contributor currently remains a legacy genealogy capability; do not silently migrate/delete accounts before the team settles that mapping.
- Preserve dirty work; do not reset files or push to Git without permission.

## Review 1 completion baseline (17 October audit)

354 unit tests and 32 selected desktop browser regressions passed. The app has substantial local member editing/review/history, relationship lookup, event/RSVP, library and public-profile behavior. However multiple-clan access, historical unions, flexible dates/life events, subscriptions, donation workflow, a separate platform console and actual AI integration were not complete. That audit is not a full production sign-off.

## Subsequent FE-first implementation and pre-push review

The later 17 October batch added `/subscription`, `/donations`, `/family-records`, `/requests`, a separate `/platform` console and an explicitly labeled AI-result presentation fixture. See [FE-first verification](fe-first-verification-2026-10-17.md) for tested behavior and remaining work; do not use the earlier audit paragraph as the current feature inventory.

The subsequent [pre-push review](pre-push-verification-2026-10-17.md) addresses draft loss, cross-tab subscription state, historical receipt amounts, expiry timing, incomplete metrics, corrupt-storage preservation and configurable public-clan text contrast. Keep these regressions and the default Stitch identity. This does not complete the original-tree/multiple-membership migration, provider integrations or approval of business policies.

## Backend integration started — 19 October 2026

Duy supplied `https://github.com/phonglvn21204/VietLineage.git` and asked to continue with FE–BE integration. The backend is cloned as a separate sibling checkout at SHA `9548d34ca370a46eaeef867c9c7e5840ffaa3ca7`; backend source and policy remain teammate-owned and unchanged. This supersedes “BE later” as the current task, without removing mock mode or the previous FE work.

Use [integration handoff](backend-integration-2026-10-19.md) and [source contract audit](backend-contract-audit-2026-10-19.md). Auth now adapts the real JWT/envelope/OTP contract, with memory-only credentials and safe refresh/account-switch handling. `/workspace` reads server-authorized trees, native relationship graph, structured dates and server kinship. `npm run dev:api` selects this mode; mock stays the default and build outputs are separate. Do not claim the remaining legacy UI writes/providers/roles have all been migrated.

## Backend data by default — 22 October 2026

Duy asked to run the app on the backend's real data and keep the FE sample data only for automated tests: `npm run dev`/`build`/`preview` now use the BE (proxy default `127.0.0.1:18080`, the BE Docker stack from `scripts/Start-LocalDev.ps1`), `dev:mock`/`build:mock` keep the sample-data UI for regression tests, `dev:h2` targets the isolated H2 runtime of the live tests. Build only what the BE supports; unsupported areas show “Đang hoàn thiện”. The family tree is the priority: balanced, evenly spaced connectors from the exact parents (see `AI_HANDOFF.md`, chặng 7). The paragraph above about `/workspace` and “mock stays the default” is historical.

The backend exposes no current-user memberships/capabilities; persisted owner ACLs are not the FE Manager/Contributor/Platform model. Do not guess grants or open closed BE sharing/report/banking policies. The local integration evidence uses a fresh in-memory H2 instance plus an explicit loopback SMTP test mailbox accepting fictional addresses only, not real email delivery or a shared/production DB. Preserve Review 1 decisions, Stitch desktop design and the separate old demo checkout.

## Acceptance boundary

FE completion means routes are reachable through normal navigation, every intended local action has feedback and persistence, permissions and edge states are represented, and tests/visual inspection cover the new modules. BE acceptance remains separate: authoritative authentication/ACL, concurrent persistence, payment settlement, messaging, signed media and AI processing. Do not defer missing FE screens to BE or represent proposed policies as approved.
