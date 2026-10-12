import { describe, expect, it } from 'vitest';
import { localCalendarDate } from './calendar-date';

describe('local calendar day for date-only fields', () => {
  it('uses local date components at midnight and before 07:00 rather than UTC slicing', () => {
    expect(localCalendarDate(new Date(2026, 9, 12, 0, 15))).toBe('2026-10-12');
    expect(localCalendarDate(new Date(2026, 9, 12, 6, 59))).toBe('2026-10-12');
  });
  it('pads single-digit months and days including leap day', () => {
    expect(localCalendarDate(new Date(2024, 1, 9))).toBe('2024-02-09');
    expect(localCalendarDate(new Date(2024, 1, 29))).toBe('2024-02-29');
  });
});
