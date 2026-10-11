import { eventDateTime, getEventStatus } from '@/features/events/event-utils';
import type { FamilyEvent } from '@/features/events/types';

/** Input is already scoped by the events repository to the signed-in actor. */
export function upcomingPublishedEvents(events: FamilyEvent[], now: Date): FamilyEvent[] {
  return events
    .filter((event) => event.publication !== 'draft' && getEventStatus(event, now) === 'upcoming')
    .sort((a, b) => eventDateTime(a).getTime() - eventDateTime(b).getTime());
}
