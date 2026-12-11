import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useApiClan } from '@/features/backend-workspace/clan-context';
import { heritageRepository as repository } from './repository';

/** Every read of the library is scoped to the signed-in account and the clan being viewed. */
const base = (userId: string, clanId: number) => ['api', userId, 'heritage', clanId] as const;

export function useAlbums(
  clanId: number,
  page: number,
  keyword: string,
  branchId?: number,
  unassigned = false,
) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: [...base(userId, clanId), 'albums', page, keyword, branchId, unassigned],
    queryFn: ({ signal }) =>
      repository.albums(clanId, { page, keyword, branchId, unassigned }, signal),
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchInterval: 4 * 60_000,
  });
}

/** Albums to move a file into (the first hundred, newest first). */
export function useAlbumChoices(clanId: number, enabled: boolean) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: [...base(userId, clanId), 'album-choices'],
    queryFn: ({ signal }) => repository.albums(clanId, { page: 0, size: 100 }, signal),
    enabled,
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchInterval: 4 * 60_000,
  });
}

export function useAlbum(clanId: number, albumId: number, page: number, enabled = true) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: [...base(userId, clanId), 'album', albumId, page],
    queryFn: ({ signal }) => repository.album(clanId, albumId, page, signal),
    enabled,
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchInterval: 4 * 60_000,
  });
}

export function useMemberMedia(clanId: number, memberId: number, page: number) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: [...base(userId, clanId), 'member', memberId, page],
    queryFn: ({ signal }) => repository.memberMedia(clanId, memberId, page, signal),
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchInterval: 4 * 60_000,
  });
}

/** After a change every library screen of this clan reads the server again. */
export function useRefreshHeritage(clanId: number, includeAssets = true) {
  const client = useQueryClient();
  const { userId } = useApiClan();
  return useCallback(
    () =>
      client.invalidateQueries({
        queryKey: base(userId, clanId),
        predicate: (query) => includeAssets || query.queryKey[4] !== 'asset',
      }),
    [client, userId, clanId, includeAssets],
  );
}

export function useReadableAsset(clanId: number, assetId: number) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: [...base(userId, clanId), 'asset', assetId],
    queryFn: ({ signal }) => repository.asset(clanId, assetId, signal),
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchInterval: 30_000,
  });
}
