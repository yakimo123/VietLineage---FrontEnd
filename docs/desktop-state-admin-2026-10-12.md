# Auth, public and administration state audit — 2026-10-12

## Scope

New desktop state checks after the preceding fidelity pass. Existing feature-first files and Stitch green/gold/cream composition remain in place. No backend, OAuth provider integration, deployment or live Stitch access was performed.

The app-builder workflow guided the scoped implementation; accessibility audit guidance directed field-error associations, modal focus boundaries and returning keyboard users to the initiating control. This is not a complete WCAG certification.

## Verified changes

- Editing an invitation code now removes its old successful result and clears consent. Changing a clan-name/province query removes the old search result. Reopening invitation confirmation requires fresh consent.
- Copy/QR actions in the public-page editor now use the applied slug. An unapplied draft URL is separately explained, avoiding a QR or shared link to a page that does not exist yet. Saving a draft alone does not alter the applied link.
- Administration dialogs keep Tab/Shift+Tab within their controls. A browser regression exposed that conditionally unmounted dialogs did not return focus on Escape; cleanup now restores their connected opener after teardown, without stealing focus from another open modal.
- Clan-join field and file-validation errors now have stable IDs and `aria-describedby`; radio controls share the error description without duplicate element IDs.
- Canonical local join requests retain the selected relationship type and public relative alongside the existing relationship/evidence description. No additional phone, exact birth date, email, residence or document copies are persisted.
- Public join date validation and the date input maximum now use the shared local-calendar helper. A current date just after midnight in UTC+7 must not be rejected because UTC is still yesterday.

## Existing boundaries explicitly rechecked

- `AppRoutes` already keys onboarding screens by account ID. Redundant feature-level remount wrappers considered during investigation were removed. The cross-tab account test is a regression check of that existing boundary, not a claim that this pass discovered an unprotected account-data leak.
- Section-content editing already clones the selected section; Escape/Hủy must discard the modal edit without changing the saved draft.
- Public member data remains a separately selected fictional projection. Request success remains explicitly local/pending; it does not grant a profile, membership or elevated role.

## Verification

- Focused ESLint: passed.
- Focused unit run: 36 tests in 3 files passed (`public-repository`, `onboarding`, `administration/repository`). The initial sandbox execution had an SSR temporary-file ENOENT infrastructure failure; the approved rerun passed.
- Scoped Chromium outcome on the final rebuilt application: **6/6 passed** in the root integration run at `test-results/desktop-state-final`. These are six cases from `tests/e2e/desktop-auth-admin-state.spec.ts`, not an additional independent run to add to the total. Coverage: stale lookup/consent, remembered-account transitions, applied links/QR, cancel/focus restoration, associated errors and local-midnight date validation. Root owns the overall suite result.
- First integrated browser run: three failures were investigated separately — one ambiguous status test locator, one real modal focus-return defect, and one date test missing authentication for the protected join route. Test locators/setup and modal cleanup were corrected before the fresh rerun.
- Direct visual review of final 1440px evidence: `desktop-auth-admin-state-p-99ec4-nd-dialog-keyboard-boundary-chromium/public-section-draft-dialog-1440.png` and `desktop-auth-admin-state-c-7c4d8-and-no-duplicated-radio-IDs-chromium/clan-join-invalid-1440.png`, both under the final output directory above. Dialog controls, focus ring, two-column invalid form, inline errors and footer fit without observed overlap or horizontal clipping. Native date/file controls retain browser-localized chrome; their labels and errors are provided by the app.

## Remaining limits

No real email, OAuth, multi-user authorization or server publication is asserted. Backend must enforce identity, roles, public projections and validation independently. Source screenshots remain incomplete; this pass does not claim 100% pixel equivalence. Desktop is in scope; mobile remains deferred.
