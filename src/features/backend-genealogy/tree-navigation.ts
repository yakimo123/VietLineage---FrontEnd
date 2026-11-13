import { z } from 'zod';
import { apiDataRequest, apiVoidRequest } from '@/shared/api/client';
import { graphSchema } from '@/features/backend-workspace/model';
import { serverId } from './model';

const id = (value: number) => serverId.parse(value);
export const navigationLinkSchema = z.object({
  id: serverId,
  sourceMemberId: serverId,
  sourceMemberName: z.string(),
  sourceClanName: z.string(),
  label: z.string(),
  status: z.enum(['PENDING', 'ACTIVE', 'REVOKED']),
  targetTreeId: serverId.nullish(),
  targetTreeName: z.string().nullish(),
  targetFocusMemberId: serverId.nullish(),
  expiresAt: z.string(),
  invitationCode: z.string().nullish(),
});
export const linkedGraphSchema = z.object({
  linkId: serverId,
  label: z.string(),
  sourceTreeId: serverId,
  targetTreeId: serverId,
  targetTreeName: z.string(),
  targetClanName: z.string(),
  graph: graphSchema,
});
export type NavigationLink = z.infer<typeof navigationLinkSchema>;

export const treeNavigationApi = {
  links(treeId: number, memberIds: number[], signal?: AbortSignal) {
    if (memberIds.length === 0) return Promise.resolve([] as NavigationLink[]);
    if (memberIds.length > 1000) throw new Error('Sơ đồ quá lớn để tải liên kết trong một lần.');
    const query = new URLSearchParams({ memberIds: memberIds.map(id).join(',') });
    return apiDataRequest(
      `/family-trees/${id(treeId)}/navigation-links?${query}`,
      z.array(navigationLinkSchema),
      { signal },
    ).then((links) => {
      const allowed = new Set(memberIds);
      if (links.some((link) => !allowed.has(link.sourceMemberId) || link.status !== 'ACTIVE'))
        throw new Error('Liên kết trả về không thuộc cây đang xem.');
      return links;
    });
  },
  received(clanId: number, signal?: AbortSignal) {
    return apiDataRequest(
      `/clans/${id(clanId)}/tree-navigation-links/received`,
      z.array(navigationLinkSchema),
      { signal },
    );
  },
  invite(clanId: number, sourceMemberId: number, label: string) {
    const clean = label.trim();
    if (!clean || clean.length > 80) throw new Error('Nhãn liên kết cần từ 1 đến 80 ký tự.');
    return apiDataRequest(
      `/clans/${id(clanId)}/tree-navigation-links/invitations`,
      navigationLinkSchema,
      {
        method: 'POST',
        body: JSON.stringify({ sourceMemberId: id(sourceMemberId), label: clean }),
      },
    );
  },
  preview(code: string, signal?: AbortSignal) {
    if (!/^TNL-[A-F0-9]{32}$/.test(code)) throw new Error('Mã mời không đúng định dạng.');
    return apiDataRequest(`/tree-navigation-links/invitations/code/${code}`, navigationLinkSchema, {
      signal,
    });
  },
  accept(clanId: number, code: string, targetTreeId: number, targetFocusMemberId: number) {
    if (!/^TNL-[A-F0-9]{32}$/.test(code)) throw new Error('Mã mời không đúng định dạng.');
    return apiDataRequest(
      `/clans/${id(clanId)}/tree-navigation-links/invitations/accept`,
      navigationLinkSchema,
      {
        method: 'POST',
        body: JSON.stringify({
          code,
          targetTreeId: id(targetTreeId),
          targetFocusMemberId: id(targetFocusMemberId),
        }),
      },
    );
  },
  revoke(clanId: number, linkId: number) {
    return apiVoidRequest(`/clans/${id(clanId)}/tree-navigation-links/${id(linkId)}/revoke`, {
      method: 'POST',
    });
  },
  graph(linkId: number, signal?: AbortSignal) {
    return apiDataRequest(
      `/tree-navigation-links/${id(linkId)}/graph?direction=FAMILY&depth=20&maxNodes=500&maxEdges=1500`,
      linkedGraphSchema,
      { signal },
    ).then((result) => {
      if (
        result.linkId !== linkId ||
        result.graph.treeId !== result.targetTreeId ||
        result.graph.focusMemberId == null
      )
        throw new Error('Cây liên kết trả về không đúng phạm vi.');
      return result;
    });
  },
};
