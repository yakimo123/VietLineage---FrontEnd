import type { BackendEdge, BackendGraph, BackendNode } from '@/features/backend-workspace/model';
import type { BranchGraphResponse, BranchMarker, MemberExpansionKind } from './model';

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

export type MemberExpansionSliceEntry = {
  key: string;
  memberId: number;
  kind: MemberExpansionKind;
  afterRelationshipId: number;
  /**
   * Which open branch slice surfaced this member (or the branch ID itself if `kind === 'CHILDREN'`
   * was expanded directly at an ACTIVE branch's `rootMemberId`), so collapsing that branch removes
   * its descendant continuation pages too.
   */
  openedFrom: number | null;
  response: BranchGraphResponse;
};

export type CursorProgressEntry = {
  cursor: number | null;
  openedFrom: number | null;
};

export type BranchCanvasState = {
  treeId: number;
  overview: BranchGraphResponse;
  /** Subsequent root pages from `GET /branch-graph?afterRootId=...&expectedVersion=...`. */
  rootPages: readonly BranchGraphResponse[];
  /** Expanded branch slices from `GET /branches/{branchId}/graph`. */
  slices: ReadonlyMap<number, BranchSliceEntry>;
  /** Paginated member relationship pages from `GET /branch-graph/members/{memberId}/expand`. */
  memberSlices: readonly MemberExpansionSliceEntry[];
  /**
   * Per `(memberId, kind)` pagination cursor overrides for `(treeId, overview.graph.version)`.
   * Prevents older overview/branch continuations from overwriting advanced or exhausted (`null`) cursors.
   */
  cursorProgress: ReadonlyMap<string, CursorProgressEntry>;
};

export type ProjectedBranchMarker = {
  branchId: number;
  version: number;
  name: string;
  rootMemberId: number;
  parentBranchId: number | null;
  /** True when FE currently holds an expanded branch slice (or CHILDREN expansion at this branch's root). */
  isOpen: boolean;
  /** True when the branch is currently closed and the server marked `expandable: true`. */
  canExpand: boolean;
  /** Always true when `isOpen` is true, even if the slice's own marker has `expandable: false`. */
  canCollapse: boolean;
  /** Which slice surfaced this marker (`null` = overview), passed as `openedFrom` on expand. */
  sourceSliceId: number | null;
};

export type ProjectedMemberContinuation = {
  memberId: number;
  /** Non-null (including `0`!) when more direct children can be fetched via `/expand?kind=CHILDREN`. */
  childrenAfterRelationshipId: number | null;
  /** Non-null (including `0`!) when more spouses/partners can be fetched via `/expand?kind=PARTNERS`. */
  partnersAfterRelationshipId: number | null;
  /** Branch slice context that surfaced this member, so collapsing that branch cleans up its pages. */
  sourceSliceId: number | null;
};

export type ProjectedBranchCanvas = {
  treeId: number;
  treeVersion: number;
  graph: BackendGraph;
  markersByRoot: ReadonlyMap<number, ProjectedBranchMarker>;
  markersByBranch: ReadonlyMap<number, ProjectedBranchMarker>;
  continuationsByMember: ReadonlyMap<number, ProjectedMemberContinuation>;
  nextRootAfterId: number | null;
  openBranchIds: readonly number[];
  limitReached: boolean;
  hasMore: boolean;
  completeness: 'SCOPE_COMPLETE' | 'LIMIT_REACHED';
};

export function memberCursorKey(memberId: number, kind: MemberExpansionKind): string {
  return `${memberId}:${kind}`;
}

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
    rootPages: [],
    slices: new Map(),
    memberSlices: [],
    cursorProgress: new Map(),
  };
}

export type ApplySliceResult =
  | { kind: 'applied'; state: BranchCanvasState }
  | { kind: 'version-mismatch'; expectedVersion: number; receivedVersion: number }
  | { kind: 'tree-mismatch' }
  | { kind: 'parent-closed' };

