import { z } from 'zod';
import { pageSchema } from '@/features/backend-workspace/model';
import { orderStateLabels } from '@/features/backend-subscription/model';

/**
 * Quản trị hệ thống (BE `/api/v1/admin/**`, 9faa078). Only accounts the server answers 200 for on
 * `/admin/me` see it; `/users/me` carries no platform role and none is guessed here.
 */
const id = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const count = z.number().int().nonnegative().catch(0);
const wallClock = z.string().max(64).nullish();
const counts = z.record(z.string(), z.number().int().nonnegative()).catch({});

export const userStatuses = ['ACTIVE', 'INACTIVE', 'PENDING', 'BANNED'] as const;
export type UserStatus = (typeof userStatuses)[number];
export const platformRoles = ['USER', 'PLATFORM_ADMIN'] as const;
export type PlatformRole = (typeof platformRoles)[number];

const dailyPointSchema = z.object({
  date: z.string(),
  totalUsers: count,
  newUsers: count,
  totalClans: count,
  newClans: count,
  dailyRevenueVnd: count,
  totalRevenueVnd: count,
  dailyPaidOrders: count,
  dailyRestorations: count,
});
export type PlatformDailyPoint = z.infer<typeof dailyPointSchema>;

export const statsSchema = z.object({
  evaluatedAt: wallClock,
  users: z.object({
    total: count,
    active: count,
    inactive: count,
    pending: count,
    banned: count,
    platformAdmins: count,
  }),
  content: z.object({ clans: count, familyTrees: count, members: count, events: count }),
  subscription: z.object({ total: count, ordersByState: counts, activePeriods: count }),
  reports: z.object({ total: count, byStatus: counts }),
  revenue: z
    .object({
      totalRevenueVnd: count,
      todayRevenueVnd: count,
      monthRevenueVnd: count,
      paidOrders: count,
    })
    .optional(),
  restorations: z.object({ total: count, done: count, failed: count }).optional(),
  dailyStats: z.array(dailyPointSchema).optional(),
});
export type PlatformStats = z.infer<typeof statsSchema>;

export const adminUserSchema = z.object({
  id,
  email: z.string(),
  fullName: z.string().nullish(),
  status: z.string(),
  platformRole: z.string().nullish(),
  emailVerified: z.boolean(),
  createdAt: wallClock,
  updatedAt: wallClock,
  counts: z.object({ ownedClans: count, activeMemberships: count, orders: count }).nullish(),
});
export type AdminUser = z.infer<typeof adminUserSchema>;

export const adminClanSchema = z.object({
  id,
  code: z.string().nullish(),
  name: z.string(),
  ownerId: id.nullish(),
  activeMembers: count.optional(),
  createdAt: wallClock,
});
export const adminClanDetailSchema = adminClanSchema.extend({
  description: z.string().nullish(),
  memberCounts: counts,
  treeCount: count,
});
export type AdminClan = z.infer<typeof adminClanSchema>;
export type AdminClanDetail = z.infer<typeof adminClanDetailSchema>;

export const auditSchema = z.object({
  id,
  actorId: id.nullish(),
  action: z.string(),
  entityType: z.string().nullish(),
  entityId: z.number().int().nullish(),
  details: z.string().nullish(),
  createdAt: wallClock,
});
export type AuditEntry = z.infer<typeof auditSchema>;

const money = z.number().finite().nonnegative();
export const settingsSchema = z.object({
  version: z.number().int().nonnegative(),
  terms: z.object({
    freeMaxTrees: count,
    freeMaxMembers: count,
    newOrdersEnabled: z.boolean(),
    renewalsEnabled: z.boolean(),
    checkoutTtlMinutes: count,
    retroRequestsEnabled: z.boolean(),
  }),
});
export type PlatformSettings = z.infer<typeof settingsSchema>;

const planTermsSchema = z.object({
  name: z.string(),
  description: z.string().nullish(),
  price: money.nullish(),
  currency: z.string().nullish(),
  durationDays: count,
  maxTrees: count,
  maxMembers: count,
  maxRetroRestorations: count,
  saleEnabled: z.boolean(),
});
export type PlanTerms = z.infer<typeof planTermsSchema>;
export const planSchema = z.object({
  id,
  code: z.string(),
  version: z.number().int().nonnegative(),
  // The administrator API deliberately omits terms when the stored catalogue entry is invalid.
  terms: planTermsSchema.nullish(),
  validationErrors: z.array(z.string()).catch([]),
});
export type AdminPlan = z.infer<typeof planSchema>;
export type EditablePlan = AdminPlan & { terms: PlanTerms };

export const orderSchema = z.object({
  id,
  orderCode: z.string(),
  clanId: id,
  buyerId: id.nullish(),
  planCodeSnapshot: z.string().nullish(),
  amount: money,
  currency: z.string(),
  storedState: z.string(),
  effectiveState: z.string(),
  paymentExpiresAt: z.string().nullish(),
  createdAt: wallClock,
});
export type AdminOrder = z.infer<typeof orderSchema>;

export const paymentEventSchema = z.object({
  id,
  orderId: id.nullish(),
  result: z.string(),
  amount: money.nullish(),
  responseCode: z.string().nullish(),
  transactionStatus: z.string().nullish(),
  reviewReason: z.string().nullish(),
  createdAt: wallClock,
});
export type PaymentEvent = z.infer<typeof paymentEventSchema>;

