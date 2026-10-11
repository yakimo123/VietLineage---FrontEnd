import { z } from 'zod';
import { readDemo, writeDemo } from '@/shared/lib/demo-storage';
import { events } from '../data';
import { eventFormSchema, storedEventSchema } from '../schema';
import {
  participantRepository,
  readSavedParticipants,
  summarizeParticipants,
} from '../participants-repository';
import type { EventFormValues } from '../schema';
import type { EventRepository } from '../repository';
import type { FamilyEvent } from '../types';

const key = 'events.records';
export function readLocalEvents(): FamilyEvent[] {
  const changes = readDemo<FamilyEvent[]>(
    key,
    [],
    (value): value is FamilyEvent[] => z.array(storedEventSchema).safeParse(value).success,
  );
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
  async save(input: EventFormValues, publication, id) {
    input = eventFormSchema.parse(input);
    const existing = id ? readLocalEvents().find((event) => event.id === id) : undefined;
    if (id && !existing)
      throw new Error('Sự kiện không còn tồn tại. Vui lòng quay lại lịch và thử lại.');
    const event: FamilyEvent = {
      ...existing,
      ...input,
      id: id ?? `event-${crypto.randomUUID()}`,
      attendeeCount: existing?.attendeeCount ?? 0,
      publication,
      updatedAt: new Date().toISOString(),
      agenda: [...input.agenda].sort((a, b) => a.time.localeCompare(b.time)),
    };
    const records = readLocalEvents().filter((item) => item.id !== event.id);
    if (!writeDemo(key, [...records, event]))
      throw new Error('Không lưu được dữ liệu trên trình duyệt. Kiểm tra bộ nhớ rồi thử lại.');
    participantRepository.syncInvitations(event.id, input.invitedMemberIds);
    return event;
  },
};
