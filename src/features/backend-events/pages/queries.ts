import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { preloadScreen } from '@/shared/lib/screen-preload';
import { useApiClan } from '@/features/backend-workspace/clan-context';
import { backendEventsRepository as repository } from '../repository';
import { vietnamWallClock, type EventType, type ServerLocation } from '../model';
import { monthRange } from './event-facts';

type Status = 'DRAFT' | 'PUBLISHED' | 'CANCELLED';

/** Every event touching one calendar month (the server returns overlapping events). */
export function useMonthEvents(
  clanId: number,
  year: number,
  month: number,
  filters: { type?: EventType; status?: Status },
) {
  const { userId } = useApiClan();
  const range = monthRange(year, month);
  return useQuery({
    queryKey: ['api', userId, 'events', clanId, 'month', year, month, filters],
    queryFn: ({ signal }) =>
      repository.list(clanId, 0, { ...range, ...filters, size: 100 }, signal),
    placeholderData: keepPreviousData,
    retry: false,
    staleTime: 20_000,
  });
}

/** A server count for the summary cards (one-row page, total only). */
export function useEventCount(
  clanId: number,
  key: string,
  filters: { type?: EventType; status?: Status; from?: string; to?: string },
  enabled = true,
) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: ['api', userId, 'events', clanId, 'count', key, filters],
    queryFn: async ({ signal }) =>
      (await repository.list(clanId, 0, { ...filters, size: 1 }, signal)).totalElements,
    enabled,
    retry: false,
    staleTime: 30_000,
  });
}

export function nowAndLater(years = 5) {
  const now = vietnamWallClock(new Date());
  const later = `${Number(now.slice(0, 4)) + years}${now.slice(4)}`;
  return { now, later };
}

/**
 * The next three published events within 400 days, read by the dashboard and the clan page
 * alike. The window starts when the read runs; the server includes events already under way.
 */
/** Published events in the next 400 days, nearest first; `size` caps how many are read (max 100). */
export function useUpcomingEvents(clanId: number, enabled = true, size = 3) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: ['api', userId, 'upcoming-events', clanId, size],
    queryFn: ({ signal }) => {
      const now = new Date();
      return repository.list(
        clanId,
        0,
        {
          status: 'PUBLISHED',
          from: vietnamWallClock(now),
          to: vietnamWallClock(new Date(now.getTime() + 400 * 86_400_000)),
          size,
        },
        signal,
      );
    },
    enabled,
    retry: false,
    staleTime: 30_000,
  });
}

/** The clan's places by id, to show where each event happens. */
export function useLocations(clanId: number, enabled = true) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: ['api', userId, 'locations', clanId],
    queryFn: async ({ signal }) => {
      const first = await repository.locations(clanId, 0, signal);
      return {
        list: first.content,
        byId: new Map<number, ServerLocation>(first.content.map((item) => [item.id, item])),
        complete: first.last,
      };
    },
    enabled,
    retry: false,
    staleTime: 60_000,
  });
}

const eventDetailQuery = (userId: string, clanId: number, eventId: number | null) => ({
  queryKey: ['api', userId, 'event', clanId, eventId] as const,
  queryFn: ({ signal }: { signal?: AbortSignal }) => repository.detail(clanId, eventId!, signal),
});

export function useEventDetail(clanId: number, eventId: number | null) {
  const { userId } = useApiClan();
  return useQuery({
    ...eventDetailQuery(userId, clanId, eventId),
    enabled: eventId !== null,
    retry: false,
    staleTime: 10_000,
  });
}

/**
 * Warms an event and its screen on intent (pointer, focus, press on a link to it), so the event
 * opens ready and its title can travel from the card to the page.
 */
export function useEventIntent(clanId: number) {
  const client = useQueryClient();
  const { userId } = useApiClan();
  return (eventId: number) => {
    preloadScreen(`/events/${eventId}`);
    void client.prefetchQuery({ ...eventDetailQuery(userId, clanId, eventId), staleTime: 10_000 });
  };
}
