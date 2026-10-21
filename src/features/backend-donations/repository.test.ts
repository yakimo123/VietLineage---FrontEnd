import { beforeEach, describe, expect, it, vi } from 'vitest';
const request = vi.hoisted(() => vi.fn());
const empty = vi.hoisted(() => vi.fn());
vi.mock('@/shared/api/client', () => ({ apiDataRequest: request, apiVoidRequest: empty }));
import { donationApi as api } from './repository';
import type { FinancialAction } from './model';
const donation = {
  id: 5,
  clanId: 2,
  campaignId: 3,
  version: 0,
  origin: 'MVP_RECORDED',
  status: 'PENDING',
  declaredAmount: 1000,
  confirmedAmount: 0,
  refundedAmount: 0,
  reservedRefundAmount: 0,
  allocatedAmount: 0,
  refundState: 'NONE',
  refundDue: false,
};
beforeEach(() => {
  request.mockReset().mockResolvedValue({ donation, entry: {} });
  empty.mockReset().mockResolvedValue(undefined);
});
describe('native donation repository routing and scope', () => {
  const paths: [FinancialAction, string, number?][] = [
    ['review', 'reviews'],
    ['request-refund', 'refund-requests'],
    ['review-refund', 'refund-requests/9/review', 9],
    ['withdraw-refund', 'refund-requests/9/withdraw', 9],
    ['release-refund', 'refund-requests/9/release', 9],
    ['record-refund', 'refund-requests/9/transfers', 9],
    ['open-issue', 'issues'],
    ['review-issue', 'issues/9/review', 9],
    ['amount-consent', 'amount-consents'],
    ['adjust', 'adjustments'],
    ['disposition', 'disposition-consents'],
  ];
  it.each(paths)(
    '%s uses its exact path without eagerly requiring unrelated child IDs',
    async (action, path, child) => {
      await api.command(5, action, { expectedVersion: 0, reason: 'Kiểm tra' }, 'key-1', child);
      expect(request.mock.calls[0]![0]).toBe(`/donations/5/${path}`);
      expect(request.mock.calls[0]![2]).toEqual({
        method: 'POST',
        body: JSON.stringify({ expectedVersion: 0, reason: 'Kiểm tra' }),
        headers: { 'Idempotency-Key': 'key-1' },
      });
    },
  );
  it('rejects missing required child only for a child-scoped command', async () => {
    await expect(api.command(5, 'review-refund', {}, 'key')).rejects.toThrow();
    expect(request).not.toHaveBeenCalled();
  });
  it.each(['', 'bad key', 'x'.repeat(129)])(
    'rejects unsafe idempotency key %j before HTTP',
    async (key) => {
      await expect(api.create(2, 3, {}, key)).rejects.toThrow('chống gửi trùng');
      expect(request).not.toHaveBeenCalled();
    },
  );
  it('creates under the exact selected clan/campaign', async () => {
    await api.create(2, 3, { amount: 1000 }, 'once');
    expect(request.mock.calls[0]![0]).toBe('/clans/2/donation-campaigns/3/donations');
    request.mockResolvedValueOnce({ donation: { ...donation, clanId: 9 }, entry: {} });
    await expect(api.create(2, 3, {}, 'new')).rejects.toThrow('phạm vi');
  });
  it('rejects mismatched donation returned from detail/command/ledger', async () => {
    request.mockResolvedValueOnce({ ...donation, id: 6 });
    await expect(api.detail(5)).rejects.toThrow('phạm vi');
    request.mockResolvedValueOnce({ donation: { ...donation, id: 6 }, entry: {} });
    await expect(api.command(5, 'open-issue', {}, 'key')).rejects.toThrow('phạm vi');
    request.mockResolvedValueOnce({ content: [{ ...donation, clanId: 9 }] });
    await expect(api.ledger(2, 0)).rejects.toThrow('phạm vi');
  });
  it('does not add a fake clan filter to account-wide personal donation/inbox', async () => {
    await api.mine(1);
    expect(request.mock.calls[0]![0]).toBe('/donations/me?page=1&size=20');
    await api.notices(0);
    expect(request.mock.calls[1]![0]).toBe('/donations/notifications?page=0&size=20');
  });
  it('rejects cross-clan campaign/fund responses including writes', async () => {
    request.mockResolvedValueOnce({ content: [{ clanId: 9 }] });
    await expect(api.funds(2, 0)).rejects.toThrow('dòng họ');
    request.mockResolvedValueOnce({ content: [{ clanId: 9 }] });
    await expect(api.campaigns(2, 0)).rejects.toThrow('dòng họ');
    request.mockResolvedValueOnce({ clanId: 9, id: 3 });
    await expect(api.saveCampaign(2, {})).rejects.toThrow('dòng họ');
    request.mockResolvedValueOnce({ clanId: 9, id: 3 });
    await expect(
      api.createFund(2, {
        bankSource: 'BANK',
        accountNumber: '1',
        holderName: 'Test',
        enabled: false,
      }),
    ).rejects.toThrow('dòng họ');
  });
  it('keeps empty mark-read response bodyless', async () => {
    await api.markRead(8);
    expect(empty).toHaveBeenCalledWith('/donations/notifications/8/read', { method: 'POST' });
  });
  it('reserves/finalizes proof by native ticket without claiming Idempotency-Key support', async () => {
    const body = { expectedVersion: 5, mime: 'image/png', sizeBytes: 10 };
    await api.reserveProof(5, 'receipt', body);
    expect(request.mock.calls[0]).toMatchObject([
      '/donations/5/receipt-uploads',
      expect.anything(),
      { method: 'POST', body: JSON.stringify(body) },
    ]);
    expect(request.mock.calls[0]![2]).not.toHaveProperty('headers');
    await api.finalizeProof(5, 'proof', 9, 5);
    expect(request.mock.calls[1]![0]).toBe('/donations/5/proof-uploads/9/finalize');
    expect(JSON.parse(request.mock.calls[1]![2].body)).toEqual({ expectedVersion: 5 });
  });
  it('uses receipts versus proofs download namespaces', async () => {
    await api.proofDownload(5, 'receipt', 8);
    await api.proofDownload(5, 'proof', 8);
    expect(request.mock.calls.map(([path]) => path)).toEqual([
      '/donations/5/receipts/8/download',
      '/donations/5/proofs/8/download',
    ]);
  });
  it('passes cancellation and never falls back on permission errors', async () => {
    const signal = new AbortController().signal;
    const denied = new Error('permission denied');
    request.mockRejectedValueOnce(denied);
    await expect(api.ledger(2, 0, signal)).rejects.toBe(denied);
    expect(request.mock.calls[0]![2]).toEqual({ signal });
    expect(request).toHaveBeenCalledTimes(1);
  });
  it('bounds list pagination before issuing HTTP', async () => {
    await expect(api.ledger(2, -1)).rejects.toThrow();
    await expect(api.ledger(2, 2147483647)).rejects.toThrow();
    expect(request).not.toHaveBeenCalled();
  });
});
