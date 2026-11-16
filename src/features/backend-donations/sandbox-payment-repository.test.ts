import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { beginTokenSession, endTokenSession } from '@/shared/api/token-session';
import {
  sandboxPaymentApi,
  sandboxPaymentSchema,
  sandboxSender,
} from './sandbox-payment-repository';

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
it.each(['', '12345', '123456x', '123 456', '123456789012345678901234567890123'])(
  'rejects invalid fake sender %s',
  (value) => {
    expect(sandboxSender.safeParse(value).success).toBe(false);
  },
);
it('preserves leading zeros and sends no recipient, amount, code or provider credentials', async () => {
  const value = {
    id: 1,
    status: 'SUBMITTED',
    senderAccountNumber: '0000123456',
    amount: 200000,
    issuedAt: '2026-11-16T15:00:00',
  };
  const fetchMock = vi
    .fn<typeof fetch>()
    .mockResolvedValue(new Response(JSON.stringify({ status: 200, data: value })));
  vi.stubGlobal('fetch', fetchMock);
  expect(
    await sandboxPaymentApi.submit(
      55,
      { expectedVersion: 2, senderAccountNumber: '0000123456' },
      'test-key',
    ),
  ).toEqual(value);
  const [url, init] = fetchMock.mock.calls[0]!;
  expect(String(url)).toBe('https://api.example.test/api/v1/donations/55/sandbox-payments');
  expect(JSON.parse(init!.body as string)).toEqual({
    expectedVersion: 2,
    senderAccountNumber: '0000123456',
  });
  expect(new Headers(init!.headers).get('Idempotency-Key')).toBe('test-key');
});
it('does not accept a submission as a confirmed donation', () => {
  expect(
    sandboxPaymentSchema.safeParse({
      id: 1,
      status: 'SUCCESS',
      senderAccountNumber: '0000123456',
      amount: 200000,
      issuedAt: 'now',
    }).success,
  ).toBe(false);
});
