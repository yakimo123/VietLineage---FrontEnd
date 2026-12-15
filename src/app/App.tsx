import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import { SessionProvider, useSession } from '@/features/auth/session';
import { ReauthenticateDialog } from '@/features/auth/ReauthenticateDialog';
import { PageLoading } from '@/shared/ui';
import { QueryProvider } from './providers/QueryProvider';
import { UnsavedChangesProvider } from './providers/UnsavedChangesProvider';
import { AppRoutes } from './routes/AppRoutes';
import { ErrorBoundary } from './ErrorBoundary';
import { RouteError } from './RouteError';

function GuardedRoutes() {
  const { session, isLoading, needsReauthentication } = useSession();
  const user = session?.user;
  // Expiry/account/permission changes must never retain or block on another identity's draft.
  const scope = `${user?.id ?? 'guest'}:${user?.clanId ?? ''}:${user?.role ?? ''}:${user?.memberId ?? ''}`;
  if (isLoading) return <PageLoading />;
  return (
    <UnsavedChangesProvider key={scope}>
      <div inert={needsReauthentication || undefined} hidden={needsReauthentication}>
        <AppRoutes />
      </div>
      {needsReauthentication && <ReauthenticateDialog />}
    </UnsavedChangesProvider>
  );
}

const router = createBrowserRouter([
  { path: '*', element: <GuardedRoutes />, errorElement: <RouteError /> },
]);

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
