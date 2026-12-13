import type { FamilyBranch, BranchGraphResponse } from './model';

/** Visible, editable descendants of one branch, stopping at every other branch root. */
export function branchMemberIds(
  slice: BranchGraphResponse,
  branch: FamilyBranch,
  allBranchRoots: readonly number[],
): ReadonlySet<number> {
  const rootId = branch.rootMemberId;
  if (rootId === null || slice.graph.treeId !== branch.treeId) return new Set();

  const nodes = new Map(slice.graph.nodes.map((node) => [node.id, node]));
  const root = nodes.get(rootId);
  if (!root) return new Set();

  const children = new Map<number, number[]>();
  for (const edge of slice.graph.edges) {
    if (edge.type !== 'PARENT_CHILD') continue;
    const list = children.get(edge.fromMemberId) ?? [];
    list.push(edge.toMemberId);
    children.set(edge.fromMemberId, list);
  }

  const boundaries = new Set([
    ...allBranchRoots,
    ...slice.branches.map((marker) => marker.rootMemberId),
  ]);
  boundaries.delete(rootId);

  const result = new Set<number>();
  const visited = new Set<number>();
  const queue = [rootId];
  for (let index = 0; index < queue.length; index += 1) {
    const id = queue[index];
    if (visited.has(id) || (id !== rootId && boundaries.has(id))) continue;
    const node = nodes.get(id);
    if (!node) continue;
    visited.add(id);
    if (!node.archived) result.add(id);
    queue.push(...(children.get(id) ?? []));
  }
  return result;
}
