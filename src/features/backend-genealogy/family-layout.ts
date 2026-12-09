import type { BackendEdge, BackendGraph, BackendNode } from '@/features/backend-workspace/model';

/**
 * Household layout for the server family graph, drawn like the Stitch tree.
 *
 * - Partners sit side by side joined by a heart; a parent who had a child with someone they are
 *   not recorded as married to stands beside that co-parent without a heart. Several marriages
 *   stay several unions, the earlier marriage on the left; nothing is flattened into one spouse.
 * - Every child hangs from the exact parents recorded on its PARENT_CHILD edges, and each union's
 *   children are centred under that union, so the stem meets the middle of the sibling line.
 * - A person is drawn once. When they also belong to a second family (a wife's own parents, for
 *   example), that family shows a reference card in their place instead of a line across the
 *   tree. The household stays with the larger family line (the husband's on a tie); the other
 *   family gets the reference, and the family member stands left of their spouse.
 * - Siblings follow the recorded birth order (sibling-order assertions), then birth date, and are
 *   spaced evenly. Subtrees are packed generation by generation (cards and the sibling lines
 *   between rows), so neighbouring branches come as close as they can without touching.
 *
 * Positions are visual only — they are not authoritative generation numbers.
 */
export const CARD_WIDTH = 204;
export const CARD_HEIGHT = 104;
export const PARTNER_GAP = 36;
export const SIBLING_GAP = 40;
/** Between the children of two different unions of one household. */
export const UNION_GAP = 72;
export const ROOT_GAP = 120;
export const ROW_GAP = 92;
export const PADDING = 40;
/** Two unions of one household whose sibling lines would overlap get separate heights. */
const BUS_STEP = 12;
/** Clearance between the sibling lines of neighbouring families on the same level. */
const LINE_GAP = 28;
const STEP = CARD_WIDTH + PARTNER_GAP;

export type SiblingOrder = { parentId: number; olderMemberId: number; youngerMemberId: number };
export type PlacedPerson = {
  node: BackendNode;
  x: number;
  y: number;
  depth: number;
  householdLead?: boolean;
};
/** A second place for someone drawn elsewhere (e.g. a married daughter in her parents' family). */
export type PlacedReference = {
  key: string;
  node: BackendNode;
  x: number;
  y: number;
  depth?: number;
  /** The person whose household holds the full card, to say where to look. */
  via: BackendNode | null;
  /** How `via` relates to this person: their spouse, the other parent of a child, a parent. */
  relation: 'spouse' | 'coparent' | 'parent' | 'other';
};
export type PartnerLink = {
  id: number;
  fromId: number;
  toId: number;
  path: string;
  /** Heart position; absent when the partners are not side by side. */
  heart?: { x: number; y: number };
  ended: boolean;
};
/** Two parents of a shared child who are not recorded as married. */
export type CoParentLink = { ids: [number, number]; path: string; ring: { x: number; y: number } };
export type FamilyDrop = {
  childId: number;
  path: string;
  adoptive: boolean;
  reference: boolean;
  /** Centre of the child's card (or reference card) and the top of its row. */
  x: number;
  top: number;
  /** Custom layout: the exact routed polyline, from family junction to this card. */
  route?: { x: number; y: number }[];
};
export type FamilyLine = {
  id: string;
  parentIds: number[];
  childIds: number[];
  /** Stem(s) from the parents and the sibling line. */
  trunk: string;
  drops: FamilyDrop[];
  /** Height of the sibling line. */
  busY: number;
  /** Where each stem leaves the parents: under the heart (both parents) or under one card. */
  stems: { x: number; y: number; parentIds: number[]; route?: { x: number; y: number }[] }[];
};
export type FamilyLayout = {
  /** Presentation dimensions only. The default renderer uses the constants above. */
  cardWidth?: number;
  cardHeight?: number;
  fontScale?: number;
  customized?: boolean;
  people: PlacedPerson[];
  references: PlacedReference[];
  partners: PartnerLink[];
  coParents: CoParentLink[];
  families: FamilyLine[];
  width: number;
  height: number;
  /** Rows on this drawing (longest recorded parent→child chain), not a numbered “Đời”. */
  generations: number;
  /** Guardianship, sibling and other assertions are listed in profiles, not drawn. */
  otherRelations: number;
};

const endedStates = new Set(['DIVORCED', 'SEPARATED', 'ANNULLED', 'ENDED']);
const isPartnership = (edge: BackendEdge) => edge.type === 'SPOUSE' || edge.type === 'PARTNER';

function birthKey(node: BackendNode | undefined) {
  if (!node) return Number.MAX_SAFE_INTEGER;
  const exact = node.earliestBirth && node.earliestBirth === node.latestBirth;
  if (exact) return Date.parse(`${node.earliestBirth}T00:00:00Z`) / 86_400_000;
  const year = node.birthYear ?? Number(node.earliestBirth?.slice(0, 4) ?? NaN);
  // Year-only births sort mid-year so a known exact date in the same year stays comparable.
  return Number.isFinite(year) ? Date.UTC(year, 6, 1) / 86_400_000 : Number.MAX_SAFE_INTEGER;
}

