# Desktop public, authentication and administration audit — 2026-10-12

## Evidence and scope

This is a fresh interaction/state review, following the completed 2026-10-11 audit. The local Stitch HTML export is the composition reference; its failed-fetch screenshots cannot establish pixel-perfect fidelity. No live Stitch browser access was attempted.

Source comparison rechecked the committee two-column layout (source 1), two-column provider handoff designs (13–16), credential/recovery form composition (17–20), proposal comparison/filter/confirmation pattern (22), administration overview/activity (23–24), onboarding (28), notifications list/sidebar (29), and public family/contextual join/editor composition (32–33/36). Existing implementation preserves the public Home (31) and separate public member projection (12); private settings (8) were visually inspected without changing another feature's ownership.

Existing rendered 1920px top-of-page evidence was visually inspected for sources **1, 8, 17, 28, 29, 33 and 36**, under `test-results/desktop-final/deep-ui-audit-36-Stitch-ro-02431-ts-and-top-of-page-evidence-chromium/`. These are baseline screenshots from the previous audit, not screenshots falsely presented as newly captured. Fresh browser regression evidence is produced by the integrated project suite.

## Newly found defects and corrections

### Public page editor: broken image content and asynchronous selection

The previous upload accepted files from their MIME/size metadata only. An empty or corrupt file claiming `image/png` could replace a valid gia huy or cover with a broken image. Save/apply was also enabled while FileReader was pending, and an older read could overwrite a draft after cancellation or after choosing a library cover.

- `public-image.ts` rejects unsupported MIME, empty files and files over 2 MB, then actually decodes the raster image before returning its data URL. Read/decode failure preserves the existing preview.
- Each field has an independent request sequence. A superseded upload, discarded draft, removed logo, library choice or unmounted editor cannot apply an obsolete read result.
- Save/apply/reset is disabled while an image is being checked. Cancel remains available to discard the pending selection.
- Pending-image state is announced in the existing save bar; no source layout or design-system change.
- File controls have explicit accessible names for keyboard/assistive tooling and regression coverage.

The browser tests cover empty/corrupt input preservation, pending-save prevention, cancelling a delayed read, saving/reloading a valid image, and library selection superseding a delayed upload. This validates actual raster decoding, not only a mocked metadata predicate.

### Administration CSV: formulas hidden behind whitespace

Activity export escaped direct spreadsheet formula prefixes, but leading spaces, tabs, line breaks or BOM could evade that guard. The administration helper now neutralizes these prefixes before CSV quoting, while preserving benign whitespace/multiline content. This is frontend spreadsheet-export hardening, not a server audit/security guarantee.

### Onboarding: browser-default logout button

Source 28 `code.html:199` defines logout as a small gold text action. The baseline source-28 screenshot instead showed a gray native button: the feature stylesheet targeted `a`, but the working logout control is correctly a `button`. Scoped `.join-identity .text-link` styles now remove the native border/background, right-align the action and restore the source gold/hover treatment. Button semantics, visible focus and real sign-out behavior are retained.

## Deliberate source differences retained

- Deprecated chi/branch scope is not restored from the HTML exports.
- Source 13–16 mock provider pickers are not copied into a real authentication UI. Shared two-column composition/brand remains; the provider owns account selection, and the FE clearly reports missing OAuth configuration.
- Recovery does not claim email delivery or a valid recovery token without a service response.
- Member/QR public content remains an explicitly selected projection. No contacts, full living-person dates or internal profile fallback are introduced.
- Manager content/event/website permissions remain separate from clan administration and independent genealogy review.
- Local preview application, invitation fixtures, pending join requests, notification preferences and activity records are not described as completed server operations.
- No additional animation or decorative redesign was added to these screens: the fixes address real state/data integrity and one verified source-style defect.

## Verification

- Focused unit command: `npm.cmd run test -- src/features/administration/public-image.test.ts src/features/administration/repository.test.ts` — **31 passed / 2 files**.
- Focused files formatted with project Prettier.
- New desktop browser regressions: `desktop-public-editor-images.spec.ts` (3 cases) and `desktop-onboarding-style.spec.ts` (1 case), at 1440px. Integrated build/browser run is coordinated by the root audit; consult the final integration report for actual results rather than treating their presence as a pass.
- The library-tile case initially used a brittle exact button-name locator despite the tile containing both image alt and visible title. The test-only locator was corrected to the scoped button's visible text. Its isolated approved localhost rerun passed **1/1**, output `test-results/desktop-public-image-retry-approved`; no application rebuild was needed for that test correction. The initial sandboxed rerun failed at network access before exercising the UI, so it is not counted as a product regression.

Mobile optimization, complete live reference imagery, backend authorization/contracts, provider OAuth IDs, email delivery and server publication remain outside this desktop pass.
