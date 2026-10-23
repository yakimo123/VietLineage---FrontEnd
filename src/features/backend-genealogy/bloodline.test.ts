import { describe, expect, it } from 'vitest';
import type { BackendEdge, BackendGraph, BackendNode } from '@/features/backend-workspace/model';
import { bloodlineInk, bloodlineToFounder } from './bloodline';
import { CARD_HEIGHT, CARD_WIDTH, layoutFamily } from './family-layout';
import { treeGenerations } from './generations';

function person(id: number, gender: BackendNode['gender'], birthYear: number): BackendNode {
  return { id, fullName: `Người ${id}`, gender, lifeStatus: 'ALIVE', birthYear, archived: false };
}
let edgeId = 500;
const parent = (
  from: number,
  to: number,
  role: 'FATHER' | 'MOTHER',
  kind: BackendEdge['kind'] = 'BIOLOGICAL',
): BackendEdge => ({
  id: edgeId++,
  version: 0,
  fromMemberId: from,
  toMemberId: to,
  type: 'PARENT_CHILD',
  kind,
  role,
});
const spouse = (from: number, to: number): BackendEdge => ({
  id: edgeId++,
  version: 0,
  fromMemberId: from,
  toMemberId: to,
  type: 'SPOUSE',
  partnershipState: 'ACTIVE',
});

/**
 * The demo family of the BE seed (Họ Lê Đình): 7 + 8 → 9, 10, 11; 9 + 12 → 15, 16;
 * 13 (married in) + 10 → 17; 11 + 14 → 18; 15 + 19 (married in) → 20, 21.
 * 30 + 31 are 19's own parents (an in-law family, never numbered).
 */
function family(): BackendGraph {
  const nodes = [
    person(7, 'MALE', 1918),
    person(8, 'FEMALE', 1922),
    person(9, 'MALE', 1945),
    person(10, 'FEMALE', 1950),
    person(11, 'MALE', 1955),
    person(12, 'FEMALE', 1948),
    person(13, 'MALE', 1947),
    person(14, 'FEMALE', 1958),
    person(15, 'MALE', 1972),
    person(16, 'FEMALE', 1976),
    person(17, 'FEMALE', 1978),
    person(18, 'MALE', 1985),
    person(19, 'FEMALE', 1975),
    person(20, 'MALE', 2003),
    person(21, 'FEMALE', 2007),
    person(30, 'MALE', 1950),
    person(31, 'FEMALE', 1952),
  ];
  const edges = [
    spouse(7, 8),
    ...[9, 10, 11].flatMap((child) => [parent(7, child, 'FATHER'), parent(8, child, 'MOTHER')]),
    spouse(9, 12),
    spouse(10, 13),
    spouse(11, 14),
    ...[15, 16].flatMap((child) => [parent(9, child, 'FATHER'), parent(12, child, 'MOTHER')]),
    parent(13, 17, 'FATHER'),
    parent(10, 17, 'MOTHER'),
    parent(11, 18, 'FATHER'),
    parent(14, 18, 'MOTHER'),
    spouse(15, 19),
    ...[20, 21].flatMap((child) => [parent(15, child, 'FATHER'), parent(19, child, 'MOTHER')]),
    spouse(30, 31),
    parent(30, 19, 'FATHER'),
    parent(31, 19, 'MOTHER'),
  ];
  return {
    treeId: 3,
    version: 1,
    direction: 'FAMILY',
    depth: 20,
    nodes,
    edges,
    limitReached: false,
    hasMore: false,
    completeness: 'SCOPE_COMPLETE',
  };
}
function numbering(graph: BackendGraph) {
  const generations = treeGenerations(graph);
  return { of: generations.of, joined: generations.joined, founderId: generations.founder!.id };
}
const line = (graph: BackendGraph, id: number, from = graph) =>
  bloodlineToFounder(graph, numbering(from), id).ids;

