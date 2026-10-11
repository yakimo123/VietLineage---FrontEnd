# Stitch frontend coverage and visual fidelity

Reference: the supplied local export at `../_stitch_fe_reference_20261002/stitch_vietlineage_conceptual_ui`, associated with Stitch project ID `6034398844746350822`. Initial repair: 2026-10-10; 36-screen frontend coverage update: 2026-10-11. The export, rather than the current online workspace, is the comparison source.

## Scope

All 36 exported screen IDs now have a frontend route or a meaningful state/fixture variant, listed in [the screen map](docs/stitch-screen-map.md) and `src/app/routes/stitch-screens.ts`. The implementation preserves recognizable composition, shared branding, responsive layout and usable mock interactions. This is route/state coverage against the export, not a pixel-by-pixel recreation or a production backend.

## Visual decisions and source assets

The original public, family, member, event, administration and account compositions are represented across the route set. Shared navigation uses the Stitch sidebar composition, approximately 280px desktop width, cream canvas, green/gold accents, local Be Vietnam Pro and consistent brand typography. Mobile layouts adapt the desktop reference instead of retaining its fixed widths.

The logo selected from the homepage export is local at `public/assets/stitch-logo.png` and used by the shared `Brand` component. Homepage/login images are local at `stitch-login-house.jpg`, `stitch-hero-temple.jpg` and `stitch-family-memory.jpg`; Be Vietnam Pro and ceremony images are local too. The source HTML is the main visual evidence: 35 of 36 exported `screen.png` files are invalid image-fetch placeholders, and only the third member-detail screenshot is complete. The export contains other logo URLs, so this selected homepage logo is a consistent application choice rather than a claim that every export had identical branding.

## Deliberate differences

- Fictional records with consistent parent/spouse links replace independent placeholder names and counts. Deprecated chi/nhánh scopes remain removed. `Đời` and relative `Thế hệ` stay distinct.
- `/relationships?view=generations` derives lookup from available parent records; it does not invent missing ancestors. Member-detail exports share a route pattern but use different sample records/states.
- `/events/new`, event edit/participants, member edit/proposals, administration review, notifications, public-page drafts and QR controls work with local mock state. They do not publish, notify, audit or revoke anything on a server.
- Source screens 13–16 are provider handoff UI. The export's simulated Google/Facebook account picker was intentionally not copied; real OAuth must redirect through a backend-approved provider flow. Registration/recovery forms are present, but mock mode sends no email or password change.
- `/heritage/restore` has consent, settings and review controls, then reports the service as unavailable. It never fabricates an AI result or sends an image to a provider. Public member pages use a separate fictional whitelist, not a private member record.

## Verification

Desktop and mobile route/asset/overflow smoke has covered all 36 catalog URLs. The final typecheck, lint, unit, build and Playwright result should be taken from the current verification run, not the historical 14-route repair. Browser smoke shows route rendering and responsive behavior; it cannot prove exact visual equivalence or backend service completion.

## Acceptance

- Every source ID resolves to an intentional route or state, with main layout, source-specific fields where useful, and a coherent shared visual system.
- Mock controls describe local storage and integration-required behavior honestly. Production authorization and public disclosure must be enforced by the backend.
- No pixel-perfect or live-online-Stitch claim is made from the exported HTML and limited screenshot evidence.

See [the architecture](docs/frontend-architecture.md) and [backend handoff](docs/backend-handoff.md) for boundaries beyond the visual implementation.
