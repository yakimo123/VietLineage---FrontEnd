import { z } from 'zod';

export const correctionInputSchema = z.object({
  memberId: z.string().trim().min(1, 'Chọn hồ sơ cần phản ánh.').max(200),
  reason: z
    .string()
    .trim()
    .min(10, 'Mô tả nội dung ít nhất 10 ký tự.')
    .max(2000, 'Nội dung tối đa 2.000 ký tự.'),
  proposedText: z.string().trim().max(2000, 'Nội dung đề nghị tối đa 2.000 ký tự.'),
  evidenceReference: z.string().trim().max(500, 'Tham chiếu tư liệu tối đa 500 ký tự.'),
});
export const correctionStatusSchema = z.enum(['pending', 'accepted', 'rejected', 'cancelled']);
const actorSchema = z.object({ id: z.string().min(1), fullName: z.string().min(1) });
export const correctionReportSchema = z.object({
  id: z.string().min(1),
  clanId: z.string().min(1),
  version: z.number().int().positive(),
  memberId: z.string().min(1),
  memberName: z.string().min(1),
  reason: z.string().min(10).max(2000),
  proposedText: z.string().max(2000),
  evidenceReference: z.string().max(500),
  status: correctionStatusSchema,
  submittedBy: actorSchema,
  submittedAt: z.iso.datetime(),
  reviewedBy: actorSchema.optional(),
  resolvedAt: z.iso.datetime().optional(),
  reviewNote: z.string().max(2000).optional(),
});
export const correctionAuditSchema = z.object({
  id: z.string().min(1),
  reportId: z.string().min(1),
  action: z.enum(['created', 'accepted', 'rejected', 'cancelled']),
  actor: actorSchema,
  at: z.iso.datetime(),
  note: z.string().max(2000),
});
export const correctionStateSchema = z.object({
  version: z.literal(1),
  clanId: z.string().min(1),
  revision: z.number().int().nonnegative(),
  reports: z.array(correctionReportSchema).max(1000),
  history: z.array(correctionAuditSchema).max(3000),
});
export type CorrectionInput = z.infer<typeof correctionInputSchema>;
export type CorrectionReport = z.infer<typeof correctionReportSchema>;
export type CorrectionState = z.infer<typeof correctionStateSchema>;
export type CorrectionStatus = CorrectionReport['status'];
export type CorrectionActor = z.infer<typeof actorSchema>;
export const correctionStatusLabels: Record<CorrectionStatus, string> = {
  pending: 'Chờ xem xét',
  accepted: 'Đã tiếp nhận xử lý',
  rejected: 'Không tiếp nhận',
  cancelled: 'Đã rút phản ánh',
};

export function resolveCorrection(
  state: CorrectionState,
  input: {
    id: string;
    version: number;
    action: 'accepted' | 'rejected' | 'cancelled';
    note: string;
  },
  actor: CorrectionActor,
  now: string,
  auditId: string,
): CorrectionState {
  const report = state.reports.find((entry) => entry.id === input.id);
  if (!report || report.status !== 'pending' || report.version !== input.version)
    throw new Error('Phản ánh đã thay đổi hoặc đã được xử lý. Vui lòng tải lại.');
  const note = input.note.trim();
  if (input.action !== 'cancelled' && (note.length < 10 || note.length > 2000))
    throw new Error('Nêu lý do xử lý từ 10 đến 2.000 ký tự.');
  if (
    input.action === 'cancelled'
      ? report.submittedBy.id !== actor.id
      : report.submittedBy.id === actor.id
  )
    throw new Error(
      input.action === 'cancelled'
        ? 'Bạn chỉ được rút phản ánh của mình.'
        : 'Không thể tự xét duyệt phản ánh của mình.',
    );
  const resolved: CorrectionReport = {
    ...report,
    version: report.version + 1,
    status: input.action,
    resolvedAt: now,
    reviewNote:
      input.action === 'cancelled' ? 'Người gửi đã rút phản ánh trước khi được xử lý.' : note,
    ...(input.action !== 'cancelled' ? { reviewedBy: actor } : {}),
  };
  return {
    ...state,
    revision: state.revision + 1,
    reports: state.reports.map((entry) => (entry.id === report.id ? resolved : entry)),
    history: [
      ...state.history,
      {
        id: auditId,
        reportId: report.id,
        action: input.action,
        actor,
        at: now,
        note: resolved.reviewNote!,
      },
    ],
  };
}
