import type { BackendEdge, BackendGraph } from '@/features/backend-workspace/model';
import type { TreeGenerations } from './generations';

/**
 * A tree too large to read whole opens on its first three generations: everyone from Đời 4 down
 * waits under their Đời 3 parent, whose card says “▸ N người”. Only the drawing is folded; the
 * graph from the server is never changed, and every marriage and parent link stays as recorded.
 */
export const FOLD_FROM_GENERATION = 4;
/** Folding that would hide fewer people than this is not worth the extra step to open them. */
export const FOLD_MIN_HIDDEN = 10;

export type FoldableTree = {
  graph: BackendGraph;
  /** Đời 3 people of the line who have children → everyone below them (Đời 4 and further). */
  branches: Map<number, Set<number>>;
  /** The links the tree draws (parent–child, partners), both ways. */
  links: Map<number, number[]>;
  founderId: number;
  /** Everyone the founder reaches through those links: only they can be folded away. */
  line: Set<number>;
};
export type BranchState = { open: boolean; count: number };
export type FoldedTree = {
  graph: BackendGraph;
  hidden: Set<number>;
  /** Đời 3 heads with something to open or fold: how many people that brings or takes away. */
  branches: Map<number, BranchState>;
};

const drawnLink = (edge: BackendEdge) =>
  edge.fromMemberId !== edge.toMemberId &&
  (edge.type === 'PARENT_CHILD' || edge.type === 'SPOUSE' || edge.type === 'PARTNER');
const push = (map: Map<number, number[]>, key: number, value: number) => {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
};
function reach(start: number, links: Map<number, number[]>, allowed: (id: number) => boolean) {
  const seen = new Set([start]);
  const queue = [start];
  for (let cursor = 0; cursor < queue.length; cursor++)
    for (const next of links.get(queue[cursor]!) ?? [])
      if (!seen.has(next) && allowed(next)) {
        seen.add(next);
        queue.push(next);
      }
  return seen;
}

/** Null when the tree has no one from Đời 4 down, or no founder to count generations from. */
export function foldableTree(
  graph: BackendGraph,
  generations: TreeGenerations | null,
): FoldableTree | null {
  const founderId = generations?.founder?.id;
  const present = new Set(graph.nodes.map((node) => node.id));
  if (!generations || founderId === undefined || !present.has(founderId)) return null;
  const children = new Map<number, number[]>();
  const links = new Map<number, number[]>();
  for (const edge of graph.edges) {
    if (!drawnLink(edge) || !present.has(edge.fromMemberId) || !present.has(edge.toMemberId))
      continue;
    push(links, edge.fromMemberId, edge.toMemberId);
    push(links, edge.toMemberId, edge.fromMemberId);
    if (edge.type === 'PARENT_CHILD') push(children, edge.fromMemberId, edge.toMemberId);
  }
  const branches = new Map<number, Set<number>>();
  for (const node of graph.nodes) {
    if (
      generations.of.get(node.id) !== FOLD_FROM_GENERATION - 1 ||
      generations.joined.has(node.id) ||
      !children.has(node.id)
    )
      continue;
    const below = new Set<number>();
    const queue = [...children.get(node.id)!];
    for (let cursor = 0; cursor < queue.length; cursor++) {
      const id = queue[cursor]!;
      const generation = generations.of.get(id);
      // Never fold someone the founder's line reaches in fewer steps (records that loop back).
      if (below.has(id) || (generation !== undefined && generation < FOLD_FROM_GENERATION))
        continue;
      below.add(id);
      queue.push(...(children.get(id) ?? []));
    }
    if (below.size) branches.set(node.id, below);
  }
  if (!branches.size) return null;
  return { graph, branches, links, founderId, line: reach(founderId, links, () => true) };
}

/**
 * Who is left out with these branches open: the descendants of the closed heads (unless an open
 * branch holds them too), then whoever of the founder's line hung only from them — the spouse of
 * a folded grandson and that spouse's own parents. Other families in the tree are never touched.
 */
function hiddenWith(tree: FoldableTree, open: ReadonlySet<number>) {
  const folded = new Set<number>();
  for (const [head, below] of tree.branches)
    if (!open.has(head)) below.forEach((id) => folded.add(id));
  for (const [head, below] of tree.branches)
    if (open.has(head)) below.forEach((id) => folded.delete(id));
  if (!folded.size) return folded;
  const reached = reach(tree.founderId, tree.links, (id) => !folded.has(id));
  const hidden = new Set<number>();
  tree.line.forEach((id) => {
    if (!reached.has(id)) hidden.add(id);
  });
  return hidden;
}

export function foldTree(tree: FoldableTree, open: ReadonlySet<number>): FoldedTree {
  const hidden = hiddenWith(tree, open);
  const branches = new Map<number, BranchState>();
  for (const head of tree.branches.keys()) {
    if (hidden.has(head)) continue;
    const isOpen = open.has(head);
    const other = new Set(open);
    if (isOpen) other.delete(head);
    else other.add(head);
    const count = Math.abs(hiddenWith(tree, other).size - hidden.size);
    if (count) branches.set(head, { open: isOpen, count });
  }
  const graph = hidden.size
    ? {
        ...tree.graph,
        nodes: tree.graph.nodes.filter((node) => !hidden.has(node.id)),
        edges: tree.graph.edges.filter(
          (edge) => !hidden.has(edge.fromMemberId) && !hidden.has(edge.toMemberId),
        ),
      }
    : tree.graph;
  return { graph, hidden, branches };
}

/**
 * The branches to open so that `id` is drawn: none when already drawn, the one branch that
 * brings them back, or (for someone two folded branches meet in) every closed branch.
 */
export function branchesToShow(tree: FoldableTree, open: ReadonlySet<number>, id: number) {
  if (!hiddenWith(tree, open).has(id)) return [];
  const closed = [...tree.branches.keys()].filter((head) => !open.has(head));
  const one = closed.find((head) => !hiddenWith(tree, new Set([...open, head])).has(id));
  return one === undefined ? closed : [one];
}
