import { describe, expect, it } from 'vitest';
import { groupThousands, moneyRefusal, typeMoney } from './money-input';

describe('money typed the vi-VN way (V6-7)', () => {
  it('groups thousands with dots while typing', () => {
    expect(groupThousands('99999999999')).toBe('99.999.999.999');
    expect(typeMoney('500000', 6, 13)).toEqual({
      digits: '500000',
      text: '500.000',
      negative: false,
      problem: null,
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

  it('reads pasted amounts and drops leading zeros', () => {
    expect(typeMoney('1.500.000 đ', 11, 13).digits).toBe('1500000');
    expect(typeMoney('0005', 4, 13)).toMatchObject({ digits: '5', text: '5', caret: 1 });
    expect(typeMoney('0', 1, 13)).toMatchObject({ digits: '0', text: '0' });
    expect(typeMoney('', 0, 13)).toEqual({
      digits: '',
      text: '',
      negative: false,
      problem: null,
      caret: 0,
    });
  });
});

describe('a decimal part is read, never multiplied into the amount (round 7, P0-3)', () => {
  it('reads a zero decimal part written either way as whole đồng', () => {
    for (const [raw, digits, text] of [
      ['1.500.000,00', '1500000', '1.500.000,00'],
      ['1500000.00', '1500000', '1.500.000,00'],
      ['50000000.00', '50000000', '50.000.000,00'],
      ['1,500,000.00', '1500000', '1.500.000,00'],
      ['1,500,000', '1500000', '1.500.000'],
      ['1 500 000,00 đ', '1500000', '1.500.000,00'],
      ['1.500.000 VNĐ', '1500000', '1.500.000'],
      ['１５００００', '150000', '150.000'],
      ['  750000  ', '750000', '750.000'],
    ] as const)
      expect(typeMoney(raw, raw.length, 13), raw).toMatchObject({
        digits,
        text,
        negative: false,
        problem: null,
      });
  });

  it('refuses out loud what it cannot read as whole đồng, keeping the text as typed', () => {
    for (const [raw, problem] of [
      ['500.000,50', 'fraction'],
      ['2500.5', 'fraction'],
      ['1,5 triệu', 'notDigits'],
      ['500k', 'notDigits'],
      ['2tr', 'notDigits'],
      ['1e6', 'notDigits'],
      ['1.500,000', 'malformed'],
      ['1,500.000', 'malformed'],
      ['99999999999999999999', 'tooLong'],
    ] as const)
      expect(typeMoney(raw, raw.length, 12), raw).toMatchObject({
        problem,
        text: raw,
        caret: raw.length,
      });
  });

  it('lets a decimal comma be typed one key at a time', () => {
    expect(typeMoney('1.500.000,', 10, 13)).toMatchObject({
      digits: '1500000',
      text: '1.500.000,',
      caret: 10,
      problem: null,
    });
    expect(typeMoney('1.500.000,0', 11, 13)).toMatchObject({
      digits: '1500000',
      text: '1.500.000,0',
      problem: null,
    });
    expect(typeMoney('500.000,5', 9, 13)).toMatchObject({ problem: 'fraction' });
  });

  it('still reads a digit deleted from a grouped amount as editing, not as a decimal part', () => {
    // Backspace at the end of 1.500.000 and 150.000; the dot is the box's own grouping.
    expect(typeMoney('1.500.00', 8, 13, '1.500.000')).toMatchObject({
      digits: '150000',
      text: '150.000',
      problem: null,
    });
    expect(typeMoney('150.00', 6, 13, '150.000')).toMatchObject({
      digits: '15000',
      text: '15.000',
    });
    expect(typeMoney('1.50', 4, 13, '1.500')).toMatchObject({ digits: '150', text: '150' });
    // Delete in the middle: 1.500.000 with the 5 removed.
    expect(typeMoney('1.00.000', 2, 13, '1.500.000')).toMatchObject({ digits: '100000' });
  });

  it('reads a pasted dot before the last one or two digits as decimals, not as thousands (round 7)', () => {
    expect(typeMoney('150.00', 6, 13, '')).toMatchObject({
      digits: '150',
      text: '150,00',
      problem: null,
    });
    expect(typeMoney('1.500.000.00', 12, 13, '')).toMatchObject({
      digits: '1500000',
      text: '1.500.000,00',
    });
    // Pasted over the whole amount: a replacement, not a deletion.
    expect(typeMoney('150.00', 6, 13, '9.999')).toMatchObject({ digits: '150' });
    expect(typeMoney('150.50', 6, 13, '')).toMatchObject({ digits: '', problem: 'fraction' });
    expect(typeMoney('1.5', 3, 13, '')).toMatchObject({ problem: 'fraction' });
    // Three digits after the dot are still thousands.
    expect(typeMoney('1.500', 5, 13, '')).toMatchObject({ digits: '1500', text: '1.500' });
  });

  it('says why an amount is refused, in the words of the field', () => {
    const money = { noun: 'Số tiền', allowZero: false, maxDigits: 12, money: true };
    const count = { noun: 'Số lượng', allowZero: false, maxDigits: 7, money: false };
    expect(moneyRefusal({ negative: true, problem: null }, money)).toBe('Số tiền phải lớn hơn 0.');
    expect(
      moneyRefusal(
        { negative: true, problem: null },
        { ...money, noun: 'Đơn giá', allowZero: true },
      ),
    ).toBe('Đơn giá không được là số âm.');
    expect(moneyRefusal({ negative: false, problem: 'fraction' }, money)).toBe(
      'Số tiền tính theo đồng, không có phần lẻ.',
    );
    expect(moneyRefusal({ negative: false, problem: 'fraction' }, count)).toBe(
      'Số lượng phải là số nguyên.',
    );
    expect(moneyRefusal({ negative: false, problem: 'notDigits' }, money)).toBe(
      'Số tiền chỉ gồm chữ số, ví dụ 1500000 (không viết k, tr hay triệu).',
    );
    expect(moneyRefusal({ negative: false, problem: 'malformed' }, money)).toBe(
      'Số tiền chưa đúng dạng, ví dụ 1.500.000.',
    );
    expect(moneyRefusal({ negative: false, problem: 'tooLong' }, money)).toBe(
      'Số tiền quá lớn: tối đa 12 chữ số.',
    );
    expect(moneyRefusal({ negative: false, problem: null }, money)).toBeNull();
  });
});
