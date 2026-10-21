import type { BackendEdge, BackendGraph, BackendNode } from '@/features/backend-workspace/model';

/**
 * Household layout for the server family graph, drawn like the Stitch tree: partners sit side by
 * side joined by a heart, and each child hangs from the exact parent pair recorded on its
 * PARENT_CHILD edges. Several marriages stay several households; nothing is flattened into a
 * single spouse. Positions are visual only — they are not authoritative generation numbers.
 */
export const CARD_WIDTH = 204;
export const CARD_HEIGHT = 104;
export const PARTNER_GAP = 36;
export const SIBLING_GAP = 40;
export const ROOT_GAP = 80;
export const ROW_GAP = 92;
export const PADDING = 40;

export type PlacedPerson = { node: BackendNode; x: number; y: number; depth: number };
export type PartnerLink = {
  id: number;
  fromId: number;
  toId: number;
  path: string;
  /** Heart position; absent when the partners are not side by side. */
  heart?: { x: number; y: number };
  ended: boolean;
};
export type FamilyLine = {
  id: string;
  parentIds: number[];
  childIds: number[];
  path: string;
  adoptive: boolean;
};
export type CrossLink = { id: number; parentId: number; childId: number; path: string };
export type FamilyLayout = {
  people: PlacedPerson[];
  partners: PartnerLink[];
  families: FamilyLine[];
  crossLinks: CrossLink[];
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
  const year = node.birthYear ?? Number(node.earliestBirth?.slice(0, 4) ?? NaN);
  return Number.isFinite(year) ? year : Number.MAX_SAFE_INTEGER;
}

