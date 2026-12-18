import { isSessionRejection } from './api/session-rejection';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { authApi } from './api/auth-api';
import {
  getActiveLocalUser,
  offlineAccounts,
  OFFLINE_ACCOUNTS_KEY,
  OFFLINE_AUTH_EVENT,
  OFFLINE_SESSION_KEY,
} from './api/offline-accounts';
import type { AuthUser } from './schemas';
import { activateBackendIdentity, backendAuth } from './api/backend-auth';
import {
  API_SESSION_ENDED,
  endSharedCookieSession,
  tokenSessionEpoch,
  type SessionEndReason,
} from '@/shared/api/token-session';
import {
  SESSION_ACCOUNT_HINT_KEY,
  sessionAccountHint,
  setSessionAccountHint,
} from '@/shared/api/session-cookie';

// Local build flag lets the bundler remove the offline branch before generating chunks.
const isMockMode = import.meta.env.VITE_DATA_MODE !== 'api';

type Session = { name: string; mode: 'local' | 'api'; user: AuthUser };
type SessionContext = {
  session: Session | null;
  isLoading: boolean;
  restoreError: boolean;
  needsReauthentication: boolean;
  reauthenticate: (password: string) => Promise<void>;
  discardExpiredSession: () => void;
  retryRestore: () => void;
  signOut: () => Promise<void>;
  refreshSession: () => Promise<void>;
  signIn: (user: AuthUser, remember?: boolean) => void;
};
const Context = createContext<SessionContext | null>(null);
function sessionFor(user: AuthUser | null): Session | null {
  return user ? { name: user.fullName, mode: isMockMode ? 'local' : 'api', user } : null;
}
export function SessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState(() =>
    sessionFor(isMockMode ? getActiveLocalUser() : null),
  );
  const identity = useRef(session?.user);
  const version = useRef(0);
  const [isLoading, setIsLoading] = useState(!isMockMode);
  const [restoreError, setRestoreError] = useState(false);
  const [needsReauthentication, setNeedsReauthentication] = useState(false);
  const expiredIdentity = useRef<AuthUser | null>(null);
  const [restoreAttempt, setRestoreAttempt] = useState(0);
  const retryRestore = useCallback(() => {
    setRestoreError(false);
    setIsLoading(true);
    setRestoreAttempt((attempt) => attempt + 1);
  }, []);
  const updateSession = useCallback(
    (user: AuthUser | null) => {
      const previous = identity.current;
      if (
        previous?.id !== user?.id ||
        previous?.clanId !== user?.clanId ||
        previous?.role !== user?.role ||
        previous?.memberId !== user?.memberId
      )
        queryClient.clear();
      identity.current = user ?? undefined;
      expiredIdentity.current = null;
      setNeedsReauthentication(false);
      version.current += 1;
      setRestoreError(false);
      setSession(sessionFor(user));
    },
    [queryClient],
  );
  const signIn = useCallback(
    (user: AuthUser, remember = false) => {
      if (!isMockMode) activateBackendIdentity(user);
      const identity = isMockMode ? offlineAccounts.startSession(user, remember) : user;
      queryClient.clear();
      updateSession(identity);
    },
    [queryClient, updateSession],
  );
  const refreshSession = useCallback(async () => {
    // Starting a session operation also invalidates an older bootstrap/refresh result.
    const startingVersion = ++version.current;
    let user: AuthUser;
    try {
      user = await authApi.me();
    } catch (error) {
      if (expiredIdentity.current) throw error;
      if (startingVersion !== version.current)
        throw new Error(
          'Phiên tài khoản đã thay đổi. Kết quả kiểm tra phiên trước không được áp dụng.',
          { cause: error },
        );
      if (!isSessionRejection(error)) throw error;
      updateSession(null);
      return;
    }
    if (startingVersion !== version.current)
      throw new Error(
        'Phiên tài khoản đã thay đổi. Kết quả kiểm tra phiên trước không được áp dụng.',
      );
    updateSession(user);
  }, [updateSession]);
  useEffect(() => {
    if (isMockMode) return;
    const ended = (event: Event) => {
      if ((event as CustomEvent<SessionEndReason>).detail === 'expired' && identity.current) {
        expiredIdentity.current = identity.current;
        version.current += 1;
        setNeedsReauthentication(true);
      } else updateSession(null);
    };
    // Signing out in another tab clears the shared account hint (storage events reach other tabs only).
    const shared = (event: StorageEvent) => {
      if (event.key === null || event.key === SESSION_ACCOUNT_HINT_KEY) {
        if (expiredIdentity.current && sessionAccountHint() !== expiredIdentity.current.id)
          updateSession(null);
        endSharedCookieSession(sessionAccountHint());
      }
    };
    window.addEventListener(API_SESSION_ENDED, ended);
    window.addEventListener('storage', shared);
    return () => {
      window.removeEventListener(API_SESSION_ENDED, ended);
      window.removeEventListener('storage', shared);
    };
  }, [updateSession]);
  const reauthenticate = useCallback(
    async (password: string) => {
      const expected = expiredIdentity.current;
      if (!expected) return;
      const startingVersion = version.current;
      const epoch = tokenSessionEpoch();
      const user = await backendAuth.login(
        { identifier: expected.email, password, remember: false },
        expected.id,
      );
      if (
        expiredIdentity.current !== expected ||
        version.current !== startingVersion ||
        tokenSessionEpoch() !== epoch
      )
        return;
      activateBackendIdentity(user);
      // Keep successful reads for the same account while retrying any interrupted reads.
      void queryClient.refetchQueries({
        type: 'active',
        predicate: (query) => query.state.status === 'error',
      });
      updateSession(user);
    },
    [queryClient, updateSession],
  );
  const discardExpiredSession = useCallback(() => {
    if (expiredIdentity.current?.id === sessionAccountHint()) setSessionAccountHint(null);
    updateSession(null);
  }, [updateSession]);
  useEffect(() => {
    if (isMockMode) return;
    let cancelled = false;
    const startingVersion = version.current;
    void authApi
      .restore()
      .then((user) => {
        if (!cancelled && startingVersion === version.current) updateSession(user);
      })
      .catch((error: unknown) => {
        if (cancelled || startingVersion !== version.current) return;
        if (isSessionRejection(error)) updateSession(null);
        else setRestoreError(true);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [restoreAttempt, updateSession]);
  useEffect(() => {
    if (!isMockMode) return;
    const check = () => updateSession(getActiveLocalUser());
    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key === OFFLINE_SESSION_KEY || event.key === OFFLINE_ACCOUNTS_KEY)
        check();
    };
    const timer = window.setInterval(check, 30_000);
    window.addEventListener('focus', check);
    window.addEventListener('storage', onStorage);
    window.addEventListener(OFFLINE_AUTH_EVENT, check);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', check);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(OFFLINE_AUTH_EVENT, check);
    };
  }, [updateSession]);
  const signOut = useCallback(async () => {
    const startingVersion = ++version.current;
    await authApi.logout();
    if (!isMockMode && !identity.current) return;
    // A late logout must not clear the cache or let its caller navigate a newer identity away.
    // This guards FE state only; BE must revoke the matching refresh-token family.
    if (startingVersion !== version.current)
      throw new Error('Phiên tài khoản đã thay đổi. Yêu cầu đăng xuất trước không được áp dụng.');
    queryClient.clear();
    updateSession(null);
  }, [queryClient, updateSession]);
  return (
    <Context.Provider
      value={{
        session,
        isLoading,
        restoreError,
        needsReauthentication,
        reauthenticate,
        discardExpiredSession,
        retryRestore,
        signIn,
        signOut,
        refreshSession,
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function useSession() {
  const value = useContext(Context);
  if (!value) throw new Error('SessionProvider is required');
  return value;
}
