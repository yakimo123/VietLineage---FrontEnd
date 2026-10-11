import { z } from 'zod';
import { readDemo, writeDemo } from '@/shared/lib/demo-storage';
import { isMockMode } from '@/shared/config/env';

const participantSchema = z.object({
  memberId: z.string(),
  displayName: z.string().max(150).optional(),
  response: z.enum(['pending', 'attending', 'declining']),
  companions: z.number().int().min(0).max(10),
  updatedAt: z.iso.datetime().nullable(),
});
export type EventParticipant = z.infer<typeof participantSchema>;
export interface ParticipantRepository {
  list(eventId: string, invitedIds: string[]): EventParticipant[];
  save(eventId: string, participants: EventParticipant[]): void;
  syncInvitations(eventId: string, invitedIds: string[]): void;
}
export function readSavedParticipants(eventId: string) {
  return readDemo<EventParticipant[] | null>(
    `event-participants:${eventId}`,
    null,
    (value): value is EventParticipant[] | null =>
      value === null || z.array(participantSchema).safeParse(value).success,
  );
}
export function readParticipantResponse(eventId: string, identity: string | null) {
  if (!identity) return null;
  const record = readSavedParticipants(eventId)?.find((item) => item.memberId === identity);
  return record && record.response !== 'pending'
    ? {
        response: record.response,
        companions: record.companions,
        updatedAt: record.updatedAt ?? '',
      }
    : null;
}
/** Local adapter: no invitation is sent and no participant's server response is changed. */
export const participantRepository: ParticipantRepository = {
  list(eventId, invitedIds) {
    const saved = readSavedParticipants(eventId);
    return (
      saved ??
      [...new Set(invitedIds)].map((memberId) => ({
        memberId,
        response: 'pending' as const,
        companions: 0,
        updatedAt: null,
      }))
    );
  },
  save(eventId, participants) {
    if (!isMockMode)
      throw new Error('API người tham dự chưa được cấu hình. Chưa có dữ liệu nào được gửi.');
    const records = z.array(participantSchema).parse(participants);
    if (!writeDemo(`event-participants:${eventId}`, records))
      throw new Error('Không lưu được danh sách tham dự trên thiết bị. Vui lòng thử lại.');
  },
  syncInvitations(eventId, invitedIds) {
    const saved = readSavedParticipants(eventId) ?? [];
    this.save(
      eventId,
      [...new Set(invitedIds)].map(
        (memberId) =>
          saved.find((item) => item.memberId === memberId) ?? {
            memberId,
            response: 'pending',
            companions: 0,
            updatedAt: null,
          },
      ),
    );
  },
};
export function summarizeParticipants(participants: EventParticipant[]) {
  return {
    invited: participants.length,
    attending: participants.filter((item) => item.response === 'attending').length,
    pending: participants.filter((item) => item.response === 'pending').length,
    declining: participants.filter((item) => item.response === 'declining').length,
    people: participants.reduce(
      (sum, item) => sum + (item.response === 'attending' ? 1 + item.companions : 0),
      0,
    ),
  };
}
export function csvCell(value: string | number) {
  const safe = String(value).replace(/^(?:\s*[=+@-]|[\t\r\n])/, (prefix) => `'${prefix}`);
  return `"${safe.replace(/"/g, '""')}"`;
}
