/**
 * Day and time typed the Vietnamese way (dd/mm/yyyy, 24 giờ) for forms that keep sending what the
 * browser's date and datetime-local boxes sent: `yyyy-MM-dd`, `HH:mm` and `yyyy-MM-ddTHH:mm`, the
 * wall-clock time in Việt Nam. Nothing here converts time zones.
 */
export type DayParts = { day: string; month: string; year: string };

export function partsOf(value: string): DayParts {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  return match
    ? { day: match[3]!, month: match[2]!, year: match[1]! }
    : { day: '', month: '', year: '' };
}

/** `yyyy-MM-dd`; '' while all three are empty; null for a half-typed or impossible date. */
export function dayOf({ day, month, year }: DayParts): string | null {
  if (!day && !month && !year) return '';
  if (!/^\d{1,2}$/.test(day) || !/^\d{1,2}$/.test(month) || !/^\d{4}$/.test(year)) return null;
  const d = Number(day);
  const m = Number(month);
  const y = Number(year);
  if (m < 1 || m > 12 || d < 1 || d > new Date(Date.UTC(y, m, 0)).getUTCDate()) return null;
  return `${year}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** 00:00, 00:15 … 23:45. */
export const QUARTER_HOURS = Array.from(
  { length: 96 },
  (_, index) =>
    `${String(Math.floor(index / 4)).padStart(2, '0')}:${String((index % 4) * 15).padStart(2, '0')}`,
);

/** The quarter hours, plus a stored time between them (13:47) so it is shown, never rounded. */
export function timeOptions(current: string) {
  if (!/^\d{2}:\d{2}(:\d{2})?$/.test(current) || QUARTER_HOURS.includes(current))
    return QUARTER_HOURS;
  return [...QUARTER_HOURS, current].sort();
}

/** A datetime-local value split into its day and time (seconds kept when present). */
export function splitDateTime(value: string) {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}(?::\d{2})?)/.exec(value);
  return match ? { date: match[1]!, time: match[2]! } : { date: '', time: '' };
}
