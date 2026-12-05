import { describe, expect, it } from 'vitest';
import { accountSchema, candidateSchema, invitationSchema, isEmailAddress } from './model';

describe('isEmailAddress (round 7, P0-2)', () => {
  it('refuses what the repository would refuse before sending, so a dialog never lets it through', () => {
    for (const typed of ['a@b.c', 'ten..hai@gmail.com', 'a@b', 'ten@', '@gmail.com', '', '   '])
      expect(isEmailAddress(typed), typed).toBe(false);
  });

  it('takes an ordinary address, with the spaces around it ignored', () => {
    for (const typed of ['ten@gmail.com', '  ten@gmail.com  ', 'Cho.Loi.Moi@example.test'])
      expect(isEmailAddress(typed), typed).toBe(true);
  });
});

describe('reading addresses the server already holds (round 7, P2-29)', () => {
  // The server accepts `a@b` (an invitation made straight through the API); one such row must
  // not make the whole invitation tab fail. The format is checked only when sending.
  const invitation = {
    id: 7,
    clanId: 3,
    inviterId: 1,
    inviteeEmail: 'a@b',
    inviteeId: null,
    inviteCode: 'ABCD-1234',
    status: 'PENDING',
    expiredAt: '2026-12-12T00:00:00',
  };

  it('keeps an invitation whose address the dialogs would refuse', () => {
    expect(invitationSchema.safeParse(invitation).success).toBe(true);
    expect(isEmailAddress(invitation.inviteeEmail)).toBe(false);
  });

  it('keeps an account or a looked-up account with such an address', () => {
    expect(
      candidateSchema.safeParse({
        userId: 4,
        fullName: 'Lê Văn An',
        email: 'a@b',
        alreadyMember: false,
        membershipStatus: null,
        roleId: null,
        roleName: null,
      }).success,
    ).toBe(true);
    expect(
      accountSchema.safeParse({
        id: 4,
        email: 'a@b',
        fullName: 'Lê Văn An',
        phone: null,
        avatarUrl: null,
        status: 'ACTIVE',
        phoneVerified: false,
        emailVerified: true,
      }).success,
    ).toBe(true);
  });
});