describe('bloodline to the founder', () => {
  it('climbs through the parent by descent, not the mother who married in', () => {
    const graph = family();
    expect(line(graph, 20)).toEqual([20, 15, 9, 7]);
    expect(bloodlineToFounder(graph, numbering(graph), 20).steps).toEqual([
      { kind: 'parent', childId: 20, parentId: 15 },
      { kind: 'parent', childId: 15, parentId: 9 },
      { kind: 'parent', childId: 9, parentId: 7 },
    ]);
  });
  it('follows a married daughter for her own children', () => {
    expect(line(family(), 17)).toEqual([17, 10, 7]);
  });
  it('crosses to the partner first for someone who married in', () => {
    const graph = family();
    expect(line(graph, 19)).toEqual([19, 15, 9, 7]);
    expect(bloodlineToFounder(graph, numbering(graph), 19).steps[0]).toEqual({
      kind: 'partner',
      fromId: 19,
      toId: 15,
    });
    expect(line(graph, 8)).toEqual([8, 7]);
  });
  it('has nothing to trace for the founder, an in-law family or someone not drawn', () => {
    const graph = family();
    expect(line(graph, 7)).toEqual([]);
    expect(line(graph, 30)).toEqual([]);
    expect(line(graph, 99)).toEqual([]);
  });
  it('stops at the highest ancestor drawn when the view leaves the founder out', () => {
    const whole = family();
    const narrowed = {
      ...whole,
      nodes: whole.nodes.filter((node) => node.id !== 7 && node.id !== 8),
    };
    expect(line(narrowed, 20, whole)).toEqual([20, 15, 9]);
    // The wife who married in reaches her husband, the one of the two by descent.
    expect(line(narrowed, 12, whole)).toEqual([12, 9]);
  });
  it('prefers the biological parent over an adoptive one', () => {
    const graph = family();
    graph.nodes.push(person(40, 'MALE', 2010));
    graph.edges.push(parent(18, 40, 'FATHER', 'ADOPTIVE'), parent(15, 40, 'FATHER'));
    expect(line(graph, 40)).toEqual([40, 15, 9, 7]);
  });
  it('survives a recorded cycle', () => {
    const graph = family();
    graph.edges.push(parent(20, 7, 'FATHER'));
    expect(() => line(graph, 21)).not.toThrow();
  });
});

describe('bloodline ink on the drawing', () => {
  const points = (d: string) =>
    [...d.matchAll(/[ML] (-?[\d.]+) (-?[\d.]+)/g)].map((match) => ({
      x: Number(match[1]),
      y: Number(match[2]),
    }));
  const centre = (layout: ReturnType<typeof layoutFamily>, id: number) => {
    const placed = layout.people.find((person) => person.node.id === id)!;
    return { x: placed.x + CARD_WIDTH / 2, y: placed.y + CARD_HEIGHT / 2 };
  };

  it('runs from the chosen card to the founder along the drawn lines', () => {
    const graph = family();
    const layout = layoutFamily(graph);
    const ink = bloodlineInk(layout, bloodlineToFounder(graph, numbering(graph), 20))!;
    const path = points(ink.d);
    expect(ink.d.match(/M/g)).toHaveLength(1);
    expect(path[0]).toEqual(centre(layout, 20));
    expect(path[path.length - 1]).toEqual(centre(layout, 7));
    // Only horizontal and vertical moves, like the connectors it covers.
    path
      .slice(1)
      .forEach((point, index) =>
        expect(point.x === path[index]!.x || point.y === path[index]!.y).toBe(true),
      );
    expect([...ink.order]).toEqual([
      [15, 1],
      [9, 2],
      [7, 3],
    ]);
    expect(ink.steps).toBe(3);
  });
  it('crosses the marriage line first for someone who married in', () => {
    const graph = family();
    const layout = layoutFamily(graph);
    const ink = bloodlineInk(layout, bloodlineToFounder(graph, numbering(graph), 19))!;
    const [first, second] = points(ink.d);
    expect(first).toEqual(centre(layout, 19));
    expect(second).toEqual(centre(layout, 15));
  });
  it('draws nothing for the founder', () => {
    const graph = family();
    expect(bloodlineInk(layoutFamily(graph), bloodlineToFounder(graph, numbering(graph), 7))).toBe(
      null,
    );
  });
});
