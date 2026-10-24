import { describe, expect, it } from 'vitest';
import type { BackendEdge, BackendGraph, BackendNode } from '@/features/backend-workspace/model';
import { CARD_HEIGHT, CARD_WIDTH, layoutFamily, type FamilyLayout } from './family-layout';
import { kinOf } from './kin';

function person(id: number, gender: BackendNode['gender'], birthYear: number): BackendNode {
  return { id, fullName: `Người ${id}`, gender, lifeStatus: 'ALIVE', birthYear, archived: false };
}
let edgeId = 900;
const parent = (from: number, to: number, role: 'FATHER' | 'MOTHER'): BackendEdge => ({
  id: edgeId++,
  version: 0,
  fromMemberId: from,
  toMemberId: to,
  type: 'PARENT_CHILD',
  kind: 'BIOLOGICAL',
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
const graphOf = (nodes: BackendNode[], edges: BackendEdge[]): BackendGraph => ({
  treeId: 3,
  version: 1,
  direction: 'FAMILY',
  depth: 20,
  nodes,
  edges,
  limitReached: false,
  hasMore: false,
  completeness: 'SCOPE_COMPLETE',
});

/** The BE seed family (Họ Lê Đình), with 19's own parents 30 + 31 (an in-law family). */
function family() {
  return layoutFamily(
    graphOf(
      [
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
      ],
      [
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
      ],
    ),
    [],
  );
}

const middleOf = (layout: FamilyLayout, id: number) => {
  const placed = layout.people.find((item) => item.node.id === id)!;
  return `${placed.x + CARD_WIDTH / 2} ${placed.y + CARD_HEIGHT / 2}`;
};
const ends = (path: string) => {
  const points = [...path.matchAll(/[ML] (-?[\d.]+) (-?[\d.]+)/g)].map((m) => `${m[1]} ${m[2]}`);
  return { first: points[0], last: points.at(-1) };
};

describe('the family lit around a person', () => {
  it('reaches the parents, the partner and the children, never the siblings', () => {
    const layout = family();
    const kin = kinOf(layout, 9);
    expect([...kin.ids].sort((a, b) => a - b)).toEqual([7, 8, 12, 15, 16]);
    // Two parents, one partner, two children: each ink starts at the person and ends in them.
    expect(kin.paths).toHaveLength(5);
    for (const path of kin.paths) expect(ends(path).first).toBe(middleOf(layout, 9));
    expect(kin.paths.map((path) => ends(path).last).sort()).toEqual(
      [7, 8, 12, 15, 16].map((id) => middleOf(layout, id)).sort(),
    );
  });

  it('runs along the drawn lines: down the drop, along the sibling line, up the stem', () => {
    const layout = family();
    const parents = layout.families.find((item) => item.childIds.includes(9))!;
    const drop = parents.drops.find((item) => item.childId === 9)!;
    const toFather = kinOf(layout, 9).paths.find(
      (path) => ends(path).last === middleOf(layout, 7),
    )!;
    expect(toFather).toContain(`L ${drop.x} ${parents.busY}`);
    expect(toFather).toContain(`L ${parents.stems[0]!.x} ${parents.busY}`);
  });

  it('starts from the reference card where someone stands in their parents’ family', () => {
    const layout = family();
    const kin = kinOf(layout, 19);
    expect([...kin.ids].sort((a, b) => a - b)).toEqual([15, 20, 21, 30, 31]);
    const inLaws = layout.families.find((item) => item.childIds.includes(19))!;
    const drop = inLaws.drops.find((item) => item.childId === 19)!;
    const toParents = kin.paths.filter((path) =>
      [30, 31].some((id) => ends(path).last === middleOf(layout, id)),
    );
    expect(toParents).toHaveLength(2);
    // Her full card is beside her husband; her parents' family holds a reference card for her.
    expect(drop.reference).toBe(true);
    for (const path of toParents) expect(ends(path).first).toBe(`${drop.x} ${drop.top}`);
  });

  it('lights the partner and children of the founder, with nothing above', () => {
    const kin = kinOf(family(), 7);
    expect([...kin.ids].sort((a, b) => a - b)).toEqual([8, 9, 10, 11]);
    expect(kin.paths).toHaveLength(4);
  });

  it('joins the parents of a shared child who never married, straight across', () => {
    const layout = layoutFamily(
      graphOf(
        [person(1, 'MALE', 1960), person(2, 'FEMALE', 1962), person(3, 'MALE', 1990)],
        [parent(1, 3, 'FATHER'), parent(2, 3, 'MOTHER')],
      ),
      [],
    );
    const kin = kinOf(layout, 1);
    expect([...kin.ids].sort((a, b) => a - b)).toEqual([2, 3]);
    expect(kin.paths).toContain(`M ${middleOf(layout, 1)} L ${middleOf(layout, 2)}`);
  });

  it('has nothing for someone not drawn', () => {
    expect(kinOf(family(), 99)).toEqual({ ids: new Set(), paths: [] });
  });
});
