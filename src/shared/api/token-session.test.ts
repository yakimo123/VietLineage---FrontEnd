import { describe, expect, it } from 'vitest';
import {
  beginTokenSession,
  endSharedCookieSession,
  endTokenSession,
  readTokenSession,
} from './token-session';

const tokens = {
  accessToken: 'access-fixture',
  refreshToken: 'refresh-fixture',
  tokenType: 'Bearer' as const,
  expiresIn: 900,
};

describe('endSharedCookieSession', () => {
  it('ends this tab session when another tab signed out of the shared cookie', () => {
    beginTokenSession(tokens, '11');
    endSharedCookieSession(null);
    expect(readTokenSession()).toBeNull();
  });

  it('ends this tab session when another tab signed in as someone else', () => {
    beginTokenSession(tokens, '11');
    endSharedCookieSession('12');
    expect(readTokenSession()).toBeNull();
  });

  it('keeps the session when the shared account is unchanged', () => {
    beginTokenSession(tokens, '11');
    endSharedCookieSession('11');
    expect(readTokenSession()?.cookieAccount).toBe('11');
    endTokenSession();
  });

  it('keeps a tab-only session (no shared cookie) whatever other tabs do', () => {
    beginTokenSession(tokens);
    endSharedCookieSession(null);
    expect(readTokenSession()?.accessToken).toBe('access-fixture');
    endTokenSession();
  });
});
