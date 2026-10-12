# Stitch frontend coverage and visual fidelity

Reference: the supplied local export at `../_stitch_fe_reference_20261002/stitch_vietlineage_conceptual_ui`, associated with Stitch project ID `6034398844746350822`. Initial repair: 2026-10-10; deep audit: 2026-10-11. All 36 source HTML files were inspected. The live project was also partially accessible during this audit: Home/public-clan composition and the Heritage Root palette/font were checked. The new ZIP export did not complete; subsequent browser inspection was blocked by the tool's protocol security check. The local export remains the complete screen inventory. This is not a complete visual review of the current online project.

## Scope

All 36 exported screen IDs now have a frontend route or a meaningful state/fixture variant, listed in [the screen map](docs/stitch-screen-map.md) and `src/app/routes/stitch-screens.ts`. The implementation preserves recognizable composition, shared branding, responsive layout and usable mock interactions. This is route/state coverage against the export, not a pixel-by-pixel recreation or a production backend.

## Visual decisions and source assets

The original public, family, member, event, administration and account compositions are represented across the route set. Shared navigation uses the Stitch sidebar composition, approximately 280px desktop width, cream canvas, green/gold accents, local Be Vietnam Pro and consistent brand typography. Mobile layouts adapt the desktop reference instead of retaining its fixed widths.

The logo selected from the homepage export is local at `public/assets/stitch-logo.png` and used by the shared `Brand` component. Homepage/login images are local at `stitch-login-house.jpg`, `stitch-hero-temple.jpg` and `stitch-family-memory.jpg`; Be Vietnam Pro and ceremony images are local too. The source HTML is the main visual evidence: 35 of 36 exported `screen.png` files are invalid image-fetch placeholders, and only the third member-detail screenshot is complete. The export contains other logo URLs, so this selected homepage logo is a consistent application choice rather than a claim that every export had identical branding.

## Deliberate differences

- Fictional records with consistent parent/spouse links replace independent placeholder names and counts. Deprecated chi/nhánh scopes remain removed. `Đời` and relative `Thế hệ` stay distinct.
- `/relationships?view=generations` restores the selected-member panel, paternal/maternal tabs, three summaries, lineage/explanation columns and same-generation table, using available parent records rather than invented ancestors. Member-detail variants share a route pattern; the editable personal composition appears only on the current account's linked record, and deceased records open the memorial/biography composition.
- `/events/new`, event edit/participants, member edit/proposals, administration review, notifications, public-page drafts and QR controls work with local mock state. They do not publish, notify, audit or revoke anything on a server.
- Source screens 13–16 are provider handoff UI. The export's simulated Google/Facebook account picker was intentionally not copied; real OAuth must redirect through a backend-approved provider flow. Registration/recovery forms are present, but mock mode sends no email or password change.
- `/heritage/restore` has consent, settings and review controls, then reports the service as unavailable. It never fabricates an AI result or sends an image to a provider. Public member pages use a separate fictional whitelist, not a private member record.
- A `manager` manages content, events and the public website, not genealogy approvals, clan permissions or administration history. Those remain administrator operations. Committee office labels do not grant system account roles.

## Verification

Desktop and mobile route/asset/overflow smoke has covered all 36 catalog URLs. The expanded audit adds multiple viewport widths, local font readiness, native mobile navigation focus/Escape behavior and checks for overlapping event date/time controls. Results and precise completed scopes belong to [the current verification report](docs/deep-ui-verification-2026-10-11.md), not historical repair totals. Source-specific evidence and deliberate differences are recorded in [members/genealogy](docs/audit-members-genealogy.md), [events/heritage](docs/audit-events-heritage.md) and [public/auth/administration](docs/audit-public-admin.md).

`/screens` is a development-only comparison aid, available only when `import.meta.env.DEV` and `VITE_ENABLE_SCREEN_CATALOG=true`. It is absent from release routing and normal user navigation. The website starts at Home and uses credential-checked local login, not a mock-entry bypass.

## Acceptance

- Every source ID resolves to an intentional route or state, with main layout, source-specific fields where useful, and a coherent shared visual system.
- Mock controls describe local storage and integration-required behavior honestly. Production authorization and public disclosure must be enforced by the backend.
- No pixel-perfect, full live-online-Stitch comparison or full accessibility certification is claimed from the source inspection, partial live evidence and automated browser checks.

See [the architecture](docs/frontend-architecture.md) and [backend handoff](docs/backend-handoff.md) for boundaries beyond the visual implementation.
