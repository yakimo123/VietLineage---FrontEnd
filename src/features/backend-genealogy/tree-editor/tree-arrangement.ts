import {
  CARD_HEIGHT,
  CARD_WIDTH,
  type CoParentLink,
  type FamilyLayout,
  type PartnerLink,
} from '../family-layout';

export type Point = { x: number; y: number };
export type CardKey = `p:${number}` | `r:${string}`;
export type Placements = Readonly<Record<string, Point>>;
type Rect = Point & { width: number; height: number; key: string };
const GRID = 8;
const GAP = 12;
const LIMIT = 1_000_000;
const round = (value: number) => Math.round(value * 100) / 100;
export const snapPosition = (point: Point): Point => ({
  x: Math.max(40, Math.min(LIMIT, Math.round(point.x / GRID) * GRID)),
  y: Math.max(40, Math.min(LIMIT, Math.round(point.y / GRID) * GRID)),
});
export const pathOf = (points: readonly Point[]) =>
  points
    .map((point, index) => `${index ? 'L' : 'M'} ${round(point.x)} ${round(point.y)}`)
    .join(' ');
export const scaledPath = (path: string, ratio: number) =>
  path.replace(/-?\d+(?:\.\d+)?/g, (value) => String(round(Number(value) * ratio)));

/** Scale both cards and geometry: a larger font never spills into a fixed-size old card. */
export function scaleFamilyLayout(layout: FamilyLayout, ratio: number): FamilyLayout {
  if (ratio === 1) return layout;
  const point = <T extends Point>(item: T): T => ({
    ...item,
    x: round(item.x * ratio),
    y: round(item.y * ratio),
  });
  return {
    ...layout,
    cardWidth: (layout.cardWidth ?? CARD_WIDTH) * ratio,
    cardHeight: (layout.cardHeight ?? CARD_HEIGHT) * ratio,
    fontScale: (layout.fontScale ?? 1) * ratio,
    width: round(layout.width * ratio),
    height: round(layout.height * ratio),
    people: layout.people.map(point),
    references: layout.references.map(point),
    partners: layout.partners.map((item) => ({
      ...item,
      path: scaledPath(item.path, ratio),
      heart: item.heart && point(item.heart),
    })),
    coParents: layout.coParents.map((item) => ({
      ...item,
      path: scaledPath(item.path, ratio),
      ring: point(item.ring),
    })),
    families: layout.families.map((item) => ({
      ...item,
      trunk: scaledPath(item.trunk, ratio),
      busY: item.busY * ratio,
      stems: item.stems.map((stem) => ({ ...point(stem), route: stem.route?.map(point) })),
      drops: item.drops.map((drop) => ({
        ...drop,
        x: drop.x * ratio,
        top: drop.top * ratio,
        path: scaledPath(drop.path, ratio),
        route: drop.route?.map(point),
      })),
    })),
  };
}

export function layoutCards(layout: FamilyLayout): Rect[] {
  const width = layout.cardWidth ?? CARD_WIDTH;
  const height = layout.cardHeight ?? CARD_HEIGHT;
  return [
    ...layout.people.map((person) => ({
      key: `p:${person.node.id}`,
      x: person.x,
      y: person.y,
      width,
      height,
    })),
    ...layout.references.map((ref) => ({ key: `r:${ref.key}`, x: ref.x, y: ref.y, width, height })),
  ];
}
/** Absolute card positions from offsets kept against each card's automatic place. */
export function positionsFromOffsets(base: FamilyLayout, offsets: Placements): Placements {
  const positions: Record<string, Point> = {};
  for (const card of layoutCards(base)) {
    const offset = offsets[card.key];
    if (offset) positions[card.key] = { x: card.x + offset.x, y: card.y + offset.y };
  }
  return positions;
}
const inside = (p: Point, r: Rect, margin = 0) =>
  p.x > r.x - margin &&
  p.x < r.x + r.width + margin &&
  p.y > r.y - margin &&
  p.y < r.y + r.height + margin;
const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.width + GAP &&
  a.x + a.width + GAP > b.x &&
  a.y < b.y + b.height + GAP &&
  a.y + a.height + GAP > b.y;
