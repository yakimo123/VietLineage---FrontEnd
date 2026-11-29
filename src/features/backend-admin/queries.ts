import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { apiDataRequest } from '@/shared/api/client';
import { useSession } from '@/features/auth/session';
import { pageSchema } from '@/features/backend-workspace/model';
import { useApiClan } from '@/features/backend-workspace/clan-context';
import {
  invitationSchema,
  membershipSchema,
  resourceId,
  roleSchema,
} from '@/features/backend-clan/model';
import {
  accountLinkSchema,
  serverId,
  type NativeProposal,
} from '@/features/backend-genealogy/model';
import { genealogyRepository } from '@/features/backend-genealogy/repository';
import { backendEventsRepository } from '@/features/backend-events/repository';
import { useTreeFacts } from '@/features/backend-members/queries';
import { committeeRepository } from './committee-repository';

type Status = 'ACTIVE' | 'PENDING' | 'INACTIVE' | 'REMOVED' | 'BANNED';

/** Accounts that joined the clan (owner-only list on the server). */
export function useClanMemberships(clanId: number, status?: Status, size = 100) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: ['api', userId, 'clan-memberships', clanId, status ?? 'all', size],
    queryFn: async ({ signal }) => {
      const query = new URLSearchParams({ page: '0', size: String(size) });
      if (status) query.set('status', status);
      const page = await apiDataRequest(
        `/clans/${resourceId(clanId)}/members?${query}`,
        pageSchema(membershipSchema),
        { signal },
      );
      if (page.content.some((row) => row.clanId !== clanId))
        throw new Error('Danh sách thành viên không thuộc dòng họ đang chọn.');
      return page;
    },
    retry: false,
    staleTime: 20_000,
  });
}

export function useClanRoles(clanId: number) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: ['api', userId, 'clan-roles', clanId],
    queryFn: ({ signal }) =>
      apiDataRequest(`/clans/${resourceId(clanId)}/roles`, z.array(roleSchema), { signal }),
    retry: false,
    staleTime: 60_000,
  });
}

export function committeeTermsKey(userId: string, clanId: number) {
  return ['api', userId, 'committee-terms', clanId] as const;
}

export function useCommitteeTerms(clanId: number) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: committeeTermsKey(userId, clanId),
    queryFn: ({ signal }) => committeeRepository.list(clanId, signal),
    retry: false,
  });
}

export function useInvitations(clanId: number) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: ['api', userId, 'invitations', clanId],
    queryFn: async ({ signal }) => {
      const page = await apiDataRequest(
        `/invitations?clanId=${resourceId(clanId)}&page=0&size=100`,
        pageSchema(invitationSchema),
        { signal },
      );
      if (page.content.some((row) => row.clanId !== clanId))
        throw new Error('Danh sách lời mời không thuộc dòng họ đang chọn.');
      return page;
    },
    retry: false,
    staleTime: 20_000,
  });
}

/** Which genealogy profile each account is linked to (pending links included). */
export function useAccountLinks(treeId: number | undefined) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: ['api', userId, 'account-links', treeId],
    queryFn: ({ signal }) =>
      apiDataRequest(
        `/family-trees/${serverId.parse(treeId)}/account-links?page=0&size=100`,
        pageSchema(accountLinkSchema),
        { signal },
      ),
    enabled: Boolean(treeId),
    retry: false,
    staleTime: 20_000,
  });
}

/**
 * The proposal list leaves the proposed content out; the owner reads it from the single
 * proposal. The revision is part of the key so a reviewed proposal is read again.
 */
export function useProposalDetail(treeId: number, proposal: NativeProposal) {
  const { userId } = useApiClan();
  return useQuery({
    queryKey: ['api', userId, 'proposal', treeId, proposal.id, proposal.version],
    queryFn: ({ signal }) => genealogyRepository.proposal(treeId, proposal.id, signal),
    enabled: !proposal.payloadJson,
    initialData: proposal.payloadJson ? proposal : undefined,
    retry: false,
    staleTime: 60_000,
  });
}

/**
 * Display names of the clan's active accounts, from the same server list the event form uses for
 * "Người phụ trách" (an owner can already read it). At most 10 pages of 20 accounts.
 */
function useAccountDirectory(clanId: number) {
  const { userId } = useApiClan();
  return useQuery({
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
    retry: false,
    staleTime: 60_000,
  });
}

export type AccountName = {
  name: string;
  email?: string;
  memberId?: number;
  linkPending?: boolean;
  /** The server lists members by account only; no name is known until a profile is linked. */
  unknown?: boolean;
};

/**
 * The membership list carries only account numbers. A readable name comes from what the clan
 * already knows: the signed-in owner, the genealogy profile linked to the account, the account's
 * own display name (N6-7), or the email the invitation was sent to. Nothing is guessed beyond that.
 */
export function useAccountNames(clanId: number, treeId: number | undefined) {
  const { session } = useSession();
  const links = useAccountLinks(treeId);
  const invitations = useInvitations(clanId);
  const directory = useAccountDirectory(clanId);
  const tree = useTreeFacts(treeId);
  return useMemo(() => {
    const names = new Map<number, AccountName>();
    for (const invitation of invitations.data?.content ?? [])
      if (invitation.inviteeId)
        names.set(invitation.inviteeId, {
          name: invitation.inviteeEmail,
          email: invitation.inviteeEmail,
        });
    for (const account of directory.data ?? []) {
      const known = names.get(account.userId);
      names.set(account.userId, { name: account.fullName, email: known?.email });
    }
    for (const link of links.data?.content ?? []) {
      if (link.status === 'REVOKED') continue;
      const profile = tree.facts?.byId.get(link.memberId);
      const known = names.get(link.targetUserId);
      if (!profile) continue;
      if (known?.memberId && !known.linkPending && link.status === 'PENDING') continue;
      names.set(link.targetUserId, {
        name: profile.fullName,
        email: known?.email,
        memberId: link.memberId,
        linkPending: link.status === 'PENDING',
      });
    }
    if (session) {
      const me = Number(session.user.id);
      const known = names.get(me);
      names.set(me, { ...known, name: session.user.fullName, email: session.user.email });
    }
    return {
      nameOf: (userId: number): AccountName =>
        names.get(userId) ?? { name: 'Thành viên chưa liên kết hồ sơ', unknown: true },
      ready: !links.isPending && !invitations.isPending,
      links: links.data?.content ?? [],
    };
  }, [
    invitations.data,
    directory.data,
    links.data,
    links.isPending,
    invitations.isPending,
    session,
    tree.facts,
  ]);
}
