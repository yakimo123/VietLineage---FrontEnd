import { z } from 'zod';
import { consanguinitySchema } from './relationship-review';
import { apiDataRequest, apiVoidRequest } from '@/shared/api/client';
import { pageSchema, treeSchema } from '@/features/backend-workspace/model';
import {
  accountLinkSchema,
  duplicatePreviewSchema,
  duplicateReviewSchema,
  duplicatesSchema,
  evidenceFileSchema,
  evidenceSchema,
  historySchema,
  memberCreateSchema,
  memberPatchSchema,
  mergePreviewSchema,
  nativeMemberSchema,
  privacySchema,
  proposalSchema,
  relationshipInputSchema,
  relationshipPatchSchema,
  relationshipSchema,
  searchPageSchema,
  serverId,
  serverVersion,
  siblingSchema,
} from './model';
import type { MemberCreate, NativeRelationship, RelationshipInput } from './model';
const path = (treeId: number) => `/family-trees/${serverId.parse(treeId)}`;
const json = (body: unknown, method = 'POST') => ({ method, body: JSON.stringify(body) });
function inTree<T extends { familyTreeId: number }>(value: T, treeId: number) {
  if (value.familyTreeId !== treeId)
    throw new Error(
      'Dữ liệu nhận về không thuộc cây gia phả đang xem. Nội dung chưa được áp dụng.',
    );
  return value;
}
export const genealogyRepository = {
  async listClanRelationships(clanId: number, signal?: AbortSignal) {
    const url = `/clans/${serverId.parse(clanId)}/relationships`;
    const related: NativeRelationship[] = [];
    for (let page = 0; ; page++) {
      const result = await apiDataRequest(
        `${url}?page=${page}&size=100`,
        pageSchema(relationshipSchema),
        { signal },
      );
      if (result.pageNumber !== page)
        throw new Error('Danh sách quan hệ trả về sai trang. Hãy thử lại.');
      related.push(...result.content);
      if (result.last || page + 1 >= result.totalPages) return related;
    }
  },

  async patchClanRelationship(
    clanId: number,
    existing: NativeRelationship,
    changes: Partial<Pick<RelationshipInput, 'partnershipState' | 'status'>>,
  ) {
    const updated = await apiDataRequest(
      `/clans/${serverId.parse(clanId)}/relationships/${serverId.parse(existing.id)}`,
      relationshipSchema,
      json(
        { ...relationshipPatchSchema.parse(changes), expectedVersion: existing.version },
        'PATCH',
      ),
    );
    if (
      updated.id !== existing.id ||
      updated.fromMemberId !== existing.fromMemberId ||
      updated.toMemberId !== existing.toMemberId ||
      updated.version <= existing.version
    )
      throw new Error('Kết quả cập nhật quan hệ không khớp. Hãy tải lại trước khi tiếp tục.');
    return updated;
  },

  async createClanRelationship(clanId: number, input: RelationshipInput) {
    const body = relationshipInputSchema.parse(input);
    const result = await apiDataRequest(
      `/clans/${serverId.parse(clanId)}/relationships`,
      relationshipSchema,
      json(body),
    );
    // The server stores spouses in canonical ID order, regardless of how they were picked.
    const matches =
      result.fromMemberId === body.fromMemberId && result.toMemberId === body.toMemberId;
    const reversed =
      body.relationshipType === 'SPOUSE' &&
      result.toMemberId === body.fromMemberId &&
      result.fromMemberId === body.toMemberId;
    if (
      (!matches && !reversed) ||
      result.relationshipType !== body.relationshipType ||
      result.status !== 'ACCEPTED'
    )
      throw new Error(
        'Máy chủ trả về quan hệ khác với lựa chọn. Hãy kiểm tra lại trước khi lưu lần nữa.',
      );
    return result;
  },
  async members(treeId: number, page: number, signal?: AbortSignal) {
    const result = await apiDataRequest(
      `/family-members?familyTreeId=${serverId.parse(treeId)}&page=${page}&size=20`,
      pageSchema(nativeMemberSchema),
      { signal },
    );
    result.content.forEach((m) => inTree(m, treeId));
    return result;
  },
  search(
    treeId: number,
    query: string,
    page: number,
    includeArchived: boolean,
    signal?: AbortSignal,
  ) {
    const params = new URLSearchParams({
      q: query,
      page: String(page),
      size: '20',
      includeArchived: String(includeArchived),
    });
    return apiDataRequest(`${path(treeId)}/members/search?${params}`, searchPageSchema, { signal });
  },
  async member(treeId: number, memberId: number, signal?: AbortSignal) {
    const result = await apiDataRequest(
      `/family-members/${serverId.parse(memberId)}`,
      nativeMemberSchema,
      { signal },
    );
    if (result.id !== memberId) throw new Error('Mã hồ sơ phản hồi không khớp.');
    return inTree(result, treeId);
  },
  async createMember(data: MemberCreate) {
    const body = memberCreateSchema.parse(data);
    return inTree(
      await apiDataRequest('/family-members', nativeMemberSchema, json(body)),
      data.familyTreeId,
    );
  },
  async patchMember(treeId: number, memberId: number, data: unknown) {
    const body = memberPatchSchema.parse(data);
    return inTree(
      await apiDataRequest(
        `/family-members/${serverId.parse(memberId)}`,
        nativeMemberSchema,
        json(body, 'PATCH'),
      ),
      treeId,
    );
  },
  async lifecycle(
    treeId: number,
    memberId: number,
    expectedVersion: number,
    command: 'archive' | 'restore',
  ) {
    return inTree(
      await apiDataRequest(
        `${path(treeId)}/members/${serverId.parse(memberId)}/${command}`,
        nativeMemberSchema,
        json({ expectedVersion }),
      ),
      treeId,
    );
  },
  /** Xóa hẳn một hồ sơ tạo nhầm; máy chủ từ chối (MEMBER_IN_USE) khi hồ sơ đã có dữ liệu liên quan. */
  deleteMember(memberId: number) {
    return apiVoidRequest(`/family-members/${serverId.parse(memberId)}`, { method: 'DELETE' });
  },
  async consanguinity(
    treeId: number,
    fromMemberId: number,
    toMemberId: number,
    signal?: AbortSignal,
  ) {
    serverId.parse(fromMemberId);
    serverId.parse(toMemberId);
    if (fromMemberId === toMemberId) throw new Error('Hãy chọn hai người khác nhau.');
    const result = await apiDataRequest(
      `${path(treeId)}/consanguinity?fromMemberId=${fromMemberId}&toMemberId=${toMemberId}`,
      consanguinitySchema,
      { signal },
    );
    if (
      result.treeId !== treeId ||
      result.fromMemberId !== fromMemberId ||
      result.toMemberId !== toMemberId
    )
      throw new Error('Kết quả không khớp hai người đang chọn. Hãy kiểm tra lại.');
    return result;
  },
  async relationships(treeId: number, page: number, signal?: AbortSignal) {
    const result = await apiDataRequest(
      `${path(treeId)}/relationships?page=${page}&size=20`,
      pageSchema(relationshipSchema),
      { signal },
    );
    result.content.forEach((r) => inTree(r, treeId));
    return result;
  },
  async relationship(treeId: number, id: number, signal?: AbortSignal) {
    return inTree(
      await apiDataRequest(
        `${path(treeId)}/relationships/${serverId.parse(id)}`,
        relationshipSchema,
        { signal },
      ),
      treeId,
    );
  },
  async saveRelationship(
    treeId: number,
    data: RelationshipInput,
    existing?: { id: number; version: number },
  ) {
    const body = relationshipInputSchema.parse(data);
    return inTree(
      await apiDataRequest(
        `${path(treeId)}/relationships${existing ? `/${serverId.parse(existing.id)}` : ''}`,
        relationshipSchema,
        json(
          existing ? { ...body, expectedVersion: existing.version } : body,
          existing ? 'PATCH' : 'POST',
        ),
      ),
      treeId,
    );
  },
  /**
   * Changes only the given fields of a link, at the version on screen. The server merges them over
   * the stored link and checks the family rules again (cycles, duplicate parents, dates).
   */
  async patchRelationship(
    treeId: number,
    existing: { id: number; version: number },
    changes: Partial<RelationshipInput>,
  ) {
    const keys = Object.keys(changes);
    if (!keys.length) throw new Error('Chưa có thay đổi nào để lưu.');
    const body = {
      ...relationshipPatchSchema.parse(changes),
      expectedVersion: serverVersion.parse(existing.version),
    };
    return inTree(
      await apiDataRequest(
        `${path(treeId)}/relationships/${serverId.parse(existing.id)}`,
        relationshipSchema,
        json(body, 'PATCH'),
      ),
      treeId,
    );
  },
  /**
   * A person's links that are kept but not drawn on the tree (marked wrong, disputed or awaiting
   * confirmation). Only the owner sees them; the server has no filter by person, so the tree's
   * links are read in pages of 100 (at most 2 000). A capped result explicitly remains incomplete.
   */
  async offTreeRelationships(treeId: number, memberId: number, signal?: AbortSignal) {
    const found: NativeRelationship[] = [];
    let complete = false;
    for (let page = 0; page < 20; page += 1) {
      const result = await apiDataRequest(
        `${path(treeId)}/relationships?page=${page}&size=100`,
        pageSchema(relationshipSchema),
        { signal },
      );
      for (const link of result.content) {
        inTree(link, treeId);
        if (
          link.status !== 'ACCEPTED' &&
          (link.fromMemberId === memberId || link.toMemberId === memberId)
        )
          found.push(link);
      }
      if (result.last) {
        complete = true;
        break;
      }
    }
    return { links: found, complete };
  },
  async proposals(treeId: number, page: number, signal?: AbortSignal) {
    const result = await apiDataRequest(
      `${path(treeId)}/proposals?page=${page}&size=20`,
      pageSchema(proposalSchema),
      { signal },
    );
    if (result.content.some((p) => p.treeId !== treeId)) throw new Error('Đề xuất khác cây.');
    return result;
  },
  async proposal(treeId: number, id: number, signal?: AbortSignal) {
    const result = await apiDataRequest(
      `${path(treeId)}/proposals/${serverId.parse(id)}`,
      proposalSchema,
      { signal },
    );
    if (result.treeId !== treeId || result.id !== id) throw new Error('Đề xuất khác phạm vi.');
    return result;
  },
  async propose(
    treeId: number,
    data: {
      action: 'PATCH_MEMBER' | 'CREATE_RELATIONSHIP' | 'PATCH_RELATIONSHIP';
      targetId?: number;
      title: string;
      description?: string;
      payload: unknown;
    },
  ) {
    return apiDataRequest(`${path(treeId)}/proposals`, proposalSchema, json(data));
  },
  review(
    treeId: number,
    id: number,
    expectedVersion: number,
    decision: 'APPROVED' | 'REJECTED' | 'REQUEST_CHANGES',
    comment: string,
  ) {
    return apiDataRequest(
      `${path(treeId)}/proposals/${serverId.parse(id)}/review`,
      proposalSchema,
      json({ expectedVersion, decision, comment }),
    );
  },
  history(treeId: number, page: number, signal?: AbortSignal) {
    return apiDataRequest(
      `${path(treeId)}/history?page=${page}&size=20`,
      pageSchema(historySchema),
      { signal },
    );
  },
  links(treeId: number, page: number, signal?: AbortSignal) {
    return apiDataRequest(
      `${path(treeId)}/account-links?page=${page}&size=20`,
      pageSchema(accountLinkSchema),
      { signal },
    );
  },
  link(treeId: number, memberId: number, targetUserId: number) {
    return apiDataRequest(
      `${path(treeId)}/account-links`,
      accountLinkSchema,
      json({ memberId, targetUserId }),
    );
  },
  linkCommand(treeId: number, id: number, expectedVersion: number, command: 'confirm' | 'revoke') {
    return apiDataRequest(
      `${path(treeId)}/account-links/${serverId.parse(id)}/${command}`,
      accountLinkSchema,
      json({ expectedVersion }),
    );
  },
  privacy(treeId: number, page: number, signal?: AbortSignal) {
    return apiDataRequest(
      `${path(treeId)}/privacy-requests?page=${page}&size=20`,
      pageSchema(privacySchema),
      { signal },
    );
  },
  requestPrivacy(treeId: number, memberId: number, reason: string) {
    return apiDataRequest(
      `${path(treeId)}/privacy-requests`,
      privacySchema,
      json({ memberId, reason }),
    );
  },
  processPrivacy(
    treeId: number,
    id: number,
    expectedVersion: number,
    expectedMemberVersion: number,
    externalCopiesHandled: boolean,
    confirmation: string,
  ) {
    return apiDataRequest(
      `${path(treeId)}/privacy-requests/${serverId.parse(id)}/process`,
      privacySchema,
      json({ expectedVersion, expectedMemberVersion, externalCopiesHandled, confirmation }),
    );
  },
  evidence(treeId: number, page: number, signal?: AbortSignal) {
    return apiDataRequest(
      `${path(treeId)}/evidence?page=${page}&size=20`,
      pageSchema(evidenceSchema),
      { signal },
    );
  },
  saveEvidence(
    treeId: number,
    data: {
      memberId: number;
      title: string;
      description: string;
      sourceType: string;
      sourceUrl: string;
      visibility: 'MEMBERS_ONLY' | 'RESTRICTED';
      relationshipIds: number[];
      expectedVersion?: number;
    },
    id?: number,
  ) {
    return apiDataRequest(
      `${path(treeId)}/evidence${id ? `/${serverId.parse(id)}` : ''}`,
      evidenceSchema,
      json(data, id ? 'PUT' : 'POST'),
    );
  },
  evidenceUpload(treeId: number, id: number, expectedVersion: number, file: File) {
    return apiDataRequest(
      `${path(treeId)}/evidence/${serverId.parse(id)}/upload-url`,
      evidenceFileSchema,
      json({ expectedVersion, contentType: file.type, fileSize: file.size }),
    );
  },
  evidenceVerify(treeId: number, id: number, expectedVersion: number) {
    return apiDataRequest(
      `${path(treeId)}/evidence/${serverId.parse(id)}/verify-file`,
      evidenceSchema,
      json({ expectedVersion }),
    );
  },
  evidenceDownload(treeId: number, id: number) {
    return apiDataRequest(
      `${path(treeId)}/evidence/${serverId.parse(id)}/download-url`,
      evidenceFileSchema,
    );
  },
  siblings(treeId: number, page: number, signal?: AbortSignal) {
    return apiDataRequest(
      `${path(treeId)}/sibling-orders?page=${page}&size=20`,
      pageSchema(siblingSchema),
      { signal },
    );
  },
  addSibling(
    treeId: number,
    data: {
      parentId: number;
      olderMemberId: number;
      youngerMemberId: number;
      sourceNote: string;
      visibility: 'MEMBERS_ONLY' | 'RESTRICTED';
    },
  ) {
    return apiDataRequest(`${path(treeId)}/sibling-orders`, siblingSchema, json(data));
  },
  deleteSibling(treeId: number, id: number, expectedVersion: number) {
    return apiVoidRequest(
      `${path(treeId)}/sibling-orders/${serverId.parse(id)}?expectedVersion=${expectedVersion}`,
      { method: 'DELETE' },
    );
  },
  duplicates(treeId: number, memberId: number, signal?: AbortSignal) {
    return apiDataRequest(
      `${path(treeId)}/members/${serverId.parse(memberId)}/duplicate-candidates?limit=20`,
      duplicatesSchema,
      { signal },
    );
  },
  duplicatePreview(treeId: number, memberAId: number, memberBId: number, signal?: AbortSignal) {
    return apiDataRequest(
      `${path(treeId)}/duplicate-reviews/preview?memberAId=${serverId.parse(memberAId)}&memberBId=${serverId.parse(memberBId)}`,
      duplicatePreviewSchema,
      { signal },
    );
  },
  duplicateReviews(treeId: number, page: number, signal?: AbortSignal) {
    return apiDataRequest(
      `${path(treeId)}/duplicate-reviews?page=${page}&size=20`,
      pageSchema(duplicateReviewSchema),
      { signal },
    );
  },
  decideDuplicate(
    treeId: number,
    preview: z.infer<typeof duplicatePreviewSchema>,
    action: 'CONFIRM' | 'DISMISS' | 'REOPEN',
  ) {
    if (preview.treeId !== treeId || !preview.allowedActions.includes(action))
      throw new Error('Quyết định không nằm trong phạm vi server cho phép.');
    return apiDataRequest(
      `${path(treeId)}/duplicate-reviews`,
      duplicateReviewSchema,
      json({
        memberAId: preview.memberAId,
        memberBId: preview.memberBId,
        action,
        expectedTreeVersion: preview.treeVersion,
        expectedAVersion: preview.aVersion,
        expectedBVersion: preview.bVersion,
        expectedReviewVersion: preview.review?.version ?? -1,
        detectionMethod: preview.detectionMethod,
        snapshotKey: preview.snapshotKey,
      }),
    );
  },
  mergePreview(
    treeId: number,
    sourceMemberId: number,
    targetMemberId: number,
    preferSourceFields: string[],
    signal?: AbortSignal,
  ) {
    const q = new URLSearchParams({
      sourceMemberId: String(serverId.parse(sourceMemberId)),
      targetMemberId: String(serverId.parse(targetMemberId)),
    });
    if (preferSourceFields.length) q.set('preferSourceFields', preferSourceFields.join(','));
    return apiDataRequest(`${path(treeId)}/merge-preview?${q}`, mergePreviewSchema, { signal });
  },
  merge(
    treeId: number,
    preview: z.infer<typeof mergePreviewSchema>,
    preferSourceFields: string[],
    revokeSourceConsent: boolean,
  ) {
    if (preview.treeId !== treeId) throw new Error('Bản xem trước không thuộc cây đang mở.');
    return apiDataRequest(
      `${path(treeId)}/merge`,
      z.object({
        mergeRecordId: serverId,
        sourceMemberId: serverId,
        targetMemberId: serverId,
        sourceVersion: serverVersion,
        targetVersion: serverVersion,
        graphVersion: serverVersion,
        recoveryMode: z.string(),
      }),
      json({
        sourceMemberId: preview.source.id,
        targetMemberId: preview.target.id,
        expectedTreeVersion: preview.treeVersion,
        expectedSourceVersion: preview.source.version,
        expectedTargetVersion: preview.target.version,
        preferSourceFields,
        revokeSourceConsent,
      }),
    );
  },
  tree(treeId: number, signal?: AbortSignal) {
    return apiDataRequest(path(treeId), treeSchema, { signal });
  },
  settings(treeId: number, data: Record<string, unknown>) {
    return apiDataRequest(`${path(treeId)}/settings`, treeSchema, json(data, 'PATCH'));
  },
  // DELETE /family-members exists, but archiving is the recoverable UI action; deletion is deliberately not auto-exposed.
};
export type GenealogyPage<T> = {
  content: T[];
  pageNumber: number;
  last: boolean;
  totalElements: number;
  totalPages: number;
  pageSize: number;
};
export const emptyPage = <T>(): GenealogyPage<T> => ({
  content: [],
  pageNumber: 0,
  last: true,
  totalElements: 0,
  totalPages: 0,
  pageSize: 20,
});
export const unknownRecordSchema = z.record(z.string(), z.unknown());
