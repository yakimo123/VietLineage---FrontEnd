import { describe, expect, it } from 'vitest';
import { relationshipInputSchema } from '@/features/backend-genealogy/model';
import { emptyDateDraft } from './date-draft';
import { childParentPlans, partneredOn, type ParentTerms } from './relation-terms';

const names: Record<number, string> = {
  9: 'Lê Đình Hòa',
  12: 'Nguyễn Thị Mai',
  40: 'Phan Thị Cúc',
};
// Hòa is married to Mai; Cúc is on the tree but not his wife.
const partnered = partneredOn([{ type: 'SPOUSE', fromMemberId: 9, toMemberId: 12 }]);
const biological: ParentTerms = { parentKind: 'BIOLOGICAL', parentFrom: emptyDateDraft() };
const plans = (
  chosen: Parameters<typeof childParentPlans>[0]['chosen'],
  extra: Partial<Parameters<typeof childParentPlans>[0]> = {},
) =>
  childParentPlans({
    childId: 77,
    childName: 'Lê Đình An',
    chosen,
    partnered,
    nameOf: (id) => names[id] ?? '',
    terms: biological,
    sourceNote: 'Gia phả bản 1990',
    ...extra,
  });

describe('childParentPlans', () => {
  it('saves a biological child in one request naming the other parent', () => {
    const [plan, ...rest] = plans([
      { id: 9, role: 'FATHER' },
      { id: 12, role: 'MOTHER' },
    ]);
    expect(rest).toEqual([]);
    expect(plan!.title).toBe('Thêm cha Lê Đình Hòa và mẹ Nguyễn Thị Mai cho Lê Đình An');
    expect(plan!.input).toMatchObject({
      fromMemberId: 9,
      toMemberId: 77,
      relationshipType: 'PARENT_CHILD',
      parentageKind: 'BIOLOGICAL',
      parentRole: 'FATHER',
      otherParentId: 12,
    });
    expect(relationshipInputSchema.parse(plan!.input)).toMatchObject({ otherParentId: 12 });
  });

  it('names the parent the child already has when only the other one is added', () => {
    const [plan] = plans([{ id: 9, role: 'FATHER' }], {
      existing: [{ id: 12, role: 'MOTHER' }],
    });
    expect(plan!.input).toMatchObject({ fromMemberId: 9, otherParentId: 12 });
    expect(plan!.title).toBe('Thêm cha Lê Đình Hòa cho Lê Đình An');
  });

  it('refuses a biological child with one parent or with parents who are not partners', () => {
    expect(() => plans([{ id: 9, role: 'FATHER' }])).toThrow(
      'Con ruột cần có đủ cả cha và mẹ. Hãy chọn thêm mẹ',
    );
    expect(() =>
      plans([
        { id: 9, role: 'FATHER' },
        { id: 40, role: 'MOTHER' },
      ]),
    ).toThrow('Lê Đình Hòa và Phan Thị Cúc chưa được ghi là vợ chồng trên cây.');
    expect(() =>
      plans([{ id: 9, role: 'FATHER' }], { existing: [{ id: 40, role: 'MOTHER' }] }),
    ).toThrow('Lê Đình Hòa và Phan Thị Cúc chưa được ghi là vợ chồng trên cây.');
  });

  it('keeps adopted children one link per parent, and one known parent is enough', () => {
    const adopted: ParentTerms = { parentKind: 'ADOPTIVE', parentFrom: emptyDateDraft() };
    const both = plans(
      [
        { id: 9, role: 'FATHER' },
        { id: 40, role: 'MOTHER' },
      ],
      { terms: adopted },
    );
    expect(both.map((plan) => plan.input)).toEqual([
      expect.objectContaining({ fromMemberId: 9, parentRole: 'FATHER', parentageKind: 'ADOPTIVE' }),
      expect.objectContaining({
        fromMemberId: 40,
        parentRole: 'MOTHER',
        parentageKind: 'ADOPTIVE',
      }),
    ]);
    expect(both.some((plan) => 'otherParentId' in plan.input)).toBe(false);
    expect(plans([{ id: 9, role: 'FATHER' }], { terms: adopted })).toHaveLength(1);
  });
});

describe('relationshipInputSchema', () => {
  it('refuses an other parent who is the child or the first parent', () => {
    const base = {
      fromMemberId: 9,
      toMemberId: 77,
      relationshipType: 'PARENT_CHILD' as const,
      parentageKind: 'BIOLOGICAL' as const,
      parentRole: 'FATHER' as const,
      visibility: 'MEMBERS_ONLY' as const,
      status: 'ACCEPTED' as const,
      sourceNote: 'Gia phả bản 1990',
    };
    expect(relationshipInputSchema.safeParse({ ...base, otherParentId: 77 }).success).toBe(false);
    expect(relationshipInputSchema.safeParse({ ...base, otherParentId: 9 }).success).toBe(false);
    // Still strict: an unknown field is never sent.
    expect(relationshipInputSchema.safeParse({ ...base, spouseId: 12 }).success).toBe(false);
  });
});
