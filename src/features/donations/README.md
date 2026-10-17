# Donation FE-first module

Integration: lazy-import `DonationsPage` from `@/features/donations` into the authenticated workspace at `/donations`. The page requires an active, clan-linked local account. No root routing or layout files are changed by this module.

## Implemented locally

- Three explicitly fictional campaigns for the Nguyen Dinh fixture clan; other clans do not inherit their campaigns or records.
- Pledge → report → confirmed / needs-information → owner resubmission; cancellation of own unconfirmed records.
- Clan administrator review, mandatory reasons, no self-review; reopening a confirmation removes it from aggregate totals until reconfirmed.
- Campaign totals include only confirmed records. Members see their own ledger; clan administrators see the tenant ledger. Platform administration grants no tenant access here.
- Named/anonymous display preference, with explicit notice that the responsible clan administrator still sees identity for reconciliation. There is no public donor ledger yet.
- Typed Zod validation, actor recheck, per-clan localStorage, stable owner IDs, revisions against stale forms, submission idempotency, local audit trail, and explicit storage-failure feedback.
- Keyboard-accessible native dialogs, labels, focus return, reduced-motion support, and cream/green/gold token styling.

## Not a payment or fundraising service

No money is transferred, received, held, refunded, or verified. No bank account, QR, provider credential, real beneficiary, real receipt, or real reconciliation evidence is supplied. Seed confirmations and manual confirmations are simulations only. The provisional direct-to-clan explanation is a **proposed flow**, not an approved group or operational policy. The demo amount range and storage limit are technical preview configuration, not business commitments.

## Backend and team decisions still needed

- Authoritative tenant authorization and protected campaign/ledger APIs.
- Approved beneficiary, custody model, campaign creation/closure governance, reconciliation evidence, mistaken transfers/disputes, accounting, disclosure and privacy policies.
- Server-side idempotency, database transactions, immutable audits and reconciliation authority. Browser storage can be edited by its owner and cannot guarantee transactional cross-tab writes.
- Real business contracts and retention/access requirements. API mode currently refuses this local repository rather than presenting mock records as authoritative data.

Tests: `src/features/donations/repository.test.ts`, `tests/e2e/donations-fe.spec.ts`.
