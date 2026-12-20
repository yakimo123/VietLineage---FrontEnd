import { useQuery } from '@tanstack/react-query';
import { personalInboxRepository } from './repository';
export function usePersonalUnread(userId: string, enabled = true) {
  return useQuery({
    queryKey: ['api', userId, 'personal-inbox', 'unread-count'],
    queryFn: async ({ signal }) =>
      (
        await personalInboxRepository.list(
          new URLSearchParams({ size: '1', status: 'UNREAD' }),
          signal,
        )
      ).unreadCount,
    enabled,
    retry: false,
    refetchInterval: 30000,
    refetchOnWindowFocus: true,
  });
}
