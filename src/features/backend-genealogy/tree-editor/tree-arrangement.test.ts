import { describe, expect, it } from 'vitest';
import type { BackendEdge, BackendGraph, BackendNode } from '@/features/backend-workspace/model';
import { bloodlineInk } from '../bloodline';
import { CARD_HEIGHT, CARD_WIDTH, layoutFamily, type FamilyLayout } from '../family-layout';
import { kinOf } from '../kin';
import {
  arrangeFamilyLayout,
  layoutCards,
  routeBetween,
  scaleFamilyLayout,
  snapPosition,
  type Point,
} from './tree-arrangement';

function node(id: number, gender: BackendNode['gender'], birthYear: number): BackendNode {
  return {
    id,
    fullName: `Nguyễn ${id} — dữ liệu kiểm tra`,
    gender,
    birthYear,
    lifeStatus: id === 2 ? 'DECEASED' : 'ALIVE',
    ...(id === 2 ? { earliestDeath: '2015-01-01', latestDeath: '2015-12-31' } : {}),
    archived: false,
  };
}

function graph(nodes: BackendNode[], edges: BackendEdge[]): BackendGraph {
  return {
    treeId: 91,
    version: 7,
    direction: 'FAMILY',
    depth: 20,
    nodes,
    edges,
    limitReached: false,
    hasMore: false,
    completeness: 'SCOPE_COMPLETE',
  };
}

/** Two unions, an in-law branch/reference, adopted child and co-parents without marriage. */
function complexFamily() {
  let edgeId = 1;
  const parent = (
    fromMemberId: number,
    toMemberId: number,
    role: 'FATHER' | 'MOTHER',
    kind: BackendEdge['kind'] = 'BIOLOGICAL',
  ): BackendEdge => ({
    id: edgeId++,
    version: 0,
    type: 'PARENT_CHILD',
    fromMemberId,
    toMemberId,
    role,
    kind,
  });
  const spouse = (
    fromMemberId: number,
    toMemberId: number,
    partnershipState: BackendEdge['partnershipState'] = 'ACTIVE',
  ): BackendEdge => ({
    id: edgeId++,
    version: 0,
    type: 'SPOUSE',
    fromMemberId,
    toMemberId,
    partnershipState,
  });
  return graph(
    [
      node(1, 'MALE', 1940),
      node(2, 'FEMALE', 1945),
      node(3, 'FEMALE', 1950),
      node(4, 'MALE', 1970),
      node(5, 'FEMALE', 1990),
      node(6, 'MALE', 1988),
      node(7, 'MALE', 1958),
      node(8, 'FEMALE', 1960),
      node(10, 'UNKNOWN', 2010),
      node(11, 'FEMALE', 1975),
      node(12, 'MALE', 2000),
    ],
    [
      spouse(1, 2, 'DIVORCED'),
      spouse(1, 3),
      parent(1, 4, 'FATHER'),
      parent(2, 4, 'MOTHER'),
      parent(1, 5, 'FATHER'),
      parent(3, 5, 'MOTHER'),
      spouse(5, 6),
      parent(7, 6, 'FATHER'),
      parent(8, 6, 'MOTHER'),
      spouse(7, 8),
      parent(6, 10, 'FATHER', 'ADOPTIVE'),
      parent(5, 10, 'MOTHER', 'ADOPTIVE'),
      parent(4, 12, 'FATHER'),
      parent(11, 12, 'MOTHER'),
    ],
  );
}

function freeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const part of Object.values(value)) freeze(part);
  }
  return value;
}

type Segment = readonly [Point, Point];
/** Parse just the absolute M/L/H/V drawing commands used by these connectors. */
function segments(path: string): Segment[] {
  const tokens = path.match(/[MLHV]|-?\d+(?:\.\d+)?/g) ?? [];
  const result: Segment[] = [];
  let cursor: Point = { x: 0, y: 0 };
  for (let i = 0; i < tokens.length;) {
    const command = tokens[i++];
    let point: Point;
    if (command === 'M' || command === 'L')
      point = { x: Number(tokens[i++]), y: Number(tokens[i++]) };
    else if (command === 'H') point = { x: Number(tokens[i++]), y: cursor.y };
    else if (command === 'V') point = { x: cursor.x, y: Number(tokens[i++]) };
    else throw new Error(`Unsupported connector command ${command}`);
    if (command !== 'M') result.push([cursor, point]);
    cursor = point;
  }
  return result;
}

