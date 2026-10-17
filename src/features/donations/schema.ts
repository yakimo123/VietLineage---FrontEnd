import { z } from 'zod';

/** Illustrative FE configuration, not an approved fundraising or payment policy. */
export const DONATION_DEMO_POLICY = {
  minimumAmount: 10_000,
  maximumAmount: 100_000_000,
  currency: 'VND',
  recipient: 'Ban liên lạc dòng họ (minh họa)',
  method: 'direct-to-clan',
} as const;

export const donationStatuses = [
  'pledged',
  'reported',
  'confirmed',
  'rejected',
  'cancelled',
] as const;
export const donationStatusLabels: Record<DonationStatus, string> = {
  pledged: 'Đã đăng ký',
  reported: 'Chờ đối chiếu',
  confirmed: 'Đã xác nhận · mô phỏng',
  rejected: 'Cần bổ sung',
  cancelled: 'Đã hủy',
};
export const donationAmountSchema = z
  .number({ error: 'Nhập số tiền minh họa hợp lệ.' })
  .int('Số tiền cần là số nguyên.')
  .min(DONATION_DEMO_POLICY.minimumAmount, 'Số tiền minh họa tối thiểu là 10.000 ₫.')
  .max(DONATION_DEMO_POLICY.maximumAmount, 'Số tiền minh họa tối đa là 100.000.000 ₫.');
export const donationInputSchema = z
  .object({
    campaignId: z.string().min(1, 'Chọn mục đích đóng góp.'),
    amount: donationAmountSchema,
    privacy: z.enum(['named', 'anonymous']),
    note: z.string().trim().max(500, 'Lời nhắn không quá 500 ký tự.'),
    reference: z.string().trim().max(100, 'Mã tham chiếu không quá 100 ký tự.'),
    submission: z.enum(['pledge', 'report']),
    acknowledged: z.literal(true, {
      error: 'Xác nhận đây là dữ liệu minh họa, không chuyển tiền.',
    }),
  })
  .superRefine((value, context) => {
    if (value.submission === 'report' && value.reference.length < 3)
      context.addIssue({
        code: 'custom',
        path: ['reference'],
        message: 'Nhập mã tham chiếu minh họa từ 3 ký tự để đối chiếu.',
      });
  });
export const donationCampaignSchema = z.object({
  id: z.string(),
  clanId: z.string(),
  title: z.string(),
  description: z.string(),
  goal: donationAmountSchema,
  status: z.enum(['open', 'closed']),
  category: z.enum(['heritage', 'education', 'gathering']),
  endLabel: z.string(),
});
const donationAuditSchema = z.object({
  id: z.string(),
  actorId: z.string(),
  actorName: z.string(),
  at: z.string(),
  action: z.enum([
    'created',
    'reported',
    'confirmed',
    'rejected',
    'cancelled',
    'resubmitted',
    'reopened',
  ]),
  reason: z.string(),
  previousStatus: z.enum(donationStatuses).nullable(),
  nextStatus: z.enum(donationStatuses),
});
export const donationRecordSchema = z.object({
  id: z.string(),
  clanId: z.string(),
  campaignId: z.string(),
  ownerId: z.string(),
  donorName: z.string(),
  amount: donationAmountSchema,
  privacy: z.enum(['named', 'anonymous']),
  note: z.string(),
  reference: z.string(),
  status: z.enum(donationStatuses),
  createdAt: z.string(),
  updatedAt: z.string(),
  revision: z.number().int().positive(),
  submissionId: z.string(),
  audit: z.array(donationAuditSchema).min(1),
});
export const donationDatabaseSchema = z.object({
  version: z.literal(1),
  clanId: z.string(),
  records: z.array(donationRecordSchema).max(2000),
});

export type DonationStatus = (typeof donationStatuses)[number];
export type DonationInput = z.infer<typeof donationInputSchema>;
export type DonationCampaign = z.infer<typeof donationCampaignSchema>;
export type DonationRecord = z.infer<typeof donationRecordSchema>;
export type DonationAudit = DonationRecord['audit'][number];
export type DonationDatabase = z.infer<typeof donationDatabaseSchema>;

export function formatDonationAmount(amount: number) {
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(amount);
}
