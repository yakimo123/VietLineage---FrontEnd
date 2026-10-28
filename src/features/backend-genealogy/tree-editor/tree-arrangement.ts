import { CARD_HEIGHT, CARD_WIDTH, type FamilyLayout } from '../family-layout';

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

/** Unrelated branches must never appear to join after a presentation move. */
function ambiguousFamilyRoutes(
  families: FamilyLayout['families'],
  partners: FamilyLayout['partners'],
  coParents: FamilyLayout['coParents'],
) {
  type Segment = { a: Point; b: Point; parents: number[]; target?: string };
  const edges = families.map((family) => {
    const segments: Segment[] = [];
    const add = (points: Point[] | undefined, parents: number[], target?: string) => {
      if (!points) return;
      for (let index = 1; index < points.length; index++)
        if (points[index - 1]!.x !== points[index]!.x || points[index - 1]!.y !== points[index]!.y)
          segments.push({ a: points[index - 1]!, b: points[index]!, parents, target });
    };
    family.stems.forEach((stem) => add(stem.route, stem.parentIds));
    family.drops.forEach((drop) =>
      add(
        drop.route,
        [],
        drop.reference ? `r:${family.id.split(':')[0]}:${drop.childId}` : `p:${drop.childId}`,
      ),
    );
    return segments;
  });
  const between = (n: number, a: number, b: number) =>
    n >= Math.min(a, b) - 1 && n <= Math.max(a, b) + 1;
  const intersects = (p: Segment, q: Segment) => {
    const pv = p.a.x === p.b.x,
      qv = q.a.x === q.b.x;
    if (pv && qv)
      return (
        Math.abs(p.a.x - q.a.x) < 3 &&
        Math.min(Math.max(p.a.y, p.b.y), Math.max(q.a.y, q.b.y)) >=
          Math.max(Math.min(p.a.y, p.b.y), Math.min(q.a.y, q.b.y)) - 1
      );
    if (!pv && !qv)
      return (
        Math.abs(p.a.y - q.a.y) < 3 &&
        Math.min(Math.max(p.a.x, p.b.x), Math.max(q.a.x, q.b.x)) >=
          Math.max(Math.min(p.a.x, p.b.x), Math.min(q.a.x, q.b.x)) - 1
      );
    const vertical = pv ? p : q,
      horizontal = pv ? q : p;
    return (
      between(vertical.a.x, horizontal.a.x, horizontal.b.x) &&
      between(horizontal.a.y, vertical.a.y, vertical.b.y)
    );
  };
  for (let left = 0; left < edges.length; left++)
    for (let right = left + 1; right < edges.length; right++)
      for (const a of edges[left]!)
        for (const b of edges[right]!) {
          const sharedSingleParent =
            a.parents.length === 1 && b.parents.length === 1 && a.parents[0] === b.parents[0];
          const sharedTarget = !!a.target && a.target === b.target;
          if (!sharedSingleParent && !sharedTarget && intersects(a, b)) return true;
        }
  const pathSegments = (path: string): Segment[] => {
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
  };
  const connections = [
    ...partners.map((link) => ({
      ids: [link.fromId, link.toId],
      segments: pathSegments(link.path),
    })),
    ...coParents.map((link) => ({ ids: link.ids, segments: pathSegments(link.path) })),
  ];
  for (let left = 0; left < connections.length; left++) {
    const a = connections[left]!;
    for (let right = left + 1; right < connections.length; right++) {
      const b = connections[right]!;
      if (
        !a.ids.some((id) => b.ids.includes(id)) &&
        a.segments.some((x) => b.segments.some((y) => intersects(x, y)))
      )
        return true;
    }
    for (let index = 0; index < families.length; index++) {
      const family = families[index]!;
      if (a.ids.some((id) => family.parentIds.includes(id) || family.childIds.includes(id)))
        continue;
      if (a.segments.some((x) => edges[index]!.some((y) => intersects(x, y)))) return true;
    }
  }
  return false;
}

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

