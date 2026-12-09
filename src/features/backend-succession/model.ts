import { z } from 'zod';
import { formatVietnamDateTime, parseServerTime } from '@/shared/lib/vietnam-time';

export const positiveIntSchema = z.number().int().positive();
export const versionSchema = z.number().int().min(0);

export const successionTriggers = ['DEATH', 'INCAPACITY', 'UNREACHABLE', 'OTHER'] as const;
export type SuccessionTrigger = (typeof successionTriggers)[number];

export const successionStatuses = [
  'UNDER_REVIEW',
  'OBJECTION_WINDOW',
  'DISPUTED',
  'REJECTED',
  'COMPLETED',
  'CANCELLED',
  'INVALIDATED',
] as const;
export type SuccessionStatus = (typeof successionStatuses)[number];

export const openSuccessionStatuses = new Set<SuccessionStatus>([
  'UNDER_REVIEW',
  'OBJECTION_WINDOW',
  'DISPUTED',
]);

export const designationChoices = ['PRIMARY', 'BACKUP'] as const;
export type DesignationChoice = (typeof designationChoices)[number];

export const confirmDecisions = ['CONFIRM', 'REJECT'] as const;
export type ConfirmDecision = (typeof confirmDecisions)[number];

export { familyBranchSchema, type FamilyBranch } from '@/features/backend-branches/model';

export const successionPlanSchema = z.object({
  id: positiveIntSchema,
  version: versionSchema,
  revision: versionSchema,
  clanId: positiveIntSchema,
  branchId: positiveIntSchema.nullish(),
  holderUserId: positiveIntSchema,
  primaryUserId: positiveIntSchema,
  backupUserId: positiveIntSchema.nullish(),
  primaryAccepted: z.boolean(),
  backupAccepted: z.boolean(),
  revoked: z.boolean(),
  requiredConfirmations: z.number().int().positive(),
  objectionDays: z.number().int().positive(),
});
export type SuccessionPlan = z.infer<typeof successionPlanSchema>;

export const successionEvidenceSchema = z.object({
  id: positiveIntSchema,
  uploaderUserId: positiveIntSchema,
  contentType: z.string(),
  sizeBytes: z.number().int().min(0),
  state: z.string(),
});
export type SuccessionEvidence = z.infer<typeof successionEvidenceSchema>;

export const successionStatementSchema = z.object({
  id: positiveIntSchema,
  revision: versionSchema,
  actorUserId: positiveIntSchema,
  kind: z.string(),
  reason: z.string().nullish(),
  recordedAt: z.string(),
});
export type SuccessionStatement = z.infer<typeof successionStatementSchema>;

export const successionRequestSchema = z.object({
  id: positiveIntSchema,
  version: versionSchema,
  revision: versionSchema,
  clanId: positiveIntSchema,
  branchId: positiveIntSchema.nullish(),
  holderUserId: positiveIntSchema,
  candidateUserId: positiveIntSchema,
  requesterUserId: positiveIntSchema,
  planId: positiveIntSchema.nullish(),
  backupCandidate: z.boolean(),
  status: z.enum(successionStatuses),
  triggerType: z.enum(successionTriggers).nullish(),
  description: z.string().nullish(),
  candidateAccepted: z.boolean(),
  validConfirmations: z.number().int().min(0),
  requiredConfirmations: z.number().int().positive(),
  objectionDays: z.number().int().positive(),
  windowEndsAt: z.string().nullish(),
  completedAt: z.string().nullish(),
  authorityCurrent: z.boolean(),
  evidence: z.array(successionEvidenceSchema).default([]),
  statements: z.array(successionStatementSchema).default([]),
});
export type SuccessionRequest = z.infer<typeof successionRequestSchema>;

export const successionNoticeSchema = z.object({
  id: positiveIntSchema,
  clanId: positiveIntSchema,
  referenceType: z.string(),
  referenceId: positiveIntSchema,
  title: z.string(),
  status: z.enum(['PENDING', 'SENT', 'FAILED', 'READ']),
  createdAt: z.string(),
});
export type SuccessionNotice = z.infer<typeof successionNoticeSchema>;

export const privateMediaFileSchema = z.object({
  url: z.string().min(1),
  httpMethod: z.string().min(1),
  expiresAt: z.string().min(1),
  requiredHeaders: z.record(z.string(), z.string()).nullish(),
});
export type PrivateMediaFile = z.infer<typeof privateMediaFileSchema>;

export const successionUploadSchema = z.object({
  evidenceId: positiveIntSchema,
  file: privateMediaFileSchema,
});
export type SuccessionUpload = z.infer<typeof successionUploadSchema>;

export const triggerTexts: Record<SuccessionTrigger, string> = {
  DEATH: 'Người giữ quyền đã qua đời',
  INCAPACITY: 'Mất khả năng đảm nhiệm công việc dòng họ',
  UNREACHABLE: 'Không thể liên lạc trong thời gian dài',
  OTHER: 'Lý do khác cần bàn giao dự phòng',
};

export const statusTexts: Record<SuccessionStatus, string> = {
  UNDER_REVIEW: 'Đang thẩm tra',
  OBJECTION_WINDOW: 'Thời hạn phản đối',
  DISPUTED: 'Đang tranh chấp',
  REJECTED: 'Đã từ chối',
  COMPLETED: 'Đã hoàn tất',
  CANCELLED: 'Đã hủy',
  INVALIDATED: 'Hết hiệu lực',
};

