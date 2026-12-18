import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/shared/api/client';
import { tokenSessionEpoch } from '@/shared/api/token-session';
import { useApiClan } from '@/features/backend-workspace/clan-context';
import {
  applyExpandedBranchSlice,
  applyMemberExpansionSlice,
  applyRootPageSlice,
  collapseAllBranchSlices,
  collapseBranchSlice,
  createBranchCanvasState,
  memberCursorKey,
  projectBranchCanvas,
  type BranchCanvasState,
  type ProjectedBranchCanvas,
} from './branch-graph-state';
import {
  DEFAULT_BRANCH_EXPAND_DEPTH,
  DEFAULT_BRANCH_MAX_EDGES,
  DEFAULT_BRANCH_MAX_NODES,
  DEFAULT_BRANCH_OVERVIEW_DEPTH,
  DEFAULT_MEMBER_EXPAND_LIMIT,
  type BranchStatus,
  type MemberExpansionKind,
} from './model';
import { branchesRepository } from './repository';

export const branchKeys = {
  treeRoot: (userId: string, treeId: number) => ['api', userId, 'family-branches', treeId] as const,
  probe: (userId: string, treeId: number) =>
    ['api', userId, 'family-branches', treeId, 'probe'] as const,
  list: (
    userId: string,
    treeId: number,
    status: BranchStatus | 'all',
    parentBranchId: number | null,
    page: number,
    size: number,
  ) =>
    [
      'api',
      userId,
      'family-branches',
      treeId,
      'list',
      status,
      parentBranchId ?? 'any',
      page,
      size,
    ] as const,
  allOfTree: (userId: string, treeId: number, status: BranchStatus | 'all') =>
    ['api', userId, 'family-branches', treeId, 'all', status] as const,
  detail: (userId: string, treeId: number, branchId: number) =>
    ['api', userId, 'family-branches', treeId, 'detail', branchId] as const,
  overviewGraph: (
    userId: string,
    treeId: number,
    focusMemberId: number | null,
    depth: number,
    maxNodes: number,
    maxEdges: number,
  ) =>
    [
      'api',
      userId,
      'family-branches',
      treeId,
      'branch-graph',
      focusMemberId ?? 'roots',
      depth,
      maxNodes,
      maxEdges,
    ] as const,
};

/**
 * Lightweight probe (`size=20`, `status=ACTIVE`) used on `/tree` to know whether the tree already has
 * anchored ACTIVE branches (so large trees auto-open in collapsed branch view) while falling back
 * silently if running against an older BE without V44 (`404`).
 */
export function useTreeActiveBranchesProbe(treeId: number) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: branchKeys.probe(userId, treeId),
    queryFn: async ({ signal }) => {
      try {
        const page = await branchesRepository.list(
          treeId,
          { status: 'ACTIVE', page: 0, size: 20 },
          signal,
        );
        return {
          supported: true,
          activeCount: page.totalElements,
          anchoredCount: page.content.filter((b) => b.rootMemberId !== null).length,
          sample: page.content,
        };
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          return { supported: false, activeCount: 0, anchoredCount: 0, sample: [] };
        }
        throw error;
      }
    },
    retry: false,
    staleTime: 15_000,
  });
}

export function useTreeBranchesPage(
  treeId: number,
  options: {
    status: BranchStatus | 'all';
    parentBranchId: number | null;
    page: number;
    size?: number;
    enabled?: boolean;
  },
) {
  const { userId } = useApiClan();
  const size = options.size ?? 20;
  return useQuery({
    queryKey: branchKeys.list(
      userId,
      treeId,
      options.status,
      options.parentBranchId,
      options.page,
      size,
    ),
    queryFn: ({ signal }) =>
      branchesRepository.list(
        treeId,
        {
          status: options.status === 'all' ? undefined : options.status,
          parentBranchId: options.parentBranchId,
          page: options.page,
          size,
        },
        signal,
      ),
    enabled: options.enabled ?? true,
    retry: false,
    staleTime: 10_000,
  });
}

export function useAllTreeBranches(
  treeId: number,
  status: BranchStatus | 'all' = 'all',
  enabled = true,
) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: branchKeys.allOfTree(userId, treeId, status),
    queryFn: ({ signal }) =>
      branchesRepository.listAll(treeId, status === 'all' ? undefined : status, signal),
    enabled,
    retry: false,
    staleTime: 15_000,
  });
}