/** Local presentation only: never changes graph nodes/edges, order assertions or BE data. */
export function arrangeFamilyLayout(
  base: FamilyLayout,
  positions: Placements,
): { layout: FamilyLayout; problem?: string } {
  if (!Object.keys(positions).length) return { layout: base };
  const cards = layoutCards(base).map((card) => {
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
  const byKey = new Map(cards.map((card) => [card.key, card]));
  for (let i = 0; i < cards.length; i++)
    for (let j = i + 1; j < cards.length; j++)
      if (overlaps(cards[i]!, cards[j]!))
        return { layout: base, problem: 'Các thẻ đang quá sát nhau. Hãy chọn vị trí thoáng hơn.' };
  const width = base.cardWidth ?? CARD_WIDTH,
    height = base.cardHeight ?? CARD_HEIGHT;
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
  const targetOf = (
    family: FamilyLayout['families'][number],
    drop: FamilyLayout['families'][number]['drops'][number],
  ) => {
    if (!drop.reference) return at.get(drop.childId)!;
    return references.find((ref) => ref.key === `${family.id.split(':')[0]}:${drop.childId}`)!;
  };
  for (const family of base.families) {
    const bottom = Math.max(...family.parentIds.map((id) => at.get(id)!.y + height));
    if (family.drops.some((drop) => targetOf(family, drop).y < bottom + 32))
      return {
        layout: base,
        problem: 'Giữ cha mẹ phía trên con và chừa khoảng trống cho đường nối.',
      };
  }
  let failure = false;
  const route = (a: Point, b: Point, preferredY?: number) => {
    const points = routeBetween(a, b, cards, preferredY);
    if (!points) failure = true;
    return points ?? [a, b];
  };
  const partners = base.partners.map((link) => {
    const a = at.get(link.fromId)!,
      b = at.get(link.toId)!;
    const [left, right] = a.x <= b.x ? [a, b] : [b, a];
    const start = { x: left.x + width, y: left.y + height / 2 },
      end = { x: right.x, y: right.y + height / 2 };
    if (
      a.y === b.y &&
      right.x > left.x + width &&
      clear({ x: start.x + 8, y: start.y }, { x: end.x - 8, y: end.y }, cards)
    ) {
      return {
        ...link,
        path: `M ${start.x} ${start.y - 2} H ${end.x} M ${start.x} ${start.y + 2} H ${end.x}`,
        heart: { x: (start.x + end.x) / 2, y: start.y },
      };
    }
    const p = { x: a.x + width / 2, y: a.y },
      q = { x: b.x + width / 2, y: b.y };
    const line = route({ x: p.x, y: p.y - 8 }, { x: q.x, y: q.y - 8 }, Math.min(p.y, q.y) - 24);
    return { ...link, path: pathOf([p, ...line, q]), heart: undefined };
  });
  const coParents = base.coParents.map((link) => {
    const a = at.get(link.ids[0])!,
      b = at.get(link.ids[1])!;
    const [left, right] = a.x <= b.x ? [a, b] : [b, a];
    const middleY = left.y + height / 2;
    if (
      left.y === right.y &&
      right.x > left.x + width &&
      clear({ x: left.x + width + 8, y: middleY }, { x: right.x - 8, y: middleY }, cards)
    ) {
      return {
        ...link,
        path: pathOf([
          { x: left.x + width, y: middleY },
          { x: right.x, y: middleY },
        ]),
        ring: { x: (left.x + width + right.x) / 2, y: middleY },
      };
    }
    const p = { x: a.x + width / 2, y: a.y + height },
      q = { x: b.x + width / 2, y: b.y + height };
    const line = route({ x: p.x, y: p.y + 8 }, { x: q.x, y: q.y + 8 }, Math.max(p.y, q.y) + 24);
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
  });
  const families = base.families.map((family, familyIndex) => {
    const parents = family.parentIds.map((id) => at.get(id)!);
    const targets = family.drops.map((drop) => targetOf(family, drop));
    const bottom = Math.max(...parents.map((p) => p.y + height));
    const top = Math.min(...targets.map((p) => p.y));
    const average = parents.reduce((sum, p) => sum + p.x + width / 2, 0) / parents.length;
    let junction: Point = {
      x: average,
      y: bottom + (top - bottom) / 2 + ((familyIndex % 3) - 1) * 4,
    };
    if (cards.some((r) => inside(junction, r, 8))) {
      const candidates = cards
        .flatMap((r) => [
          { x: r.x - 10, y: junction.y },
          { x: r.x + r.width + 10, y: junction.y },
        ])
        .sort((a, b) => Math.abs(a.x - average) - Math.abs(b.x - average));
      const free = candidates.find((point) => !cards.some((r) => inside(point, r, 8)));
      if (free) junction = free;
      else failure = true;
    }
    const orderedParents = [...parents].sort((a, b) => a.x - b.x);
    const first = orderedParents[0]!,
      second = orderedParents[1];
    const joint =
      parents.length === 2 &&
      second &&
      first.y === second.y &&
      (partners.some(
        (link) =>
          link.heart &&
          family.parentIds.includes(link.fromId) &&
          family.parentIds.includes(link.toId),
      ) ||
        coParents.some((link) => link.ids.every((id) => family.parentIds.includes(id)))) &&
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
            route: simplify([
              joint,
              ...route({ x: joint.x, y: joint.y + 8 }, junction, junction.y),
            ]),
          },
        ]
      : parents.map((parent) => {
          const start = { x: parent.x + width / 2, y: parent.y + height };
          const points = [start, ...route({ x: start.x, y: start.y + 8 }, junction, junction.y)];
          return { ...start, parentIds: [parent.node.id], route: simplify(points) };
        });
    const drops = family.drops.map((drop, index) => {
      const card = targets[index]!,
        end = { x: card.x + width / 2, y: card.y };
      const points = simplify([...route(junction, { x: end.x, y: end.y - 8 }, junction.y), end]);
      return { ...drop, x: end.x, top: end.y, path: pathOf(points), route: points };
    });
    return {
      ...family,
      stems,
      busY: junction.y,
      trunk: stems.map((stem) => pathOf(stem.route)).join(' '),
      drops,
    };
  });
  if (failure || ambiguousFamilyRoutes(families, partners, coParents))
    return {
      layout: base,
      problem:
        'Vị trí này chưa có đường nối rõ ràng. Hãy chừa thêm khoảng trống hoặc sắp xếp lại tự động.',
    };
  return {
    layout: {
      ...base,
      customized: true,
      people,
      references,
      partners,
      coParents,
      families,
      width: Math.max(640, ...cards.map((r) => r.x + r.width + 40)),
      height: Math.max(240, ...cards.map((r) => r.y + r.height + 40)),
    },
  };
}
