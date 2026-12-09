import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/shared/api/client';
import { tokenSessionEpoch } from '@/shared/api/token-session';
import { useApiClan } from '@/features/backend-workspace/clan-context';
import {
  applyExpandedBranchSlice,
  collapseAllBranchSlices,
  collapseBranchSlice,
  createBranchCanvasState,
  projectBranchCanvas,
  type BranchCanvasState,
} from './branch-graph-state';
import {
  DEFAULT_BRANCH_EXPAND_DEPTH,
  DEFAULT_BRANCH_MAX_EDGES,
  DEFAULT_BRANCH_MAX_NODES,
  DEFAULT_BRANCH_OVERVIEW_DEPTH,
  type BranchStatus,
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
  overviewDepth?: number;
  expandDepth?: number;
  maxNodes?: number;
  maxEdges?: number;
};

/**
 * Manages `/branch-graph` overview + interactive `/branches/{branchId}/graph` slice expansion/collapse
 * with strict session/scope isolation, `AbortController` cancellation, and `graph.version` consistency.
 */
export function useBranchGraphController({
  treeId,
  enabled,
  focusMemberId,
  overviewDepth = DEFAULT_BRANCH_OVERVIEW_DEPTH,
  expandDepth = DEFAULT_BRANCH_EXPAND_DEPTH,
  maxNodes = DEFAULT_BRANCH_MAX_NODES,
  maxEdges = DEFAULT_BRANCH_MAX_EDGES,
}: UseBranchGraphControllerOptions) {
  const { userId } = useApiClan();
  const client = useQueryClient();
  const scopeSignature = `${userId}:${treeId}:${focusMemberId ?? 'roots'}:${overviewDepth}:${expandDepth}:${maxNodes}:${maxEdges}`;

  const overviewQuery = useQuery({
    queryKey: branchKeys.overviewGraph(
      userId,
      treeId,
      focusMemberId,
      overviewDepth,
      maxNodes,
      maxEdges,
    ),
    queryFn: ({ signal }) =>
      branchesRepository.overviewGraph(
        treeId,
        { focusMemberId, depth: overviewDepth, maxNodes, maxEdges },
        signal,
      ),
    enabled,
    retry: false,
    staleTime: 15_000,
  });

  const [canvasState, setCanvasState] = useState<{
    scope: string;
    state: BranchCanvasState;
  } | null>(null);
  const [expandingIds, setExpandingIds] = useState<ReadonlySet<number>>(() => new Set());
  const [sliceNotice, setSliceNotice] = useState<string | null>(null);
  const [sliceError, setSliceError] = useState<unknown>(null);

  const generationRef = useRef(0);
  const inflightRef = useRef<Map<number, AbortController>>(new Map());
  const pendingReopenRef = useRef<number | null>(null);
  const stateRef = useRef<BranchCanvasState | null>(null);

  const abortAllInflight = useCallback(() => {
    for (const controller of inflightRef.current.values()) {
      controller.abort();
    }
    inflightRef.current.clear();
    setExpandingIds(new Set());
  }, []);

  // Reset slices & cancel in-flight slice requests whenever scope or enabled flag changes.
  useEffect(() => {
    generationRef.current += 1;
    abortAllInflight();
    pendingReopenRef.current = null;
    setSliceError(null);
    setSliceNotice(null);
    setCanvasState(null);
    return () => {
      abortAllInflight();
    };
  }, [abortAllInflight, enabled, scopeSignature]);

  // Sync overview data into the slice state machine; discard stale slices if tree version changed.
  useEffect(() => {
    if (!enabled || !overviewQuery.data) return;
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
  }, [enabled, overviewQuery.data, scopeSignature, treeId]);

  const effectiveState = useMemo(() => {
    if (!enabled || !overviewQuery.data) return null;
    if (
      canvasState &&
      canvasState.scope === scopeSignature &&
      canvasState.state.overview.graph.version === overviewQuery.data.graph.version
    ) {
      return canvasState.state;
    }
    return createBranchCanvasState(treeId, overviewQuery.data);
  }, [canvasState, enabled, overviewQuery.data, scopeSignature, treeId]);

  stateRef.current = effectiveState;

  const projected = useMemo(
    () => (effectiveState ? projectBranchCanvas(effectiveState) : null),
    [effectiveState],
  );

  const expandBranch = useCallback(
    async (branchId: number, openedFrom: number | null) => {
      if (!enabled || inflightRef.current.has(branchId)) return;
      const startGen = generationRef.current;
      const startEpoch = tokenSessionEpoch();
      const controller = new AbortController();
      inflightRef.current.set(branchId, controller);
      setExpandingIds((prev) => new Set([...prev, branchId]));
      setSliceError(null);

      try {
        const slice = await branchesRepository.expandBranchGraph(
          treeId,
          branchId,
          { depth: expandDepth, maxNodes, maxEdges },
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
          // Tree version changed: discard old slices, reload overview, then re-open if still valid.
          abortAllInflight();
          pendingReopenRef.current = branchId;
          setSliceNotice(
            'Dữ liệu cây gia phả vừa có cập nhật mới; đang đồng bộ lại tổng quan các chi…',
          );
          const refreshed = await overviewQuery.refetch();
          if (
            generationRef.current !== startGen ||
            tokenSessionEpoch() !== startEpoch ||
            !refreshed.data
          ) {
            return;
          }
          const freshBase = createBranchCanvasState(treeId, refreshed.data);
          setCanvasState({ scope: scopeSignature, state: freshBase });
          stateRef.current = freshBase;
          const markerInFresh = refreshed.data.branches.find((m) => m.branchId === branchId);
          if (markerInFresh && markerInFresh.expandable) {
            const retrySlice = await branchesRepository.expandBranchGraph(treeId, branchId, {
              depth: expandDepth,
              maxNodes,
              maxEdges,
            });
            if (
              generationRef.current === startGen &&
              tokenSessionEpoch() === startEpoch &&
              retrySlice.graph.version === refreshed.data.graph.version
            ) {
              const retried = applyExpandedBranchSlice(freshBase, branchId, null, retrySlice);
              if (retried.kind === 'applied') {
                setCanvasState({ scope: scopeSignature, state: retried.state });
              }
            }
          }
          setSliceNotice('Đã đồng bộ sơ đồ theo dữ liệu cây mới nhất.');
        }
      } catch (error) {
        if (controller.signal.aborted || generationRef.current !== startGen) return;
        setSliceError(error);
        if (error instanceof ApiError && [403, 404, 409].includes(error.status)) {
          // Remove stale cached state on permission loss, missing branch, or non-expandable branch.
          await client.invalidateQueries({ queryKey: branchKeys.treeRoot(userId, treeId) });
          void overviewQuery.refetch();
        }
      } finally {
        if (inflightRef.current.get(branchId) === controller) {
          inflightRef.current.delete(branchId);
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
      abortAllInflight,
      client,
      enabled,
      expandDepth,
      maxEdges,
      maxNodes,
      overviewQuery,
      scopeSignature,
      treeId,
      userId,
    ],
  );

  const collapseBranch = useCallback(
    (branchId: number) => {
      const current = stateRef.current;
      if (!current) return;
      const { state: nextState, removedBranchIds } = collapseBranchSlice(current, branchId);
      for (const id of removedBranchIds) {
        const ctrl = inflightRef.current.get(id);
        if (ctrl) {
          ctrl.abort();
          inflightRef.current.delete(id);
        }
      }
      if (removedBranchIds.length > 0) {
        setExpandingIds((prev) => {
          const next = new Set(prev);
          for (const id of removedBranchIds) next.delete(id);
          return next;
        });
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
    sliceNotice,
    sliceError,
    clearSliceError: () => setSliceError(null),
    expandBranch,
    collapseBranch,
    collapseAll,
    toggleBranchMarker,
  };
}
