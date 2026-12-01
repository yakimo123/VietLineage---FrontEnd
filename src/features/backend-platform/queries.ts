import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/features/auth/session';
import { useNativeCommand } from '@/features/backend-common';
import { ApiError } from '@/shared/api/client';
import { platformRepository as repository } from './repository';
import type { AdminUser, UserStatus } from './model';

const base = (userId: string) => ['api', userId, 'platform'] as const;
const list = { placeholderData: keepPreviousData, retry: false, staleTime: 20_000 } as const;
const websiteThemesKey = (userId: string) => [...base(userId), 'website-themes'] as const;

function useUserId() {
  const { session } = useSession();
  return session?.user.id ?? 'anonymous';
}

export function usePlatformWebsiteThemes(page: number) {
  const userId = useUserId();
  return useQuery({
    queryKey: [...websiteThemesKey(userId), page],
    queryFn: ({ signal }) => repository.websiteThemes(page, signal),
    ...list,
  });
}

export function usePlatformWebsiteTheme(id: number | null) {
  const userId = useUserId();
  return useQuery({
    queryKey: [...base(userId), 'website-theme', id],
    queryFn: ({ signal }) => repository.websiteTheme(id!, signal),
    enabled: id !== null,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

export function useRefreshWebsiteThemes() {
  const client = useQueryClient();
  const userId = useUserId();
  return () =>
    Promise.all(
      [
        websiteThemesKey(userId),
        [...base(userId), 'audit'],
        ['api', userId, 'website-themes'],
        ['api', userId, 'website'],
        ['api', userId, 'site'],
        ['website-sharing'],
      ].map((queryKey) => client.invalidateQueries({ queryKey })),
    );
}

/** Whether the server treats this account as a platform administrator (asked once a session). */
export function usePlatformAdmin(enabled = true) {
  const userId = useUserId();
  return useQuery({
    queryKey: [...base(userId), 'me'],
    queryFn: ({ signal }) => repository.me(signal),
    enabled: enabled && userId !== 'anonymous',
    retry: false,
    staleTime: 5 * 60_000,
  });
}

export function usePlatformStats() {
  const userId = useUserId();
  return useQuery({
    queryKey: [...base(userId), 'stats'],
    queryFn: ({ signal }) => repository.stats(signal),
    retry: false,
    staleTime: 20_000,
  });
}

export function usePlatformUsers(
  page: number,
  filters: { status?: UserStatus; role?: string; email?: string },
) {
  const userId = useUserId();
  return useQuery({
    queryKey: [...base(userId), 'users', page, filters],
    queryFn: ({ signal }) => repository.users(page, filters, signal),
    ...list,
  });
}

export function usePlatformUser(id: number | null) {
  const userId = useUserId();
  return useQuery({
    queryKey: [...base(userId), 'user', id],
    queryFn: ({ signal }) => repository.user(id!, signal),
    enabled: id !== null,
    retry: false,
  });
}

export function usePlatformClans(page: number, name: string) {
  const userId = useUserId();
  return useQuery({
    queryKey: [...base(userId), 'clans', page, name],
    queryFn: ({ signal }) => repository.clans(page, name, signal),
    ...list,
  });
}

export function usePlatformClan(id: number | null) {
  const userId = useUserId();
  return useQuery({
    queryKey: [...base(userId), 'clan', id],
    queryFn: ({ signal }) => repository.clan(id!, signal),
    enabled: id !== null,
    retry: false,
  });
}

export function usePlatformAudit(
  page: number,
  filters: { action?: string; entityType?: string; from?: string; to?: string },
) {
  const userId = useUserId();
  return useQuery({
    queryKey: [...base(userId), 'audit', page, filters],
    queryFn: ({ signal }) => repository.audit(page, filters, signal),
    ...list,
  });
}

export function usePlatformSettings() {
  const userId = useUserId();
  return useQuery({
    queryKey: [...base(userId), 'settings'],
    queryFn: ({ signal }) => repository.settings(signal),
    retry: false,
    staleTime: 20_000,
  });
}

export function usePlatformPlans(page: number) {
  const userId = useUserId();
  return useQuery({
    queryKey: [...base(userId), 'plans', page],
    queryFn: ({ signal }) => repository.plans(page, signal),
    ...list,
  });
}

export function usePlatformOrders(page: number, state: string) {
  const userId = useUserId();
  return useQuery({
    queryKey: [...base(userId), 'orders', page, state],
    queryFn: ({ signal }) => repository.orders(page, state || undefined, signal),
    ...list,
  });
}

export function usePlatformPayments(page: number, result: string) {
  const userId = useUserId();
  return useQuery({
    queryKey: [...base(userId), 'payments', page, result],
    queryFn: ({ signal }) => repository.payments(page, result || undefined, signal),
    ...list,
  });
}

/** After a status change every console read is taken again from the server. */
export function useRefreshPlatform() {
  const client = useQueryClient();
  const userId = useUserId();
  return () => client.invalidateQueries({ queryKey: base(userId) });
}

/** Keep the rejected draft intact, but refresh the baseline used when its dialog opens again. */
export function usePlatformCommand() {
  const command = useNativeCommand();
  const refresh = useRefreshPlatform();
  return {
    ...command,
    run<T>(operation: () => Promise<T>, completed?: (value: T) => void) {
      return command.run(async () => {
        try {
          return await operation();
        } catch (error) {
          if (error instanceof ApiError && error.errorCode === 'SUBSCRIPTION_VERSION_CONFLICT')
            await refresh();
          throw error;
        }
      }, completed);
    },
  };
}

/** Shows a changed account at once, before the console reads it again. */
export function useShowPlatformUser() {
  const client = useQueryClient();
  const userId = useUserId();
  return (account: AdminUser) =>
    client.setQueryData([...base(userId), 'user', account.id], account);
}

export function useSettingsRevisions(page: number, enabled: boolean) {
  const userId = useUserId();
  return useQuery({
    queryKey: [...base(userId), 'settings-revisions', page],
    queryFn: ({ signal }) => repository.settingsRevisions(page, signal),
    enabled,
    ...list,
    // Read afresh each time the history opens, so the newest change is never missing.
    gcTime: 0,
  });
}

export function usePlanRevisions(planId: number | null, page: number) {
  const userId = useUserId();
  return useQuery({
    queryKey: [...base(userId), 'plan-revisions', planId, page],
    queryFn: ({ signal }) => repository.planRevisions(planId!, page, signal),
    enabled: planId !== null,
    ...list,
    // Read afresh each time the history opens, so the newest change is never missing.
    gcTime: 0,
  });
}

/** A clan's plan, limits and usage, with its restoration slots (admin view, no family data). */
export function usePlatformClanPlan(clanId: number) {
  const userId = useUserId();
  const plan = useQuery({
    queryKey: [...base(userId), 'clan-plan', clanId],
    queryFn: ({ signal }) => repository.clanSubscription(clanId, signal),
    retry: false,
    staleTime: 20_000,
  });
  const retro = useQuery({
    queryKey: [...base(userId), 'clan-retro', clanId],
    queryFn: ({ signal }) => repository.clanRetroUsage(clanId, signal),
    retry: false,
    staleTime: 20_000,
  });
  return { plan, retro };
}

export function usePlatformRestorations(page: number, status: string) {
  const userId = useUserId();
  return useQuery({
    queryKey: [...base(userId), 'restorations', page, status],
    queryFn: ({ signal }) => repository.restorationRequests(page, { status }, signal),
    ...list,
  });
}