const clear = (a: Point, b: Point, rects: readonly Rect[]) =>
  !rects.some((r) => {
    if (a.x === b.x)
      return (
        a.x > r.x - 6 &&
        a.x < r.x + r.width + 6 &&
        Math.max(a.y, b.y) > r.y - 6 &&
        Math.min(a.y, b.y) < r.y + r.height + 6
      );
    if (a.y === b.y)
      return (
        a.y > r.y - 6 &&
        a.y < r.y + r.height + 6 &&
        Math.max(a.x, b.x) > r.x - 6 &&
        Math.min(a.x, b.x) < r.x + r.width + 6
      );
    return true;
  });
const simplify = (points: Point[]) => {
  const unique = points.filter(
    (point, index) =>
      !index || point.x !== points[index - 1]!.x || point.y !== points[index - 1]!.y,
  );
  return unique.filter((point, index) => {
    const before = unique[index - 1],
      after = unique[index + 1];
    return (
      !before ||
      !after ||
      !(
        (before.x === point.x && point.x === after.x) ||
        (before.y === point.y && point.y === after.y)
      )
    );
  });
};
const length = (points: Point[]) =>
  points.reduce(
    (sum, p, i) =>
      i ? sum + Math.abs(p.x - points[i - 1]!.x) + Math.abs(p.y - points[i - 1]!.y) : sum,
    0,
  );

const firstOf = <T, R>(items: readonly T[], make: (item: T) => R | null): R | null => {
  for (const item of items) {
    const made = make(item);
    if (made) return made;
  }
  return null;
};
type FamilyLine = FamilyLayout['families'][number];
type Segment = { a: Point; b: Point; parents: readonly number[]; target?: string };
/** Lines of two different families closer than this read as one line on screen. */
const PARALLEL_GAP = 10;

const segmentsOf = (
  points: readonly Point[] | undefined,
  parents: readonly number[],
  target?: string,
): Segment[] => {
  const list = points ?? [];
  return list.slice(1).flatMap((point, index) => {
    const previous = list[index]!;
    return previous.x === point.x && previous.y === point.y
      ? []
      : [{ a: previous, b: point, parents, target }];
  });
};
function pathSegments(path: string): Segment[] {
  const tokens = path.match(/[MLHV]|-?\d+(?:\.\d+)?/g) ?? [];
  const segments: Segment[] = [];
  let point: Point = { x: 0, y: 0 },
    command = 'M';
  for (let index = 0; index < tokens.length;) {
    if (/^[MLHV]$/.test(tokens[index]!)) command = tokens[index++]!;
    const next =
      command === 'H'
        ? { x: Number(tokens[index++]), y: point.y }
        : command === 'V'
          ? { x: point.x, y: Number(tokens[index++]) }
          : { x: Number(tokens[index++]), y: Number(tokens[index++]) };
    if (command !== 'M' && (point.x !== next.x || point.y !== next.y))
      segments.push({ a: point, b: next, parents: [] });
    point = next;
    if (command === 'M') command = 'L';
  }
  return segments;
}
const targetKey = (family: FamilyLine, drop: FamilyLine['drops'][number]) =>
  drop.reference ? `r:${family.id.split(':')[0]}:${drop.childId}` : `p:${drop.childId}`;
const familySegments = (family: FamilyLine) => [
  ...family.stems.flatMap((stem) => segmentsOf(stem.route, stem.parentIds)),
  ...family.drops.flatMap((drop) => segmentsOf(drop.route, [], targetKey(family, drop))),
];

