import { z } from 'zod';
export const apiId = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
export const apiVersion = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const money = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const text = z.string().nullish();
export const fundSchema = z.object({
  id: apiId,
  clanId: apiId,
  version: apiVersion,
  enabled: z.boolean(),
  snapshotId: apiId.nullish(),
  bankSource: text,
  accountNumber: text,
  holderName: text,
  verificationBasis: text,
  createdAt: text,
});
export const campaignSchema = z.object({
  id: apiId,
  clanId: apiId,
  version: apiVersion,
  status: z.enum(['DRAFT', 'OPEN', 'CLOSED', 'CANCELLED']),
  // close/cancel intentionally return a redacted projection; reload detail afterwards.
  name: z.string().nullable(),
  purpose: text,
  cancellationRules: text,
  supportContact: text,
  currency: z.literal('VND').nullable(),
  targetAmount: money.nullish(),
  eventId: apiId.nullish(),
  fundAccountVersionId: apiId.nullish(),
  fundAccountVersion: apiVersion.nullish(),
  opensAt: text,
  closesAt: text,
  openedAt: text,
  closedAt: text,
  cancelledAt: text,
  cancelReason: text,
});
export const donationSchema = z.object({
  id: apiId,
  clanId: apiId,
  campaignId: apiId.nullable(),
  version: apiVersion,
  origin: z.enum(['MVP_RECORDED', 'LEGACY_UNRECONCILED']),
  status: z.enum(['PENDING', 'SUCCESS', 'FAILED', 'REFUNDED']).nullable(),
  declaredAmount: money,
  confirmedAmount: money.nullable(),
  refundedAmount: money.nullable(),
  reservedRefundAmount: money.nullable(),
  allocatedAmount: money.nullable(),
  refundState: z.enum(['NONE', 'PARTIAL', 'FULL']).nullable(),
  refundDue: z.boolean(),
  createdAt: text,
  // BE 858aeb0 names the donor; older answers have no such field.
  donorName: z.string().nullish(),
});
export const entrySchema = z.object({
  id: apiId,
  kind: z.string(),
  resultVersion: apiVersion,
  selfReviewed: z.boolean(),
  amount: money.nullish(),
  previousAmount: money.nullish(),
  refundRequestId: apiId.nullish(),
  targetCampaignId: apiId.nullish(),
  issueState: text,
  parentEntryId: apiId.nullish(),
  reason: text,
  recordedAt: text,
});
export const refundSchema = z.object({
  id: apiId,
  version: apiVersion,
  status: z.string(),
  requestedAmount: money,
  approvedAmount: money.nullable(),
  completedAmount: money,
  releasedAmount: money,
  outstandingAmount: money,
  destinationBankCode: text.optional(),
  destinationAccountNumber: text.optional(),
  destinationHolderName: text.optional(),
  requestReason: text.optional(),
  decisionReason: text.optional(),
});
export const sandboxRefundSchema = z.object({
  id: apiId,
  refundRequestId: apiId,
  status: z.enum(['SUBMITTING', 'SUBMITTED', 'UNKNOWN', 'CONFIRMED']),
  environment: z.literal('SANDBOX'),
  amount: money,
  transferCode: z.string().regex(/^RF[A-Z0-9]{16}$/),
});
export const commandSchema = z.object({ donation: donationSchema, entry: entrySchema });
export const summarySchema = z.object({
  originalReceived: money,
  completedRefund: money,
  refundReserved: money,
  allocationOut: money,
  allocationIn: money,
  netRecordedReceived: money,
  purposeRecordedAmount: money,
  basis: z.string(),
});
export const instructionsSchema = z
  .object({
    snapshotId: apiId,
    bankSource: z.string(),
    accountNumber: z.string(),
    holderName: z.string(),
    verificationBasis: z.string(),
    paymentCode: z
      .string()
      .regex(/^VL[A-Z0-9]{16}$/)
      .nullish(),
    transferContent: z.string().min(1).nullish(),
    amount: money.positive().nullish(),
    qrUrl: z
      .url()
      .refine((value) => {
        const url = new URL(value);
        return (
          url.protocol === 'https:' &&
          url.hostname === 'vietqr.app' &&
          !url.port &&
          !url.username &&
          !url.password &&
          (url.pathname === '/img' || url.pathname.startsWith('/img/'))
        );
      }, 'Địa chỉ QR không hợp lệ.')
      .nullish(),
    expiresAt: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?$/)
      .nullish(),
  })
  .superRefine((value, context) => {
    if (
      value.verificationBasis === 'SEPAY_LINKED_ACCOUNT' &&
      (!value.paymentCode ||
        !value.transferContent?.includes(value.paymentCode) ||
        !value.amount ||
        !value.qrUrl ||
        !value.expiresAt ||
        !Number.isFinite(Date.parse(`${value.expiresAt}+07:00`)))
    ) {
      context.addIssue({ code: 'custom', message: 'Thông tin chuyển khoản tự động chưa đầy đủ.' });
    }
  });
