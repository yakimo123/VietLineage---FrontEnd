import type { AuthUser } from './schemas';

/** UI navigation only. BE must authorize every protected request independently. */
export function canManageClan(user: AuthUser | null | undefined): boolean {
  return !!user && ['manager', 'clan-admin', 'platform-admin'].includes(user.role);
}
