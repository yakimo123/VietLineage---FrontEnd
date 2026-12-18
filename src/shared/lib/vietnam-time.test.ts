import { describe, expect, it } from 'vitest';
import {
  formatVietnamDateTime,
  parseServerTime,
  vietnamDate,
  vietnamWallClock,
} from './vietnam-time';

describe('explicit Vietnam time conversion', () => {
  it('converts UTC audit time and preserves business-local time', () => {
    expect(formatVietnamDateTime('2026-12-08T05:30:00', 'utc')).toBe('08/12/2026 · 12:30');
    expect(formatVietnamDateTime('2026-12-08T12:30:00', 'vietnam')).toBe('08/12/2026 · 12:30');
    expect(formatVietnamDateTime('2026-12-08T05:30:00Z', 'vietnam')).toBe('08/12/2026 · 12:30');
    expect(formatVietnamDateTime('2026-12-08T12:30:00+07:00', 'utc')).toBe('08/12/2026 · 12:30');
  });
  it('handles midnight rollover, calendar-only values, and QR deadlines', () => {
    expect(vietnamDate('2026-12-14T16:30:00', 'utc')).toBe('2026-12-14');
    expect(vietnamDate('2026-12-14T17:30:00', 'utc')).toBe('2026-12-15');
    expect(formatVietnamDateTime('2026-12-14T08:00', 'vietnam')).toBe('14/12/2026 · 08:00');
    expect(formatVietnamDateTime('2026-12-31T20:00:00Z', 'utc')).toBe('01/01/2027 · 03:00');
    expect(formatVietnamDateTime('2026-12-08', 'utc')).toBe('08/12/2026');
    expect(parseServerTime('2026-12-08T12:30:00', 'vietnam')).toBe(
      parseServerTime('2026-12-08T05:30:00Z', 'vietnam'),
    );
    expect(vietnamWallClock(new Date('2026-12-08T05:30:00Z'))).toBe('2026-12-08T12:30:00');
  });
  it('rejects impossible or malformed input rather than silently shifting it', () => {
    expect(formatVietnamDateTime('2026-02-30T12:30:00', 'utc')).toBeNull();
    expect(formatVietnamDateTime('2026-12-08T24:00:00', 'vietnam')).toBeNull();
    expect(parseServerTime('invalid', 'vietnam')).toBeNaN();
  });
});
