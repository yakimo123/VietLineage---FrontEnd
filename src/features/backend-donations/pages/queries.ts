import { useInfiniteQuery, useQueries, useQuery } from '@tanstack/react-query';
import { useApiClan } from '@/features/backend-workspace/clan-context';
import { backendEventsRepository } from '@/features/backend-events/repository';
import { nowAndLater } from '@/features/backend-events/pages/queries';
import { donationApi } from '../repository';
import type { Campaign } from '../model';

type Page<T> = { content: T[]; last: boolean; totalElements: number };

/** Reads page after page (20 each) up to a sane ceiling; lists here stay small in practice. */
async function allPages<T>(read: (page: number) => Promise<Page<T>>, ceiling = 10) {
  const items: T[] = [];
  for (let page = 0; page < ceiling; page += 1) {
    const result = await read(page);
    items.push(...result.content);
    if (result.last || !result.content.length) return { items, complete: true };
  }
  return { items, complete: false };
}

/** Campaigns the account may see: the owner sees drafts too, members only opened ones. */
export function useCampaigns(clanId: number) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: ['api', userId, 'donation-campaigns', clanId],
    queryFn: ({ signal }) => allPages((page) => donationApi.campaigns(clanId, page, signal), 5),
    retry: false,
    staleTime: 20_000,
  });
}

/** Recorded totals per campaign (bookkeeping by the clan, not a bank balance). */
export function useSummaries(clanId: number, campaigns: Campaign[]) {
  const { userId } = useApiClan();
  const results = useQueries({
    queries: campaigns.map((campaign) => ({
      queryKey: ['api', userId, 'donation-summary', clanId, campaign.id, campaign.version],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        donationApi.summary(clanId, campaign.id, signal),
      retry: false,
      staleTime: 30_000,
    })),
  });
  return new Map(campaigns.map((campaign, index) => [campaign.id, results[index]?.data]));
}

/** Receiving bank accounts; only the owner may read them. */
export function useFunds(clanId: number, enabled: boolean) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: ['api', userId, 'donation-funds', clanId],
    queryFn: ({ signal }) => allPages((page) => donationApi.funds(clanId, page, signal), 5),
    enabled,
    retry: false,
    staleTime: 30_000,
  });
}

/** The owner's view of every pledge in the clan, newest first. */
export function useClanLedger(clanId: number, enabled: boolean) {
  const { userId } = useApiClan();
  return useInfiniteQuery({
    queryKey: ['api', userId, 'donations', 'clan', clanId],
    queryFn: ({ pageParam, signal }) => donationApi.ledger(clanId, pageParam, signal),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.last ? undefined : last.pageNumber + 1),
    enabled,
    retry: false,
    staleTime: 20_000,
  });
}

/** The signed-in person's own pledges (all clans; pages filter to the current one). */
export function useMyDonations() {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: ['api', userId, 'donations', 'mine'],
    queryFn: ({ signal }) => allPages((page) => donationApi.mine(page, signal)),
    retry: false,
    staleTime: 20_000,
  });
}

/** Published upcoming events a campaign may be tied to. */
export function useCampaignEvents(clanId: number, enabled: boolean) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: ['api', userId, 'events', clanId, 'for-campaign'],
    queryFn: ({ signal }) => {
      const { now, later } = nowAndLater(3);
      return backendEventsRepository.list(
        clanId,
        0,
        { status: 'PUBLISHED', from: now, to: later, size: 50 },
        signal,
      );
    },
    enabled,
    retry: false,
    staleTime: 60_000,
  });
}
