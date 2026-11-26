import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useApiClan } from '@/features/backend-workspace/clan-context';
import { movingStatuses, type RestorationStatus } from './model';
import { restorationRepository as repository } from './repository';

/** Every read is scoped to the signed-in account and the clan being viewed. */
const base = (userId: string, clanId: number) => ['api', userId, 'restoration', clanId] as const;

export function useRestorationUsage(clanId: number, enabled: boolean, periodId?: number) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: [...base(userId, clanId), 'usage', periodId ?? null],
    queryFn: ({ signal }) => repository.usage(clanId, signal, periodId),
    enabled,
    retry: false,
    staleTime: 15_000,
  });
}

export function useRestorationRequests(
  clanId: number,
  page: number,
  enabled: boolean,
  status: '' | RestorationStatus = '',
) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: [...base(userId, clanId), 'requests', status, page],
    queryFn: ({ signal }) => repository.requests(clanId, page, signal, status),
    enabled,
    placeholderData: keepPreviousData,
    retry: false,
    staleTime: 5_000,
    // While the server may still move a request on its own, read the list again now and then.
    refetchInterval: (query) =>
      query.state.data?.content.some((request) => movingStatuses.has(request.status))
        ? 5_000
        : false,
  });
}

export function useRestorationRequestDetail(
  clanId: number,
  requestId: number | null,
  enabled: boolean,
) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: [...base(userId, clanId), 'request', requestId],
    queryFn: ({ signal }) => repository.requestDetail(clanId, requestId!, signal),
    enabled: enabled && requestId !== null,
    retry: false,
    staleTime: 3_000,
    refetchInterval: (query) =>
      query.state.data && movingStatuses.has(query.state.data.status) ? 4_000 : false,
  });
}

/** One picture of a request as a local object URL, released when it is no longer shown. */
export function useRestorationImage(
  clanId: number,
  requestId: number | null,
  which: 'original' | 'result',
  enabled: boolean,
) {
  const { userId } = useApiClan();
  const query = useQuery({
    queryKey: [...base(userId, clanId), 'image', requestId, which],
    queryFn: ({ signal }) => repository.image(clanId, requestId!, which, signal),
    enabled: enabled && requestId !== null,
    retry: false,
    staleTime: Infinity,
    gcTime: 60_000,
  });
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!query.data) {
      setUrl(null);
      return;
    }
    const next = URL.createObjectURL(query.data);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [query.data]);
  return { ...query, url };
}

/** After a change the usage and the list are read from the server again. */
export function useRefreshRestoration(clanId: number) {
  const client = useQueryClient();
  const { userId } = useApiClan();
  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: [...base(userId, clanId), 'usage'] }),
      client.invalidateQueries({ queryKey: [...base(userId, clanId), 'requests'] }),
      client.invalidateQueries({ queryKey: [...base(userId, clanId), 'request'] }),
    ]);
}
