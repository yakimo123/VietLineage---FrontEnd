import { describe, expect, it } from 'vitest';
import { canManageClan, canManageContent } from './access';
import type { AuthUser } from './schemas';

describe('clan management UI guard', () => {
  const user = (role: AuthUser['role']): AuthUser => ({
    id: 'test',
    fullName: 'Test',
    email: 'test@example.test',
    role,
    clanId: 'nguyen-dinh',
  });
  it('hides staff navigation for unauthenticated, member and contributor roles', () => {
    expect(canManageClan(null)).toBe(false);
    expect(canManageClan(user('member'))).toBe(false);
    expect(canManageClan(user('contributor'))).toBe(false);
    expect(canManageClan(user('manager'))).toBe(false);
  });
  it('reserves clan administration for administrators, not content managers', () => {
    for (const role of ['clan-admin', 'platform-admin'] as const)
      expect(canManageClan(user(role))).toBe(true);
  });
  it('allows managers to maintain content and events but not members or contributors', () => {
    for (const role of ['manager', 'clan-admin', 'platform-admin'] as const)
      expect(canManageContent(user(role))).toBe(true);
    expect(canManageContent(user('member'))).toBe(false);
    expect(canManageContent(user('contributor'))).toBe(false);
    expect(canManageContent(null)).toBe(false);
  });
  it('never grants clan capabilities without an active clan membership', () => {
    for (const role of [
      'member',
      'contributor',
      'manager',
      'clan-admin',
      'platform-admin',
    ] as const) {
      const unlinkedUser = { ...user(role), clanId: undefined };
      expect(canManageClan(unlinkedUser)).toBe(false);
      expect(canManageContent(unlinkedUser)).toBe(false);
    }
  });
});