/**
 * Leftmost and rightmost x of a subtree on each level: even levels are rows of cards, odd levels
 * the band between two rows where the sibling lines run. Empty levels hold ±Infinity.
 */
type Contour = { left: number[]; right: number[] };
const emptyContour = (): Contour => ({ left: [], right: [] });
function mergeContour(into: Contour, from: Contour, dx: number, levelOffset = 0) {
  from.left.forEach((value, level) => {
    const target = level + levelOffset;
    while (into.left.length <= target) {
      into.left.push(Number.POSITIVE_INFINITY);
      into.right.push(Number.NEGATIVE_INFINITY);
    }
    if (!Number.isFinite(value)) return;
    into.left[target] = Math.min(into.left[target]!, value + dx);
    into.right[target] = Math.max(into.right[target]!, from.right[level]! + dx);
  });
}
/** How far right `b` must start (relative to `a`) so that no level of the two touches. */
function separation(a: Contour, b: Contour, rowGap: number) {
  let shift = Number.NEGATIVE_INFINITY;
  const levels = Math.min(a.left.length, b.left.length);
  for (let level = 0; level < levels; level++) {
    if (!Number.isFinite(a.right[level]!) || !Number.isFinite(b.left[level]!)) continue;
    const gap = level % 2 === 0 ? rowGap : LINE_GAP;
    shift = Math.max(shift, a.right[level]! + gap - b.left[level]!);
  }
  return shift;
}

type Link = { other: number; married: boolean; ended: boolean; edgeId: number; since: number };
type Household = {
  key: number;
  members: number[];
  parent?: Household;
  /** The member hung from the parent household, and the parent they hang from. */
  anchor?: number;
  via?: number;
  items: Item[];
  depth: number;
};
type Item = {
  /** Household hung here through `personId`, or a reference card for someone drawn elsewhere. */
  household?: Household;
  personId: number;
  parents: number[];
  adoptive: boolean;
};
type Group = { items: Item[]; start: number; positions: number[] };
type Box = { contour: Contour; groups: Group[] };

/**
 * Width of the drawing itself, with the same margin on both sides. A layout's `width` keeps a
 * 640px floor and leaves that spare room on the right, so a small tree looks pushed to the left.
 */
export function drawingWidth(layout: Pick<FamilyLayout, 'people' | 'references'>): number {
  const right = Math.max(
    PADDING + CARD_WIDTH,
    ...layout.people.map((person) => person.x + CARD_WIDTH),
    ...layout.references.map((ref) => ref.x + CARD_WIDTH),
  );
  return right + PADDING;
}

