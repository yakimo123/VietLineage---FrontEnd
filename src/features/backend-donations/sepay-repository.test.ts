import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { beginTokenSession, endTokenSession } from '@/shared/api/token-session';
import { instructionsSchema } from './model';
import { linkTokenSchema, sepayApi } from './sepay-repository';

const link = {
  connectionVersion: 1,
  purpose: 'LINK_BANK_ACCOUNT',
  hostedLinkUrl: 'https://bankhub-sandbox.sepay.vn/link?capability=test-only',
  expiresAt: '2026-11-12T05:00:00Z',
};
const instructions = {
  snapshotId: 1,
  bankSource: 'VCB',
  accountNumber: 'VA123ABC',
  holderName: 'DONG HO THU',
  verificationBasis: 'SEPAY_LINKED_ACCOUNT',
  paymentCode: 'VL0123456789ABCDEF',
  transferContent: 'SEVQR VL0123456789ABCDEF',
  amount: 500000,
  qrUrl: 'https://vietqr.app/img/VCB-VA123ABC?amount=500000',
  expiresAt: '2026-11-12T12:30:00',
};
const reply = (data: unknown, status = 200, errorCode?: string) =>
  new Response(JSON.stringify({ status, data, errorCode }), { status });
beforeEach(() => {
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.test/api/v1');
  beginTokenSession({
    accessToken: 'test-access',
    refreshToken: 'test-refresh',
    tokenType: 'Bearer',
    expiresIn: 60,
  });
});
afterEach(() => {
  endTokenSession();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
describe('SePay contracts through the authenticated transport', () => {
  it('accepts the official Sandbox hosted-link origin returned by SePay', () => {
    const hostedLinkUrl = 'https://bankhub-sandbox.sepay.vn/link/test-only';
    expect(linkTokenSchema.parse({ ...link, hostedLinkUrl }).hostedLinkUrl).toBe(hostedLinkUrl);
  });
  it('keeps provider prefixes, virtual accounts and the exact bank content', () => {
    expect(instructionsSchema.parse(instructions)).toEqual(instructions);
  });
  it('accepts the query-style VietQR URL actually emitted by the backend', () => {
    const qrUrl =
      'https://vietqr.app/img?acc=VA123ABC&bank=VCB&amount=500000&des=SEVQR%20VL0123456789ABCDEF';
    expect(instructionsSchema.parse({ ...instructions, qrUrl }).qrUrl).toBe(qrUrl);
  });
  it.each(['paymentCode', 'transferContent', 'amount', 'qrUrl', 'expiresAt'] as const)(
    'rejects incomplete automatic instructions missing %s',
    (field) => {
      expect(instructionsSchema.safeParse({ ...instructions, [field]: null }).success).toBe(false);
    },
  );
  it('still accepts the existing manual projection without making a QR', () => {
    const value = instructionsSchema.parse({
      snapshotId: 1,
      bankSource: 'VCB',
      accountNumber: '001',
      holderName: 'THU',
      verificationBasis: 'MANUAL_DECLARATION',
    });
    expect(value.qrUrl).toBeUndefined();
  });
  it.each([
    'http://bankhub.sepay.vn/link',
    'https://bankhub.sepay.vn.evil.test/link',
    'https://user@bankhub.sepay.vn/link',
    'https://bankhub.sepay.vn:444/link',
  ])('refuses an unsafe hosted URL %s', (url) => {
    expect(linkTokenSchema.safeParse({ ...link, hostedLinkUrl: url }).success).toBe(false);
  });
  it.each(['https://evil.test/img/a', 'https://vietqr.app/redirect', 'http://vietqr.app/img/a'])(
    'refuses an unsafe QR URL %s',
    (url) => {
      expect(instructionsSchema.safeParse({ ...instructions, qrUrl: url }).success).toBe(false);
    },
  );
  it('requires the exact payment code inside the transfer content', () => {
    expect(
      instructionsSchema.safeParse({ ...instructions, transferContent: 'other code' }).success,
    ).toBe(false);
  });
  it('posts owner linking with a version, no account id for a new link, and bearer only to BE', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(reply(link));
    vi.stubGlobal('fetch', fetchMock);
    await sepayApi.link(3, 0, 'LINK_BANK_ACCOUNT', 'SANDBOX');
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://api.example.test/api/v1/clans/3/bank-hub/link-tokens');
    expect(JSON.parse(String(init?.body))).toEqual({
      expectedVersion: 0,
      purpose: 'LINK_BANK_ACCOUNT',
    });
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer test-access');
    expect(init?.credentials).toBe('omit');
    expect(init?.redirect).toBe('error');
  });
  it('rejects invalid link purposes/account combinations before making a request', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetchMock);
    await expect(sepayApi.link(3, 1, 'LINK_BANK_ACCOUNT', 'SANDBOX', 4)).rejects.toThrow();
    await expect(sepayApi.link(3, 1, 'UNLINK_BANK_ACCOUNT', 'SANDBOX')).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it.each([
    ['LIVE', 'https://bankhub-sandbox.sepay.vn/link/test'],
    ['SANDBOX', 'https://bankhub.sepay.vn/link/test'],
  ] as const)(
    'rejects a hosted link from the wrong %s environment',
    async (environment, hostedLinkUrl) => {
      const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(reply({ ...link, hostedLinkUrl }));
      vi.stubGlobal('fetch', fetchMock);
      await expect(sepayApi.link(3, 0, 'LINK_BANK_ACCOUNT', environment)).rejects.toThrow(
        'môi trường',
      );
      expect(fetchMock).toHaveBeenCalledTimes(1);
    },
  );
  it('does not replay a financial review after a provider error', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(reply(null, 503, 'DONATION_SEPAY_UNAVAILABLE'));
    vi.stubGlobal('fetch', fetchMock);
    await expect(
      sepayApi.review(3, 4, {
        expectedVersion: 2,
        decision: 'IGNORE',
        reason: 'Chuyển khoản không phải đóng góp',
      }),
    ).rejects.toMatchObject({ status: 503, errorCode: 'DONATION_SEPAY_UNAVAILABLE' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1]?.body))).toEqual({
      expectedVersion: 2,
      decision: 'IGNORE',
      reason: 'Chuyển khoản không phải đóng góp',
    });
  });
  it('requires an id for MATCH and a nonempty reason before writing', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetchMock);
    await expect(
      sepayApi.review(3, 4, { expectedVersion: 2, decision: 'MATCH', reason: 'Kiểm tra' }),
    ).rejects.toThrow();
    await expect(
      sepayApi.review(3, 4, { expectedVersion: 2, decision: 'IGNORE', reason: ' ' }),
    ).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('rejects refresh results for a different account', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue(
        reply({
          id: 8,
          version: 1,
          fundAccountId: 2,
          bankCode: 'VCB',
          maskedAccountNumber: '****1234',
          holderName: 'THU',
          state: 'ACTIVE',
          authorizedByCurrentOwner: true,
          verifiedAt: '2026-11-12T04:00:00Z',
        }),
      ),
    );
    await expect(sepayApi.refresh(3, 7, 0)).rejects.toThrow('không đúng tài khoản');
  });
});
