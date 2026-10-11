import { describe, expect, it } from 'vitest';
import type { AuthUser } from '@/features/auth/schemas';
import { canCreateMember, canEditMember, canManageMemberQr } from './access';

const member: AuthUser = {
  id: 'test-member',
  fullName: 'Thành viên',
  email: 'member@example.test',
  role: 'member',
  clanId: 'nguyen-dinh',
  memberId: 'hung',
};
describe('member product permissions', () => {
  it('ordinary members edit only their linked profile, not create or edit others', () => {
    expect(canCreateMember(member)).toBe(false);
    expect(canEditMember(member, 'hung')).toBe(true);
    expect(canEditMember(member, 'an')).toBe(false);
    expect(canManageMemberQr(member, 'hung')).toBe(true);
    expect(canManageMemberQr(member, 'an')).toBe(false);
  });
  it('contributors create and propose changes but cannot revoke another member QR', () => {
    const contributor = { ...member, role: 'contributor' as const };
    expect(canCreateMember(contributor)).toBe(true);
    expect(canEditMember(contributor, 'an')).toBe(true);
    expect(canManageMemberQr(contributor, 'an')).toBe(false);
  });
  it('requires clan membership and allows managers to manage sharing', () => {
    expect(canCreateMember({ ...member, clanId: undefined, role: 'clan-admin' })).toBe(false);
    expect(canEditMember(null, 'hung')).toBe(false);
    expect(canManageMemberQr({ ...member, role: 'clan-admin' }, 'an')).toBe(true);
  });
});
