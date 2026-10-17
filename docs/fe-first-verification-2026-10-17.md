# FE-first implementation verification — 17 October 2026

## User direction

Duy owns FE for this graduation project. Complete the interface and local interactions first; teammate-owned backend integration follows later. Durable context is in `PROJECT_CONTEXT.md` and `AGENTS.md`. Keep the existing Stitch brand and feature-first architecture, not a demo screen catalogue.

## Delivered in this batch

| Surface             | Working local behavior                                                                                                                           | Explicit boundary                                                                                                                                        |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/subscription`     | Plan/cycle comparison, checkout, pending/activate/cancel, renewal, orders, expiry preview                                                        | Proposed fictional prices/quotas, no real payment or global entitlement enforcement                                                                      |
| `/donations`        | Campaigns, pledge/report, admin request-more/confirm/reopen, cancellation, filtered ledger and atomic history                                    | No money custody, bank details, transfer, receipt or refund service; direct-to-clan policy remains a proposal                                            |
| `/family-records`   | Multiple historical unions, child-to-parent mapping, exact/year/unknown dates, life events, tree-scoped fixtures, proposals/review and snapshots | Separate from original graph/repository. Does not rewrite existing tree connectors or lookup. Unknown person IDs do not silently open a different person |
| `/requests`         | Own reports/cancellation/history/outcomes, own structured proposals before/after, Clan Admin queue/reasons                                       | Accepting a report does not apply free text to genealogy; anonymous legacy reports remain separate                                                       |
| `/platform`         | Separate login/workspace, service-state metadata, reasoned changes and versioned local log                                                       | No implicit clan-private permissions, actual tenant suspension or provider operation                                                                     |
| `/heritage/restore` | Separate sample result review, comparison, accept/reject/download, consented private IndexedDB save and duplicate prevention                     | Uses the shipped family-memory image only, not an AI output or an uploaded user image. Actual AI remains disconnected                                    |

Navigation, lazy routes, breadcrumbs and entry links are integrated. Existing local accounts and records were preserved. The new fictional `platform@example.test` account has no clan/profile assignment; it uses the documented test password. Contributor is retained as a legacy role pending team mapping, not silently deleted.

## Verification

- TypeScript and production build: passed.
- ESLint and full Prettier check: passed.
- Unit suite: **430 passed / 63 files**, serial workers with workspace TEMP to avoid sandbox temporary-cache ENOENT. The initial cache error was environmental, not an assertion failure.
- Entire Chromium project against production preview: **297 passed / 4 skipped / 301 selected**, no retries, approximately 6.5 minutes.
- Skip reasons: three API-session tests require a separately configured API-mode fixture server; one mobile-menu test is mobile-only. They are not business failures concealed by new skips.
- After fixing the donation amount's accessible label, donation and new surface regression subset: **6/6 passed**. Full desktop run also includes the fix.
- Inspected actual screenshots of subscription, donations, extended records, requests and platform; new tenant surfaces captured at 1440×1080 and 1920×1080. No page-level horizontal overflow in those checks.
- A final cosmetic correction removes native button chrome on platform metric links. Rebuilt production and reran the new-surface subset: **4/4 passed**, with updated screenshots.
- `git diff --check`: clean. No commits, pushes, external publishing, actual payment or AI processing.

Artifacts are local ignored test files in `test-results/fe-first-full-desktop-2026-10-17` and `test-results/fe-first-final-targeted-2026-10-17`. They are not guaranteed to be present in a fresh clone. Shared fonts/logo/cream-green-gold tokens remain unchanged.

## Remaining FE work (do not label as BE-only)

1. Migrate the original tree/edit/relationship modules to the union/flexible-date model and real multiple-membership contexts; current extended records are a separate local workflow.
2. Settle legacy Contributor mapping with the team and verify effective account-role assignment, not merely committee-position checkboxes.
3. Decide and then enforce approved subscription entitlements and expiry behavior consistently in FE. Current sample plan limits do not constrain the original tree/AI modules.
4. Decide donation recipient/responsibility/correction policies; implement any additional agreed screens without presenting fictional ledger states as bank evidence.
5. Keep business-source research, competitive evidence, AI experiments/provider costs and SRS/slides aligned with the team's approved policies. UI mocks are not evidence those decisions are completed.
6. Complete production adapters only after BE contracts exist. Actual auth/OAuth, server authorization, media, notifications, money settlement and AI remain separate integration acceptance work.

The added interfaces use React composition, typed repositories, local validation, reusable tokens and restrained reduced-motion-aware feedback. Skills informed these patterns; brand-specific product conventions take precedence over generic redesign defaults.
