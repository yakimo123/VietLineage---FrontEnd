# Home / public clan logic review — 2026-10-12

## Scope and method

Independent source review of public DTOs, public member/join pages, public configuration, authentication destinations, and frontend role boundaries. Local desktop Chromium against the previous frozen preview on port 5176 was used to reproduce behavior. No live Stitch access or real backend/provider calls. Application source is owned by the Home/clan/root implementation agents; this reviewer added only the dedicated regression file and this report.

## Confirmed defects sent to owners

All four regressions in `tests/e2e/desktop-public-logic-review.spec.ts` failed against the baseline for the expected behavior, after rerunning with approved localhost browser access. Output: `test-results/desktop-public-logic-before-approved`.

1. **P2 — Public member page ignores applied clan display identity and canonical slug.** After applying display name `Dòng họ Nguyễn Đình – Ký ức quê nhà` and slug `nguyen-dinh-ky-uc` through the editor, opening `/public/members/vl-an` still shows the default clan header. Baseline `PublicMemberPage.tsx` supplied no published config to `ClanLayout`, hardcoded the discover title, and constructed links from `familySlug`. The root owner integrated published config and respected hidden tree sections for this page; the identity/link regression and separate hidden-tree regression pass on integration build 1. This is presentation/config consistency, not evidence of leaked private membership data.

2. **P2 — Unsent public report follows navigation to another person.** Open An, type a report about An, then follow the public relative link to Hùng. React reused the baseline page component; the report form and old draft remained open. Submitting would write the current Hùng `publicId` with text originally drafted for An. The root owner isolated profile-local state by public ID and improved error associations/focus return; the navigation regression passes on integration build 1.

3. **P2 — Editor reordering changes only visual CSS order.** Move history above introduction through the editor, apply, and open the public clan page. Baseline DOM still placed history at index 3 after introduction at index 2, so reading/keyboard order differed from the visible configuration. `ClanPage.tsx` previously assigned inline `style.order` in a child-index effect. The clan owner replaced this with config-driven React DOM sorting keyed by section ID; the reordered DOM regression passes on integration build 1.

4. **P2 — Direct section links do not land at their destination after async load.** Opening `/families/nguyen-dinh#pha-he` did not bring the public tree into the viewport within the baseline regression timeout. Native full-route anchors and initial route scroll-to-top did not account for asynchronous content mounting. The clan owner implemented explicit loaded-hash scroll/focus behavior, client-side links, and header offset handling. Both direct URL and profile-to-clan hash navigation now pass viewport positioning and focused-destination assertions on integration build 1.

Additional confirmed content issue sent to the Home owner: static September 20/26 illustrations were described as “Sắp tới” despite the October audit date. Owner relabeled these as an illustrative calendar/sum-up occasion rather than an upcoming real event and removed decorative nonfunctional calendar chevrons. A later asset sweep found only one remaining `stitch-family-memory.jpg` application reference in the public story card; the clan owner was notified that this asset embeds a webpage screenshot rather than a standalone heritage photo.

## Existing boundaries verified, not new feature claims

- Public member fixtures are explicit selected projections, not spreads of private member records. Tests confirm no exact birth date, phone, email, private biography, or private update fallback. Deceased life years are selected public content; living profiles have no exact date.
- Public QR version checks return unavailable on disabled/old versions; existing browser tests cover disable/enable and preview routes. This remains a browser-local mock policy, not server-enforced revocation.
- Clan join writes one canonical pending onboarding request. It preserves relation type, relative and evidence text without duplicating contact/date/address/file data into request storage. Files are explicitly session-only and not uploaded. Pending requests do not grant membership automatically.
- Authentication destinations reject external/ambiguous targets and preserve a public-clan join intent through registration/login/OAuth method switches. New accounts are directed to onboarding instead of private workspace routes.
- Manager mutation policy permits public website configuration/content actions, not clan personnel or genealogy review. Ordinary members/managers propose changes to their own linked profile; they do not gain administrative mutation rights from the public pages.
- Public event dialogs provide illustrative event information and a connection/onboarding link, not a fabricated RSVP success. Real RSVP, OAuth, AI restoration, email, payments and server publication remain disconnected where contracts/configuration are absent.
- No chi/branch domain is reintroduced. Public “Đời” uses stored generation. Public tree connectors represent only explicitly selected parent/spouse facts, not inferred relatives from visual rows.

## Verification

- Focused unit command: `npm.cmd test -- src/features/public/public-repository.test.ts src/features/public/PublicTreeExcerpt.test.ts src/features/auth/schemas.test.ts src/features/auth/onboarding.test.ts src/features/auth/api/oauth-config.test.ts src/features/administration/access.test.ts src/features/members/access.test.ts` — **34 tests / 7 files passed**.
- Baseline regression command: `npx.cmd playwright test tests/e2e/desktop-public-logic-review.spec.ts --project chromium --workers=1 --output=test-results/desktop-public-logic-before-approved` — **4 expected baseline failures**, each identifying an actual product issue above. An earlier restricted-sandbox attempt failed only with `ERR_NETWORK_ACCESS_DENIED`; that attempt is not product evidence.
- After integration build 1: `npx.cmd playwright test tests/e2e/desktop-public-logic-review.spec.ts --project chromium --workers=1 --output=test-results/desktop-public-logic-after-focus` — **5 tests passed in 8.9 seconds**. This reruns the original four issues, adds the hidden-tree CTA/config guard, and additionally checks both hash destinations receive focus. The test file is formatted/linted and frozen for root full-suite verification.
- Final project-wide frozen-build results belong to the root integration report; these focused results do not replace the full Chromium/build/lint/unit checks.

## Limits

The review is scoped to existing local fixtures and frontend behavior, not backend authorization or production privacy certification. Source Stitch screenshot exports are mostly invalid failed-fetch files; no pixel-perfect claim is made. Desktop is primary; mobile behavior is not certified by this review.
