import { keepPreviousData, useQueries, useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { apiDataRequest } from '@/shared/api/client';
import { pageSchema, graphSchema } from '@/features/backend-workspace/model';
import type { GraphDirection } from '@/features/backend-workspace/model';
import { useApiClan } from '@/features/backend-workspace/clan-context';
import {
  accountLinkSchema,
  historySchema,
  proposalSchema,
  searchPageSchema,
  serverId,
  siblingSchema,
} from './model';

const tree = (treeId: number) => `/family-trees/${serverId.parse(treeId)}`;

export type MemberSearchFilters = {
  q?: string;
  gender?: 'MALE' | 'FEMALE' | 'OTHER' | 'UNKNOWN';
  lifeStatus?: 'ALIVE' | 'DECEASED' | 'UNKNOWN' | 'MISSING';
  hometown?: string;
  birthYearFrom?: number;
  birthYearTo?: number;
  includeArchived?: boolean;
  /** Descendants of one person at a given number of steps (server-computed “Đời”). */
  generationOf?: { rootMemberId: number; steps: number };
};
export type GraphScope = { focusMemberId?: number; direction: GraphDirection; depth: number };

export const genealogyApi = {
  /**
   * Whole tree (or a focused neighbourhood) for drawing; the server caps very large trees.
   * `includeArchived` also returns archived people and their links, to the clan owner only.
   */
  graph(treeId: number, scope: GraphScope | null, signal?: AbortSignal, includeArchived = false) {
    const query = new URLSearchParams({ maxNodes: '500', maxEdges: '1500' });
    if (scope?.focusMemberId) {
      query.set('focusMemberId', String(serverId.parse(scope.focusMemberId)));
      query.set('direction', scope.direction);
      query.set('depth', String(scope.depth));
    } else {
      query.set('direction', 'FAMILY');
      query.set('depth', '20');
    }
    if (includeArchived) query.set('includeArchived', 'true');
    return apiDataRequest(`${tree(treeId)}/graph?${query}`, graphSchema, { signal }).then(
      (graph) => {
        if (graph.treeId !== treeId)
          throw new Error('Sơ đồ nhận về không thuộc cây gia phả đang xem. Hãy thử lại.');
        return graph;
      },
    );
  },
  search(
    treeId: number,
    filters: MemberSearchFilters,
    page: number,
    size = 20,
    signal?: AbortSignal,
  ) {
    const query = new URLSearchParams({ page: String(page), size: String(size) });
    if (filters.q?.trim()) query.set('q', filters.q.trim().slice(0, 255));
    if (filters.gender) query.set('gender', filters.gender);
    if (filters.lifeStatus) query.set('lifeStatus', filters.lifeStatus);
    if (filters.hometown?.trim()) query.set('hometown', filters.hometown.trim().slice(0, 255));
    if (filters.birthYearFrom) query.set('birthYearFrom', String(filters.birthYearFrom));
    if (filters.birthYearTo) query.set('birthYearTo', String(filters.birthYearTo));
    if (filters.includeArchived) query.set('includeArchived', 'true');
    if (filters.generationOf) {
      const { rootMemberId, steps } = filters.generationOf;
      query.set('rootMemberId', String(serverId.parse(rootMemberId)));
      query.set('generationFrom', String(steps));
      query.set('generationTo', String(steps));
      query.set('mode', 'FAMILY');
      query.set('maxDepth', String(Math.min(40, Math.max(20, steps))));
    }
    return apiDataRequest(`${tree(treeId)}/members/search?${query}`, searchPageSchema, { signal });
  },
  accountLinks(treeId: number, signal?: AbortSignal) {
    return apiDataRequest(
      `${tree(treeId)}/account-links?page=0&size=100`,
      pageSchema(accountLinkSchema),
      { signal },
    );
  },
  proposals(treeId: number, page: number, signal?: AbortSignal) {
    return apiDataRequest(
      `${tree(treeId)}/proposals?page=${page}&size=100`,
      pageSchema(proposalSchema),
      { signal },
    );
  },
  history(treeId: number, page: number, size: number, signal?: AbortSignal) {
    return apiDataRequest(
      `${tree(treeId)}/history?page=${page}&size=${size}`,
      pageSchema(historySchema),
      { signal },
    );
  },
  /** Every recorded older/younger assertion the account may read (a few pages at most). */
  async siblingOrders(treeId: number, signal?: AbortSignal) {
    const orders: z.infer<typeof siblingSchema>[] = [];
    for (let page = 0; page < 10; page++) {
      const result = await apiDataRequest(
        `${tree(treeId)}/sibling-orders?page=${page}&size=100`,
        pageSchema(siblingSchema),
        { signal },
      );
      orders.push(...result.content);
      if (result.last || !result.content.length) break;
    }
    return orders;
  },
};

/**
 * Older/younger assertions used to order siblings on the drawing. Optional: the tree is drawn
 * by birth year while they load or when they cannot be read.
 */
export function useSiblingOrders(treeId: number | undefined) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: ['api', userId, 'sibling-orders-all', treeId],
    queryFn: ({ signal }) => genealogyApi.siblingOrders(treeId!, signal),
    enabled: Boolean(treeId),
    retry: false,
    staleTime: 30_000,
  });
}

