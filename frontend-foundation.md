# VietLineage frontend foundation

## Agreed scope

- React, TypeScript and Vite; separate backend integration later.
- User explicitly requests a maintainable large-project structure: feature modules, thin app/router, shared UI/lib/api, strict typing, form validation, API query lifecycle, tests and CI.
- Source reference: Downloads/stitch_vietlineage_conceptual_ui (6).zip.
- Establish shared typography, colors, responsive app layout and route navigation.
- First usable slice: public introduction, explicit demo entry, dashboard, members/details, family tree, relationship search, events/details/RSVP and heritage library.
- Use named fictional demo records and local demo storage; no real OAuth, permissions, payments, AI restoration or server persistence claims.
- Preserve Stitch exports as references outside the application. Broken screenshot exports must not become app assets.

## Implementation

1. Inventory exports and extract design tokens, logo, route map.
2. Create typed domain data/services, shared UI, routing and responsive layout.
3. Implement independent member and event modules plus core public/dashboard pages.
4. Validate type checks, production build and user journeys at desktop/mobile sizes.
5. Add README, environment example, API integration notes and screen coverage map.

## Repository

- Intended remote from supplied screenshot: https://github.com/cohieu1803-debug/VietLineage---FrontEnd.git
- Work locally; do not push until explicitly requested.
- Read any repository instructions before integrating an existing checkout.

## Acceptance

- All visible navigation resolves; no dead placeholder links.
- Demo role and local persistence are identified as demo behavior.
- Search/filter, member detail, relationship result and event RSVP work with coherent records.
- Local font and images; accessible labels, keyboard navigation, responsive navigation.
- npm run check and npm run build succeed, meaningful demo-flow checks pass.

## Module contracts for parallel implementation

- Imports use @/ alias for src/.
- UI: src/shared/ui/index.tsx exports PageHeading({eyebrow?,title,description?,actions?}), Badge({children,tone?:'green'|'gold'|'neutral'}), EmptyState({title,description?,action?}), Avatar({name,size?:'sm'|'md'|'lg'}).
- Common CSS classes: card, card-header, button, button-primary, button-secondary, button-ghost, field, input, select, textarea, form-grid, field-error, muted, eyebrow, badge, table-wrap, data-table, inline-actions, empty-state.
- src/shared/lib/demo-storage.ts exports readDemo<T>(key,fallback,validate?), writeDemo(key,value):boolean. Browser storage only, parse/storage failures handled.
- Members feature owns src/features/members/** and src/features/genealogy/**. Exports MembersPage, MemberDetailPage, MemberCreatePage; members fixture/types; GenealogyPage, RelationshipPage. Member paths /members, /members/:memberId, /members/new, /tree, /relationships. New members are demo additions explicitly labeled.
- Events feature owns src/features/events/** and src/features/heritage/**. Exports EventsPage, EventDetailPage; events fixture/types; HeritagePage. Event paths /events and /events/:eventId. RSVP saved per event in demo storage; local photo uploads session-only.
- Feature pages export named React components from their index.ts barrels, root lazy-loads route modules. Child modules use react-router-dom, lucide-react, React Query as needed.
- Root owns app, shared, auth, dashboard, docs and global styles. Agents may add feature-local CSS files imported by feature index, not global styles.
- Actual API contracts are not provided: adapters/demo repositories must be replaceable; no invented production endpoint contracts or real auth claims.
