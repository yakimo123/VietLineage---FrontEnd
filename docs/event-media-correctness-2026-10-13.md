# Event-owned media regression — 13/10/2026

## Reproduced before changing application source

Chrome at the development server `http://127.0.0.1:5181` reproduced two gallery defects:

- A custom meeting with its own cover rendered **three** gallery tiles. The cover was labeled “Nghi thức dâng lễ” and two unrelated ceremony photos were appended.
- A record declaring two specific photos still rendered the same unrelated three tiles and ignored its photo titles/captions.

Before evidence: `test-results/event-media-correctness-before/desktop-event-media-correc-4b97c-ted-ritual-photos-or-labels-chromium/meeting-gallery-1440.png`. The two meaningful RED assertions were `expected 1 / received 3` and `expected 2 / received 3`. A separate attachment check initially had a strict label locator error; it was corrected using the combobox accessible role and was not counted as an application bug.

## Implemented behavior

- `FamilyEvent.photos` carries optional photo source, title and caption metadata. The stored schema preserves this data during saves.
- Only the intended `gio-to-2026` fixture declares the three ceremony images and their illustrative captions.
- `resolveEventPhotos` uses an explicit gallery when supplied. Legacy/custom records with only `image` show their own cover with a neutral event-specific label. An explicit empty gallery remains empty.
- Duplicate photo sources are rendered once; blank sources are omitted.
- Local file attachments keep their original IDs, binary scope, restoration, previews and downloads. Photo metadata does not copy binaries into another scope or publish them.
- The event photo dialog now ignores a queued effect-cleanup close when React StrictMode has already reopened it. The browser test reproduced premature dialog dismissal before this narrow lifecycle fix; opening, Escape and focus return now pass.

No shared CSS, UI components, auth flow, route access, RSVP, event form or storage adapter implementation was changed for this task.

## Verification performed

- **25 unit tests passed / 4 files**: photo resolution/schema/commit metadata, existing local atomic state, event form schema and access rules.
- **8 Chrome tests passed**: 4 new media regressions plus 4 existing state/local file regressions. Checked custom cover, explicit gallery save/reload, intended ceremony gallery, local attachment restore/download/viewer, uninvited private-event access without material restoration, stale invitation saves, corrupt images, pending upload removal and unreadable stored files.
- Scoped ESLint, Prettier and project TypeScript check passed.
- Visually inspected the before/after meeting screenshots at 1440 px. The meeting now contains only its own cover and neutral metadata.

After evidence and traces are under `test-results/event-media-correctness-after/`. This is a scoped development-server verification; it is not a new full production-suite result. The first sandbox attempts failed on network/temporary SSR access and were rerun successfully with the authorized local browser/test processes.

## Remaining boundaries

Event media still use the existing FE local/mock contract. The team needs a BE event media endpoint, upload URLs and access enforcement for cross-device storage and production security. Existing older stored ceremony snapshots without `photos` remain compatible and use their own cover; no unrelated gallery is inferred from an event ID or category. No browser data was reset or migrated destructively.
