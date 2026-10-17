# FE-first completion plan — 17 October 2026

User authorization: complete FE before backend integration. Reuse the audited design and feature boundaries; do not redesign the brand or replace working features.

## Current implementation batch

1. Persist project context and priorities for subsequent sessions.
2. Subscription: proposed plans, period selection, simulated orders/renewal and expiry/usage UI. No payment gateway or production entitlement claim.
3. Donations: fictional pledges, declared transfer versus confirmed receipt, review/rejection, privacy and local audit. No real account details or money movement.
4. Extended family records: historical unions, precise child parentage, flexible dates and life events; local proposals/review; explicitly state any separation from the existing graph.
5. Platform console: dedicated global administration login/surface, simulated workspace service state and technical settings, separate from clan-private records and clan-admin permissions.
6. Integrate lazy routes, sidebar navigation, breadcrumbs and public entry links. Check unauthorized direct URLs.
7. Run automated checks and desktop browser verification, inspect actual screenshots and record tested scope.

## Provisional assumptions

- All added business fixtures are fictional. Pricing/quota/settlement examples are presentation data, not final group policy.
- No external upload, actual payment, production OAuth or AI result is created.
- Existing local records and legacy Contributor accounts remain intact.
- New extended family data is isolated until graph/repository migration is tested; never present unrelated data as a switched workspace.
- Use existing dependencies and CSS tokens. Motion must respect reduced-motion and keyboard focus.

## Further completion queue (not implicitly finished by this batch)

- Integrate multiple memberships and per-tree permissions end-to-end with the existing tree and lookup data, not merely an illustrative selector.
- Migrate graph/edit forms to union-based relationships and flexible dates without corrupting existing local records.
- Member requests/outcomes and an administrator correction queue are now implemented at `/requests`. Public signed-in users have an entry link. Legacy anonymous reports stay separate and are not assigned to a guessed owner.
- AI result review/save presentation fixture is implemented separately from the disconnected processing service; it uses only the shipped family-memory sample and private local file storage.
- Compare all new surfaces with the latest available Stitch reference; original 36-screen coverage does not define these newly added screens.
- Sync final actor mapping, policies and business-rule sources with SRS/slides; author/research approval belongs to the team.

## Decision log

- Extend the current feature-first architecture rather than replace it: preserves existing tests and makes the later adapter swap smaller.
- Keep local demonstrations honest instead of fabricating provider success or financial receipts.
- Separate platform and clan powers rather than using Platform Administrator as an implicit clan superuser.
- Add a dedicated platform test account through non-destructive seed migration; leave local registered accounts and legacy contributor identities intact.
- Preserve original graph/edit behavior while exposing extended records honestly. Completing the migration remains necessary before claiming end-to-end multi-tree genealogy.