function isBranchCurrentlyOpen(state: BranchCanvasState, branchId: number): boolean {
  if (state.slices.has(branchId)) return true;
  return state.memberSlices.some(
    (entry) => entry.kind === 'CHILDREN' && entry.openedFrom === branchId,
  );
}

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
  if (openedFrom !== null && !isBranchCurrentlyOpen(state, openedFrom)) {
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
 * Appends a disconnected-roots page from `GET /branch-graph?afterRootId=<cursor>&expectedVersion=<v>`.
 */
export function applyRootPageSlice(
  state: BranchCanvasState,
  afterRootId: number,
  response: BranchGraphResponse,
): ApplySliceResult {
  if (
    response.graph.treeId !== state.treeId ||
    response.branchId !== null ||
    (state.overview.graph.focusMemberId ?? null) !== null ||
    afterRootId <= 0
  ) {
    return { kind: 'tree-mismatch' };
  }
  if (response.graph.version !== state.overview.graph.version) {
    return {
      kind: 'version-mismatch',
      expectedVersion: state.overview.graph.version,
      receivedVersion: response.graph.version,
    };
  }
  return {
    kind: 'applied',
    state: {
      ...state,
      rootPages: [...state.rootPages, response],
    },
  };
}

/**
 * Merges a member continuation page from `GET /branch-graph/members/{memberId}/expand`.
 * Keeps all previously fetched pages for `(memberId, kind)` so edges across pages are never lost,
 * and records `nextAfterRelationshipId` (`0` valid, `null` = finished) in `cursorProgress` so older
 * overview/branch slices cannot overwrite pagination progress.
 */
export function applyMemberExpansionSlice(
  state: BranchCanvasState,
  memberId: number,
  kind: MemberExpansionKind,
  afterRelationshipId: number,
  openedFrom: number | null,
  response: BranchGraphResponse,
): ApplySliceResult {
  if (response.graph.treeId !== state.treeId) {
    return { kind: 'tree-mismatch' };
  }
  if (
    response.expansion &&
    (response.expansion.memberId !== memberId || response.expansion.kind !== kind)
  ) {
    return { kind: 'tree-mismatch' };
  }
  if (response.graph.version !== state.overview.graph.version) {
    return {
      kind: 'version-mismatch',
      expectedVersion: state.overview.graph.version,
      receivedVersion: response.graph.version,
    };
  }

  // If `CHILDREN` is expanded directly at an ACTIVE branch's rootMemberId, BE returns that branch's
  // marker with `collapsed: false` (spec §5.4). Associate the slice with that branchId so the user
  // can collapse that branch cleanly later; `PARTNERS` never marks descendants of the branch open.
  const openedBranchMarker =
    kind === 'CHILDREN'
      ? response.branches.find((m) => m.rootMemberId === memberId && m.collapsed === false)
      : undefined;

  if (
    openedFrom !== null &&
    openedFrom !== openedBranchMarker?.branchId &&
    !isBranchCurrentlyOpen(state, openedFrom)
  ) {
    return { kind: 'parent-closed' };
  }

  const effectiveOpenedFrom = openedBranchMarker ? openedBranchMarker.branchId : openedFrom;
  const sliceKey = `${memberId}:${kind}:${afterRelationshipId}`;
  const existingIdx = state.memberSlices.findIndex((item) => item.key === sliceKey);
  const entry: MemberExpansionSliceEntry = {
    key: sliceKey,
    memberId,
    kind,
    afterRelationshipId,
    openedFrom: effectiveOpenedFrom,
    response,
  };
  const nextMemberSlices =
    existingIdx >= 0
      ? state.memberSlices.map((item, index) => (index === existingIdx ? entry : item))
      : [...state.memberSlices, entry];

  const contForMember = response.continuations.find((c) => c.memberId === memberId);
  const nextCursor = response.expansion
    ? response.expansion.nextAfterRelationshipId
    : contForMember
      ? kind === 'CHILDREN'
        ? contForMember.childrenAfterRelationshipId
        : contForMember.partnersAfterRelationshipId
      : null;

  const nextProgress = new Map(state.cursorProgress);
  nextProgress.set(memberCursorKey(memberId, kind), {
    cursor: nextCursor,
    openedFrom: effectiveOpenedFrom,
  });

  return {
    kind: 'applied',
    state: {
      ...state,
      memberSlices: nextMemberSlices,
      cursorProgress: nextProgress,
    },
  };
}

/**
 * Collapses `branchId` together with every nested branch slice and member-continuation page opened
 * transitively from it (`openedFrom`), leaving overview nodes and nodes still referenced by other
 * open slices intact.
 */
export function collapseBranchSlice(
  state: BranchCanvasState,
  branchId: number,
): { state: BranchCanvasState; removedBranchIds: number[] } {
  const hasDirectBranch = state.slices.has(branchId);
  const hasDirectMemberChildren = state.memberSlices.some((entry) => entry.openedFrom === branchId);
  if (!hasDirectBranch && !hasDirectMemberChildren) {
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
    for (const mSlice of state.memberSlices) {
      if (mSlice.openedFrom !== null && toRemove.has(mSlice.openedFrom)) {
        for (const marker of mSlice.response.branches) {
          if (
            !toRemove.has(marker.branchId) &&
            (state.slices.has(marker.branchId) ||
              state.memberSlices.some((s) => s.openedFrom === marker.branchId))
          ) {
            toRemove.add(marker.branchId);
            added = true;
          }
        }
      }
    }
  }

  const nextSlices = new Map(state.slices);
  for (const id of toRemove) {
    nextSlices.delete(id);
  }
  const nextMemberSlices = state.memberSlices.filter(
    (entry) => entry.openedFrom === null || !toRemove.has(entry.openedFrom),
  );
  const nextProgress = new Map(state.cursorProgress);
  for (const [key, progress] of nextProgress) {
    if (progress.openedFrom !== null && toRemove.has(progress.openedFrom)) {
      nextProgress.delete(key);
    }
  }

  return {
    state: {
      ...state,
      slices: nextSlices,
      memberSlices: nextMemberSlices,
      cursorProgress: nextProgress,
    },
    removedBranchIds: [...toRemove],
  };
}

export function collapseAllBranchSlices(state: BranchCanvasState): BranchCanvasState {
  if (
    state.slices.size === 0 &&
    state.memberSlices.length === 0 &&
    state.rootPages.length === 0 &&
    state.cursorProgress.size === 0
  ) {
    return state;
  }
  return {
    ...state,
    rootPages: [],
    slices: new Map(),
    memberSlices: [],
    cursorProgress: new Map(),
  };
}

/**
 * Projects `overview` + `rootPages` + active `slices` + `memberSlices` into a deduplicated
 * `BackendGraph` (`node.id`, `edge.id`), active member continuations, root cursor, and marker states
 * without synthesizing any relationship edges from `parentBranchId`.
 */
export function projectBranchCanvas(
  state: BranchCanvasState,
  focusedMemberId: number | null = null,
): ProjectedBranchCanvas {
  const nodesById = new Map<number, BackendNode>();
  const edgesById = new Map<number, BackendEdge>();
  const memberSourceSlice = new Map<number, number | null>();

  const addGraph = (graph: BackendGraph, sourceSliceId: number | null) => {
    for (const node of graph.nodes) {
      nodesById.set(node.id, node);
      if (!memberSourceSlice.has(node.id)) {
        memberSourceSlice.set(node.id, sourceSliceId);
      }
    }
    for (const edge of graph.edges) {
      edgesById.set(edge.id, edge);
    }
  };

  addGraph(state.overview.graph, null);
  for (const rootPage of state.rootPages) {
    addGraph(rootPage.graph, null);
  }
  for (const entry of state.slices.values()) {
    addGraph(entry.response.graph, entry.branchId);
  }
  for (const entry of state.memberSlices) {
    addGraph(entry.response.graph, entry.openedFrom);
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

  const recordMarkers = (
    markers: readonly BranchMarker[],
    sliceBranchId: number | null,
    openedFrom: number | null,
  ) => {
    for (const marker of markers) {
      const existing = rawByBranch.get(marker.branchId);
      const sourceSliceId =
        sliceBranchId !== null && marker.branchId === sliceBranchId
          ? (existing?.sourceSliceId ?? openedFrom)
          : (existing?.sourceSliceId ?? sliceBranchId);
      rawByBranch.set(marker.branchId, { marker, sourceSliceId });
    }
  };

  recordMarkers(state.overview.branches, null, null);
  for (const rootPage of state.rootPages) {
    recordMarkers(rootPage.branches, null, null);
  }
  for (const entry of state.slices.values()) {
    recordMarkers(entry.response.branches, entry.branchId, entry.openedFrom);
  }
  for (const entry of state.memberSlices) {
    recordMarkers(entry.response.branches, entry.openedFrom, null);
  }

  const openBranchSet = new Set<number>(state.slices.keys());
  const baseBranchId = state.overview.branchId ?? null;
  if (baseBranchId !== null) openBranchSet.add(baseBranchId);
  for (const entry of state.memberSlices) {
    if (entry.kind === 'CHILDREN' && entry.openedFrom !== null) {
      const marker = rawByBranch.get(entry.openedFrom)?.marker;
      if (marker && marker.rootMemberId === entry.memberId) {
        openBranchSet.add(marker.branchId);
      }
    }
  }

  // A co-parent can be a separate traversal root in the server overview. Use
  // the returned parent-child edges to keep closed branches folded on the canvas.
  const childrenByParent = new Map<number, number[]>();
  for (const edge of validEdges) {
    if (edge.type !== 'PARENT_CHILD') continue;
    const children = childrenByParent.get(edge.fromMemberId) ?? [];
    children.push(edge.toMemberId);
    childrenByParent.set(edge.fromMemberId, children);
  }
  const openRoots = new Set<number>();
  const pendingHidden: number[] = [];
  for (const { marker } of rawByBranch.values()) {
    if (openBranchSet.has(marker.branchId)) openRoots.add(marker.rootMemberId);
    else pendingHidden.push(...(childrenByParent.get(marker.rootMemberId) ?? []));
  }
  const hidden = new Set<number>();
  for (let index = 0; index < pendingHidden.length; index++) {
    const memberId = pendingHidden[index]!;
    if (hidden.has(memberId) || openRoots.has(memberId)) continue;
    hidden.add(memberId);
    pendingHidden.push(...(childrenByParent.get(memberId) ?? []));
  }
  // Keep the recorded path to the selected person visible, including a partner
  // whose lineage card would otherwise be folded away with a closed branch.
  if (focusedMemberId !== null && nodesById.has(focusedMemberId)) {
    const parentsByChild = new Map<number, number[]>();
    const reveal = [focusedMemberId];
    for (const edge of validEdges) {
      if (edge.type === 'PARENT_CHILD') {
        const parents = parentsByChild.get(edge.toMemberId) ?? [];
        parents.push(edge.fromMemberId);
        parentsByChild.set(edge.toMemberId, parents);
      } else if (edge.type === 'SPOUSE' || edge.type === 'PARTNER') {
        if (edge.fromMemberId === focusedMemberId) reveal.push(edge.toMemberId);
        if (edge.toMemberId === focusedMemberId) reveal.push(edge.fromMemberId);
      }
    }
    const visited = new Set<number>();
    for (let index = 0; index < reveal.length; index++) {
      const id = reveal[index]!;
      if (visited.has(id)) continue;
      visited.add(id);
      if (hidden.delete(id)) reveal.push(...(parentsByChild.get(id) ?? []));
    }
  }
  for (const memberId of hidden) nodesById.delete(memberId);

  const markersByBranch = new Map<number, ProjectedBranchMarker>();
  const markersByRoot = new Map<number, ProjectedBranchMarker>();

  for (const { marker, sourceSliceId } of rawByBranch.values()) {
    if (!nodesById.has(marker.rootMemberId)) continue;
    const isOpen = openBranchSet.has(marker.branchId);
    const projected: ProjectedBranchMarker = {
      branchId: marker.branchId,
      version: marker.version,
      name: marker.name,
      rootMemberId: marker.rootMemberId,
      parentBranchId: marker.parentBranchId,
      isOpen,
      canExpand: !isOpen && (marker.expandable || childrenByParent.has(marker.rootMemberId)),
      canCollapse: isOpen && marker.branchId !== baseBranchId,
      sourceSliceId,
    };
    markersByBranch.set(marker.branchId, projected);
    markersByRoot.set(marker.rootMemberId, projected);
  }

  // Aggregate initial continuations from all active slices, then overlay explicit `cursorProgress`
  // so old overview/branch responses never resurrect an advanced or exhausted (`null`) cursor.
  const baseChildrenCursors = new Map<number, number | null>();
  const basePartnersCursors = new Map<number, number | null>();

  const collectBaseContinuations = (response: BranchGraphResponse) => {
    const pagedMember = response.expansion?.memberId;
    const pagedKind = response.expansion?.kind;
    const byMember = new Map(response.continuations.map((item) => [item.memberId, item]));
    const mergeCursor = (
      cursors: Map<number, number | null>,
      id: number,
      cursor: number | null,
    ) => {
      const previous = cursors.get(id);
      // A slice with no continuation already contains all relationships of this kind.
      cursors.set(
        id,
        previous === null || cursor === null ? null : Math.min(previous ?? cursor, cursor),
      );
    };
    for (const node of response.graph.nodes) {
      const item = byMember.get(node.id);
      // Pagination describes the requested kind through cursorProgress.
      // An absent entry on that page supplies no evidence for the other kind.
      if (pagedMember === node.id && !item) continue;
      if (!(pagedMember === node.id && pagedKind === 'CHILDREN')) {
        mergeCursor(baseChildrenCursors, node.id, item?.childrenAfterRelationshipId ?? null);
      }
      if (!(pagedMember === node.id && pagedKind === 'PARTNERS')) {
        mergeCursor(basePartnersCursors, node.id, item?.partnersAfterRelationshipId ?? null);
      }
    }
  };

  collectBaseContinuations(state.overview);
  for (const rootPage of state.rootPages) {
    collectBaseContinuations(rootPage);
  }
  for (const entry of state.slices.values()) {
    collectBaseContinuations(entry.response);
  }
  for (const entry of state.memberSlices) {
    collectBaseContinuations(entry.response);
  }

  const candidateMembers = new Set<number>([
    ...baseChildrenCursors.keys(),
    ...basePartnersCursors.keys(),
  ]);
  for (const key of state.cursorProgress.keys()) {
    const id = Number(key.split(':')[0]);
    if (Number.isSafeInteger(id) && id > 0) candidateMembers.add(id);
  }

  const continuationsByMember = new Map<number, ProjectedMemberContinuation>();
  for (const memberId of candidateMembers) {
    if (!nodesById.has(memberId)) continue;
    const childOverride = state.cursorProgress.get(memberCursorKey(memberId, 'CHILDREN'));
    const partnerOverride = state.cursorProgress.get(memberCursorKey(memberId, 'PARTNERS'));

    const childrenCursor =
      baseChildrenCursors.get(memberId) === null
        ? null
        : childOverride !== undefined
          ? childOverride.cursor
          : (baseChildrenCursors.get(memberId) ?? null);
    const partnersCursor =
      basePartnersCursors.get(memberId) === null
        ? null
        : partnerOverride !== undefined
          ? partnerOverride.cursor
          : (basePartnersCursors.get(memberId) ?? null);

    if (childrenCursor !== null || partnersCursor !== null) {
      const markerAtNode = markersByRoot.get(memberId);
      const sourceSliceId =
        markerAtNode && markerAtNode.isOpen
          ? markerAtNode.branchId
          : (memberSourceSlice.get(memberId) ?? null);
      continuationsByMember.set(memberId, {
        memberId,
        childrenAfterRelationshipId: childrenCursor,
        partnersAfterRelationshipId: partnersCursor,
        sourceSliceId,
      });
    }
  }

  const hasFocus = (state.overview.graph.focusMemberId ?? null) !== null;
  const lastRootResponse =
    state.rootPages.length > 0 ? state.rootPages[state.rootPages.length - 1]! : state.overview;
  const nextRootAfterId = hasFocus ? null : lastRootResponse.nextRootAfterId;

  const allResponses = [
    state.overview,
    ...state.rootPages,
    ...[...state.slices.values()].map((entry) => entry.response),
    ...state.memberSlices.map((entry) => entry.response),
  ];
  const limitReached = allResponses.some((item) => item.graph.limitReached);
  const anyCollapsedExpandable = [...markersByBranch.values()].some((item) => item.canExpand);
  const hasMore =
    limitReached ||
    anyCollapsedExpandable ||
    nextRootAfterId !== null ||
    continuationsByMember.size > 0 ||
    allResponses.some((item) => item.graph.hasMore);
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
    edges: validEdges.filter(
      (edge) => !hidden.has(edge.fromMemberId) && !hidden.has(edge.toMemberId),
    ),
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
    continuationsByMember,
    nextRootAfterId,
    openBranchIds: [...openBranchSet],
    limitReached,
    hasMore,
    completeness,
  };
}
