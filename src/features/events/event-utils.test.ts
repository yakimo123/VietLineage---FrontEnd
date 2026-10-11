import { describe, expect, it } from 'vitest';
import { events } from './data';
import {
  filterEvents,
  getEventStatus,
  rsvpFormSchema,
  eventOverlapsDay,
  formatEventTime,
} from './event-utils';

describe('lịch và phản hồi sự kiện demo', () => {
  const ceremony = events.find((item) => item.id === 'gio-to-2026')!;

  it('phân biệt sắp diễn ra, đang diễn ra và đã kết thúc theo giờ địa phương', () => {
    expect(getEventStatus(ceremony, new Date(2026, 9, 18, 7, 59))).toBe('upcoming');
    expect(getEventStatus(ceremony, new Date(2026, 9, 18, 8, 1))).toBe('ongoing');
    expect(getEventStatus(ceremony, new Date(2026, 9, 18, 13, 0))).toBe('past');
  });

  it('tìm sự kiện không phân biệt dấu tiếng Việt và lọc theo tháng', () => {
    const result = filterEvents(events, {
      month: new Date(2026, 9, 1),
      search: 'gio to',
      category: 'all',
      status: 'all',
    });
    expect(result.map((item) => item.id)).toEqual(['gio-to-2026']);
  });

  it('không nhận số người đi cùng âm hoặc quá giới hạn', () => {
    expect(rsvpFormSchema.safeParse({ response: 'attending', companions: '2' }).success).toBe(true);
    expect(rsvpFormSchema.safeParse({ response: 'attending', companions: '-1' }).success).toBe(
      false,
    );
    expect(rsvpFormSchema.safeParse({ response: 'attending', companions: '11' }).success).toBe(
      false,
    );
  });
  it('sự kiện cả ngày bao gồm phút cuối và đóng đúng nửa đêm hôm sau', () => {
    const allDay = { ...ceremony, allDay: true };
    expect(formatEventTime(allDay)).toBe('Cả ngày');
    expect(getEventStatus(allDay, new Date(2026, 9, 18, 23, 59, 59))).toBe('ongoing');
    expect(getEventStatus(allDay, new Date(2026, 9, 19, 0, 0))).toBe('past');
    expect(eventOverlapsDay(allDay, new Date(2026, 9, 18))).toBe(true);
    expect(eventOverlapsDay(allDay, new Date(2026, 9, 19))).toBe(false);
  });
  it('không đặt sự kiện kết thúc lúc nửa đêm vào ngày hoặc tháng tiếp theo', () => {
    const crossing = { ...ceremony, date: '2026-10-31', endDate: '2026-11-01', endTime: '00:00' };
    expect(eventOverlapsDay(crossing, new Date(2026, 10, 1))).toBe(false);
    expect(
      filterEvents([crossing], {
        month: new Date(2026, 10, 1),
        search: '',
        status: 'all',
        category: 'all',
      }),
    ).toEqual([]);
  });
  it('lọc bản nháp độc lập với trạng thái theo thời gian', () => {
    expect(
      filterEvents([{ ...ceremony, publication: 'draft' }, events[0]!], {
        month: new Date(2026, 9, 1),
        search: '',
        status: 'all',
        category: 'all',
        publication: 'draft',
      }).map((event) => event.id),
    ).toEqual([ceremony.id]);
  });
});
