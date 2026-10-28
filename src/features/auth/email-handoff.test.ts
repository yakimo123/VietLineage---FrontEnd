import { describe, expect, it } from 'vitest';
import { emailHandoff, readEmailHandoff } from './email-handoff';

describe('authentication email handoff', () => {
  it('carries only a normalized email and destination-specific flow marker', () => {
    expect(emailHandoff('verify-email', '  Duy@Example.test ')).toEqual({
      flow: 'verify-email',
      email: 'duy@example.test',
    });
    expect(readEmailHandoff(emailHandoff('login-email', 'duy@example.test'), 'login-email')).toBe(
      'duy@example.test',
    );
  });

  it('does not reuse a pending verification hint as a login hint', () => {
    expect(readEmailHandoff(emailHandoff('verify-email', 'duy@example.test'), 'login-email')).toBe(
      '',
    );
    expect(readEmailHandoff(emailHandoff('login-email', 'duy@example.test'), 'verify-email')).toBe(
      '',
    );
  });

  it('falls back to manual entry for malformed, unrelated or credential-bearing state', () => {
    for (const state of [
      null,
      undefined,
      'duy@example.test',
      { email: 'duy@example.test' },
      { flow: 'verify-email', email: 'invalid' },
      { flow: 'verify-email', email: ['duy@example.test'] },
      { flow: 'verify-email', email: `${'a'.repeat(250)}@example.test` },
      { flow: 'verify-email', email: 'duy@example.test', password: 'must-not-be-carried' },
      { flow: 'verify-email', email: 'duy@example.test', otp: '123456' },
      { flow: 'verify-email', email: 'duy@example.test', accessToken: 'must-not-be-carried' },
    ])
      expect(readEmailHandoff(state, 'verify-email')).toBe('');
  });
});
