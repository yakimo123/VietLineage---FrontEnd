import { useInfiniteQuery, useQueries, useQuery } from '@tanstack/react-query';
import { useApiClan } from '@/features/backend-workspace/clan-context';
import { genealogyApi } from '@/features/backend-genealogy/queries';
import { backendReportsRepository as repository } from '../repository';

/** Reports this account sent (every clan; the server keeps the reporter's view only). */
export function useMyReports() {
  const { userId } = useApiClan();
  return useInfiniteQuery({
    queryKey: ['api', userId, 'reports', 'mine'],
    queryFn: ({ pageParam, signal }) => repository.mine(pageParam, undefined, signal),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.last ? undefined : last.pageNumber + 1),
    retry: false,
    staleTime: 15_000,
  });
}

/** What the reporter wrote, read per report; the list itself carries only the status. */
export function useReportDetails(reports: { id: number; version: number }[], clanId?: number) {
  const { userId } = useApiClan();
  const results = useQueries({
    queries: reports.map((report) => ({
      queryKey: ['api', userId, 'report', clanId ?? 'mine', report.id, report.version],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        repository.detail(report.id, clanId, signal),
      retry: false,
      staleTime: 30_000,
    })),
  });
  return new Map(reports.map((report, index) => [report.id, results[index]]));
}

/** Reports about the clan, for its owner. */
export function useReportQueue(clanId: number, enabled: boolean) {
  const { userId } = useApiClan();
  return useInfiniteQuery({
    queryKey: ['api', userId, 'reports', 'queue', clanId],
    queryFn: ({ pageParam, signal }) => repository.queue(clanId, pageParam, undefined, signal),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.last ? undefined : last.pageNumber + 1),
    enabled,
    retry: false,
    staleTime: 15_000,
  });
}

/** Proposals of the tree; members receive only their own from the server. */
export function useTreeProposals(treeId: number | undefined) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: ['api', userId, 'proposals-all', treeId],
    queryFn: ({ signal }) => genealogyApi.proposals(treeId!, 0, signal),
    enabled: Boolean(treeId),
    retry: false,
    staleTime: 15_000,
  });
}
