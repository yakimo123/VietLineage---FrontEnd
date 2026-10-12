import type { AuthUser } from '@/features/auth/schemas';
import { canManageClan } from '@/features/auth/access';

/** UX permission checks only. Production requests must also be authorized by BE. */
export function canCreateMember(user: AuthUser | null | undefined) {
  return Boolean(user?.clanId && (user.role === 'contributor' || canManageClan(user)));
}

export function canEditMember(user: AuthUser | null | undefined, memberId: string) {
  return canCreateMember(user) || Boolean(user?.clanId && user.memberId === memberId);
}

/** Local draft records may be edited directly only by genealogy contributors/admins. */
export function requiresMemberReview(
  user: AuthUser | null | undefined,
  member: { isDemoAddition?: boolean; spouseId?: string },
  spouseId: string | undefined,
) {
  return (
    !canCreateMember(user) || !member.isDemoAddition || (spouseId ?? '') !== (member.spouseId ?? '')
  );
}

export function canManageMemberQr(user: AuthUser | null | undefined, memberId: string) {
  return Boolean(user?.clanId && (user.memberId === memberId || canManageClan(user)));
}
