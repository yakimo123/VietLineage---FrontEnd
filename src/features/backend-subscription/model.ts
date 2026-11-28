import { z } from 'zod';

/**
 * Gói dịch vụ của dòng họ (BE `module/subscription`, SePay và VNPay). Giá, thời hạn và hạn mức
 * luôn do máy chủ trả về; trình duyệt chỉ hiển thị và không bao giờ tự coi một đơn là đã trả.
 */
const id = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const version = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const money = z.number().finite().nonnegative().max(9_999_999_999);
const limit = z.number().int().nonnegative().max(1_000_000_000);
const instant = z.string().min(1).max(64);
export const planCodeSchema = z.string().regex(/^[A-Za-z0-9_-]{2,100}$/, 'Mã gói không hợp lệ.');

export const planSchema = z.object({
  id,
  code: planCodeSchema,
  name: z.string().min(1),
  description: z.string().nullish(),
  price: money,
  currency: z.string().min(1).max(10),
  durationDays: z.number().int().positive().max(3650),
  maxTrees: limit,
  maxMembers: limit,
  maxRetroRestorations: limit.optional(),
  version,
});
export type SubscriptionPlan = z.infer<typeof planSchema>;

/** Gói đang hiệu lực; không có kỳ trả phí thì máy chủ trả `FREE` cùng hạn mức miễn phí. */
export const clanSubscriptionSchema = z.object({
  clanId: id,
  planCode: z.string().min(1).max(100),
  startsAt: instant.nullish(),
  endsAt: instant.nullish(),
  lastPeriodId: id.nullish(),
  paidThrough: instant.nullish(),
  cancellationRequestedAt: instant.nullish(),
  maxTrees: limit,
  maxMembers: limit,
});
export type ClanSubscription = z.infer<typeof clanSubscriptionSchema>;

export const usageSchema = z.object({
  subscription: clanSubscriptionSchema,
  treeCount: z.number().int().nonnegative(),
  memberCount: z.number().int().nonnegative(),
  treesExceeded: z.boolean(),
  membersExceeded: z.boolean(),
});
export type SubscriptionUsage = z.infer<typeof usageSchema>;

export const orderStateSchema = z.enum([
  'PENDING',
  'PAID',
  'CANCELLED',
  'EXPIRED',
  'PAYMENT_REVIEW',
]);
export type OrderState = z.infer<typeof orderStateSchema>;
export const orderSchema = z.object({
  id,
  clanId: id,
  orderCode: z.string().regex(/^[A-Za-z0-9_-]{1,100}$/),
  planCode: z.string().min(1).max(100),
  amount: money,
  currency: z.string().min(1).max(10),
  state: orderStateSchema,
  version,
  paymentExpiresAt: instant,
  paymentUrl: z.string().max(4096).nullish(),
  paymentProvider: z.enum(['VNPAY', 'SEPAY']).nullish(),
  transfer: z
    .object({
      environment: z.enum(['SANDBOX', 'LIVE']),
      bankCode: z.string().min(2).max(32),
      accountNumber: z.string().min(6).max(64),
      holderName: z.string().min(1).max(255),
      amount: money,
      transferContent: z.string().min(1).max(128),
      qrUrl: z.string().url().max(4096),
    })
    .nullish(),
});
export type SubscriptionOrder = z.infer<typeof orderSchema>;

export const FREE_PLAN = 'FREE';
export const orderStateLabels: Record<OrderState, string> = {
  PENDING: 'Chờ thanh toán',
  PAID: 'Đã thanh toán',
  CANCELLED: 'Đã hủy',
  EXPIRED: 'Hết hạn thanh toán',
  PAYMENT_REVIEW: 'Đang đối soát',
};
export const orderStateTones: Record<OrderState, 'green' | 'gold' | 'neutral'> = {
  PENDING: 'gold',
  PAID: 'green',
  CANCELLED: 'neutral',
  EXPIRED: 'neutral',
  PAYMENT_REVIEW: 'gold',
};

