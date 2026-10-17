import { events } from '../data';
import { eventFormSchema } from '../schema';
import { readSavedParticipants, summarizeParticipants } from '../participants-repository';
import { readStoredEvents, reconcileInvitations, writeLocalEventState } from '../local-state';
import type { EventFormValues } from '../schema';
import type { EventRepository } from '../repository';
import type { FamilyEvent } from '../types';
import { assertEventSaveBaseline } from '../event-save-conflict';

export function readLocalEvents(): FamilyEvent[] {
  const changes = readStoredEvents();
  const records = new Map(events.map((event) => [event.id, event]));
  changes.forEach((event) => records.set(event.id, event));
  return [...records.values()].map((event) => {
    const participants = readSavedParticipants(event.id);
    return participants
      ? {
          ...event,
          attendeeCount: summarizeParticipants(participants).people,
          invitedMemberIds: participants.map((item) => item.memberId),
        }
      : event;
  });
}

export const localEventRepository: EventRepository = {
  async list() {
    return readLocalEvents();
  },
  async save(input: EventFormValues, publication, id, baseline) {
    input = eventFormSchema.parse(input);
    const existing = id ? readLocalEvents().find((event) => event.id === id) : undefined;
    if (id && !existing)
      throw new Error('Sự kiện không còn tồn tại. Vui lòng quay lại lịch và thử lại.');
    if (existing && baseline) assertEventSaveBaseline(existing, baseline);
    const eventId = id ?? `event-${crypto.randomUUID()}`;
    const participants = reconcileInvitations(
      readSavedParticipants(eventId) ?? [],
      input.invitedMemberIds,
    );
    const event: FamilyEvent = {
      ...existing,
      ...input,
      id: eventId,
      attendeeCount: summarizeParticipants(participants).people,
      invitedMemberIds: participants.map((item) => item.memberId),
      publication,
      updatedAt: new Date().toISOString(),
      agenda: [...input.agenda].sort((a, b) => a.time.localeCompare(b.time)),
    };
    const records = readLocalEvents().filter((item) => item.id !== event.id);
    writeLocalEventState([...records, event], event.id, participants);
    return event;
  },
};
