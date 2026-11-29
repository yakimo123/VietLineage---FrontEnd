import { beforeEach, describe, expect, it, vi } from 'vitest';
const apiDataRequest = vi.hoisted(() => vi.fn());
vi.mock('@/shared/api/client', async (original) => ({
  ...(await original<typeof import('@/shared/api/client')>()),
  apiDataRequest,
}));
import { genealogyRepository as repository } from '../repository';
import { inputOf, nextInput } from './RelationshipDialog';
import { dateToDraft, emptyDateDraft } from '@/features/backend-members/date-draft';
import type { NativeRelationship } from '../model';

const marriage: NativeRelationship = {
  id: 14,
  familyTreeId: 3,
  version: 2,
  fromMemberId: 12,
  toMemberId: 9,
  relationshipType: 'SPOUSE',
  parentageKind: null,
  parentRole: null,
  visibility: 'MEMBERS_ONLY',
  status: 'ACCEPTED',
  partnershipState: 'ACTIVE',
  validFrom: { calendar: 'SOLAR', precision: 'YEAR', qualifier: 'EXACT', year: 1970 },
  validUntil: null,
  episode: 'a0a9e810',
  sourceNote: 'Gia phả chi Hai',
  description: null,
  assertedGenerations: null,
  warnings: [],
};
const father: NativeRelationship = {
  ...marriage,
  id: 8,
  fromMemberId: 7,
  toMemberId: 9,
  relationshipType: 'PARENT_CHILD',
  parentageKind: 'ADOPTIVE',
  parentRole: 'FATHER',
  partnershipState: null,
  validFrom: { calendar: 'SOLAR', precision: 'YEAR', qualifier: 'EXACT', year: 1972 },
  episode: 'b1',
};
const draft = (link: NativeRelationship, other: number) => ({
  otherId: other,
  partnerType: 'SPOUSE' as const,
  state: link.partnershipState ?? 'UNKNOWN',
  role: link.parentRole ?? 'UNSPECIFIED',
  kind: link.parentageKind ?? 'BIOLOGICAL',
  from: dateToDraft(link.validFrom),
  until: dateToDraft(link.validUntil),
  sourceNote: link.sourceNote ?? '',
  description: link.description ?? '',
  visibility: link.visibility,
});

