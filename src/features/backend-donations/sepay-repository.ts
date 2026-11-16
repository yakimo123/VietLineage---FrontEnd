import { z } from 'zod';
import { apiDataRequest } from '@/shared/api/client';
import { pageSchema } from '@/features/backend-workspace/model';
import { apiId, apiVersion, pathId } from './model';
import { hasControlCharacter } from './forms';

const instant = z.iso.datetime({ offset: true });
export type BankHubEnvironment = 'SANDBOX' | 'LIVE';
export const bankHubHostedOrigin = (environment: BankHubEnvironment) =>
  environment === 'SANDBOX' ? 'https://bankhub-sandbox.sepay.vn' : 'https://bankhub.sepay.vn';
export const bankHubSchema = z.object({
  enabled: z.boolean(),
  environment: z.enum(['SANDBOX', 'LIVE']),
  version: apiVersion,
  state: z.enum(['DISCONNECTED', 'PENDING', 'CONNECTED', 'REAUTHORIZATION_REQUIRED']),
  authorizationRequired: z.boolean(),
  pendingUntil: instant.nullable(),
});
export const bankAccountSchema = z.object({
  id: apiId,
  version: apiVersion,
  fundAccountId: apiId.nullable(),
  bankCode: z.string(),
  maskedAccountNumber: z.string(),
  holderName: z.string(),
  state: z.enum(['ACTIVE', 'INACTIVE', 'UNLINKED', 'SUSPENDED']),
  authorizedByCurrentOwner: z.boolean(),
  verifiedAt: instant.nullable(),
});
export const linkTokenSchema = z.object({
  connectionVersion: apiVersion,
  purpose: z.enum(['LINK_BANK_ACCOUNT', 'UNLINK_BANK_ACCOUNT', 'REACTIVATE_BANK_ACCOUNT']),
  hostedLinkUrl: z.url().refine((value) => {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      ['bankhub.sepay.vn', 'bankhub-sandbox.sepay.vn'].includes(url.hostname) &&
      !url.port &&
      !url.username &&
      !url.password
    );
  }, 'Địa chỉ liên kết ngân hàng không hợp lệ.'),
  expiresAt: instant,
});
export const bankTransactionSchema = z.object({
  id: apiId,
  version: apiVersion,
  status: z.enum(['RECEIVED', 'CONFIRMED', 'REVIEW_REQUIRED', 'IGNORED']),
  reason: z.string().nullable(),
  transactionId: z.string(),
  bankAccountXid: z.string(),
  direction: z.enum(['credit', 'debit']),
  amount: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  content: z.string().nullable(),
  bankOccurredAt: z.string(),
  donationId: apiId.nullable(),
  reviewReason: z.string().nullable(),
  processedAt: z.string().nullable(),
});
export type BankAccount = z.infer<typeof bankAccountSchema>;
export type BankTransaction = z.infer<typeof bankTransactionSchema>;
export type LinkPurpose = z.infer<typeof linkTokenSchema>['purpose'];
const post = (body: unknown) => ({ method: 'POST', body: JSON.stringify(body) });
const base = (clanId: number) => `/clans/${pathId(clanId)}`;
function pageQuery(page: number) {
  if (!Number.isSafeInteger(page) || page < 0 || page * 20 > 2147483647)
    throw new Error('Trang không hợp lệ.');
  return `page=${page}&size=20`;
}
export const sepayApi = {
  status: (clanId: number, signal?: AbortSignal) =>
    apiDataRequest(`${base(clanId)}/bank-hub`, bankHubSchema, { signal }),
  accounts: (clanId: number, page = 0, signal?: AbortSignal) =>
    apiDataRequest(
      `${base(clanId)}/bank-hub/accounts?${pageQuery(page)}`,
      pageSchema(bankAccountSchema),
      { signal },
    ),
  async link(
    clanId: number,
    expectedVersion: number,
    purpose: LinkPurpose,
    environment: BankHubEnvironment,
    accountId?: number,
  ) {
    apiVersion.parse(expectedVersion);
    if ((purpose === 'LINK_BANK_ACCOUNT') !== (accountId == null))
      throw new Error('Hãy chọn đúng tài khoản cần liên kết lại hoặc ngắt liên kết.');
    const value = await apiDataRequest(
      `${base(clanId)}/bank-hub/link-tokens`,
      linkTokenSchema,
      post({
        expectedVersion,
        purpose,
        ...(accountId == null ? {} : { accountId: apiId.parse(accountId) }),
      }),
    );
    if (
      value.purpose !== purpose ||
      new URL(value.hostedLinkUrl).origin !== bankHubHostedOrigin(environment)
    )
      throw new Error('Phản hồi không đúng yêu cầu hoặc môi trường liên kết.');
    return value;
  },
  async refresh(clanId: number, accountId: number, expectedVersion: number) {
    const value = await apiDataRequest(
      `${base(clanId)}/bank-hub/accounts/${pathId(accountId)}/refresh`,
      bankAccountSchema,
      post({ expectedVersion: apiVersion.parse(expectedVersion) }),
    );
    if (value.id !== accountId) throw new Error('Phản hồi không đúng tài khoản đang chọn.');
    return value;
  },
  transactions: (clanId: number, page = 0, signal?: AbortSignal) =>
    apiDataRequest(
      `${base(clanId)}/donation-bank-transactions?${pageQuery(page)}`,
      pageSchema(bankTransactionSchema),
      { signal },
    ),
  async review(
    clanId: number,
    id: number,
    input: {
      expectedVersion: number;
      decision: 'MATCH' | 'IGNORE';
      reason: string;
      donationId?: number;
    },
  ) {
    apiVersion.parse(input.expectedVersion);
    if (
      !input.reason.trim() ||
      input.reason.trim().length > 1000 ||
      hasControlCharacter(input.reason) ||
      (input.decision === 'MATCH' && input.donationId == null)
    )
      throw new Error('Chọn khoản đóng góp và ghi lý do hợp lệ (tối đa 1.000 ký tự).');
    if (input.donationId != null) apiId.parse(input.donationId);
    const value = await apiDataRequest(
      `${base(clanId)}/donation-bank-transactions/${pathId(id)}/review`,
      bankTransactionSchema,
      post({ ...input, reason: input.reason.trim() }),
    );
    if (value.id !== id) throw new Error('Phản hồi không đúng giao dịch đang chọn.');
    return value;
  },
};
