import { describe, expect, it } from 'vitest';
import { groupThousands, typeMoney } from './money-input';

describe('money typed the vi-VN way (V6-7)', () => {
  it('groups thousands with dots while typing', () => {
    expect(groupThousands('99999999999')).toBe('99.999.999.999');
    expect(typeMoney('500000', 6, 13)).toEqual({
      digits: '500000',
      text: '500.000',
      negative: false,
      caret: 7,
    });
  });

  it('keeps a typed minus sign visible instead of dropping it silently', () => {
    expect(typeMoney('-200000', 7, 13)).toMatchObject({
      digits: '200000',
      text: '-200.000',
      negative: true,
    });
    expect(typeMoney('−5', 2, 7)).toMatchObject({ text: '-5', negative: true });
    expect(typeMoney('-', 1, 13)).toMatchObject({ digits: '', text: '-', negative: true });
  });

  it('keeps the caret after the same digit when a dot appears or moves', () => {
    // “1.500.000”: a 5 typed after “1.500” gives 15.005.000, caret after the new 5.
    expect(typeMoney('1.5005.000', 6, 13)).toMatchObject({ text: '15.005.000', caret: 6 });
    // Deleting the dot alone puts it back, caret just after the 1.
    expect(typeMoney('1500.000', 1, 13)).toMatchObject({ text: '1.500.000', caret: 1 });
  });

  it('reads pasted amounts, drops leading zeros and stops at the allowed length', () => {
    expect(typeMoney('1.500.000 đ', 11, 13).digits).toBe('1500000');
    expect(typeMoney('0005', 4, 13)).toMatchObject({ digits: '5', text: '5', caret: 1 });
    expect(typeMoney('0', 1, 13)).toMatchObject({ digits: '0', text: '0' });
    expect(typeMoney('12345678901234', 14, 13).digits).toBe('1234567890123');
    expect(typeMoney('', 0, 13)).toEqual({ digits: '', text: '', negative: false, caret: 0 });
  });
});
