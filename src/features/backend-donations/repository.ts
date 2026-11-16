import { z } from 'zod';
import { apiDataRequest, apiVoidRequest } from '@/shared/api/client';
import { pageSchema } from '@/features/backend-workspace/model';
import {
  campaignSchema,
  donationSchema,
  fundSchema,
  commandSchema,
  entrySchema,
  refundSchema,
  sandboxRefundSchema,
  summarySchema,
  instructionsSchema,
  noticeSchema,
  proofSchema,
  proofTicketSchema,
  pathId,
  assertDonationScope,
  type FinancialAction,
} from './model';
const json = (body: unknown) => ({ method: 'POST', body: JSON.stringify(body) });
function query(page: number) {
  if (!Number.isSafeInteger(page) || page < 0 || page * 20 > 2147483647)
    throw new Error('Trang không hợp lệ.');
  return `page=${page}&size=20`;
}
function scoped<T extends { clanId: number; id: number }>(value: T, clanId: number, id?: number) {
  if (value.clanId !== clanId || (id != null && value.id !== id))
    throw new Error('Phản hồi không thuộc dòng họ hoặc tài nguyên đang chọn.');
  return value;
}
function idempotencyHeader(key: string) {
  if (!/^[A-Za-z0-9._:-]{1,128}$/.test(key)) throw new Error('Mã chống gửi trùng không hợp lệ.');
  return { 'Idempotency-Key': key };
}
export const donationApi = {
  async funds(clanId: number, page: number, signal?: AbortSignal) {
    const result = await apiDataRequest(
      `/clans/${pathId(clanId)}/fund-accounts?${query(page)}`,
      pageSchema(fundSchema),
      { signal },
    );
    if (result.content.some((item) => item.clanId !== clanId))
      throw new Error('Tài khoản quỹ không thuộc dòng họ đang chọn.');
    return result;
  },
  async createFund(
    clanId: number,
    input: { bankSource: string; accountNumber: string; holderName: string; enabled: boolean },
  ) {
    const value = await apiDataRequest(
      `/clans/${pathId(clanId)}/fund-accounts`,
      fundSchema,
      json(input),
    );
    return scoped(value, clanId);
  },
  async updateFund(
    clanId: number,
    id: number,
    input: { expectedVersion: number; holderName?: string; enabled?: boolean },
  ) {
    const value = await apiDataRequest(
      `/clans/${pathId(clanId)}/fund-accounts/${pathId(id)}`,
      fundSchema,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      },
    );
    return scoped(value, clanId, id);
  },
  async campaigns(clanId: number, page: number, signal?: AbortSignal) {
    const result = await apiDataRequest(
      `/clans/${pathId(clanId)}/donation-campaigns?${query(page)}`,
      pageSchema(campaignSchema),
      { signal },
    );
    if (result.content.some((item) => item.clanId !== clanId))
      throw new Error('Chiến dịch không thuộc dòng họ đang chọn.');
    return result;
  },
  async campaign(clanId: number, id: number, signal?: AbortSignal) {
    const value = await apiDataRequest(
      `/clans/${pathId(clanId)}/donation-campaigns/${pathId(id)}`,
      campaignSchema,
      { signal },
    );
    if (value.clanId !== clanId || value.id !== id)
      throw new Error('Chiến dịch không thuộc phạm vi đang chọn.');
    return value;
  },
  async saveCampaign(clanId: number, input: Record<string, unknown>, id?: number) {
    const value = await apiDataRequest(
      `/clans/${pathId(clanId)}/donation-campaigns${id == null ? '' : `/${pathId(id)}`}`,
      campaignSchema,
      { method: id == null ? 'POST' : 'PATCH', body: JSON.stringify(input) },
    );
    return scoped(value, clanId, id);
  },
  async campaignCommand(
    clanId: number,
    id: number,
    action: 'open' | 'close' | 'cancel',
    expectedVersion: number,
    reason?: string,
  ) {
    const value = await apiDataRequest(
      `/clans/${pathId(clanId)}/donation-campaigns/${pathId(id)}/${action}`,
      campaignSchema,
      json({ expectedVersion, ...(action === 'cancel' ? { reason } : {}) }),
    );
    return scoped(value, clanId, id);
  },
  async ledger(clanId: number, page: number, signal?: AbortSignal) {
    const value = await apiDataRequest(
      `/clans/${pathId(clanId)}/donations?${query(page)}`,
      pageSchema(donationSchema),
      { signal },
    );
    value.content.forEach((item) => assertDonationScope(item, { clanId }));
    return value;
  },
  mine(page: number, signal?: AbortSignal) {
    return apiDataRequest(`/donations/me?${query(page)}`, pageSchema(donationSchema), { signal });
  },
  async detail(id: number, signal?: AbortSignal) {
    const value = await apiDataRequest(`/donations/${pathId(id)}`, donationSchema, { signal });
    return assertDonationScope(value, { id });
  },
  summary(clanId: number, campaignId: number, signal?: AbortSignal) {
    return apiDataRequest(
      `/clans/${pathId(clanId)}/donation-campaigns/${pathId(campaignId)}/summary`,
      summarySchema,
      { signal },
    );
  },
  instructions(id: number, signal?: AbortSignal) {
    return apiDataRequest(`/donations/${pathId(id)}/transfer-instructions`, instructionsSchema, {
      signal,
    });
  },
  history(id: number, page: number, signal?: AbortSignal) {
    return apiDataRequest(
      `/donations/${pathId(id)}/history?${query(page)}`,
      pageSchema(entrySchema),
      { signal },
    );
  },
  issues(id: number, page: number, signal?: AbortSignal) {
    return apiDataRequest(
      `/donations/${pathId(id)}/issues?${query(page)}`,
      pageSchema(entrySchema),
      { signal },
    );
  },
  refunds(id: number, page: number, signal?: AbortSignal) {
    return apiDataRequest(
      `/donations/${pathId(id)}/refund-requests?${query(page)}`,
      pageSchema(refundSchema),
      { signal },
    );
  },
  async sandboxTransfers(id: number, request: number, signal?: AbortSignal) {
    const value = await apiDataRequest(
      `/donations/${pathId(id)}/refund-requests/${pathId(request)}/sandbox-transfers`,
      z.array(sandboxRefundSchema),
      { signal },
    );
    if (value.some((item) => item.refundRequestId !== request))
      throw new Error('Sai phạm vi yêu cầu hoàn tiền.');
    return value;
  },
  async simulateRefund(id: number, request: number, body: Record<string, unknown>, key: string) {
    const value = await apiDataRequest(
      `/donations/${pathId(id)}/refund-requests/${pathId(request)}/sandbox-transfers`,
      sandboxRefundSchema,
      { ...json(body), headers: idempotencyHeader(key) },
    );
    if (value.refundRequestId !== request) throw new Error('Sai phạm vi yêu cầu hoàn tiền.');
    return value;
  },
  async create(clanId: number, campaignId: number, input: Record<string, unknown>, key: string) {
    const value = await apiDataRequest(
      `/clans/${pathId(clanId)}/donation-campaigns/${pathId(campaignId)}/donations`,
      commandSchema,
      { ...json(input), headers: idempotencyHeader(key) },
    );
    assertDonationScope(value.donation, { clanId, campaignId });
    return value;
  },
  async command(
    id: number,
    action: FinancialAction,
    input: Record<string, unknown>,
    key: string,
    child?: number,
  ) {
    const suffixes: Record<FinancialAction, () => string> = {
      review: () => 'reviews',
      'request-refund': () => 'refund-requests',
      'review-refund': () => `refund-requests/${pathId(child ?? 0)}/review`,
      'withdraw-refund': () => `refund-requests/${pathId(child ?? 0)}/withdraw`,
      'release-refund': () => `refund-requests/${pathId(child ?? 0)}/release`,
      'record-refund': () => `refund-requests/${pathId(child ?? 0)}/transfers`,
      'open-issue': () => 'issues',
      'review-issue': () => `issues/${pathId(child ?? 0)}/review`,
      'amount-consent': () => 'amount-consents',
      adjust: () => 'adjustments',
      disposition: () => 'disposition-consents',
    };
    const value = await apiDataRequest(
      `/donations/${pathId(id)}/${suffixes[action]()}`,
      commandSchema,
      { ...json(input), headers: idempotencyHeader(key) },
    );
    assertDonationScope(value.donation, { id });
    return value;
  },
  notices(page: number, signal?: AbortSignal) {
    return apiDataRequest(`/donations/notifications?${query(page)}`, pageSchema(noticeSchema), {
      signal,
    });
  },
  unread(signal?: AbortSignal) {
    return apiDataRequest('/donations/notifications/unread-count', z.number().int().nonnegative(), {
      signal,
    });
  },
  markRead(id: number) {
    return apiVoidRequest(`/donations/notifications/${pathId(id)}/read`, { method: 'POST' });
  },
  reserveProof(id: number, kind: 'receipt' | 'proof', body: Record<string, unknown>) {
    return apiDataRequest(`/donations/${pathId(id)}/${kind}-uploads`, proofTicketSchema, {
      ...json(body),
    });
  },
  finalizeProof(id: number, kind: 'receipt' | 'proof', ticket: number, expectedVersion: number) {
    return apiDataRequest(
      `/donations/${pathId(id)}/${kind}-uploads/${pathId(ticket)}/finalize`,
      proofSchema,
      json({ expectedVersion }),
    );
  },
  proofDownload(id: number, kind: 'receipt' | 'proof', proofId: number) {
    return apiDataRequest(
      `/donations/${pathId(id)}/${kind === 'receipt' ? 'receipts' : 'proofs'}/${pathId(proofId)}/download`,
      proofTicketSchema,
    );
  },
};
