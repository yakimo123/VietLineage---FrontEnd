import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { isMockMode } from '@/shared/config/env';
import { OFFLINE_SESSION_KEY } from './api/offline-accounts';
import { useSession } from './session';
import { tokenSessionEpoch } from '@/shared/api/token-session';

export type AuthAttempt = { isCurrent: () => boolean };

function localSessionSnapshot() {
  if (!isMockMode) return String(tokenSessionEpoch());
  try {
    // Include the nonce/remember location, not only account ID: a newer login wins even for
    // the same account, and storage may change before React receives its storage event.
    return JSON.stringify([
      localStorage.getItem(OFFLINE_SESSION_KEY),
      sessionStorage.getItem(OFFLINE_SESSION_KEY),
    ]);
  } catch {
    return 'unavailable';
  }
}

/** Only the still-open authentication attempt may start a session or redirect the browser. */
export function useAuthAttempt() {
  const { session } = useSession();
  const location = useLocation();
  const mounted = useRef(false);
  const generation = useRef(0);
  const scope = useRef('');
  scope.current = JSON.stringify([location.key, session?.user ?? null]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      generation.current += 1;
    };
  }, []);

  return (): AuthAttempt => {
    const ownGeneration = ++generation.current;
    const ownScope = scope.current;
    const ownLocalSession = localSessionSnapshot();
    return {
      isCurrent: () =>
        mounted.current &&
        generation.current === ownGeneration &&
        scope.current === ownScope &&
        localSessionSnapshot() === ownLocalSession,
    };
  };
}