/** Touching, crossing, or running side by side closer than PARALLEL_GAP. */
function intersects(p: Segment, q: Segment) {
  const between = (n: number, a: number, b: number) =>
    n >= Math.min(a, b) - 1 && n <= Math.max(a, b) + 1;
  const pv = p.a.x === p.b.x,
    qv = q.a.x === q.b.x;
  if (pv && qv)
    return (
      Math.abs(p.a.x - q.a.x) < PARALLEL_GAP &&
      Math.min(Math.max(p.a.y, p.b.y), Math.max(q.a.y, q.b.y)) >=
        Math.max(Math.min(p.a.y, p.b.y), Math.min(q.a.y, q.b.y)) - 1
    );
  if (!pv && !qv)
    return (
      Math.abs(p.a.y - q.a.y) < PARALLEL_GAP &&
      Math.min(Math.max(p.a.x, p.b.x), Math.max(q.a.x, q.b.x)) >=
        Math.max(Math.min(p.a.x, p.b.x), Math.min(q.a.x, q.b.x)) - 1
    );
  const vertical = pv ? p : q,
    horizontal = pv ? q : p;
  return (
    between(vertical.a.x, horizontal.a.x, horizontal.b.x) &&
    between(horizontal.a.y, vertical.a.y, vertical.b.y)
  );
}
/** Unrelated branches must never appear to join; one father's own stems may share his card. */
const familiesClash = (mine: readonly Segment[], other: readonly Segment[]) =>
  mine.some((p) =>
    other.some(
      (q) =>
        !(p.parents.length === 1 && q.parents.length === 1 && p.parents[0] === q.parents[0]) &&
        !(p.target && p.target === q.target) &&
        intersects(p, q),
    ),
  );
type Connection = { ids: readonly number[]; segments: Segment[] };
const connectionClashes = (
  connection: Connection,
  others: readonly Connection[],
  families: readonly { family: FamilyLine; segments: Segment[] }[],
) =>
  others.some(
    (other) =>
      other !== connection &&
      !connection.ids.some((id) => other.ids.includes(id)) &&
      connection.segments.some((x) => other.segments.some((y) => intersects(x, y))),
  ) ||
  families.some(
    ({ family, segments }) =>
      !connection.ids.some((id) => family.parentIds.includes(id) || family.childIds.includes(id)) &&
      connection.segments.some((x) => segments.some((y) => intersects(x, y))),
  );

/** Orthogonal routing around cards, with a bounded visibility grid for crowded drawings. */
export function routeBetween(
  a: Point,
  b: Point,
  rects: readonly Rect[],
  preferredY?: number,
): Point[] | null {
  if (a.x === b.x && a.y === b.y) return [a];
  const candidates: Point[][] = [
    ...(preferredY === undefined
      ? []
      : [[a, { x: a.x, y: preferredY }, { x: b.x, y: preferredY }, b]]),
    [a, { x: b.x, y: a.y }, b],
    [a, { x: a.x, y: b.y }, b],
  ];
  const usable = candidates.filter((line) =>
    line.every((p, i) => !i || clear(line[i - 1]!, p, rects)),
  );
  if (usable.length) return simplify(usable.sort((x, y) => length(x) - length(y))[0]!);
  const xs = [
    ...new Set([a.x, b.x, 16, ...rects.flatMap((r) => [r.x - 8, r.x + r.width + 8])]),
  ].sort((x, y) => x - y);
  const ys = [
    ...new Set([a.y, b.y, 16, ...rects.flatMap((r) => [r.y - 8, r.y + r.height + 8])]),
  ].sort((x, y) => x - y);
  // Only a bounded set of channels near both endpoints, plus the outer channels.
  const near = (values: number[], x: number, y: number) => {
    const list = [...values].sort(
      (p, q) =>
        Math.min(Math.abs(p - x), Math.abs(p - y)) - Math.min(Math.abs(q - x), Math.abs(q - y)),
    );
    return [...new Set([values[0]!, values.at(-1)!, x, y, ...list.slice(0, 120)])].sort(
      (p, q) => p - q,
    );
  };
  const columns = near(xs, a.x, b.x),
    rows = near(ys, a.y, b.y);
  const nx = columns.length;
  const index = (x: number, y: number) => rows.indexOf(y) * nx + columns.indexOf(x);
  const start = index(a.x, a.y),
    goal = index(b.x, b.y);
  type Step = { node: number; cost: number; score: number };
  const heap: Step[] = [];
  const push = (step: Step) => {
    heap.push(step);
    let i = heap.length - 1;
    while (i) {
      const parent = (i - 1) >> 1;
      if (heap[parent]!.score <= step.score) break;
      heap[i] = heap[parent]!;
      i = parent;
    }
    heap[i] = step;
  };
  const pop = () => {
    const first = heap[0]!,
      last = heap.pop()!;
    if (heap.length) {
      let i = 0;
      while (i * 2 + 1 < heap.length) {
        let child = i * 2 + 1;
        if (child + 1 < heap.length && heap[child + 1]!.score < heap[child]!.score) child++;
        if (last.score <= heap[child]!.score) break;
        heap[i] = heap[child]!;
        i = child;
      }
      heap[i] = last;
    }
    return first;
  };
  const at = (node: number): Point => ({ x: columns[node % nx]!, y: rows[Math.floor(node / nx)]! });
  const best = new Map<number, number>([[start, 0]]),
    prev = new Map<number, number>();
  const checks = new Map<string, boolean>();
  push({ node: start, cost: 0, score: Math.abs(a.x - b.x) + Math.abs(a.y - b.y) });
  let visited = 0;
  while (heap.length && visited++ < 25_000) {
    const current = pop();
    if (current.cost !== best.get(current.node)) continue;
    if (current.node === goal) {
      const path: Point[] = [b];
      let cursor = goal;
      while (cursor !== start) {
        cursor = prev.get(cursor)!;
        path.push(at(cursor));
      }
      return simplify(path.reverse());
    }
    const col = current.node % nx,
      row = Math.floor(current.node / nx),
      here = at(current.node);
    for (const next of [
      col ? current.node - 1 : -1,
      col + 1 < nx ? current.node + 1 : -1,
      row ? current.node - nx : -1,
      row + 1 < rows.length ? current.node + nx : -1,
    ]) {
      if (next < 0) continue;
      const there = at(next),
        key = current.node < next ? `${current.node}:${next}` : `${next}:${current.node}`;
      let allowed = checks.get(key);
      if (allowed === undefined) {
        allowed = clear(here, there, rects);
        checks.set(key, allowed);
      }
      if (!allowed) continue;
      const cost = current.cost + Math.abs(here.x - there.x) + Math.abs(here.y - there.y);
      if (cost >= (best.get(next) ?? Infinity)) continue;
      best.set(next, cost);
      prev.set(next, current.node);
      push({ node: next, cost, score: cost + Math.abs(there.x - b.x) + Math.abs(there.y - b.y) });
    }
  }
  return null;
}

