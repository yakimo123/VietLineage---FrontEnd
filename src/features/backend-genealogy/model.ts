import { z } from 'zod';
import {
  genealogyDateSchema,
  memberDetailSchema,
  relationshipTypeSchema,
} from '@/features/backend-workspace/model';

export const serverId = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
export const serverVersion = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const visibilitySchema = z.enum(['MEMBERS_ONLY', 'RESTRICTED']);
export const nameTypes = [
  'ALIAS',
  'FORMER',
  'TABOO',
  'HOUSEHOLD',
  'RELIGIOUS',
  'ROMANIZED',
  'COURTESY',
  'PEN_NAME',
] as const;
export const aliasInputSchema = z
  .object({
    value: z.string().trim().min(1).max(255),
    nameType: z.enum(nameTypes),
    visibility: visibilitySchema,
    sourceNote: z.string().max(2000).nullish(),
  })
  .strict();
export type NameType = (typeof nameTypes)[number];
export const isNameType = (value: string): value is NameType =>
  (nameTypes as readonly string[]).includes(value);
/**
 * Aliases as stored. Older or imported records can carry a type the save form no longer offers
 * (the BE demo seed has NICKNAME), so a read never rejects the whole profile because of one.
 */
export const aliasSchema = z.object({
  id: serverId,
  value: z.string(),
  nameType: z.string().min(1).max(40),
  visibility: visibilitySchema,
  sourceNote: z.string().nullish(),
});
export const nativeMemberSchema = memberDetailSchema.extend({
  names: z.array(aliasSchema),
  userId: serverId.nullish(),
  avatarUrl: z.string().nullish(),
  erasurePending: z.boolean(),
  directIdentifiersRemoved: z.boolean(),
  mergedIntoId: serverId.nullish(),
  anniversarySchedulingStatus: z.string().optional(),
  lunarConversionStatus: z.string().optional(),
});
export type NativeMember = z.infer<typeof nativeMemberSchema>;
export function memberLifecycleBlockReason(
  member: Pick<NativeMember, 'erasurePending' | 'directIdentifiersRemoved' | 'mergedIntoId'>,
): string | null {
  if (member.directIdentifiersRemoved)
    return 'Thông tin định danh đã được gỡ khỏi hồ sơ. Không thể khôi phục dữ liệu đã gỡ.';
  if (member.erasurePending)
    return 'Hồ sơ đang trong quy trình gỡ thông tin định danh. Hãy kiểm tra yêu cầu riêng tư trước khi thao tác.';
  if (member.mergedIntoId != null)
    return 'Hồ sơ đã hợp nhất vào hồ sơ khác nên không thể khôi phục riêng.';
  return null;
}
export const relationshipSchema = z.object({
  id: serverId,
  familyTreeId: serverId,
  version: serverVersion,
  fromMemberId: serverId,
  toMemberId: serverId,
  relationshipType: relationshipTypeSchema,
  parentageKind: z.enum(['BIOLOGICAL', 'ADOPTIVE', 'LEGAL']).nullish(),
  parentRole: z.enum(['FATHER', 'MOTHER', 'UNSPECIFIED']).nullish(),
  visibility: visibilitySchema,
  status: z.enum(['PROPOSED', 'ACCEPTED', 'DISPUTED', 'REJECTED']),
  partnershipState: z
    .enum(['ACTIVE', 'DIVORCED', 'SEPARATED', 'WIDOWED', 'ANNULLED', 'ENDED', 'UNKNOWN'])
    .nullish(),
  validFrom: genealogyDateSchema.nullish(),
  validUntil: genealogyDateSchema.nullish(),
  episode: z.string().nullish(),
  // Required only once a link is ACCEPTED (DB check); proposed/disputed links may have none.
  sourceNote: z.string().nullish(),
  description: z.string().nullish(),
  assertedGenerations: z.number().int().positive().nullish(),
  historicalRecordReason: z.string().nullish(),
  affectedPartnerships: z
    .array(z.object({ relationshipId: serverId, status: z.string() }))
    .max(100)
    .optional(),
  affectedPartnershipsTruncated: z.boolean().optional(),
  warnings: z.array(z.string()),
});
export type NativeRelationship = z.infer<typeof relationshipSchema>;
export const proposalSchema = z.object({
  id: serverId,
  version: serverVersion,
  treeId: serverId,
  proposerId: serverId,
  action: z.enum(['PATCH_MEMBER', 'CREATE_RELATIONSHIP', 'PATCH_RELATIONSHIP']).nullish(),
  targetId: serverId.nullish(),
  title: z.string(),
  description: z.string().nullish(),
  status: z.enum(['DRAFT', 'PENDING', 'APPROVED', 'REJECTED', 'CANCELLED']),
  payloadJson: z.string().nullish(),
});
export type NativeProposal = z.infer<typeof proposalSchema>;
export const historySchema = z.object({
  id: serverId,
  actorId: serverId.nullish(),
  actionType: z.string(),
  entityType: z.string(),
  entityId: serverId.nullish(),
  oldValue: z.string().nullish(),
  newValue: z.string().nullish(),
  createdAt: z.string(),
});
export const searchMemberSchema = z.object({
  id: serverId,
  fullName: z.string(),
  gender: z.string().nullish(),
  birthYear: z.number().int().nullish(),
  lifeStatus: z.string(),
  hometown: z.string().nullish(),
  avatarUrl: z.string().nullish(),
  archived: z.boolean(),
  matchedBy: z.string().nullish(),
});
export const searchPageSchema = z.object({
  content: z.array(searchMemberSchema),
  pageNumber: serverVersion,
  pageSize: serverId,
  totalElements: serverVersion.nullish(),
  totalPages: serverVersion.nullish(),
  last: z.boolean().nullish(),
  scopedTotalElements: serverVersion,
  completeness: z.enum(['LIMIT_REACHED', 'SCOPE_COMPLETE']),
  graphVersion: serverVersion.nullish(),
  generationDistances: z.record(z.string(), z.array(z.number().int())),
});
export const accountLinkSchema = z.object({
  id: serverId,
  version: serverVersion,
  treeId: serverId,
  memberId: serverId,
  targetUserId: serverId,
  status: z.enum(['PENDING', 'CONFIRMED', 'REVOKED']),
  confirmedAt: z.string().nullish(),
  revokedAt: z.string().nullish(),
});
export const privacySchema = z.object({
  id: serverId,
  version: serverVersion,
  memberId: serverId,
  memberVersion: serverVersion,
  status: z.enum(['PENDING', 'PROCESSING', 'REQUIRES_MANUAL_REVIEW', 'COMPLETED']),
  scope: z.string(),
  externalCopiesAttested: z.boolean(),
  completedAt: z.string().nullish(),
  purgeNotBefore: z.string().nullish(),
});
export const evidenceSchema = z.object({
  id: serverId,
  version: serverVersion,
  memberId: serverId,
  title: z.string(),
  description: z.string().nullish(),
  sourceType: z.string(),
  sourceUrl: z.string().nullish(),
  visibility: visibilitySchema,
  providedById: serverId.nullish(),
  checkedById: serverId.nullish(),
  fileState: z.string().nullish(),
  relationshipIds: z.array(serverId),
});
export const siblingSchema = z.object({
  id: serverId,
  version: serverVersion,
  parentId: serverId,
  olderMemberId: serverId,
  youngerMemberId: serverId,
  visibility: visibilitySchema,
  // The server blanks the note for everyone but the tree owner (SiblingOrderServiceImpl).
  sourceNote: z.string().nullish(),
});
export const duplicatesSchema = z.object({
  treeId: serverId,
  treeVersion: serverVersion,
  sourceMemberId: serverId,
  sourceVersion: serverVersion,
  detectionMethod: z.string(),
  totalCandidates: serverVersion,
  limit: serverId,
  hasMore: z.boolean(),
  candidates: z.array(
    z.object({
      memberId: serverId,
      version: serverVersion,
      fullName: z.string(),
      rankingScore: z.number().int(),
      signals: z.array(z.string()),
      warnings: z.array(z.string()),
    }),
  ),
});
export const duplicateReviewSchema = z.object({
  id: serverId,
  treeId: serverId.nullish(),
  sourceMemberId: serverId,
  duplicateMemberId: serverId,
  version: serverVersion,
  status: z.string(),
  reviewedAt: z.string().nullish(),
  observedTreeVersion: serverVersion,
  observedSourceVersion: serverVersion,
  observedDuplicateVersion: serverVersion,
  detectionMethod: z.string().nullish(),
  currentness: z.string(),
});
export const duplicatePreviewSchema = z.object({
  treeId: serverId,
  treeVersion: serverVersion,
  memberAId: serverId,
  aVersion: serverVersion,
  memberBId: serverId,
  bVersion: serverVersion,
  detectionMethod: z.string(),
  snapshotKey: z.string().regex(/^[0-9a-f]{64}$/),
  review: duplicateReviewSchema.nullish(),
  match: z
    .object({
      rankingScore: z.number().int(),
      signals: z.array(z.string()),
      warnings: z.array(z.string()),
    })
    .nullish(),
  allowedActions: z.array(z.enum(['DISMISS', 'CONFIRM', 'REOPEN'])),
});
export const mergePreviewSchema = z.object({
  treeId: serverId,
  treeVersion: serverVersion,
  source: nativeMemberSchema,
  target: nativeMemberSchema,
  // The projection leaves aliases out (null): they are moved, not merged, by the server.
  projectedTarget: nativeMemberSchema.extend({ names: z.array(aliasSchema).nullish() }),
  referenceCounts: z.record(z.string(), serverVersion),
  conflicts: z.array(z.string()),
  warnings: z.array(z.string()),
  consentRevocationRequired: z.boolean(),
});
export const evidenceFileSchema = z.object({
  url: z.string().url(),
  httpMethod: z.enum(['GET', 'PUT']),
  expiresAt: z.string(),
  requiredHeaders: z.record(z.string(), z.string()),
  evidenceVersion: serverVersion.nullish(),
});
export const memberCreateSchema = z
  .object({
    familyTreeId: serverId,
    fullName: z
      .string()
      .trim()
      .min(1)
      .max(255)
      .regex(/\p{L}/u, 'Họ tên cần có ít nhất một chữ cái.'),
    gender: z.enum(['MALE', 'FEMALE', 'OTHER', 'UNKNOWN']).nullish(),
    lifeStatus: z.enum(['ALIVE', 'DECEASED', 'UNKNOWN', 'MISSING']),
    visibility: visibilitySchema,
    unknownName: z.boolean(),
    names: z.array(aliasInputSchema).max(30),
    birthDate: genealogyDateSchema.nullish(),
    deathDate: genealogyDateSchema.nullish(),
    deathAnniversary: genealogyDateSchema.nullish(),
    biography: z.string().max(5000).nullish(),
    hometown: z.string().max(255).nullish(),
    avatarUrl: z.string().max(512).nullish(),
    generationLevel: z.number().int().min(1).max(1000).nullish(),
  })
  .strict();
