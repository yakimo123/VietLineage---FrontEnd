import { describe, expect, it } from 'vitest';
import type { BackendGraph, BackendNode } from '@/features/backend-workspace/model';
import {
  descendantIdsOf,
  draftSpouseBloodRelation,
  ineligibleSpouseIds,
  isAllowedParentGender,
  parentGenderError,
  validateParentLinksBeforeSave,
} from './member-guards';

const node = (
  id: number,
  fullName: string,
  gender: BackendNode['gender'],
  birthYear?: number,
): BackendNode => ({
  id,
  fullName,
  gender,
  lifeStatus: 'ALIVE',
  birthYear: birthYear ?? null,
  archived: false,
});

const sampleGraph: BackendGraph = {
  treeId: 3,
  version: 1,
  direction: 'FAMILY',
  depth: 10,
  limitReached: false,
  hasMore: false,
  completeness: 'SCOPE_COMPLETE',
  nodes: [
    node(1, 'Trần Văn Đức', 'MALE', 1950),
    node(2, 'Lê Thị Mai', 'FEMALE', 1952),
    node(3, 'Trần Văn Hùng', 'MALE', 1974),
    node(4, 'Trần Thị Lan', 'FEMALE', 1978),
    node(5, 'Trần Minh Khôi', 'MALE', 2002),
    node(6, 'Phạm Thị Hoa', 'FEMALE', 1976),
    node(7, 'Nguyễn Văn An', 'UNKNOWN', 1960),
  ],
  edges: [
    { id: 1, version: 0, fromMemberId: 1, toMemberId: 2, type: 'SPOUSE' },
    { id: 2, version: 0, fromMemberId: 1, toMemberId: 3, type: 'PARENT_CHILD', role: 'FATHER' },
    { id: 3, version: 0, fromMemberId: 2, toMemberId: 3, type: 'PARENT_CHILD', role: 'MOTHER' },
    { id: 4, version: 0, fromMemberId: 1, toMemberId: 4, type: 'PARENT_CHILD', role: 'FATHER' },
    { id: 5, version: 0, fromMemberId: 2, toMemberId: 4, type: 'PARENT_CHILD', role: 'MOTHER' },
    { id: 6, version: 0, fromMemberId: 3, toMemberId: 5, type: 'PARENT_CHILD', role: 'FATHER' },
  ],
};

describe('member-guards (CN2 / N5)', () => {
  it('blocks FEMALE as FATHER and MALE as MOTHER while permitting UNKNOWN', () => {
    expect(isAllowedParentGender('MALE', 'FATHER')).toBe(true);
    expect(isAllowedParentGender('FEMALE', 'FATHER')).toBe(false);
    expect(isAllowedParentGender('UNKNOWN', 'FATHER')).toBe(true);
    expect(isAllowedParentGender('FEMALE', 'MOTHER')).toBe(true);
    expect(isAllowedParentGender('MALE', 'MOTHER')).toBe(false);
    expect(isAllowedParentGender('UNKNOWN', 'MOTHER')).toBe(true);

    expect(parentGenderError(sampleGraph.nodes[1], 'FATHER')).toContain('không thể chọn làm Cha');
    expect(parentGenderError(sampleGraph.nodes[0], 'MOTHER')).toContain('không thể chọn làm Mẹ');
    expect(parentGenderError(sampleGraph.nodes[6], 'FATHER')).toBe('');
    expect(parentGenderError(sampleGraph.nodes[6], 'MOTHER')).toBe('');
  });

  it('excludes self, parents, siblings, children, and parent partners from spouse choices', () => {
    // Creating a new child of Đức (1): blocks Đức (1), Đức's wife Mai (2), and Đức's children Hùng (3) & Lan (4).
    const forNewChild = new Set(ineligibleSpouseIds(sampleGraph, null, 1, null));
    expect(forNewChild.has(1)).toBe(true);
    expect(forNewChild.has(2)).toBe(true);
    expect(forNewChild.has(3)).toBe(true);
    expect(forNewChild.has(4)).toBe(true);
    // Unrelated person Phạm Thị Hoa (6) stays eligible!
    expect(forNewChild.has(6)).toBe(false);

    // Editing Hùng (3): blocks self (3), parents (1, 2), sibling (4), and son (5).
    const forHung = new Set(ineligibleSpouseIds(sampleGraph, 3, null, null));
    expect([1, 2, 3, 4, 5].every((id) => forHung.has(id))).toBe(true);
    expect(forHung.has(6)).toBe(false);
  });

  it('detects descendants and refuses cycles, gender mismatches, and parents born after child', () => {
    expect([...descendantIdsOf(sampleGraph, 1)].sort()).toEqual([3, 4, 5]);
    // Descendant cycle: making Khôi (5) father of Đức (1)
    expect(() =>
      validateParentLinksBeforeSave({
        childId: 1,
        childBirth: null,
        parents: [{ node: sampleGraph.nodes[4]!, role: 'FATHER' }],
        graph: sampleGraph,
      }),
    ).toThrow('hậu duệ');

    // Parent born after child
    expect(() =>
      validateParentLinksBeforeSave({
        childId: null,
        childBirth: { calendar: 'SOLAR', precision: 'YEAR', qualifier: 'EXACT', year: 1940 },
        parents: [{ node: sampleGraph.nodes[0]!, role: 'FATHER' }],
        graph: sampleGraph,
      }),
    ).toThrow('phải sinh trước người con');

    // Gender mismatch
    expect(() =>
      validateParentLinksBeforeSave({
        childId: null,
        childBirth: { calendar: 'SOLAR', precision: 'YEAR', qualifier: 'EXACT', year: 1980 },
        parents: [{ node: sampleGraph.nodes[1]!, role: 'FATHER' }],
        graph: sampleGraph,
      }),
    ).toThrow('không thể chọn làm Cha');
  });

  it('detects blood relation through recorded ancestors of a draft member', () => {
    const graph = {
      ...sampleGraph,
      edges: sampleGraph.edges.map((edge) =>
        edge.type === 'PARENT_CHILD' ? { ...edge, kind: 'BIOLOGICAL' as const } : edge,
      ),
    };
    expect(draftSpouseBloodRelation(graph, [3, null], 1)).toBe('PROHIBITED_DIRECT_BLOOD');
    expect(draftSpouseBloodRelation(graph, [3, null], 4)).toBe('PROHIBITED_THREE_GENERATIONS');
    expect(draftSpouseBloodRelation(graph, [3, null], 6)).toBeNull();
    expect(draftSpouseBloodRelation(sampleGraph, [3, null], 1)).toBeNull();
    expect(draftSpouseBloodRelation(null, [3, null], 3)).toBe('PROHIBITED_DIRECT_BLOOD');
  });
});
