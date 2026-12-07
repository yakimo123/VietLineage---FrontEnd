import { describe, expect, it } from 'vitest';
import {
  aliasInputSchema,
  changedFields,
  duplicatePreviewSchema,
  idValue,
  memberPatchSchema,
  memberLifecycleBlockReason,
  nameTypeLabel,
  nativeMemberSchema,
  relationshipInputSchema,
  relationshipSchema,
  savableNames,
  searchPageSchema,
  siblingSchema,
} from './model';
import { validateGenealogyDate } from './DateEditor';
import { memberDraft } from './MemberEditor';
const member = {
  id: 21,
  version: 4,
  familyTreeId: 9,
  fullName: 'Nguyễn Văn Khải',
  gender: 'MALE',
  lifeStatus: 'ALIVE',
  visibility: 'MEMBERS_ONLY',
  archived: false,
  unknownName: false,
  erasurePending: false,
  directIdentifiersRemoved: false,
  names: [
    {
      id: 88,
      value: 'Khải Lâm',
      nameType: 'ALIAS',
      visibility: 'RESTRICTED',
      sourceNote: 'Sổ gia đình',
    },
  ],
  birthDate: { calendar: 'SOLAR', precision: 'YEAR', qualifier: 'EXACT', year: 1940 },
};
describe('native genealogy contracts and no-loss editing', () => {
  it('blocks lifecycle controls for privacy removal and merged profiles', () => {
    const current = { erasurePending: false, directIdentifiersRemoved: false, mergedIntoId: null };
    expect(memberLifecycleBlockReason(current)).toBeNull();
    expect(memberLifecycleBlockReason({ ...current, erasurePending: true })).toContain('quy trình');
    expect(memberLifecycleBlockReason({ ...current, directIdentifiersRemoved: true })).toContain(
      'đã được gỡ',
    );
    expect(memberLifecycleBlockReason({ ...current, mergedIntoId: 24 })).toContain('hợp nhất');
  });
  it('retains aliases, precision, provenance, visibility and lifecycle state', () => {
    const parsed = nativeMemberSchema.parse(member);
    expect(parsed.birthDate).toMatchObject({ year: 1940, precision: 'YEAR' });
    expect(parsed.birthDate?.day).toBeUndefined();
    expect(parsed.names[0]).toMatchObject({ sourceNote: 'Sổ gia đình', visibility: 'RESTRICTED' });
  });
  it('patches only changed fields and never transports response-only alias IDs', () => {
    const original = memberDraft(nativeMemberSchema.parse(member), 9);
    const next = { ...original, hometown: 'Quảng Nam' };
    expect(changedFields(original, next)).toEqual({ hometown: 'Quảng Nam' });
    expect(original.names[0]).not.toHaveProperty('id');
    expect(original.names[0].sourceNote).toBe('Sổ gia đình');
  });
  it('does not fabricate exact January 1 for a year-only record', () => {
    const draft = memberDraft(nativeMemberSchema.parse(member), 9);
    expect(draft.birthDate).toEqual({
      calendar: 'SOLAR',
      precision: 'YEAR',
      qualifier: 'EXACT',
      year: 1940,
    });
  });
  it('preserves a fully known legacy date as exact while omitting unchanged migration', () => {
    const parsed = nativeMemberSchema.parse({
      ...member,
      birthDate: null,
      dateOfBirth: '1940-05-06',
    });
    const original = memberDraft(parsed, 9);
    expect(original.birthDate).toMatchObject({ day: 6, month: 5, year: 1940, qualifier: 'EXACT' });
    expect(changedFields(original, { ...original, biography: 'Bổ sung nguồn' })).toEqual({
      biography: 'Bổ sung nguồn',
    });
  });
  it('preserves omitted vs explicit null in a versioned PATCH', () => {
    const patch = memberPatchSchema.parse({ expectedVersion: 4, deathDate: null });
    expect(patch).toEqual({ expectedVersion: 4, deathDate: null });
    expect(patch).not.toHaveProperty('birthDate');
  });
  it.each([
    { fullName: 'X' },
    { expectedVersion: -1, fullName: 'X' },
    { expectedVersion: 1 },
    { expectedVersion: 1, userId: 99 },
    { expectedVersion: 1, spouseId: 'fake' },
  ])('rejects invalid or old-domain patch %j', (data) => {
    expect(memberPatchSchema.safeParse(data).success).toBe(false);
  });
  it('allows only declared alias request fields', () => {
    expect(
      aliasInputSchema.safeParse({ value: 'Húy khác', nameType: 'TABOO', visibility: 'RESTRICTED' })
        .success,
    ).toBe(true);
    expect(
      aliasInputSchema.safeParse({
        id: 2,
        value: 'Alias',
        nameType: 'ALIAS',
        visibility: 'RESTRICTED',
      }).success,
    ).toBe(false);
  });
  it('reads a stored alias type the save form does not offer, and asks for a new type on save', () => {
    // The BE demo seed stores “Bé An” as NICKNAME, which the save endpoint no longer accepts.
    const stored = {
      ...member,
      names: [{ id: 1, value: 'Bé An', nameType: 'NICKNAME', visibility: 'MEMBERS_ONLY' }],
    };
    const parsed = nativeMemberSchema.parse(stored);
    expect(parsed.names[0]?.nameType).toBe('NICKNAME');
    expect(nameTypeLabel('NICKNAME')).toBe('Tên thường gọi');
    expect(nameTypeLabel('SOMETHING_NEW')).toBe('Tên gọi khác');
    expect(nameTypeLabel('TABOO')).toBe('Tên húy');
    const draft = memberDraft(parsed, 9).names;
    expect(() => savableNames(draft)).toThrow('Hãy chọn lại loại tên cho “Bé An”');
    expect(savableNames([{ ...draft[0]!, nameType: 'HOUSEHOLD' }])).toEqual([
      { value: 'Bé An', nameType: 'HOUSEHOLD', visibility: 'MEMBERS_ONLY', sourceNote: null },
    ]);
  });
  it('reads what a non-owner receives: sibling orders without their note, links without a source', () => {
    // SiblingOrderServiceImpl blanks sourceNote for everyone but the owner; the Docker seed
    // has notes, so only a reader account ever saw this response fail.
    const order = {
      id: 901001,
      version: 0,
      parentId: 901001,
      olderMemberId: 901005,
      youngerMemberId: 901003,
      visibility: 'MEMBERS_ONLY',
      sourceNote: null,
    };
    expect(siblingSchema.parse(order).sourceNote).toBeNull();
    // A proposed or disputed link may have no source yet (the DB requires one only once accepted).
    const link = relationshipSchema.parse({
      id: 7,
      familyTreeId: 9,
      version: 0,
      fromMemberId: 1,
      toMemberId: 2,
      relationshipType: 'PARENT_CHILD',
      visibility: 'MEMBERS_ONLY',
      status: 'PROPOSED',
      sourceNote: null,
      warnings: [],
    });
    expect(link.sourceNote).toBeNull();
    // Writing still needs a real source.
    expect(() =>
      relationshipInputSchema.parse({
        fromMemberId: 1,
        toMemberId: 2,
        relationshipType: 'PARENT_CHILD',
        visibility: 'MEMBERS_ONLY',
        status: 'ACCEPTED',
        sourceNote: '  ',
      }),
    ).toThrow();
  });
  it('supports search with unknown totals when the server bound is reached', () => {
    const data = searchPageSchema.parse({
      content: [],
      pageNumber: 0,
      pageSize: 20,
      totalElements: null,
      totalPages: null,
      last: null,
      scopedTotalElements: 20,
      completeness: 'LIMIT_REACHED',
      graphVersion: 4,
      generationDistances: {},
    });
    expect(data.last).toBeNull();
    expect(data.completeness).toBe('LIMIT_REACHED');
  });
  it('rejects unsafe and fixture IDs', () => {
    for (const id of ['an', '0', '-1', '1.2', '9007199254740992', ' 1'])
      expect(() => idValue(id)).toThrow();
    expect(idValue('22')).toBe(22);
  });
  it('compares explicit null to missing as unchanged, but never drops a real clearing', () => {
    expect(changedFields({ hometown: undefined }, { hometown: null })).toEqual({});
    expect(changedFields({ hometown: 'Huế' }, { hometown: null })).toEqual({ hometown: null });
  });
  it('rejects a self relationship independently of graph validation', () => {
    const edge = {
      fromMemberId: 21,
      toMemberId: 21,
      relationshipType: 'SPOUSE',
      visibility: 'MEMBERS_ONLY',
      status: 'ACCEPTED',
      sourceNote: 'Sổ gia đình',
    };
    expect(relationshipInputSchema.safeParse(edge).success).toBe(false);
  });
  it('retains multiple partnership episodes instead of replacing spouseId', () => {
    const data = relationshipInputSchema.parse({
      fromMemberId: 21,
      toMemberId: 22,
      relationshipType: 'SPOUSE',
      partnershipState: 'DIVORCED',
      episode: 'Hôn phối lần 1',
      sourceNote: 'Sổ gia đình',
      visibility: 'MEMBERS_ONLY',
      status: 'ACCEPTED',
    });
    expect(data.partnershipState).toBe('DIVORCED');
    expect(data.episode).toBe('Hôn phối lần 1');
  });
  it('requires the server duplicate snapshot and does not invent a review version', () => {
    const preview = duplicatePreviewSchema.parse({
      treeId: 9,
      treeVersion: 4,
      memberAId: 21,
      aVersion: 2,
      memberBId: 22,
      bVersion: 1,
      detectionMethod: 'exact-sourced',
      snapshotKey: 'a'.repeat(64),
      allowedActions: ['DISMISS'],
      review: null,
      match: null,
    });
    expect(preview.review).toBeNull();
    expect(preview.allowedActions).toEqual(['DISMISS']);
  });
});
describe('structured-date field validation matches BE rules', () => {
  it('accepts lunar, partial solar and recurring day without inventing a year', () => {
    for (const date of [
      {
        calendar: 'LUNAR',
        precision: 'DAY',
        qualifier: 'EXACT',
        month: 7,
        day: 15,
        leapMonth: true,
      },
      { calendar: 'SOLAR', precision: 'YEAR', qualifier: 'APPROXIMATE', year: 1940 },
      { calendar: 'SOLAR', precision: 'DAY', qualifier: 'EXACT', month: 2, day: 29 },
    ])
      expect(() =>
        validateGenealogyDate(date as Parameters<typeof validateGenealogyDate>[0]),
      ).not.toThrow();
  });
  it.each([
    { calendar: 'SOLAR', precision: 'DAY', qualifier: 'EXACT', year: 2025, month: 2, day: 29 },
    { calendar: 'SOLAR', precision: 'YEAR', qualifier: 'EXACT', year: 1940, month: 1 },
    { calendar: 'SOLAR', precision: 'YEAR', qualifier: 'EXACT', year: 1940, leapMonth: true },
    { calendar: 'LUNAR', precision: 'DAY', qualifier: 'EXACT', month: 7, day: 31 },
    { calendar: 'UNSPECIFIED', precision: 'YEAR', qualifier: 'UNKNOWN', year: 1940 },
    {
      calendar: 'SOLAR',
      precision: 'UNKNOWN',
      qualifier: 'RANGE',
      rangeStart: '2001-01-01',
      rangeEnd: '1990-01-01',
    },
    { calendar: 'LUNAR', precision: 'YEAR', qualifier: 'BEFORE', year: 1940 },
    { calendar: 'SOLAR', precision: 'YEAR', qualifier: 'EXACT', year: 0 },
  ])('rejects invalid precision/date %j', (date) =>
    expect(() =>
      validateGenealogyDate(date as Parameters<typeof validateGenealogyDate>[0]),
    ).toThrow(),
  );
  it('accepts honest unknown source and open solar range', () => {
    expect(() =>
      validateGenealogyDate({
        calendar: 'UNSPECIFIED',
        precision: 'UNKNOWN',
        qualifier: 'UNKNOWN',
        rawText: 'Năm Canh Thìn theo truyền khẩu',
      }),
    ).not.toThrow();
    expect(() =>
      validateGenealogyDate({
        calendar: 'SOLAR',
        precision: 'UNKNOWN',
        qualifier: 'RANGE',
        rangeStart: '1940-01-01',
      }),
    ).not.toThrow();
  });
});
