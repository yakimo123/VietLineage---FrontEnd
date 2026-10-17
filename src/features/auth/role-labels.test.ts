import { describe, expect, it } from 'vitest';
import { accountRoleLabels } from './role-labels';
import { authUserSchema } from './schemas';
import { offlineSeedAccounts } from './api/offline-seeds';

describe('account role display labels', () => {
  it('covers every authenticated role without treating Guest as an account role', () => {
    expect(Object.keys(accountRoleLabels).sort()).toEqual(
      [...authUserSchema.shape.role.options].sort(),
    );
    expect(accountRoleLabels).not.toHaveProperty('guest');
  });

  it('distinguishes genealogy contribution, content management, and administration', () => {
    expect(accountRoleLabels.contributor).toBe('Cộng tác viên gia phả');
    expect(accountRoleLabels.manager).toBe('Quản lý nội dung');
    expect(accountRoleLabels['clan-admin']).toBe('Quản trị dòng họ');
    expect(accountRoleLabels['platform-admin']).toBe('Quản trị nền tảng');
    expect(new Set(Object.values(accountRoleLabels)).size).toBe(5);
  });

  it('provides a separate platform fixture without a private clan or member identity', () => {
    expect(offlineSeedAccounts.map(({ user }) => user.role)).toEqual([
      'clan-admin',
      'member',
      'contributor',
      'manager',
      'platform-admin',
    ]);
    const platform = offlineSeedAccounts.find(({ user }) => user.role === 'platform-admin')!;
    expect(platform.user.clanId).toBeUndefined();
    expect(platform.user.memberId).toBeUndefined();
    for (const { user } of offlineSeedAccounts) expect(accountRoleLabels[user.role]).toBeTruthy();
  });
});
