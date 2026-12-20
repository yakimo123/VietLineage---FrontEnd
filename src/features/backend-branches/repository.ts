import {
  nativeMemberSchema,
  memberPatchSchema,
  memberCreateSchema,
  type MemberCreate,
} from '@/features/backend-genealogy/model';
import { apiDataRequest } from '@/shared/api/client';
import { pageSchema } from '@/features/backend-workspace/model';
import { resourceId } from '@/features/backend-clan/model';
import {
  branchGraphResponseSchema,
  buildCreateBranchPayload,
  DEFAULT_BRANCH_EXPAND_DEPTH,
  DEFAULT_BRANCH_MAX_EDGES,
  DEFAULT_BRANCH_MAX_NODES,
  DEFAULT_BRANCH_OVERVIEW_DEPTH,
  familyBranchSchema,
  positiveIdSchema,
  validateGraphBounds,
  validateMemberExpandParams,
  validateNonNegativeInt,
  type BranchGraphResponse,
  type BranchStatus,
  type CreateBranchDraft,
  type FamilyBranch,
  type MemberExpansionKind,
  type PatchBranchPayload,
} from './model';

function ensureBranchTree(treeId: number, branch: FamilyBranch): FamilyBranch {
  if (branch.treeId !== treeId) {
    throw new Error('Thông tin chi nhận về không thuộc cây gia phả đang xem.');
  }
  return branch;
}

function ensureGraphTree(treeId: number, response: BranchGraphResponse): BranchGraphResponse {
  if (response.graph.treeId !== treeId) {
    throw new Error('Dữ liệu sơ đồ chi không khớp cây gia phả đang xem.');
  }
  return response;
}

export type ListBranchesParams = {
  status?: BranchStatus;
  parentBranchId?: number | null;
  page?: number;
  size?: number;
};

export type OverviewBranchGraphParams = {
  focusMemberId?: number | null;
  depth?: number;
  maxNodes?: number;
  maxEdges?: number;
  /** Tree version (`graph.version`). Required whenever `afterRootId > 0`. */
  expectedVersion?: number | null;
  /** Root cursor (`> 0`) to fetch subsequent disconnected roots; cannot be combined with `focusMemberId`. */
  afterRootId?: number | null;
};

export type ExpandBranchGraphParams = {
  depth?: number;
  maxNodes?: number;
  maxEdges?: number;
  /** Tree version (`graph.version`), never `branch.version`. */
  expectedVersion?: number | null;
};

export type ExpandMemberGraphParams = {
  kind?: MemberExpansionKind;
  expectedVersion: number;
  afterRelationshipId?: number;
  limit?: number;
};

