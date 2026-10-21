import { z } from 'zod';
const id = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const version = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const reportStatus = z.enum(['PENDING', 'REVIEWING', 'RESOLVED', 'REJECTED']);
export const reportOutcome = z.enum([
  'ACTION_VERIFIED',
  'NOT_SUBSTANTIATED',
  'NO_VIOLATION',
  'INSUFFICIENT_INFORMATION',
]);
export const reportTarget = z.discriminatedUnion('type', [
  z.object({ type: z.literal('CLAN_WEBSITE') }).strict(),
  z
    .object({
      type: z.literal('POST'),
      postSlug: z
        .string()
        .min(3)
        .max(100)
        .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    })
    .strict(),
  z.object({ type: z.literal('FAMILY_MEMBER'), treeId: id, memberId: id }).strict(),
  z.object({ type: z.literal('FAMILY_RELATIONSHIP'), treeId: id, relationshipId: id }).strict(),
]);
export const targetLabels = {
  CLAN_WEBSITE: 'Trang dòng họ',
  POST: 'Bài viết',
  FAMILY_MEMBER: 'Hồ sơ gia phả',
  FAMILY_RELATIONSHIP: 'Quan hệ gia phả',
};
export const statusLabels = {
  PENDING: 'Chờ xem xét',
  REVIEWING: 'Đang xem xét',
  RESOLVED: 'Đã xử lý',
  REJECTED: 'Không chấp nhận',
};
export const outcomeLabels = {
  ACTION_VERIFIED: 'Hành động đã được BE kiểm chứng',
  NOT_SUBSTANTIATED: 'Chưa có căn cứ',
  NO_VIOLATION: 'Không vi phạm',
  INSUFFICIENT_INFORMATION: 'Chưa đủ thông tin',
};
export const reasonLabels: Record<string, string> = {
  CONTENT_INACCURACY: 'Nội dung chưa chính xác',
  PRIVACY_CONCERN: 'Vấn đề quyền riêng tư',
  INAPPROPRIATE_CONTENT: 'Nội dung không phù hợp',
  PROFILE_INACCURACY: 'Hồ sơ chưa chính xác',
  DUPLICATE_PROFILE: 'Trùng hồ sơ',
  RELATIONSHIP_INACCURACY: 'Quan hệ chưa chính xác',
  INVALID_RELATIONSHIP: 'Quan hệ không hợp lệ',
  OTHER: 'Lý do khác',
};
export function reportReasons(type: keyof typeof targetLabels) {
  return type === 'CLAN_WEBSITE' || type === 'POST'
    ? ['CONTENT_INACCURACY', 'PRIVACY_CONCERN', 'INAPPROPRIATE_CONTENT', 'OTHER']
    : type === 'FAMILY_MEMBER'
      ? ['PROFILE_INACCURACY', 'DUPLICATE_PROFILE', 'PRIVACY_CONCERN', 'OTHER']
      : ['RELATIONSHIP_INACCURACY', 'INVALID_RELATIONSHIP', 'PRIVACY_CONCERN', 'OTHER'];
}
export const createReportSchema = z
  .object({
    requestId: z.uuid(),
    target: reportTarget,
    reasonCode: z.string(),
    description: z.string().trim().min(10).max(4000),
    concernsOwner: z.boolean(),
  })
  .strict()
  .refine((value) => reportReasons(value.target.type).includes(value.reasonCode), {
    message: 'Lý do chưa đúng loại đối tượng.',
    path: ['reasonCode'],
  });
export type CreateReport = z.infer<typeof createReportSchema>;
export const receiptSchema = z.object({
  id,
  version,
  status: reportStatus,
  submittedAt: z.string(),
  updatedAt: z.string(),
  reviewAvailability: z.enum([
    'AVAILABLE',
    'INDEPENDENT_REVIEW_REQUIRED',
    'TARGET_UNAVAILABLE',
    'REVIEW_UNAVAILABLE',
  ]),
  outcomeCode: reportOutcome.nullish(),
});
export const queueSchema = receiptSchema.extend({
  contentAvailable: z.boolean(),
  target: reportTarget.nullish(),
  reasonCode: z.string().nullish(),
});
export const detailSchema = receiptSchema.extend({
  submittedContent: z
    .object({
      target: reportTarget,
      reasonCode: z.string(),
      description: z.string(),
      concernsOwner: z.boolean(),
    })
    .nullish(),
  review: z
    .object({
      reviewerId: id.nullish(),
      startedAt: z.string().nullish(),
      submittedTargetVersion: version.nullish(),
      reviewedTargetVersion: version.nullish(),
      currentTargetVersion: version,
      note: z.string().nullish(),
    })
    .nullish(),
});
export type ReportDetail = z.infer<typeof detailSchema>;
export const historySchema = z.object({
  id,
  eventType: z.enum(['SUBMITTED', 'REVIEW_STARTED', 'CONCLUDED', 'CONTENT_SCRUBBED']),
  reportVersion: version,
  actorId: id.nullish(),
  occurredAt: z.string(),
  fromStatus: reportStatus.nullish(),
  toStatus: reportStatus.nullish(),
  observedTargetVersion: version.nullish(),
  outcomeCode: reportOutcome.nullish(),
  reviewedTargetVersion: version.nullish(),
  currentTargetVersion: version.nullish(),
  actionKind: z.string().nullish(),
  actionId: id.nullish(),
});
export const concludeSchema = z.discriminatedUnion('decision', [
  z
    .object({
      expectedVersion: version,
      expectedTargetVersion: version,
      decision: z.literal('REJECTED'),
      outcomeCode: z.enum(['NOT_SUBSTANTIATED', 'NO_VIOLATION', 'INSUFFICIENT_INFORMATION']),
      note: z.string().trim().min(10).max(2000),
    })
    .strict(),
  z
    .object({
      expectedVersion: version,
      expectedTargetVersion: version,
      decision: z.literal('RESOLVED'),
      outcomeCode: z.literal('ACTION_VERIFIED'),
      note: z.string().trim().min(10).max(2000),
      actionReference: z
        .object({
          type: z
            .string()
            .max(64)
            .regex(/^[A-Z_]+$/),
          id,
        })
        .strict(),
    })
    .strict(),
]);
export const availabilityLabels = {
  AVAILABLE: 'Có thể xem xét theo BE',
  INDEPENDENT_REVIEW_REQUIRED: 'Cần người kiểm tra độc lập',
  TARGET_UNAVAILABLE: 'Đối tượng hoặc nội dung không còn khả dụng',
  REVIEW_UNAVAILABLE: 'Kênh xem xét chưa khả dụng',
};