const allPaths = (layout: FamilyLayout) => [
  ...layout.partners.map((p) => p.path),
  ...layout.coParents.map((p) => p.path),
  ...layout.families.flatMap((f) => [f.trunk, ...f.drops.map((d) => d.path)]),
];

function expectSafeSegments(lines: readonly Segment[], cards: ReturnType<typeof layoutCards>) {
  const epsilon = 0.02;
  for (const [a, b] of lines) {
    expect([a.x, a.y, b.x, b.y].every(Number.isFinite)).toBe(true);
    expect(a.x === b.x || a.y === b.y, `diagonal ${JSON.stringify([a, b])}`).toBe(true);
    for (const card of cards) {
      const intersects =
        a.x === b.x
          ? a.x > card.x + epsilon &&
            a.x < card.x + card.width - epsilon &&
            Math.max(a.y, b.y) > card.y + epsilon &&
            Math.min(a.y, b.y) < card.y + card.height - epsilon
          : a.y > card.y + epsilon &&
            a.y < card.y + card.height - epsilon &&
            Math.max(a.x, b.x) > card.x + epsilon &&
            Math.min(a.x, b.x) < card.x + card.width - epsilon;
      expect(intersects, `connector ${JSON.stringify([a, b])} crosses ${card.key}`).toBe(false);
    }
  }
}

function movedFamily() {
  const source = complexFamily();
  const base = layoutFamily(source, []);
  const child = base.people.find((p) => p.node.id === 10)!;
  const result = arrangeFamilyLayout(base, { 'p:10': { x: child.x + 96, y: child.y + 160 } });
  expect(result.problem).toBeUndefined();
  return { source, base, layout: result.layout, child };
}

