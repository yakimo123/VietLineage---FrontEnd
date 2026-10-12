import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { appConfig } from '@/shared/config/env';
import { useSession } from '@/features/auth/session';
import { createLocalNotificationRepository } from './api/mock-adapter';
import type { NotificationPreferences, NotificationRepository } from './types';

function unavailable(): never {
  throw new Error(
    'Chưa có hợp đồng API thông báo từ BE. Cấu hình adapter của nhóm để tải dữ liệu thật.',
  );
}
const apiRepository: NotificationRepository = {
  async list() {
    return unavailable();
  },
  async markRead() {
    return unavailable();
  },
  async preferences() {
    return unavailable();
  },
  async savePreferences() {
    return unavailable();
  },
};
const listKey = ['notifications', appConfig.dataMode] as const;
const preferencesKey = ['notification-preferences', appConfig.dataMode] as const;
export const notificationPreferencesKey = (accountId: string | undefined) =>
  [...preferencesKey, accountId] as const;
function useAccountRepository() {
  const { session } = useSession();
  return {
    repository:
      appConfig.dataMode === 'mock'
        ? createLocalNotificationRepository(session?.user)
        : apiRepository,
    accountId: session?.user.id,
  };
}
export function useNotifications() {
  const { repository, accountId } = useAccountRepository();
  return useQuery({
    queryKey: [...listKey, accountId],
    queryFn: repository.list,
    enabled: !!accountId,
  });
}
export function useNotificationPreferences() {
  const { repository, accountId } = useAccountRepository();
  return useQuery({
    queryKey: notificationPreferencesKey(accountId),
    queryFn: repository.preferences,
    enabled: !!accountId,
  });
}
export function useReadNotifications() {
  const { repository, accountId } = useAccountRepository();
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ ids, read }: { ids: string[]; read: boolean }) => repository.markRead(ids, read),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: [...listKey, accountId] });
    },
  });
}
export function useSaveNotificationPreferences() {
  const { repository, accountId } = useAccountRepository();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (value: NotificationPreferences) => repository.savePreferences(value),
    onSuccess: (unused, value) => {
      void unused;
      client.setQueryData(notificationPreferencesKey(accountId), value);
    },
  });
}
