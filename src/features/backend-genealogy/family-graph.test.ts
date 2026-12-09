import { describe, expect, it } from 'vitest';
import type { BackendEdge, BackendGraph, BackendNode } from '@/features/backend-workspace/model';
import { CARD_WIDTH, drawingWidth, familyOf, layoutFamily } from './family-layout';
import { generationTotal, treeGenerations } from './generations';
import { knownBirthYear, knownDeathYear, lifeYears, traceLineage } from './lineage';

function person(id: number, gender: BackendNode['gender'], birthYear?: number): BackendNode {
  return { id, fullName: `Người ${id}`, gender, lifeStatus: 'ALIVE', birthYear, archived: false };
}
let edgeId = 100;
const parent = (from: number, to: number, role: 'FATHER' | 'MOTHER'): BackendEdge => ({
  id: edgeId++,
  version: 0,
  fromMemberId: from,
  toMemberId: to,
  type: 'PARENT_CHILD',
  kind: 'BIOLOGICAL',
  role,
});
const spouse = (
  from: number,
  to: number,
  partnershipState: BackendEdge['partnershipState'] = 'ACTIVE',
): BackendEdge => ({
  id: edgeId++,
  version: 0,
  fromMemberId: from,
  toMemberId: to,
  type: 'SPOUSE',
  partnershipState,
});

/**
 * 1 + 2 → 3 (married 4, then 12) and 5 (married 8); 3 + 4 → 6; 3 + 12 → 13; 5 + 8 → 7.
 * 4 has her own parents 10 + 11; 9 has no recorded relation.
 */
