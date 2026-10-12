import { describe, expect, it } from 'vitest';
import type { AuthUser } from '@/features/auth/schemas';
import { canMutateAdministration, type AdministrationAction } from './access';

const actions: AdministrationAction[] = [
  'person',
  'add-person',
  'review',
  'member-review-log',
  'public',
  'reset-public',
];
const user = (role: AuthUser['role']): AuthUser => ({
  id: 'policy-test',
  fullName: 'Tài khoản kiểm thử',
  email: 'policy@example.test',
  role,
  clanId: 'nguyen-dinh',
});

describe('administration action boundaries', () => {
  it('limits managers to public website configuration actions', () => {
    for (const action of actions)
      expect(canMutateAdministration(user('manager'), action)).toBe(
        action === 'public' || action === 'reset-public',
      );
  });
  it('allows clan administrators to review genealogy and maintain committee permissions', () => {
    for (const role of ['clan-admin', 'platform-admin'] as const)
      for (const action of actions) expect(canMutateAdministration(user(role), action)).toBe(true);
  });
  it('does not grant administration mutations to members, contributors or absent sessions', () => {
    for (const action of actions) {
      expect(canMutateAdministration(user('member'), action)).toBe(false);
      expect(canMutateAdministration(user('contributor'), action)).toBe(false);
      expect(canMutateAdministration(null, action)).toBe(false);
      expect(canMutateAdministration({ ...user('clan-admin'), clanId: undefined }, action)).toBe(
        false,
      );
    }
  });
});
