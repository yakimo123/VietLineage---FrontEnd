# VietLineage working agreement

Read `docs/PROJECT_CONTEXT.md` and `docs/fe-completion-plan-2026-10-17.md` before continuing frontend work.
Read `AI_HANDOFF.md` selectively (see “Token budget” below) for the latest Codex/Claude handoff, backend SHA, verification and unfinished work. Update it after implementation; do not overwrite another tool's dirty files or treat a shared chat link as synchronized source.

- This is Duy's graduation-project frontend, not a disposable mockup. Preserve existing work.
- Since 22 October the app runs on the teammate-owned BE by default (`npm run dev`/`build`, BE Docker stack on 18080); Duy asked that only BE-supported features be built, with “Đang hoàn thiện” for the rest. Frontend-first mock flows remain only for UI regression tests (`dev:mock`/`build:mock` → `dist-mock/`). Read `docs/backend-integration-2026-10-19.md` and `docs/backend-contract-audit-2026-10-19.md` before API work. Keep API/mock adapters and their build outputs separate; no silent fallback.
- Do not infer backend owner/Manager/Platform grants from role names: `/users/me` currently omits capabilities/memberships. Start with the verified account/OTP and read-only native graph workspace. Do not flatten rich BE dates/relationship edges into the old single-spouse fixture model.
- Preserve the existing Stitch cream / forest-green / heritage-gold palette, local Be Vietnam Pro font, original logo and feature-first React + TypeScript + Vite architecture. Desktop comes first.
- Do not call local simulations real OAuth, AI restoration, payment, bank receipt or server authorization. Keep proposed business policies configurable and labeled as provisional.
- Use typed repositories and validation; do not scatter network calls or business storage into components. Include loading, error, empty, permission and persistence-failure states.
- Verify changes with typecheck, lint, unit tests, build and relevant desktop browser tests. Report exact scope and remaining gaps honestly. Do not push or publish without authorization.
- Frontend Git workflow (user instruction, 16 November 2026): push changes to a separate branch, using `codex/` by default. Never push directly to `main`. The user creates the pull request; do not create or merge it automatically.

## Token budget without lowering quality (Duy, 02/11/2026)

Shared by Codex and Claude. Spend tokens on the work, not on re-reading; never skip a check to save tokens.

- `AI_HANDOFF.md` is over 200 KB: never read it whole. Read the top “Cập nhật” line and “Yêu cầu mới nhất của Duy”, list entries with `grep -n '^## ' AI_HANDOFF.md`, then read only the last two entries (plus any entry the task names). Append new entries; do not rewrite old ones.
- Read code by search and line ranges (`rg`, `sed -n 'A,Bp'`), not whole large files. Do not re-read a file you already have unless it changed.
- Command output: print only what decides the next step (`tail`, `grep -E 'passed|failed|error'`). Open a full build or test log only to diagnose a failure.
- Tests: while working, run the unit tests and Playwright specs for the files you touched. Before reporting done, run the seven gates once (`typecheck`, `lint`, `format:check`, `test`, `build`, `build:mock`, `check:api-build`). Run the CI API browser contracts when shared components, routing or the API layer changed, and before a push. Never re-run a check on unchanged code.
- Screenshots only when layout is what is being checked; crop or scale them down. For a meeting video, use one contact sheet of frames plus a speech transcript, not many single frames.
- Replies to Duy: short, in Vietnamese — what changed, check results with numbers, what is left or unchecked. No step-by-step recap.
- One large task per session. When a conversation gets long, write the handoff entry and suggest a new session instead of carrying the old context.
- After two failed attempts at the same fix, stop and report what was tried instead of looping.
- Never cut to save tokens: input validation, error/empty/permission states, a failing test before a bug fix, live checks on the separate H2 test DB for flows that write to the BE, the 1280×720 check for layout changes, the handoff entry, and honest reporting.