describe('presentation arrangement of a native family graph', () => {
  it('retains the exact auto layout when no placements are supplied', () => {
    const base = layoutFamily(complexFamily(), []);
    expect(arrangeFamilyLayout(base, {})).toEqual({ layout: base });
    expect(arrangeFamilyLayout(base, {}).layout).toBe(base);
  });

  it('moves a real card in both axes and reroutes its connectors without mutating server facts', () => {
    const source = freeze(complexFamily());
    const sourceBefore = JSON.stringify(source);
    const base = freeze(layoutFamily(source, []));
    const baseBefore = JSON.stringify(base);
    const child = base.people.find((p) => p.node.id === 10)!;
    const result = arrangeFamilyLayout(base, { 'p:10': { x: child.x + 96, y: child.y + 160 } });
    expect(result.problem).toBeUndefined();
    expect(result.layout.customized).toBe(true);
    const moved = result.layout.people.find((p) => p.node.id === 10)!;
    expect([moved.x, moved.y]).toEqual([child.x + 96, child.y + 160]);
    expect(moved.node).toBe(child.node);
    expect(result.layout.people.map((p) => [p.node.id, p.depth])).toEqual(
      base.people.map((p) => [p.node.id, p.depth]),
    );
    expect(JSON.stringify(source)).toBe(sourceBefore);
    expect(JSON.stringify(base)).toBe(baseBefore);
    const drop = result.layout.families.flatMap((f) => f.drops).find((d) => d.childId === 10)!;
    expect(drop.route!.at(-1)).toEqual({ x: moved.x + CARD_WIDTH / 2, y: moved.y });
    expectSafeSegments(allPaths(result.layout).flatMap(segments), layoutCards(result.layout));
  });

  it('retains the right parents for each union, adoption, ended marriages and reference targets', () => {
    const { base, layout } = movedFamily();
    expect(base.references.length).toBeGreaterThan(0);
    expect(layout.references.map((r) => [r.key, r.node.id, r.via?.id, r.relation])).toEqual(
      base.references.map((r) => [r.key, r.node.id, r.via?.id, r.relation]),
    );
    expect(layout.families.map((f) => ({ parents: f.parentIds, children: f.childIds }))).toEqual(
      base.families.map((f) => ({ parents: f.parentIds, children: f.childIds })),
    );
    expect(layout.families.find((f) => f.childIds.includes(4))!.parentIds).toEqual(
      expect.arrayContaining([1, 2]),
    );
    expect(layout.families.find((f) => f.childIds.includes(5))!.parentIds).toEqual(
      expect.arrayContaining([1, 3]),
    );
    expect(layout.families.flatMap((f) => f.drops).find((d) => d.childId === 10)!.adoptive).toBe(
      true,
    );
    expect(layout.partners.map((p) => [p.id, p.fromId, p.toId, p.ended])).toEqual(
      base.partners.map((p) => [p.id, p.fromId, p.toId, p.ended]),
    );
    for (const family of layout.families)
      for (const drop of family.drops) {
        const target = drop.reference
          ? layout.references.find((r) => r.key === `${family.id.split(':')[0]}:${drop.childId}`)!
          : layout.people.find((p) => p.node.id === drop.childId)!;
        expect(drop.route!.at(-1)).toEqual({ x: target.x + CARD_WIDTH / 2, y: target.y });
        for (const stem of family.stems) {
          expect(family.parentIds).toEqual(expect.arrayContaining(stem.parentIds));
          expect(stem.route![0]).toEqual({ x: stem.x, y: stem.y });
        }
      }
  });

  it('moves a reference independently of the same person’s full card', () => {
    const base = layoutFamily(complexFamily(), []);
    const reference = base.references[0]!;
    const full = base.people.find((p) => p.node.id === reference.node.id)!;
    const point = { x: base.width + 80, y: reference.y + 96 };
    const result = arrangeFamilyLayout(base, { [`r:${reference.key}`]: point });
    expect(result.problem).toBeUndefined();
    expect(result.layout.references.find((r) => r.key === reference.key)).toMatchObject(point);
    expect(result.layout.people.find((p) => p.node.id === full.node.id)).toMatchObject({
      x: full.x,
      y: full.y,
    });
    expectSafeSegments(allPaths(result.layout).flatMap(segments), layoutCards(result.layout));
  });

  it('keeps the co-parent symbol between both parents rather than on an endpoint', () => {
    const { layout } = movedFamily();
    const pair = layout.coParents.find((p) => p.ids.includes(4) && p.ids.includes(11))!;
    const a = layout.people.find((p) => p.node.id === 4)!;
    const b = layout.people.find((p) => p.node.id === 11)!;
    expect(a.y).toBe(b.y);
    expect(pair.ring.x).toBeCloseTo((a.x + b.x + CARD_WIDTH) / 2, 2);
    expect(pair.ring.y).toBeCloseTo(a.y + CARD_HEIGHT / 2, 2);
    const child = layout.people.find((p) => p.node.id === 12)!;
    expect(pair.ring.y).toBeLessThan(child.y);
  });

  it('rejects card collisions and keeps the old layout unchanged', () => {
    const base = layoutFamily(complexFamily(), []);
    const existing = base.people.find((p) => p.node.id === 1)!;
    const result = arrangeFamilyLayout(base, { 'p:10': { x: existing.x, y: existing.y } });
    expect(result.problem).toMatch(/quá sát/);
    expect(result.layout).toBe(base);
  });

  it('rejects a child above its recorded parents even when there is no card collision', () => {
    const base = layoutFamily(complexFamily(), []);
    const result = arrangeFamilyLayout(base, { 'p:10': { x: base.width + 80, y: 40 } });
    expect(result.problem).toMatch(/cha mẹ phía trên con/);
    expect(result.layout).toBe(base);
  });

  it('rejects two unrelated families merging into one visual parent-child junction', () => {
    // Each couple has its own child. The offset/midpoint combination used to put both
    // junctions at (652,318) and overlap their sibling buses, suggesting shared parents.
    const source = graph(
      [
        node(1, 'MALE', 1940),
        node(2, 'FEMALE', 1940),
        node(3, 'MALE', 1940),
        node(4, 'FEMALE', 1940),
        node(5, 'MALE', 1970),
        node(6, 'FEMALE', 1970),
      ],
      [
        {
          id: 1,
          version: 0,
          type: 'SPOUSE',
          fromMemberId: 1,
          toMemberId: 2,
          partnershipState: 'ACTIVE',
        },
        {
          id: 2,
          version: 0,
          type: 'PARENT_CHILD',
          fromMemberId: 1,
          toMemberId: 5,
          kind: 'BIOLOGICAL',
          role: 'FATHER',
        },
        {
          id: 3,
          version: 0,
          type: 'PARENT_CHILD',
          fromMemberId: 2,
          toMemberId: 5,
          kind: 'BIOLOGICAL',
          role: 'MOTHER',
        },
        {
          id: 4,
          version: 0,
          type: 'SPOUSE',
          fromMemberId: 3,
          toMemberId: 4,
          partnershipState: 'ACTIVE',
        },
        {
          id: 5,
          version: 0,
          type: 'PARENT_CHILD',
          fromMemberId: 3,
          toMemberId: 6,
          kind: 'BIOLOGICAL',
          role: 'FATHER',
        },
        {
          id: 6,
          version: 0,
          type: 'PARENT_CHILD',
          fromMemberId: 4,
          toMemberId: 6,
          kind: 'BIOLOGICAL',
          role: 'MOTHER',
        },
      ],
    );
    const base = layoutFamily(source, []);
    const result = arrangeFamilyLayout(base, {
      'p:1': { x: 40, y: 40 },
      'p:2': { x: 1060, y: 40 },
      'p:3': { x: 380, y: 40 },
      'p:4': { x: 720, y: 40 },
      'p:5': { x: 40, y: 500 },
      'p:6': { x: 1060, y: 492 },
    });
    expect(result.problem).toMatch(/đường nối|rõ ràng/);
    expect(result.layout).toBe(base);
  });

  it('does not invent visible people from stale IDs or apply non-finite positions', () => {
    const base = layoutFamily(complexFamily(), []);
    const result = arrangeFamilyLayout(base, {
      'p:99999': { x: 500, y: 500 },
      'p:10': { x: Number.NaN, y: Number.POSITIVE_INFINITY },
      'p:5': { x: -100, y: 100_001 },
    });
    expect(result.layout.people.map((p) => [p.node.id, p.x, p.y])).toEqual(
      base.people.map((p) => [p.node.id, p.x, p.y]),
    );
    expect(result.layout.people.some((p) => p.node.id === 99999)).toBe(false);
  });

  it('scales cards, routed anchors and emphasis together for a larger Vietnamese font', () => {
    const { layout } = movedFamily();
    const ratio = 1.25;
    const scaled = scaleFamilyLayout(layout, ratio);
    expect(scaled.cardWidth).toBe(CARD_WIDTH * ratio);
    expect(scaled.cardHeight).toBe(CARD_HEIGHT * ratio);
    expect(scaled.fontScale).toBe(ratio);
    expect(scaled.people[0]!.node).toBe(layout.people[0]!.node);
    for (const family of scaled.families)
      for (const drop of family.drops) {
        const target = drop.reference
          ? scaled.references.find((r) => r.key === `${family.id.split(':')[0]}:${drop.childId}`)!
          : scaled.people.find((p) => p.node.id === drop.childId)!;
        expect(drop.route!.at(-1)!.x).toBeCloseTo(target.x + scaled.cardWidth! / 2, 2);
        expect(drop.route!.at(-1)!.y).toBeCloseTo(target.y, 2);
      }
    expectSafeSegments(allPaths(scaled).flatMap(segments), layoutCards(scaled));
    expect(kinOf(scaled, 10).ids).toEqual(kinOf(layout, 10).ids);
  });

  it('draws kin and ancestor emphasis on the customized routes instead of old positions', () => {
    const { layout } = movedFamily();
    const kin = kinOf(layout, 10);
    expect(kin.ids).toEqual(new Set([5, 6]));
    const family = layout.families.find((f) => f.childIds.includes(10))!;
    expect(kin.paths).toContain(family.drops.find((d) => d.childId === 10)!.path);
    const ink = bloodlineInk(layout, {
      ids: [10, 5, 1],
      steps: [
        { kind: 'parent', childId: 10, parentId: 5 },
        { kind: 'parent', childId: 5, parentId: 1 },
      ],
    });
    expect(ink).not.toBeNull();
    expect(ink!.steps).toBe(2);
    expect([...ink!.order.keys()]).toEqual([5, 1]);
    expectSafeSegments([...kin.paths, ink!.d].flatMap(segments), layoutCards(layout));
    const scaledInk = bloodlineInk(scaleFamilyLayout(layout, 1.25), {
      ids: [10, 5],
      steps: [{ kind: 'parent', childId: 10, parentId: 5 }],
    });
    expectSafeSegments(segments(scaledInk!.d), layoutCards(scaleFamilyLayout(layout, 1.25)));
  });

  it(
    'handles a 500-person visible scope while retaining every child endpoint',
    { timeout: 10_000 },
    () => {
      const nodes = [
        node(1, 'MALE', 1940),
        ...Array.from({ length: 499 }, (_, i) => node(i + 2, 'UNKNOWN', 1970 + (i % 25))),
      ];
      const edges: BackendEdge[] = nodes.slice(1).map((child) => ({
        id: child.id,
        version: 0,
        type: 'PARENT_CHILD',
        fromMemberId: 1,
        toMemberId: child.id,
        kind: 'BIOLOGICAL',
        role: 'FATHER',
      }));
      const base = layoutFamily(graph(nodes, edges), []);
      const child = base.people.find((p) => p.node.id !== 1 && p.x <= 90_000)!;
      const result = arrangeFamilyLayout(base, {
        [`p:${child.node.id}`]: { x: child.x, y: child.y + 160 },
      });
      expect(result.problem).toBeUndefined();
      expect(result.layout.people).toHaveLength(500);
      expect(result.layout.families.flatMap((f) => f.drops)).toHaveLength(499);
      const drop = result.layout.families
        .flatMap((f) => f.drops)
        .find((d) => d.childId === child.node.id)!;
      expect(drop.route!.at(-1)).toEqual({ x: child.x + CARD_WIDTH / 2, y: child.y + 160 });
    },
  );
});

