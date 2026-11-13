import { beforeEach, describe, expect, it, vi } from 'vitest';
const apiDataRequest = vi.hoisted(() => vi.fn());
vi.mock('@/shared/api/client', () => ({ apiDataRequest }));
import { subscriptionApi } from './repository';

const order = {
  id: 7,
  clanId: 900001,
  orderCode: 'S0f3',
  planCode: 'SANDBOX_30D',
  amount: 12000,
  currency: 'VND',
  state: 'PENDING',
  version: 2,
  paymentExpiresAt: '2026-10-22T13:15:00Z',
  paymentUrl: null,
};

describe('subscription repository (BE /subscriptions, /clans/{id}/subscription*, /me/subscription-orders)', () => {
  beforeEach(() => apiDataRequest.mockReset().mockResolvedValue(order));

  it('creates an order with only plan code + version and the idempotency key header', async () => {
    await subscriptionApi.create(
      900001,
      { code: 'SANDBOX_30D', version: 0 },
      'a12cb0f0-5068-44da-a533-b14193b8c4a4',
    );
    const [path, , init] = apiDataRequest.mock.calls[0]!;
    expect(path).toBe('/clans/900001/subscription-orders');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ 'Idempotency-Key': 'a12cb0f0-5068-44da-a533-b14193b8c4a4' });
    // The server refuses unknown fields; price, period and benefits are never sent.
    expect(JSON.parse(init.body)).toEqual({ planCode: 'SANDBOX_30D', planVersion: 0 });
  });

  it('refuses a malformed key or plan code before sending anything', async () => {
    await expect(
      subscriptionApi.create(900001, { code: 'SANDBOX_30D', version: 0 }, 'short'),
    ).rejects.toThrow('Chưa tạo đơn');
    await expect(
      subscriptionApi.create(
        900001,
        { code: 'bad code', version: 0 },
        'a12cb0f0-5068-44da-a533-b14193b8c4a4',
      ),
    ).rejects.toThrow();
    expect(apiDataRequest).not.toHaveBeenCalled();
  });

  it('rejects an answer for another clan or another order', async () => {
    apiDataRequest.mockResolvedValueOnce({ ...order, clanId: 42 });
    await expect(
      subscriptionApi.create(
        900001,
        { code: 'SANDBOX_30D', version: 0 },
        'a12cb0f0-5068-44da-a533-b14193b8c4a4',
      ),
    ).rejects.toThrow('không thuộc dòng họ');
    apiDataRequest.mockResolvedValueOnce({ ...order, id: 8 });
    await expect(subscriptionApi.order(7)).rejects.toThrow('không đúng đơn');
    apiDataRequest.mockResolvedValueOnce({ clanId: 42, planCode: 'FREE' });
    await expect(subscriptionApi.current(900001)).rejects.toThrow('không thuộc dòng họ');
  });

  it('cancels the last paid period and rejects unsafe IDs or a cross-clan answer', async () => {
    apiDataRequest.mockResolvedValueOnce({ clanId: 900001, planCode: 'SANDBOX_30D' });
    await subscriptionApi.cancelSubscription(900001, 42);
    expect(apiDataRequest.mock.calls[0]![0]).toBe('/clans/900001/subscription/cancel');
    expect(JSON.parse(apiDataRequest.mock.calls[0]![2].body)).toEqual({ periodId: 42 });
    apiDataRequest.mockResolvedValueOnce({ clanId: 23 });
    await expect(subscriptionApi.cancelSubscription(900001, 42)).rejects.toThrow(
      'không thuộc dòng họ',
    );
    await expect(subscriptionApi.cancelSubscription(900001, 0)).rejects.toThrow();
    expect(apiDataRequest).toHaveBeenCalledTimes(2);
  });

  it('reads former-owner orders through the clan and validates their scope', async () => {
    apiDataRequest.mockResolvedValueOnce({ content: [order] });
    await subscriptionApi.clanOrders(900001);
    expect(apiDataRequest.mock.calls[0]![0]).toBe(
      '/clans/900001/subscription-orders?page=0&size=20',
    );
    await subscriptionApi.clanOrder(900001, 7);
    expect(apiDataRequest.mock.calls[1]![0]).toBe('/clans/900001/subscription-orders/7');
    apiDataRequest.mockResolvedValueOnce({ content: [{ ...order, clanId: 23 }] });
    await expect(subscriptionApi.clanOrders(900001)).rejects.toThrow('không thuộc dòng họ');
  });

  it('cancels with the version being viewed and reads own orders by page', async () => {
    await subscriptionApi.cancel(900001, 7, 2);
    expect(apiDataRequest.mock.calls[0]![0]).toBe('/clans/900001/subscription-orders/7/cancel');
    expect(JSON.parse(apiDataRequest.mock.calls[0]![2].body)).toEqual({ version: 2 });
    apiDataRequest.mockResolvedValueOnce({ content: [] });
    await subscriptionApi.orders(0);
    expect(apiDataRequest.mock.calls[1]![0]).toBe('/me/subscription-orders?page=0&size=20');
    expect(() => subscriptionApi.orders(-1)).toThrow('Trang không hợp lệ');
  });
});
