# Personal notification inbox

`/notifications` now uses the unified BE endpoint `GET /notifications/inbox`. Deploy its backend change before this frontend. It has no silent fallback to the old event-only inbox. The old backend endpoints remain supported.

- One personal list for event reminders, donation notices and succession notices across the recipient's clans. Shared filters: read state, category, clan, title/clan-name search, ordering. Filtering, totals, unread counts and paging happen on the server; the chosen clan does not implicitly narrow this page.
- Shared menu/bell unread indicator now covers all three sources. The inbox count reflects category/clan/search and ignores the read-state filter, as defined by the backend.
- Individual or current-page read operations show feedback only after acknowledgement. Batch failures retain earlier acknowledgements and report the partial result; retry targets remaining unread rows. Reduced-motion preferences and keyboard focus after disappearing unread rows remain supported.
- Succession notices open a dedicated inbox dialog. Only a current primary/backup nominee gets consent/decline controls; old versions refresh after a conflict. Request progress shows state/deadline, never evidence or management actions.
- `/succession` remains owner-only. Non-owners get neither a management link from the inbox nor access to the owner page. Consent to a designation never immediately transfers ownership.
- Event navigation verifies live detail and selects the correct clan. Donation navigation retains refund/issue deep links and existing donor-history access checks.
- Reminder preferences are behind a button, with the existing persistence and unsaved-change protection. Account-scoped cache keys and session-epoch checks protect follow-up writes.

Tests: `backend-personal-inbox.spec.ts`, `backend-succession.spec.ts`, `backend-notification-feedback.spec.ts` and the inbox journey in `backend-events.spec.ts` use intercepted fictional API contracts. `tests/support/personal-inbox-live.mjs` is invoked by BE `PersonalInboxBrowserIT` for actual FE/HTTP/H2 writes. It starts and stops its own Vite process on loopback port 5184 and never connects to production.