describe('Sửa quan hệ: the link after the form', () => {
  it('keeps a marriage exactly as stored when nothing is touched', () => {
    expect(nextInput(marriage, 9, draft(marriage, 12))).toEqual(inputOf(marriage));
  });

  it('keeps the stored order for the same partner and puts the person first for a new one', () => {
    const ended = {
      ...draft(marriage, 12),
      state: 'DIVORCED' as const,
      until: { ...emptyDateDraft(), year: '1995' },
    };
    const next = nextInput(marriage, 9, ended);
    expect([next.fromMemberId, next.toMemberId, next.partnershipState]).toEqual([
      12,
      9,
      'DIVORCED',
    ]);
    expect(next.validUntil).toMatchObject({ calendar: 'SOLAR', year: 1995 });
    expect(next.validFrom).toBe(marriage.validFrom);
    const other = nextInput(marriage, 9, draft(marriage, 13));
    expect([other.fromMemberId, other.toMemberId]).toEqual([9, 13]);
  });

  it('refuses an end before the start, a missing source and the person as their own partner', () => {
    expect(() =>
      nextInput(marriage, 9, {
        ...draft(marriage, 12),
        until: { ...emptyDateDraft(), year: '1960' },
      }),
    ).toThrow('Ngày kết thúc phải sau ngày bắt đầu.');
    expect(() => nextInput(marriage, 9, { ...draft(marriage, 12), sourceNote: '  ' })).toThrow(
      'nguồn',
    );
    expect(() => nextInput(marriage, 9, draft(marriage, 9))).toThrow('người còn lại');
  });

  it('allows overlapping solar date bounds when the end is less precise than the start', () => {
    const link: NativeRelationship = {
      ...marriage,
      validFrom: {
        calendar: 'SOLAR',
        precision: 'DAY',
        qualifier: 'EXACT',
        year: 2000,
        month: 6,
        day: 15,
      },
      validUntil: { calendar: 'SOLAR', precision: 'YEAR', qualifier: 'EXACT', year: 2000 },
    };
    const next = nextInput(link, 9, { ...draft(link, 12), description: 'Bổ sung ghi chú' });
    expect(next.validFrom).toBe(link.validFrom);
    expect(next.validUntil).toBe(link.validUntil);
    expect(next.description).toBe('Bổ sung ghi chú');

    const sameMonth = {
      ...link,
      validUntil: { ...link.validUntil!, precision: 'MONTH' as const, month: 6 },
    };
    expect(nextInput(sameMonth, 9, draft(sameMonth, 12)).validUntil).toBe(sameMonth.validUntil);
    const reversed = { ...link, validUntil: { ...link.validUntil!, year: 1999 } };
    expect(() => nextInput(reversed, 9, draft(reversed, 12))).toThrow(
      'Ngày kết thúc phải sau ngày bắt đầu.',
    );
  });

  it('leaves uncertain or lunar relationship periods to the server instead of ordering their parts', () => {
    const dates: NativeRelationship['validUntil'][] = [
      { calendar: 'SOLAR', precision: 'YEAR', qualifier: 'APPROXIMATE', year: 1960 },
      { calendar: 'SOLAR', precision: 'YEAR', qualifier: 'AFTER', year: 1960 },
      { calendar: 'LUNAR', precision: 'YEAR', qualifier: 'EXACT', year: 1960 },
    ];
    for (const validUntil of dates) {
      const link = { ...marriage, validUntil };
      expect(nextInput(link, 9, draft(link, 12)).validUntil).toBe(validUntil);
    }
    const lunar: NativeRelationship = {
      ...marriage,
      validFrom: { ...marriage.validFrom!, calendar: 'LUNAR' },
      validUntil: { calendar: 'LUNAR', precision: 'YEAR', qualifier: 'EXACT', year: 1960 },
    };
    expect(nextInput(lunar, 9, draft(lunar, 12)).validUntil).toBe(lunar.validUntil);
    const before: NativeRelationship = {
      ...marriage,
      validFrom: { ...marriage.validFrom!, qualifier: 'BEFORE' },
      validUntil: { calendar: 'SOLAR', precision: 'YEAR', qualifier: 'EXACT', year: 1960 },
    };
    expect(nextInput(before, 9, draft(before, 12)).validFrom).toBe(before.validFrom);
  });

  it('refuses a latest link that was moved away from the person whose card opened it', () => {
    for (const link of [marriage, father]) {
      const moved = { ...link, toMemberId: 20, version: link.version + 1 };
      expect(() =>
        nextInput(moved, 9, { ...draft(moved, moved.toMemberId), description: 'Sửa ghi chú' }),
      ).toThrow('không còn thuộc hồ sơ đang xem');
    }
  });

  it('turning an adoption into a birth link drops the episode and the adoption dates', () => {
    const next = nextInput(father, 9, { ...draft(father, 7), kind: 'BIOLOGICAL' });
    expect([next.fromMemberId, next.toMemberId, next.parentageKind]).toEqual([7, 9, 'BIOLOGICAL']);
    expect([next.episode, next.validFrom, next.validUntil]).toEqual([null, null, null]);
    const kept = nextInput(father, 9, { ...draft(father, 7), role: 'MOTHER' });
    expect([kept.parentRole, kept.episode, kept.validFrom]).toEqual([
      'MOTHER',
      'b1',
      father.validFrom,
    ]);
  });

  it('refuses assigning a male person as MOTHER or female person as FATHER when people are known (CN2)', () => {
    const people = [
      {
        id: 7,
        fullName: 'Lê Đình Thuận',
        gender: 'MALE' as const,
        lifeStatus: 'DECEASED' as const,
        archived: false,
      },
      {
        id: 12,
        fullName: 'Nguyễn Thị Mai',
        gender: 'FEMALE' as const,
        lifeStatus: 'ALIVE' as const,
        archived: false,
      },
    ];
    expect(() => nextInput(father, 9, { ...draft(father, 7), role: 'MOTHER' }, people)).toThrow(
      'không thể chọn làm Mẹ',
    );
    expect(() => nextInput(father, 9, { ...draft(father, 12), role: 'FATHER' }, people)).toThrow(
      'không thể chọn làm Cha',
    );
  });

  it('refuses a parent born after the child, even for an adoption (N6-3)', () => {
    const people = [
      {
        id: 7,
        fullName: 'Phan Văn Tổ',
        gender: 'MALE' as const,
        lifeStatus: 'DECEASED' as const,
        archived: false,
        birthYear: 1890,
      },
      {
        id: 9,
        fullName: 'Phan Văn Sinh Trước Cha',
        gender: 'MALE' as const,
        lifeStatus: 'DECEASED' as const,
        archived: false,
        birthYear: 1880,
      },
      {
        id: 15,
        fullName: 'Phan Văn Lớn',
        gender: 'MALE' as const,
        lifeStatus: 'DECEASED' as const,
        archived: false,
        birthYear: 1850,
      },
    ];
    expect(() => nextInput(father, 9, draft(father, 7), people)).toThrow(
      'Phan Văn Tổ (sinh năm 1890) phải sinh trước Phan Văn Sinh Trước Cha (sinh năm 1880)',
    );
    expect(nextInput(father, 9, draft(father, 15), people).fromMemberId).toBe(15);
  });
});

describe('Sửa quan hệ: adapter', () => {
  beforeEach(() => apiDataRequest.mockReset());

  it('sends only the changed fields with the version on screen', async () => {
    apiDataRequest.mockResolvedValueOnce({ ...marriage, version: 3, status: 'REJECTED' });
    await repository.patchRelationship(3, marriage, { status: 'REJECTED' });
    const [address, , init] = apiDataRequest.mock.calls[0]!;
    expect(address).toBe('/family-trees/3/relationships/14');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body)).toEqual({ status: 'REJECTED', expectedVersion: 2 });
    await expect(repository.patchRelationship(3, marriage, {})).rejects.toThrow('Chưa có thay đổi');
    await expect(
      repository.patchRelationship(3, marriage, { owner: 1 } as never),
    ).rejects.toThrow();
    expect(apiDataRequest).toHaveBeenCalledTimes(1);
  });

  it('reads the tree links in pages and keeps the person’s links that are off the tree', async () => {
    const page = (content: NativeRelationship[], last: boolean, number: number) => ({
      content,
      pageNumber: number,
      pageSize: 100,
      totalElements: 3,
      totalPages: 2,
      last,
    });
    apiDataRequest
      .mockResolvedValueOnce(page([marriage, { ...father, status: 'REJECTED' }], false, 0))
      .mockResolvedValueOnce(
        page([{ ...father, id: 30, fromMemberId: 1, toMemberId: 2, status: 'DISPUTED' }], true, 1),
      );
    const found = await repository.offTreeRelationships(3, 9);
    expect(found).toEqual({ links: [{ ...father, status: 'REJECTED' }], complete: true });
    expect(apiDataRequest.mock.calls.map((call) => call[0])).toEqual([
      '/family-trees/3/relationships?page=0&size=100',
      '/family-trees/3/relationships?page=1&size=100',
    ]);
  });
});
