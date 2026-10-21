import type { BackendGraph, BackendNode } from '@/features/backend-workspace/model';

export type TreeGenerations = {
  /** The founding ancestor the numbering starts from (Đời thứ 1), when the tree has one. */
  founder: BackendNode | null;
  /** “Đời thứ” per person: descendants of the founder, plus the spouses who married into them. */
  of: Map<number, number>;
  /** Highest generation reached from the founder. */
  count: number;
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
  if (!founder) return { founder: null, of, count: graph.nodes.length ? 1 : 0 };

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
  return { founder, of, count: Math.max(0, ...of.values()) };
}

/** A recorded “Đời thứ” on the profile wins over the number derived from the drawing. */
export function generationLabel(recorded: number | null | undefined, derived?: number) {
  const value = recorded ?? derived;
  return value ? `Đời thứ ${value}` : 'Chưa xác định đời';
}
