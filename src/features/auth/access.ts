import type { AuthUser } from './schemas';

/** UI navigation only. BE must authorize every protected request independently. */
export function canManageClan(user: AuthUser | null | undefined): boolean {
  return Boolean(user?.clanId && ['clan-admin', 'platform-admin'].includes(user.role));
}

/** Managers maintain content and events, not genealogy, reviews or role assignments. */
export function canManageContent(user: AuthUser | null | undefined): boolean {
  return Boolean(user?.clanId && ['manager', 'clan-admin', 'platform-admin'].includes(user.role));
}
