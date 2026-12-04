import { useMemo } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiDataRequest } from '@/shared/api/client';
import { pageSchema } from '@/features/backend-workspace/model';
import { useApiClan } from '@/features/backend-workspace/clan-context';
import {
  genealogyApi,
  useTreeGraph,
  type MemberSearchFilters,
} from '@/features/backend-genealogy/queries';
import { genealogyRepository } from '@/features/backend-genealogy/repository';
import { evidenceSchema, serverId } from '@/features/backend-genealogy/model';
import { treeGenerations } from '@/features/backend-genealogy/generations';

export const MEMBERS_PAGE_SIZE = 20;

/** One page of the server search; the previous page stays on screen while the next loads. */
export function useMemberSearch(
  treeId: number | undefined,
  filters: MemberSearchFilters,
  page: number,
  size = MEMBERS_PAGE_SIZE,
) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: ['api', userId, 'member-search', treeId, filters, page, size],
    queryFn: ({ signal }) => genealogyApi.search(treeId!, filters, page, size, signal),
    enabled: Boolean(treeId),
    placeholderData: keepPreviousData,
    retry: false,
    staleTime: 15_000,
  });
}

export function useMemberProfile(treeId: number | undefined, memberId: number | undefined) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: ['api', userId, 'member', treeId, memberId],
    queryFn: ({ signal }) => genealogyRepository.member(treeId!, memberId!, signal),
    enabled: Boolean(treeId && memberId),
    retry: false,
    staleTime: 10_000,
  });
}

/** Sources recorded for one profile (owner sees restricted ones too). */
export function useMemberEvidence(treeId: number | undefined, memberId: number | undefined) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: ['api', userId, 'member-evidence', treeId, memberId],
    queryFn: ({ signal }) =>
      apiDataRequest(
        `/family-trees/${serverId.parse(treeId)}/evidence?memberId=${serverId.parse(memberId)}&page=0&size=20`,
        pageSchema(evidenceSchema),
        { signal },
      ),
    enabled: Boolean(treeId && memberId),
    retry: false,
    staleTime: 30_000,
  });
}

/**
 * The whole drawn tree with its “Đời” numbering, shared by the list, profile and lookups.
 * An archived person and their links are only in it when asked for (clan owner only).
 */
export function useTreeFacts(treeId: number | undefined, includeArchived = false) {
  const graph = useTreeGraph(treeId, null, { includeArchived });
  const facts = useMemo(() => {
    if (!graph.data) return undefined;
    return {
      graph: graph.data,
      generations: treeGenerations(graph.data),
      byId: new Map(graph.data.nodes.map((node) => [node.id, node])),
    };
  }, [graph.data]);
  // A clan without a family tree has nothing to wait for (the disabled read stays "pending").
  return { ...graph, isPending: treeId !== undefined && graph.isPending, facts };
}

/** After a write every screen of this account reloads what it shows from the server. */
export function useRefreshClanData() {
  const client = useQueryClient();
  const { userId } = useApiClan();
  return () => client.invalidateQueries({ queryKey: ['api', userId] });
}
