import { canManageClan, canManageContent } from '@/features/auth/access';
import type { AuthUser } from '@/features/auth/schemas';

export type AdministrationAction =
  'person' | 'add-person' | 'review' | 'member-review-log' | 'public' | 'reset-public';

/** UI/local adapter policy only. Each production mutation needs server authorization. */
export function canMutateAdministration(
  user: AuthUser | null | undefined,
  action: AdministrationAction,
): boolean {
  return action === 'public' || action === 'reset-public'
    ? canManageContent(user)
    : canManageClan(user);
}
