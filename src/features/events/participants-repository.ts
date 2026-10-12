import { z } from 'zod';
import { isMockMode } from '@/shared/config/env';
import {
  participantSchema,
  readStoredEvents,
  readStoredParticipants,
  reconcileInvitations,
  writeLocalEventState,
} from './local-state';
import type { EventParticipant } from './local-state';
export type { EventParticipant } from './local-state';
export interface ParticipantRepository {
  list(eventId: string, invitedIds: string[]): EventParticipant[];
  save(eventId: string, participants: EventParticipant[], baseline?: EventParticipant[]): void;
  syncInvitations(eventId: string, invitedIds: string[]): void;
}
export function readSavedParticipants(eventId: string) {
  return readStoredParticipants(eventId);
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
  save(eventId, participants, baseline) {
    if (!isMockMode)
      throw new Error('API người tham dự chưa được cấu hình. Chưa có dữ liệu nào được gửi.');
    const records = z.array(participantSchema).parse(participants);
    if (baseline) {
      // A manager may keep this form open while another tab records an RSVP or edits invitations.
      const latest = readSavedParticipants(eventId) ?? baseline;
      const canonical = (items: EventParticipant[]) =>
        JSON.stringify(
          [...items]
            .sort((left, right) => left.memberId.localeCompare(right.memberId))
            .map(({ memberId, displayName, response, companions, updatedAt }) => ({
              memberId,
              displayName,
              response,
              companions,
              updatedAt,
            })),
        );
      if (canonical(latest) !== canonical(baseline)) throw new ParticipantConflictError();
    }
    writeLocalEventState(readStoredEvents(), eventId, records);
  },
  syncInvitations(eventId, invitedIds) {
    const saved = readSavedParticipants(eventId) ?? [];
    this.save(eventId, reconcileInvitations(saved, invitedIds));
  },
};
export class ParticipantConflictError extends Error {
  constructor() {
    super(
      'Danh sách mời hoặc phản hồi đã thay đổi ở phiên khác. Chưa ghi đè dữ liệu. Tải danh sách mới để kiểm tra rồi chỉnh sửa lại.',
    );
    this.name = 'ParticipantConflictError';
  }
}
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
