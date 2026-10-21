import { createRoot } from 'react-dom/client';
import { useState } from 'react';
import { QueryProvider } from '../../src/app/providers/QueryProvider';
import { SessionProvider, useSession } from '../../src/features/auth/session';
import { authApi } from '../../src/features/auth/api/auth-api';
import { activateBackendIdentity } from '../../src/features/auth/api/backend-auth';

// Browser integration fixture only: not imported by the product or the production build.
// Establish the initial real adapter contract before the provider bootstraps /users/me.
// The test intercepts HTTP with fictional credentials; nothing is put in Web Storage.
activateBackendIdentity(
  await authApi.login({
    identifier: 'previous@example.test',
    password: 'OnlyTestPass123',
    remember: false,
  }),
);

function SessionProbe() {
  const { session, isLoading, refreshSession, signIn, signOut } = useSession();
  const [refreshOutcome, setRefreshOutcome] = useState('idle');
  const [logoutOutcome, setLogoutOutcome] = useState('idle');
  const [loginOutcome, setLoginOutcome] = useState('idle');
  return (
    <main>
      <p data-testid="session-loading">{String(isLoading)}</p>
      <p data-testid="session-identity">{session?.user.id ?? 'guest'}</p>
      <p data-testid="refresh-outcome">{refreshOutcome}</p>
      <p data-testid="logout-outcome">{logoutOutcome}</p>
      <p data-testid="login-outcome">{loginOutcome}</p>
      <button
        onClick={() => {
          setRefreshOutcome('pending');
          void refreshSession().then(
            () => setRefreshOutcome('fulfilled'),
            () => setRefreshOutcome('rejected'),
          );
        }}
      >
        Refresh session
      </button>
      <button
        onClick={() => {
          setLoginOutcome('pending');
          void authApi
            .login({
              identifier: 'newer@example.test',
              password: 'OnlyTestPass123',
              remember: false,
            })
            .then((user) => {
              signIn(user);
              setLoginOutcome('fulfilled');
            })
            .catch(() => setLoginOutcome('rejected'));
        }}
      >
        Start newer session
      </button>
      <button
        onClick={() => {
          setLogoutOutcome('pending');
          void signOut().then(
            () => setLogoutOutcome('fulfilled'),
            () => setLogoutOutcome('rejected'),
          );
        }}
      >
        Sign out
      </button>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <QueryProvider>
    <SessionProvider>
      <SessionProbe />
    </SessionProvider>
  </QueryProvider>,
);
