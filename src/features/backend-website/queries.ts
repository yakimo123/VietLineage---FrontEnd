import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, isUnavailableFeature } from '@/shared/api/client';
import { useApiClan } from '@/features/backend-workspace/clan-context';
import { preloadScreen } from '@/shared/lib/screen-preload';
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

const siteContentQuery = (userId: string, clanId: number) => ({
  queryKey: ['api', userId, 'site', clanId] as const,
  queryFn: async ({ signal }: { signal?: AbortSignal }) => {
    try {
      return await repository.content(clanId, signal);
    } catch (error) {
      if (isMissing(error)) return null;
      throw error;
    }
  },
});

/** What members read: only a published website answers; otherwise null. */
export function useSiteContent(clanId: number) {
  const { userId } = useApiClan();
  return useQuery({ ...siteContentQuery(userId, clanId), retry: false, staleTime: 30_000 });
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

const sitePostQuery = (userId: string, clanId: number, slug: string | null) => ({
  queryKey: ['api', userId, 'site-post', clanId, slug] as const,
  queryFn: ({ signal }: { signal?: AbortSignal }) => repository.contentPost(clanId, slug!, signal),
});

export function useSitePost(clanId: number, slug: string | null) {
  const { userId } = useApiClan();
  return useQuery({
    ...sitePostQuery(userId, clanId, slug),
    enabled: Boolean(slug),
    retry: false,
    staleTime: 30_000,
  });
}

/**
 * Warms a post on intent (with the clan page it opens in), so it opens ready and its title can
 * travel from the card.
 */
export function useSitePostIntent(clanId: number) {
  const client = useQueryClient();
  const { userId } = useApiClan();
  return (slug: string) => {
    preloadScreen('/website');
    void client.prefetchQuery({ ...siteContentQuery(userId, clanId), staleTime: 30_000 });
    void client.prefetchQuery({ ...sitePostQuery(userId, clanId, slug), staleTime: 30_000 });
  };
}

/**
 * What a refused guest read says about sharing: “unavailable” (503) means switched off; not
 * found, a limit or a refusal mean the guest address is served, so sharing is on. Anything else
 * (offline, a server fault) proves nothing and is rethrown.
 */
export function sharingFromRefusal(error: unknown) {
  if (isUnavailableFeature(error)) return false;
  if (error instanceof ApiError && [401, 403, 404, 429].includes(error.status)) return true;
  throw error;
}

/**
 * Whether the system lets the clan share its page outside the clan, read from the guest address
 * of the page itself. One light read, never retried, so it barely touches the guest limit.
 */
export function useSharingOpen(slug: string) {
  return useQuery({
    queryKey: ['website-sharing', slug],
    queryFn: async ({ signal }) => {
      try {
        await repository.publicSite(slug, undefined, signal);
        return true;
      } catch (error) {
        return sharingFromRefusal(error);
      }
    },
    retry: false,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });
}

/**
 * Owner list of guest access codes (metadata only: a code itself is shown once, at creation).
 * Guests use codes while the owner watches, so the counts are read again every half minute.
 */
export function useAccessCodes(clanId: number, enabled: boolean) {
  const { userId } = useApiClan();
  return useInfiniteQuery({
    queryKey: ['api', userId, 'website-codes', clanId],
    queryFn: ({ pageParam, signal }) => repository.codes(clanId, pageParam, signal),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.last ? undefined : last.pageNumber + 1),
    enabled,
    retry: false,
    staleTime: 10_000,
    refetchInterval: 30_000,
  });
}
