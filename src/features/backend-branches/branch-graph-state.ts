import type { BackendEdge, BackendGraph, BackendNode } from '@/features/backend-workspace/model';
import type { BranchGraphResponse, BranchMarker } from './model';

export type BranchSliceEntry = {
  branchId: number;
  /**
   * `null` when expanded from a marker in the overview; otherwise the `branchId` of the expanded
   * slice that surfaced this marker. Used so collapsing an ancestor slice removes nested expansions
   * even when `parentBranchId` metadata was not set between the two branches.
   */
  openedFrom: number | null;
  response: BranchGraphResponse;
};

export type BranchCanvasState = {
  treeId: number;
  overview: BranchGraphResponse;
  slices: ReadonlyMap<number, BranchSliceEntry>;
};

export type ProjectedBranchMarker = {
  branchId: number;
  version: number;
  name: string;
  rootMemberId: number;
  parentBranchId: number | null;
  /** True when FE currently holds an expanded slice for this branch. */
  isOpen: boolean;
  /** True when the branch is currently closed and the server marked `expandable: true`. */
  canExpand: boolean;
  /** Always true when `isOpen` is true, even if the slice's own marker has `expandable: false`. */
  canCollapse: boolean;
  /** Which slice surfaced this marker (`null` = overview), passed as `openedFrom` on expand. */
  sourceSliceId: number | null;
};

export type ProjectedBranchCanvas = {
  treeId: number;
  treeVersion: number;
  graph: BackendGraph;
  markersByRoot: ReadonlyMap<number, ProjectedBranchMarker>;
  markersByBranch: ReadonlyMap<number, ProjectedBranchMarker>;
  openBranchIds: readonly number[];
  limitReached: boolean;
  hasMore: boolean;
  completeness: 'SCOPE_COMPLETE' | 'LIMIT_REACHED';
};

export function createBranchCanvasState(
  treeId: number,
  overview: BranchGraphResponse,
): BranchCanvasState {
  if (overview.graph.treeId !== treeId) {
    throw new Error('Tổng quan chi không khớp cây gia phả đang xem.');
  }
  return {
    treeId,
    overview,
    slices: new Map(),
  };
}

export type ApplySliceResult =
  | { kind: 'applied'; state: BranchCanvasState }
  | { kind: 'version-mismatch'; expectedVersion: number; receivedVersion: number }
  | { kind: 'tree-mismatch' }
  | { kind: 'parent-closed' };

/**
 * Merges a newly fetched `/branches/{branchId}/graph` slice only when `treeId` and `graph.version`
 * match the currently displayed overview, and `openedFrom` (if any) is still expanded.
 */
export function applyExpandedBranchSlice(
  state: BranchCanvasState,
  branchId: number,
  openedFrom: number | null,
  response: BranchGraphResponse,
): ApplySliceResult {
  if (response.graph.treeId !== state.treeId || response.branchId !== branchId) {
    return { kind: 'tree-mismatch' };
  }
  if (response.graph.version !== state.overview.graph.version) {
    return {
      kind: 'version-mismatch',
      expectedVersion: state.overview.graph.version,
      receivedVersion: response.graph.version,
    };
  }
  if (openedFrom !== null && !state.slices.has(openedFrom)) {
    return { kind: 'parent-closed' };
  }
  const nextSlices = new Map(state.slices);
  nextSlices.set(branchId, {
    branchId,
    openedFrom,
    response,
  });
  return {
    kind: 'applied',
    state: {
      ...state,
      slices: nextSlices,
    },
  };
}

/**
 * Collapses `branchId` together with every nested slice opened transitively from it (`openedFrom`),
 * leaving overview nodes and nodes still referenced by other open slices intact.
 */
export function collapseBranchSlice(
  state: BranchCanvasState,
  branchId: number,
): { state: BranchCanvasState; removedBranchIds: number[] } {
  if (!state.slices.has(branchId)) {
    return { state, removedBranchIds: [] };
  }
  const toRemove = new Set<number>([branchId]);
  let added = true;
  while (added) {
    added = false;
    for (const [id, entry] of state.slices) {
      if (!toRemove.has(id) && entry.openedFrom !== null && toRemove.has(entry.openedFrom)) {
        toRemove.add(id);
        added = true;
      }
    }
  }
  const nextSlices = new Map(state.slices);
  for (const id of toRemove) {
    nextSlices.delete(id);
  }
  return {
    state: {
      ...state,
      slices: nextSlices,
    },
    removedBranchIds: [...toRemove],
  };
}

