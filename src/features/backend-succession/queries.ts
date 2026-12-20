import { useMemo } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { ApiError } from '@/shared/api/client';
import { vietnamWallClock } from '@/shared/lib/vietnam-time';
import { useSession } from '@/features/auth/session';
import type { BackendTree } from '@/features/backend-workspace/model';
import { useApiClan } from '@/features/backend-workspace/clan-context';
import { backendEventsRepository } from '@/features/backend-events/repository';
import { committeeTermsKey } from '@/features/backend-admin/queries';
import {
  committeeRepository,
  type CommitteeTerm,
} from '@/features/backend-admin/committee-repository';
import { successionRepository } from './repository';
import type { FamilyBranch } from './model';

export const successionKeys = {
  all: (userId: string, clanId: number) => ['api', userId, 'succession', clanId] as const,
  designation: (userId: string, clanId: number, branchId: number | null) =>
    ['api', userId, 'succession', clanId, 'designation', branchId ?? 'clan'] as const,
  requests: (userId: string, clanId: number, page: number, size: number) =>
    ['api', userId, 'succession', clanId, 'requests', page, size] as const,
  request: (userId: string, clanId: number, requestId: number) =>
    ['api', userId, 'succession', clanId, 'request', requestId] as const,
  notices: (userId: string, clanId: number, page: number, size = 20) =>
    ['api', userId, 'succession', clanId, 'notices', page, size] as const,
  branches: (userId: string, treeId: number) =>
    ['api', userId, 'tree-branches', treeId, 'ACTIVE'] as const,
};

export type ClanBranchOption = FamilyBranch & { treeName: string };

export function useClanBranches(trees: readonly BackendTree[]) {
  const { userId } = useApiClan();
  const queries = useQueries({
    queries: trees.map((tree) => ({
      queryKey: successionKeys.branches(userId, tree.id),
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        try {
          const rows = await successionRepository.listBranches(tree.id, signal);
          return rows.map((branch) => ({ ...branch, treeName: tree.name }));
        } catch (error) {
          if (error instanceof ApiError && error.status === 404) {
            return [] as ClanBranchOption[];
          }
          throw error;
        }
      },
      retry: false,
      staleTime: 20_000,
    })),
  });

  return useMemo(() => {
    const isPending = trees.length > 0 && queries.some((query) => query.isPending);
    const failed = queries.find((query) => query.isError);
    const branches = queries.flatMap((query) => query.data ?? []).sort((a, b) => a.id - b.id);
    return {
      branches,
      byId: new Map(branches.map((branch) => [branch.id, branch])),
      isPending,
      isError: Boolean(failed),
      error: failed?.error,
      refetch: () => Promise.all(queries.map((query) => query.refetch())),
    };
  }, [queries, trees]);
}

export function useSuccessionDesignation(
  clanId: number,
  branchId: number | null,
  freshOnMount = false,
) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: successionKeys.designation(userId, clanId, branchId),
    queryFn: async ({ signal }) => {
      try {
        return await successionRepository.designation(clanId, branchId, signal);
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          return null;
        }
        throw error;
      }
    },
    retry: false,
    staleTime: 15_000,
    refetchOnMount: freshOnMount ? 'always' : true,
  });
}

export function useSuccessionRequests(clanId: number, page = 0, size = 20) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: successionKeys.requests(userId, clanId, page, size),
    queryFn: ({ signal }) => successionRepository.listRequests(clanId, page, size, signal),
    retry: false,
    staleTime: 15_000,
  });
}

export function useSuccessionRequestDetail(
  clanId: number,
  requestId: number | null,
  freshOnMount = false,
) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: successionKeys.request(userId, clanId, requestId ?? 0),
    queryFn: ({ signal }) => successionRepository.requestDetail(clanId, requestId!, signal),
    enabled: requestId !== null && requestId > 0,
    refetchOnMount: freshOnMount ? 'always' : true,
    retry: false,
    staleTime: 10_000,
  });
}

export function useSuccessionNotices(clanId: number | null, page = 0, size = 20) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: successionKeys.notices(userId, clanId ?? 0, page, size),
    queryFn: ({ signal }) => successionRepository.notices(clanId!, page, size, signal),
    enabled: clanId !== null && clanId > 0,
    retry: false,
    staleTime: 15_000,
  });
}

export type CouncilMemberSummary = {
  userId: number;
  fullName: string;
  position: CommitteeTerm['appointments'][number]['position'];
  customPositionTitle: string | null;
};

const positionLabels: Record<CommitteeTerm['appointments'][number]['position'], string> = {
  CLAN_HEAD: 'Trưởng họ / Trưởng ban',
  DEPUTY_HEAD: 'Phó ban',
  SECRETARY: 'Thư ký',
  TREASURER: 'Thủ quỹ',
  MEMBER: 'Ủy viên hội đồng',
  OTHER: 'Chức danh khác',
};

