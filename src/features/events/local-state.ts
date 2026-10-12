import { z } from 'zod';
import { readDemo, writeDemo } from '@/shared/lib/demo-storage';
import { storedEventSchema } from './schema';
import type { FamilyEvent } from './types';

export const participantSchema = z.object({
  memberId: z.string(),
  displayName: z.string().max(150).optional(),
  response: z.enum(['pending', 'attending', 'declining']),
  companions: z.number().int().min(0).max(10),
  updatedAt: z.iso.datetime().nullable(),
});
export type EventParticipant = z.infer<typeof participantSchema>;
const stateSchema = z.object({
  records: z.array(storedEventSchema),
  participants: z.record(z.string(), z.array(participantSchema)),
});
type LocalEventState = z.infer<typeof stateSchema>;
const stateKey = 'events.state';

function readState() {
  return readDemo<LocalEventState | null>(
    stateKey,
    null,
    (value): value is LocalEventState | null =>
      value === null || stateSchema.safeParse(value).success,
  );
}

/** Legacy keys remain read-only so existing browser records survive this migration. */
export function readStoredEvents(): FamilyEvent[] {
  return (
    readState()?.records ??
    readDemo<FamilyEvent[]>(
      'events.records',
      [],
      (value): value is FamilyEvent[] => z.array(storedEventSchema).safeParse(value).success,
    )
  );
}

export function readStoredParticipants(eventId: string): EventParticipant[] | null {
  const state = readState();
  if (state && Object.hasOwn(state.participants, eventId))
    return state.participants[eventId] ?? null;
  return readDemo<EventParticipant[] | null>(
    `event-participants:${eventId}`,
    null,
    (value): value is EventParticipant[] | null =>
      value === null || z.array(participantSchema).safeParse(value).success,
  );
}

/** A single setItem commits event data and invitations together, or changes neither. */
export function writeLocalEventState(
  records: FamilyEvent[],
  eventId: string,
  participants: EventParticipant[],
) {
  const state = stateSchema.parse({
    records,
    participants: { ...readState()?.participants, [eventId]: participants },
  });
  if (!writeDemo(stateKey, state))
    throw new Error('Không lưu được dữ liệu sự kiện trên thiết bị. Vui lòng thử lại.');
}

export function reconcileInvitations(
  saved: EventParticipant[],
  invitedIds: string[],
): EventParticipant[] {
  return [...new Set(invitedIds)].map(
    (memberId) =>
      saved.find((item) => item.memberId === memberId) ?? {
        memberId,
        response: 'pending',
        companions: 0,
        updatedAt: null,
      },
  );
}
