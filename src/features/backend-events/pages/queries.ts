import { keepPreviousData, useQuery } from '@tanstack/react-query';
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

/** The clan's places by id, to show where each event happens. */
export function useLocations(clanId: number) {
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
    retry: false,
    staleTime: 60_000,
  });
}

export function useEventDetail(clanId: number, eventId: number | null) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: ['api', userId, 'event', clanId, eventId],
    queryFn: ({ signal }) => repository.detail(clanId, eventId!, signal),
    enabled: eventId !== null,
    retry: false,
    staleTime: 10_000,
  });
}