/** One tree's drawing; screens that read it this way share one answer. */
export const treeGraphQuery = (
  userId: string,
  treeId: number | undefined,
  scope: GraphScope | null = null,
  includeArchived = false,
) => ({
  queryKey: ['api', userId, 'graph', treeId, scope, includeArchived],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    genealogyApi.graph(treeId!, scope, signal, includeArchived),
  enabled: Boolean(treeId),
  retry: false,
  staleTime: 15_000,
});

export function useTreeGraph(
  treeId: number | undefined,
  scope: GraphScope | null = null,
  options: { keepShown?: boolean; includeArchived?: boolean } = {},
) {
  const { userId } = useApiClan();
  return useQuery({
    ...treeGraphQuery(userId, treeId, scope, options.includeArchived),
    // `keepShown`: a new scope, person or depth keeps the drawing on screen (marked as updating)
    // until the server answers. The tree page mounts one observer per tree and account, so the
    // drawing kept is always of the same tree.
    placeholderData: options.keepShown ? keepPreviousData : undefined,
  });
}
/** Profiles in a tree the account may read (server total, no client counting). */
export function useMemberTotal(treeId: number | undefined, filters: MemberSearchFilters = {}) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: ['api', userId, 'member-total', treeId, filters],
    queryFn: async ({ signal }) => {
      const page = await genealogyApi.search(treeId!, filters, 0, 1, signal);
      return page.totalElements ?? page.scopedTotalElements;
    },
    enabled: Boolean(treeId),
    retry: false,
    staleTime: 30_000,
  });
}
/**
 * Profiles across every tree of the clan the account may read: the dashboard's total, read from the
 * same cache entries (one server count per tree). Undefined until every tree has answered,
 * or when one could not be read.
 */
export function useClanMemberTotal(trees: readonly { id: number }[]) {
  const { userId } = useApiClan();
  const totals = useQueries({
    queries: trees.map((item) => ({
      queryKey: ['api', userId, 'member-total', item.id, {}],
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        const page = await genealogyApi.search(item.id, {}, 0, 1, signal);
        return page.totalElements ?? page.scopedTotalElements;
      },
      retry: false,
      staleTime: 30_000,
    })),
  });
  return totals.every((query) => query.isSuccess)
    ? totals.reduce((sum, query) => sum + (query.data ?? 0), 0)
    : undefined;
}
/** The genealogy profile linked to the signed-in account in this tree (confirmed links only). */
export function useMyProfileLink(treeId: number | undefined) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: ['api', userId, 'my-link', treeId],
    queryFn: async ({ signal }) => {
      const page = await genealogyApi.accountLinks(treeId!, signal);
      const me = Number(userId);
      return (
        page.content.find((link) => link.targetUserId === me && link.status === 'CONFIRMED') ?? null
      );
    },
    enabled: Boolean(treeId),
    retry: false,
    staleTime: 60_000,
  });
}
export function usePendingProposals(treeId: number | undefined, enabled = true) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: ['api', userId, 'pending-proposals', treeId],
    queryFn: async ({ signal }) => {
      const page = await genealogyApi.proposals(treeId!, 0, signal);
      return {
        pending: page.content.filter((proposal) => proposal.status === 'PENDING'),
        total: page.totalElements,
        complete: page.last,
      };
    },
    enabled: Boolean(treeId) && enabled,
    retry: false,
    staleTime: 30_000,
  });
}
export function useTreeHistory(treeId: number | undefined, size = 6, enabled = true) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: ['api', userId, 'history', treeId, size],
    queryFn: ({ signal }) => genealogyApi.history(treeId!, 0, size, signal),
    enabled: Boolean(treeId) && enabled,
    retry: false,
    staleTime: 30_000,
  });
}
export const memberIdSchema = z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER);