export function layoutFamily(
  graph: Pick<BackendGraph, 'nodes' | 'edges'>,
  siblingOrders: readonly SiblingOrder[] = [],
): FamilyLayout {
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  const valid = (edge: BackendEdge) =>
    edge.fromMemberId !== edge.toMemberId &&
    byId.has(edge.fromMemberId) &&
    byId.has(edge.toMemberId);
  const partnerEdges = graph.edges.filter((edge) => isPartnership(edge) && valid(edge));
  const parentEdges = graph.edges.filter((edge) => edge.type === 'PARENT_CHILD' && valid(edge));
  const parentsOf = new Map<number, BackendEdge[]>();
  const childEdgesOf = new Map<number, BackendEdge[]>();
  for (const edge of parentEdges) {
    parentsOf.set(edge.toMemberId, [...(parentsOf.get(edge.toMemberId) ?? []), edge]);
    childEdgesOf.set(edge.fromMemberId, [...(childEdgesOf.get(edge.fromMemberId) ?? []), edge]);
  }
  const hasParents = (id: number) => parentsOf.has(id);

  // 1. Households: recorded partners, plus a lone co-parent standing beside the other parent.
  const root = new Map(graph.nodes.map((node) => [node.id, node.id]));
  const size = new Map(graph.nodes.map((node) => [node.id, 1]));
  const find = (id: number): number => {
    let current = id;
    while (root.get(current) !== current) current = root.get(current)!;
    return current;
  };
  const union = (a: number, b: number) => {
    const x = find(a),
      y = find(b);
    if (x === y) return;
    const [keep, drop] = x < y ? [x, y] : [y, x];
    root.set(drop, keep);
    size.set(keep, size.get(keep)! + size.get(drop)!);
  };
  const links = new Map<number, Link[]>();
  const addLink = (a: number, b: number, link: Omit<Link, 'other'>) => {
    links.set(a, [...(links.get(a) ?? []), { other: b, ...link }]);
    links.set(b, [...(links.get(b) ?? []), { other: a, ...link }]);
  };
  for (const edge of partnerEdges) {
    union(edge.fromMemberId, edge.toMemberId);
    const since = edge.validFrom?.earliest ? Date.parse(edge.validFrom.earliest) : NaN;
    addLink(edge.fromMemberId, edge.toMemberId, {
      married: true,
      ended: endedStates.has(edge.partnershipState ?? ''),
      edgeId: edge.id,
      since: Number.isFinite(since) ? since : Number.POSITIVE_INFINITY,
    });
  }
  for (const child of [...parentsOf.keys()].sort((a, b) => a - b)) {
    const parents = [...new Set(parentsOf.get(child)!.map((edge) => edge.fromMemberId))];
    if (parents.length !== 2) continue;
    const [a, b] = parents as [number, number];
    if (find(a) === find(b)) continue;
    const lone = (id: number) => size.get(find(id)) === 1;
    if (!lone(a) && !lone(b)) continue;
    union(a, b);
    addLink(a, b, {
      married: false,
      ended: false,
      edgeId: Number.MAX_SAFE_INTEGER,
      since: Number.POSITIVE_INFINITY,
    });
  }
  const memberGroups = new Map<number, number[]>();
  for (const node of graph.nodes) {
    const key = find(node.id);
    memberGroups.set(key, [...(memberGroups.get(key) ?? []), node.id]);
  }

  // 2. Order a household left→right: the blood member first and the spouse on the right; with
  //    several marriages the earlier one on the left; a co-parent on the free side.
  const rank = (id: number) => {
    const node = byId.get(id);
    return [hasParents(id) ? 0 : 1, node?.gender === 'MALE' ? 0 : 1, birthKey(node), id];
  };
  const compare = (a: number, b: number) => {
    const x = rank(a),
      y = rank(b);
    for (let index = 0; index < x.length; index++)
      if (x[index] !== y[index]) return x[index]! - y[index]!;
    return 0;
  };
  const linksIn = (id: number, ids: Set<number>) =>
    (links.get(id) ?? []).filter((link) => ids.has(link.other));
  const chronological = (a: Link, b: Link) =>
    Number(a.married) === Number(b.married)
      ? a.since - b.since || a.edgeId - b.edgeId || a.other - b.other
      : Number(b.married) - Number(a.married);
  function orderHousehold(ids: number[]): number[] {
    if (ids.length === 1) return ids;
    if (ids.length === 2) return [...ids].sort(compare);
    const set = new Set(ids);
    const degree = (id: number) => new Set(linksIn(id, set).map((link) => link.other)).size;
    const hub = [...ids].sort((a, b) => degree(b) - degree(a) || compare(a, b))[0]!;
    const around = [...new Map(linksIn(hub, set).map((link) => [link.other, link])).values()].sort(
      chronological,
    );
    const marriages = around.filter((link) => link.married).map((link) => link.other);
    const others = around.filter((link) => !link.married).map((link) => link.other);
    const left: number[] = [],
      right: number[] = [];
    if (marriages.length <= 1) {
      right.push(...marriages);
      others.forEach((id, index) => (index % 2 === 0 ? left : right).push(id));
    } else {
      marriages.forEach((id, index) => (index % 2 === 0 ? left : right).push(id));
      others.forEach((id, index) => ((marriages.length + index) % 2 === 0 ? left : right).push(id));
    }
    const placed = new Set([hub, ...around.map((link) => link.other)]);
    // People further along a chain of marriages follow the partner they are linked to.
    const extend = (side: number[]) => {
      let frontier = [...side];
      while (frontier.length) {
        const next: number[] = [];
        for (const id of frontier)
          for (const link of linksIn(id, set).sort(chronological))
            if (!placed.has(link.other)) {
              placed.add(link.other);
              side.push(link.other);
              next.push(link.other);
            }
        frontier = next;
      }
    };
    extend(right);
    extend(left);
    const rest = ids.filter((id) => !placed.has(id)).sort(compare);
    return [...left.reverse(), hub, ...right, ...rest];
  }
  const households = new Map<number, Household>();
  const householdOf = new Map<number, Household>();
  for (const [key, ids] of memberGroups) {
    const household: Household = { key, members: orderHousehold(ids), items: [], depth: 0 };
    households.set(key, household);
    ids.forEach((id) => householdOf.set(id, household));
  }
  const householdList = [...households.values()].sort((a, b) => a.key - b.key);

  // 3. Hang each household under one parent household. When both partners have parents on the
  //    tree, the household stays with the larger family line (the clan being recorded), then
  //    with the man's family; biological parents before adoptive ones, father before mother.
  const edgeOrder = (edge: BackendEdge) =>
    (edge.kind && edge.kind !== 'BIOLOGICAL' ? 3 : 0) +
    (edge.role === 'FATHER' ? 0 : edge.role === 'MOTHER' ? 1 : 2);
  const preferredParent = (id: number, except?: Household) =>
    [...(parentsOf.get(id) ?? [])]
      .filter((edge) => !except || householdOf.get(edge.fromMemberId) !== except)
      .sort((a, b) => edgeOrder(a) - edgeOrder(b) || a.id - b.id)[0];
  const descendantCount = new Map<number, number>();
  const descendants = (id: number) => {
    const cached = descendantCount.get(id);
    if (cached !== undefined) return cached;
    const seen = new Set<number>();
    const queue = [id];
    while (queue.length)
      for (const edge of childEdgesOf.get(queue.pop()!) ?? [])
        if (!seen.has(edge.toMemberId)) {
          seen.add(edge.toMemberId);
          queue.push(edge.toMemberId);
        }
    descendantCount.set(id, seen.size);
    return seen.size;
  };
  const lineageSize = (parentId: number) => {
    let top = parentId;
    const seen = new Set([top]);
    for (let edge = preferredParent(top); edge && !seen.has(edge.fromMemberId);) {
      top = edge.fromMemberId;
      seen.add(top);
      edge = preferredParent(top);
    }
    return descendants(top);
  };
  const descends = (from: Household | undefined, target: Household) => {
    for (let cursor = from; cursor; cursor = cursor.parent) if (cursor === target) return true;
    return false;
  };
  for (const household of householdList) {
    const candidates = household.members
      .map((id) => ({ id, edge: preferredParent(id, household) }))
      .filter((candidate): candidate is { id: number; edge: BackendEdge } =>
        Boolean(candidate.edge),
      )
      .map((candidate) => ({ ...candidate, size: lineageSize(candidate.edge.fromMemberId) }))
      .sort(
        (a, b) =>
          b.size - a.size ||
          (byId.get(a.id)?.gender === 'MALE' ? 0 : 1) -
            (byId.get(b.id)?.gender === 'MALE' ? 0 : 1) ||
          household.members.indexOf(a.id) - household.members.indexOf(b.id),
      );
    for (const { id, edge } of candidates) {
      const parent = householdOf.get(edge.fromMemberId)!;
      // Never make a household its own ancestor.
      if (descends(parent, household)) continue;
      household.parent = parent;
      household.anchor = id;
      household.via = edge.fromMemberId;
      break;
    }
    // A couple stands with the family member first and the spouse on the right, also when the
    // spouse's own parents are on the tree (a daughter whose husband's family is recorded).
    const [first, second] = household.members;
    if (household.members.length === 2 && household.anchor === second)
      household.members = [second, first!];
  }

  // 4. What each household shows below it: the households hung from it, and reference cards
  //    for its children who are drawn with another family.
  const references: { household: Household; personId: number }[] = [];
  for (const household of householdList) {
    const items = new Map<number, Item>();
    for (const member of household.members)
      for (const edge of childEdgesOf.get(member) ?? []) {
        const child = edge.toMemberId;
        const own = householdOf.get(child)!;
        if (own === household) continue;
        const hung = own.parent === household && own.anchor === child;
        const item = items.get(child) ?? {
          household: hung ? own : undefined,
          personId: child,
          parents: [],
          adoptive: true,
        };
        if (!item.parents.includes(member)) item.parents.push(member);
        if (!edge.kind || edge.kind === 'BIOLOGICAL') item.adoptive = false;
        items.set(child, item);
      }
    for (const item of items.values()) {
      item.parents.sort((a, b) => household.members.indexOf(a) - household.members.indexOf(b));
      if (!item.household) references.push({ household, personId: item.personId });
    }
    household.items = [...items.values()];
  }

  // Sibling order: recorded older/younger assertions, then birth, then id.
  const younger = new Map<number, Set<number>>();
  for (const order of siblingOrders)
    if (order.olderMemberId !== order.youngerMemberId)
      younger.set(
        order.olderMemberId,
        (younger.get(order.olderMemberId) ?? new Set()).add(order.youngerMemberId),
      );
  function siblingSort(list: Item[]) {
    const ids = list.map((item) => item.personId);
    const base = [...list].sort(
      (a, b) =>
        birthKey(byId.get(a.personId)) - birthKey(byId.get(b.personId)) || a.personId - b.personId,
    );
    const inGroup = new Set(ids);
    const before = new Map<number, number>(ids.map((id) => [id, 0]));
    for (const id of ids)
      for (const next of younger.get(id) ?? [])
        if (inGroup.has(next)) before.set(next, before.get(next)! + 1);
    // Kahn's algorithm, always taking the earliest-born of the people now free.
    const result: Item[] = [];
    const remaining = [...base];
    while (remaining.length) {
      const index = remaining.findIndex((item) => before.get(item.personId) === 0);
      const [item] = remaining.splice(index === -1 ? 0 : index, 1);
      result.push(item!);
      for (const next of younger.get(item!.personId) ?? [])
        if (inGroup.has(next)) before.set(next, before.get(next)! - 1);
    }
    return result;
  }

  // 5. Measure each household's subtree as a contour, relative to its first card.
  const boxes = new Map<Household, Box>();
  const unionOrigin = (household: Household, parents: number[]) => {
    const indexes = parents.map((id) => household.members.indexOf(id));
    if (indexes.length === 2 && Math.abs(indexes[0]! - indexes[1]!) === 1)
      return Math.max(...indexes) * STEP - PARTNER_GAP / 2;
    return indexes.reduce((sum, index) => sum + index * STEP + CARD_WIDTH / 2, 0) / indexes.length;
  };
  /** Where the stem(s) of a union leave the household, relative to its first card. */
  const unionSources = (household: Household, parents: number[]) => {
    const indexes = parents.map((id) => household.members.indexOf(id));
    if (indexes.length === 2 && Math.abs(indexes[0]! - indexes[1]!) === 1)
      return [Math.max(...indexes) * STEP - PARTNER_GAP / 2];
    return indexes.map((index) => index * STEP + CARD_WIDTH / 2);
  };
  const groupKey = (item: Item) => item.parents.join('|');
  const referenceContour = (): Contour => ({ left: [0], right: [CARD_WIDTH] });
  const itemContour = (item: Item) =>
    item.household ? measure(item.household).contour : referenceContour();
  const itemAnchor = (item: Item) =>
    item.household
      ? item.household.members.indexOf(item.personId) * STEP + CARD_WIDTH / 2
      : CARD_WIDTH / 2;

  /** Siblings of one union, packed left→right, then evened out where a branch left room. */
  function packSiblings(items: Item[]) {
    const contours = items.map(itemContour);
    const count = items.length;
    const gaps = contours.map((a) => contours.map((b) => separation(a, b, SIBLING_GAP)));
    const positions: number[] = [0];
    for (let index = 1; index < count; index++) {
      let position = Number.NEGATIVE_INFINITY;
      for (let before = 0; before < index; before++)
        position = Math.max(position, positions[before]! + gaps[before]![index]!);
      positions.push(position);
    }
    for (let pass = 0; pass < 8 && count > 2; pass++)
      for (let index = 1; index < count - 1; index++) {
        let low = Number.NEGATIVE_INFINITY,
          high = Number.POSITIVE_INFINITY;
        for (let before = 0; before < index; before++)
          low = Math.max(low, positions[before]! + gaps[before]![index]!);
        for (let after = index + 1; after < count; after++)
          high = Math.min(high, positions[after]! - gaps[index]![after]!);
        const leftEdge = positions[index - 1]! + contours[index - 1]!.right[0]!;
        const rightEdge = positions[index + 1]! + contours[index + 1]!.left[0]!;
        const own = contours[index]!;
        const target = (leftEdge + rightEdge - own.left[0]! - own.right[0]!) / 2;
        positions[index] = Math.min(high, Math.max(low, target));
      }
    const contour = emptyContour();
    contours.forEach((item, index) => mergeContour(contour, item, positions[index]!));
    const drops = items.map((item, index) => positions[index]! + itemAnchor(item));
    return { positions, contour, drops };
  }

  function measure(household: Household): Box {
    const cached = boxes.get(household);
    if (cached) return cached;
    const width = household.members.length * STEP - PARTNER_GAP;
    const map = new Map<string, Item[]>();
    for (const item of household.items)
      map.set(groupKey(item), [...(map.get(groupKey(item)) ?? []), item]);
    const packed = [...map.values()]
      .map((items) => siblingSort(items))
      .sort(
        (a, b) =>
          unionOrigin(household, a[0]!.parents) - unionOrigin(household, b[0]!.parents) ||
          groupKey(a[0]!).localeCompare(groupKey(b[0]!)),
      )
      .map((items) => {
        const pack = packSiblings(items);
        const center = (pack.drops[0]! + pack.drops.at(-1)!) / 2;
        // A union with many children keeps its centring; a small one gives way.
        return {
          items,
          pack,
          ideal: unionOrigin(household, items[0]!.parents) - center,
          weight: items.length ** 2,
        };
      });
    // Unions of one household: each centred under its own heart where it fits; where two would
    // touch they move apart together (weighted least squares, order kept).
    const unionGaps = packed.map((a) =>
      packed.map((b) => separation(a.pack.contour, b.pack.contour, UNION_GAP)),
    );
    type Cluster = { first: number; last: number; offsets: number[]; start: number };
    const rigid = (first: number, last: number): Cluster => {
      const offsets = [0];
      for (let index = first + 1; index <= last; index++) {
        let offset = Number.NEGATIVE_INFINITY;
        for (let before = first; before < index; before++)
          offset = Math.max(offset, offsets[before - first]! + unionGaps[before]![index]!);
        offsets.push(Number.isFinite(offset) ? offset : 0);
      }
      let sum = 0,
        weights = 0;
      for (let index = first; index <= last; index++) {
        sum += (packed[index]!.ideal - offsets[index - first]!) * packed[index]!.weight;
        weights += packed[index]!.weight;
      }
      return { first, last, offsets, start: sum / weights };
    };
    const clusters: Cluster[] = [];
    packed.forEach((_, index) => {
      clusters.push(rigid(index, index));
      while (clusters.length > 1) {
        const current = clusters.at(-1)!,
          previous = clusters.at(-2)!;
        let needed = Number.NEGATIVE_INFINITY;
        for (let a = previous.first; a <= previous.last; a++)
          for (let b = current.first; b <= current.last; b++)
            needed = Math.max(
              needed,
              previous.offsets[a - previous.first]! +
                unionGaps[a]![b]! -
                current.offsets[b - current.first]!,
            );
        if (current.start - previous.start >= needed) break;
        clusters.splice(-2, 2, rigid(previous.first, current.last));
      }
    });
    const starts: number[] = [];
    for (const cluster of clusters)
      cluster.offsets.forEach((offset) => starts.push(cluster.start + offset));

    const contour = emptyContour();
    mergeContour(contour, { left: [0], right: [width] }, 0);
    const lines = emptyContour();
    packed.forEach((group, index) => {
      const start = starts[index]!;
      const xs = [
        ...unionSources(household, group.items[0]!.parents),
        ...group.pack.drops.map((drop) => start + drop),
      ];
      mergeContour(lines, { left: [Math.min(...xs)], right: [Math.max(...xs)] }, 0);
      mergeContour(contour, group.pack.contour, start, 2);
    });
    if (packed.length) mergeContour(contour, lines, 0, 1);
    const box: Box = {
      contour,
      groups: packed.map((group, index) => ({
        items: group.items,
        start: starts[index]!,
        positions: group.pack.positions,
      })),
    };
    boxes.set(household, box);
    return box;
  }

  // 6. Components: one root household each. The largest goes first; families joined to it
  //    through a reference card follow, on the row that matches their generation.
  const roots = householdList.filter((household) => !household.parent);
  const relativeDepth = new Map<Household, number>();
  const rootOf = new Map<Household, Household>();
  const assign = (household: Household, top: Household, depth: number) => {
    relativeDepth.set(household, depth);
    rootOf.set(household, top);
    for (const item of household.items) if (item.household) assign(item.household, top, depth + 1);
  };
  roots.forEach((top) => assign(top, top, 0));
  const peopleIn = new Map<Household, number>();
  for (const household of householdList) {
    const top = rootOf.get(household)!;
    peopleIn.set(top, (peopleIn.get(top) ?? 0) + household.members.length);
  }
  const isolated = (household: Household) =>
    household.members.length === 1 &&
    !household.items.length &&
    !references.some((ref) => ref.personId === household.members[0]);
  const ordered: Household[] = [];
  const offset = new Map<Household, number>();
  const pending = new Set(roots.filter((top) => !isolated(top)));
  const constraints = references.map((ref) => ({
    // The reference card's row should be the row of the full card.
    from: rootOf.get(ref.household)!,
    fromDepth: relativeDepth.get(ref.household)! + 1,
    to: rootOf.get(householdOf.get(ref.personId)!)!,
    toDepth: relativeDepth.get(householdOf.get(ref.personId)!)!,
  }));
  while (pending.size) {
    // Next: the root most linked to what is already placed, else the largest.
    const linked = (top: Household) =>
      constraints.filter(
        (item) =>
          (item.from === top && offset.has(item.to)) || (item.to === top && offset.has(item.from)),
      ).length;
    const top = [...pending].sort(
      (a, b) =>
        linked(b) - linked(a) ||
        peopleIn.get(b)! - peopleIn.get(a)! ||
        Math.min(...a.members) - Math.min(...b.members),
    )[0]!;
    pending.delete(top);
    const shifts = constraints.flatMap((item) =>
      item.from === top && offset.has(item.to)
        ? [offset.get(item.to)! + item.toDepth - item.fromDepth]
        : item.to === top && offset.has(item.from)
          ? [offset.get(item.from)! + item.fromDepth - item.toDepth]
          : [],
    );
    offset.set(top, shifts.length ? Math.min(...shifts) : 0);
    ordered.push(top);
  }
  const loners = roots.filter(isolated);
  const lowest = Math.min(0, ...offset.values());

  // 7. Place: families side by side (each in its own band), then people recorded without any
  //    relationship yet in a row of their own.
  type Spot = { household: Household; item: Item; x: number; depth: number };
  const placedPeople: PlacedPerson[] = [];
  const spots: Spot[] = [];
  const rowTop = (depth: number) => PADDING + depth * (CARD_HEIGHT + ROW_GAP);
  let maxDepth = 0;
  const place = (household: Household, left: number, depth: number) => {
    household.depth = depth;
    maxDepth = Math.max(maxDepth, depth);
    household.members.forEach((id, index) =>
      placedPeople.push({
        node: byId.get(id)!,
        x: left + index * STEP,
        y: rowTop(depth),
        depth,
        householdLead: id === (household.anchor ?? household.members[0]),
      }),
    );
    for (const group of measure(household).groups)
      group.items.forEach((item, index) => {
        const x = left + group.start + group.positions[index]!;
        if (item.household) place(item.household, x, depth + 1);
        else {
          spots.push({ household, item, x, depth: depth + 1 });
          maxDepth = Math.max(maxDepth, depth + 1);
        }
      });
  };
  let cursor = 0;
  for (const top of ordered) {
    const contour = measure(top).contour;
    const left = Math.min(...contour.left.filter(Number.isFinite));
    const right = Math.max(...contour.right.filter(Number.isFinite));
    place(top, cursor - left, offset.get(top)! - lowest);
    cursor += right - left + ROOT_GAP;
  }
  loners.forEach((top) => {
    place(top, cursor, 0 - lowest);
    cursor += CARD_WIDTH + SIBLING_GAP;
  });
  const minX = Math.min(0, ...placedPeople.map((person) => person.x), ...spots.map((s) => s.x));
  // Whole pixels keep the 1–2px lines crisp; partners stay exactly one step apart.
  const shiftX = PADDING - minX;
  const people = placedPeople.map((person) => ({ ...person, x: Math.round(person.x + shiftX) }));
  const position = new Map(people.map((person) => [person.node.id, person]));
  for (const spot of spots) spot.x = Math.round(spot.x + shiftX);

  // Where the full card is: beside the person their household hangs from (a husband, say), or
  // under the parent they are drawn with.
  const viaOf = (personId: number) => {
    const home = householdOf.get(personId)!;
    if (home.anchor === personId) return home.via ?? null;
    return home.anchor ?? home.members.find((id) => id !== personId) ?? null;
  };
  const placedReferences: PlacedReference[] = spots.map((spot) => {
    const personId = spot.item.personId;
    const via = viaOf(personId);
    const link = (links.get(personId) ?? []).find((item) => item.other === via);
    return {
      depth: spot.depth,
      key: `${spot.household.key}:${personId}`,
      node: byId.get(personId)!,
      x: spot.x,
      y: rowTop(spot.depth),
      via: via === null ? null : (byId.get(via) ?? null),
      relation:
        via === null
          ? 'other'
          : householdOf.get(personId)!.anchor === personId
            ? 'parent'
            : link
              ? link.married
                ? 'spouse'
                : 'coparent'
              : 'other',
    };
  });

  // 8. Partner links: a double line with a heart when side by side, otherwise an arc above.
  const partners: PartnerLink[] = [];
  for (const edge of partnerEdges) {
    const a = position.get(edge.fromMemberId),
      b = position.get(edge.toMemberId);
    if (!a || !b) continue;
    const [left, right] = a.x <= b.x ? [a, b] : [b, a];
    const midY = left.y + CARD_HEIGHT / 2;
    const ended = endedStates.has(edge.partnershipState ?? '');
    if (left.y === right.y && Math.abs(right.x - left.x - STEP) < 0.5) {
      const start = left.x + CARD_WIDTH,
        end = right.x;
      partners.push({
        id: edge.id,
        fromId: edge.fromMemberId,
        toId: edge.toMemberId,
        path: `M ${start} ${midY - 2} H ${end} M ${start} ${midY + 2} H ${end}`,
        heart: { x: start + PARTNER_GAP / 2, y: midY },
        ended,
      });
    } else {
      const x1 = left.x + CARD_WIDTH / 2,
        x2 = right.x + CARD_WIDTH / 2;
      const top = Math.min(left.y, right.y) - 22;
      partners.push({
        id: edge.id,
        fromId: edge.fromMemberId,
        toId: edge.toMemberId,
        path: `M ${x1} ${left.y} V ${top} H ${x2} V ${right.y}`,
        ended,
      });
    }
  }
  const pairKey = (a: number, b: number) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const married = new Set(partnerEdges.map((edge) => pairKey(edge.fromMemberId, edge.toMemberId)));
  // Parents of a shared child who are not recorded as married: side by side, a dotted link and
  // a plain ring instead of the heart.
  const coParents: CoParentLink[] = [];
  for (const household of householdList)
    household.members.slice(1).forEach((id, index) => {
      const previous = household.members[index]!;
      const link = (links.get(id) ?? []).find((item) => item.other === previous);
      if (!link || link.married || married.has(pairKey(id, previous))) return;
      const left = position.get(previous)!,
        midY = left.y + CARD_HEIGHT / 2;
      const start = left.x + CARD_WIDTH;
      coParents.push({
        ids: [previous, id],
        path: `M ${start} ${midY} H ${start + PARTNER_GAP}`,
        ring: { x: start + PARTNER_GAP / 2, y: midY },
      });
    });

  // 9. Family lines: one stem per union (from the heart or ring, or from each parent card when
  //    the parents are not side by side), the sibling line, and a drop to each child — dashed
  //    when every recorded link to that child is adoptive or legal.
  const families: FamilyLine[] = [];
  const referenceAt = new Map(
    spots.map((spot) => [`${spot.household.key}:${spot.item.personId}`, spot]),
  );
  for (const household of householdList) {
    const box = boxes.get(household);
    if (!box || !box.groups.length || !position.has(household.members[0]!)) continue;
    const top = rowTop(household.depth);
    const left = position.get(household.members[0]!)!.x;
    const lines = box.groups.map(({ items }) => {
      const parents = items[0]!.parents;
      const fromHeart = unionSources(household, parents).length === 1 && parents.length === 2;
      const sources = unionSources(household, parents).map((x) => ({
        x: left + x,
        y: fromHeart ? top + CARD_HEIGHT / 2 : top + CARD_HEIGHT,
      }));
      const targets = items.map((item) => {
        const x = item.household
          ? position.get(item.personId)!.x + CARD_WIDTH / 2
          : referenceAt.get(`${household.key}:${item.personId}`)!.x + CARD_WIDTH / 2;
        return { item, x };
      });
      const xs = [...sources.map((source) => source.x), ...targets.map((target) => target.x)];
      return { items, parents, sources, targets, from: Math.min(...xs), to: Math.max(...xs) };
    });
    // Sibling lines of two unions that overlap sideways are stacked; pick the stacking with the
    // fewest crossings (a drop crossing a lower line, or a stem crossing a higher one).
    const levels = stackLevels(lines);
    lines.forEach((line, index) => {
      const busY = top + CARD_HEIGHT + ROW_GAP / 2 + levels[index]! * BUS_STEP;
      const trunk = [
        ...line.sources.map((source) => `M ${source.x} ${source.y} V ${busY}`),
        `M ${line.from} ${busY} H ${line.to}`,
      ].join(' ');
      const childTop = rowTop(household.depth + 1);
      families.push({
        id: `${household.key}:${line.parents.join('-')}`,
        parentIds: line.parents,
        childIds: line.items.map((item) => item.personId),
        trunk,
        drops: line.targets.map(({ item, x }) => ({
          childId: item.personId,
          path: `M ${x} ${busY} V ${childTop}`,
          adoptive: item.adoptive,
          reference: !item.household,
          x,
          top: childTop,
        })),
        busY,
        stems: line.sources.map((source, sourceIndex) => ({
          ...source,
          parentIds: line.sources.length === 1 ? line.parents : [line.parents[sourceIndex]!],
        })),
      });
    });
  }

  return {
    people,
    references: placedReferences,
    partners,
    coParents,
    families,
    width: Math.max(drawingWidth({ people, references: placedReferences }), 640),
    height: PADDING * 2 + (maxDepth + 1) * CARD_HEIGHT + maxDepth * ROW_GAP,
    generations: graph.nodes.length ? generationCount(graph) : 0,
    otherRelations: graph.edges.length - partnerEdges.length - parentEdges.length,
  };
}

