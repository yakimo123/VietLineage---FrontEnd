import { describe, expect, it } from 'vitest';
import type { BackendEdge, BackendGraph, BackendNode } from '@/features/backend-workspace/model';
import { treeGenerations } from './generations';
import { branchesToShow, foldTree, foldableTree } from './tree-collapse';

const person = (id: number, gender: 'MALE' | 'FEMALE', birthYear: number): BackendNode => ({
  id,
  fullName: `Người ${id}`,
  gender,
  birthYear,
  archived: false,
  lifeStatus: 'ALIVE',
});
let edgeId = 0;
const child = (parent: number, kid: number, role: 'FATHER' | 'MOTHER'): BackendEdge => ({
  id: ++edgeId,
  version: 0,
  fromMemberId: parent,
  toMemberId: kid,
  type: 'PARENT_CHILD',
  role,
  kind: 'BIOLOGICAL',
});
const married = (a: number, b: number): BackendEdge => ({
  id: ++edgeId,
  version: 0,
  fromMemberId: a,
  toMemberId: b,
  type: 'SPOUSE',
});
const graphOf = (nodes: BackendNode[], edges: BackendEdge[]): BackendGraph => ({
  treeId: 3,
  version: 1,
  direction: 'FAMILY',
  depth: 20,
  limitReached: false,
  hasMore: false,
  completeness: 'SCOPE_COMPLETE',
  nodes,
  edges,
});

/**
 * Five generations: 6 (Đời 3) married twice (9, then 10) with a child from each marriage; their
 * son 11 married 13, whose own parents 14 and 15 are recorded too; 7 (Đời 3) has one son. A second,
 * unrelated family (20, 21) shares the tree.
 */
const family = graphOf(
  [
    person(1, 'MALE', 1880),
    person(2, 'FEMALE', 1885),
    person(3, 'MALE', 1905),
    person(4, 'FEMALE', 1908),
    person(5, 'FEMALE', 1907),
    person(6, 'MALE', 1930),
    person(7, 'MALE', 1933),
    person(8, 'FEMALE', 1936),
    person(9, 'FEMALE', 1932),
    person(10, 'FEMALE', 1940),
    person(11, 'MALE', 1955),
    person(12, 'FEMALE', 1962),
    person(13, 'FEMALE', 1957),
    person(14, 'MALE', 1930),
    person(15, 'FEMALE', 1932),
    person(16, 'MALE', 1980),
    person(17, 'MALE', 1960),
    person(20, 'MALE', 1900),
    person(21, 'MALE', 1925),
  ],
  [
    married(1, 2),
    child(1, 3, 'FATHER'),
    child(2, 3, 'MOTHER'),
    child(1, 4, 'FATHER'),
    child(2, 4, 'MOTHER'),
    married(3, 5),
    child(3, 6, 'FATHER'),
    child(5, 6, 'MOTHER'),
    child(3, 7, 'FATHER'),
    child(5, 7, 'MOTHER'),
    child(3, 8, 'FATHER'),
    child(5, 8, 'MOTHER'),
    married(6, 9),
    married(6, 10),
    child(6, 11, 'FATHER'),
    child(9, 11, 'MOTHER'),
    child(6, 12, 'FATHER'),
    child(10, 12, 'MOTHER'),
    married(11, 13),
    married(14, 15),
    child(14, 13, 'FATHER'),
    child(15, 13, 'MOTHER'),
    child(11, 16, 'FATHER'),
    child(13, 16, 'MOTHER'),
    child(7, 17, 'FATHER'),
    child(20, 21, 'FATHER'),
  ],
);
const ids = (graph: BackendGraph) => graph.nodes.map((node) => node.id);

describe('folding a large tree from Đời 4', () => {
  const tree = foldableTree(family, treeGenerations(family))!;

  it('draws the first three generations, their spouses and the unrelated family', () => {
    const folded = foldTree(tree, new Set());
    expect(ids(folded.graph)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 20, 21]);
    // A married-in spouse of someone folded away, and her own parents, go with him.
    expect([...folded.hidden].sort((a, b) => a - b)).toEqual([11, 12, 13, 14, 15, 16, 17]);
    expect(
      folded.graph.edges.every(
        (edge) => !folded.hidden.has(edge.fromMemberId) && !folded.hidden.has(edge.toMemberId),
      ),
    ).toBe(true);
    // “▸ N người” under each Đời 3 parent counts everyone that opening the branch brings back.
    expect([...folded.branches]).toEqual([
      [6, { open: false, count: 6 }],
      [7, { open: false, count: 1 }],
    ]);
  });

  it('opens one branch with both marriages kept, not one spouse per person', () => {
    const folded = foldTree(tree, new Set([6]));
    expect([...folded.hidden]).toEqual([17]);
    const parentsOf = (kid: number) =>
      folded.graph.edges
        .filter((edge) => edge.type === 'PARENT_CHILD' && edge.toMemberId === kid)
        .map((edge) => edge.fromMemberId)
        .sort((a, b) => a - b);
    expect(parentsOf(11)).toEqual([6, 9]);
    expect(parentsOf(12)).toEqual([6, 10]);
    expect(parentsOf(13)).toEqual([14, 15]);
    expect(folded.branches.get(6)).toEqual({ open: true, count: 6 });
    expect(folded.branches.get(7)).toEqual({ open: false, count: 1 });
    expect(foldTree(tree, new Set([6, 7])).graph).toBe(family);
  });

  it('names the branch to open so a chosen person (or an in-law) is drawn', () => {
    const none = new Set<number>();
    expect(branchesToShow(tree, none, 16)).toEqual([6]);
    expect(branchesToShow(tree, none, 14)).toEqual([6]);
    expect(branchesToShow(tree, none, 17)).toEqual([7]);
    expect(branchesToShow(tree, none, 9)).toEqual([]);
    expect(branchesToShow(tree, none, 21)).toEqual([]);
    expect(branchesToShow(tree, new Set([6]), 16)).toEqual([]);
  });

  it('has nothing to fold in a tree of three generations or without a founder', () => {
    const short = graphOf(
      family.nodes.filter((node) => node.id <= 10),
      family.edges.filter((edge) => edge.fromMemberId <= 10 && edge.toMemberId <= 10),
    );
    expect(foldableTree(short, treeGenerations(short))).toBeNull();
    expect(foldableTree(family, null)).toBeNull();
  });

  it('keeps a 500-person tree to its first three generations', () => {
    const nodes = Array.from({ length: 500 }, (_, index) =>
      person(2000 + index, 'MALE', 1750 + Math.floor(Math.log2(index + 1)) * 25),
    );
    const edges = nodes
      .slice(1)
      .map((kid, index) => child(nodes[Math.floor(index / 2)]!.id, kid.id, 'FATHER'));
    const big = graphOf(nodes, edges);
    const folded = foldTree(foldableTree(big, treeGenerations(big))!, new Set());
    expect(folded.graph.nodes).toHaveLength(7);
    // Đời 4–9 under each of the four Đời 3 heads; the last one is cut short at 500.
    expect([...folded.branches.values()].map((branch) => branch.count)).toEqual([
      126, 126, 126, 115,
    ]);
  });
});
