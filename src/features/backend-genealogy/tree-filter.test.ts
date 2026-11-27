import { describe, expect, it } from 'vitest';
import type { BackendGraph, BackendNode } from '@/features/backend-workspace/model';
import { treeGenerations } from './generations';
import { buildDirectoryTree, filterTreeGraph } from './tree-filter';

const person = (
  id: number,
  fullName: string,
  gender: 'MALE' | 'FEMALE',
  birthYear: number,
): BackendNode => ({
  id,
  fullName,
  gender,
  birthYear,
  archived: false,
  lifeStatus: birthYear < 1950 ? 'DECEASED' : 'ALIVE',
});

const sampleGraph: BackendGraph = {
  treeId: 3,
  version: 1,
  direction: 'FAMILY',
  depth: 20,
  limitReached: false,
  hasMore: false,
  completeness: 'SCOPE_COMPLETE',
  nodes: [
    person(1, 'Lê Đình Thuận', 'MALE', 1930),
    person(2, 'Phạm Thị Hiền', 'FEMALE', 1934),
    person(3, 'Lê Đình Hòa', 'MALE', 1958),
    person(4, 'Nguyễn Thị Mai', 'FEMALE', 1961),
    person(5, 'Lê Đình Minh', 'MALE', 1986),
  ],
  edges: [
    { id: 10, version: 0, fromMemberId: 1, toMemberId: 2, type: 'SPOUSE' },
    { id: 11, version: 0, fromMemberId: 1, toMemberId: 3, type: 'PARENT_CHILD', role: 'FATHER' },
    { id: 12, version: 0, fromMemberId: 2, toMemberId: 3, type: 'PARENT_CHILD', role: 'MOTHER' },
    { id: 13, version: 0, fromMemberId: 3, toMemberId: 4, type: 'SPOUSE' },
    { id: 14, version: 0, fromMemberId: 3, toMemberId: 5, type: 'PARENT_CHILD', role: 'FATHER' },
    { id: 15, version: 0, fromMemberId: 4, toMemberId: 5, type: 'PARENT_CHILD', role: 'MOTHER' },
  ],
};

describe('tree-filter', () => {
  it('hides married-in spouses while preserving bloodline parent-child links', () => {
    const generations = treeGenerations(sampleGraph);
    const result = filterTreeGraph(sampleGraph, generations, {
      hideSpouses: true,
      maxGeneration: null,
    });
    expect(result.hiddenSpouses).toBe(2);
    expect(result.graph.nodes.map((node) => node.id)).toEqual([1, 3, 5]);
    expect(result.graph.edges.map((edge) => [edge.fromMemberId, edge.toMemberId])).toEqual([
      [1, 3],
      [3, 5],
    ]);
  });

  it('caps nodes cleanly by generation level', () => {
    const generations = treeGenerations(sampleGraph);
    const result = filterTreeGraph(sampleGraph, generations, {
      hideSpouses: false,
      maxGeneration: 2,
    });
    expect(result.hiddenByGeneration).toBe(1);
    expect(result.graph.nodes.map((node) => node.id)).toEqual([1, 2, 3, 4]);
  });

  it('builds a hierarchical directory tree with inline spouses and nested descendants', () => {
    const generations = treeGenerations(sampleGraph);
    const roots = buildDirectoryTree(sampleGraph, generations, {
      hideSpouses: false,
      maxGeneration: null,
    });
    expect(roots).toHaveLength(1);
    expect(roots[0]!.node.id).toBe(1);
    expect(roots[0]!.spouses.map((s) => s.id)).toEqual([2]);
    expect(roots[0]!.children[0]!.node.id).toBe(3);
    expect(roots[0]!.children[0]!.spouses.map((s) => s.id)).toEqual([4]);
    expect(roots[0]!.children[0]!.children[0]!.node.id).toBe(5);
  });
});