export const noticeSchema = z
  .object({
    id: apiId,
    donationId: apiId.nullish(),
    clanId: apiId.nullish(),
    campaignId: apiId.nullish(),
    refundRequestId: apiId.nullish(),
    issueId: apiId.nullish(),
    kind: z.string(),
    title: z.string(),
    status: z.enum(['SENT', 'READ']),
    createdAt: z.string(),
  })
  .superRefine((value, context) => {
    const valid =
      value.kind === 'CAMPAIGN_OPENED'
        ? value.clanId != null &&
          value.campaignId != null &&
          value.donationId == null &&
          value.refundRequestId == null &&
          value.issueId == null
        : value.donationId != null && value.campaignId == null;
    if (!valid) context.addIssue({ code: 'custom', message: 'Đích thông báo không hợp lệ.' });
  });
export const proofSchema = z.object({
  id: apiId,
  purpose: z.string(),
  refundRequestId: apiId.nullish(),
  mime: z.string(),
  sizeBytes: apiVersion,
  recordedAt: z.string(),
});
export const proofTicketSchema = z.object({
  ticketId: apiId,
  url: z.url(),
  httpMethod: z.enum(['PUT', 'GET']),
  expiresAt: z.string(),
  requiredHeaders: z.record(z.string(), z.string()),
});
export type FundAccount = z.infer<typeof fundSchema>;
export type Campaign = z.infer<typeof campaignSchema>;
export type Donation = z.infer<typeof donationSchema>;
export type Refund = z.infer<typeof refundSchema>;
export type Entry = z.infer<typeof entrySchema>;
export type ProofTicket = z.infer<typeof proofTicketSchema>;
export type FinancialAction =
  | 'review'
  | 'request-refund'
  | 'review-refund'
  | 'withdraw-refund'
  | 'release-refund'
  | 'record-refund'
  | 'open-issue'
  | 'review-issue'
  | 'amount-consent'
  | 'adjust'
  | 'disposition';
export const financialLabels: Record<FinancialAction, string> = {
  review: 'Đối chiếu khoản đóng góp',
  'request-refund': 'Đề nghị hoàn tiền',
  'review-refund': 'Duyệt đề nghị hoàn',
  'withdraw-refund': 'Rút đề nghị hoàn',
  'release-refund': 'Giải phóng phần giữ hoàn',
  'record-refund': 'Ghi nhận hoàn tiền bên ngoài',
  'open-issue': 'Phản ánh khoản đóng góp',
  'review-issue': 'Xử lý phản ánh',
  'amount-consent': 'Đồng thuận số tiền đối chiếu',
  adjust: 'Điều chỉnh số đã ghi nhận',
  disposition: 'Lựa chọn xử lý khoản đóng góp',
};
export function pathId(value: number) {
  return String(apiId.parse(value));
}
export function parseMoney(value: string, zero = false) {
  if (!/^\d+$/.test(value)) throw new Error('Số tiền phải là số nguyên đồng Việt Nam.');
  const result = Number(value);
  if (!Number.isSafeInteger(result) || result < (zero ? 0 : 1) || result > 999999999999)
    throw new Error('Số tiền tối đa là 999.999.999.999 đồng.');
  return result;
}
export function moneyLabel(value: number | null | undefined) {
  return value == null ? 'Chưa có số liệu' : `${value.toLocaleString('vi-VN')} đ`;
}
export function donationStatusLabel(value: Donation) {
  if (value.origin === 'LEGACY_UNRECONCILED') return 'Dữ liệu cũ · chưa đối soát';
  return value.status == null
    ? 'Chưa có trạng thái'
    : {
        PENDING: 'Chờ đối soát',
        SUCCESS: 'Đã ghi nhận',
        FAILED: 'Không được ghi nhận',
        REFUNDED: 'Đã hoàn',
      }[value.status];
}
export const campaignLabels: Record<Campaign['status'], string> = {
  DRAFT: 'Bản nháp',
  OPEN: 'Đang tiếp nhận',
  CLOSED: 'Đã đóng',
  CANCELLED: 'Đã hủy',
};
export function assertDonationScope(
  value: Donation,
  expected: { id?: number; clanId?: number; campaignId?: number },
) {
  if (
    (expected.id != null && value.id !== expected.id) ||
    (expected.clanId != null && value.clanId !== expected.clanId) ||
    (expected.campaignId != null && value.campaignId !== expected.campaignId)
  )
    throw new Error('Phản hồi đóng góp không thuộc phạm vi yêu cầu. Nội dung chưa được hiển thị.');
  return value;
}
