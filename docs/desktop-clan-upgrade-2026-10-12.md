# Desktop public clan upgrade — 2026-10-12

## Scope and evidence

Reviewed localhost and the saved exported public-clan HTML, not the blocked live Stitch session. Preserved the green/cream/gold composition, local Be Vietnam Pro font and the approved local logo. Desktop widths: 1280, 1440 and 1920. This is not a pixel-perfect certification or a full WCAG conformance audit.

Baseline screenshots:

- `test-results/clan-hero-before-1440.png`
- `test-results/clan-events-before-1440.png`

## Reproduced defects and changes

- Public header was static although the export specifies a persistent header. It is now sticky with a ResizeObserver-measured height, so long configured identity text and the two-row 1280 layout cannot obscure anchor targets.
- Manager section reordering used CSS `order` only. `OrderedSections` now renders actual React DOM order; reading order, visual order and keyboard order match. Hidden sections stay absent, including their navigation/hero/footer links.
- A direct link such as `/families/nguyen-dinh#pha-he` could arrive before the lazy route/configuration existed and remain at the top. After configuration and local fonts are ready, hash navigation now positions and focuses the real visible target; repeated links work without a document reload.
- The heritage-gallery image alt and visible caption duplicated each button's accessible name. The decorative image has empty alt beside its visible caption, leaving one meaningful button label; native dialog focus cycle, Escape and return-to-opener are verified.
- One story used `stitch-family-memory.jpg`, actually a screenshot of another webpage. Replaced it with the existing local wooden-hall heritage photograph for both card and dialog. No user portrait was added.
- Hero cover is a real high-priority image rather than an unobservable CSS URL, with a one-time local fallback for failed configured cover/logo assets. Local originals are preserved.
- Public statistics derive from the explicit public projection: five selected excerpts across three stored Đời values. They do not read or expose the private member DTO.
- Empty configured slogan no longer shows empty quotation marks. Long valid name/slogan/hometown/description text wraps; intentional decorative-frame rotation is not mistaken for text overflow.

## Visual and motion treatment

Refined hero framing and crest, elevated cream statistic panel, restrained section labels/dividers, balanced event/story cards with aligned actions, public-tree hover/focus feedback without connector-moving transforms, subtle gallery image feedback and glass-like dialog backdrop. Uses the shared progressive `useScrollReveal` contract: content visible by default, finite once-only reveals, no parallax/infinite loops or CSS-hidden fallback. Reduced motion suppresses image/arrow movement and reveal animation. Existing mobile identity behavior is preserved rather than redesigned.

## Verification

Final coordinated build verified: all five dedicated clan regressions pass, alongside all five independent public logic regressions. Full desktop Chromium: 123 passed, one mobile-only case skipped (3.7 minutes); 278 unit tests passed. Build, TypeScript, lint, format and diff checks passed. Dedicated regressions: `tests/e2e/desktop-clan-upgrade.spec.ts`; separate independent DOM-order/hash regressions are owned by `desktop-public-logic-review.spec.ts`.

Final gallery and hidden-section screenshots were directly inspected. Root also verified the 1440 hero/events and maximum identity at 1920. Shared reveal now fades interactive groups in place to avoid moving a link between pointer-down/focus/pointer-up; only non-interactive artwork translates. See `docs/desktop-public-upgrade-verification-2026-10-12.md` for the integrated evidence and limitations.

Public data remains fictional and explicitly selected. Joining as Guest still requires login with a preserved return URL; no backend, OAuth, payment or public-content approval success is fabricated.
