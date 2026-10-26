import { describe, expect, it } from 'vitest';
import { monthRange } from './event-facts';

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
