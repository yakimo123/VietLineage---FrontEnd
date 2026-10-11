import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  findAvailableClan,
  invitedMembership,
  readOnboardingRequests,
  saveOnboardingRequest,
} from './onboarding';
import type { AuthUser } from './schemas';

const user: AuthUser = {
  id: 'new-account',
  fullName: 'Người dùng thử',
  email: 'new@example.test',
  role: 'member',
};

describe('account-scoped clan onboarding', () => {
  beforeEach(() => {
    const records = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => records.get(key) ?? null,
      setItem: (key: string, value: string) => records.set(key, value),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('matches accent-insensitive search without showing unrelated clans', () => {
    expect(findAvailableClan('nguyen dinh', 'quang nam')).toBe(true);
    expect(findAvailableClan('Nguyễn Đình')).toBe(true);
    expect(findAvailableClan('Trần')).toBe(false);
    expect(findAvailableClan('Nguyễn', 'Hà Nội')).toBe(false);
    expect(findAvailableClan('')).toBe(false);
  });

  it('validates invitations and grants only membership, without a seed member profile', () => {
    const membership = invitedMembership(user, ' nguyendinh-2026 ');
    expect(membership).toEqual({ clanId: 'nguyen-dinh', role: 'member' });
    expect(membership).not.toHaveProperty('memberId');
    expect(() => invitedMembership(user, 'wrong')).toThrow();
    expect(() =>
      invitedMembership({ ...user, clanId: 'another-clan' }, 'NGUYENDINH-2026'),
    ).toThrow();
  });

  it('keeps creation requests pending, per account, and does not mutate membership', () => {
    const record = saveOnboardingRequest(user, {
      kind: 'create',
      clanName: 'Dòng họ Trịnh Nguyễn',
      location: 'Cần Thơ',
    });
    expect(record.status).toBe('pending');
    expect(user).not.toHaveProperty('clanId');
    expect(readOnboardingRequests(user.id)).toHaveLength(1);
    expect(readOnboardingRequests('different-account')).toEqual([]);
    expect(
      saveOnboardingRequest(user, { kind: 'create', clanName: 'Dòng họ Trịnh Nguyễn' }).id,
    ).toBe(record.id);
  });

  it('does not create incomplete join requests', () => {
    expect(() =>
      saveOnboardingRequest(user, {
        kind: 'join',
        clanName: 'Dòng họ Nguyễn Đình',
        relation: 'Con',
      }),
    ).toThrow();
    expect(readOnboardingRequests(user.id)).toEqual([]);
  });
});