export const statusTones: Record<SuccessionStatus, 'gold' | 'green' | 'neutral'> = {
  UNDER_REVIEW: 'gold',
  OBJECTION_WINDOW: 'gold',
  DISPUTED: 'gold',
  REJECTED: 'neutral',
  COMPLETED: 'green',
  CANCELLED: 'neutral',
  INVALIDATED: 'neutral',
};

export const statementKindTexts: Record<string, string> = {
  AMEND: 'Cập nhật nội dung khai báo',
  CANDIDATE_ACCEPT: 'Ứng viên tiếp nhận hồ sơ',
  CONFIRM: 'Thành viên hội đồng xác nhận hợp lệ',
  REJECT: 'Thành viên hội đồng từ chối',
  OBJECTION: 'Thành viên gửi phản đối',
  RESOLVE: 'Hội đồng giải quyết tranh chấp, mở thẩm tra lại',
  CANCEL: 'Hủy hồ sơ chuyển giao',
  COMPLETE: 'Hoàn tất chuyển giao quyền',
};

export const noticeReferenceTexts: Record<string, string> = {
  REQUEST: 'Hồ sơ chuyển giao',
  PLAN: 'Chỉ định người kế nhiệm',
  BRANCH: 'Chức danh đứng đầu chi',
};

export const SUCCESSION_EVIDENCE_MAX_BYTES = 10 * 1024 * 1024;
export const SUCCESSION_EVIDENCE_MAX_ITEMS = 10;
export const ALLOWED_EVIDENCE_TYPES = new Set(['image/jpeg', 'image/png', 'application/pdf']);

export function evidenceTypeLabel(contentType: string): string {
  if (contentType === 'application/pdf') return 'Tài liệu PDF';
  if (contentType === 'image/jpeg') return 'Ảnh JPEG';
  if (contentType === 'image/png') return 'Ảnh PNG';
  return 'Tệp minh chứng';
}

export function evidenceExtension(contentType: string): string {
  if (contentType === 'application/pdf') return 'pdf';
  if (contentType === 'image/png') return 'png';
  return 'jpg';
}

export function formatEvidenceSize(sizeBytes: number): string {
  if (sizeBytes < 1024) return `${sizeBytes} B`;
  if (sizeBytes < 1024 * 1024) return `${(sizeBytes / 1024).toFixed(1)} KB`;
  return `${(sizeBytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function checkSuccessionEvidenceFile(file: { type: string; size: number }): string | null {
  if (!ALLOWED_EVIDENCE_TYPES.has(file.type)) {
    return 'Chỉ nhận tệp minh chứng định dạng JPEG, PNG hoặc PDF.';
  }
  if (!Number.isSafeInteger(file.size) || file.size < 1) {
    return 'Tệp minh chứng đang rỗng (cần ít nhất 1 byte).';
  }
  if (file.size > SUCCESSION_EVIDENCE_MAX_BYTES) {
    return 'Tệp minh chứng vượt giới hạn 10 MiB. Hãy nén hoặc chọn tệp nhỏ hơn.';
  }
  return null;
}

export function isMutableSuccessionStatus(status: SuccessionStatus): boolean {
  return openSuccessionStatuses.has(status);
}

/** Whether the 14 × 24h UTC objection window has finished and candidate execution is unlocked. */
export function canExecuteSuccessionWindow(
  request: Pick<SuccessionRequest, 'status' | 'windowEndsAt' | 'authorityCurrent'>,
  nowMs = Date.now(),
): boolean {
  if (request.status !== 'OBJECTION_WINDOW' || !request.authorityCurrent || !request.windowEndsAt) {
    return false;
  }
  const endMs = parseServerTime(request.windowEndsAt, 'utc');
  return Number.isFinite(endMs) && nowMs >= endMs;
}

export function formatSuccessionWindowStatus(
  windowEndsAt?: string | null,
  nowMs = Date.now(),
): { deadlineText: string | null; remainingText: string; ready: boolean } {
  if (!windowEndsAt) {
    return { deadlineText: null, remainingText: 'Chưa mở thời hạn phản đối', ready: false };
  }
  const endMs = parseServerTime(windowEndsAt, 'utc');
  const deadlineText = formatVietnamDateTime(windowEndsAt, 'utc');
  if (!Number.isFinite(endMs)) {
    return { deadlineText: null, remainingText: 'Chưa xác định hạn phản đối', ready: false };
  }
  const diffMs = endMs - nowMs;
  if (diffMs <= 0) {
    return {
      deadlineText,
      remainingText: 'Đã hết thời hạn phản đối 14 ngày — ứng viên có thể hoàn tất nhận chuyển giao',
      ready: true,
    };
  }
  const totalHours = Math.ceil(diffMs / 3_600_000);
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  const duration =
    days > 0
      ? `Còn khoảng ${days} ngày${hours > 0 ? ` ${hours} giờ` : ''}`
      : `Còn khoảng ${Math.max(1, hours)} giờ`;
  return {
    deadlineText,
    remainingText: `${duration} để thành viên phản đối nếu có tranh chấp`,
    ready: false,
  };
}

export function formatSuccessionAuditTime(value?: string | null): string {
  return formatVietnamDateTime(value, 'utc') ?? 'Chưa rõ thời gian';
}
