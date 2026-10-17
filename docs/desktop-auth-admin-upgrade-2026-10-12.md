# Desktop auth, settings and administration upgrade — 2026-10-12

## Scope and decisions

Incremental changes within the existing Stitch layouts and feature architecture. Cream, forest green, gold and local Be Vietnam Pro remain in use. Work is restricted to `src/features/auth`, `src/features/settings`, `src/features/administration`, this report and a new browser test file. Shared shell/styles and other feature folders are owned by the integrating agent.

The accessibility audit skill guided checks of keyboard operation, control names/descriptions, error focus and dialog recovery. This is targeted browser evidence, not a complete WCAG certification or a pixel comparison against a live Stitch source.

## Confirmed defects corrected

- Login, registration, password recovery and reset validation now focus the first invalid control after its error message is attached. Registration consent and recovery email have explicit linked errors. Password visibility controls expose their pressed state and controlled input.
- Pending authentication freezes the submitted identity, password and remember choice, so a response cannot use a different remember selection made during the request.
- Administration dialogs use their visible heading as the accessible name and support a busy state. Approval, add-person, public preview apply/reset and invitation flows prevent Escape/close during an active save. Inputs and secondary cancellation controls are disabled consistently while saving.
- Approval status tabs now support Left/Right, Home/End, roving Tab focus and a labelled result panel. Filtered empty results provide a direct clear-filter action. A failed profile-proposal query has a retry action.
- Add-person loading or member-query failure no longer appears as a successful empty candidate list. The dialog presents distinct loading/error/retry states and enables selection only when usable.
- Restoring a directly granted permission now restores a clean editor even when the checkbox sequence changed the array order. A failed local write preserves the draft and exposes recovery.

## Visual and motion refinements

Auth errors use a restrained tinted panel and invalid-input treatment. Settings controls have concise accessible names, separate descriptions and a visible gold focus outline around the active choice row. The settings action bar remains available during desktop scrolling. Feedback uses finite 160–180 ms opacity changes; the existing admin drawer translation was removed so dialog controls do not shift during entrance. Reduced motion removes these animations and setting-control transitions.

Reviewed actual screenshots of login validation at 1440, review write failure at 1440, and settings keyboard states at 1440/1920. Content and action controls are readable and fit the desktop viewport. Screenshots captured after focusing lower controls intentionally show the current scroll position. Full-page fixed-sidebar captures can differ from a normal viewport capture.

## Verification

- `npm run typecheck`: passed.
- Scoped ESLint over auth/settings/administration and the new browser suite: passed.
- Scoped Prettier check: passed.
- Scoped Vitest: **12 files / 85 tests passed**.
- New `desktop-auth-admin-upgrade.spec.ts`: **7 Chromium tests passed**, covering validation focus/error associations, pending identity freeze, honest recovery failure, tab keyboard navigation, permission reversal/write recovery, review-dialog failed-write/Escape recovery and settings focus/reduced-motion at both desktop widths.
- Existing scoped browser regression run: **21 of 22 tests passed** on the live Vite development server. It includes approval application/activity, draft-vs-applied public config, join lookup/consent, account isolation, settings rollback, session expiry, linked member restrictions and Manager boundaries. The remaining `product-auth` test expects `/screens` to be unavailable; Vite development intentionally exposes that internal catalog. Rerun this expectation against the fresh production preview during integration. The test was not weakened.

The first sandbox attempts failed before app execution because localhost access was denied and Vitest temporary modules were inaccessible. Approved execution outside the sandbox produced the results above; those environment failures are not application regressions. The temporary isolated Vite server was stopped after use.

Local browser artifacts are under ignored `node_modules/.cache/auth-admin-upgrade-results` and `node_modules/.cache/auth-admin-regression-results`. Integration owns the production build and the final complete suite.

## Business and external limits

Existing repository/access tests preserve independent administrator review, sender identity checks, and Manager-only content/events/public-page scope. Member profile proposals remain restricted to the linked profile. This work introduces no branch/chi domain or alternate role model.

Email recovery/reset, OAuth client configuration, real account verification and administration API contracts remain unavailable. Local recovery errors do not claim email delivery or password changes. Preview apply and committee changes remain browser-local, as stated in the UI. Frontend restrictions and local activity records are not server security or an immutable audit log. Real pending server requests, assistive-technology announcements and full contrast coverage still require environment-specific acceptance once the external contracts exist.
