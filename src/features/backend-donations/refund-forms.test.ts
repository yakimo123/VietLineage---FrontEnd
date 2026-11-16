import { describe, expect, it } from 'vitest';
import { refundableAmount, refundRequestBody } from './refund-forms';
import { donationSchema } from './model';
const donation = donationSchema.parse({
  id: 1,
  clanId: 2,
  campaignId: 3,
  version: 4,
  origin: 'MVP_RECORDED',
  status: 'SUCCESS',
  declaredAmount: 100000,
  confirmedAmount: 100000,
  refundedAmount: 20000,
  reservedRefundAmount: 30000,
  allocatedAmount: 10000,
  refundState: 'PARTIAL',
  refundDue: false,
  createdAt: null,
});
const input = {
  amount: '40000',
  reason: 'Xin hoàn một phần',
  bank: 'mb',
  account: '00123456',
  holder: 'NGUYEN VAN A',
};
describe('refund destination and reservation', () => {
  it('excludes completed, reserved and allocated money and preserves account leading zeros', () => {
    expect(refundableAmount(donation)).toBe(40000);
    expect(refundRequestBody(donation, input)).toMatchObject({
      amount: 40000,
      expectedVersion: 4,
      destinationBankCode: 'MB',
      destinationAccountNumber: '00123456',
    });
  });
  it.each([
    { amount: '40001' },
    { amount: '0' },
    { amount: '1.5' },
    { account: '00 123' },
    { bank: '' },
    { holder: 'A' },
    { reason: '' },
    { holder: 'A\nB' },
  ])('refuses invalid request %j', (change) => {
    expect(() => refundRequestBody(donation, { ...input, ...change })).toThrow();
  });
});
