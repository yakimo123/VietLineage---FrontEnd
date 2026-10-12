# Events and heritage desktop state audit — 2026-10-12

## Scope and evidence

This pass follows the prior layout/fidelity audit with new failure-state and workflow checks. It preserves the existing calendar/list, event form/detail, participant table, heritage grid and restoration composition. No live Stitch access or security workaround was attempted; source images remain insufficient for a pixel-perfect certification.

The app-builder feature workflow guided targeted fixes and proportional tests. Root owns shared image decoding and integration. This agent only changed events/heritage feature files and dedicated regression tests.

## Verified defects and corrections

- A participant manager saved a complete old form snapshot without checking whether another tab had updated RSVP responses or invitations. `participantRepository.save` now optionally compares the baseline against latest stored participants, ignoring row order but checking all persisted participant fields. Conflicts reject without a write. The form retains the unsaved edit and provides an explicit action to reload latest records and discard that edit. This is local browser stale-form protection, not a server concurrency guarantee.
- Event attachments, heritage uploads and restoration uploads only checked MIME/size, accepting renamed/corrupt image bytes. They now use the shared decoded-image reader before persisting or displaying a new image. Restoration uses a selection version to discard late results after another selection, cancellation, removal or unmount. No image is transmitted or processed by AI.
- A pending event-material upload appended to the old material-array closure and could resurrect a file the user removed while decoding. The append now uses current form state. Temporary binary cleanup remains intact.
- Event detail used a rejecting `Promise.all`, leaving attachment labels permanently at “Đang đọc tệp…” when IndexedDB failed. Settled reads now finish loading, preserve readable attachments, expose the failure and explain how to recover without a phantom download link.
- Heritage upload loops now stop creating object URLs and updating the page after unmount. Files already authorized and saved remain in the user's personal local library; they are not deleted by navigation.

## Verification

- TypeScript check: passed.
- Scoped ESLint for events, heritage and the new test: passed.
- Scoped unit tests: **47 tests / 9 files passed**, including 4 new participant-conflict regressions. An initial sandbox run hit temporary-cache `ENOENT` infrastructure failures; the approved rerun passed.
- Dedicated Chromium state tests: **4 / 4 passed** against root's fresh built preview on port 5176 (`test-results/desktop-state-focused-ready`). The run signs in through the product form; it does not inject a session.
- Root owns full-project final build, tests and screenshot integration.

Full-page 1440px screenshots were directly inspected from that run:

- `desktop-event-state-deskto-f1822-tly-reloads-newer-responses-chromium/participants-refreshed-1440.png`: refreshed two-row participant table, disabled clean save state, feedback and add-member controls fit without overlap.
- `desktop-event-state-deskto-316de-ges-without-broken-previews-chromium/restoration-invalid-image-1440.png`: corrupted-image alert is readable above controls; original/result placeholders remain intact and no broken image is displayed.
- `desktop-event-state-deskto-dfd04-nd-show-a-recoverable-error-chromium/event-material-read-failure-1440.png`: complete event detail layout remains stable; attachment read-failure guidance is visible in its section, without an endless loading label or fake download action.

Dedicated browser coverage in `tests/e2e/desktop-event-state.spec.ts`:

1. Two real signed-in tabs; stale participant save rejects, draft stays visible, explicit refresh loads new invitations.
2. Corrupt JPEG rejected in event material, heritage library and restoration without broken previews.
3. Material removed during pending decode is not restored by upload completion.
4. Stored attachment read failure finishes loading, gives a recoverable error and does not offer a phantom download.

## Boundaries retained

- Date/status filtering and end-exclusive midnight/month boundaries remain covered by existing unit tests; this pass did not reimplement working calendar math.
- Manager manages event/content workflows; no genealogy approval/personnel permissions added. Member event access still filters private invitations and hides drafts through the existing repository projection.
- File storage, invitation responses and configuration remain browser-local. No email invitation, cross-device sync, payment, AI result, OAuth or BE success is fabricated.
- PDFs are not processed or rendered as trusted embedded content; validation here specifically proves new raster image bytes can decode. Backend file scanning and authoritative access enforcement remain BE work.
- No mobile redesign or full WCAG claim.
