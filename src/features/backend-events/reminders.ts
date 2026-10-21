import { useQuery } from '@tanstack/react-query';
import { backendEventsRepository } from './repository';

/** The inbox title is a fixed English placeholder and the item carries no clan id. */
export const GENERIC_REMINDER_TITLE = 'Event reminder';

/**
 * Resolves a reminder's event inside the clan the user has open. A miss (another clan, a deleted
 * or hidden event) keeps a neutral Vietnamese title instead of guessing.
 */
export function useReminderEvent(
  identity: string,
  clanId: number | null | undefined,
  eventId: number,
  title: string,
) {
  const generic = title.trim() === GENERIC_REMINDER_TITLE;
  const lookup = generic && typeof clanId === 'number' && clanId > 0;
  const event = useQuery({
    queryKey: ['api', identity, 'event-detail', clanId, eventId],
    queryFn: ({ signal }) => backendEventsRepository.detail(clanId!, eventId, signal),
    enabled: lookup,
    retry: false,
    staleTime: 60_000,
  });
  const resolved = lookup && event.isSuccess ? event.data : undefined;
  return {
    title: !generic ? title : (resolved?.name ?? 'Lời nhắc sự kiện của dòng họ'),
    event: resolved,
    resolving: lookup && event.isPending,
  };
}