function family(): BackendGraph {
  const nodes = [
    person(1, 'MALE', 1900),
    person(2, 'FEMALE', 1903),
    person(3, 'MALE', 1925),
    person(4, 'FEMALE', 1928),
    person(5, 'FEMALE', 1930),
    person(6, 'MALE', 1950),
    person(7, 'MALE', 1955),
    person(8, 'MALE', 1927),
    person(9, 'UNKNOWN'),
    person(10, 'MALE', 1898),
    person(11, 'FEMALE', 1899),
    person(12, 'FEMALE', 1932),
    person(13, 'FEMALE', 1960),
  ];
  const edges = [
    spouse(1, 2),
    parent(1, 3, 'FATHER'),
    parent(2, 3, 'MOTHER'),
    parent(1, 5, 'FATHER'),
    parent(2, 5, 'MOTHER'),
    spouse(3, 4, 'DIVORCED'),
    spouse(3, 12),
    parent(3, 6, 'FATHER'),
    parent(4, 6, 'MOTHER'),
    parent(3, 13, 'FATHER'),
    parent(12, 13, 'MOTHER'),
    spouse(5, 8),
    parent(5, 7, 'MOTHER'),
    parent(8, 7, 'FATHER'),
    spouse(10, 11),
    parent(10, 4, 'FATHER'),
    parent(11, 4, 'MOTHER'),
  ];
  return {
    treeId: 9,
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

describe('tree generations', () => {
  it('numbers the founder line and the spouses who married into it', () => {
    const result = treeGenerations(family());
    expect(result.founder?.id).toBe(1);
    expect(Object.fromEntries(result.of)).toEqual({
      1: 1,
      2: 1,
      3: 2,
      5: 2,
      4: 2,
      8: 2,
      12: 2,
      6: 3,
      7: 3,
      13: 3,
    });
    expect(result.count).toBe(3);
  });
  it('leaves an in-law’s parents and unrelated people unnumbered', () => {
    const { of } = treeGenerations(family());
    expect(of.has(9)).toBe(false);
    expect(of.has(10)).toBe(false);
    expect(of.has(11)).toBe(false);
  });
  it('gives a parent not recorded as married the number of the other parent', () => {
    // 3 also has a son 15 with 14, without a recorded marriage; 16 + 17 are 14's parents.
    const graph = family();
    graph.nodes.push(
      person(14, 'FEMALE', 1934),
      person(15, 'MALE', 1962),
      person(16, 'MALE', 1905),
      person(17, 'FEMALE', 1908),
    );
    graph.edges.push(
      parent(3, 15, 'FATHER'),
      parent(14, 15, 'MOTHER'),
      parent(16, 14, 'FATHER'),
      parent(17, 14, 'MOTHER'),
    );
    const { of } = treeGenerations(graph);
    expect(of.get(14)).toBe(2);
    expect(of.get(15)).toBe(3);
    expect(of.has(16)).toBe(false);
    expect(of.has(17)).toBe(false);
  });
  it('counts the generations shown on the cards for headings', () => {
    expect(generationTotal(family())).toBe(3);
    expect(generationTotal({ ...family(), edges: [] })).toBe(1);
    expect(generationTotal({ nodes: [], edges: [] })).toBe(0);
  });
  it('handles a tree without parent links', () => {
    const graph = { ...family(), edges: [] };
    expect(treeGenerations(graph)).toMatchObject({ founder: null, count: 1 });
    expect(treeGenerations({ nodes: [], edges: [] }).count).toBe(0);
  });
  it('survives a recorded cycle', () => {
    const graph = family();
    graph.edges.push(parent(6, 1, 'FATHER'));
    expect(() => treeGenerations(graph)).not.toThrow();
  });
});

describe('family layout', () => {
  it('places every person once and keeps cards in a row apart', () => {
    const layout = layoutFamily(family());
    expect(layout.people.map((p) => p.node.id).sort((a, b) => a - b)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13,
    ]);
    const rows = new Map<number, number[]>();
    for (const p of layout.people) rows.set(p.y, [...(rows.get(p.y) ?? []), p.x]);
    for (const xs of rows.values()) {
      xs.sort((a, b) => a - b);
      xs.slice(1).forEach((x, index) => expect(x - xs[index]!).toBeGreaterThanOrEqual(CARD_WIDTH));
    }
  });
  it('hangs each child from the exact parent pair, keeping both marriages', () => {
    const layout = layoutFamily(family());
    const lineOf = (child: number) =>
      layout.families.find((family) => family.childIds.includes(child));
    expect(lineOf(6)?.parentIds.sort()).toEqual([3, 4]);
    expect(lineOf(13)?.parentIds.sort()).toEqual([12, 3]);
    expect(layout.partners.filter((p) => p.fromId === 3 || p.toId === 3)).toHaveLength(2);
    expect(layout.partners.find((p) => p.fromId === 3 && p.toId === 4)?.ended).toBe(true);
  });
  it('lists parents (father first), partners and children of one person', () => {
    const relatives = familyOf(family(), 3);
    expect(relatives.parents.map((p) => p.node.id)).toEqual([1, 2]);
    expect(relatives.partners.map((p) => p.node.id)).toEqual([4, 12]);
    expect(relatives.children.map((p) => p.node.id)).toEqual([6, 13]);
  });
});

describe('lineage', () => {
  it('follows fathers for bên nội and the mother first for bên ngoại', () => {
    expect(traceLineage(family(), 6, 'paternal').people.map((p) => p.id)).toEqual([1, 3, 6]);
    expect(traceLineage(family(), 6, 'maternal').people.map((p) => p.id)).toEqual([10, 4, 6]);
  });
  it('writes life years from graph facts only', () => {
    expect(lifeYears(person(1, 'MALE', 1900))).toBe('Sinh năm 1900');
    expect(lifeYears({ ...person(2, 'MALE'), lifeStatus: 'DECEASED' })).toBe('? – ?');
    expect(lifeYears(person(3, 'MALE'))).toBe('Chưa rõ năm sinh');
  });
  it('measures a small drawing without the 640px floor, with equal margins', () => {
    const lone = layoutFamily({ ...family(), nodes: [person(1, 'MALE', 1950)], edges: [] });
    expect(lone.width).toBe(640);
    const [only] = lone.people;
    expect(drawingWidth(lone)).toBe(only!.x * 2 + CARD_WIDTH);
    const whole = layoutFamily(family());
    expect(drawingWidth(whole)).toBe(whole.width);
  });
  it('gives a birth or death year only when the graph bounds agree on it', () => {
    const departed: BackendNode = {
      ...person(4, 'MALE'),
      lifeStatus: 'DECEASED',
      earliestBirth: '1918-01-01',
      latestBirth: '1918-12-31',
      earliestDeath: '1989-01-01',
      latestDeath: '1989-12-31',
    };
    expect(knownBirthYear(departed)).toBe('1918');
    expect(knownDeathYear(departed)).toBe('1989');
    expect(lifeYears(departed)).toBe('1918 – 1989');
    expect(knownBirthYear({ ...departed, birthYear: 1917 })).toBe('1917');
    expect(knownDeathYear({ ...departed, latestDeath: '1990-06-30' })).toBeNull();
    expect(knownBirthYear(person(5, 'FEMALE'))).toBeNull();
    expect(knownDeathYear(person(5, 'FEMALE'))).toBeNull();
  });
});
