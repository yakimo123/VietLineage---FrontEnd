/** Legacy LocalDateTime fields have different meanings. Callers must choose the source clock. */
export type ServerClock = 'utc' | 'vietnam';
export const VIETNAM_TIME_ZONE = 'Asia/Ho_Chi_Minh';
const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone: VIETNAM_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});
const timestampPattern =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(Z|[+-]\d{2}:?\d{2})?$/;
const datePattern = /^(\d{4})-(\d{2})-(\d{2})$/;

function validDay(year: string, month: string, day: string) {
  const y = Number(year);
  const m = Number(month);
  const d = Number(day);
  if (y < 1 || m < 1 || m > 12 || d < 1) return false;
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  return d <= ([31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1] ?? 0);
}

/** Parse an instant independently of the device timezone. An explicit offset always wins. */
export function parseServerTime(value: string, source: ServerClock): number {
  const match = timestampPattern.exec(value);
  if (
    !match ||
    !validDay(match[1]!, match[2]!, match[3]!) ||
    Number(match[4]) > 23 ||
    Number(match[5]) > 59 ||
    Number(match[6] ?? 0) > 59
  ) {
    return Number.NaN;
  }
  return Date.parse(match[7] ? value : value + (source === 'utc' ? 'Z' : '+07:00'));
}

function vietnamParts(instant: Date) {
  return Object.fromEntries(clock.formatToParts(instant).map((part) => [part.type, part.value]));
}

export function vietnamWallClock(instant: Date) {
  const p = vietnamParts(instant);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}`;
}

export function vietnamDate(value: string, source: ServerClock): string | null {
  const epoch = parseServerTime(value, source);
  return Number.isFinite(epoch) ? vietnamWallClock(new Date(epoch)).slice(0, 10) : null;
}

export function formatVietnamDateTime(value: string | null | undefined, source: ServerClock) {
  if (!value) return null;
  const date = datePattern.exec(value);
  if (date)
    return validDay(date[1]!, date[2]!, date[3]!) ? `${date[3]}/${date[2]}/${date[1]}` : null;
  const epoch = parseServerTime(value, source);
  if (!Number.isFinite(epoch)) return null;
  const p = vietnamParts(new Date(epoch));
  return `${p.day}/${p.month}/${p.year} · ${p.hour}:${p.minute}`;
}
