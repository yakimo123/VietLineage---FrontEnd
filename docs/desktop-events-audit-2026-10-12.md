# Desktop events and heritage follow-up — 2026-10-12

## Evidence and scope

Fresh code/interaction-state review of local Stitch export IDs **3, 4, 21, 27, 30**, feature components and persistence adapters. Compared HTML composition to the corresponding `test-results/desktop-final/.../stitch-{03,04,21,27,30}-1920.png` screenshots from the preceding integrated run. These screenshots are prior-render evidence, not screenshots of this follow-up's final build. Integration/browser verification is owned by the root audit.

All five reference `screen.png` files are failed-fetch placeholders; no pixel-perfect claim is possible from them. No live Stitch/browser workaround was attempted. Desktop composition remains the existing green/gold/cream design; no mobile redesign or cosmetic churn was introduced.

| Screen                | Rechecked desktop composition/state                                                                         | Result                                                                                                                                                |
| --------------------- | ----------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| 3 — Event form        | 2:1 form/preview, basic information, four date/time fields, uploads, agenda, invite selector, draft/publish | No visible overlap in prior 1920 evidence. Corrected storage atomicity and error-description/lifecycle defects below.                                 |
| 4 — Event detail      | Date hero, information/timeline, ceremony photos/materials, attendance preview, location and own RSVP       | Existing composition retained. Removed invitation now removes the old response/count and old recipient's local private visibility together.           |
| 27 — Events           | Four counters, calendar/list, filters, seven-column calendar and side cards                                 | Existing composition retained. Event edits and participant edits now use the same committed state; failed saves do not create phantom calendar cards. |
| 30 — Heritage library | Album rail, toolbar, two-column image cards, personal uploads, metadata/view/delete dialogs                 | Reviewed account-scoped repository/upload behavior and prior rendered evidence; no new verified defect requiring code changes.                        |
| 21 — Restoration      | Upload/options left, original/result comparison right, consent/disconnected states                          | Existing honest disconnected state retained; no fabricated AI result or external image transmission.                                                  |

## New defects fixed

1. **Partial event save on localStorage failure.** The old adapter wrote event records and then invitation responses in two separate writes. A failed second write left a saved event while the form reported failure. Event data and participant lists now commit in one validated `events.state` snapshot. A failed `setItem` leaves the previous snapshot untouched. Legacy keys remain read-only fallback sources so existing user browser data is preserved without deletion. Retained invitees keep their responses; removed invitees and their attendee counts are reconciled at the same commit. This provides local single-tab atomicity, not a multi-user/server transaction guarantee.
2. **Stale nested agenda errors and unassociated descriptions.** Changing the agenda previously deleted only the root `agenda` error; `agenda.0.title` or errors for removed rows stayed visible/invalid. Changes now clear the corresponding field subtree without mutating the previous error object. Invalid event fields, material input and invite group reference stable error IDs through `aria-describedby`, so focused controls can announce their validation message. This is a targeted error-identification/description improvement, not a WCAG compliance certification.

## Verification performed by feature owner

- Focused unit command: `npm.cmd run test -- src/features/events src/features/heritage` — **8 files, 43 tests passed**, including **9 new** atomicity/migration/error-lifecycle cases.
- First sandbox unit run encountered Windows Vitest temporary-cache `ENOENT`; approved unsandboxed focused runs passed.
- Feature-scoped ESLint passed; TypeScript passed after the storage change. Root integration rechecks all subsequent edits.
- Added `tests/e2e/desktop-event-validation.spec.ts`: invalid control focus/descriptions and agenda correction; quota failure leaves the form open without a phantom event. These were prepared for root's rebuilt preview and were not run against stale `dist` by this feature owner.

Intentional source differences remain unchanged: deprecated branch scope is absent; names/dates/counts are consistent fictional records; no hardcoded source attendance, placeholder PDF, invented memorial-person relation, real AI, invitation email, server publication or payment service is claimed.
