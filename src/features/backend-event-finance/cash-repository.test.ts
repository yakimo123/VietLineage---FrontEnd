import { beforeEach, describe, expect, it, vi } from 'vitest';
const apiDataRequest = vi.hoisted(() => vi.fn());
const downloadSignedFile = vi.hoisted(() => vi.fn());
vi.mock('@/shared/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/shared/api/client')>()),
  apiDataRequest,
}));
vi.mock('@/shared/api/token-session', () => ({ tokenSessionEpoch: () => 5 }));
vi.mock('@/shared/api/signed-transfer', () => ({ downloadSignedFile, uploadSignedFile: vi.fn() }));
import { ApiError } from '@/shared/api/client';
import { eventFinanceRepository as repository } from './repository';

const ack = {
  resourceType: 'CASH_CONTRIBUTION',
  resourceId: 801,
  resultVersion: 0,
  state: 'PENDING',
};
const receipt = {
  donorId: 701,
  collectedById: 702,
  receiptNumber: 'PT-20261120-001',
  amount: 500000,
  receivedAt: '2026-11-20T09:00:00',
  note: 'Nộp trực tiếp',
};
const cash = {
  id: 801,
  version: 1,
  planId: 501,
  state: 'CONFIRMED',
  ...receipt,
  donorName: 'Lê Văn Đóng',
  collectedByName: 'Lê Thị Thu',
  recordedById: 1,
  recordedByName: 'Chủ họ',
  confirmedById: 1,
  refundedAmount: 0,
  confirmedAt: '2026-11-20T10:00:00.123456',
  proofIds: [901],
};
const page = (content: unknown[]) => ({
  content,
  pageNumber: 0,
  pageSize: 20,
  totalElements: content.length,
  totalPages: 1,
  last: true,
});
const proof = {
  id: 901,
  version: 0,
  planId: 501,
  purpose: 'CASH_RECEIPT',
  cashContributionId: 801,
  mime: 'image/png',
  sizeBytes: 12345,
  state: 'PENDING',
  expiresAt: '2026-11-21T02:05:00Z',
};
const link = {
  url: 'http://127.0.0.1:19000/private/901?X-Amz-Signature=fixture',
  httpMethod: 'GET',
  expiresAt: '2026-11-21T02:05:00Z',
  requiredHeaders: {},
};
type Sent = { method?: string; body?: string; headers?: Record<string, string> };
const sent = (index: number) => {
  const [path, , options = {}] = apiDataRequest.mock.calls[index] as [string, unknown, Sent];
  return { path, ...options, key: options.headers?.['Idempotency-Key'] };
};
let event = 300;

beforeEach(() => {
  apiDataRequest.mockReset().mockResolvedValue(ack);
  downloadSignedFile.mockReset();
  event += 1;
});

describe('cash receipt reads', () => {
  it('lists every receipt for the owner and the own ones for a donor, a page at a time', async () => {
    apiDataRequest.mockResolvedValue(page([cash]));
    await repository.cashList(3, 88, 0);
    await repository.cashMine(3, 88, 2);
    expect(apiDataRequest.mock.calls.map((call) => call[0])).toEqual([
      '/clans/3/events/88/finance/cash-contributions?page=0&size=20',
      '/clans/3/events/88/finance/cash-contributions/me?page=2&size=20',
    ]);
  });
  it('reads one receipt and refuses an answer about another', async () => {
    apiDataRequest.mockResolvedValueOnce(cash);
    await expect(repository.cash(3, 88, 801)).resolves.toMatchObject({ id: 801, proofIds: [901] });
    expect(apiDataRequest.mock.calls[0]![0]).toBe(
      '/clans/3/events/88/finance/cash-contributions/801',
    );
    apiDataRequest.mockResolvedValueOnce({ ...cash, id: 802 });
    await expect(repository.cash(3, 88, 801)).rejects.toThrow('Phản hồi không thuộc sự kiện');
  });
  it('reads the server cash totals of this event only', async () => {
    const report = {
      planId: 501,
      eventId: 88,
      cash: { received: 500000, refunded: 0, balance: 500000, available: 500000 },
    };
    apiDataRequest.mockResolvedValueOnce(report);
    await expect(repository.cashReport(3, 88)).resolves.toMatchObject({
      cash: { received: 500000 },
    });
    apiDataRequest.mockResolvedValueOnce({ ...report, eventId: 89 });
    await expect(repository.cashReport(3, 88)).rejects.toThrow('Phản hồi không thuộc sự kiện');
  });
  it('opens a proof file through its short-lived link, without returning the link', async () => {
    const blob = new Blob(['x'], { type: 'image/png' });
    apiDataRequest.mockResolvedValueOnce(link);
    downloadSignedFile.mockResolvedValueOnce(blob);
    await expect(repository.proofFile(3, 88, 901)).resolves.toBe(blob);
    expect(apiDataRequest.mock.calls[0]![0]).toBe('/clans/3/events/88/finance/proofs/901/download');
    expect(downloadSignedFile).toHaveBeenCalledWith(link, undefined);
  });
});

