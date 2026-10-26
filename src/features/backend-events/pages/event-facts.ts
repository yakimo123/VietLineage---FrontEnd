import type { ServerEvent, ServerLocation } from '../model';
import { eventDateParts, vietnamWallClock } from '../model';

export type TimeState = 'upcoming' | 'ongoing' | 'past' | 'unscheduled';

/** Where an event stands right now, compared on the Vietnam wall clock the server uses. */
export function timeState(
  event: Pick<ServerEvent, 'startTime' | 'endTime'>,
  now = vietnamWallClock(new Date()),
): TimeState {
  if (!event.startTime) return 'unscheduled';
  const start = event.startTime.length === 16 ? `${event.startTime}:00` : event.startTime;
  if (start > now) return 'upcoming';
  if (event.endTime) return event.endTime > now ? 'ongoing' : 'past';
  // Without an end time the event lasts until the end of its day.
  return start.slice(0, 10) === now.slice(0, 10) ? 'ongoing' : 'past';
}

export const timeStateLabels: Record<TimeState, string> = {
  upcoming: 'Sắp diễn ra',
  ongoing: 'Đang diễn ra',
  past: 'Đã kết thúc',
  unscheduled: 'Chưa ấn định ngày',
};

/** One badge for the card: publication state first, then where the date stands. */
export function eventBadge(
  event: ServerEvent,
  now?: string,
): { label: string; tone: 'green' | 'gold' | 'neutral' } {
  if (event.status === 'DRAFT') return { label: 'Bản nháp', tone: 'gold' };
  if (event.status === 'CANCELLED') return { label: 'Đã hủy', tone: 'neutral' };
  const state = timeState(event, now);
  return {
    label: timeStateLabels[state],
    tone: state === 'upcoming' ? 'green' : state === 'ongoing' ? 'gold' : 'neutral',
  };
}

export const eventTypeLabels: Record<ServerEvent['type'], string> = {
  MEMORIAL: 'Ngày giỗ',
  CLAN_MEETING: 'Họp họ',
  CLAN_ACTIVITY: 'Hoạt động dòng họ',
  OTHER: 'Sự kiện khác',
};

const pad = (value: number) => String(value).padStart(2, '0');
export function monthRange(year: number, month: number) {
  const next = month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 };
  return {
    from: `${String(year).padStart(4, '0')}-${pad(month)}-01T00:00:00`,
    to: `${String(next.year).padStart(4, '0')}-${pad(next.month)}-01T00:00:00`,
  };
}
export function currentMonth() {
  const now = eventDateParts(vietnamWallClock(new Date()))!;
  return { year: now.year, month: now.month };
}

/** Does the event cover this calendar day (YYYY-MM-DD)? Multi-day events show on each day. */
export function coversDay(event: Pick<ServerEvent, 'startTime' | 'endTime'>, day: string) {
  if (!event.startTime) return false;
  const start = event.startTime.slice(0, 10);
  const end = event.endTime ? event.endTime.slice(0, 10) : start;
  // An event ending exactly at midnight does not spill into that day.
  const lastDay =
    event.endTime && event.endTime.slice(11, 19) === '00:00:00' && end > start
      ? previousDay(end)
      : end;
  return day >= start && day <= lastDay;
}
function previousDay(day: string) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

export function timeRangeLabel(event: Pick<ServerEvent, 'startTime' | 'endTime'>) {
  const start = eventDateParts(event.startTime);
  const end = eventDateParts(event.endTime);
  if (!start) return 'Chưa ấn định giờ';
  if (!end) return `Từ ${start.time}`;
  if (end.key === start.key) return `${start.time} – ${end.time}`;
  return `${start.time} – ${end.time} ngày ${pad(end.day)}/${pad(end.month)}/${end.year}`;
}

export function locationLine(location?: ServerLocation) {
  if (!location) return '';
  return [location.address, location.commune, location.district, location.province]
    .filter((part) => part && part.trim())
    .join(', ');
}
