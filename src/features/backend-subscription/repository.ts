import { z } from 'zod';
import { apiDataRequest } from '@/shared/api/client';
import { pageSchema } from '@/features/backend-workspace/model';
import {
  clanSubscriptionSchema,
  orderSchema,
  planCodeSchema,
  planSchema,
  usageSchema,
  type SubscriptionOrder,
} from './model';

const pathId = (value: number) => String(z.number().int().positive().safe().parse(value));
const versionValue = z.number().int().nonnegative().safe();
const ORDER_PAGE_SIZE = 20;

function inClan<T extends { clanId: number }>(value: T, clanId: number) {
  if (value.clanId !== clanId) throw new Error('Phản hồi không thuộc dòng họ đang chọn.');
  return value;
}
function sameOrder(value: SubscriptionOrder, orderId: number) {
  if (value.id !== orderId) throw new Error('Phản hồi không đúng đơn đang xem.');
  return value;
}

export const subscriptionApi = {
  /** Gói đang bán (mọi tài khoản đang hoạt động đều xem được). */
  plans(signal?: AbortSignal) {
    return apiDataRequest('/subscriptions', z.array(planSchema), { signal });
  },
  /** Restoration-only packages are sold separately and add credits to the current period. */
  restorationPackages(signal?: AbortSignal) {
    return apiDataRequest('/restoration-packages', z.array(planSchema), { signal });
  },
  /** Gói hiệu lực của dòng họ: chủ dòng họ hoặc thành viên đang hoạt động. */
  async current(clanId: number, signal?: AbortSignal) {
    return inClan(
      await apiDataRequest(`/clans/${pathId(clanId)}/subscription`, clanSubscriptionSchema, {
        signal,
      }),
      clanId,
    );
  },
  /** Số cây/hồ sơ đã dùng so với hạn mức: chỉ chủ dòng họ. */
  async usage(clanId: number, signal?: AbortSignal) {
    const value = await apiDataRequest(`/clans/${pathId(clanId)}/subscription/usage`, usageSchema, {
      signal,
    });
    inClan(value.subscription, clanId);
    return value;
  },
  /** Đơn do chính tài khoản này tạo (mới nhất trước). */
  orders(page: number, signal?: AbortSignal) {
    if (!Number.isSafeInteger(page) || page < 0 || page > 10_000)
      throw new Error('Trang không hợp lệ.');
    return apiDataRequest(
      `/me/subscription-orders?page=${page}&size=${ORDER_PAGE_SIZE}`,
      pageSchema(orderSchema),
      { signal },
    );
  },
  async clanOrders(clanId: number, signal?: AbortSignal) {
    const page = await apiDataRequest(
      `/clans/${pathId(clanId)}/subscription-orders?page=0&size=${ORDER_PAGE_SIZE}`,
      pageSchema(orderSchema),
      { signal },
    );
    page.content.forEach((order) => inClan(order, clanId));
    return page;
  },
  async clanOrder(clanId: number, orderId: number, signal?: AbortSignal) {
    return inClan(
      sameOrder(
        await apiDataRequest(
          `/clans/${pathId(clanId)}/subscription-orders/${pathId(orderId)}`,
          orderSchema,
          { signal },
        ),
        orderId,
      ),
      clanId,
    );
  },
  async cancelSubscription(clanId: number, periodId: number) {
    return inClan(
      await apiDataRequest(`/clans/${pathId(clanId)}/subscription/cancel`, clanSubscriptionSchema, {
        method: 'POST',
        body: JSON.stringify({ periodId: Number(pathId(periodId)) }),
      }),
      clanId,
    );
  },
  async order(orderId: number, signal?: AbortSignal) {
    return sameOrder(
      await apiDataRequest(`/me/subscription-orders/${pathId(orderId)}`, orderSchema, { signal }),
      orderId,
    );
  },
  /**
   * Tạo đơn cho đúng gói và phiên bản bảng gói người mua đã xem. Máy chủ từ chối trường lạ, nên
   * thân yêu cầu chỉ có hai trường; giá và quyền lợi luôn do máy chủ chụp lại.
   */
  async create(clanId: number, plan: { code: string; version: number }, idempotencyKey: string) {
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(idempotencyKey))
      throw new Error('Mã chống gửi trùng không hợp lệ. Chưa tạo đơn.');
    const body = {
      planCode: planCodeSchema.parse(plan.code),
      planVersion: versionValue.parse(plan.version),
    };
    return inClan(
      await apiDataRequest(`/clans/${pathId(clanId)}/subscription-orders`, orderSchema, {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify(body),
      }),
      clanId,
    );
  },
  async createRestorationPackageOrder(
    clanId: number,
    plan: { code: string; version: number },
    idempotencyKey: string,
  ) {
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(idempotencyKey))
      throw new Error('Mã chống gửi trùng không hợp lệ. Chưa tạo đơn.');
    const body = {
      planCode: planCodeSchema.parse(plan.code),
      planVersion: versionValue.parse(plan.version),
    };
    return inClan(
      await apiDataRequest(`/clans/${pathId(clanId)}/restoration-package-orders`, orderSchema, {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify(body),
      }),
      clanId,
    );
  },
  /** Chỉ hủy được đơn còn chờ thanh toán, đúng phiên bản đang xem. */
  async cancel(clanId: number, orderId: number, version: number) {
    return inClan(
      sameOrder(
        await apiDataRequest(
          `/clans/${pathId(clanId)}/subscription-orders/${pathId(orderId)}/cancel`,
          orderSchema,
          {
            method: 'POST',
            body: JSON.stringify({ version: versionValue.parse(version) }),
          },
        ),
        orderId,
      ),
      clanId,
    );
  },
};
