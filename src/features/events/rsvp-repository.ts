import { getActiveLocalUser } from '@/features/auth/api/offline-accounts';
import { isMockMode } from '@/shared/config/env';
import { canViewEvent, eventParticipantId } from './access';
import { readLocalEvents } from './api/mock-adapter';
import { canRsvp, rsvpSchema, type Rsvp } from './event-utils';
import { participantRepository } from './participants-repository';

export class EventRsvpUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EventRsvpUnavailableError';
  }
}

/** The open detail view is a snapshot, never authority to reinstate a revoked invitation. */
export function saveEventRsvp(
  eventId: string,
  expectedAccountId: string | undefined,
  input: Pick<Rsvp, 'response' | 'companions'>,
): Rsvp {
  if (!isMockMode)
    throw new Error('API phản hồi tham dự chưa được cấu hình. Chưa có dữ liệu nào được gửi.');
  const user = getActiveLocalUser();
  const identity = eventParticipantId(user);
  if (!user || user.id !== expectedAccountId || !identity)
    throw new EventRsvpUnavailableError('Phiên tài khoản đã thay đổi. Chưa lưu phản hồi tham dự.');
  const latest = readLocalEvents().find((event) => event.id === eventId);
  if (!latest || !canViewEvent(latest, user))
    throw new EventRsvpUnavailableError(
      'Bạn không còn quyền xem hoặc lời mời tham dự sự kiện này đã được thu hồi. Chưa lưu phản hồi.',
    );
  const now = new Date();
  if (!canRsvp(latest, now))
    throw new EventRsvpUnavailableError(
      'Lịch hoặc trạng thái sự kiện đã thay đổi. Đăng ký và cập nhật phản hồi đã đóng.',
    );
  const record = rsvpSchema.parse({
    ...input,
    companions: input.response === 'declining' ? 0 : input.companions,
    updatedAt: now.toISOString(),
  });
  const participants = participantRepository.list(latest.id, latest.invitedMemberIds ?? []);
  const participant = { memberId: identity, displayName: user.fullName, ...record };
  participantRepository.save(
    latest.id,
    participants.some((item) => item.memberId === identity)
      ? participants.map((item) => (item.memberId === identity ? participant : item))
      : [...participants, participant],
    participants,
  );
  return record;
}
