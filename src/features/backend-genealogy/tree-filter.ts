import type { BackendEdge, BackendGraph, BackendNode } from '@/features/backend-workspace/model';
import type { TreeGenerations } from './generations';

export interface TreeFilterOptions {
  hideSpouses: boolean;
  maxGeneration: number | null;
}

export interface FilteredTreeResult {
  graph: BackendGraph;
  hiddenSpouses: number;
  hiddenByGeneration: number;
  active: boolean;
}

export interface DirectoryEntry {
  node: BackendNode;
  generation: number | null;
  spouses: BackendNode[];
  children: DirectoryEntry[];
}

const isPartnerEdge = (edge: BackendEdge) => edge.type === 'SPOUSE' || edge.type === 'PARTNER';

function birthSortKey(node: BackendNode) {
  const year = node.birthYear ?? Number(node.earliestBirth?.slice(0, 4) ?? NaN);
  return Number.isFinite(year) ? year : Number.MAX_SAFE_INTEGER;
}

/**
 * Identifies married-in spouses (no bloodline parents in the tree) so "Ẩn hôn phối" can streamline
 * large diagrams while keeping every bloodline parent→child link intact.
 */
export function marriedInIds(
  graph: Pick<BackendGraph, 'nodes' | 'edges'>,
  generations: TreeGenerations | null,
) {
  const ids = new Set<number>();
  if (generations && generations.joined.size > 0) {
    const hasBloodParents = new Set<number>();
    for (const edge of graph.edges) {
      if (edge.type === 'PARENT_CHILD' && edge.fromMemberId !== edge.toMemberId) {
        hasBloodParents.add(edge.toMemberId);
      }
    }
    for (const id of generations.joined) {
      if (!hasBloodParents.has(id)) ids.add(id);
    }
    return ids;
  }
  const hasParents = new Set<number>();
  const partnerOf = new Map<number, number[]>();
  for (const edge of graph.edges) {
    if (edge.type === 'PARENT_CHILD' && edge.fromMemberId !== edge.toMemberId) {
      hasParents.add(edge.toMemberId);
    } else if (isPartnerEdge(edge)) {
      partnerOf.set(edge.fromMemberId, [
        ...(partnerOf.get(edge.fromMemberId) ?? []),
        edge.toMemberId,
      ]);
      partnerOf.set(edge.toMemberId, [
        ...(partnerOf.get(edge.toMemberId) ?? []),
        edge.fromMemberId,
      ]);
    }
  }
  for (const node of graph.nodes) {
    if (hasParents.has(node.id)) continue;
    const partners = partnerOf.get(node.id) ?? [];
    if (partners.some((partnerId) => hasParents.has(partnerId))) {
      ids.add(node.id);
    }
  }
  return ids;
}

/** Filters a loaded family graph client-side without extra backend requests. */
export function filterTreeGraph(
  graph: BackendGraph,
  generations: TreeGenerations | null,
  options: TreeFilterOptions,
): FilteredTreeResult {
  const active = options.hideSpouses || options.maxGeneration !== null;
  if (!active) {
    return { graph, hiddenSpouses: 0, hiddenByGeneration: 0, active: false };
  }
  const spousesToHide = options.hideSpouses ? marriedInIds(graph, generations) : new Set<number>();
  let hiddenSpouses = 0;
  let hiddenByGeneration = 0;
  const keptIds = new Set<number>();
  const nodes: BackendNode[] = [];

  for (const node of graph.nodes) {
    if (spousesToHide.has(node.id)) {
      hiddenSpouses += 1;
      continue;
    }
    if (options.maxGeneration !== null && generations) {
      const gen = generations.of.get(node.id);
      if (gen !== undefined && gen > options.maxGeneration) {
        hiddenByGeneration += 1;
        continue;
      }
    }
    keptIds.add(node.id);
    nodes.push(node);
  }

  // Never collapse the entire graph to empty if a filter would hide every node.
  if (nodes.length === 0 && graph.nodes.length > 0) {
    return { graph, hiddenSpouses: 0, hiddenByGeneration: 0, active: false };
  }

  const edges = graph.edges.filter(
    (edge) => keptIds.has(edge.fromMemberId) && keptIds.has(edge.toMemberId),
  );
  return {
    graph: { ...graph, nodes, edges },
    hiddenSpouses,
    hiddenByGeneration,
    active: hiddenSpouses > 0 || hiddenByGeneration > 0 || active,
  };
}