export type MemberCreate = z.infer<typeof memberCreateSchema>;
/** An alias while it is edited: a stored type the save form no longer offers is kept as it is. */
export type AliasDraft = Omit<MemberCreate['names'][number], 'nameType'> & { nameType: string };
/** Aliases ready to save, or a plain-language reason while one still has a type that cannot be saved. */
export function savableNames(names: AliasDraft[]): MemberCreate['names'] {
  const stale = names.find((name) => !isNameType(name.nameType));
  if (stale)
    throw new Error(
      `Hãy chọn lại loại tên cho “${stale.value}”: loại “${nameTypeLabel(stale.nameType)}” không còn dùng khi lưu.`,
    );
  return names as MemberCreate['names'];
}
export const memberPatchSchema = memberCreateSchema
  .omit({ familyTreeId: true })
  .partial()
  .extend({ expectedVersion: serverVersion })
  .strict()
  .refine((v) => Object.keys(v).length > 1, 'Chưa có thay đổi.');
const relationshipFieldsSchema = relationshipSchema
  .omit({
    id: true,
    familyTreeId: true,
    version: true,
    warnings: true,
    affectedPartnerships: true,
    affectedPartnershipsTruncated: true,
  })
  .extend({
    sourceNote: z.string().trim().min(1).max(2000),
    historicalRecordReason: z.string().trim().min(1).max(2000).nullish(),
    description: z.string().max(255).nullish(),
    episode: z.string().max(100).nullish(),
    assertedGenerations: z.number().int().min(1).max(50).nullish(),
  })
  .strict();