export const branchesRepository = {
  async createChild(
    branch: FamilyBranch,
    input: {
      member: MemberCreate;
      expectedTreeVersion: number;
      parentMemberId: number;
      parentageKind: 'BIOLOGICAL' | 'ADOPTIVE' | 'LEGAL';
      parentRole: 'FATHER' | 'MOTHER';
      otherParentId?: number;
      sourceNote: string;
    },
  ) {
    const member = memberCreateSchema.parse(input.member);
    if (member.familyTreeId !== branch.treeId || member.visibility !== 'MEMBERS_ONLY')
      throw Error('Hồ sơ phải thuộc cây và được chia sẻ trong dòng họ.');
    const sourceNote = input.sourceNote.trim();
    if (!sourceNote || sourceNote.length > 2000)
      throw Error('Vui lòng nhập nguồn xác nhận (tối đa 2.000 ký tự).');
    const result = await apiDataRequest(
      `/family-trees/${resourceId(branch.treeId)}/branches/${resourceId(branch.id)}/members`,
      nativeMemberSchema,
      {
        method: 'POST',
        body: JSON.stringify({
          member,
          expectedTreeVersion: validateNonNegativeInt(input.expectedTreeVersion, 'Phiên bản cây'),
          parentMemberId: positiveIdSchema.parse(input.parentMemberId),
          parentageKind: input.parentageKind,
          parentRole: input.parentRole,
          ...(input.otherParentId
            ? { otherParentId: positiveIdSchema.parse(input.otherParentId) }
            : {}),
          sourceNote,
        }),
      },
    );
    if (result.familyTreeId !== branch.treeId) throw Error('Phản hồi hồ sơ không khớp cây.');
    return result;
  },
  async patchInBranch(
    branch: FamilyBranch,
    memberId: number,
    changes: Partial<MemberCreate>,
    expectedVersion: number,
  ) {
    const body = memberPatchSchema.parse({ ...changes, expectedVersion });
    const result = await apiDataRequest(
      '/family-trees/' +
        resourceId(branch.treeId) +
        '/branches/' +
        resourceId(branch.id) +
        '/members/' +
        resourceId(memberId),
      nativeMemberSchema,
      { method: 'PATCH', body: JSON.stringify(body) },
    );
    if (result.id !== memberId || result.familyTreeId !== branch.treeId)
      throw Error('Phản hồi hồ sơ không khớp phạm vi chi.');
    return result;
  },
  async addChildInBranch(
    branch: FamilyBranch,
    parentMemberId: number,
    fullName: string,
    expectedTreeVersion: number,
    sourceNote: string,
  ) {
    if (!sourceNote.trim() || sourceNote.trim().length > 2000)
      throw Error('Vui lòng nhập nguồn xác nhận (tối đa 2.000 ký tự).');
    const member = {
      familyTreeId: positiveIdSchema.parse(branch.treeId),
      fullName: fullName.trim(),
    };
    const result = await apiDataRequest(
      '/family-trees/' + member.familyTreeId + '/branches/' + resourceId(branch.id) + '/members',
      nativeMemberSchema,
      {
        method: 'POST',
        body: JSON.stringify({
          expectedTreeVersion: validateNonNegativeInt(expectedTreeVersion, 'Phiên bản cây'),
          member,
          parentMemberId: positiveIdSchema.parse(parentMemberId),
          sourceNote: sourceNote.trim(),
          parentageKind: 'ADOPTIVE',
          parentRole: 'UNSPECIFIED',
        }),
      },
    );
    if (result.familyTreeId !== branch.treeId) throw Error('Phản hồi hồ sơ không khớp cây.');
    return result;
  },
  async management(treeId: number, branchId: number, expectedVersion: number, enabled: boolean) {
    validateNonNegativeInt(expectedVersion, 'Phiên bản chi');
    const updated = await apiDataRequest(
      `/family-trees/${resourceId(treeId)}/branches/${resourceId(branchId)}/management`,
      familyBranchSchema,
      { method: 'PUT', body: JSON.stringify({ expectedVersion, enabled }) },
    );
    if (updated.id !== branchId) throw new Error('Kết quả không khớp chi đang quản lý.');
    return ensureBranchTree(treeId, updated);
  },
  async list(treeId: number, params: ListBranchesParams = {}, signal?: AbortSignal) {
    const page = params.page ?? 0;
    const size = params.size ?? 20;
    if (!Number.isSafeInteger(page) || page < 0) {
      throw new Error('Số trang danh sách chi không hợp lệ.');
    }
    if (!Number.isSafeInteger(size) || size < 1 || size > 100) {
      throw new Error('Kích thước trang chi phải từ 1 đến 100.');
    }
    // Strict parameter allowlist: status, parentBranchId, page, size only. Never send parentBranchId=null.
    const query = new URLSearchParams({
      page: String(page),
      size: String(size),
    });
    if (params.status === 'ACTIVE' || params.status === 'ARCHIVED') {
      query.set('status', params.status);
    }
    if (params.parentBranchId !== undefined && params.parentBranchId !== null) {
      query.set('parentBranchId', resourceId(params.parentBranchId));
    }
    const result = await apiDataRequest(
      `/family-trees/${resourceId(treeId)}/branches?${query}`,
      pageSchema(familyBranchSchema),
      { signal },
    );
    result.content.forEach((row) => ensureBranchTree(treeId, row));
    return result;
  },

  /** Loads all readable pages (up to the BE's 1,000-branch cap) for parent-branch selection & hierarchy. */
  async listAll(
    treeId: number,
    status?: BranchStatus,
    signal?: AbortSignal,
  ): Promise<FamilyBranch[]> {
    const all: FamilyBranch[] = [];
    const seen = new Set<number>();
    for (let page = 0; page < 12; page += 1) {
      const res = await branchesRepository.list(treeId, { status, page, size: 100 }, signal);
      for (const item of res.content) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          all.push(item);
        }
      }
      if (res.last || res.content.length === 0 || page + 1 >= res.totalPages) break;
    }
    return all.sort((a, b) => a.id - b.id);
  },

  async detail(treeId: number, branchId: number, signal?: AbortSignal): Promise<FamilyBranch> {
    const row = await apiDataRequest(
      `/family-trees/${resourceId(treeId)}/branches/${resourceId(branchId)}`,
      familyBranchSchema,
      { signal },
    );
    if (row.id !== branchId) {
      throw new Error('Thông tin chi tiết không khớp mã chi đang mở.');
    }
    return ensureBranchTree(treeId, row);
  },

  async create(treeId: number, draft: CreateBranchDraft): Promise<FamilyBranch> {
    const payload = buildCreateBranchPayload(draft);
    const created = await apiDataRequest(
      `/family-trees/${resourceId(treeId)}/branches`,
      familyBranchSchema,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
    return ensureBranchTree(treeId, created);
  },

  async patch(
    treeId: number,
    branchId: number,
    payload: PatchBranchPayload,
  ): Promise<FamilyBranch> {
    if (!Number.isSafeInteger(payload.expectedVersion) || payload.expectedVersion < 0) {
      throw new Error('Lượt dữ liệu chi không hợp lệ.');
    }
    // Enforce strict PATCH allowlist: expectedVersion, name, description, rootMemberId, parentBranchId, status
    const body: Record<string, unknown> = {
      expectedVersion: payload.expectedVersion,
    };
    if ('name' in payload && payload.name !== undefined) body.name = payload.name;
    if ('description' in payload && payload.description !== undefined)
      body.description = payload.description;
    if ('rootMemberId' in payload && payload.rootMemberId !== undefined)
      body.rootMemberId = payload.rootMemberId;
    if ('parentBranchId' in payload && payload.parentBranchId !== undefined)
      body.parentBranchId = payload.parentBranchId;
    if ('status' in payload && payload.status !== undefined) body.status = payload.status;

    const updated = await apiDataRequest(
      `/family-trees/${resourceId(treeId)}/branches/${resourceId(branchId)}`,
      familyBranchSchema,
      {
        method: 'PATCH',
        body: JSON.stringify(body),
      },
    );
    if (updated.id !== branchId) {
      throw new Error('Kết quả cập nhật không khớp mã chi đang sửa.');
    }
    return ensureBranchTree(treeId, updated);
  },

  async overviewGraph(
    treeId: number,
    params: OverviewBranchGraphParams = {},
    signal?: AbortSignal,
  ): Promise<BranchGraphResponse> {
    const bounds = validateGraphBounds({
      depth: params.depth ?? DEFAULT_BRANCH_OVERVIEW_DEPTH,
      maxNodes: params.maxNodes ?? DEFAULT_BRANCH_MAX_NODES,
      maxEdges: params.maxEdges ?? DEFAULT_BRANCH_MAX_EDGES,
    });
    const hasFocus = params.focusMemberId !== undefined && params.focusMemberId !== null;
    const afterRootId =
      params.afterRootId !== undefined && params.afterRootId !== null
        ? validateNonNegativeInt(params.afterRootId, 'Vị trí tải tiếp nhánh gốc')
        : 0;
    if (afterRootId > 0 && hasFocus) {
      throw new Error('Không thể tải tiếp các nhánh gốc rời nhau khi đang chọn một người bắt đầu.');
    }
    if (
      afterRootId > 0 &&
      (params.expectedVersion === undefined || params.expectedVersion === null)
    ) {
      throw new Error('Cần phiên bản cây hiện tại khi tải tiếp các nhánh gốc rời nhau.');
    }

    // Strict parameter allowlist: focusMemberId, depth, maxNodes, maxEdges, expectedVersion, afterRootId only.
    const query = new URLSearchParams({
      depth: String(bounds.depth),
      maxNodes: String(bounds.maxNodes),
      maxEdges: String(bounds.maxEdges),
    });
    if (hasFocus) {
      query.set('focusMemberId', resourceId(params.focusMemberId!));
    }
    if (params.expectedVersion !== undefined && params.expectedVersion !== null) {
      query.set(
        'expectedVersion',
        String(validateNonNegativeInt(params.expectedVersion, 'Phiên bản cây gia phả')),
      );
    }
    if (afterRootId > 0) {
      query.set('afterRootId', String(afterRootId));
    }

    const response = await apiDataRequest(
      `/family-trees/${resourceId(treeId)}/branch-graph?${query}`,
      branchGraphResponseSchema,
      { signal },
    );
    if (response.branchId !== null) {
      throw new Error('Dữ liệu tổng quan chi không hợp lệ.');
    }
    return ensureGraphTree(treeId, response);
  },

  async expandBranchGraph(
    treeId: number,
    branchId: number,
    params: ExpandBranchGraphParams = {},
    signal?: AbortSignal,
  ): Promise<BranchGraphResponse> {
    const bounds = validateGraphBounds({
      depth: params.depth ?? DEFAULT_BRANCH_EXPAND_DEPTH,
      maxNodes: params.maxNodes ?? DEFAULT_BRANCH_MAX_NODES,
      maxEdges: params.maxEdges ?? DEFAULT_BRANCH_MAX_EDGES,
    });
    // Strict parameter allowlist: depth, maxNodes, maxEdges, expectedVersion only (never focusMemberId / afterRootId).
    const query = new URLSearchParams({
      depth: String(bounds.depth),
      maxNodes: String(bounds.maxNodes),
      maxEdges: String(bounds.maxEdges),
    });
    if (params.expectedVersion !== undefined && params.expectedVersion !== null) {
      query.set(
        'expectedVersion',
        String(validateNonNegativeInt(params.expectedVersion, 'Phiên bản cây gia phả')),
      );
    }
    const response = await apiDataRequest(
      `/family-trees/${resourceId(treeId)}/branches/${resourceId(branchId)}/graph?${query}`,
      branchGraphResponseSchema,
      { signal },
    );
    if (response.branchId !== branchId) {
      throw new Error('Dữ liệu mở chi không khớp chi vừa chọn.');
    }
    return ensureGraphTree(treeId, response);
  },

  /**
   * Cursor-based relationship continuation for a single member (`GET /branch-graph/members/{memberId}/expand`).
   * Strict parameter allowlist: `kind`, `expectedVersion`, `afterRelationshipId`, `limit` ONLY
   * (never `depth`, `maxNodes`, `maxEdges`, `page`, or `size`). `0` is a valid cursor.
   */
  async expandMemberGraph(
    treeId: number,
    memberId: number,
    params: ExpandMemberGraphParams,
    signal?: AbortSignal,
  ): Promise<BranchGraphResponse> {
    const targetMemberPath = resourceId(memberId);
    const validated = validateMemberExpandParams(params);
    const query = new URLSearchParams({
      kind: validated.kind,
      expectedVersion: String(validated.expectedVersion),
      afterRelationshipId: String(validated.afterRelationshipId),
      limit: String(validated.limit),
    });
    const response = await apiDataRequest(
      `/family-trees/${resourceId(treeId)}/branch-graph/members/${targetMemberPath}/expand?${query}`,
      branchGraphResponseSchema,
      { signal },
    );
    if (
      response.expansion &&
      (response.expansion.memberId !== memberId || response.expansion.kind !== validated.kind)
    ) {
      throw new Error('Kết quả tải tiếp quan hệ không khớp thành viên vừa chọn.');
    }
    return ensureGraphTree(treeId, response);
  },
};
