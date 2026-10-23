import type { BackendGraph, BackendNode } from '@/features/backend-workspace/model';
import { generationCount } from './family-layout';

export type TreeGenerations = {
  /** The founding ancestor the numbering starts from (Đời thứ 1), when the tree has one. */
  founder: BackendNode | null;
  /** “Đời thứ” per person: descendants of the founder, plus the spouses who married into them. */
  of: Map<number, number>;
  /** Highest generation reached from the founder. */
  count: number;
  /** Numbered through a partner or the other parent of a child, not by descent. */
  joined: Set<number>;
};

type GraphFacts = Pick<BackendGraph, 'nodes' | 'edges'>;

function birthKey(node: BackendNode) {
  const year = node.birthYear ?? Number(node.earliestBirth?.slice(0, 4) ?? NaN);
  return Number.isFinite(year) ? year : Number.MAX_SAFE_INTEGER;
}

/**
 * “Đời thứ” counted the way a gia phả counts it: the founder is the recorded person without
 * parents who has the most descendants; each parent→child step adds one generation, and a
 * spouse who married in shares the partner's generation. People outside that line (another
 * family in the same tree, an in-law's parents) stay unnumbered instead of being guessed.
 */
export function treeGenerations(graph: GraphFacts): TreeGenerations {
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  const children = new Map<number, number[]>();
  const hasParent = new Set<number>();
  for (const edge of graph.edges) {
    if (edge.type !== 'PARENT_CHILD' || edge.fromMemberId === edge.toMemberId) continue;
    if (!byId.has(edge.fromMemberId) || !byId.has(edge.toMemberId)) continue;
    children.set(edge.fromMemberId, [...(children.get(edge.fromMemberId) ?? []), edge.toMemberId]);
    hasParent.add(edge.toMemberId);
  }
  const descendants = (start: number) => {
    const seen = new Set([start]);
    const queue = [start];
    for (let cursor = 0; cursor < queue.length; cursor++)
      for (const child of children.get(queue[cursor]!) ?? [])
        if (!seen.has(child)) {
          seen.add(child);
          queue.push(child);
        }
    return seen.size - 1;
  };
  const roots = graph.nodes.filter((node) => !hasParent.has(node.id) && children.has(node.id));
  const ranked = roots
    .map((node) => ({ node, size: descendants(node.id) }))
    .sort(
      (a, b) =>
        b.size - a.size ||
        Number(a.node.gender !== 'MALE') - Number(b.node.gender !== 'MALE') ||
        birthKey(a.node) - birthKey(b.node) ||
        a.node.id - b.node.id,
    );
  const founder = ranked[0]?.node ?? null;
  const of = new Map<number, number>();
  // Without any recorded parent→child link everyone shown still forms one generation.
  if (!founder) return { founder: null, of, count: graph.nodes.length ? 1 : 0, joined: new Set() };

  // Breadth first: the shortest recorded line decides the number when two lines meet.
  of.set(founder.id, 1);
  const queue = [founder.id];
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const id = queue[cursor]!;
    for (const child of children.get(id) ?? [])
      if (!of.has(child)) {
        of.set(child, of.get(id)! + 1);
        queue.push(child);
      }
  }
  // The founder's own spouse belongs to Đời 1 as well; in-laws take their partner's number once.
  const married = new Map<number, number>();
  for (const edge of graph.edges) {
    if (edge.type !== 'SPOUSE' && edge.type !== 'PARTNER') continue;
    const a = of.get(edge.fromMemberId),
      b = of.get(edge.toMemberId);
    if (a !== undefined && b === undefined && byId.has(edge.toMemberId))
      married.set(edge.toMemberId, Math.min(married.get(edge.toMemberId) ?? a, a));
    if (b !== undefined && a === undefined && byId.has(edge.fromMemberId))
      married.set(edge.fromMemberId, Math.min(married.get(edge.fromMemberId) ?? b, b));
  }
  married.forEach((generation, id) => of.set(id, generation));
  // A parent not recorded as married to the other parent of a child stands beside that parent on
  // the tree and takes the same number. An in-law's own parents still stay unnumbered: neither
  // of them has a child with someone who is numbered.
  const parentsOfChild = new Map<number, Set<number>>();
  for (const edge of graph.edges)
    if (
      edge.type === 'PARENT_CHILD' &&
      edge.fromMemberId !== edge.toMemberId &&
      byId.has(edge.fromMemberId) &&
      byId.has(edge.toMemberId)
    )
      parentsOfChild.set(
        edge.toMemberId,
        (parentsOfChild.get(edge.toMemberId) ?? new Set()).add(edge.fromMemberId),
      );
  const coParents = new Map<number, number>();
  for (const parents of parentsOfChild.values()) {
    if (parents.size !== 2) continue;
    const [a, b] = [...parents] as [number, number];
    const known = of.has(a) ? a : of.has(b) ? b : null;
    const other = known === a ? b : a;
    if (known === null || of.has(other)) continue;
    const generation = of.get(known)!;
    coParents.set(other, Math.min(coParents.get(other) ?? generation, generation));
  }
  coParents.forEach((generation, id) => of.set(id, generation));
  const joined = new Set([...married.keys(), ...coParents.keys()]);
  return { founder, of, count: Math.max(0, ...of.values()), joined };
}

/** A recorded “Đời thứ” on the profile wins over the number derived from the drawing. */
export function generationLabel(recorded: number | null | undefined, derived?: number) {
  const value = recorded ?? derived;
  return value ? `Đời thứ ${value}` : 'Chưa xác định đời';
}

/**
 * “N đời” for headings, matching the “Đời thứ” on the cards: the founder's numbered line when the
 * tree has one, otherwise the longest recorded parent→child chain.
 */
export function generationTotal(graph: GraphFacts) {
  const numbered = treeGenerations(graph);
  return numbered.of.size ? numbered.count : generationCount(graph);
}
