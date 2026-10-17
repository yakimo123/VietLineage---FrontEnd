# Desktop visual pilot — Home, public clan, dashboard

Date: 13/10/2026. Scope: approved phase 2 representative desktop polish; visual approval remains required before a broad rollout.

## References and baseline

Read the local Stitch HTML for Home, the public clan page and dashboard in `../_stitch_fe_reference_20261002/stitch_vietlineage_conceptual_ui`. Compared the root agent's 1440 px baseline screenshots in `test-results/desktop-next-baseline-live-2026-10-13` with the focused pilot images. This is not certification against a fresh live Stitch export.

## Changes

- `home.css`: added the missing gold underline treatment to the highlighted headline phrase based on the source HTML; readable 12 px image captions/art labels and 15 px chapter copy; gold chapter labels, consistent framed media, balanced chapter spacing and gold footer labels. The hero composition, logo, font, family-memory image and calls to action remain the established composition.
- `clan.css`: clearer desktop identity/metadata, 14 px section body and news copy, more space after section headings, bounded event card borders, gold statistic strip cap and tabular numerals. The red heritage strip and default green/gold/cream are retained.
- `ClanLayout.tsx`: applied public primary/accent/background/radius variables now also reach the outer shell. Header CTA, navigation underline and footer motto honor the applied primary/accent. The action/motto text chooses readable dark/light ink from the configured primary color. Cream header/footer reading surfaces are retained so a dark configured body background cannot make their fixed reading text unreadable. No saved values are overwritten.
- `dashboard.css`: gold stat caps and icon wells, aligned stat notes at desktop, clearer panel/list hierarchy, a gold active lineage tab cue and current-account underline. Focus is explicit. No lineage port or node geometry was transformed.
- Library/gallery arrow and image feedback uses the existing 180 ms selection token. Scroll entrance continues to use the existing reveal behavior. Reduced-motion rules remain respected; no loops or fake progress were added.

## Verification

- TypeScript `tsc --noEmit`: passed.
- Targeted ESLint and Prettier: passed.
- Focused Chromium tests on the local dev server `5181`: **14 passed** in `test-results/desktop-public-dashboard-pilot-final-2026-10-13`. Covers Home containment and genealogy geometry, original family photograph, anchors/focus, reduced motion, finite hover motion, guest/returning CTA paths; public crest/long text/image fallback/lightboxes/hidden sections/repeated navigation; dashboard recorded sides; applied palette contrast.
- Final cream-shell surface adjustment: palette regression rechecked, **1 passed**, in `test-results/desktop-public-palette-contrast-final-2026-10-13`.
- New meaningful palette regression: dark and light configured primary colors reach shell variables and actual CTA backgrounds; action and motto text contrast is at least 4.5:1; red strip remains intact. Existing Home hover test now expects the approved 180 ms feedback timing while retaining geometry and no-loop checks.
- Viewed Home hero/chapter, public event section and dashboard screenshots at 1440 px. Focused tests also produced 1280/1920 px Home/public and 1920 px dashboard evidence. Root captures the consolidated 1366 px and cross-module samples.

## Limits

This pilot does not claim every private/public custom color combination or every screen is fully certified. Existing arbitrary custom colors in the main public page need their separate phase 3 readability audit; only the newly themed shell action/motto is contrast-tested here. The source family image remains low resolution by the user's preference. Local fixture labels/data remain as before. BE publishing, OAuth, email, upload and AI services are not introduced by this visual work. Mobile redesign and full-project/browser production verification are outside this agent's focused checks.
