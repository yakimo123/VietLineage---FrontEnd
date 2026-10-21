import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { beginTokenSession, endTokenSession } from '@/shared/api/token-session';
import { donationApi } from './repository';
const donation = {
  id: 5,
  clanId: 2,
  campaignId: 3,
  version: 1,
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
const entry = {
  id: 9,
  kind: 'OPEN_ISSUE',
  resultVersion: 1,
  selfReviewed: false,
  amount: null,
  issueState: 'OPEN',
};
const envelope = (data: unknown, status = 200) =>
  new Response(JSON.stringify({ status, data }), { status });
beforeEach(() => {
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.test/api/v1');
  beginTokenSession({
    accessToken: 'test-access-only',
    refreshToken: 'test-refresh-only',
    tokenType: 'Bearer',
    expiresIn: 60,
  });
});
afterEach(() => {
  endTokenSession();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
describe('financial adapter through actual shared transport', () => {
  it('uses bearer/JSON/idempotency exactly once without forwarding browser cookies', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(envelope({ donation, entry }));
    vi.stubGlobal('fetch', fetchMock);
    await donationApi.command(
      5,
      'open-issue',
      { expectedVersion: 0, reason: 'Thông tin cần đối chiếu' },
      'unique-test-key',
    );
    const [url, init] = fetchMock.mock.calls[0]!;
    const headers = new Headers(init?.headers);
    expect(url).toBe('https://api.example.test/api/v1/donations/5/issues');
    expect(headers.get('Authorization')).toBe('Bearer test-access-only');
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(headers.get('Idempotency-Key')).toBe('unique-test-key');
    expect(init?.credentials).toBe('omit');
    expect(init?.redirect).toBe('error');
  });
  it.each([
    [403, 'ACCESS_DENIED'],
    [409, 'DONATION_BANK_POLICY_UNAPPROVED'],
    [503, 'DONATION_PROOF_UNAVAILABLE'],
  ] as const)('preserves %i/%s rather than synthesizing a record', async (status, errorCode) => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(JSON.stringify({ status, message: 'Denied or unavailable', errorCode }), {
          status,
        }),
      );
    vi.stubGlobal('fetch', fetchMock);
    await expect(donationApi.create(2, 3, { amount: 1000 }, 'test-key')).rejects.toMatchObject({
      status,
      errorCode,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it('rejects malformed 2xx command body', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn<typeof fetch>()
        .mockResolvedValue(envelope({ donation: { ...donation, confirmedAmount: '1000' }, entry })),
    );
    await expect(donationApi.command(5, 'open-issue', {}, 'test-key')).rejects.toThrow();
  });
  it('handles empty 204 mark-read without attempting a JSON envelope', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(donationApi.markRead(7)).resolves.toBeUndefined();
    expect(fetchMock.mock.calls[0]![1]?.body).toBeUndefined();
  });
});
