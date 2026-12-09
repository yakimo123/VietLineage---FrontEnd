import { z } from 'zod';
import { graphSchema, type BackendGraph } from '@/features/backend-workspace/model';

export const positiveIdSchema = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
export const nonNegativeVersionSchema = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);

export const branchStatuses = ['ACTIVE', 'ARCHIVED'] as const;
export type BranchStatus = (typeof branchStatuses)[number];
export const branchStatusSchema = z.enum(branchStatuses);

export const familyBranchSchema = z.object({
  id: positiveIdSchema,
  treeId: positiveIdSchema,
  /** Metadata version used as `expectedVersion` when PATCHing `/branches/{branchId}`. */
  version: nonNegativeVersionSchema,
  name: z.string(),
  description: z
    .string()
    .nullish()
    .transform((value) => value ?? null),
  rootMemberId: positiveIdSchema.nullish().transform((value) => value ?? null),
  parentBranchId: positiveIdSchema.nullish().transform((value) => value ?? null),
  status: branchStatusSchema,
  headUserId: positiveIdSchema.nullish().transform((value) => value ?? null),
  /** Leadership version used as `expectedVersion` when PUTting `/succession/branch-heads/{branchId}`. */
  leadershipVersion: nonNegativeVersionSchema.optional().default(0),
});
export type FamilyBranch = z.infer<typeof familyBranchSchema>;

export const branchMarkerSchema = z.object({
  branchId: positiveIdSchema,
  /** Branch metadata version reflected in this graph slice (not the tree version). */
  version: nonNegativeVersionSchema,
  name: z.string(),
  rootMemberId: positiveIdSchema,
  parentBranchId: positiveIdSchema.nullish().transform((value) => value ?? null),
  collapsed: z.boolean(),
  expandable: z.boolean(),
});
export type BranchMarker = z.infer<typeof branchMarkerSchema>;

export const branchGraphResponseSchema = z.object({
  branchId: positiveIdSchema.nullish().transform((value) => value ?? null),
  branchVersion: nonNegativeVersionSchema.nullish().transform((value) => value ?? null),
  graph: graphSchema,
  branches: z.array(branchMarkerSchema),
});
export type BranchGraphResponse = z.infer<typeof branchGraphResponseSchema>;

/** Overview defaults to depth 5 (root depth 0 -> 6 generations shown) for large 6-10 generation trees. */
export const DEFAULT_BRANCH_OVERVIEW_DEPTH = 5;
export const DEFAULT_BRANCH_EXPAND_DEPTH = 4;
export const DEFAULT_BRANCH_MAX_NODES = 500;
export const DEFAULT_BRANCH_MAX_EDGES = 1000;

export const BRANCH_NAME_MAX = 255;
export const BRANCH_DESCRIPTION_MAX = 2000;

export const branchStatusTexts: Record<BranchStatus, string> = {
  ACTIVE: 'Đang hoạt động',
  ARCHIVED: 'Đã lưu trữ',
};

export type CreateBranchDraft = {
  name: string;
  description?: string | null;
  rootMemberId?: number | null;
  parentBranchId?: number | null;
};

export type CreateBranchPayload = {
  name: string;
  description: string | null;
  rootMemberId: number | null;
  parentBranchId: number | null;
};

export type PatchBranchDraft = {
  name: string;
  description: string | null;
  rootMemberId: number | null;
  parentBranchId: number | null;
  status?: BranchStatus;
};

export type PatchBranchPayload = {
  expectedVersion: number;
  name?: string;
  description?: string | null;
  rootMemberId?: number | null;
  parentBranchId?: number | null;
  status?: BranchStatus;
};

function normalizeNullablePositiveId(
  value: number | null | undefined,
  label: string,
): number | null {
  if (value === null || value === undefined) return null;
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new Error(`${label} không hợp lệ.`);
  }
  return value;
}

function normalizeName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new Error('Tên chi không được để trống.');
  }
  if (trimmed.length > BRANCH_NAME_MAX) {
    throw new Error(`Tên chi tối đa ${BRANCH_NAME_MAX} ký tự.`);
  }
  return trimmed;
}

