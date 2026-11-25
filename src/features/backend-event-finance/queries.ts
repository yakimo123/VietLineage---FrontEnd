import { useState } from 'react';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/shared/api/client';
import { tokenSessionEpoch } from '@/shared/api/token-session';
import { useApiClan } from '@/features/backend-workspace/clan-context';
import { backendEventsRepository } from '@/features/backend-events/repository';
import { sepayApi } from '@/features/backend-donations/sepay-repository';
import { eventFinanceRepository as repository } from './repository';

/** Everything finance of one event for one signed-in account, cleared together after a write. */
const financeKey = (userId: string, clanId: number, eventId: number) =>
  ['api', userId, 'event-finance', clanId, eventId] as const;

export function useEventPlan(clanId: number, eventId: number, enabled = true) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: [...financeKey(userId, clanId, eventId), 'plan'],
    queryFn: ({ signal }) => repository.plan(clanId, eventId, signal),
    enabled,
    retry: false,
    staleTime: 5_000,
  });
}

/** After a command, or a refusal meaning the plan moved on: read the server's plan again. */
export function useReloadFinance(clanId: number, eventId: number) {
  const client = useQueryClient();
  const { userId } = useApiClan();
  return () => client.invalidateQueries({ queryKey: financeKey(userId, clanId, eventId) });
}

/** Accounts an item can be given to: the same owner-only list as the event's coordinator. */
export function useAssigneeOptions(clanId: number) {
  const { userId } = useApiClan();
  const [epoch] = useState(tokenSessionEpoch);
  return useInfiniteQuery({
    queryKey: ['api', userId, 'event-responsible-candidates', clanId, epoch],
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => {
      if (tokenSessionEpoch() !== epoch) throw new ApiError('Phiên tài khoản đã thay đổi.', 401);
      return backendEventsRepository.responsibleCandidates(clanId, pageParam, signal);
    },
    getNextPageParam: (last) => (last.last ? undefined : last.pageNumber + 1),
    retry: false,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
}

/** The clan's SePay link decides which kind of money a plan must hold to open bank campaigns. */
export function useBankMode(clanId: number) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: ['api', userId, 'donation-bank-hub', clanId, 'status'],
    queryFn: ({ signal }) => sepayApi.status(clanId, signal),
    retry: false,
    staleTime: 30_000,
  });
}