describe('bounded orthogonal routing around member cards', () => {
  it('rejects unrelated interleaved partnership arcs that would visually join', () => {
    const base = layoutFamily(
      graph(
        [
          node(1, 'MALE', 1940),
          node(2, 'FEMALE', 1942),
          node(3, 'MALE', 1950),
          node(4, 'FEMALE', 1952),
        ],
        [
          {
            id: 1,
            version: 0,
            fromMemberId: 1,
            toMemberId: 2,
            type: 'SPOUSE',
            partnershipState: 'ACTIVE',
          },
          {
            id: 2,
            version: 0,
            fromMemberId: 3,
            toMemberId: 4,
            type: 'SPOUSE',
            partnershipState: 'ACTIVE',
          },
        ],
      ),
    );
    const result = arrangeFamilyLayout(base, {
      'p:1': { x: 40, y: 40 },
      'p:2': { x: 720, y: 40 },
      'p:3': { x: 380, y: 40 },
      'p:4': { x: 1060, y: 40 },
    });
    expect(result.problem).toBeTruthy();
    expect(result.layout).toBe(base);
  });
  it.each([
    [
      { x: 20, y: 80 },
      { x: 220, y: 80 },
    ],
    [
      { x: 80, y: 20 },
      { x: 80, y: 220 },
    ],
  ])('keeps both endpoints of a straight clear route (%j → %j)', (a, b) => {
    expect(routeBetween(a, b, [])).toEqual([a, b]);
  });

  it('takes a detour around a blocking card without diagonal shortcuts', () => {
    const a = { x: 20, y: 80 },
      b = { x: 220, y: 80 };
    const obstacles = [{ key: 'p:9', x: 80, y: 40, width: 70, height: 100 }];
    const route = routeBetween(a, b, obstacles);
    expect(route).not.toBeNull();
    expect(route![0]).toEqual(a);
    expect(route!.at(-1)).toEqual(b);
    expect(route!.length).toBeGreaterThan(2);
    expectSafeSegments(
      route!.slice(1).map((p, i) => [route![i]!, p]),
      obstacles,
    );
  });

  it('fails closed when an endpoint is inside an obstacle', () => {
    expect(
      routeBetween({ x: 100, y: 80 }, { x: 220, y: 80 }, [
        { key: 'p:9', x: 80, y: 40, width: 70, height: 100 },
      ]),
    ).toBeNull();
  });

  it('snaps usable pointer positions and keeps them inside the editing bounds', () => {
    expect(snapPosition({ x: 45, y: 50 })).toEqual({ x: 48, y: 48 });
    expect(snapPosition({ x: -200, y: 2_000_000 })).toEqual({ x: 40, y: 1_000_000 });
  });
});
