import type { AuthUser } from '@/features/auth/schemas';

/** UX permission checks only. Production requests must also be authorized by BE. */
export function canCreateMember(user: AuthUser | null | undefined) {
  return Boolean(user?.clanId && user.role !== 'member');
}

export function canEditMember(user: AuthUser | null | undefined, memberId: string) {
  return canCreateMember(user) || Boolean(user?.clanId && user.memberId === memberId);
}

export function canManageMemberQr(user: AuthUser | null | undefined, memberId: string) {
  return Boolean(
    user?.clanId &&
    (user.memberId === memberId || ['manager', 'clan-admin', 'platform-admin'].includes(user.role)),
  );
}