export const relationshipInputSchema = relationshipFieldsSchema
  // Creating a biological child names the other parent too (BE cc80755): the two must already be
  // partners on the tree, and the server then records that parent's link itself.
  .extend({ otherParentId: serverId.nullish() })
  .refine((v) => v.fromMemberId !== v.toMemberId, 'Hai hồ sơ phải khác nhau.')
  .refine(
    (v) =>
      v.otherParentId == null ||
      (v.otherParentId !== v.fromMemberId && v.otherParentId !== v.toMemberId),
    'Cha/mẹ còn lại phải là một người khác.',
  );
/** Fields a change may carry; the server merges them over the stored link. */
export const relationshipPatchSchema = relationshipFieldsSchema.partial();
export type RelationshipInput = z.infer<typeof relationshipInputSchema>;
export const labels = {
  visibility: { MEMBERS_ONLY: 'Thành viên được phép xem', RESTRICTED: 'Hạn chế' },
  status: {
    PROPOSED: 'Đề xuất',
    ACCEPTED: 'Đã chấp nhận',
    DISPUTED: 'Còn tranh luận',
    REJECTED: 'Bị từ chối',
  },
  life: { ALIVE: 'Đang sống', DECEASED: 'Đã mất', UNKNOWN: 'Chưa rõ', MISSING: 'Mất tích' },
  gender: { MALE: 'Nam', FEMALE: 'Nữ', OTHER: 'Khác', UNKNOWN: 'Chưa rõ' },
  partnership: {
    ACTIVE: 'Đang tiếp diễn',
    DIVORCED: 'Ly hôn',
    SEPARATED: 'Ly thân',
    WIDOWED: 'Góa',
    ANNULLED: 'Hủy hôn',
    ENDED: 'Kết thúc',
    UNKNOWN: 'Chưa rõ',
  },
} as const;
export const nameTypeLabels: Record<(typeof nameTypes)[number], string> = {
  ALIAS: 'Tên gọi khác',
  FORMER: 'Tên cũ',
  TABOO: 'Tên húy',
  HOUSEHOLD: 'Tên ở nhà',
  RELIGIOUS: 'Pháp danh / tên thánh',
  ROMANIZED: 'Tên phiên âm',
  COURTESY: 'Tên tự',
  PEN_NAME: 'Bút danh',
};
/** Stored types the save form does not offer; any other unknown type reads as a plain alias. */
const storedNameTypeLabels: Record<string, string> = { NICKNAME: 'Tên thường gọi' };
export function nameTypeLabel(type: string) {
  return isNameType(type) ? nameTypeLabels[type] : (storedNameTypeLabels[type] ?? 'Tên gọi khác');
}
export const proposalActionLabels: Record<string, string> = {
  PATCH_MEMBER: 'Sửa hồ sơ',
  CREATE_RELATIONSHIP: 'Thêm quan hệ',
  PATCH_RELATIONSHIP: 'Sửa quan hệ',
};
export const proposalStatusLabels: Record<string, string> = {
  DRAFT: 'Cần bổ sung',
  PENDING: 'Chờ duyệt',
  APPROVED: 'Đã duyệt',
  REJECTED: 'Đã từ chối',
  CANCELLED: 'Đã hủy',
};
const historyActions: Record<string, string> = {
  CREATE: 'Thêm',
  UPDATE: 'Cập nhật',
  PATCH: 'Cập nhật',
  DELETE: 'Xóa',
  ARCHIVE: 'Lưu trữ',
  RESTORE: 'Khôi phục',
  MERGE: 'Hợp nhất',
  APPROVE: 'Duyệt',
  REJECT: 'Từ chối',
  PROPOSE: 'Gửi',
  REVIEW_APPROVED: 'Duyệt',
  REVIEW_REJECTED: 'Từ chối',
  REVIEW_REQUEST_CHANGES: 'Trả lại',
  ERASE: 'Gỡ định danh',
};
const historyEntities: Record<string, string> = {
  MEMBER: 'hồ sơ',
  FAMILY_MEMBER: 'hồ sơ',
  RELATIONSHIP: 'quan hệ',
  FAMILY_RELATIONSHIP: 'quan hệ',
  TREE: 'cây gia phả',
  FAMILY_TREE: 'cây gia phả',
  EVIDENCE: 'nguồn tư liệu',
  SOURCE: 'nguồn tư liệu',
  PROPOSAL: 'đề xuất',
  NAME: 'tên gọi',
  ACCOUNT_LINK: 'liên kết tài khoản',
  PRIVACY_REQUEST: 'yêu cầu riêng tư',
  DUPLICATE_REVIEW: 'hồ sơ nghi trùng',
};
/** Whole sentences where “action + entity” would read awkwardly. */
const historySentences: Record<string, string> = {
  'PROPOSE:PROPOSAL': 'Gửi đề xuất chỉnh sửa',
  'REVIEW_APPROVED:PROPOSAL': 'Duyệt đề xuất chỉnh sửa',
  'REVIEW_REJECTED:PROPOSAL': 'Từ chối đề xuất chỉnh sửa',
  'REVIEW_REQUEST_CHANGES:PROPOSAL': 'Trả lại đề xuất để bổ sung',
  'MERGE:MEMBER': 'Hợp nhất hồ sơ trùng',
  'PRIVACY_REQUEST:MEMBER': 'Gửi yêu cầu riêng tư cho hồ sơ',
  'REMOVE_DIRECT_IDENTIFIERS:MEMBER': 'Gỡ thông tin định danh khỏi hồ sơ',
  'DUPLICATE_DISMISS:DUPLICATE_REVIEW': 'Bỏ qua cặp hồ sơ nghi trùng',
  'DUPLICATE_CONFIRM:DUPLICATE_REVIEW': 'Xác nhận hồ sơ trùng',
  'DUPLICATE_REOPEN:DUPLICATE_REVIEW': 'Mở lại rà soát hồ sơ trùng',
};
/** “CREATE RELATIONSHIP” → “Thêm quan hệ”; codes not known yet read as a plain “change”. */
export function historyLabel(actionType: string, entityType: string) {
  const sentence = historySentences[`${actionType}:${entityType}`];
  if (sentence) return sentence;
  const action = historyActions[actionType] ?? 'Thay đổi';
  const entity = entityType ? (historyEntities[entityType] ?? 'dữ liệu gia phả') : '';
  return `${action} ${entity}`.trim();
}
/** Short verb for filters: “Thêm”, “Gửi đề xuất”… */
export function historyActionLabel(actionType: string) {
  if (actionType === 'PROPOSE') return 'Gửi đề xuất';
  if (actionType.startsWith('REVIEW_'))
    return historySentences[`${actionType}:PROPOSAL`] ?? 'Xử lý đề xuất';
  if (actionType === 'PRIVACY_REQUEST') return 'Yêu cầu riêng tư';
  if (actionType === 'REMOVE_DIRECT_IDENTIFIERS') return 'Gỡ thông tin định danh';
  if (actionType.startsWith('DUPLICATE_')) return 'Rà soát hồ sơ trùng';
  return historyActions[actionType] ?? 'Thay đổi khác';
}
export function changedFields<T extends Record<string, unknown>>(
  current: T,
  next: Record<string, unknown>,
) {
  return Object.fromEntries(
    Object.entries(next).filter(
      ([key, value]) => JSON.stringify(current[key] ?? null) !== JSON.stringify(value ?? null),
    ),
  );
}
export function idValue(text: string) {
  if (!/^[1-9]\d*$/.test(text)) throw new Error('Hãy chọn một hồ sơ hợp lệ trong cây.');
  return serverId.parse(Number(text));
}
