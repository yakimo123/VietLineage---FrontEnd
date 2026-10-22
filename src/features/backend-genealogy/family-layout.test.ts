import { describe, expect, it } from 'vitest';
import type { BackendEdge, BackendGraph, BackendNode } from '@/features/backend-workspace/model';
import {
  CARD_HEIGHT,
  CARD_WIDTH,
  PARTNER_GAP,
  ROW_GAP,
  layoutFamily,
  stackLevels,
  type FamilyLayout,
  type SiblingOrder,
} from './family-layout';

/**
 * The BE team's demo family (docker/seed.sql, “Họ Trần — dữ liệu giả lập”): grandparents on both
 * sides, a son married to the daughter of the other family, a half-brother whose parents are not
 * recorded as married, an adopted daughter, twins, a missing person and a nameless record.
 */
const people: [number, string, BackendNode['gender'], number | null, string?][] = [
  [1, 'Trần Văn Đức', 'MALE', 1950],
  [2, 'Lê Thị Mai', 'FEMALE', 1952],
  [3, 'Trần Văn Bình', 'MALE', 1973],
  [4, 'Nguyễn Thị Lan', 'FEMALE', 1975],
  [5, 'Trần Văn Hùng', 'MALE', 1968],
  [6, 'Trần Thị Hoa', 'FEMALE', 1978],
  [7, 'Trần Văn Nam', 'MALE', 1980],
  [8, 'Phạm Thị Thu', 'FEMALE', 1970],
  [9, 'Lê Thị Hạnh', 'FEMALE', 1982],
  [10, 'Đỗ Văn Tuấn', 'MALE', 1976],
  [11, 'Nguyễn Văn Phúc', 'MALE', 1948],
  [12, 'Vũ Thị Hương', 'FEMALE', 1951],
  [13, 'Nguyễn Văn Thành', 'MALE', 1970],
  [14, 'Nguyễn Thị Hồng', 'FEMALE', 1972],
  [15, 'Nguyễn Văn Hải', 'MALE', 1979],
  [16, 'Nguyễn Thị Ngọc', 'FEMALE', 1983],
  [17, 'Phan Thị Yến', 'FEMALE', 1974],
  [18, 'Bùi Văn Sơn', 'MALE', 1971],
  [19, 'Trần Minh An', 'MALE', 2000, '2000-06-01'],
  [20, 'Trần Minh Anh', 'FEMALE', 2004],
  [21, 'Trần Quốc Bảo', 'MALE', 1998],
  [22, 'Trần Khánh Vy', 'FEMALE', 2003],
  [23, 'Trần Hoài Linh', 'UNKNOWN', null],
  [24, 'Người chưa rõ tên', 'UNKNOWN', null],
  [26, 'Trần Thanh Long', 'MALE', 2002],
  [27, 'Ngô Thị Liên', 'FEMALE', 1977],
  [28, 'Trần Minh Khang', 'MALE', 2000, '2000-06-01'],
];
let nextEdge = 1;
const parent = (
  from: number,
  to: number,
  role: 'FATHER' | 'MOTHER',
  kind: BackendEdge['kind'] = 'BIOLOGICAL',
): BackendEdge => ({
  id: nextEdge++,
  version: 0,
  fromMemberId: from,
  toMemberId: to,
  type: 'PARENT_CHILD',
  kind,
  role,
});
const spouse = (
  from: number,
  to: number,
  partnershipState: BackendEdge['partnershipState'] = 'ACTIVE',
): BackendEdge => ({
  id: nextEdge++,
  version: 0,
  fromMemberId: from,
  toMemberId: to,
  type: 'SPOUSE',
  partnershipState,
});
function graphOf(nodes: BackendNode[], edges: BackendEdge[]): BackendGraph {
  return {
    treeId: 1,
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
function demo() {
  const nodes: BackendNode[] = people.map(([id, fullName, gender, birthYear, exact]) => ({
    id,
    fullName,
    gender,
    lifeStatus: id === 1 || id === 11 ? 'DECEASED' : id === 23 ? 'MISSING' : 'ALIVE',
    birthYear: birthYear ?? undefined,
    earliestBirth: exact ?? (birthYear ? `${birthYear}-01-01` : undefined),
    latestBirth: exact ?? (birthYear ? `${birthYear}-12-31` : undefined),
    archived: false,
  }));
  const edges: BackendEdge[] = [
    ...[3, 5, 6, 7].flatMap((child) => [parent(1, child, 'FATHER'), parent(2, child, 'MOTHER')]),
    ...[4, 13, 14, 15, 16].flatMap((child) => [
      parent(11, child, 'FATHER'),
      parent(12, child, 'MOTHER'),
    ]),
    ...[19, 20, 23, 24, 28].flatMap((child) => [
      parent(3, child, 'FATHER'),
      parent(4, child, 'MOTHER'),
    ]),
    parent(5, 21, 'FATHER'),
    parent(8, 21, 'MOTHER'),
    parent(3, 22, 'FATHER', 'ADOPTIVE'),
    parent(4, 22, 'MOTHER', 'ADOPTIVE'),
    parent(3, 26, 'FATHER'),
    parent(27, 26, 'MOTHER'),
    spouse(1, 2),
    spouse(3, 4),
    spouse(5, 8),
    spouse(7, 9),
    spouse(6, 10),
    spouse(11, 12),
    spouse(13, 17),
    spouse(14, 18),
  ];
  return graphOf(nodes, edges);
}
const orders: SiblingOrder[] = [
  { parentId: 1, olderMemberId: 5, youngerMemberId: 3 },
  { parentId: 1, olderMemberId: 3, youngerMemberId: 6 },
  { parentId: 1, olderMemberId: 6, youngerMemberId: 7 },
  { parentId: 11, olderMemberId: 13, youngerMemberId: 14 },
  { parentId: 11, olderMemberId: 14, youngerMemberId: 4 },
  { parentId: 11, olderMemberId: 4, youngerMemberId: 15 },
  { parentId: 11, olderMemberId: 15, youngerMemberId: 16 },
];

const cardOf = (layout: FamilyLayout, id: number) => layout.people.find((p) => p.node.id === id)!;
const lineWith = (layout: FamilyLayout, child: number) =>
  layout.families.find((family) => family.childIds.includes(child))!;
/** “M x y V …” → the x of every vertical segment start, in order. */
const numbers = (path: string) => [...path.matchAll(/-?\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));
const dropX = (layout: FamilyLayout, child: number) => {
  for (const family of layout.families) {
    const drop = family.drops.find((item) => item.childId === child && !item.reference);
    if (drop) return numbers(drop.path)[0]!;
  }
  return NaN;
};
const leftToRight = (layout: FamilyLayout, ids: number[]) =>
  [...ids].sort((a, b) => cardOf(layout, a).x - cardOf(layout, b).x);

describe('family layout with the BE demo family', () => {
  const layout = layoutFamily(demo(), orders);

  it('draws every person once and a married daughter again as a reference in her parents’ family', () => {
    const ids = layout.people.map((p) => p.node.id).sort((a, b) => a - b);
    expect(ids).toEqual(people.map(([id]) => id).sort((a, b) => a - b));
    expect(layout.references.map((ref) => ref.node.id)).toEqual([4]);
    // The reference sits in the Phúc + Hương family, under them, and points at her husband.
    const reference = layout.references[0]!;
    expect(reference.via?.id).toBe(3);
    expect(reference.y).toBe(cardOf(layout, 13).y);
    // In birth order between Hồng (1972) and Hải (1979).
    expect(reference.x).toBeGreaterThan(cardOf(layout, 14).x);
    expect(reference.x).toBeLessThan(cardOf(layout, 15).x);
  });

  it('puts a parent who is not recorded as married beside the other parent, without a heart', () => {
    const lien = cardOf(layout, 27),
      binh = cardOf(layout, 3),
      lan = cardOf(layout, 4);
    expect(lien.y).toBe(binh.y);
    expect(binh.x - lien.x).toBe(CARD_WIDTH + PARTNER_GAP);
    expect(lan.x - binh.x).toBe(CARD_WIDTH + PARTNER_GAP);
    expect(layout.coParents.map((link) => link.ids)).toEqual([[27, 3]]);
    expect(layout.partners.some((p) => [p.fromId, p.toId].includes(27))).toBe(false);
    expect(lineWith(layout, 26).parentIds).toEqual([27, 3]);
    expect(lineWith(layout, 19).parentIds).toEqual([3, 4]);
  });

  it('orders siblings by recorded birth order, then birth date, unknown births last', () => {
    expect(leftToRight(layout, [3, 5, 6, 7])).toEqual([5, 3, 6, 7]);
    expect(leftToRight(layout, [13, 14, 15, 16])).toEqual([13, 14, 15, 16]);
    // Twins born the same day keep id order; the adopted daughter by birth; unknown births last.
    expect(leftToRight(layout, [19, 20, 22, 23, 24, 28])).toEqual([19, 28, 22, 20, 23, 24]);
  });

  it('dashes only the adopted daughter’s line', () => {
    const drops = layout.families.flatMap((family) => family.drops);
    expect(drops.filter((drop) => drop.adoptive).map((drop) => drop.childId)).toEqual([22]);
  });

  it('centres each couple over the line of their children', () => {
    for (const family of layout.families) {
      if (family.parentIds.length !== 2 || family.drops.length < 2) continue;
      const stem = numbers(family.trunk)[0]!;
      const xs = family.drops.map((drop) => numbers(drop.path)[0]!);
      const middle = (Math.min(...xs) + Math.max(...xs)) / 2;
      // Đức + Mai and Phúc + Hương exactly; Bình + Lan gives a little room to Long’s line.
      expect(Math.abs(stem - middle)).toBeLessThanOrEqual(24);
    }
    // Cards sit on whole pixels, so “exactly” allows the half pixel of an odd-width line.
    const grandparents = lineWith(layout, 5);
    const xs = [5, 3, 6, 7].map((id) => dropX(layout, id));
    const middle = (Math.min(...xs) + Math.max(...xs)) / 2;
    expect(Math.abs(numbers(grandparents.trunk)[0]! - middle)).toBeLessThanOrEqual(0.5);
  });

  it('places every card on whole pixels', () => {
    for (const card of [...layout.people, ...layout.references]) {
      expect(Number.isInteger(card.x)).toBe(true);
      expect(Number.isInteger(card.y)).toBe(true);
    }
  });

  it('keeps cards apart and every child exactly one row below the parents', () => {
    const cards = [...layout.people, ...layout.references];
    for (const a of cards)
      for (const b of cards) {
        if (a === b || a.y !== b.y) continue;
        expect(Math.abs(a.x - b.x)).toBeGreaterThanOrEqual(CARD_WIDTH + PARTNER_GAP);
      }
    for (const family of layout.families) {
      const parentRow = cardOf(layout, family.parentIds[0]!).y;
      for (const drop of family.drops)
        expect(numbers(drop.path).at(-1)).toBe(parentRow + CARD_HEIGHT + ROW_GAP);
    }
  });

  it('never lets two sibling lines of one household overlap at the same height', () => {
    const byRow = new Map<string, { y: number; from: number; to: number }[]>();
    for (const family of layout.families) {
      const values = numbers(family.trunk);
      const bus = family.trunk.match(/M (-?[\d.]+) (-?[\d.]+) H (-?[\d.]+)/)!;
      const y = Number(bus[2]);
      const key = String(cardOf(layout, family.parentIds[0]!).y);
      byRow.set(key, [...(byRow.get(key) ?? []), { y, from: Number(bus[1]), to: Number(bus[3]) }]);
      expect(values.length).toBeGreaterThan(0);
    }
    for (const lines of byRow.values())
      for (const a of lines)
        for (const b of lines)
          if (a !== b && a.y === b.y) expect(a.to <= b.from || b.to <= a.from).toBe(true);
  });

  it('keeps the other family on the generation row that matches the reference', () => {
    expect(cardOf(layout, 11).y).toBe(cardOf(layout, 1).y);
    expect(layout.generations).toBe(3);
  });
});

describe('family layout edge cases', () => {
  const node = (id: number, gender: BackendNode['gender'], birthYear?: number): BackendNode => ({
    id,
    fullName: `Người ${id}`,
    gender,
    lifeStatus: 'ALIVE',
    birthYear,
    archived: false,
  });

  it('keeps each wife’s children under her own union, the first marriage first', () => {
    // 1 married 2 (divorced) then 3; 2 → 4, 5; 3 → 6.
    const graph = graphOf(
      [
        node(1, 'MALE', 1940),
        node(2, 'FEMALE', 1942),
        node(3, 'FEMALE', 1950),
        node(4, 'MALE', 1962),
        node(5, 'FEMALE', 1964),
        node(6, 'MALE', 1975),
      ],
      [
        spouse(1, 2, 'DIVORCED'),
        spouse(1, 3),
        parent(1, 4, 'FATHER'),
        parent(2, 4, 'MOTHER'),
        parent(1, 5, 'FATHER'),
        parent(2, 5, 'MOTHER'),
        parent(1, 6, 'FATHER'),
        parent(3, 6, 'MOTHER'),
      ],
    );
    const layout = layoutFamily(graph);
    // First wife on the left, the husband in the middle, the second wife on the right.
    expect(leftToRight(layout, [1, 2, 3])).toEqual([2, 1, 3]);
    expect(cardOf(layout, 1).x - cardOf(layout, 2).x).toBe(CARD_WIDTH + PARTNER_GAP);
    expect(cardOf(layout, 3).x - cardOf(layout, 1).x).toBe(CARD_WIDTH + PARTNER_GAP);
    expect(lineWith(layout, 4).parentIds).toContain(2);
    expect(lineWith(layout, 6).parentIds).toContain(3);
    // The children of the union on the left stay on the left, without crossing lines.
    expect(Math.max(cardOf(layout, 4).x, cardOf(layout, 5).x)).toBeLessThan(cardOf(layout, 6).x);
    expect(layout.partners.find((p) => p.fromId === 1 && p.toId === 2)?.ended).toBe(true);
    expect(layout.partners.find((p) => p.fromId === 1 && p.toId === 3)?.ended).toBe(false);
  });

  it('orders marriages by their recorded start before the order they were entered', () => {
    const since = (year: number): BackendEdge['validFrom'] => ({
      calendar: 'SOLAR',
      precision: 'YEAR',
      qualifier: 'EXACT',
      earliest: `${year}-01-01`,
      latest: `${year}-12-31`,
    });
    // The second marriage was entered first; the first wife (widowed) still stands on the left.
    const graph = graphOf(
      [node(1, 'MALE', 1940), node(2, 'FEMALE', 1942), node(3, 'FEMALE', 1950)],
      [
        { ...spouse(1, 3), validFrom: since(1975) },
        { ...spouse(1, 2, 'WIDOWED'), validFrom: since(1960) },
      ],
    );
    expect(leftToRight(layoutFamily(graph), [1, 2, 3])).toEqual([2, 1, 3]);
  });

  it('keeps a married daughter’s household in the larger family and shows her husband again by his parents', () => {
    // The clan: 1 + 2 → 3 (daughter), 4, 5; 4 + 6 → 7, 8. The husband's family: 11 + 12 → 10.
    // 3 marries 10 → 13, 14.
    const graph = graphOf(
      [
        node(1, 'MALE', 1920),
        node(2, 'FEMALE', 1922),
        node(3, 'FEMALE', 1945),
        node(4, 'MALE', 1947),
        node(5, 'MALE', 1950),
        node(6, 'FEMALE', 1949),
        node(7, 'MALE', 1970),
        node(8, 'FEMALE', 1972),
        node(10, 'MALE', 1944),
        node(11, 'MALE', 1921),
        node(12, 'FEMALE', 1923),
        node(13, 'MALE', 1968),
        node(14, 'FEMALE', 1970),
      ],
      [
        spouse(1, 2),
        spouse(4, 6),
        spouse(11, 12),
        spouse(10, 3),
        ...[3, 4, 5].flatMap((child) => [parent(1, child, 'FATHER'), parent(2, child, 'MOTHER')]),
        ...[7, 8].flatMap((child) => [parent(4, child, 'FATHER'), parent(6, child, 'MOTHER')]),
        parent(11, 10, 'FATHER'),
        parent(12, 10, 'MOTHER'),
        ...[13, 14].flatMap((child) => [parent(10, child, 'FATHER'), parent(3, child, 'MOTHER')]),
      ],
    );
    const layout = layoutFamily(graph);
    // Nhị (3) stays among her brothers, her husband (10) beside her on the right.
    expect(cardOf(layout, 3).y).toBe(cardOf(layout, 4).y);
    expect(cardOf(layout, 10).x - cardOf(layout, 3).x).toBe(CARD_WIDTH + PARTNER_GAP);
    expect(lineWith(layout, 3).parentIds).toEqual([1, 2]);
    expect(lineWith(layout, 13).parentIds.sort()).toEqual([10, 3]);
    // His parents' family shows him again as a reference that names his wife.
    expect(layout.references).toHaveLength(1);
    const reference = layout.references[0]!;
    expect(reference.node.id).toBe(10);
    expect(reference.relation).toBe('spouse');
    expect(reference.via?.id).toBe(3);
    expect(reference.y).toBe(cardOf(layout, 3).y);
    // Both families of the first generation share one row.
    expect(cardOf(layout, 11).y).toBe(cardOf(layout, 1).y);
  });

  it('keeps the household with the husband’s family when both families are the same size', () => {
    // 1 + 2 → 3 (daughter); 11 + 12 → 10 (son); 10 marries 3 → 13.
    const graph = graphOf(
      [
        node(1, 'MALE', 1920),
        node(2, 'FEMALE', 1922),
        node(3, 'FEMALE', 1946),
        node(10, 'MALE', 1944),
        node(11, 'MALE', 1921),
        node(12, 'FEMALE', 1923),
        node(13, 'MALE', 1968),
      ],
      [
        spouse(1, 2),
        spouse(11, 12),
        spouse(10, 3),
        parent(1, 3, 'FATHER'),
        parent(2, 3, 'MOTHER'),
        parent(11, 10, 'FATHER'),
        parent(12, 10, 'MOTHER'),
        parent(10, 13, 'FATHER'),
        parent(3, 13, 'MOTHER'),
      ],
    );
    const layout = layoutFamily(graph);
    expect(lineWith(layout, 10).parentIds).toEqual([11, 12]);
    expect(layout.references.map((ref) => [ref.node.id, ref.relation, ref.via?.id])).toEqual([
      [3, 'spouse', 10],
    ]);
  });

  it('survives an empty graph and a recorded cycle', () => {
    expect(layoutFamily(graphOf([], [])).people).toEqual([]);
    const cyclic = graphOf(
      [node(1, 'MALE', 1900), node(2, 'MALE', 1930)],
      [parent(1, 2, 'FATHER'), parent(2, 1, 'FATHER')],
    );
    const layout = layoutFamily(cyclic);
    expect(layout.people).toHaveLength(2);
  });

  it('stacks overlapping sibling lines in the order with the fewest crossings', () => {
    const upper = { sources: [{ x: 220 }], targets: [{ x: -400 }], from: -400, to: 220 };
    const lower = {
      sources: [{ x: 460 }],
      targets: [{ x: -130 }, { x: 1090 }],
      from: -130,
      to: 1090,
    };
    expect(stackLevels([upper, lower])).toEqual([-0.5, 0.5]);
    expect(stackLevels([lower, upper])).toEqual([0.5, -0.5]);
    expect(stackLevels([upper, { ...lower, from: 300, to: 400, targets: [{ x: 350 }] }])).toEqual([
      0, 0,
    ]);
  });
});