export function planName(code: string, plans: readonly SubscriptionPlan[] = []) {
  if (code === FREE_PLAN) return 'Miễn phí';
  // A plan no longer on sale keeps a plain label instead of its raw code.
  return plans.find((plan) => plan.code === code)?.name ?? 'Gói trả phí';
}

export function formatMoney(amount: number, currency = 'VND') {
  try {
    return new Intl.NumberFormat('vi-VN', {
      style: 'currency',
      currency,
      maximumFractionDigits: currency === 'VND' ? 0 : 2,
    }).format(amount);
  } catch {
    return `${amount.toLocaleString('vi-VN')} ${currency}`;
  }
}

export function formatCount(value: number) {
  return value.toLocaleString('vi-VN');
}

/** Giờ Việt Nam, vì kỳ dùng và hạn thanh toán là mốc thời gian tuyệt đối của máy chủ. */
export function formatMoment(value: string | null | undefined) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Hạn mức cạnh nút thêm cây/hồ sơ, như “3 / 100 cây”. `full` khi máy chủ sẽ từ chối cái tiếp
 * theo: BE cc80755 chặn khi số đã dùng `>=` hạn mức (`requireTreeSlot`, `requireMemberSlot`).
 */
export function planLimit(usage: SubscriptionUsage, kind: 'trees' | 'members') {
  const used = kind === 'trees' ? usage.treeCount : usage.memberCount;
  const max = kind === 'trees' ? usage.subscription.maxTrees : usage.subscription.maxMembers;
  return {
    text: `${formatCount(used)} / ${formatCount(max)} ${kind === 'trees' ? 'cây' : 'hồ sơ'}`,
    full: used >= max,
  };
}

/** Phần trăm cho thanh đo; không chia cho 0 và không vượt 100. */
export function usagePercent(used: number, max: number) {
  if (max <= 0) return used > 0 ? 100 : 0;
  return Math.min(100, Math.round((used / max) * 1000) / 10);
}

const paymentOrigins = () =>
  new Set([
    'https://sandbox.vnpayment.vn',
    ...String(import.meta.env.VITE_PAYMENT_ALLOWED_ORIGINS ?? '')
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean),
  ]);

/**
 * Chỉ rời trang tới cổng VNPay đã duyệt. Đường dẫn do máy chủ ký sẵn; nếu khác cổng, khác giao
 * thức hoặc kèm thông tin đăng nhập thì dừng lại thay vì chuyển người dùng tới nơi lạ.
 */
export function checkoutUrl(value: string | null | undefined) {
  if (!value) throw new Error('Chưa có đường dẫn thanh toán cho đơn này. Vui lòng thử lại sau.');
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('Đường dẫn thanh toán không hợp lệ nên chưa chuyển trang.');
  }
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    !paymentOrigins().has(url.origin)
  )
    throw new Error('Đường dẫn thanh toán không thuộc cổng đã duyệt nên chưa chuyển trang.');
  return url.href;
}

export type PaymentReturn = { orderCode: string; responseCode: string | null };

/**
 * VNPay đưa người mua về trang này kèm `vnp_*`. Các tham số chỉ cho biết đơn nào cần kiểm tra;
 * trạng thái thật luôn đọc lại từ máy chủ (callback IPN có chữ ký mới cấp quyền).
 */
export function readPaymentReturn(search: string): PaymentReturn | null {
  const params = new URLSearchParams(search);
  const orderCode = params.get('vnp_TxnRef');
  if (!orderCode || !/^[A-Za-z0-9_-]{1,100}$/.test(orderCode)) return null;
  const responseCode = params.get('vnp_ResponseCode');
  return {
    orderCode,
    responseCode: responseCode && /^\d{2}$/.test(responseCode) ? responseCode : null,
  };
}

/** Bỏ các tham số `vnp_*` khỏi địa chỉ sau khi đọc, để không lưu hay chia sẻ chúng tiếp. */
export function withoutPaymentParams(search: string) {
  const params = new URLSearchParams(search);
  for (const key of [...params.keys()]) if (key.startsWith('vnp_')) params.delete(key);
  const rest = params.toString();
  return rest ? `?${rest}` : '';
}
