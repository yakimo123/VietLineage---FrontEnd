# VietLineage working agreement

Read `docs/PROJECT_CONTEXT.md` and `docs/fe-completion-plan-2026-10-17.md` before continuing frontend work.
Read `AI_HANDOFF.md` for the latest Codex/Claude handoff, backend SHA, verification and unfinished work. Update it after implementation; do not overwrite another tool's dirty files or treat a shared chat link as synchronized source.

- This is Duy's graduation-project frontend, not a disposable mockup. Preserve existing work.
- Since 22 October the app runs on the teammate-owned BE by default (`npm run dev`/`build`, BE Docker stack on 18080); Duy asked that only BE-supported features be built, with “Đang hoàn thiện” for the rest. Frontend-first mock flows remain only for UI regression tests (`dev:mock`/`build:mock` → `dist-mock/`). Read `docs/backend-integration-2026-10-19.md` and `docs/backend-contract-audit-2026-10-19.md` before API work. Keep API/mock adapters and their build outputs separate; no silent fallback.
- Do not infer backend owner/Manager/Platform grants from role names: `/users/me` currently omits capabilities/memberships. Start with the verified account/OTP and read-only native graph workspace. Do not flatten rich BE dates/relationship edges into the old single-spouse fixture model.
- Preserve the existing Stitch cream / forest-green / heritage-gold palette, local Be Vietnam Pro font, original logo and feature-first React + TypeScript + Vite architecture. Desktop comes first.
- Do not call local simulations real OAuth, AI restoration, payment, bank receipt or server authorization. Keep proposed business policies configurable and labeled as provisional.
- Use typed repositories and validation; do not scatter network calls or business storage into components. Include loading, error, empty, permission and persistence-failure states.
- Verify changes with typecheck, lint, unit tests, build and relevant desktop browser tests. Report exact scope and remaining gaps honestly. Do not push or publish without authorization.
