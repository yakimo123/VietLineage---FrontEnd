# FE → BE integration handoff

Status: frontend under active development; backend contract not yet supplied by the team. All endpoints below are **proposals**, not claims about an existing API.

## Required agreement before connecting

1. API origin and version prefix, cookie/session strategy, HTTPS and credentialed CORS.
2. Roles/capabilities per clan, current clan/member ID, multi-clan membership and permission errors.
3. Pagination, filters, search, date/time zone (ISO date versus timestamp), unknown dates and relationship enums.
4. Error envelope and field errors, optimistic concurrency/version IDs, idempotency for review/submission actions.
5. Upload limits/MIME checks, signed upload/download URLs and media privacy policy.
6. Public projection fields and stable opaque public IDs; QR revocation must happen on server.
7. OAuth redirect URLs/state/PKCE/CSRF strategy. Never expose provider secrets or request provider passwords in FE.
8. Notification channels and delivery, AI provider/progress/result retention/consent policy.

## Interfaces already available in FE

| Domain          | Boundary                                                         | BE responsibility                                                                            |
| --------------- | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Auth            | `features/auth/api/auth-api.ts`                                  | Login/logout/current user, registration/email verification, password reset, provider handoff |
| Members         | `features/members/repository.ts`                                 | List/create/update, submit/review versioned proposals, private member DTO                    |
| Public profiles | `features/public/public-repository.ts`                           | Public-only DTO, QR enable/revoke/version, join request and evidence upload                  |
| Administration  | `features/administration/repository.ts`                          | Committee terms/roles, review queue, append-only audit, draft/published clan-page settings   |
| Events          | `features/events/repository.ts` and `participants-repository.ts` | Create/update/draft/publish, invitations, attendance responses, materials                    |
| Notifications   | `features/notifications/repository.ts`                           | User-specific notifications, read state, preferences and actual delivery                     |
| AI              | `features/heritage/restoration-repository.ts`                    | Consented upload, job start/status/result, ownership and disclosure on save                  |
| HTTP            | `shared/api/client.ts`                                           | Agreed endpoints, cookie credentials, response schemas and mapped errors                     |

Current fixtures are fictional. Local changes can be reset by clearing this app's development storage. Locally stored files must not be represented as uploaded files or actual pending server jobs.

The offline account adapter (`auth/api/offline-accounts.ts`) verifies salted test-password
hashes and creates expiring client sessions, so the FE can test registration, login,
logout and role-aware navigation without a backend. These accounts are not production
identities and must not be migrated to the BE as trusted users. New registrations start
as members without a clan/profile; the fixture invitation links only to the seeded clan.
New-clan setup requests remain pending until a real scoped workspace adapter is available.

## Proposed auth contract

The initial auth adapter uses these draft paths. Review or replace them with the BE team's actual contract:

- `POST /auth/login` → `{ id, fullName, email, role, memberId?, clanId? }`, secure server cookie.
- `GET /auth/me` → same user shape; `401` if signed out.
- `POST /auth/logout` → `{ accepted: true }`, revoke server session.
- `POST /auth/register` → `{ verificationRequired: boolean }`.
- `POST /auth/forgot-password`, `/auth/reset-password` → `{ accepted: boolean }`.
- `POST /auth/oauth/{google|facebook}/start` → `{ url }`; URL must be official HTTPS provider origin.
- BE handles provider callback then redirects FE to `/auth/callback`; FE fetches `/auth/me`, never trusts a user/token supplied in URL query.
- Email verification API is not agreed yet; FE verification screen is informational and must not fabricate success.

`VITE_DATA_MODE=mock` is the current supported mode for full FE development. `VITE_DATA_MODE=api` exposes integration-required errors for domain adapters not yet implemented; it is **not** a switch that makes the whole app production-ready. `VITE_API_BASE_URL` is public configuration, not a secret.

## Auth/security decisions to implement together

Use server-owned HttpOnly Secure cookies if that is the agreed strategy. The transport includes credentials but does not invent a CSRF token mechanism: backend and frontend must agree it before writes in production. Frontend role/navigation checks cannot protect data. Do not return hidden private fields and expect CSS or filtering to secure them. Password reset validity/expiry and old-password comparison must be server-checked. AI files must never leave the device before consent and an agreed authenticated endpoint.

## Integration sequence

Connect auth + current user → clan membership + members → relationship/tree data → proposals/admin/audit → events/attendance/notifications → media/public pages/QR → AI. Add contract fixtures and error tests with each adapter; keep clear contextual notices for actions that still have no connected service.
