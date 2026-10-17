import { createRoot } from 'react-dom/client';
import { QueryProvider } from '../../src/app/providers/QueryProvider';
import { SessionProvider, useSession } from '../../src/features/auth/session';
import type { AuthUser } from '../../src/features/auth/schemas';

// Browser integration fixture only: not imported by the product or the production build.
const newerUser: AuthUser = {
  id: 'api-newer',
  fullName: 'Phiên API mới',
  email: 'newer@example.test',
  role: 'member',
};

function SessionProbe() {
  const { session, isLoading, refreshSession, signIn } = useSession();
  return (
    <main>
      <p data-testid="session-loading">{String(isLoading)}</p>
      <p data-testid="session-identity">{session?.user.id ?? 'guest'}</p>
      <button onClick={() => void refreshSession().catch(() => {})}>Refresh session</button>
      <button onClick={() => signIn(newerUser)}>Start newer session</button>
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
