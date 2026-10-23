import { useQueryClient } from '@tanstack/react-query';
import { apiDataRequest } from '@/shared/api/client';
import { preloadScreen } from '@/shared/lib/screen-preload';
import { useApiClan } from '@/features/backend-workspace/clan-context';
import { nativeMemberSchema, serverId } from '@/features/backend-genealogy/model';

/** One family member's profile, as the detail and edit screens read it. */
export const memberProfileQuery = (userId: string, memberId: number | null) => ({
  queryKey: ['api', userId, 'member', memberId] as const,
  queryFn: ({ signal }: { signal?: AbortSignal }) =>
    apiDataRequest(`/family-members/${serverId.parse(memberId)}`, nativeMemberSchema, { signal }),
});

/**
 * Warms a member's profile and its screen while the pointer rests on (or focus reaches) a link
 * to it, so the next screen is ready when the click lands and the portrait can travel there.
 */
export function useMemberIntent() {
  const client = useQueryClient();
  const { userId } = useApiClan();
  return (memberId: number) => {
    preloadScreen(`/members/${memberId}`);
    void client.prefetchQuery({ ...memberProfileQuery(userId, memberId), staleTime: 10_000 });
  };
}
