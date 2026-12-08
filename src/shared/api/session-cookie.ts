import { currentApiBaseUrl } from '@/shared/config/api-base';

const hintKey = 'vietlineage.api.session-account';
/** Tabs watch this key: another tab signing out (or switching account) clears or changes it. */
export const SESSION_ACCOUNT_HINT_KEY = hintKey;

export function usesSameOriginAuth() {
  const base = currentApiBaseUrl();
  if (typeof window === 'undefined' || !base) return false;
  try {
    return new URL(base, window.location.origin).origin === window.location.origin;
  } catch {
    return false;
  }
}

/** The stored hint only prevents restoring a different account. The server verifies each session. */
export function sessionAccountHint() {
  try {
    return localStorage.getItem(hintKey);
  } catch {
    return null;
  }
}

export function setSessionAccountHint(userId: string | null) {
  try {
    if (userId) localStorage.setItem(hintKey, userId);
    else localStorage.removeItem(hintKey);
  } catch {
    // Authentication can continue in memory when storage is blocked.
  }
}

/** Used only to compare identities before exchanging one server-issued access token for another. */
export function accessTokenSubject(token: string) {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const payload = JSON.parse(atob(parts[1]!.replace(/-/g, '+').replace(/_/g, '/')));
    return typeof payload.sub === 'string' ? payload.sub : null;
  } catch {
    return null;
  }
}

/** The BE rotates cookies on use, so tabs must not exchange the same refresh token concurrently. */
export function withSessionCookie<T>(operation: () => Promise<T>): Promise<T> {
  return typeof navigator !== 'undefined' && navigator.locks
    ? navigator.locks.request('vietlineage.auth.cookie', operation)
    : operation();
}
