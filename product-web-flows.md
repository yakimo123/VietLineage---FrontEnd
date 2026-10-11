# Product-style frontend flows

## Request

Open on the public Home page, not a screen catalog. Use normal registration,
login, onboarding, permissions and navigation with fictional seed data behind
the interface. Keep React/TypeScript/Vite feature-first architecture and Stitch
branding. Backend remains owned by the user's teammates.

## Implementation

- Replace the one-click shared demo session with local account registration and
  credential verification for offline FE testing. Hash test passwords with Web
  Crypto, never store plaintext; this is not production authentication.
- Seed clearly documented fictional test accounts. A new account has no clan
  and follows join/create onboarding; do not grant administrator rights at signup.
- Retain a separate HTTP auth adapter for production and Google/Facebook
  provider handoff. User confirms no OAuth application IDs or BE endpoints yet;
  do not imitate provider success or collect provider passwords.
- Home is the entry point. Remove the developer catalog and demo-session CTA
  from normal navigation. Keep integration limitations concise and contextual.
- Audit and improve cross-feature actions, persist relevant offline data, and
  test sessions, role gating, forms, logout and responsive behavior.

## Parallel ownership

1. Auth specialist: offline account repository, session, login/register/recovery,
   OAuth configuration/handoff tests; root integrates shared route/layout changes.
2. Product navigation specialist: Home, public/join flows, AppLayout and route
   onboarding guards; coordinate session API with auth specialist.
3. Feature audit specialist: events, heritage, notifications and administration
   product interactions, honest unavailable services and regression tests.
4. Root: integration, security/multi-account storage review, full test/build gate,
   update user-facing instructions and Home preview.

## Acceptance

- Root URL renders Home. No screen selector or one-click admin bypass in normal UI.
- Register -> join/create -> workspace; login rejects wrong credentials and retains
  the correct identity on reload; logout closes private routes.
- Test accounts and local-only storage are documented, not presented as production
  security or server persistence. No secrets or real personal information required.
- Google/Facebook use official provider handoff only after configured BE support.
- Typecheck, lint, formatting, unit and desktop/mobile browser tests pass.

## Status

- [x] Account and session implementation
- [x] Home/navigation/onboarding
- [x] Feature action audit
- [x] Integrated verification and handoff