/**
 * Builds a clean, cycle-safe hierarchical directory outline grouped from root ancestors downwards,
 * keeping spouses inline beside their lineage partner so every member appears once in context.
 */
export function buildDirectoryTree(
  graph: Pick<BackendGraph, 'nodes' | 'edges'>,
  generations: TreeGenerations | null,
  options: TreeFilterOptions,
): DirectoryEntry[] {
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  const childrenOf = new Map<number, number[]>();
  const parentsOf = new Map<number, number[]>();
  const spousesOf = new Map<number, number[]>();

  for (const edge of graph.edges) {
    if (!byId.has(edge.fromMemberId) || !byId.has(edge.toMemberId)) continue;
    if (edge.type === 'PARENT_CHILD' && edge.fromMemberId !== edge.toMemberId) {
      childrenOf.set(edge.fromMemberId, [
        ...(childrenOf.get(edge.fromMemberId) ?? []),
        edge.toMemberId,
      ]);
      parentsOf.set(edge.toMemberId, [
        ...(parentsOf.get(edge.toMemberId) ?? []),
        edge.fromMemberId,
      ]);
    } else if (isPartnerEdge(edge) && edge.fromMemberId !== edge.toMemberId) {
      spousesOf.set(edge.fromMemberId, [
        ...(spousesOf.get(edge.fromMemberId) ?? []),
        edge.toMemberId,
      ]);
      spousesOf.set(edge.toMemberId, [
        ...(spousesOf.get(edge.toMemberId) ?? []),
        edge.fromMemberId,
      ]);
    }
  }

  const joined = marriedInIds(graph, generations);
  const withinGen = (id: number) => {
    if (options.maxGeneration === null || !generations) return true;
    const gen = generations.of.get(id);
    return gen === undefined || gen <= options.maxGeneration;
  };

  const sortNodes = (ids: number[]) =>
    [...new Set(ids)]
      .map((id) => byId.get(id))
      .filter((node): node is BackendNode => Boolean(node && withinGen(node.id)))
      .sort(
        (a, b) =>
          birthSortKey(a) - birthSortKey(b) ||
          a.fullName.localeCompare(b.fullName, 'vi') ||
          a.id - b.id,
      );

  const visited = new Set<number>();

  const buildNode = (node: BackendNode): DirectoryEntry => {
    visited.add(node.id);
    const partnerIds = spousesOf.get(node.id) ?? [];
    const inlineSpouses = options.hideSpouses
      ? []
      : sortNodes(partnerIds).filter((partner) => !visited.has(partner.id));
    inlineSpouses.forEach((partner) => {
      if (joined.has(partner.id) || (parentsOf.get(partner.id)?.length ?? 0) === 0) {
        visited.add(partner.id);
      }
    });

    // Collect children of this person AND shared children recorded only on their inline spouse.
    const childIdSet = new Set<number>(childrenOf.get(node.id) ?? []);
    for (const partner of inlineSpouses) {
      for (const childId of childrenOf.get(partner.id) ?? []) childIdSet.add(childId);
    }

    const childEntries: DirectoryEntry[] = [];
    for (const child of sortNodes([...childIdSet])) {
      if (!visited.has(child.id)) {
        childEntries.push(buildNode(child));
      }
    }

    return {
      node,
      generation: generations?.of.get(node.id) ?? null,
      spouses: inlineSpouses,
      children: childEntries,
    };
  };

  const roots: DirectoryEntry[] = [];
  const rootCandidates: BackendNode[] = [];

  if (
    generations?.founder &&
    byId.has(generations.founder.id) &&
    withinGen(generations.founder.id)
  ) {
    rootCandidates.push(generations.founder);
  }
  const remainingRoots = graph.nodes
    .filter(
      (node) =>
        withinGen(node.id) &&
        !joined.has(node.id) &&
        (parentsOf.get(node.id)?.length ?? 0) === 0 &&
        node.id !== generations?.founder?.id,
    )
    .sort(
      (a, b) => birthSortKey(a) - birthSortKey(b) || a.fullName.localeCompare(b.fullName, 'vi'),
    );
  rootCandidates.push(...remainingRoots);

  for (const root of rootCandidates) {
    if (!visited.has(root.id)) roots.push(buildNode(root));
  }
  // Safety fallback for any disconnected or cyclic records so no member is ever dropped.
  for (const node of sortNodes(graph.nodes.map((n) => n.id))) {
    if (options.hideSpouses && joined.has(node.id)) continue;
    if (!visited.has(node.id)) roots.push(buildNode(node));
  }

  return roots;
}