export function useTreeBranchDetail(treeId: number, branchId: number | null, enabled = true) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: branchKeys.detail(userId, treeId, branchId ?? 0),
    queryFn: ({ signal }) => branchesRepository.detail(treeId, branchId!, signal),
    enabled: enabled && branchId !== null && branchId > 0,
    retry: false,
    staleTime: 10_000,
  });
}

export type UseBranchGraphControllerOptions = {
  treeId: number;
  enabled: boolean;
  focusMemberId: number | null;
  selectedMemberId?: number | null;
  overviewDepth?: number;
  expandDepth?: number;
  maxNodes?: number;
  maxEdges?: number;
  memberExpandLimit?: number;
  /** A dedicated branch view uses its graph as the base, not a whole-tree overview. */
  rootBranchId?: number | null;
};

/**
 * Manages `/branch-graph` overview, root cursor pagination (`afterRootId`), interactive
 * `/branches/{branchId}/graph` slice expansion/collapse, and per-member relationship continuation
 * (`/branch-graph/members/{memberId}/expand`) with strict session/scope isolation,
 * `AbortController` cancellation, `403`/`404` cache purge, and `graph.version` consistency.
 */
export function useBranchGraphController({
  treeId,
  enabled,
  focusMemberId,
  selectedMemberId = null,
  overviewDepth = DEFAULT_BRANCH_OVERVIEW_DEPTH,
  expandDepth = DEFAULT_BRANCH_EXPAND_DEPTH,
  maxNodes = DEFAULT_BRANCH_MAX_NODES,
  maxEdges = DEFAULT_BRANCH_MAX_EDGES,
  memberExpandLimit = DEFAULT_MEMBER_EXPAND_LIMIT,
  rootBranchId = null,
}: UseBranchGraphControllerOptions) {
  const { userId, refresh } = useApiClan();
  const client = useQueryClient();
  const scopeSignature = `${userId}:${treeId}:${rootBranchId ?? 'overview'}:${focusMemberId ?? 'roots'}:${overviewDepth}:${expandDepth}:${maxNodes}:${maxEdges}`;

  const overviewKey = [
    ...branchKeys.overviewGraph(userId, treeId, focusMemberId, overviewDepth, maxNodes, maxEdges),
    rootBranchId ?? 'overview',
  ];
  const overviewQuery = useQuery({
    queryKey: overviewKey,
    queryFn: ({ signal }) =>
      rootBranchId === null
        ? branchesRepository.overviewGraph(
            treeId,
            { focusMemberId, depth: overviewDepth, maxNodes, maxEdges },
            signal,
          )
        : branchesRepository.expandBranchGraph(
            treeId,
            rootBranchId,
            { depth: overviewDepth, maxNodes, maxEdges },
            signal,
          ),
    enabled,
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });

  const [canvasState, setCanvasState] = useState<{
    scope: string;
    state: BranchCanvasState;
  } | null>(null);
  const [expandingIds, setExpandingIds] = useState<ReadonlySet<number>>(() => new Set());
  const [expandingMemberKeys, setExpandingMemberKeys] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [loadingMoreRoots, setLoadingMoreRoots] = useState(false);
  const [sliceNotice, setSliceNotice] = useState<string | null>(null);
  const [sliceError, setSliceError] = useState<unknown>(null);

  const generationRef = useRef(0);
  const inflightBranchesRef = useRef<Map<number, AbortController>>(new Map());
  const inflightMembersRef = useRef<
    Map<string, { controller: AbortController; openedFrom: number | null }>
  >(new Map());
  const inflightRootsRef = useRef<AbortController | null>(null);
  const stateRef = useRef<BranchCanvasState | null>(null);
  const projectedRef = useRef<ProjectedBranchCanvas | null>(null);

  const abortAllInflight = useCallback(() => {
    for (const controller of inflightBranchesRef.current.values()) {
      controller.abort();
    }
    inflightBranchesRef.current.clear();
    setExpandingIds(new Set());

    for (const entry of inflightMembersRef.current.values()) {
      entry.controller.abort();
    }
    inflightMembersRef.current.clear();
    setExpandingMemberKeys(new Set());

    if (inflightRootsRef.current) {
      inflightRootsRef.current.abort();
      inflightRootsRef.current = null;
    }
    setLoadingMoreRoots(false);
  }, []);

  // Reset slices & cancel in-flight requests whenever scope or enabled flag changes.
  useEffect(() => {
    generationRef.current += 1;
    abortAllInflight();
    setSliceError(null);
    setSliceNotice(null);
    setCanvasState(null);
    return () => {
      abortAllInflight();
    };
  }, [abortAllInflight, enabled, scopeSignature]);

  // A rejected base read invalidates every expanded slice, even if its version is unchanged.
  useEffect(() => {
    if (!overviewQuery.isError) return;
    generationRef.current += 1;
    abortAllInflight();
    setCanvasState(null);
  }, [overviewQuery.isError, abortAllInflight]);

  // Sync overview data into the slice state machine; discard stale slices if tree version changed.
  useEffect(() => {
    if (!enabled || overviewQuery.isError || !overviewQuery.data) return;
    setCanvasState((prev) => {
      if (
        prev &&
        prev.scope === scopeSignature &&
        prev.state.overview.graph.version === overviewQuery.data.graph.version
      ) {
        if (prev.state.overview === overviewQuery.data) return prev;
        return {
          scope: scopeSignature,
          state: { ...prev.state, overview: overviewQuery.data },
        };
      }
      return {
        scope: scopeSignature,
        state: createBranchCanvasState(treeId, overviewQuery.data),
      };
    });
  }, [enabled, overviewQuery.data, overviewQuery.isError, scopeSignature, treeId]);

  const effectiveState = useMemo(() => {
    if (!enabled || overviewQuery.isError || !overviewQuery.data) return null;
    if (
      canvasState &&
      canvasState.scope === scopeSignature &&
      canvasState.state.overview.graph.version === overviewQuery.data.graph.version
    ) {
      return canvasState.state;
    }
    return createBranchCanvasState(treeId, overviewQuery.data);
  }, [canvasState, enabled, overviewQuery.data, overviewQuery.isError, scopeSignature, treeId]);

  stateRef.current = effectiveState;

  const projected = useMemo(
    () => (effectiveState ? projectBranchCanvas(effectiveState, selectedMemberId) : null),
    [effectiveState, selectedMemberId],
  );
  projectedRef.current = projected;

  /**
   * Discards all slices and stale cursors and reloads fresh `/branch-graph` overview.
   * Never reuses old relationship or root cursors on the new tree version (spec §8 & §9).
   */
  const resyncFreshOverview = useCallback(
    async (startGen: number, startEpoch: number, noticeMessage: string) => {
      abortAllInflight();
      setSliceNotice('Dữ liệu cây gia phả vừa có cập nhật mới; đang đồng bộ lại tổng quan…');
      const refreshed = await overviewQuery.refetch();
      if (
        generationRef.current !== startGen ||
        tokenSessionEpoch() !== startEpoch ||
        !refreshed.data
      ) {
        return null;
      }
      const freshBase = createBranchCanvasState(treeId, refreshed.data);
      setCanvasState({ scope: scopeSignature, state: freshBase });
      stateRef.current = freshBase;
      setSliceNotice(noticeMessage);
      return { refreshed: refreshed.data, freshBase };
    },
    [abortAllInflight, overviewQuery, scopeSignature, treeId],
  );

  /**
   * Purges cached branch/graph data when access is revoked (`403`) or a resource is no longer
   * readable (`404`) so hidden data is never restored from cache (spec §8 & §9).
   */
  const purgeRevokedOrMissingCache = useCallback(
    async (error: ApiError) => {
      abortAllInflight();
      setCanvasState(null);
      const overviewKey = [
        ...branchKeys.overviewGraph(
          userId,
          treeId,
          focusMemberId,
          overviewDepth,
          maxNodes,
          maxEdges,
        ),
        rootBranchId ?? 'overview',
      ];
      client.removeQueries({
        predicate: (query) => {
          const key = query.queryKey;
          const isTreeBranchCache =
            key[0] === 'api' &&
            key[1] === userId &&
            key[2] === 'family-branches' &&
            key[3] === treeId;
          if (!isTreeBranchCache) return false;
          // Keep the active overview query observer mounted so `overviewQuery.refetch()` updates screen.
          return JSON.stringify(key) !== JSON.stringify(overviewKey);
        },
      });
      if (error.status === 403) {
        refresh();
      }
      void overviewQuery.refetch();
    },
    [
      abortAllInflight,
      client,
      focusMemberId,
      maxEdges,
      maxNodes,
      overviewDepth,
      overviewQuery,
      rootBranchId,
      refresh,
      treeId,
      userId,
    ],
  );

  const expandBranch = useCallback(
    async (branchId: number, openedFrom: number | null) => {
      if (!enabled || inflightBranchesRef.current.has(branchId)) return;
      const initial = stateRef.current;
      if (!initial) return;
      const startGen = generationRef.current;
      const startEpoch = tokenSessionEpoch();
      const controller = new AbortController();
      inflightBranchesRef.current.set(branchId, controller);
      setExpandingIds((prev) => new Set([...prev, branchId]));
      setSliceError(null);

      try {
        const slice = await branchesRepository.expandBranchGraph(
          treeId,
          branchId,
          {
            depth: expandDepth,
            maxNodes,
            maxEdges,
            expectedVersion: initial.overview.graph.version,
          },
          controller.signal,
        );
        if (
          controller.signal.aborted ||
          generationRef.current !== startGen ||
          tokenSessionEpoch() !== startEpoch
        ) {
          return;
        }
        const current = stateRef.current;
        if (!current) return;

        const outcome = applyExpandedBranchSlice(current, branchId, openedFrom, slice);
        if (outcome.kind === 'applied') {
          setCanvasState({ scope: scopeSignature, state: outcome.state });
          setSliceNotice(null);
        } else if (outcome.kind === 'version-mismatch') {
          const resynced = await resyncFreshOverview(
            startGen,
            startEpoch,
            'Đã đồng bộ sơ đồ theo dữ liệu cây mới nhất.',
          );
          if (!resynced) return;
          const markerInFresh = resynced.refreshed.branches.find((m) => m.branchId === branchId);
          if (markerInFresh && markerInFresh.expandable) {
            const retrySlice = await branchesRepository.expandBranchGraph(treeId, branchId, {
              depth: expandDepth,
              maxNodes,
              maxEdges,
              expectedVersion: resynced.refreshed.graph.version,
            });
            if (
              generationRef.current === startGen &&
              tokenSessionEpoch() === startEpoch &&
              retrySlice.graph.version === resynced.refreshed.graph.version
            ) {
              const retried = applyExpandedBranchSlice(
                resynced.freshBase,
                branchId,
                null,
                retrySlice,
              );
              if (retried.kind === 'applied') {
                setCanvasState({ scope: scopeSignature, state: retried.state });
              }
            }
          }
        }
      } catch (error) {
        if (controller.signal.aborted || generationRef.current !== startGen) return;
        if (
          error instanceof ApiError &&
          error.status === 409 &&
          error.errorCode === 'VERSION_CONFLICT'
        ) {
          const resynced = await resyncFreshOverview(
            startGen,
            startEpoch,
            'Đã đồng bộ sơ đồ theo dữ liệu cây mới nhất.',
          );
          if (resynced) {
            const markerInFresh = resynced.refreshed.branches.find((m) => m.branchId === branchId);
            if (markerInFresh && markerInFresh.expandable) {
              try {
                const retrySlice = await branchesRepository.expandBranchGraph(treeId, branchId, {
                  depth: expandDepth,
                  maxNodes,
                  maxEdges,
                  expectedVersion: resynced.refreshed.graph.version,
                });
                if (
                  generationRef.current === startGen &&
                  tokenSessionEpoch() === startEpoch &&
                  retrySlice.graph.version === resynced.refreshed.graph.version
                ) {
                  const retried = applyExpandedBranchSlice(
                    resynced.freshBase,
                    branchId,
                    null,
                    retrySlice,
                  );
                  if (retried.kind === 'applied') {
                    setCanvasState({ scope: scopeSignature, state: retried.state });
                  }
                }
              } catch (retryErr) {
                setSliceError(retryErr);
              }
            }
          }
          return;
        }
        setSliceError(error);
        if (error instanceof ApiError && (error.status === 403 || error.status === 404)) {
          await purgeRevokedOrMissingCache(error);
        } else if (error instanceof ApiError && error.status === 409) {
          await client.invalidateQueries({ queryKey: branchKeys.treeRoot(userId, treeId) });
          void overviewQuery.refetch();
        }
      } finally {
        if (inflightBranchesRef.current.get(branchId) === controller) {
          inflightBranchesRef.current.delete(branchId);
        }
        setExpandingIds((prev) => {
          if (!prev.has(branchId)) return prev;
          const next = new Set(prev);
          next.delete(branchId);
          return next;
        });
      }
    },
    [
      client,
      enabled,
      expandDepth,
      maxEdges,
      maxNodes,
      overviewQuery,
      purgeRevokedOrMissingCache,
      resyncFreshOverview,
      scopeSignature,
      treeId,
      userId,
    ],
  );

  const expandMemberContinuation = useCallback(
    async (memberId: number, kind: MemberExpansionKind) => {
      const key = memberCursorKey(memberId, kind);
      if (!enabled || inflightMembersRef.current.has(key)) return;
      const current = stateRef.current;
      const currentProjected = projectedRef.current;
      if (!current || !currentProjected) return;

      const cont = currentProjected.continuationsByMember.get(memberId);
      const cursor =
        kind === 'CHILDREN'
          ? (cont?.childrenAfterRelationshipId ?? null)
          : (cont?.partnersAfterRelationshipId ?? null);
      // Note: `0` is a valid cursor — only `null` means there is nothing to expand!
      if (cursor === null) return;

      const openedFrom = cont?.sourceSliceId ?? null;
      const startGen = generationRef.current;
      const startEpoch = tokenSessionEpoch();
      const controller = new AbortController();
      inflightMembersRef.current.set(key, { controller, openedFrom });
      setExpandingMemberKeys((prev) => new Set([...prev, key]));
      setSliceError(null);

      try {
        const slice = await branchesRepository.expandMemberGraph(
          treeId,
          memberId,
          {
            kind,
            expectedVersion: current.overview.graph.version,
            afterRelationshipId: cursor,
            limit: memberExpandLimit,
          },
          controller.signal,
        );
        if (
          controller.signal.aborted ||
          generationRef.current !== startGen ||
          tokenSessionEpoch() !== startEpoch
        ) {
          return;
        }
        const latest = stateRef.current;
        if (!latest) return;

        const outcome = applyMemberExpansionSlice(
          latest,
          memberId,
          kind,
          cursor,
          openedFrom,
          slice,
        );
        if (outcome.kind === 'applied') {
          setCanvasState({ scope: scopeSignature, state: outcome.state });
          setSliceNotice(null);
        } else if (outcome.kind === 'version-mismatch') {
          await resyncFreshOverview(
            startGen,
            startEpoch,
            'Dữ liệu cây gia phả vừa thay đổi; đã bỏ vị trí tải cũ và làm mới tổng quan từ đầu.',
          );
        }
      } catch (error) {
        if (controller.signal.aborted || generationRef.current !== startGen) return;
        if (error instanceof ApiError && error.status === 409) {
          await resyncFreshOverview(
            startGen,
            startEpoch,
            'Dữ liệu cây gia phả vừa thay đổi; đã bỏ vị trí tải cũ và làm mới tổng quan từ đầu.',
          );
          return;
        }
        setSliceError(error);
        if (error instanceof ApiError && (error.status === 403 || error.status === 404)) {
          await purgeRevokedOrMissingCache(error);
        }
      } finally {
        if (inflightMembersRef.current.get(key)?.controller === controller) {
          inflightMembersRef.current.delete(key);
        }
        setExpandingMemberKeys((prev) => {
          if (!prev.has(key)) return prev;
          const next = new Set(prev);
          next.delete(key);
          return next;
        });
      }
    },
    [
      enabled,
      memberExpandLimit,
      purgeRevokedOrMissingCache,
      resyncFreshOverview,
      scopeSignature,
      treeId,
    ],
  );

  const loadMoreRoots = useCallback(async () => {
    if (!enabled || inflightRootsRef.current !== null || focusMemberId !== null) return;
    const current = stateRef.current;
    const currentProjected = projectedRef.current;
    if (!current || !currentProjected) return;
    const afterRootId = currentProjected.nextRootAfterId;
    if (afterRootId === null || afterRootId <= 0) return;

    const startGen = generationRef.current;
    const startEpoch = tokenSessionEpoch();
    const controller = new AbortController();
    inflightRootsRef.current = controller;
    setLoadingMoreRoots(true);
    setSliceError(null);

    try {
      const pageSlice = await branchesRepository.overviewGraph(
        treeId,
        {
          depth: overviewDepth,
          maxNodes,
          maxEdges,
          expectedVersion: current.overview.graph.version,
          afterRootId,
        },
        controller.signal,
      );
      if (
        controller.signal.aborted ||
        generationRef.current !== startGen ||
        tokenSessionEpoch() !== startEpoch
      ) {
        return;
      }
      const latest = stateRef.current;
      if (!latest) return;

      const outcome = applyRootPageSlice(latest, afterRootId, pageSlice);
      if (outcome.kind === 'applied') {
        setCanvasState({ scope: scopeSignature, state: outcome.state });
        setSliceNotice(null);
      } else if (outcome.kind === 'version-mismatch') {
        await resyncFreshOverview(
          startGen,
          startEpoch,
          'Dữ liệu cây gia phả vừa thay đổi; đã làm mới lại danh sách các nhánh gốc.',
        );
      }
    } catch (error) {
      if (controller.signal.aborted || generationRef.current !== startGen) return;
      if (error instanceof ApiError && error.status === 409) {
        await resyncFreshOverview(
          startGen,
          startEpoch,
          'Dữ liệu cây gia phả vừa thay đổi; đã làm mới lại danh sách các nhánh gốc.',
        );
        return;
      }
      setSliceError(error);
      if (error instanceof ApiError && (error.status === 403 || error.status === 404)) {
        await purgeRevokedOrMissingCache(error);
      }
    } finally {
      if (inflightRootsRef.current === controller) {
        inflightRootsRef.current = null;
      }
      setLoadingMoreRoots(false);
    }
  }, [
    enabled,
    focusMemberId,
    maxEdges,
    maxNodes,
    overviewDepth,
    purgeRevokedOrMissingCache,
    resyncFreshOverview,
    scopeSignature,
    treeId,
  ]);

  const collapseBranch = useCallback(
    (branchId: number) => {
      const current = stateRef.current;
      if (!current) return;
      const { state: nextState, removedBranchIds } = collapseBranchSlice(current, branchId);
      const removedSet = new Set(removedBranchIds);
      for (const id of removedBranchIds) {
        const ctrl = inflightBranchesRef.current.get(id);
        if (ctrl) {
          ctrl.abort();
          inflightBranchesRef.current.delete(id);
        }
      }
      const abortedMemberKeys: string[] = [];
      for (const [mKey, entry] of inflightMembersRef.current) {
        if (entry.openedFrom !== null && removedSet.has(entry.openedFrom)) {
          entry.controller.abort();
          inflightMembersRef.current.delete(mKey);
          abortedMemberKeys.push(mKey);
        }
      }
      if (removedBranchIds.length > 0) {
        setExpandingIds((prev) => {
          const next = new Set(prev);
          for (const id of removedBranchIds) next.delete(id);
          return next;
        });
        if (abortedMemberKeys.length > 0) {
          setExpandingMemberKeys((prev) => {
            const next = new Set(prev);
            for (const mKey of abortedMemberKeys) next.delete(mKey);
            return next;
          });
        }
        setCanvasState({ scope: scopeSignature, state: nextState });
      }
    },
    [scopeSignature],
  );

  const collapseAll = useCallback(() => {
    abortAllInflight();
    const current = stateRef.current;
    if (!current) return;
    setCanvasState({ scope: scopeSignature, state: collapseAllBranchSlices(current) });
  }, [abortAllInflight, scopeSignature]);

  const toggleBranchMarker = useCallback(
    (branchId: number) => {
      const marker = projected?.markersByBranch.get(branchId);
      if (!marker) return;
      if (marker.isOpen) {
        collapseBranch(branchId);
      } else if (marker.canExpand) {
        void expandBranch(branchId, marker.sourceSliceId);
      }
    },
    [collapseBranch, expandBranch, projected],
  );

  return {
    overviewQuery,
    projected,
    expandingIds,
    expandingMemberKeys,
    loadingMoreRoots,
    sliceNotice,
    sliceError,
    clearSliceError: () => setSliceError(null),
    expandBranch,
    expandMemberContinuation,
    loadMoreRoots,
    collapseBranch,
    collapseAll,
    toggleBranchMarker,
  };
}
