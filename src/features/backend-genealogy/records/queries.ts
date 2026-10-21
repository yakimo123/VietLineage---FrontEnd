import { useQuery } from '@tanstack/react-query';
import { useApiClan } from '@/features/backend-workspace/clan-context';
import { genealogyRepository as repository } from '../repository';

/** Erasure requests the account may see: the owner sees all, others only their own. */
export function usePrivacyRequests(treeId: number) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: ['api', userId, 'privacy-requests', treeId],
    queryFn: ({ signal }) => repository.privacy(treeId, 0, signal),
    retry: false,
    staleTime: 20_000,
  });
}

/** Recorded birth order between children of the same parent. */
export function useSiblingOrders(treeId: number) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: ['api', userId, 'sibling-orders', treeId],
    queryFn: ({ signal }) => repository.siblings(treeId, 0, signal),
    retry: false,
    staleTime: 30_000,
  });
}

/** Profiles that look like the same person (owner only, for manual review). */
export function useDuplicateCandidates(treeId: number, memberId: number, enabled: boolean) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: ['api', userId, 'duplicate-candidates', treeId, memberId],
    queryFn: ({ signal }) => repository.duplicates(treeId, memberId, signal),
    enabled,
    retry: false,
    staleTime: 30_000,
  });
}

export function useDuplicateReviews(treeId: number, enabled: boolean) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: ['api', userId, 'duplicate-reviews', treeId],
    queryFn: ({ signal }) => repository.duplicateReviews(treeId, 0, signal),
    enabled,
    retry: false,
    staleTime: 30_000,
  });
}

/** The pair as it stands now, with the decisions the server allows. */
export function useDuplicatePreview(treeId: number, memberAId: number, memberBId: number) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: ['api', userId, 'duplicate-preview', treeId, memberAId, memberBId],
    queryFn: ({ signal }) => repository.duplicatePreview(treeId, memberAId, memberBId, signal),
    retry: false,
    staleTime: 0,
  });
}
