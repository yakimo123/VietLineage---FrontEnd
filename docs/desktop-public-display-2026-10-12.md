# Desktop public display audit — 2026-10-12

## Scope and evidence

This pass addresses visible public-page/editor defects alongside the larger private genealogy connector audit. It does not redesign the source composition. The existing local Stitch HTML export for public pages and the editor remains the reference for section hierarchy, green/gold/cream styling and Be Vietnam Pro branding. Most exported screenshots are failed-fetch files, so no pixel-perfect claim is possible. No live Stitch access was attempted.

App-builder guidance kept implementation scoped to existing feature files. Accessibility audit guidance directed keyboard behavior and reduced-motion checks; this is not a full assistive-technology/WCAG certification. Desktop is primary; existing small-screen fallback sizing is retained rather than optimized in this pass.

## Reproduced defects and changes

- Public genealogy excerpt: two center lines started/ended between cards, without spouse or sibling rails. The final node was centered between siblings, obscuring that An is Hùng's child. `PublicTreeExcerpt` now has explicit spouse/parent connectors with separate card ports, a shared sibling rail, An under Hùng only, and a concise textual relationship explanation. Four edges are checked against the selected public fixtures. Lan → Hà is deliberately not inferred from the visual couple, nor is Hà → An. No private DTO, date of birth, contact or unpublished profile is included. Đời comes from the stored public record, not age or marriage arithmetic.
- Public editor preview: a valid maximum-length unbroken name, slogan or hometown was clipped horizontally. These fields now wrap inside the preview, public header, hero and statistics cells without removing text or using ellipsis for essential identity.
- Public story/event dialog: Shift+Tab from its first control could move outside the control cycle. The dialog now uses the shared tested focus-cycle utility; Escape still closes and native focus restoration is preserved.
- Auth/provider screenshots exposed a missing global `.sr-only` utility: external-tab hints were being rendered as visible repeated text. The shared-style owner restored the visually hidden utility; this scoped audit now asserts its computed hiding styles on registration/provider screens. The dialog date icon also has a dedicated 8px text gap.
- Home: call-to-action hover still translated under reduced-motion preference. Its existing 1px hover treatment now runs only when motion is allowed. The existing comparison-slider focus ring is preserved and regression-checked. Navigation/footer color feedback remains a restrained 160ms transition when motion is allowed; no moving genealogy cards or automatic loops are introduced.

## Verification record

- Before-fix scoped Chromium: four targeted cases failed. Direct visual inspection of `test-results/desktop-public-display-before/.../public-tree-1440.png` confirmed the dangling lines; `.../public-editor-long-1440.png` confirmed clipped name/slogan/hometown. Dialog focus and reduced-motion failures were confirmed by browser assertions.
- Focused typecheck and ESLint passed after implementation.
- Focused unit tests: **16 passed in 3 files**, including three new excerpt projection/relationship/stored-Đời cases. An initial sandbox SSR temporary-cache ENOENT was an infrastructure failure; the approved rerun passed.
- Final rebuilt application at `http://127.0.0.1:5176`: **5 Chromium cases passed (12.1s)** with one worker using `desktop-public-display.spec.ts`. These cover connector geometry at 1280/1440/1920, maximum-length editor/applied text, dialog keyboard boundaries/focus restoration, Home reduced motion/comparison focus, and auth/provider desktop branding, loaded images/fonts, hidden external-tab hints, validation and honest unavailable-provider states. The image completeness assertion uses an `HTMLImageElement` guard for type safety.
- Direct final screenshot review confirmed spouse/parent rails attach to the intended card ports, An remains below Hùng only, valid long identity text stays inside its containers, the dialog date gap and focus ring render cleanly, and registration/provider external-tab hints no longer appear in visible text. Final evidence is in `test-results/desktop-public-display-final/`:
  - `desktop-public-display-pub-d5528-ard-ports-at-desktop-widths-chromium/public-tree-1440.png`
  - `desktop-public-display-max-d5f67--and-applied-desktop-layout-chromium/public-editor-long-1440.png` and `public-long-1920.png`
  - `desktop-public-display-pub-777ec-returns-focus-to-its-opener-chromium/public-story-dialog-1440.png`
  - `desktop-public-display-cre-51d76-ery-and-desktop-form-layout-chromium/register-validation-1920.png` and `facebook-register-1280.png`
- Focused ESLint passed again after the final browser-test assertion/type-safety edits. Root coordinates the overall build/full-suite verification; this report counts only this feature's scoped checks.

## Boundaries

Public content remains an explicitly selected fictional projection. Local preview application is not server publication. Google/Facebook buttons remain unavailable without genuine provider/backend configuration. No real email, payments, AI restoration, server authorization or membership grant is asserted. Mobile work and full live-reference comparison remain deferred.
