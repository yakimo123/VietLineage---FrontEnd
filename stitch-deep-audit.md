# Stitch deep UI and product audit — 2026-10-11

## Scope

Review all 36 source designs against the current React implementation, using the supplied Stitch export and the online project if accessible. Preserve green/gold/cream identity, local original logo and Be Vietnam Pro. Do not copy fake OAuth pickers, obsolete branch scopes or unsafe disclosure from source mockups.

User authorizes UI/logic corrections and restrained motion, not a redesign or backend implementation. Source chat business constraints: branch/chi model removed; đời and relative thế hệ distinct; clan administrators, managers/contributors, members and public guests have different authority; OAuth/email/AI require services not yet supplied.

## Work streams

1. Member/genealogy: source composition, profiles/forms/list/QR/relationship lookup, family semantics, validation and permissions.
2. Events/heritage: source composition, calendar dates, list/detail/forms/RSVP/materials/AI consent and personal data handling.
3. Public/auth/admin/settings/notifications: source composition, common brand, actor-specific actions, form logic and approval workflow.
4. Root: shared shell/UI, keyboard/focus/reduced motion, responsive checks, source inventory, integration and regression evidence.

Ownership is per feature; root owns shared/app files. Changes must be evidence-backed and keep existing user work.

## Acceptance

- Record individual source-screen review, concrete corrections and intentional differences.
- No broken assets, horizontal page overflow, clipped controls, misleading success or inaccessible closed mobile drawer.
- Tests cover found regressions and critical role/data invariants; run typecheck, lint, formatting, unit, build and desktop/mobile browser checks.
- Handoff distinguishes verified local export fidelity from any inaccessible live project; no pixel-perfect claim without evidence.

## Status

- [ ] Reference access and inventory
- [ ] Feature-specific review and corrections
- [ ] Shared UX and motion corrections
- [ ] Integrated verification and evidence