export function layoutFamily(graph: BackendGraph): FamilyLayout {
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  const partnerEdges = graph.edges.filter(
    (edge) => isPartnership(edge) && edge.fromMemberId !== edge.toMemberId,
  );
  const parentEdges = graph.edges.filter(
    (edge) => edge.type === 'PARENT_CHILD' && edge.fromMemberId !== edge.toMemberId,
  );
  const parentsOf = new Map<number, BackendEdge[]>();
  for (const edge of parentEdges)
    parentsOf.set(edge.toMemberId, [...(parentsOf.get(edge.toMemberId) ?? []), edge]);

  // 1. Households: people joined by recorded partnerships.
  const root = new Map(graph.nodes.map((node) => [node.id, node.id]));
  const find = (id: number): number => {
    let current = id;
    while (root.get(current) !== current) current = root.get(current)!;
    return current;
  };
  for (const edge of partnerEdges) {
    const a = find(edge.fromMemberId),
      b = find(edge.toMemberId);
    if (a !== b) root.set(Math.max(a, b), Math.min(a, b));
  }
  const partnersOf = new Map<number, BackendEdge[]>();
  for (const edge of partnerEdges) {
    partnersOf.set(edge.fromMemberId, [...(partnersOf.get(edge.fromMemberId) ?? []), edge]);
    partnersOf.set(edge.toMemberId, [...(partnersOf.get(edge.toMemberId) ?? []), edge]);
  }
  const groups = new Map<number, number[]>();
  for (const node of graph.nodes) {
    const key = find(node.id);
    groups.set(key, [...(groups.get(key) ?? []), node.id]);
  }

  // 2. Order a household: a chain of marriages reads left→right (first spouse, person, second spouse).
  const rank = (id: number) => {
    const node = byId.get(id);
    return [parentsOf.has(id) ? 0 : 1, node?.gender === 'MALE' ? 0 : 1, id] as const;
  };
  const compare = (a: number, b: number) => {
    const x = rank(a),
      y = rank(b);
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
  };
  const other = (edge: BackendEdge, id: number) =>
    edge.fromMemberId === id ? edge.toMemberId : edge.fromMemberId;
  function orderHousehold(ids: number[]): number[] {
    if (ids.length === 1) return ids;
    const degree = (id: number) =>
      new Set((partnersOf.get(id) ?? []).map((e) => other(e, id))).size;
    const isPath = ids.every((id) => degree(id) <= 2) && ids.some((id) => degree(id) === 1);
    if (isPath && ids.length === 2) return [...ids].sort(compare);
    if (isPath) {
      const ends = ids.filter((id) => degree(id) === 1);
      // Start from the end married earliest so the first partnership is on the left.
      const firstEdge = (id: number) => Math.min(...(partnersOf.get(id) ?? []).map((e) => e.id));
      const start = [...ends].sort((a, b) => firstEdge(a) - firstEdge(b) || a - b)[0]!;
      const order = [start];
      const seen = new Set(order);
      while (order.length < ids.length) {
        const next = (partnersOf.get(order.at(-1)!) ?? [])
          .map((e) => other(e, order.at(-1)!))
          .find((id) => !seen.has(id));
        if (next === undefined) break;
        order.push(next);
        seen.add(next);
      }
      if (order.length === ids.length) return order;
    }
    // Complex households: the most-married person in the middle, partners alternating sides.
    const hub = [...ids].sort((a, b) => degree(b) - degree(a) || compare(a, b))[0]!;
    const rest = ids.filter((id) => id !== hub).sort(compare);
    const left: number[] = [],
      right: number[] = [];
    rest.forEach((id, index) => (index % 2 ? right : left).push(id));
    return [...left.reverse(), hub, ...right];
  }
  type Unit = { id: number; members: number[]; children: Unit[]; parent?: Unit; anchor?: number };
  const units = new Map<number, Unit>();
  const unitOf = new Map<number, Unit>();
  for (const [key, ids] of groups) {
    const unit: Unit = { id: key, members: orderHousehold(ids), children: [] };
    units.set(key, unit);
    ids.forEach((id) => unitOf.set(id, unit));
  }

  // 3. Hang each household under one parent household (father's side first, then mother's).
  const roleOrder = (edge: BackendEdge) =>
    edge.role === 'FATHER' ? 0 : edge.role === 'MOTHER' ? 1 : 2;
  const primaryEdge = new Map<Unit, BackendEdge>();
  for (const unit of units.values()) {
    for (const member of unit.members) {
      const edges = [...(parentsOf.get(member) ?? [])]
        .filter((edge) => unitOf.get(edge.fromMemberId) !== unit)
        .sort((a, b) => roleOrder(a) - roleOrder(b) || a.id - b.id);
      if (edges.length) {
        primaryEdge.set(unit, edges[0]!);
        unit.anchor = member;
        break;
      }
    }
  }
  for (const [unit, edge] of primaryEdge) {
    const parent = unitOf.get(edge.fromMemberId)!;
    // Refuse a placement that would make a household its own ancestor.
    let cursor: Unit | undefined = parent;
    let cyclic = false;
    while (cursor) {
      if (cursor === unit) {
        cyclic = true;
        break;
      }
      cursor = cursor.parent;
    }
    if (cyclic) {
      unit.anchor = undefined;
      continue;
    }
    unit.parent = parent;
    parent.children.push(unit);
  }
  // Children ordered by which partner pair they descend from, then by birth.
  const slot = (parent: Unit, child: Unit) => {
    const indexes = (parentsOf.get(child.anchor!) ?? [])
      .map((edge) => parent.members.indexOf(edge.fromMemberId))
      .filter((index) => index >= 0);
    return indexes.length ? indexes.reduce((a, b) => a + b, 0) / indexes.length : 0;
  };
  for (const unit of units.values())
    unit.children.sort(
      (a, b) =>
        slot(unit, a) - slot(unit, b) ||
        birthKey(byId.get(a.anchor!)) - birthKey(byId.get(b.anchor!)) ||
        a.anchor! - b.anchor!,
    );

  // 4. Tidy placement: every household is centred over the block of its descendants.
  const unitWidth = (unit: Unit) =>
    unit.members.length * CARD_WIDTH + (unit.members.length - 1) * PARTNER_GAP;
  const subtree = new Map<Unit, number>();
  const measure = (unit: Unit): number => {
    const span = unit.children.length
      ? unit.children.reduce((sum, child) => sum + measure(child), 0) +
        (unit.children.length - 1) * SIBLING_GAP
      : 0;
    const width = Math.max(unitWidth(unit), span);
    subtree.set(unit, width);
    return width;
  };
  const roots = [...units.values()].filter((unit) => !unit.parent);
  const size = (unit: Unit): number =>
    unit.members.length + unit.children.reduce((sum, child) => sum + size(child), 0);
  roots.sort((a, b) => size(b) - size(a) || Math.min(...a.members) - Math.min(...b.members));
  roots.forEach(measure);
  const people: PlacedPerson[] = [];
  const position = new Map<number, PlacedPerson>();
  let maxDepth = 0;
  const place = (unit: Unit, left: number, depth: number) => {
    maxDepth = Math.max(maxDepth, depth);
    const width = subtree.get(unit)!;
    const y = PADDING + depth * (CARD_HEIGHT + ROW_GAP);
    let x = left + (width - unitWidth(unit)) / 2;
    for (const id of unit.members) {
      const placed = { node: byId.get(id)!, x, y, depth };
      people.push(placed);
      position.set(id, placed);
      x += CARD_WIDTH + PARTNER_GAP;
    }
    const span =
      unit.children.reduce((sum, child) => sum + subtree.get(child)!, 0) +
      Math.max(0, unit.children.length - 1) * SIBLING_GAP;
    let childLeft = left + (width - span) / 2;
    for (const child of unit.children) {
      place(child, childLeft, depth + 1);
      childLeft += subtree.get(child)! + SIBLING_GAP;
    }
  };
  let cursorX = PADDING;
  for (const unit of roots) {
    place(unit, cursorX, 0);
    cursorX += subtree.get(unit)! + ROOT_GAP;
  }

  // 5. Partner links: a straight line with a heart when side by side, otherwise an arc above.
  const partners: PartnerLink[] = [];
  for (const edge of partnerEdges) {
    const a = position.get(edge.fromMemberId),
      b = position.get(edge.toMemberId);
    if (!a || !b) continue;
    const [left, right] = a.x <= b.x ? [a, b] : [b, a];
    const midY = left.y + CARD_HEIGHT / 2;
    const adjacent =
      left.y === right.y && Math.abs(right.x - left.x - CARD_WIDTH - PARTNER_GAP) < 0.5;
    const ended = endedStates.has(edge.partnershipState ?? '');
    if (adjacent)
      partners.push({
        id: edge.id,
        fromId: edge.fromMemberId,
        toId: edge.toMemberId,
        path: `M ${left.x + CARD_WIDTH} ${midY} H ${right.x}`,
        heart: { x: left.x + CARD_WIDTH + PARTNER_GAP / 2, y: midY },
        ended,
      });
    else {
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

  // 6. Family lines from the exact parent pair (heart) or single parent down to each child.
  const families: FamilyLine[] = [];
  const drawn = new Set<number>();
  for (const unit of units.values()) {
    const groupsByParents = new Map<
      string,
      { parents: number[]; children: number[]; adoptive: boolean }
    >();
    for (const child of unit.children) {
      const edges = (parentsOf.get(child.anchor!) ?? []).filter(
        (edge) => unitOf.get(edge.fromMemberId) === unit,
      );
      const parents = [...new Set(edges.map((edge) => edge.fromMemberId))].sort(
        (a, b) => unit.members.indexOf(a) - unit.members.indexOf(b),
      );
      const adoptive = edges.some((edge) => edge.kind && edge.kind !== 'BIOLOGICAL');
      const key = `${parents.join('|')}:${adoptive ? 'a' : 'b'}`;
      const group = groupsByParents.get(key) ?? { parents, children: [], adoptive };
      group.children.push(child.anchor!);
      groupsByParents.set(key, group);
      edges.forEach((edge) => drawn.add(edge.id));
    }
    [...groupsByParents.values()].forEach((group, index, all) => {
      const placedParents = group.parents.map((id) => position.get(id)!).filter(Boolean);
      if (!placedParents.length) return;
      const top = placedParents[0]!.y;
      const pairAdjacent =
        placedParents.length === 2 &&
        Math.abs(placedParents[1]!.x - placedParents[0]!.x - CARD_WIDTH - PARTNER_GAP) < 0.5;
      const originX = pairAdjacent
        ? placedParents[0]!.x + CARD_WIDTH + PARTNER_GAP / 2
        : placedParents.reduce((sum, item) => sum + item.x + CARD_WIDTH / 2, 0) /
          placedParents.length;
      const originY = pairAdjacent ? top + CARD_HEIGHT / 2 + 9 : top + CARD_HEIGHT;
      const busY =
        top +
        CARD_HEIGHT +
        ROW_GAP / 2 +
        (all.length > 1 ? (index - (all.length - 1) / 2) * 10 : 0);
      const childCenters = group.children.map((id) => {
        const placed = position.get(id)!;
        return { x: placed.x + CARD_WIDTH / 2, y: placed.y };
      });
      const xs = [originX, ...childCenters.map((child) => child.x)];
      const path = [
        `M ${originX} ${originY} V ${busY}`,
        `M ${Math.min(...xs)} ${busY} H ${Math.max(...xs)}`,
        ...childCenters.map((child) => `M ${child.x} ${busY} V ${child.y}`),
      ].join(' ');
      families.push({
        id: `${unit.id}:${group.parents.join('-')}:${group.adoptive ? 'a' : 'b'}`,
        parentIds: group.parents,
        childIds: group.children,
        path,
        adoptive: group.adoptive,
      });
    });
  }

  // 7. Parent links that do not fit the household drawing (e.g. a second family of origin).
  const crossLinks: CrossLink[] = [];
  for (const edge of parentEdges) {
    if (drawn.has(edge.id)) continue;
    const parent = position.get(edge.fromMemberId),
      child = position.get(edge.toMemberId);
    if (!parent || !child) continue;
    const px = parent.x + CARD_WIDTH / 2,
      py = parent.y + CARD_HEIGHT;
    const cx = child.x + CARD_WIDTH / 2,
      cy = child.y;
    const bend = Math.max(40, Math.abs(cy - py) / 2);
    crossLinks.push({
      id: edge.id,
      parentId: edge.fromMemberId,
      childId: edge.toMemberId,
      path: `M ${px} ${py} C ${px} ${py + bend}, ${cx} ${cy - bend}, ${cx} ${cy}`,
    });
  }

  const width = Math.max(cursorX - ROOT_GAP + PADDING, 640);
  const height = PADDING * 2 + (maxDepth + 1) * CARD_HEIGHT + maxDepth * ROW_GAP;
  return {
    people,
    partners,
    families,
    crossLinks,
    width,
    height,
    generations: graph.nodes.length ? generationCount(graph) : 0,
    otherRelations: graph.edges.length - partnerEdges.length - parentEdges.length,
  };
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
