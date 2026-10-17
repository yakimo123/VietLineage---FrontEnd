import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthUser } from './schemas';
import { requireInvitationAccount } from './join-transaction';

const identity = vi.hoisted(() => ({ user: null as AuthUser | null }));
vi.mock('./api/offline-accounts', () => ({ getActiveLocalUser: () => identity.user }));

const membership = { clanId: 'nguyen-dinh', role: 'member' as const };

describe('invitation completion after an account-scope remount', () => {
  beforeEach(() => {
    identity.user = {
      id: 'invited-account',
      fullName: 'Thành viên mới',
      email: 'invited@example.test',
      ...membership,
    };
  });

  it('allows the original account with exactly the committed membership', () => {
    expect(requireInvitationAccount('invited-account', membership)).toEqual(identity.user);
    expect(identity.user?.memberId).toBeUndefined();
  });

  it('rejects a switched or expired account even after a successful write', () => {
    identity.user = { ...identity.user!, id: 'different-account' };
    expect(() => requireInvitationAccount('invited-account', membership)).toThrow(
      'Phiên tài khoản đã thay đổi',
    );
    identity.user = null;
    expect(() => requireInvitationAccount('invited-account', membership)).toThrow(
      'Phiên tài khoản đã thay đổi',
    );
  });

  it('rejects an unresolved or different clan membership', () => {
    identity.user = { ...identity.user!, clanId: undefined };
    expect(() => requireInvitationAccount('invited-account', membership)).toThrow(
      'Thông tin tham gia đã thay đổi',
    );
    identity.user = { ...identity.user!, clanId: 'different-clan' };
    expect(() => requireInvitationAccount('invited-account', membership)).toThrow(
      'Thông tin tham gia đã thay đổi',
    );
  });

  it('rejects a changed role instead of treating it as this invitation completing', () => {
    identity.user = { ...identity.user!, role: 'clan-admin' };
    expect(() => requireInvitationAccount('invited-account', membership)).toThrow(
      'Thông tin tham gia đã thay đổi',
    );
  });
});