type SiblingLine = { sources: { x: number }[]; targets: { x: number }[]; from: number; to: number };
/**
 * Vertical level of each union's sibling line: 0 when no two lines overlap sideways; otherwise
 * stacked in the order with the fewest crossings. A line placed above another is crossed by its
 * own drops inside the lower line's span, and the lower union's stem crosses the upper line.
 */
export function stackLevels(lines: readonly SiblingLine[]): number[] {
  const overlaps = (a: SiblingLine, b: SiblingLine) => a.from < b.to && b.from < a.to;
  if (!lines.some((line, index) => lines.some((other, j) => j > index && overlaps(line, other))))
    return lines.map(() => 0);
  const within = (x: number, line: SiblingLine) => x > line.from && x < line.to;
  const cost = (upper: SiblingLine, lower: SiblingLine) =>
    overlaps(upper, lower)
      ? upper.targets.filter((target) => within(target.x, lower)).length +
        lower.sources.filter((source) => within(source.x, upper)).length
      : 0;
  const indexes = lines.map((_, index) => index);
  let best = indexes;
  let bestCost = Number.POSITIVE_INFINITY;
  const permute = (order: number[], rest: number[]) => {
    if (!rest.length) {
      let total = 0;
      for (let i = 0; i < order.length; i++)
        for (let j = i + 1; j < order.length; j++)
          total += cost(lines[order[i]!]!, lines[order[j]!]!);
      if (total < bestCost) {
        bestCost = total;
        best = order;
      }
      return;
    }
    rest.forEach((index) =>
      permute(
        [...order, index],
        rest.filter((item) => item !== index),
      ),
    );
  };
  if (lines.length <= 6) permute([], indexes);
  const levels: number[] = [];
  best.forEach((index, position) => (levels[index] = position - (lines.length - 1) / 2));
  return levels;
}

