import type { BackendGraph } from '@/features/backend-workspace/model';
import { pathOf, scaledPath, scaleFamilyLayout } from './tree-editor/tree-arrangement';
import {
  CARD_HEIGHT,
  CARD_WIDTH,
  PARTNER_GAP,
  type FamilyLayout,
  type PlacedPerson,
} from './family-layout';

/** One move along the line: up to a recorded parent, or across to the partner one married. */
export type BloodlineStep =
  | { kind: 'parent'; childId: number; parentId: number }
  | { kind: 'partner'; fromId: number; toId: number };

/** `ids` starts with the chosen person and ends with the highest ancestor reached. */
export type Bloodline = { ids: number[]; steps: BloodlineStep[] };

export type BloodlineNumbering = {
  /** “Đời thứ” per person, from the whole tree. */
  of: ReadonlyMap<number, number>;
  /** People numbered through a partner rather than by descent. */
  joined: ReadonlySet<number>;
  founderId: number | null;
};

const none: Bloodline = { ids: [], steps: [] };
const roleRank = (role: string | null | undefined) =>
  role === 'FATHER' ? 0 : role === 'MOTHER' ? 1 : 2;

/**
 * Dòng trực hệ: the line from one person up to the founder, the way a gia phả traces it.
 * It climbs recorded parents (biological before adoptive, the parent by descent before one who
 * married in, the father before the mother on a tie); someone who married into the family first
 * crosses to their partner. Only people carrying a “Đời” number are followed, so an in-law's
 * own relatives are never entered. When the founder is not drawn (a narrowed view), the line
 * stops at the highest-generation ancestor that is.
 */
export function bloodlineToFounder(
  graph: Pick<BackendGraph, 'nodes' | 'edges'>,
  numbering: BloodlineNumbering,
  fromId: number,
): Bloodline {
  const { of, joined, founderId } = numbering;
  const present = new Set(graph.nodes.map((node) => node.id));
  const numbered = (id: number) => present.has(id) && of.has(id);
  if (!numbered(fromId)) return none;

  const parents = new Map<number, { id: number; rank: number }[]>();
  const partners = new Map<number, number[]>();
  for (const edge of graph.edges) {
    const a = edge.fromMemberId,
      b = edge.toMemberId;
    if (a === b || !numbered(a) || !numbered(b)) continue;
    if (edge.type === 'PARENT_CHILD') {
      // Only upwards: a parent always carries a smaller number than the child.
      if (of.get(a)! >= of.get(b)!) continue;
      const rank =
        ((edge.kind ?? 'BIOLOGICAL') === 'BIOLOGICAL' ? 0 : 10) +
        (joined.has(a) ? 5 : 0) +
        roleRank(edge.role);
      parents.set(b, [...(parents.get(b) ?? []), { id: a, rank }]);
    } else if (edge.type === 'SPOUSE' || edge.type === 'PARTNER') {
      if (of.get(a) !== of.get(b)) continue;
      partners.set(a, [...(partners.get(a) ?? []), b]);
      partners.set(b, [...(partners.get(b) ?? []), a]);
    }
  }
  parents.forEach((list) => list.sort((x, y) => x.rank - y.rank || x.id - y.id));
  partners.forEach((list) =>
    list.sort((x, y) => Number(joined.has(x)) - Number(joined.has(y)) || x - y),
  );

  // Breadth first, so the line takes the fewest steps; the ordering above settles ties.
  const previous = new Map<number, BloodlineStep | null>([[fromId, null]]);
  const queue = [fromId];
  const higher = (a: number, b: number) =>
    of.get(a)! < of.get(b)! || (of.get(a) === of.get(b) && joined.has(b) && !joined.has(a));
  let top = fromId;
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const id = queue[cursor]!;
    if (id === founderId) {
      top = id;
      break;
    }
    if (higher(id, top)) top = id;
    for (const parent of parents.get(id) ?? [])
      if (!previous.has(parent.id)) {
        previous.set(parent.id, { kind: 'parent', childId: id, parentId: parent.id });
        queue.push(parent.id);
      }
    for (const partner of partners.get(id) ?? [])
      if (!previous.has(partner)) {
        previous.set(partner, { kind: 'partner', fromId: id, toId: partner });
        queue.push(partner);
      }
  }
  if (top === fromId) return none;

  const steps: BloodlineStep[] = [];
  for (let id = top; id !== fromId;) {
    const step = previous.get(id)!;
    steps.push(step);
    id = step.kind === 'parent' ? step.childId : step.fromId;
  }
  steps.reverse();
  return {
    ids: [fromId, ...steps.map((step) => (step.kind === 'parent' ? step.parentId : step.toId))],
    steps,
  };
}

export type BloodlineInk = {
  /** One path from the chosen person up to the top ancestor, over the drawn connectors. */
  d: string;
  /** Cards on the line after the chosen person, in the order the ink reaches them. */
  order: Map<number, number>;
  /** Reference cards the line passes through (a person drawn in full elsewhere). */
  references: Set<string>;
  /** Moves drawn, which paces the ink. */
  steps: number;
};

