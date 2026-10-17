import { z } from 'zod';

export const planIdSchema = z.enum(['roots', 'heritage', 'legacy']);
export const billingCycleSchema = z.enum(['monthly', 'yearly']);
export type PlanId = z.infer<typeof planIdSchema>;
export type BillingCycle = z.infer<typeof billingCycleSchema>;
export interface ServicePlan {
  id: PlanId;
  name: string;
  description: string;
  monthlyPrice: number;
  yearlyPrice: number;
  generations: number;
  members: number;
  storageGb: number;
  aiCredits: number;
  featured?: boolean;
}

/** Proposed fictional catalogue for FE review, NOT approved business policy or BE entitlement. */
export const proposedPlans: readonly ServicePlan[] = [
  {
    id: 'roots',
    name: 'Cội nguồn',
    description: 'Bắt đầu lưu giữ câu chuyện gia đình.',
    monthlyPrice: 0,
    yearlyPrice: 0,
    generations: 3,
    members: 100,
    storageGb: 1,
    aiCredits: 0,
  },
  {
    id: 'heritage',
    name: 'Di sản',
    description: 'Kết nối các thế hệ, gìn giữ nhiều ký ức hơn.',
    monthlyPrice: 99000,
    yearlyPrice: 990000,
    generations: 8,
    members: 1000,
    storageGb: 10,
    aiCredits: 20,
    featured: true,
  },
  {
    id: 'legacy',
    name: 'Trường tồn',
    description: 'Không gian rộng mở cho dòng họ đông thành viên.',
    monthlyPrice: 199000,
    yearlyPrice: 1990000,
    generations: 20,
    members: 5000,
    storageGb: 50,
    aiCredits: 60,
  },
];

const dateTime = z.iso.datetime();
export const subscriptionOrderSchema = z.object({
  id: z.string().min(1),
  clanId: z.string().min(1),
  createdBy: z.string().min(1),
  createdByName: z.string().min(1),
  planId: planIdSchema,
  cycle: billingCycleSchema,
  amount: z.number().int().nonnegative(),
  status: z.enum(['pending', 'activated', 'cancelled']),
  createdAt: dateTime,
  resolvedAt: dateTime.optional(),
});
export const subscriptionStateSchema = z.object({
  version: z.literal(1),
  clanId: z.string().min(1),
  revision: z.number().int().nonnegative(),
  current: z.object({
    planId: planIdSchema,
    cycle: billingCycleSchema,
    activatedAt: dateTime,
    expiresAt: dateTime.nullable(),
    sourceOrderId: z.string().optional(),
  }),
  orders: z.array(subscriptionOrderSchema).max(500),
});
export type SubscriptionOrder = z.infer<typeof subscriptionOrderSchema>;
export type SubscriptionState = z.infer<typeof subscriptionStateSchema>;
export type SubscriptionStatus = 'active' | 'expired';

/** A historical receipt retains its order amount even when the catalogue changes later. */
export function subscriptionReceiptAmount(
  order: Pick<SubscriptionOrder, 'amount'> | undefined,
  planId: PlanId,
  cycle: BillingCycle,
) {
  return order?.amount ?? planPrice(planId, cycle);
}

export function findPlan(id: PlanId) {
  return proposedPlans.find((plan) => plan.id === id)!;
}
export function planPrice(id: PlanId, cycle: BillingCycle) {
  const plan = findPlan(id);
  return cycle === 'yearly' ? plan.yearlyPrice : plan.monthlyPrice;
}
export function formatMoney(value: number) {
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(value);
}
export function subscriptionStatus(state: SubscriptionState, now = new Date()): SubscriptionStatus {
  return state.current.expiresAt && new Date(state.current.expiresAt).getTime() <= now.getTime()
    ? 'expired'
    : 'active';
}
/** Calendar-based term: Jan 31 + one month = last day of February; all timestamps are UTC. */
export function addBillingTerm(start: Date, cycle: BillingCycle) {
  const end = new Date(start);
  const day = end.getUTCDate();
  end.setUTCDate(1);
  end.setUTCMonth(end.getUTCMonth() + (cycle === 'yearly' ? 12 : 1));
  const lastDay = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate();
  end.setUTCDate(Math.min(day, lastDay));
  return end.toISOString();
}
export function initialSubscription(clanId: string, now = new Date()): SubscriptionState {
  return {
    version: 1,
    clanId,
    revision: 0,
    current: { planId: 'roots', cycle: 'monthly', activatedAt: now.toISOString(), expiresAt: null },
    orders: [],
  };
}

export function placeOrder(state: SubscriptionState, order: SubscriptionOrder): SubscriptionState {
  subscriptionOrderSchema.parse(order);
  if (order.clanId !== state.clanId) throw new Error('Đơn không thuộc dòng họ đang xem.');
  if (order.status !== 'pending' || order.resolvedAt)
    throw new Error('Đơn mới phải ở trạng thái chờ xác nhận.');
  if (state.orders.some((entry) => entry.status === 'pending'))
    throw new Error('Đang có một đơn chờ xác nhận. Hãy xử lý hoặc hủy đơn trước.');
  if (state.orders.some((entry) => entry.id === order.id)) throw new Error('Mã đơn đã tồn tại.');
  if (order.amount !== planPrice(order.planId, order.cycle))
    throw new Error('Giá gói đã thay đổi. Vui lòng tạo đơn mới.');
  if (state.orders.length >= 500)
    throw new Error('Đã đạt giới hạn lịch sử trên thiết bị. Hãy xuất bản lưu trước khi tiếp tục.');
  return { ...state, revision: state.revision + 1, orders: [order, ...state.orders] };
}

export function resolveOrder(
  state: SubscriptionState,
  orderId: string,
  action: 'activate' | 'cancel',
  now = new Date(),
): SubscriptionState {
  const order = state.orders.find((entry) => entry.id === orderId);
  if (!order || order.status !== 'pending')
    throw new Error('Đơn đã được xử lý hoặc không còn tồn tại. Vui lòng tải lại.');
  if (action === 'activate' && order.amount !== planPrice(order.planId, order.cycle))
    throw new Error('Cấu hình giá đã thay đổi. Hãy hủy đơn và chọn lại gói.');
  const resolvedAt = now.toISOString();
  const next = {
    ...state,
    revision: state.revision + 1,
    orders: state.orders.map((entry): SubscriptionOrder =>
      entry.id === orderId
        ? { ...entry, status: action === 'activate' ? 'activated' : 'cancelled', resolvedAt }
        : entry,
    ),
  };
  if (action === 'cancel') return next;
  const renewsCurrent =
    state.current.planId === order.planId && subscriptionStatus(state, now) === 'active';
  const startsAt =
    renewsCurrent && state.current.expiresAt ? new Date(state.current.expiresAt) : now;
  return {
    ...next,
    current: {
      planId: order.planId,
      cycle: order.cycle,
      activatedAt: resolvedAt,
      expiresAt: order.planId === 'roots' ? null : addBillingTerm(startsAt, order.cycle),
      sourceOrderId: order.id,
    },
  };
}