/** Longest recorded parent→child chain (number of rows), ignoring cycles. */
export function generationCount(graph: Pick<BackendGraph, 'nodes' | 'edges'>) {
  const children = new Map<number, number[]>();
  for (const edge of graph.edges)
    if (edge.type === 'PARENT_CHILD' && edge.fromMemberId !== edge.toMemberId)
      children.set(edge.fromMemberId, [
        ...(children.get(edge.fromMemberId) ?? []),
        edge.toMemberId,
      ]);
  const memo = new Map<number, number>();
  const visiting = new Set<number>();
  const depth = (id: number): number => {
    if (memo.has(id)) return memo.get(id)!;
    if (visiting.has(id)) return 0;
    visiting.add(id);
    const value = 1 + Math.max(0, ...(children.get(id) ?? []).map(depth));
    visiting.delete(id);
    memo.set(id, value);
    return value;
  };
  return graph.nodes.reduce((max, node) => Math.max(max, depth(node.id)), 0);
}

/** Parents, partners and children of one person, straight from the recorded edges. */
export function familyOf(graph: Pick<BackendGraph, 'nodes' | 'edges'>, memberId: number) {
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  const parents: { node: BackendNode; edge: BackendEdge }[] = [];
  const children: { node: BackendNode; edge: BackendEdge }[] = [];
  const partners: { node: BackendNode; edge: BackendEdge }[] = [];
  for (const edge of graph.edges) {
    if (edge.type === 'PARENT_CHILD') {
      if (edge.toMemberId === memberId && byId.has(edge.fromMemberId))
        parents.push({ node: byId.get(edge.fromMemberId)!, edge });
      if (edge.fromMemberId === memberId && byId.has(edge.toMemberId))
        children.push({ node: byId.get(edge.toMemberId)!, edge });
    } else if (
      isPartnership(edge) &&
      (edge.fromMemberId === memberId || edge.toMemberId === memberId)
    ) {
      const otherId = edge.fromMemberId === memberId ? edge.toMemberId : edge.fromMemberId;
      if (byId.has(otherId)) partners.push({ node: byId.get(otherId)!, edge });
    }
  }
  parents.sort((a, b) => roleRank(a.edge) - roleRank(b.edge));
  children.sort((a, b) => birthKey(a.node) - birthKey(b.node) || a.node.id - b.node.id);
  partners.sort((a, b) => a.edge.id - b.edge.id);
  return { parents, partners, children };
}
function roleRank(edge: BackendEdge) {
  return edge.role === 'FATHER' ? 0 : edge.role === 'MOTHER' ? 1 : 2;
}
