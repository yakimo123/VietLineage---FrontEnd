import { describe, expect, it } from 'vitest';
import { fieldChanges, relationSentence } from './proposal-view';

const payload = {
  fromMemberId: 9,
  toMemberId: 18,
  otherParentId: 12,
  relationshipType: 'PARENT_CHILD',
  parentageKind: 'BIOLOGICAL',
  parentRole: 'FATHER',
};
const names = new Map([
  [9, 'Lê Đình Hòa'],
  [12, 'Nguyễn Thị Mai'],
  [18, 'Lê Thị Ngọc'],
]);
const nameOf = (id: number) => names.get(id) ?? 'Người trong cây';

describe('reviewing a biological relationship that creates both parent links', () => {
  it('names both parents so the reviewer sees the full effect of accepting the proposal', () => {
    expect(relationSentence(payload, nameOf, () => undefined)).toBe(
      'Lê Đình Hòa và Nguyễn Thị Mai là cha mẹ ruột của Lê Thị Ngọc',
    );
  });

  it('keeps an unreadable other parent private without exposing their identifier', () => {
    expect(relationSentence({ ...payload, otherParentId: 999 }, nameOf, () => undefined)).toBe(
      'Lê Đình Hòa và Người trong cây là cha mẹ ruột của Lê Thị Ngọc',
    );
  });

  it('shows the other parent in the submitted fields with a safe name', () => {
    expect(fieldChanges(undefined, { otherParentId: 12 }, nameOf)).toEqual([
      {
        key: 'otherParentId',
        label: 'Cha/mẹ còn lại',
        before: 'Đang tải…',
        after: 'Nguyễn Thị Mai',
        changed: true,
      },
    ]);
    expect(fieldChanges(undefined, { otherParentId: 999 })[0]?.after).toBe('Người trong cây');
  });

  it('does not present two biological parents for adopted/legal links or malformed identifiers', () => {
    for (const parentageKind of ['ADOPTIVE', 'LEGAL']) {
      expect(
        relationSentence({ ...payload, parentageKind }, nameOf, () => undefined),
      ).not.toContain('Nguyễn Thị Mai');
    }
    for (const otherParentId of [null, '', 9, 18, '12', -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
      expect(
        relationSentence({ ...payload, otherParentId }, nameOf, () => undefined),
      ).not.toContain('và');
    }
  });
});
