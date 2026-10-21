import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { ApiError } from '@/shared/api/client';
import { useApiClan } from '@/features/backend-workspace/clan-context';
import { backendWebsiteRepository as repository } from './repository';

/** A missing website answers 404; that is “not created yet”, not a failure. */
export const isMissing = (error: unknown) => error instanceof ApiError && error.status === 404;

/** Owner view of the clan website (title, audience, publication state). */
export function useManagedWebsite(clanId: number, enabled = true) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: ['api', userId, 'website', clanId],
    queryFn: async ({ signal }) => {
      try {
        return await repository.detail(clanId, signal);
      } catch (error) {
        if (isMissing(error)) return null;
        throw error;
      }
    },
    enabled,
    retry: false,
    staleTime: 15_000,
  });
}

/** Owner list of posts, newest first, ten at a time. */
export function useManagedPosts(
  clanId: number,
  status: '' | 'DRAFT' | 'PUBLISHED' | 'HIDDEN',
  enabled = true,
) {
  const { userId } = useApiClan();
  return useInfiniteQuery({
    queryKey: ['api', userId, 'website-posts', clanId, status],
    queryFn: ({ pageParam, signal }) => repository.posts(clanId, pageParam, status, signal),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.last ? undefined : last.pageNumber + 1),
    enabled,
    retry: false,
    staleTime: 10_000,
  });
}

/** What members read: only a published website answers; otherwise null. */
export function useSiteContent(clanId: number) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: ['api', userId, 'site', clanId],
    queryFn: async ({ signal }) => {
      try {
        return await repository.content(clanId, signal);
      } catch (error) {
        if (isMissing(error)) return null;
        throw error;
      }
    },
    retry: false,
    staleTime: 30_000,
  });
}

export function useSitePosts(clanId: number, enabled: boolean) {
  const { userId } = useApiClan();
  return useInfiniteQuery({
    queryKey: ['api', userId, 'site-post-list', clanId],
    queryFn: ({ pageParam, signal }) => repository.contentPosts(clanId, pageParam, signal),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.last ? undefined : last.pageNumber + 1),
    enabled,
    retry: false,
    staleTime: 30_000,
  });
}

export function useSitePost(clanId: number, slug: string | null) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: ['api', userId, 'site-post', clanId, slug],
    queryFn: ({ signal }) => repository.contentPost(clanId, slug!, signal),
    enabled: Boolean(slug),
    retry: false,
    staleTime: 30_000,
  });
}
