import type { FamilyEvent } from './types';

export interface EventSaveBaseline {
  configuration: string;
  invitationIds: string[];
}

/** RSVP totals are derived and must not invalidate an otherwise unchanged event form. */
export function createEventSaveBaseline(event: FamilyEvent): EventSaveBaseline {
  return {
    configuration: JSON.stringify({
      title: event.title,
      category: event.category,
      date: event.date,
      endDate: event.endDate ?? event.date,
      startTime: event.startTime,
      endTime: event.endTime,
      allDay: event.allDay ?? false,
      location: event.location,
      address: event.address,
      description: event.description,
      organizer: event.organizer ?? 'Ban liên lạc dòng họ Nguyễn Đình',
      visibility: event.visibility ?? 'members',
      publication: event.publication ?? 'published',
      agenda: event.agenda,
      materials: event.materials ?? [],
    }),
    invitationIds: [...new Set(event.invitedMemberIds ?? [])].sort(),
  };
}

export function assertEventSaveBaseline(event: FamilyEvent, baseline: EventSaveBaseline) {
  const latest = createEventSaveBaseline(event);
  if (
    latest.configuration !== baseline.configuration ||
    JSON.stringify(latest.invitationIds) !== JSON.stringify(baseline.invitationIds)
  )
    throw new EventSaveConflictError();
}

export class EventSaveConflictError extends Error {
  constructor() {
    super(
      'Thông tin sự kiện hoặc danh sách mời đã thay đổi ở phiên khác. Chưa ghi đè dữ liệu; nội dung bạn đang nhập vẫn được giữ. Sao chép phần cần giữ, quay lại sự kiện rồi mở bản mới để kiểm tra trước khi chỉnh sửa.',
    );
    this.name = 'EventSaveConflictError';
  }
}