/**
 * Local presentation only: never changes graph nodes/edges, order assertions or BE data. Only the
 * lines that touch a moved card (or that a moved card now covers) are routed again; every other
 * line keeps the automatic drawing, so one move never shifts unrelated branches.
 */
export function arrangeFamilyLayout(
  base: FamilyLayout,
  positions: Placements,
): { layout: FamilyLayout; problem?: string } {
  if (!Object.keys(positions).length) return { layout: base };
  const original = layoutCards(base);
  const cards = original.map((card) => {
    const p = positions[card.key];
    return p &&
      Number.isFinite(p.x) &&
      Number.isFinite(p.y) &&
      p.x >= 40 &&
      p.y >= 40 &&
      p.x <= LIMIT &&
      p.y <= LIMIT
      ? { ...card, ...p }
      : card;
  });
  const moved = cards.filter(
    (card, index) => card.x !== original[index]!.x || card.y !== original[index]!.y,
  );
  if (!moved.length) return { layout: base };
  for (let i = 0; i < cards.length; i++)
    for (let j = i + 1; j < cards.length; j++)
      if (overlaps(cards[i]!, cards[j]!))
        return { layout: base, problem: 'Các thẻ đang quá sát nhau. Hãy chọn vị trí thoáng hơn.' };
  const unclear = {
    layout: base,
    problem:
      'Vị trí này chưa có đường nối rõ ràng. Hãy chừa thêm khoảng trống hoặc sắp xếp lại tự động.',
  };
  const width = base.cardWidth ?? CARD_WIDTH,
    height = base.cardHeight ?? CARD_HEIGHT;
  const byKey = new Map(cards.map((card) => [card.key, card]));
  const movedKeys = new Set(moved.map((card) => card.key));
  const people = base.people.map((person) => ({
    ...person,
    x: byKey.get(`p:${person.node.id}`)!.x,
    y: byKey.get(`p:${person.node.id}`)!.y,
  }));
  const references = base.references.map((ref) => ({
    ...ref,
    x: byKey.get(`r:${ref.key}`)!.x,
    y: byKey.get(`r:${ref.key}`)!.y,
  }));
  const at = new Map(people.map((p) => [p.node.id, p]));
  const targetOf = (family: FamilyLine, drop: FamilyLine['drops'][number]) =>
    drop.reference
      ? references.find((ref) => ref.key === `${family.id.split(':')[0]}:${drop.childId}`)!
      : at.get(drop.childId)!;
  const band = (family: FamilyLine) => ({
    bottom: Math.max(...family.parentIds.map((id) => at.get(id)!.y + height)),
    top: Math.min(...family.drops.map((drop) => targetOf(family, drop).y)),
  });
  for (const family of base.families) {
    const { bottom, top } = band(family);
    if (top < bottom + 32)
      return {
        layout: base,
        problem: 'Giữ cha mẹ phía trên con và chừa khoảng trống cho đường nối.',
      };
  }
  const covers = (segments: readonly Segment[]) =>
    segments.some((segment) => !clear(segment.a, segment.b, moved));
  const touched = (keys: readonly string[], paths: readonly string[]) =>
    keys.some((key) => movedKeys.has(key)) || covers(paths.flatMap(pathSegments));

  // Marriages and co-parent links: the automatic line unless a moved card touches it.
  const lifts = [24, 36, 48, 12];
  const partnerLine = (link: FamilyLayout['partners'][number], lift: number) => {
    const a = at.get(link.fromId)!,
      b = at.get(link.toId)!;
    const [left, right] = a.x <= b.x ? [a, b] : [b, a];
    const start = { x: left.x + width, y: left.y + height / 2 },
      end = { x: right.x, y: right.y + height / 2 };
    if (
      a.y === b.y &&
      right.x > left.x + width &&
      clear({ x: start.x + 8, y: start.y }, { x: end.x - 8, y: end.y }, cards)
    )
      return {
        ...link,
        path: `M ${start.x} ${start.y - 2} H ${end.x} M ${start.x} ${start.y + 2} H ${end.x}`,
        heart: { x: (start.x + end.x) / 2, y: start.y },
      };
    const p = { x: a.x + width / 2, y: a.y },
      q = { x: b.x + width / 2, y: b.y };
    const line = routeBetween(
      { x: p.x, y: p.y - 8 },
      { x: q.x, y: q.y - 8 },
      cards,
      Math.min(p.y, q.y) - lift,
    );
    return line ? { ...link, path: pathOf([p, ...line, q]), heart: undefined } : null;
  };
  const coParentLine = (link: FamilyLayout['coParents'][number], lift: number) => {
    const a = at.get(link.ids[0])!,
      b = at.get(link.ids[1])!;
    const [left, right] = a.x <= b.x ? [a, b] : [b, a];
    const middleY = left.y + height / 2;
    if (
      left.y === right.y &&
      right.x > left.x + width &&
      clear({ x: left.x + width + 8, y: middleY }, { x: right.x - 8, y: middleY }, cards)
    )
      return {
        ...link,
        path: pathOf([
          { x: left.x + width, y: middleY },
          { x: right.x, y: middleY },
        ]),
        ring: { x: (left.x + width + right.x) / 2, y: middleY },
      };
    const p = { x: a.x + width / 2, y: a.y + height },
      q = { x: b.x + width / 2, y: b.y + height };
    const line = routeBetween(
      { x: p.x, y: p.y + 8 },
      { x: q.x, y: q.y + 8 },
      cards,
      Math.max(p.y, q.y) + lift,
    );
    if (!line) return null;
    const points = [p, ...line, q];
    let remaining = length(points) / 2;
    let ring = p;
    for (let index = 1; index < points.length; index++) {
      const from = points[index - 1]!,
        to = points[index]!;
      const distance = Math.abs(to.x - from.x) + Math.abs(to.y - from.y);
      if (distance && remaining <= distance) {
        ring = {
          x: from.x + ((to.x - from.x) * remaining) / distance,
          y: from.y + ((to.y - from.y) * remaining) / distance,
        };
        break;
      }
      remaining -= distance;
    }
    return { ...link, path: pathOf(points), ring };
  };
  const partnerMoved = base.partners.map((link) =>
    touched([`p:${link.fromId}`, `p:${link.toId}`], [link.path]),
  );
  const coParentMoved = base.coParents.map((link) =>
    touched([`p:${link.ids[0]}`, `p:${link.ids[1]}`], [link.path]),
  );
  const finalPartners: PartnerLink[] = [];
  for (const [index, link] of base.partners.entries()) {
    const line = partnerMoved[index] ? firstOf(lifts, (lift) => partnerLine(link, lift)) : link;
    if (!line) return unclear;
    finalPartners.push(line);
  }
  const finalCoParents: CoParentLink[] = [];
  for (const [index, link] of base.coParents.entries()) {
    const line = coParentMoved[index] ? firstOf(lifts, (lift) => coParentLine(link, lift)) : link;
    if (!line) return unclear;
    finalCoParents.push(line);
  }

  // Untouched families keep the automatic geometry; routes along it feed the emphasis drawing.
  const keep = (family: FamilyLine): FamilyLine => {
    const junction = family.stems[0]!.x;
    return {
      ...family,
      stems: family.stems.map((stem) => ({
        ...stem,
        route: simplify([
          { x: stem.x, y: stem.y },
          { x: stem.x, y: family.busY },
          { x: junction, y: family.busY },
        ]),
      })),
      drops: family.drops.map((drop) => ({
        ...drop,
        route: simplify([
          { x: junction, y: family.busY },
          { x: drop.x, y: family.busY },
          { x: drop.x, y: drop.top },
        ]),
      })),
    };
  };
  const routeFamily = (family: FamilyLine, lineY: number): FamilyLine | null => {
    const parents = family.parentIds.map((id) => at.get(id)!);
    const average = parents.reduce((sum, p) => sum + p.x + width / 2, 0) / parents.length;
    let junction: Point = { x: average, y: lineY };
    if (cards.some((r) => inside(junction, r, 8))) {
      const free = cards
        .flatMap((r) => [
          { x: r.x - 10, y: lineY },
          { x: r.x + r.width + 10, y: lineY },
        ])
        .sort((a, b) => Math.abs(a.x - average) - Math.abs(b.x - average))
        .find((point) => !cards.some((r) => inside(point, r, 8)));
      if (!free) return null;
      junction = free;
    }
    let failure = false;
    const route = (a: Point, b: Point) => {
      const points = routeBetween(a, b, cards, lineY);
      if (!points) failure = true;
      return points ?? [a, b];
    };
    const orderedParents = [...parents].sort((a, b) => a.x - b.x);
    const first = orderedParents[0]!,
      second = orderedParents[1];
    const joint =
      parents.length === 2 &&
      second &&
      first.y === second.y &&
      (finalPartners.some(
        (link) =>
          link.heart &&
          family.parentIds.includes(link.fromId) &&
          family.parentIds.includes(link.toId),
      ) ||
        finalCoParents.some((link) => link.ids.every((id) => family.parentIds.includes(id)))) &&
      clear(
        { x: first.x + width + 8, y: first.y + height / 2 },
        { x: second.x - 8, y: second.y + height / 2 },
        cards,
      )
        ? { x: (first.x + width + second.x) / 2, y: first.y + height / 2 }
        : null;
    const stems = joint
      ? [
          {
            ...joint,
            parentIds: family.parentIds,
            route: simplify([joint, ...route({ x: joint.x, y: joint.y + 8 }, junction)]),
          },
        ]
      : parents.map((parent) => {
          const start = { x: parent.x + width / 2, y: parent.y + height };
          const points = [start, ...route({ x: start.x, y: start.y + 8 }, junction)];
          return { ...start, parentIds: [parent.node.id], route: simplify(points) };
        });
    const drops = family.drops.map((drop) => {
      const card = targetOf(family, drop),
        end = { x: card.x + width / 2, y: card.y };
      const points = simplify([...route(junction, { x: end.x, y: end.y - 8 }), end]);
      return { ...drop, x: end.x, top: end.y, path: pathOf(points), route: points };
    });
    if (failure) return null;
    return {
      ...family,
      stems,
      busY: junction.y,
      trunk: stems.map((stem) => pathOf(stem.route)).join(' '),
      drops,
    };
  };
  // Prefer the family's own sibling-line height, then nearby heights that keep it distinct.
  const heights = (family: FamilyLine) => {
    const { bottom, top } = band(family);
    const middle = Math.round(bottom + (top - bottom) / 2);
    return [
      ...new Set(
        [0, -12, 12, -24, 24]
          .map((offset) => family.busY + offset)
          .concat([middle, middle - 12, middle + 12]),
      ),
    ].filter((y) => y >= bottom + 12 && y <= top - 12);
  };
  const familyMoved = base.families.map((family) =>
    touched(
      [
        ...family.parentIds.map((id) => `p:${id}`),
        ...family.drops.map((drop) => targetKey(family, drop)),
      ],
      [family.trunk, ...family.drops.map((drop) => drop.path)],
    ),
  );
  const placed: { family: FamilyLine; segments: Segment[] }[] = [];
  for (const [index, family] of base.families.entries()) {
    const drawn = familyMoved[index]
      ? firstOf(heights(family), (y) => routeFamily(family, y))
      : keep(family);
    if (!drawn) return unclear;
    placed.push({ family: drawn, segments: familySegments(drawn) });
  }
  const connectionOf = (link: PartnerLink | CoParentLink): Connection =>
    'ids' in link
      ? { ids: link.ids, segments: pathSegments(link.path) }
      : { ids: [link.fromId, link.toId], segments: pathSegments(link.path) };
  const connections = () => [...finalPartners, ...finalCoParents].map(connectionOf);
  const familyClear = (index: number, segments: Segment[], links: readonly Connection[]) => {
    const { parentIds, childIds } = base.families[index]!;
    return (
      !placed.some((other, j) => j !== index && familiesClash(segments, other.segments)) &&
      !links.some(
        (link) =>
          !link.ids.some((id) => parentIds.includes(id) || childIds.includes(id)) &&
          link.segments.some((x) => segments.some((y) => intersects(x, y))),
      )
    );
  };
  for (const [index, family] of base.families.entries()) {
    if (!familyMoved[index]) continue;
    const links = connections();
    if (familyClear(index, placed[index]!.segments, links)) continue;
    const alternative = firstOf(heights(family), (y) => {
      const candidate = routeFamily(family, y);
      const segments = candidate ? familySegments(candidate) : [];
      return candidate && familyClear(index, segments, links)
        ? { family: candidate, segments }
        : null;
    });
    if (!alternative) return unclear;
    placed[index] = alternative;
  }
  // A moved marriage or co-parent link may also take a higher (or lower) channel.
  for (const [index, link] of base.partners.entries()) {
    if (!partnerMoved[index]) continue;
    const others = connections().filter((_, i) => i !== index);
    if (!connectionClashes(connectionOf(finalPartners[index]!), others, placed)) continue;
    const fixed = firstOf(lifts, (lift) => {
      const line = partnerLine(link, lift);
      return line && !connectionClashes(connectionOf(line), others, placed) ? line : null;
    });
    if (!fixed) return unclear;
    finalPartners[index] = fixed;
  }
  for (const [index, link] of base.coParents.entries()) {
    if (!coParentMoved[index]) continue;
    const self = finalPartners.length + index;
    const others = connections().filter((_, i) => i !== self);
    if (!connectionClashes(connectionOf(finalCoParents[index]!), others, placed)) continue;
    const fixed = firstOf(lifts, (lift) => {
      const line = coParentLine(link, lift);
      return line && !connectionClashes(connectionOf(line), others, placed) ? line : null;
    });
    if (!fixed) return unclear;
    finalCoParents[index] = fixed;
  }
  return {
    layout: {
      ...base,
      customized: true,
      people,
      references,
      partners: finalPartners,
      coParents: finalCoParents,
      families: placed.map((entry) => entry.family),
      width: Math.max(640, ...cards.map((r) => r.x + r.width + 40)),
      height: Math.max(240, ...cards.map((r) => r.y + r.height + 40)),
    },
  };
}
