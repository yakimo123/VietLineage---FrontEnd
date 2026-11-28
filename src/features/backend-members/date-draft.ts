import type { GenealogyDate } from '@/features/backend-workspace/model';
import { validateGenealogyDate } from '@/features/backend-genealogy/DateEditor';

/**
 * What a person types for a genealogy date: only the parts that are known. The precision the
 * server needs (day, month or year) follows from what was filled, so “chỉ biết năm sinh” never
 * becomes 01/01 and a lunar ngày giỗ can be saved without a year.
 */
export type DateDraft = {
  calendar: 'SOLAR' | 'LUNAR';
  day: string;
  month: string;
  year: string;
  qualifier: 'EXACT' | 'APPROXIMATE' | 'BEFORE' | 'AFTER';
  leapMonth: boolean;
  note: string;
  /** A stored value this simple form cannot show (a date range or an unknown calendar). */
  keep: GenealogyDate | null;
};

export const emptyDateDraft = (calendar: DateDraft['calendar'] = 'SOLAR'): DateDraft => ({
  calendar,
  day: '',
  month: '',
  year: '',
  qualifier: 'EXACT',
  leapMonth: false,
  note: '',
  keep: null,
});

export function dateToDraft(
  date: GenealogyDate | null | undefined,
  calendar: DateDraft['calendar'] = 'SOLAR',
): DateDraft {
  if (!date) return emptyDateDraft(calendar);
  if (date.calendar === 'UNSPECIFIED' || date.qualifier === 'RANGE')
    return { ...emptyDateDraft(calendar), keep: date };
  return {
    calendar: date.calendar,
    day: date.day != null ? String(date.day) : '',
    month: date.month != null ? String(date.month) : '',
    year: date.year != null ? String(date.year) : '',
    qualifier:
      date.qualifier === 'APPROXIMATE' || date.qualifier === 'BEFORE' || date.qualifier === 'AFTER'
        ? date.qualifier
        : 'EXACT',
    leapMonth: date.leapMonth === true,
    note: date.rawText ?? '',
    keep: null,
  };
}

function part(text: string, label: string, max: number) {
  const value = text.trim();
  if (!value) return null;
  if (!/^\d{1,4}$/.test(value)) throw new Error(`${label} chỉ gồm chữ số.`);
  const number = Number(value);
  if (number < 1 || number > max) throw new Error(`${label} không hợp lệ.`);
  return number;
}

/** Turns the typed parts into a server date, or explains in plain words what is missing. */
export function draftToDate(draft: DateDraft, label = 'Ngày'): GenealogyDate | null {
  if (draft.keep) return draft.keep;
  const day = part(draft.day, `${label}: ngày`, draft.calendar === 'LUNAR' ? 30 : 31);
  const month = part(draft.month, `${label}: tháng`, 12);
  const year = part(draft.year, `${label}: năm`, 9999);
  const note = draft.note.trim().slice(0, 500) || null;
  if (day == null && month == null && year == null) {
    if (!note) return null;
    return {
      calendar: draft.calendar,
      precision: 'UNKNOWN',
      qualifier: 'UNKNOWN',
      year: null,
      month: null,
      day: null,
      leapMonth: false,
      rawText: note,
    };
  }
  if (day != null && month == null) throw new Error(`${label}: có ngày thì cần thêm tháng.`);
  if (month != null && day == null && year == null)
    throw new Error(`${label}: chỉ biết tháng thì cần thêm năm.`);
  const precision = day != null ? 'DAY' : month != null ? 'MONTH' : 'YEAR';
  if ((draft.qualifier === 'BEFORE' || draft.qualifier === 'AFTER') && draft.calendar !== 'SOLAR')
    throw new Error(`${label}: “trước/sau” chỉ dùng với dương lịch.`);
  if ((draft.qualifier === 'BEFORE' || draft.qualifier === 'AFTER') && year == null)
    throw new Error(`${label}: “trước/sau” cần có năm.`);
  const value: GenealogyDate = {
    calendar: draft.calendar,
    precision,
    qualifier: draft.qualifier,
    year,
    month,
    day,
    leapMonth: draft.calendar === 'LUNAR' && month != null && draft.leapMonth,
    rawText: note,
  };
  try {
    validateGenealogyDate(value);
  } catch (error) {
    throw new Error(
      `${label}: ${error instanceof Error ? error.message.charAt(0).toLowerCase() + error.message.slice(1) : 'chưa hợp lệ.'}`,
      { cause: error },
    );
  }
  return value;
}

/** Minimum plausible year for genealogy dates (blocks typos like year 1). */
export const MIN_GENEALOGY_YEAR = 1000;
/** Maximum plausible age for a member recorded as currently ALIVE. */
export const MAX_ALIVE_AGE_YEARS = 120;

/**
 * Checks chronological sanity between birth and death dates: years must be plausible (>= 1000 and
 * <= current year), a living member cannot be older than 120 years, and death cannot precede birth.
 */
