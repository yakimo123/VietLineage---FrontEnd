import { apiDataRequest, apiVoidRequest } from '@/shared/api/client';
import {
  clanSchema,
  treeSchema,
  pageSchema,
  graphSchema,
  memberDetailSchema,
  kinshipSchema,
  clanKinshipSchema,
  clanMemberSchema,
} from './model';
import type { GraphOptions, KinshipOptions } from './model';

function idPath(id: number) {
  if (!Number.isSafeInteger(id) || id < 1)
    throw new Error('Đường dẫn không đúng hoặc dữ liệu không còn tồn tại.');
  return String(id);
}
export const backendWorkspaceRepository = {
  clanMembers(clanId: number, q: string, page = 0, treeId?: number, signal?: AbortSignal) {
    const query = new URLSearchParams({ q, page: String(page), size: '20' });
    if (treeId) query.set('treeId', idPath(treeId));
    return apiDataRequest(
      `/clans/${idPath(clanId)}/family-members?${query}`,
      pageSchema(clanMemberSchema),
      { signal },
    );
  },
  async clanKinship(
    clanId: number,
    settingsTreeId: number,
    options: KinshipOptions,
    signal?: AbortSignal,
  ) {
    const query = new URLSearchParams({
      settingsTreeId: idPath(settingsTreeId),
      fromMemberId: idPath(options.fromMemberId),
      toMemberId: idPath(options.toMemberId),
      mode: 'FAMILY',
      maxDepth: '20',
      maxPaths: '5',
    });
    if (options.asOf) query.set('asOf', options.asOf);
    if (options.kinshipVocabulary) query.set('kinshipVocabulary', options.kinshipVocabulary);
    const result = await apiDataRequest(
      `/clans/${idPath(clanId)}/kinship?${query}`,
      clanKinshipSchema,
      { signal },
    );
    if (
      result.clanId !== clanId ||
      result.settingsTreeId !== settingsTreeId ||
      result.fromMemberId !== options.fromMemberId ||
      result.toMemberId !== options.toMemberId
    )
      throw new Error('Kết quả không thuộc phạm vi đang tra cứu. Hãy thử lại.');
    return result;
  },
  async createTree(clanId: number, name: string, description?: string) {
    if (name.trim().length < 2 || name.length > 255) throw new Error('Tên cây cần có 2–255 ký tự.');
    if ((description?.length ?? 0) > 2000) throw new Error('Mô tả tối đa 2.000 ký tự.');
    const result = await apiDataRequest('/family-trees', treeSchema, {
      method: 'POST',
      body: JSON.stringify({ clanId, name: name.trim(), ...(description ? { description } : {}) }),
    });
    if (result.clanId !== clanId)
      throw new Error('Phản hồi cây mới không thuộc dòng họ đang chọn.');
    return result;
  },
  deleteTree(treeId: number) {
    return apiVoidRequest(`/family-trees/${idPath(treeId)}`, { method: 'DELETE' });
  },
  clans(page: number, signal?: AbortSignal) {
    return apiDataRequest(`/clans?page=${page}&size=12`, pageSchema(clanSchema), { signal });
  },
  async trees(clanId: number, page: number, signal?: AbortSignal) {
    const result = await apiDataRequest(
      `/family-trees?clanId=${idPath(clanId)}&page=${page}&size=20`,
      pageSchema(treeSchema),
      { signal },
    );
    if (result.content.some((tree) => tree.clanId !== clanId))
      throw new Error('Danh sách cây không thuộc dòng họ đang chọn. Nội dung chưa được hiển thị.');
    return result;
  },
  graph(treeId: number, options: GraphOptions, signal?: AbortSignal) {
    const query = new URLSearchParams({
      direction: options.direction,
      depth: String(options.depth),
      maxNodes: '100',
      maxEdges: '400',
    });
    if (options.focusMemberId) query.set('focusMemberId', idPath(options.focusMemberId));
    return apiDataRequest(`/family-trees/${idPath(treeId)}/graph?${query}`, graphSchema, {
      signal,
    });
  },
  member(memberId: number, signal?: AbortSignal) {
    return apiDataRequest(`/family-members/${idPath(memberId)}`, memberDetailSchema, { signal });
  },
  kinship(treeId: number, options: KinshipOptions, signal?: AbortSignal) {
    const query = new URLSearchParams({
      fromMemberId: idPath(options.fromMemberId),
      toMemberId: idPath(options.toMemberId),
      mode: 'FAMILY',
      maxDepth: '20',
      maxPaths: '5',
    });
    if (options.asOf) query.set('asOf', options.asOf);
    if (options.kinshipVocabulary) query.set('kinshipVocabulary', options.kinshipVocabulary);
    return apiDataRequest(`/family-trees/${idPath(treeId)}/kinship?${query}`, kinshipSchema, {
      signal,
    });
  },
};
