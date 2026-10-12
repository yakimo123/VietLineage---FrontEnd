import { describe, expect, it } from 'vitest';
import type { AuthUser } from '@/features/auth/schemas';
import { canCreateMember, canEditMember, canManageMemberQr, requiresMemberReview } from './access';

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
  it('content managers only edit their own linked profile and manage their own QR', () => {
    const manager = { ...member, role: 'manager' as const };
    expect(canCreateMember(manager)).toBe(false);
    expect(canEditMember(manager, 'hung')).toBe(true);
    expect(canEditMember(manager, 'an')).toBe(false);
    expect(canManageMemberQr(manager, 'hung')).toBe(true);
    expect(canManageMemberQr(manager, 'an')).toBe(false);
    expect(canEditMember({ ...manager, memberId: undefined }, 'hung')).toBe(false);
  });
  it('requires clan membership and allows clan administrators to manage sharing', () => {
    expect(canCreateMember({ ...member, clanId: undefined, role: 'clan-admin' })).toBe(false);
    expect(canEditMember(null, 'hung')).toBe(false);
    expect(canManageMemberQr({ ...member, role: 'clan-admin' }, 'an')).toBe(true);
    expect(canManageMemberQr({ ...member, clanId: undefined, role: 'manager' }, 'hung')).toBe(
      false,
    );
  });

  it('requires ordinary members and content managers to propose even for newly added profiles', () => {
    const localRecord = { isDemoAddition: true };
    expect(requiresMemberReview(member, localRecord, '')).toBe(true);
    expect(requiresMemberReview({ ...member, role: 'manager' }, localRecord, '')).toBe(true);
    expect(requiresMemberReview({ ...member, role: 'contributor' }, localRecord, '')).toBe(false);
    expect(requiresMemberReview({ ...member, role: 'clan-admin' }, localRecord, 'an')).toBe(true);
    expect(requiresMemberReview({ ...member, role: 'clan-admin' }, {}, '')).toBe(true);
  });
});
