import { canManageContent } from '@/features/auth/access';
import type { AuthUser } from '@/features/auth/schemas';
import type { FamilyEvent } from './types';

/** Offline identity fallback never borrows a seeded member's profile. */
export function eventParticipantId(user: AuthUser | null | undefined): string | null {
  return user ? (user.memberId ?? `account:${user.id}`) : null;
}

export function canViewEvent(event: FamilyEvent, user: AuthUser | null | undefined): boolean {
  if (!user?.clanId) return false;
  if (canManageContent(user)) return true;
  if (event.publication === 'draft') return false;
  if (event.visibility !== 'private') return true;
  const identity = eventParticipantId(user);
  return !!identity && !!event.invitedMemberIds?.includes(identity);
}
