import { describe, expect, it } from 'vitest';
import {
  checkoutUrl,
  clanSubscriptionSchema,
  formatMoney,
  orderSchema,
  planLimit,
  planName,
  planSchema,
  readPaymentReturn,
  usagePercent,
  usageSchema,
  withoutPaymentParams,
} from './model';

// Shapes copied from BE a87a395 (Docker stack, 22/10/2026) for the seeded clan.
const plan = {
  id: 1,
  code: 'SANDBOX_30D',
  name: 'Sandbox 30 ngày',
  description: 'Gói thử nghiệm backend; không dùng làm giá bán thực tế.',
  price: 12000,
  currency: 'VND',
  durationDays: 30,
  maxTrees: 200,
  maxMembers: 200000,
  version: 0,
};
const free = {
  clanId: 900001,
  planCode: 'FREE',
  startsAt: null,
  endsAt: null,
  maxTrees: 100,
  maxMembers: 100000,
};
const pending = {
  id: 7,
  clanId: 900001,
  orderCode: 'S0f3c1d2e4b5a69788796a5b4c3d2e1f0',
  planCode: 'SANDBOX_30D',
  amount: 12000,
  currency: 'VND',
  state: 'PENDING',
  version: 0,
  paymentExpiresAt: '2026-10-22T13:15:00Z',
  paymentUrl:
    'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?vnp_Amount=1200000&vnp_TxnRef=S0f3',
};

describe('subscription contract (BE module/subscription)', () => {
  it('reads the plan list, the free fallback, usage and an order exactly as the server sends them', () => {
    expect(planSchema.parse(plan)).toEqual(plan);
    expect(clanSubscriptionSchema.parse(free).planCode).toBe('FREE');
    expect(
      usageSchema.parse({
        subscription: free,
        treeCount: 3,
        memberCount: 84,
        treesExceeded: false,
        membersExceeded: false,
      }).memberCount,
    ).toBe(84);
    expect(orderSchema.parse(pending).state).toBe('PENDING');
    expect(
      orderSchema.parse({
        ...pending,
        paymentProvider: 'SEPAY',
        paymentUrl: null,
        transfer: {
          environment: 'LIVE',
          bankCode: 'MB',
          accountNumber: '0000123456',
          holderName: 'LE QUANG HUNG',
          amount: 12000,
          transferContent: 'VLS0123456789ABCDEF',
          qrUrl: 'https://vietqr.app/img?acc=0000123456',
        },
      }).transfer?.accountNumber,
    ).toBe('0000123456');
    expect(orderSchema.parse({ ...pending, state: 'EXPIRED', paymentUrl: null }).paymentUrl).toBe(
      null,
    );
    expect(
      orderSchema.parse({ ...pending, orderCode: 'DEMO-HOTRAN-20261126', state: 'PAID' }).orderCode,
    ).toBe('DEMO-HOTRAN-20261126');
    expect(planSchema.parse({ ...plan, maxRetroRestorations: 20 }).maxRetroRestorations).toBe(20);
    // An order state the page does not know is refused instead of being shown as paid.
    expect(orderSchema.safeParse({ ...pending, state: 'REFUNDED' }).success).toBe(false);
  });

  it('names the free tier and unknown codes in plain words and formats money in đồng', () => {
    expect(planName('FREE', [planSchema.parse(plan)])).toBe('Miễn phí');
    expect(planName('SANDBOX_30D', [planSchema.parse(plan)])).toBe('Sandbox 30 ngày');
    expect(planName('OLD_PLAN')).toBe('Gói trả phí');
    expect(formatMoney(12000)).toMatch(/12\.000/);
    expect(formatMoney(12000)).not.toMatch(/,00/);
  });

  it('only leaves the app for the approved VNPay gateway over HTTPS', () => {
    expect(checkoutUrl(pending.paymentUrl)).toContain('https://sandbox.vnpayment.vn/');
    for (const bad of [
      'http://sandbox.vnpayment.vn/paymentv2/vpcpay.html',
      'https://sandbox.vnpayment.vn.example.test/pay',
      'https://evil.example.test/?next=https://sandbox.vnpayment.vn',
      'https://user:pass@sandbox.vnpayment.vn/pay',
      'javascript:alert(1)',
      'not a url',
    ])
      expect(() => checkoutUrl(bad), bad).toThrow('chưa chuyển trang');
    expect(() => checkoutUrl(null)).toThrow('chưa trả đường dẫn thanh toán');
  });

  it('reads which order VNPay returned for, never whether it was paid, and strips vnp_ params', () => {
    const search =
      '?vnp_TxnRef=S0f3c1d2&vnp_ResponseCode=00&vnp_SecureHash=abc&vnp_Amount=1200000&tab=x';
    expect(readPaymentReturn(search)).toEqual({ orderCode: 'S0f3c1d2', responseCode: '00' });
    expect(readPaymentReturn('?vnp_TxnRef=bad-code!&vnp_ResponseCode=00')).toBeNull();
    expect(readPaymentReturn('?vnp_TxnRef=S1&vnp_ResponseCode=ok')).toEqual({
      orderCode: 'S1',
      responseCode: null,
    });
    expect(readPaymentReturn('?tab=x')).toBeNull();
    expect(withoutPaymentParams(search)).toBe('?tab=x');
    expect(withoutPaymentParams('?vnp_TxnRef=S1')).toBe('');
  });

  it('keeps usage meters within 0–100 %', () => {
    expect(usagePercent(84, 100000)).toBe(0.1);
    expect(usagePercent(3, 100)).toBe(3);
    expect(usagePercent(250, 200)).toBe(100);
    expect(usagePercent(0, 0)).toBe(0);
    expect(usagePercent(1, 0)).toBe(100);
  });

  it('words the quota beside the add buttons from the server counts, full at the limit', () => {
    const usage = {
      subscription: free,
      treeCount: 3,
      memberCount: 84,
      treesExceeded: false,
      membersExceeded: false,
    };
    expect(planLimit(usage, 'trees')).toEqual({ text: '3 / 100 cây', full: false });
    expect(planLimit(usage, 'members')).toEqual({ text: '84 / 100.000 hồ sơ', full: false });
    // The server refuses another one once the count reaches the limit (`>=`), not only above it.
    expect(planLimit({ ...usage, treeCount: 100 }, 'trees')).toEqual({
      text: '100 / 100 cây',
      full: true,
    });
    expect(planLimit({ ...usage, memberCount: 100_200, membersExceeded: true }, 'members')).toEqual(
      { text: '100.200 / 100.000 hồ sơ', full: true },
    );
  });
});