type Point = { x: number; y: number };
const middle = (person: PlacedPerson): Point => ({
  x: person.x + CARD_WIDTH / 2,
  y: person.y + CARD_HEIGHT / 2,
});

/**
 * The ink for a bloodline on this drawing: up each child's drop to the sibling line, along it to
 * the parents' stem, up to the heart (or the parent's card) and into the parent; across the
 * marriage line for someone who married in. Card interiors hide the parts that pass under them.
 * A step that is not drawn in this view breaks the ink instead of guessing a line.
 */
export function bloodlineInk(layout: FamilyLayout, line: Bloodline): BloodlineInk | null {
  if (!line.steps.length) return null;
  const scale = layout.fontScale ?? 1;
  if (Math.abs(scale - 1) > 0.00001) {
    const normalized = scaleFamilyLayout(layout, 1 / scale);
    normalized.fontScale = 1;
    const ink = bloodlineInk(normalized, line);
    return ink ? { ...ink, d: scaledPath(ink.d, scale) } : null;
  }
  if (layout.customized) {
    const paths: string[] = [];
    const order = new Map<number, number>();
    const references = new Set<string>();
    for (const step of line.steps) {
      if (step.kind === 'partner') {
        const link = layout.partners.find(
          (item) =>
            (item.fromId === step.fromId && item.toId === step.toId) ||
            (item.toId === step.fromId && item.fromId === step.toId),
        );
        if (link) {
          paths.push(link.path);
          order.set(step.toId, order.size + 1);
        }
      } else {
        const family = layout.families.find(
          (item) => item.childIds.includes(step.childId) && item.parentIds.includes(step.parentId),
        );
        const drop = family?.drops.find((item) => item.childId === step.childId);
        const stem = family?.stems.find((item) => item.parentIds.includes(step.parentId));
        if (!drop?.route || !stem?.route) continue;
        paths.push(pathOf([...drop.route].reverse().concat([...stem.route].reverse())));
        if (drop.reference) {
          const key = `${family!.id.split(':')[0]}:${step.childId}`;
          if (layout.references.some((ref) => ref.key === key)) references.add(key);
        }
        order.set(step.parentId, order.size + 1);
      }
    }
    return paths.length ? { d: paths.join(' '), order, references, steps: paths.length } : null;
  }
  const at = new Map(layout.people.map((person) => [person.node.id, person]));
  const segments: Point[][] = [];
  let current: Point[] | null = null;
  const moveTo = (point: Point) => {
    current = [point];
    segments.push(current);
  };
  const lineTo = (point: Point) => {
    const last = current?.[current.length - 1];
    if (!current || !last) moveTo(point);
    else if (last.x !== point.x || last.y !== point.y) current.push(point);
  };
  const order = new Map<number, number>();
  const references = new Set<string>();
  let drawn = 0;
  for (const step of line.steps) {
    if (step.kind === 'parent') {
      const family = layout.families.find(
        (item) => item.childIds.includes(step.childId) && item.parentIds.includes(step.parentId),
      );
      const drop = family?.drops.find((item) => item.childId === step.childId);
      const parent = at.get(step.parentId);
      if (!family || !drop || !parent) {
        current = null;
        continue;
      }
      const stem = family.stems.find((item) => item.parentIds.includes(step.parentId)) ??
        family.stems[0] ?? { x: drop.x, y: family.busY };
      if (drop.reference) {
        // The child's full card is elsewhere; the line continues from the reference card.
        moveTo({ x: drop.x, y: drop.top });
        const reference = layout.references.find(
          (item) =>
            item.node.id === step.childId &&
            item.y === drop.top &&
            Math.abs(item.x + CARD_WIDTH / 2 - drop.x) < 0.5,
        );
        if (reference) references.add(reference.key);
      } else lineTo({ x: drop.x, y: drop.top + CARD_HEIGHT / 2 });
      lineTo({ x: drop.x, y: family.busY });
      lineTo({ x: stem.x, y: family.busY });
      lineTo({ x: stem.x, y: stem.y });
      lineTo(middle(parent));
      order.set(step.parentId, ++drawn);
    } else {
      const from = at.get(step.fromId),
        to = at.get(step.toId);
      if (!from || !to) {
        current = null;
        continue;
      }
      const a = middle(from),
        b = middle(to);
      lineTo(a);
      if (from.y === to.y && Math.abs(Math.abs(from.x - to.x) - CARD_WIDTH - PARTNER_GAP) < 0.5)
        lineTo(b);
      else {
        // Partners apart on the drawing are joined by the arc above their cards.
        const top = Math.min(from.y, to.y) - 22;
        lineTo({ x: a.x, y: top });
        lineTo({ x: b.x, y: top });
        lineTo(b);
      }
      order.set(step.toId, ++drawn);
    }
  }
  const usable = segments.filter((segment) => segment.length > 1);
  if (!usable.length) return null;
  return {
    d: usable
      .map((segment) =>
        segment.map((point, index) => `${index ? 'L' : 'M'} ${point.x} ${point.y}`).join(' '),
      )
      .join(' '),
    order,
    references,
    steps: drawn,
  };
}
