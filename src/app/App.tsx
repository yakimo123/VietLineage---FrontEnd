import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import { SessionProvider, useSession } from '@/features/auth/session';
import { QueryProvider } from './providers/QueryProvider';
import { UnsavedChangesProvider } from './providers/UnsavedChangesProvider';
import { AppRoutes } from './routes/AppRoutes';
import { ErrorBoundary } from './ErrorBoundary';

function GuardedRoutes() {
  const { session } = useSession();
  const user = session?.user;
  // Expiry/account/permission changes must never retain or block on another identity's draft.
  const scope = `${user?.id ?? 'guest'}:${user?.clanId ?? ''}:${user?.role ?? ''}:${user?.memberId ?? ''}`;
  return (
    <UnsavedChangesProvider key={scope}>
      <AppRoutes />
    </UnsavedChangesProvider>
  );
}

const router = createBrowserRouter([{ path: '*', element: <GuardedRoutes /> }]);

export function App() {
  return (
    <ErrorBoundary>
      <QueryProvider>
        <SessionProvider>
          <RouterProvider router={router} />
        </SessionProvider>
      </QueryProvider>
    </ErrorBoundary>
  );
}