export function validateLifeDateOrder(
  birth: GenealogyDate | null | undefined,
  death: GenealogyDate | null | undefined,
  nowYear = new Date().getFullYear(),
  lifeStatus?: 'ALIVE' | 'DECEASED' | 'MISSING' | 'UNKNOWN',
) {
  if (birth?.year != null) {
    if (birth.year < MIN_GENEALOGY_YEAR)
      throw new Error(`Ngày sinh: năm sinh cần từ năm ${MIN_GENEALOGY_YEAR} trở lên.`);
    if (birth.year > nowYear)
      throw new Error(`Ngày sinh: năm sinh không thể lớn hơn năm hiện tại (${nowYear}).`);
    if (lifeStatus === 'ALIVE' && birth.year < nowYear - MAX_ALIVE_AGE_YEARS)
      throw new Error(
        `Ngày sinh: người đang sống không thể có năm sinh trước ${nowYear - MAX_ALIVE_AGE_YEARS} (quá ${MAX_ALIVE_AGE_YEARS} tuổi). Nếu đã qua đời, hãy chọn tình trạng “Đã mất”.`,
      );
  }
  if (death?.year != null) {
    if (death.year < MIN_GENEALOGY_YEAR)
      throw new Error(`Ngày mất: năm mất cần từ năm ${MIN_GENEALOGY_YEAR} trở lên.`);
    if (death.year > nowYear)
      throw new Error(`Ngày mất: năm mất không thể lớn hơn năm hiện tại (${nowYear}).`);
  }
  if (birth?.year == null || death?.year == null) return;
  if (death.year < birth.year) throw new Error('Ngày mất không thể trước ngày sinh.');
  if (death.year > birth.year) return;
  if (birth.calendar === death.calendar && birth.month != null && death.month != null) {
    if (death.month < birth.month) throw new Error('Ngày mất không thể trước ngày sinh.');
    if (
      death.month === birth.month &&
      birth.day != null &&
      death.day != null &&
      death.day < birth.day
    )
      throw new Error('Ngày mất không thể trước ngày sinh.');
  }
}

const pad = (value: number) => String(value).padStart(2, '0');

/** “15/03/1950”, “Tháng 03/1950”, “Khoảng năm 1950”, “Rằm tháng 7 âm lịch”… for reading. */
export function describeDate(date: GenealogyDate | null | undefined, legacy?: string | null) {
  if (!date) return legacy ? legacy.split('-').reverse().join('/') : '';
  const lunar = date.calendar === 'LUNAR' ? ' âm lịch' : '';
  const leap = date.leapMonth ? ' (tháng nhuận)' : '';
  if (date.qualifier === 'RANGE') {
    const from = date.rangeStart?.split('-').reverse().join('/');
    const to = date.rangeEnd?.split('-').reverse().join('/');
    return from && to ? `Từ ${from} đến ${to}` : from ? `Từ ${from}` : `Trước ${to}`;
  }
  const prefix = {
    EXACT: '',
    APPROXIMATE: 'Khoảng ',
    BEFORE: 'Trước ',
    AFTER: 'Sau ',
    UNKNOWN: '',
  }[date.qualifier];
  let body = '';
  if (date.precision === 'DAY' && date.day != null && date.month != null)
    body =
      date.year != null
        ? `${pad(date.day)}/${pad(date.month)}/${date.year}`
        : `Ngày ${pad(date.day)}/${pad(date.month)}`;
  else if (date.precision === 'MONTH' && date.month != null && date.year != null)
    body = `tháng ${pad(date.month)}/${date.year}`;
  else if (date.year != null) body = `năm ${date.year}`;
  if (!body) return date.rawText?.trim() || '';
  const text = `${prefix}${body}${lunar}${leap}`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Ngày giỗ reads as a yearly date: “15/07 âm lịch”. */
export function describeAnniversary(date: GenealogyDate | null | undefined) {
  if (!date) return '';
  if (date.day != null && date.month != null)
    return `${pad(date.day)}/${pad(date.month)}${date.calendar === 'LUNAR' ? ' âm lịch' : ' dương lịch'}${date.leapMonth ? ' (tháng nhuận)' : ''}`;
  return describeDate(date);
}

/**
 * Earliest (or latest) day an exact solar date can mean, as yyyymmdd, so a start and an end can
 * be compared; a year alone spans the whole year. Lunar, approximate or unknown dates return
 * null: the server stays the judge for those.
 */
export function solarBound(date: GenealogyDate | null | undefined, latest: boolean) {
  if (
    date?.calendar !== 'SOLAR' ||
    date.qualifier !== 'EXACT' ||
    date.year == null ||
    date.precision === 'UNKNOWN'
  )
    return null;
  const month = date.month ?? (latest ? 12 : 1);
  const lastDay = new Date(0);
  lastDay.setUTCFullYear(date.year, month, 0);
  const day = date.day ?? (latest ? lastDay.getUTCDate() : 1);
  return date.year * 10000 + month * 100 + day;
}
