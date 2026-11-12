import { describe, expect, it } from 'vitest';
import { daysLeftLabel, monthRange } from './event-facts';

describe('calendar navigation request bounds', () => {
  it('keeps a historical year in the four-digit server date format', () => {
    expect(monthRange(999, 12)).toEqual({
      from: '0999-12-01T00:00:00',
      to: '1000-01-01T00:00:00',
    });
  });

  it('queries adjacent calendar months without UTC or end-of-month rounding', () => {
    expect(monthRange(2024, 2)).toEqual({
      from: '2024-02-01T00:00:00',
      to: '2024-03-01T00:00:00',
    });
    expect(monthRange(2026, 12).to).toBe('2027-01-01T00:00:00');
  });
});

describe('days left before an event', () => {
  const now = '2026-11-12T21:30:00';
  const at = (startTime: string | null, endTime: string | null = null) => ({ startTime, endTime });

  it('counts calendar days on the Vietnam wall clock, not 24-hour blocks', () => {
    expect(daysLeftLabel(at('2026-11-26T08:00:00'), now)).toBe('Còn 14 ngày');
    // Early tomorrow is one calendar day away, though less than 24 hours.
    expect(daysLeftLabel(at('2026-11-13T06:00:00'), now)).toBe('Ngày mai');
    expect(daysLeftLabel(at('2026-11-12T23:00:00'), now)).toBe('Hôm nay');
  });

  it('crosses months, years and a leap day', () => {
    expect(daysLeftLabel(at('2027-01-01T09:00'), now)).toBe('Còn 50 ngày');
    expect(daysLeftLabel(at('2028-03-01T09:00'), '2028-02-28T10:00:00')).toBe('Còn 2 ngày');
  });

  it('says an event already under way is happening, and gives nothing without a date', () => {
    expect(daysLeftLabel(at('2026-11-12T08:00:00', '2026-11-13T17:00:00'), now)).toBe(
      'Đang diễn ra',
    );
    expect(daysLeftLabel(at('2026-11-10T08:00:00', '2026-11-11T17:00:00'), now)).toBeNull();
    expect(daysLeftLabel(at(null), now)).toBeNull();
    expect(daysLeftLabel(at('không rõ'), now)).toBeNull();
  });
});
