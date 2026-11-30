import { describe, expect, it } from 'vitest';
import { dayOf, partsOf, splitDateTime, timeOptions } from './date-time-parts';

describe('dd/mm/yyyy boxes ↔ the yyyy-MM-dd value the forms already send', () => {
  it('reads a stored day into day, month and year', () => {
    expect(partsOf('2026-12-06')).toEqual({ day: '06', month: '12', year: '2026' });
    expect(partsOf('')).toEqual({ day: '', month: '', year: '' });
  });

  it('gives the day once all three parts make a real date, and nothing while empty', () => {
    expect(dayOf({ day: '6', month: '12', year: '2026' })).toBe('2026-12-06');
    expect(dayOf({ day: '29', month: '2', year: '2028' })).toBe('2028-02-29');
    expect(dayOf({ day: '', month: '', year: '' })).toBe('');
  });

  it('refuses a half-typed or impossible date instead of guessing', () => {
    expect(dayOf({ day: '6', month: '12', year: '' })).toBeNull();
    expect(dayOf({ day: '6', month: '12', year: '26' })).toBeNull();
    expect(dayOf({ day: '31', month: '2', year: '2026' })).toBeNull();
    expect(dayOf({ day: '29', month: '2', year: '2027' })).toBeNull();
    expect(dayOf({ day: '1', month: '13', year: '2026' })).toBeNull();
    expect(dayOf({ day: '0', month: '1', year: '2026' })).toBeNull();
  });
});

describe('24-hour time, every 15 minutes', () => {
  it('offers 00:00 to 23:45', () => {
    const options = timeOptions('');
    expect(options).toHaveLength(96);
    expect(options.slice(0, 3)).toEqual(['00:00', '00:15', '00:30']);
    expect(options.at(-1)).toBe('23:45');
  });

  it('keeps a stored time off the quarter hours (a receipt taken at 13:47) in its place', () => {
    const options = timeOptions('13:47');
    expect(options).toHaveLength(97);
    expect(options.slice(options.indexOf('13:45'), options.indexOf('13:45') + 3)).toEqual([
      '13:45',
      '13:47',
      '14:00',
    ]);
    expect(timeOptions('09:30')).toHaveLength(96);
    expect(timeOptions('13:47:20')).toContain('13:47:20');
  });

  it('splits a datetime-local value into its day and time, seconds kept', () => {
    expect(splitDateTime('2026-11-30T13:47')).toEqual({ date: '2026-11-30', time: '13:47' });
    expect(splitDateTime('2026-11-29T01:00:00')).toEqual({ date: '2026-11-29', time: '01:00:00' });
    expect(splitDateTime('')).toEqual({ date: '', time: '' });
  });
});
