import { joinWords, rebaseFields } from '@/shared/lib/rebase';
import { eventDateParts, type EventType, type ServerEvent } from '../model';

/** What the event form holds while the owner types (Vietnam wall-clock dates and times). */
export type EventDraft = {
  branchId?: number | null;
  name: string;
  type: EventType;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  locationId: number | null;
  memberId: number | null;
  responsibleUserId: number | null;
  description: string;
};

export function draftOf(event?: ServerEvent): EventDraft {
  const start = eventDateParts(event?.startTime);
  const end = eventDateParts(event?.endTime);
  return {
    branchId: event?.branchId ?? null,
    name: event?.name ?? '',
    type: event?.type ?? 'MEMORIAL',
    startDate: start?.key ?? '',
    startTime: start?.time ?? '',
    endDate: end?.key ?? '',
    endTime: end?.time ?? '',
    locationId: event?.locationId ?? null,
    memberId: event?.relatedMemberId ?? null,
    responsibleUserId: event?.responsibleUserId ?? null,
    description: event?.description ?? '',
  };
}

export const draftLabels: Record<keyof EventDraft, string> = {
  branchId: 'chi tổ chức',
  name: 'tên sự kiện',
  type: 'loại sự kiện',
  startDate: 'ngày bắt đầu',
  startTime: 'giờ bắt đầu',
  endDate: 'ngày kết thúc',
  endTime: 'giờ kết thúc',
  locationId: 'địa điểm',
  memberId: 'người liên quan',
  responsibleUserId: 'người phụ trách tổ chức',
  description: 'nội dung',
};

const keys = Object.keys(draftLabels) as (keyof EventDraft)[];

/**
 * Someone saved the event while the owner was typing. Fields the owner did not touch take the
 * newer value; fields the owner changed stay theirs (see `rebaseFields`).
 */
export function rebaseDraft(started: EventDraft, typed: EventDraft, latest: EventDraft) {
  return rebaseFields(started, typed, latest, keys);
}

/** "giờ bắt đầu, địa điểm và nội dung" */
export function listFields(fields: (keyof EventDraft)[]) {
  return joinWords(fields.map((key) => draftLabels[key]));
}