/** What a change would touch, read before it is saved. */
export const previewSchema = z.object({
  version: z.number().int().nonnegative(),
  affectedClans: count,
  acknowledgementRequired: z.boolean(),
  applicability: z.string().nullish(),
});
export type ChangePreview = z.infer<typeof previewSchema>;
export type SettingsTerms = PlatformSettings['terms'];
const revisionOf = <T extends z.ZodType>(terms: T) =>
  z.object({
    id,
    version: z.number().int().nonnegative(),
    actorId: id.nullish(),
    recordedAt: z.string().max(64).nullish(),
    reasonCode: z.string().nullish(),
    note: z.string().nullish(),
    sourceRevisionId: id.nullish(),
    terms,
  });
export const settingsRevisionSchema = revisionOf(settingsSchema.shape.terms);
export const planRevisionSchema = revisionOf(planTermsSchema);
export type SettingsRevision = z.infer<typeof settingsRevisionSchema>;
export type PlanRevision = z.infer<typeof planRevisionSchema>;

export const clanSubscriptionSchema = z.object({
  clanId: id,
  planCode: z.string().nullish(),
  startsAt: wallClock,
  endsAt: wallClock,
  maxTrees: count.nullish(),
  maxMembers: count.nullish(),
  maxRetroRestorations: count.nullish(),
  usageTrees: count,
  usageMembers: count,
  activeAndFuturePeriods: z
    .array(z.object({ periodId: id, startsAt: wallClock, endsAt: wallClock }))
    .catch([]),
});
export type ClanSubscription = z.infer<typeof clanSubscriptionSchema>;

/** Why an administrator changed the catalogue; recorded with every revision. */
export const changeReasons = [
  { code: 'POLICY_UPDATE', label: 'Cập nhật chính sách' },
  { code: 'PRICING_UPDATE', label: 'Điều chỉnh giá hoặc quyền lợi' },
  { code: 'SERVICE_LAUNCH', label: 'Mở dịch vụ mới' },
  { code: 'SERVICE_PAUSE', label: 'Tạm dừng dịch vụ' },
  { code: 'DATA_CORRECTION', label: 'Sửa thông tin nhập sai' },
  { code: 'ROLLBACK', label: 'Khôi phục cấu hình trước' },
] as const;
export type ChangeReason = (typeof changeReasons)[number]['code'];
export const changeReasonLabels: Record<string, string> = Object.fromEntries(
  changeReasons.map((item) => [item.code, item.label]),
);
export const applicabilityLabels: Record<string, string> = {
  FREE_AND_FUTURE_COMMANDS:
    'Áp dụng ngay cho dòng họ dùng gói miễn phí và cho các thao tác từ nay về sau.',
  FUTURE_ORDERS_ONLY:
    'Chỉ áp dụng cho đơn mua mới; các kỳ đã mua giữ nguyên quyền lợi đã chụp lúc mua.',
};

export const pages = {
  users: pageSchema(adminUserSchema),
  clans: pageSchema(adminClanSchema),
  audit: pageSchema(auditSchema),
  plans: pageSchema(planSchema),
  orders: pageSchema(orderSchema),
  payments: pageSchema(paymentEventSchema),
  settingsRevisions: pageSchema(settingsRevisionSchema),
  planRevisions: pageSchema(planRevisionSchema),
};

export const statusLabels: Record<UserStatus, string> = {
  ACTIVE: 'Đang hoạt động',
  INACTIVE: 'Tạm ngừng',
  PENDING: 'Chờ kích hoạt',
  BANNED: 'Đã khóa',
};
export const roleLabels: Record<PlatformRole, string> = {
  USER: 'Người dùng',
  PLATFORM_ADMIN: 'Quản trị hệ thống',
};
export const membershipLabels: Record<string, string> = {
  ACTIVE: 'Đang tham gia',
  PENDING: 'Chờ duyệt',
  INVITED: 'Đã mời',
  LEFT: 'Đã rời',
  REMOVED: 'Đã gỡ',
  REJECTED: 'Bị từ chối',
};
export const paymentLabels: Record<string, string> = {
  APPLIED: 'Đã ghi nhận',
  DUPLICATE: 'Trùng lặp',
  FAILED: 'Không thành công',
  REVIEW: 'Cần đối soát',
};
export const reportLabels: Record<string, string> = {
  OPEN: 'Đang mở',
  IN_REVIEW: 'Đang xem xét',
  RESOLVED: 'Đã xử lý',
  REJECTED: 'Bị từ chối',
  DISMISSED: 'Bỏ qua',
};
export const orderLabels: Record<string, string> = orderStateLabels;

/** Reasons the server records with a status change (`[A-Z][A-Z0-9_]{1,79}`). */
export const statusReasons = [
  { code: 'POLICY_VIOLATION', label: 'Vi phạm quy định sử dụng' },
  { code: 'SECURITY_REVIEW', label: 'Cần kiểm tra bảo mật tài khoản' },
  { code: 'USER_REQUEST', label: 'Theo yêu cầu của chính người dùng' },
  { code: 'REVIEW_COMPLETED', label: 'Đã xem xét xong, mở lại tài khoản' },
] as const;
export type StatusReason = (typeof statusReasons)[number]['code'];

/** A server code shown with its label when known, otherwise as a plain word. */
export function label(labels: Record<string, string>, code?: string | null) {
  if (!code) return 'Chưa rõ';
  return labels[code] ?? 'Khác';
}

export function wallDateTime(value?: string | null) {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(value ?? '');
  if (!match) return '';
  return `${match[3]}/${match[2]}/${match[1]}${match[4] ? ` ${match[4]}:${match[5]}` : ''}`;
}

export function vnd(amount?: number | null) {
  if (amount == null) return 'Chưa rõ';
  return `${new Intl.NumberFormat('vi-VN').format(amount)} ₫`;
}
