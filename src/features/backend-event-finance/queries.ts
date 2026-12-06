import { useState } from 'react';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/shared/api/client';
import { tokenSessionEpoch } from '@/shared/api/token-session';
import { useApiClan } from '@/features/backend-workspace/clan-context';
import { vietnamWallClock } from '@/features/backend-events/model';
import { backendEventsRepository } from '@/features/backend-events/repository';
import { sepayApi } from '@/features/backend-donations/sepay-repository';
import { eventFinanceRepository as repository } from './repository';
import type { PlanState } from './model';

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
    refetchInterval: ({ state }) => {
      const plan = state.data;
      const cutoff = plan?.effectiveCollectionClosesAt;
      if (plan?.state !== 'FUNDRAISING' || !cutoff) return false;
      return cutoff.slice(0, 19) <= vietnamWallClock(new Date()) ? 15_000 : 60_000;
    },
  });
}

/** Cash receipts, 20 a page: every one for the owner, or the account's own as the donor. */
export function useCashReceipts(
  clanId: number,
  eventId: number,
  scope: 'all' | 'mine',
  enabled: boolean,
) {
  const { userId } = useApiClan();
  return useInfiniteQuery({
    queryKey: [...financeKey(userId, clanId, eventId), 'cash', scope],
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) =>
      scope === 'all'
        ? repository.cashList(clanId, eventId, pageParam, signal)
        : repository.cashMine(clanId, eventId, pageParam, signal),
    getNextPageParam: (last) => (last.last ? undefined : last.pageNumber + 1),
    enabled,
    retry: false,
    staleTime: 5_000,
  });
}

export function useCashReceipt(clanId: number, eventId: number, cashId: number | null) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: [...financeKey(userId, clanId, eventId), 'cash', 'receipt', cashId],
    queryFn: ({ signal }) => repository.cash(clanId, eventId, cashId!, signal),
    enabled: cashId != null,
    retry: false,
    staleTime: 5_000,
  });
}

/** Only the cash side of the report is parsed here, so it keeps a key of its own. */
export function useCashReport(clanId: number, eventId: number, enabled: boolean) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: [...financeKey(userId, clanId, eventId), 'report', 'cash'],
    queryFn: ({ signal }) => repository.cashReport(clanId, eventId, signal),
    enabled,
    retry: false,
    staleTime: 5_000,
  });
}

/** Expenses, 20 a page: every one for the owner, the approved and paid ones for members. */
export function useExpenses(clanId: number, eventId: number, enabled: boolean) {
  const { userId } = useApiClan();
  return useInfiniteQuery({
    queryKey: [...financeKey(userId, clanId, eventId), 'expense', 'list'],
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => repository.expenses(clanId, eventId, pageParam, signal),
    getNextPageParam: (last) => (last.last ? undefined : last.pageNumber + 1),
    enabled,
    retry: false,
    staleTime: 5_000,
  });
}

export function useExpense(clanId: number, eventId: number, expenseId: number | null) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: [...financeKey(userId, clanId, eventId), 'expense', 'one', expenseId],
    queryFn: ({ signal }) => repository.expense(clanId, eventId, expenseId!, signal),
    enabled: expenseId != null,
    retry: false,
    staleTime: 5_000,
  });
}

/** The spending side of the report, parsed apart from the cash side, so it has its own key. */
export function useExpenseReport(clanId: number, eventId: number, enabled: boolean) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: [...financeKey(userId, clanId, eventId), 'report', 'expense'],
    queryFn: ({ signal }) => repository.expenseReport(clanId, eventId, signal),
    enabled,
    retry: false,
    staleTime: 5_000,
  });
}

/** The whole report, parsed apart from the cash and spending sides, so it has its own key. */
export function useFinanceReport(clanId: number, eventId: number, enabled: boolean) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: [...financeKey(userId, clanId, eventId), 'report', 'full'],
    queryFn: ({ signal }) => repository.report(clanId, eventId, signal),
    enabled,
    retry: false,
    staleTime: 5_000,
  });
}

type Book = 'contributions' | 'entries' | 'history';
/** One of the owner's books of the event, 20 rows a page, newest first. */
function useBook<T extends { last: boolean; pageNumber: number }>(
  clanId: number,
  eventId: number,
  book: Book,
  enabled: boolean,
  read: (index: number, signal: AbortSignal) => Promise<T>,
) {
  const { userId } = useApiClan();
  return useInfiniteQuery({
    queryKey: [...financeKey(userId, clanId, eventId), 'book', book],
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => read(pageParam, signal),
    getNextPageParam: (last) => (last.last ? undefined : last.pageNumber + 1),
    enabled,
    retry: false,
    staleTime: 5_000,
  });
}
export const useContributions = (clanId: number, eventId: number, enabled: boolean) =>
  useBook(clanId, eventId, 'contributions', enabled, (index, signal) =>
    repository.contributions(clanId, eventId, index, signal),
  );
export const useEntries = (clanId: number, eventId: number, enabled: boolean) =>
  useBook(clanId, eventId, 'entries', enabled, (index, signal) =>
    repository.entries(clanId, eventId, index, signal),
  );
export const useHistory = (clanId: number, eventId: number, enabled: boolean) =>
  useBook(clanId, eventId, 'history', enabled, (index, signal) =>
    repository.history(clanId, eventId, index, signal),
  );

/** Bank campaigns of the event still open, and what else is left before settlement. */
export function useSettlementChecks(clanId: number, eventId: number, state: PlanState) {
  const { userId } = useApiClan();
  const key = [...financeKey(userId, clanId, eventId), 'settlement', state];
  const enabled = state === 'FUNDRAISING' || state === 'CLOSED';
  const campaigns = useQuery({
    queryKey: [...key, 'campaigns'],
    queryFn: ({ signal }) => repository.openCampaigns(clanId, eventId, signal),
    enabled,
    retry: false,
    staleTime: 5_000,
  });
  const work = useQuery({
    queryKey: [...key, 'work'],
    queryFn: ({ signal }) => repository.openWork(clanId, eventId, signal),
    enabled,
    retry: false,
    staleTime: 5_000,
  });
  return { campaigns, work };
}

/** A campaign closed from the settlement steps: the donation pages read their campaigns again. */
export function useReloadCampaigns(clanId: number) {
  const client = useQueryClient();
  const { userId } = useApiClan();
  return () =>
    client.invalidateQueries({ queryKey: ['api', userId, 'donation-campaigns', clanId] });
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
