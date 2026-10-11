# Frontend verification — 2026-10-11

This records the earlier 73-test baseline. The later Home/account-flow changes have separate
verification in [product flow verification](product-flow-verification-2026-10-11.md).

The integrated React frontend was checked against the **36-screen supplied Stitch export**. The screen registry keeps source IDs 1–36; [the source map](stitch-screen-map.md) records each route or state variant. This evidence covers the current frontend and its fictional mock data.

| Gate                                                           | Final result                                                 |
| -------------------------------------------------------------- | ------------------------------------------------------------ |
| TypeScript `typecheck`                                         | Passed                                                       |
| ESLint `lint`                                                  | Passed                                                       |
| Prettier `format:check`                                        | Passed                                                       |
| Vitest `test`                                                  | 73 passed across 15 files                                    |
| Production `build`                                             | Passed                                                       |
| Playwright against production build at `http://127.0.0.1:5176` | Exit 0; 37 passed, 1 expected skip of 38 cases; 57.4 seconds |

Playwright exercised all 36 catalog URLs at desktop and mobile sizes, checked actual render errors, image loading and horizontal overflow using `document.documentElement.clientWidth`. The skipped case is the desktop instance of a mobile-only menu test. CI on pull requests runs typecheck, lint, format check, unit tests and build; the browser run above was a separate integration check.

Visual comparison uses the 36 `code.html` files in the supplied export and local assets documented in [the screen map](stitch-screen-map.md). Access to the live Stitch project was blocked at login, so this does not claim a comparison with its current online state. Most exported screenshots are invalid placeholders; no pixel-perfect equivalence is claimed. These checks also do not validate real authentication, permission enforcement, email/OAuth delivery, server persistence, notification delivery or AI processing; those require the backend contract and service integration in [the handoff](backend-handoff.md).
