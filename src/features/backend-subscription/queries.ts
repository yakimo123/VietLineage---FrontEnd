import { useQuery } from '@tanstack/react-query';
import { subscriptionApi } from './repository';

export const subscriptionKeys = {
  plans: (userId: string) => ['api', userId, 'subscription-plans'] as const,
  restorationPackages: (userId: string) => ['api', userId, 'restoration-packages'] as const,
  current: (userId: string, clanId: number) =>
    ['api', userId, 'clan-subscription', clanId] as const,
  usage: (userId: string, clanId: number) => ['api', userId, 'subscription-usage', clanId] as const,
  clanOrders: (userId: string, clanId: number) =>
    ['api', userId, 'subscription-orders', 'clan', clanId] as const,
  orders: (userId: string) => ['api', userId, 'subscription-orders'] as const,
};

export function useSubscriptionPlans(userId: string) {
  return useQuery({
    queryKey: subscriptionKeys.plans(userId),
    queryFn: ({ signal }) => subscriptionApi.plans(signal),
    retry: false,
    staleTime: 60_000,
  });
}

export function useRestorationPackages(userId: string) {
  return useQuery({
    queryKey: subscriptionKeys.restorationPackages(userId),
    queryFn: ({ signal }) => subscriptionApi.restorationPackages(signal),
    retry: false,
    staleTime: 60_000,
  });
}

export function useClanSubscription(userId: string, clanId: number) {
  return useQuery({
    queryKey: subscriptionKeys.current(userId, clanId),
    queryFn: ({ signal }) => subscriptionApi.current(clanId, signal),
    retry: false,
    staleTime: 30_000,
  });
}

/** Chỉ chủ dòng họ được xem mức đã dùng; tài khoản khác không gọi để khỏi nhận lỗi quyền. */
export function useSubscriptionUsage(userId: string, clanId: number, enabled: boolean) {
  return useQuery({
    queryKey: subscriptionKeys.usage(userId, clanId),
    queryFn: ({ signal }) => subscriptionApi.usage(clanId, signal),
    enabled,
    retry: false,
    staleTime: 30_000,
  });
}

/** `waiting`: đang chờ máy chủ nhận xác nhận thanh toán, đọc lại vài giây một lần. */
export function useMySubscriptionOrders(userId: string, waiting: boolean, enabled = true) {
  return useQuery({
    queryKey: subscriptionKeys.orders(userId),
    queryFn: ({ signal }) => subscriptionApi.orders(0, signal),
    enabled,
    retry: false,
    staleTime: 10_000,
    refetchInterval: waiting ? 4_000 : false,
  });
}

export function useClanSubscriptionOrders(userId: string, clanId: number, waiting: boolean) {
  return useQuery({
    queryKey: subscriptionKeys.clanOrders(userId, clanId),
    queryFn: ({ signal }) => subscriptionApi.clanOrders(clanId, signal),
    retry: false,
    staleTime: 10_000,
    refetchInterval: waiting ? 4_000 : false,
  });
}
