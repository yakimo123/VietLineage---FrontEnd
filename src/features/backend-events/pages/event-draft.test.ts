import { describe, expect, it } from 'vitest';
import type { ServerEvent } from '../model';
import { draftOf, listFields, rebaseDraft } from './event-draft';

const event: ServerEvent = {
  id: 1,
  clanId: 3,
  organizerId: 1,
  name: 'Giỗ cụ Lê Đình Thuận',
  description: 'Con cháu về nhà thờ họ.',
  type: 'MEMORIAL',
  status: 'PUBLISHED',
  startTime: '2026-11-02T08:00:00',
  endTime: '2026-11-02T11:00:00',
  relatedMemberId: 7,
  relatedTreeId: 3,
  locationId: 1,
  version: 1,
  timeZone: 'Asia/Ho_Chi_Minh',
};

describe('event drafts changed elsewhere', () => {
  it('preserves coordinator edits and reports concurrent reassignments separately from the deceased person', () => {
    const started = draftOf({ ...event, responsibleUserId: 70 });
    const latest = draftOf({ ...event, responsibleUserId: 80 });
    expect(
      rebaseDraft(started, { ...started, name: 'New title' }, latest).draft.responsibleUserId,
    ).toBe(80);
    const conflict = rebaseDraft(started, { ...started, responsibleUserId: 90 }, latest);
    expect(conflict.draft.responsibleUserId).toBe(90);
    expect(conflict.draft.memberId).toBe(event.relatedMemberId);
    expect(conflict.both).toEqual(['responsibleUserId']);
  });
  it('reads the server event into Vietnam wall-clock fields', () => {
    expect(draftOf(event)).toMatchObject({
      startDate: '2026-11-02',
      startTime: '08:00',
      endTime: '11:00',
      locationId: 1,
      memberId: 7,
    });
    expect(draftOf()).toMatchObject({ name: '', type: 'MEMORIAL', locationId: null });
  });

  it('takes the newer value where the owner typed nothing and keeps what the owner typed', () => {
    const started = draftOf(event);
    const typed = { ...started, name: 'Giỗ cụ Thuận (năm thứ 37)' };
    const latest = draftOf({
      ...event,
      version: 2,
      startTime: '2026-11-02T07:30:00',
      locationId: 2,
    });
    const result = rebaseDraft(started, typed, latest);
    expect(result.draft).toMatchObject({
      name: 'Giỗ cụ Thuận (năm thứ 37)',
      startTime: '07:30',
      locationId: 2,
    });
    expect(result.theirs).toEqual(['startTime', 'locationId']);
    expect(result.both).toEqual([]);
    expect(listFields(result.theirs)).toBe('giờ bắt đầu và địa điểm');
  });

  it('names the fields changed on both sides and keeps the owner text there', () => {
    const started = draftOf(event);
    const typed = { ...started, description: 'Mỗi gia đình góp một mâm lễ.' };
    const latest = draftOf({ ...event, version: 2, description: 'Họp họ sau lễ.' });
    const result = rebaseDraft(started, typed, latest);
    expect(result.draft.description).toBe('Mỗi gia đình góp một mâm lễ.');
    expect(result.both).toEqual(['description']);
    expect(listFields(['name', 'startDate', 'description'])).toBe(
      'tên sự kiện, ngày bắt đầu và nội dung',
    );
  });
});