describe('cash receipt commands', () => {
  it('writes a receipt with the plan version and a key, and nothing the server sets itself', async () => {
    await repository.createCash(3, event, 2, receipt);
    const call = sent(0);
    expect([call.path, call.method]).toEqual([
      `/clans/3/events/${event}/finance/cash-contributions`,
      'POST',
    ]);
    expect(JSON.parse(call.body!)).toEqual({ expectedVersion: 2, ...receipt });
    expect(call.key).toMatch(/^[A-Za-z0-9._:-]{1,128}$/);
  });
  it('confirms, rejects and refunds with the receipt version and only the allowed fields', async () => {
    await repository.cashAction(3, event, 801, 0, {
      action: 'CONFIRM',
      reason: 'Đã đối chiếu phiếu thu',
      proofId: 901,
    });
    await repository.cashAction(3, event, 802, 0, { action: 'REJECT', reason: 'Phiếu nhập nhầm' });
    await repository.cashAction(3, event, 801, 1, {
      action: 'REFUND',
      proofId: 902,
      amount: 100000,
      reference: 'PH-20261120-001',
      occurredAt: '2026-11-20T10:00:00',
      reason: 'Trả lại người đóng',
    });
    expect(sent(0).path).toBe(`/clans/3/events/${event}/finance/cash-contributions/801/actions`);
    expect(JSON.parse(sent(0).body!)).toEqual({
      expectedVersion: 0,
      action: 'CONFIRM',
      reason: 'Đã đối chiếu phiếu thu',
      proofId: 901,
    });
    expect(JSON.parse(sent(1).body!)).toEqual({
      expectedVersion: 0,
      action: 'REJECT',
      reason: 'Phiếu nhập nhầm',
    });
    expect(JSON.parse(sent(2).body!)).toEqual({
      expectedVersion: 1,
      action: 'REFUND',
      reason: 'Trả lại người đóng',
      proofId: 902,
      amount: 100000,
      reference: 'PH-20261120-001',
      occurredAt: '2026-11-20T10:00:00',
    });
    expect(new Set([0, 1, 2].map((index) => sent(index).key)).size).toBe(3);
  });
  it('resends a confirmation with the same key and body after a lost answer', async () => {
    const body = { action: 'CONFIRM' as const, reason: 'Đã đối chiếu', proofId: 901 };
    apiDataRequest.mockRejectedValueOnce(new ApiError('offline', 0));
    await expect(repository.cashAction(3, event, 801, 0, body)).rejects.toThrow();
    await repository.cashAction(3, event, 801, 0, body);
    expect(sent(1).key).toBe(sent(0).key);
    expect(sent(1).body).toBe(sent(0).body);
  });
  it('reserves and finalizes a proof without an Idempotency-Key', async () => {
    apiDataRequest.mockResolvedValueOnce({ proof, upload: { ...link, httpMethod: 'PUT' } });
    const request = {
      expectedVersion: 0,
      purpose: 'CASH_RECEIPT' as const,
      cashContributionId: 801,
      mime: 'image/png',
      sizeBytes: 12345,
    };
    await repository.reserveProof(3, 88, request);
    apiDataRequest.mockResolvedValueOnce({ ...proof, state: 'READY' });
    await repository.finalizeProof(3, 88, 901, 0);
    expect([sent(0).path, sent(0).method, JSON.parse(sent(0).body!), sent(0).key]).toEqual([
      '/clans/3/events/88/finance/proof-uploads',
      'POST',
      request,
      undefined,
    ]);
    expect([sent(1).path, JSON.parse(sent(1).body!), sent(1).key]).toEqual([
      '/clans/3/events/88/finance/proof-uploads/901/finalize',
      { expectedVersion: 0 },
      undefined,
    ]);
  });
  it('refuses a reserved proof bound to another receipt or purpose', async () => {
    const request = {
      expectedVersion: 0,
      purpose: 'CASH_REFUND' as const,
      cashContributionId: 801,
      mime: 'image/png',
      sizeBytes: 12345,
    };
    apiDataRequest.mockResolvedValueOnce({ proof, upload: { ...link, httpMethod: 'PUT' } });
    await expect(repository.reserveProof(3, 88, request)).rejects.toThrow('Phản hồi không thuộc');
  });
});