function normalizeDescription(description: string | null | undefined): string | null {
  if (description === null || description === undefined) return null;
  const trimmed = description.trim();
  if (!trimmed) return null;
  if (trimmed.length > BRANCH_DESCRIPTION_MAX) {
    throw new Error(`Mô tả chi tối đa ${BRANCH_DESCRIPTION_MAX.toLocaleString('vi-VN')} ký tự.`);
  }
  return trimmed;
}

/**
 * Strict allowlist payload for `POST /family-trees/{treeId}/branches`.
 * Never includes `expectedVersion`, `status`, `id`, `treeId`, `clanId`, `headUserId`, or `ownerId`.
 */
export function buildCreateBranchPayload(draft: CreateBranchDraft): CreateBranchPayload {
  return {
    name: normalizeName(draft.name),
    description: normalizeDescription(draft.description),
    rootMemberId: normalizeNullablePositiveId(draft.rootMemberId, 'Hồ sơ người gốc'),
    parentBranchId: normalizeNullablePositiveId(draft.parentBranchId, 'Chi cha'),
  };
}

/**
 * Strict minimal diff payload for `PATCH /family-trees/{treeId}/branches/{branchId}`.
 * Omitted fields keep existing values on BE; cleared nullable fields are sent explicitly as `null`.
 * Never includes read-only fields (`id`, `treeId`, `headUserId`, `leadershipVersion`).
 */
export function buildPatchBranchPayload(
  original: FamilyBranch,
  draft: PatchBranchDraft,
): { payload: PatchBranchPayload; hasChanges: boolean } {
  if (!Number.isSafeInteger(original.version) || original.version < 0) {
    throw new Error('Lượt dữ liệu của chi không hợp lệ.');
  }
  const name = normalizeName(draft.name);
  const description = normalizeDescription(draft.description);
  const rootMemberId = normalizeNullablePositiveId(draft.rootMemberId, 'Hồ sơ người gốc');
  const parentBranchId = normalizeNullablePositiveId(draft.parentBranchId, 'Chi cha');
  if (parentBranchId !== null && parentBranchId === original.id) {
    throw new Error('Chi không được tự chọn chính mình làm chi cha.');
  }

  const payload: PatchBranchPayload = {
    expectedVersion: original.version,
  };
  let hasChanges = false;

  if (name !== original.name) {
    payload.name = name;
    hasChanges = true;
  }
  if (description !== (original.description ?? null)) {
    payload.description = description;
    hasChanges = true;
  }
  if (rootMemberId !== (original.rootMemberId ?? null)) {
    payload.rootMemberId = rootMemberId;
    hasChanges = true;
  }
  if (parentBranchId !== (original.parentBranchId ?? null)) {
    payload.parentBranchId = parentBranchId;
    hasChanges = true;
  }
  if (draft.status !== undefined && draft.status !== original.status) {
    payload.status = draft.status;
    hasChanges = true;
  }

  return { payload, hasChanges };
}

export function validateGraphBounds(options: {
  depth?: number;
  maxNodes?: number;
  maxEdges?: number;
}) {
  const depth = options.depth ?? DEFAULT_BRANCH_OVERVIEW_DEPTH;
  const maxNodes = options.maxNodes ?? DEFAULT_BRANCH_MAX_NODES;
  const maxEdges = options.maxEdges ?? DEFAULT_BRANCH_MAX_EDGES;
  if (!Number.isSafeInteger(depth) || depth < 0 || depth > 20) {
    throw new Error('Độ sâu hiển thị phải từ 0 đến 20 đời.');
  }
  if (!Number.isSafeInteger(maxNodes) || maxNodes < 1 || maxNodes > 1000) {
    throw new Error('Giới hạn hồ sơ tải mỗi lượt phải từ 1 đến 1.000.');
  }
  if (!Number.isSafeInteger(maxEdges) || maxEdges < 1 || maxEdges > 4000) {
    throw new Error('Giới hạn quan hệ tải mỗi lượt phải từ 1 đến 4.000.');
  }
  return { depth, maxNodes, maxEdges };
}

export type ProjectedBranchGraph = BackendGraph;