export function councilPositionText(
  position: CommitteeTerm['appointments'][number]['position'],
  customTitle?: string | null,
): string {
  if (position === 'OTHER' && customTitle?.trim()) return customTitle.trim();
  return positionLabels[position] ?? 'Thành viên hội đồng';
}

export function useCurrentCouncil(clanId: number) {
  const { userId } = useApiClan();
  const { session } = useSession();
  const me = Number(session?.user.id ?? 0);
  const terms = useQuery({
    queryKey: committeeTermsKey(userId, clanId),
    queryFn: ({ signal }) => committeeRepository.list(clanId, signal),
    retry: false,
    staleTime: 20_000,
  });

  return useMemo(() => {
    const today = vietnamWallClock(new Date()).slice(0, 10);
    const currentTerm = (terms.data ?? []).find(
      (term) =>
        term.status === 'CURRENT' && term.termStartDate <= today && today <= term.termEndDate,
    );
    const byUser = new Map<number, CouncilMemberSummary>();
    if (currentTerm) {
      for (const item of currentTerm.appointments) {
        if (!item.userId) continue;
        if (item.startDate > today) continue;
        if (item.endDate && item.endDate < today) continue;
        if (!byUser.has(item.userId)) {
          byUser.set(item.userId, {
            userId: item.userId,
            fullName: item.fullName,
            position: item.position,
            customPositionTitle: item.customPositionTitle,
          });
        }
      }
    }
    const members = [...byUser.values()];
    const userIds = new Set(byUser.keys());
    return {
      isPending: terms.isPending,
      isError: terms.isError,
      currentTerm: currentTerm ?? null,
      members,
      userIds,
      isCouncilMember: me > 0 && userIds.has(me),
    };
  }, [me, terms.data, terms.isError, terms.isPending]);
}

export type KnownClanAccount = {
  userId: number;
  name: string;
  note?: string;
  unknown?: boolean;
};

/**
 * Safe account name & candidate directory for both owners and regular members.
 * Never invokes owner-only endpoints when `canReadDirectory` is false.
 */
export function useSuccessionAccountDirectory(
  clanId: number,
  canReadEventCandidates: boolean,
  councilMembers: readonly CouncilMemberSummary[],
) {
  const { userId } = useApiClan();
  const { session } = useSession();
  const directory = useQuery({
    queryKey: ['api', userId, 'account-directory', clanId],
    queryFn: async ({ signal }) => {
      const accounts: { userId: number; fullName: string }[] = [];
      for (let index = 0; index < 10; index += 1) {
        const page = await backendEventsRepository.responsibleCandidates(clanId, index, signal);
        accounts.push(...page.content);
        if (page.last || !page.content.length) break;
      }
      return accounts;
    },
    enabled: canReadEventCandidates,
    retry: false,
    staleTime: 60_000,
  });

  return useMemo(() => {
    const me = Number(session?.user.id ?? 0);
    const map = new Map<number, KnownClanAccount>();

    for (const item of directory.data ?? []) {
      map.set(item.userId, {
        userId: item.userId,
        name: item.fullName,
      });
    }

    for (const member of councilMembers) {
      const existing = map.get(member.userId);
      map.set(member.userId, {
        userId: member.userId,
        name: existing?.name ?? member.fullName,
        note: councilPositionText(member.position, member.customPositionTitle),
      });
    }

    if (session && me > 0) {
      const existing = map.get(me);
      map.set(me, {
        userId: me,
        name: session.user.fullName,
        note: existing?.note ? `${existing.note} · Tài khoản của bạn` : 'Tài khoản của bạn',
      });
    }

    const options = [...map.values()].sort((a, b) => {
      if (a.userId === me) return -1;
      if (b.userId === me) return 1;
      return a.name.localeCompare(b.name, 'vi');
    });

    const labelOf = (targetId?: number | null): KnownClanAccount => {
      if (!targetId) return { userId: 0, name: 'Chưa thiết lập', unknown: true };
      const known = map.get(targetId);
      if (known) {
        return {
          ...known,
          name: targetId === me ? `${known.name} (bạn)` : known.name,
        };
      }
      return {
        userId: targetId,
        name: `Tài khoản số ${targetId} (chưa có tên để đối chiếu)`,
        unknown: true,
      };
    };

    return {
      me,
      options,
      labelOf,
      hasFullDirectory: canReadEventCandidates && directory.isSuccess,
      isPending: canReadEventCandidates && directory.isPending,
    };
  }, [
    canReadEventCandidates,
    councilMembers,
    directory.data,
    directory.isPending,
    directory.isSuccess,
    session,
  ]);
}
