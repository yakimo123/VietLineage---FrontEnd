import { describe, expect, it } from 'vitest';
import { getOAuthConfigurationIssue, validateOAuthHandoff } from './oauth-config';

const callback = 'https://api.example.test/auth/oauth/google/callback';
function authorizationUrl(provider: 'google' | 'facebook') {
  const url = new URL(
    provider === 'google'
      ? 'https://accounts.google.com/o/oauth2/v2/auth'
      : 'https://www.facebook.com/v24.0/dialog/oauth',
  );
  url.search = new URLSearchParams({
    client_id: 'public-application-id',
    redirect_uri: callback,
    response_type: 'code',
    state: 'random-state-generated-and-verified-by-backend',
  }).toString();
  return url;
}

describe('OAuth provider handoff validation', () => {
  it('requires configured provider/backend rather than impersonating a Google or Facebook login', () => {
    expect(getOAuthConfigurationIssue('google')).toContain('API xác thực');
    expect(getOAuthConfigurationIssue('facebook')).toContain('API xác thực');
  });
  it('accepts official authorization-code handoffs matching public application ID and BE callback', () => {
    for (const provider of ['google', 'facebook'] as const) {
      const url = authorizationUrl(provider);
      expect(
        validateOAuthHandoff(url.href, provider, 'public-application-id', [
          'https://api.example.test',
        ]),
      ).toBe(url.href);
    }
  });
  it('rejects external URLs, credentials in URL, unexpected paths and incorrect application ID', () => {
    for (const change of [
      (url: URL) => {
        url.hostname = 'evil.example.test';
      },
      (url: URL) => {
        url.username = 'attacker';
      },
      (url: URL) => {
        url.pathname = '/unrelated';
      },
      (url: URL) => {
        url.searchParams.set('client_id', 'other-app');
      },
      (url: URL) => {
        url.protocol = 'http:';
      },
    ]) {
      const url = authorizationUrl('google');
      change(url);
      expect(() =>
        validateOAuthHandoff(url.href, 'google', 'public-application-id', [
          'https://api.example.test',
        ]),
      ).toThrow();
    }
  });
  it('rejects missing state, implicit token response and unregistered/insecure callback origin', () => {
    for (const [parameter, value] of [
      ['state', ''],
      ['response_type', 'token'],
      ['redirect_uri', 'https://evil.example.test/callback'],
      ['redirect_uri', 'http://api.example.test/callback'],
    ]) {
      const url = authorizationUrl('google');
      url.searchParams.set(parameter, value);
      expect(() =>
        validateOAuthHandoff(url.href, 'google', 'public-application-id', [
          'https://api.example.test',
        ]),
      ).toThrow();
    }
  });
});
