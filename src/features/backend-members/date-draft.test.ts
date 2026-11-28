import { describe, expect, it } from 'vitest';
import {
  dateToDraft,
  describeAnniversary,
  describeDate,
  draftToDate,
  emptyDateDraft,
  validateLifeDateOrder,
} from './date-draft';

const draft = (patch: Partial<ReturnType<typeof emptyDateDraft>>) => ({
  ...emptyDateDraft(),
  ...patch,
});

describe('genealogy date drafts', () => {
  it('derives the precision from the parts that are known', () => {
    expect(draftToDate(draft({ year: '1950' }))).toMatchObject({
      precision: 'YEAR',
      year: 1950,
      month: null,
      day: null,
    });
    expect(draftToDate(draft({ month: '3', year: '1950' }))).toMatchObject({
      precision: 'MONTH',
      month: 3,
    });
    expect(draftToDate(draft({ day: '15', month: '3', year: '1950' }))).toMatchObject({
      precision: 'DAY',
      qualifier: 'EXACT',
      calendar: 'SOLAR',
    });
  });
  it('keeps a lunar anniversary without a year and its leap month', () => {
    expect(
      draftToDate(draft({ calendar: 'LUNAR', day: '15', month: '7', leapMonth: true })),
    ).toMatchObject({ calendar: 'LUNAR', precision: 'DAY', year: null, leapMonth: true });
  });
  it('returns nothing for an empty draft and keeps a note-only source', () => {
    expect(draftToDate(emptyDateDraft())).toBeNull();
    expect(draftToDate(draft({ note: 'Đầu thế kỷ XX' }))).toMatchObject({
      precision: 'UNKNOWN',
      qualifier: 'UNKNOWN',
      rawText: 'Đầu thế kỷ XX',
    });
  });
  it('explains incomplete or impossible dates in plain words', () => {
    expect(() => draftToDate(draft({ day: '5' }), 'Ngày sinh')).toThrow(
      'Ngày sinh: có ngày thì cần thêm tháng.',
    );
    expect(() => draftToDate(draft({ month: '5' }), 'Ngày sinh')).toThrow('cần thêm năm');
    expect(() => draftToDate(draft({ day: '31', month: '2', year: '2001' }))).toThrow(
      'không tồn tại',
    );
    expect(() =>
      draftToDate(draft({ calendar: 'LUNAR', year: '1950', qualifier: 'BEFORE' })),
    ).toThrow('dương lịch');
    expect(() => draftToDate(draft({ year: 'abc' }))).toThrow('chỉ gồm chữ số');
  });
  it('round-trips a stored date and keeps a range the form cannot edit', () => {
    const stored = draftToDate(
      draft({ day: '1', month: '2', year: '1990', qualifier: 'APPROXIMATE' }),
    );
    expect(draftToDate(dateToDraft(stored))).toEqual(stored);
    const range = {
      calendar: 'SOLAR' as const,
      precision: 'UNKNOWN' as const,
      qualifier: 'RANGE' as const,
      rangeStart: '1940-01-01',
      rangeEnd: '1945-12-31',
    };
    expect(draftToDate(dateToDraft(range))).toBe(range);
  });
  it('reads dates the way a family book writes them', () => {
    expect(
      describeDate({
        calendar: 'SOLAR',
        precision: 'DAY',
        qualifier: 'EXACT',
        year: 1950,
        month: 3,
        day: 5,
      }),
    ).toBe('05/03/1950');
    expect(
      describeDate({ calendar: 'SOLAR', precision: 'YEAR', qualifier: 'APPROXIMATE', year: 1900 }),
    ).toBe('Khoảng năm 1900');
    expect(
      describeDate({
        calendar: 'LUNAR',
        precision: 'MONTH',
        qualifier: 'EXACT',
        year: 1960,
        month: 8,
      }),
    ).toBe('Tháng 08/1960 âm lịch');
    expect(
      describeAnniversary({
        calendar: 'LUNAR',
        precision: 'DAY',
        qualifier: 'EXACT',
        month: 7,
        day: 15,
      }),
    ).toBe('15/07 âm lịch');
    expect(describeDate(null, '1999-04-30')).toBe('30/04/1999');
  });

  it('blocks implausible birth years (< 1000) and living people older than 120 years (N3)', () => {
    const year1 = draftToDate(draft({ year: '1' }));
    expect(() => validateLifeDateOrder(year1, null, 2026, 'ALIVE')).toThrow(
      'năm sinh cần từ năm 1000 trở lên',
    );
    const year1800 = draftToDate(draft({ year: '1800' }));
    expect(() => validateLifeDateOrder(year1800, null, 2026, 'ALIVE')).toThrow('quá 120 tuổi');
    // Historical deceased ancestor born in 1800 is still accepted.
    expect(() =>
      validateLifeDateOrder(year1800, draftToDate(draft({ year: '1870' })), 2026, 'DECEASED'),
    ).not.toThrow();
  });
});