export function collapseAllBranchSlices(state: BranchCanvasState): BranchCanvasState {
  if (state.slices.size === 0) return state;
  return {
    ...state,
    slices: new Map(),
  };
}

/**
 * Projects `overview` + active `slices` into a deduplicated `BackendGraph` (`node.id`, `edge.id`)
 * and resolves effective UI marker states without synthesizing any relationship edges from `parentBranchId`.
 */
export function projectBranchCanvas(state: BranchCanvasState): ProjectedBranchCanvas {
  const nodesById = new Map<number, BackendNode>();
  const edgesById = new Map<number, BackendEdge>();

  const addGraph = (graph: BackendGraph) => {
    for (const node of graph.nodes) {
      nodesById.set(node.id, node);
    }
    for (const edge of graph.edges) {
      edgesById.set(edge.id, edge);
    }
  };

  addGraph(state.overview.graph);
  for (const entry of state.slices.values()) {
    addGraph(entry.response.graph);
  }

  const validEdges: BackendEdge[] = [];
  for (const edge of edgesById.values()) {
    if (nodesById.has(edge.fromMemberId) && nodesById.has(edge.toMemberId)) {
      validEdges.push(edge);
    }
  }

  type RawMarkerRecord = {
    marker: BranchMarker;
    sourceSliceId: number | null;
  };
  const rawByBranch = new Map<number, RawMarkerRecord>();

  for (const marker of state.overview.branches) {
    rawByBranch.set(marker.branchId, { marker, sourceSliceId: null });
  }
  for (const entry of state.slices.values()) {
    for (const marker of entry.response.branches) {
      const existing = rawByBranch.get(marker.branchId);
      // Keep the original `sourceSliceId` that introduced this branch as an expansion stop,
      // while refreshing its version/name/expandable metadata when the branch's own slice is open.
      const sourceSliceId =
        marker.branchId === entry.branchId
          ? (existing?.sourceSliceId ?? entry.openedFrom)
          : (existing?.sourceSliceId ?? entry.branchId);
      rawByBranch.set(marker.branchId, { marker, sourceSliceId });
    }
  }

  const markersByBranch = new Map<number, ProjectedBranchMarker>();
  const markersByRoot = new Map<number, ProjectedBranchMarker>();

  for (const { marker, sourceSliceId } of rawByBranch.values()) {
    if (!nodesById.has(marker.rootMemberId)) continue;
    const isOpen = state.slices.has(marker.branchId);
    const projected: ProjectedBranchMarker = {
      branchId: marker.branchId,
      version: marker.version,
      name: marker.name,
      rootMemberId: marker.rootMemberId,
      parentBranchId: marker.parentBranchId,
      isOpen,
      canExpand: !isOpen && marker.expandable,
      canCollapse: isOpen,
      sourceSliceId,
    };
    markersByBranch.set(marker.branchId, projected);
    markersByRoot.set(marker.rootMemberId, projected);
  }

  const allResponses = [
    state.overview,
    ...[...state.slices.values()].map((entry) => entry.response),
  ];
  const limitReached = allResponses.some((item) => item.graph.limitReached);
  const anyCollapsedExpandable = [...markersByBranch.values()].some((item) => item.canExpand);
  const hasMore =
    limitReached || anyCollapsedExpandable || allResponses.some((item) => item.graph.hasMore);
  const completeness: 'SCOPE_COMPLETE' | 'LIMIT_REACHED' = limitReached
    ? 'LIMIT_REACHED'
    : 'SCOPE_COMPLETE';

  const mergedGraph: BackendGraph = {
    treeId: state.treeId,
    version: state.overview.graph.version,
    focusMemberId: state.overview.graph.focusMemberId ?? null,
    direction: 'DESCENDANTS',
    depth: state.overview.graph.depth,
    nodes: [...nodesById.values()],
    edges: validEdges,
    limitReached,
    hasMore,
    completeness,
  };

  return {
    treeId: state.treeId,
    treeVersion: state.overview.graph.version,
    graph: mergedGraph,
    markersByRoot,
    markersByBranch,
    openBranchIds: [...state.slices.keys()],
    limitReached,
    hasMore,
    completeness,
  };
}
