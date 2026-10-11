import { describe, expect, it } from 'vitest';
import { eventFormSchema } from './schema';
import type { EventFormValues } from './schema';
import { events } from './data';
import { canRsvp, filterEvents, getEventStatus } from './event-utils';
import { csvCell, summarizeParticipants } from './participants-repository';

const input: EventFormValues = {
  title: 'Lễ giỗ tổ',
  category: 'Ngày giỗ',
  date: '2026-10-18',
  endDate: '2026-10-18',
  startTime: '08:00',
  endTime: '13:00',
  allDay: false,
  location: 'Nhà thờ họ',
  address: '',
  organizer: 'Ban liên lạc',
  description: '',
  visibility: 'members',
  invitedMemberIds: [],
  materials: [],
  agenda: [],
};
describe('biểu mẫu sự kiện đầy đủ', () => {
  it('nhận sự kiện hợp lệ và bỏ khoảng trắng tên', () => {
    expect(eventFormSchema.parse({ ...input, title: '  Lễ giỗ tổ  ' }).title).toBe('Lễ giỗ tổ');
  });
  it('không nhận thời điểm kết thúc trước bắt đầu', () => {
    expect(eventFormSchema.safeParse({ ...input, endTime: '07:00' }).success).toBe(false);
    expect(eventFormSchema.safeParse({ ...input, endDate: '2026-10-17' }).success).toBe(false);
  });
  it('nhận sự kiện qua ngày và cả ngày', () => {
    expect(
      eventFormSchema.safeParse({ ...input, endDate: '2026-10-19', endTime: '07:00' }).success,
    ).toBe(true);
    expect(
      eventFormSchema.safeParse({ ...input, allDay: true, startTime: '08:00', endTime: '08:00' })
        .success,
    ).toBe(true);
  });
  it('kiểm tra chương trình trong thời gian và không trùng giờ', () => {
    const activity = { time: '07:00', title: 'Đón tiếp', description: '' };
    expect(eventFormSchema.safeParse({ ...input, agenda: [activity] }).success).toBe(false);
    expect(
      eventFormSchema.safeParse({
        ...input,
        agenda: [
          { ...activity, time: '08:00' },
          { ...activity, time: '08:00' },
        ],
      }).success,
    ).toBe(false);
  });
  it('bản nháp không mở RSVP và sự kiện nhiều ngày giữ đúng trạng thái', () => {
    const ceremony = { ...events[1]!, endDate: '2026-10-20' };
    expect(canRsvp({ ...ceremony, publication: 'draft' }, new Date(2026, 9, 17))).toBe(false);
    expect(getEventStatus(ceremony, new Date(2026, 9, 19, 9))).toBe('ongoing');
  });
  it('sự kiện qua tháng xuất hiện trong cả hai tháng', () => {
    const crossing = { ...events[1]!, date: '2026-10-31', endDate: '2026-11-02' };
    expect(
      filterEvents([crossing], {
        month: new Date(2026, 10, 1),
        category: 'all',
        status: 'all',
        search: '',
      }),
    ).toHaveLength(1);
  });
  it('tổng người tham dự chỉ tính người xác nhận và người đi cùng', () => {
    expect(
      summarizeParticipants([
        { memberId: 'an', response: 'attending', companions: 2, updatedAt: null },
        { memberId: 'lan', response: 'declining', companions: 0, updatedAt: null },
        { memberId: 'nam', response: 'pending', companions: 0, updatedAt: null },
      ]),
    ).toEqual({ invited: 3, attending: 1, pending: 1, declining: 1, people: 3 });
  });
  it('CSV escape dấu nháy và chặn công thức bảng tính', () => {
    expect(csvCell('=SUM(1,2)')).toBe('"\'=SUM(1,2)"');
    expect(csvCell('Nguyễn "An"')).toBe('"Nguyễn ""An"""');
    expect(csvCell('  =HYPERLINK("bad")')).toBe('"\'  =HYPERLINK(""bad"")"');
  });
  it('sự kiện riêng cần ít nhất một người được mời', () => {
    expect(eventFormSchema.safeParse({ ...input, visibility: 'private' }).success).toBe(false);
    expect(
      eventFormSchema.safeParse({ ...input, visibility: 'private', invitedMemberIds: ['hung'] })
        .success,
    ).toBe(true);
  });
  it('không bắt đầu hoạt động tại thời điểm sự kiện đã kết thúc', () => {
    expect(
      eventFormSchema.safeParse({
        ...input,
        agenda: [{ time: input.endTime, title: 'Khai mạc', description: '' }],
      }).success,
    ).toBe(false);
  });
});
