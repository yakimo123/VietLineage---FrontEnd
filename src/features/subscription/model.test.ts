import { describe, expect, it } from 'vitest';
import {
  addBillingTerm,
  initialSubscription,
  placeOrder,
  resolveOrder,
  subscriptionStatus,
  subscriptionReceiptAmount,
} from './model';
import type { SubscriptionOrder } from './model';

const now = new Date('2026-01-31T10:00:00.000Z');
function order(patch: Partial<SubscriptionOrder> = {}): SubscriptionOrder {
  return {
    id: 'order-one',
    clanId: 'nguyen-dinh',
    createdBy: 'admin',
    createdByName: 'Quản trị dòng họ',
    planId: 'heritage',
    cycle: 'monthly',
    amount: 99000,
    status: 'pending',
    createdAt: now.toISOString(),
    ...patch,
  };
}
describe('proposed subscription lifecycle', () => {
  it('preserves the historical order amount rather than replacing it with catalogue price', () => {
    expect(subscriptionReceiptAmount(order({ amount: 75000 }), 'heritage', 'monthly')).toBe(75000);
    expect(subscriptionReceiptAmount(order({ amount: 0 }), 'heritage', 'monthly')).toBe(0);
    expect(subscriptionReceiptAmount(undefined, 'heritage', 'monthly')).toBe(99000);
  });
  it('starts on a free non-expiring plan and does not activate a pending order', () => {
    const initial = initialSubscription('nguyen-dinh', now);
    const pending = placeOrder(initial, order());
    expect(initial.orders).toHaveLength(0);
    expect(pending.current.planId).toBe('roots');
    expect(subscriptionStatus(pending, new Date('2099-01-01'))).toBe('active');
    expect(pending.orders[0].status).toBe('pending');
    expect(pending.revision).toBe(1);
  });
  it('clamps month/year terms on month ends and leap days without DST drift', () => {
    expect(addBillingTerm(now, 'monthly')).toBe('2026-02-28T10:00:00.000Z');
    expect(addBillingTerm(new Date('2024-02-29T10:00:00.000Z'), 'yearly')).toBe(
      '2025-02-28T10:00:00.000Z',
    );
  });
  it('activates once, expires exactly at the deadline and keeps history', () => {
    const pending = placeOrder(initialSubscription('nguyen-dinh', now), order());
    const active = resolveOrder(pending, 'order-one', 'activate', now);
    expect(active.current).toMatchObject({
      planId: 'heritage',
      expiresAt: '2026-02-28T10:00:00.000Z',
      sourceOrderId: 'order-one',
    });
    expect(subscriptionStatus(active, new Date('2026-02-28T09:59:59Z'))).toBe('active');
    expect(subscriptionStatus(active, new Date('2026-02-28T10:00:00Z'))).toBe('expired');
    expect(active.orders[0].status).toBe('activated');
    expect(() => resolveOrder(active, 'order-one', 'activate', now)).toThrow('đã được xử lý');
  });
  it('renews an active same plan from its old deadline, not from today', () => {
    const active = resolveOrder(
      placeOrder(initialSubscription('nguyen-dinh', now), order()),
      'order-one',
      'activate',
      now,
    );
    const next = placeOrder(active, order({ id: 'renew', cycle: 'yearly', amount: 990000 }));
    expect(resolveOrder(next, 'renew', 'activate', new Date('2026-02-01')).current.expiresAt).toBe(
      '2027-02-28T10:00:00.000Z',
    );
  });
  it('starts an expired renewal or changed plan from the activation date', () => {
    const active = resolveOrder(
      placeOrder(initialSubscription('nguyen-dinh', now), order()),
      'order-one',
      'activate',
      now,
    );
    const next = placeOrder(active, order({ id: 'renew' }));
    expect(
      resolveOrder(next, 'renew', 'activate', new Date('2026-03-02T10:00:00Z')).current.expiresAt,
    ).toBe('2026-04-02T10:00:00.000Z');
    const changed = placeOrder(active, order({ id: 'upgrade', planId: 'legacy', amount: 199000 }));
    expect(
      resolveOrder(changed, 'upgrade', 'activate', new Date('2026-02-01T10:00:00Z')).current
        .expiresAt,
    ).toBe('2026-03-01T10:00:00.000Z');
  });
  it('cancels without touching entitlement and can cancel a stale-priced order', () => {
    const pending = placeOrder(initialSubscription('nguyen-dinh', now), order());
    pending.orders[0].amount = 1;
    expect(() => resolveOrder(pending, 'order-one', 'activate', now)).toThrow('giá đã thay đổi');
    const cancelled = resolveOrder(pending, 'order-one', 'cancel', now);
    expect(cancelled.current).toEqual(pending.current);
    expect(cancelled.orders[0].status).toBe('cancelled');
    expect(() => resolveOrder(cancelled, 'order-one', 'cancel', now)).toThrow('đã được xử lý');
  });
  it('rejects duplicate pending orders, forged prices and cross-clan requests', () => {
    const initial = initialSubscription('nguyen-dinh', now);
    expect(() => placeOrder(initial, order({ amount: 1 }))).toThrow('Giá gói');
    expect(() => placeOrder(initial, order({ clanId: 'another-clan' }))).toThrow('không thuộc');
    expect(() => placeOrder(placeOrder(initial, order()), order({ id: 'another' }))).toThrow(
      'Đang có một đơn',
    );
  });
});
