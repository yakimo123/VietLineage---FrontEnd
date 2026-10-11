import { z } from 'zod';
import type { EventFilters, EventStatus, FamilyEvent } from './types';

export const EVENT_DEMO_MONTH = new Date(2026, 9, 1);

/** Parse calendar values in the browser's local time, without a UTC date shift. */
export function eventDateTime(event: FamilyEvent, edge: 'start' | 'end' = 'start'): Date {
  const [year = 2026, month = 1, day = 1] = (
    edge === 'end' ? (event.endDate ?? event.date) : event.date
  )
    .split('-')
    .map(Number);
  const [hours = 0, minutes = 0] = (edge === 'start' ? event.startTime : event.endTime)
    .split(':')
    .map(Number);
  return new Date(
    year,
    month - 1,
    day,
    event.allDay && edge === 'end' ? 24 : event.allDay ? 0 : hours,
    event.allDay ? 0 : minutes,
  );
}

export function getEventStatus(event: FamilyEvent, now = new Date()): EventStatus {
  if (now >= eventDateTime(event, 'end')) return 'past';
  return now >= eventDateTime(event) ? 'ongoing' : 'upcoming';
}

export const eventStatusLabels: Record<EventStatus, string> = {
  upcoming: 'Sắp diễn ra',
  ongoing: 'Đang diễn ra',
  past: 'Đã kết thúc',
};

export function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLocaleLowerCase('vi')
    .trim();
}

export function filterEvents(
  items: FamilyEvent[],
  filters: EventFilters,
  now = new Date(),
): FamilyEvent[] {
  const query = normalizeSearch(filters.search);
  return items
    .filter((event) => {
      const monthStart = new Date(filters.month.getFullYear(), filters.month.getMonth(), 1);
      const monthEnd = new Date(filters.month.getFullYear(), filters.month.getMonth() + 1, 1);
      return (
        eventDateTime(event) < monthEnd &&
        eventDateTime(event, 'end') > monthStart &&
        (filters.status === 'all' || getEventStatus(event, now) === filters.status) &&
        (filters.category === 'all' || event.category === filters.category) &&
        (!filters.publication ||
          filters.publication === 'all' ||
          (event.publication ?? 'published') === filters.publication) &&
        normalizeSearch(`${event.title} ${event.location}`).includes(query)
      );
    })
    .sort((a, b) => eventDateTime(a).getTime() - eventDateTime(b).getTime());
}

export function formatEventDate(event: FamilyEvent): string {
  return eventDateTime(event).toLocaleDateString('vi-VN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function formatEventTime(event: FamilyEvent): string {
  return event.allDay ? 'Cả ngày' : `${event.startTime} – ${event.endTime}`;
}

/** The end of a timed event is exclusive, including midnight at a month boundary. */
export function eventOverlapsDay(event: FamilyEvent, date: Date): boolean {
  const dayStart = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const dayEnd = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
  return eventDateTime(event) < dayEnd && eventDateTime(event, 'end') > dayStart;
}

export const rsvpFormSchema = z.object({
  response: z.enum(['attending', 'declining']),
  companions: z
    .string()
    .trim()
    .regex(/^\d+$/, 'Nhập số nguyên từ 0 đến 10.')
    .transform(Number)
    .pipe(
      z
        .number()
        .int('Nhập số nguyên từ 0 đến 10.')
        .min(0)
        .max(10, 'Tối đa 10 người đi cùng. Liên hệ ban tổ chức nếu cần thêm.'),
    ),
});

export type RsvpFormValues = z.input<typeof rsvpFormSchema>;

export const rsvpSchema = z.object({
  response: z.enum(['attending', 'declining']),
  companions: z.number().int().min(0).max(10),
  updatedAt: z.iso.datetime(),
});

export type Rsvp = z.infer<typeof rsvpSchema>;

export function isRsvp(value: unknown): value is Rsvp | null {
  return value === null || rsvpSchema.safeParse(value).success;
}

export function canRsvp(event: FamilyEvent, now = new Date()): boolean {
  return event.publication !== 'draft' && getEventStatus(event, now) === 'upcoming';
}
