import type { AuthUser } from './schemas';

/** UI navigation only. BE must authorize every protected request independently. */
export function canManageClan(user: AuthUser | null | undefined): boolean {
  return Boolean(user?.clanId && user.role === 'clan-admin');
}

/** Platform service administration never implies access to a clan's private genealogy. */
export function canManagePlatform(user: AuthUser | null | undefined): boolean {
  return user?.role === 'platform-admin';
}

/** Managers maintain content and events, not genealogy, reviews or role assignments. */
export function canManageContent(user: AuthUser | null | undefined): boolean {
  return Boolean(user?.clanId && ['manager', 'clan-admin'].includes(user.role));
}
