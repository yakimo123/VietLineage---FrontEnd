import { describe, expect, it } from 'vitest';
import { canManageClan } from './access';
import type { AuthUser } from './schemas';

describe('clan management UI guard', () => {
  const user = (role: AuthUser['role']): AuthUser => ({
    id: 'test',
    fullName: 'Test',
    email: 'test@example.test',
    role,
  });
  it('hides staff navigation for unauthenticated, member and contributor roles', () => {
    expect(canManageClan(null)).toBe(false);
    expect(canManageClan(user('member'))).toBe(false);
    expect(canManageClan(user('contributor'))).toBe(false);
  });
  it('allows clan staff navigation without claiming server authorization', () => {
    for (const role of ['manager', 'clan-admin', 'platform-admin'] as const)
      expect(canManageClan(user(role))).toBe(true);
  });
});
