import { beforeEach, describe, expect, it, vi } from 'vitest';
const apiDataRequest = vi.hoisted(() => vi.fn());
vi.mock('@/shared/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/shared/api/client')>()),
  apiDataRequest,
}));
vi.mock('@/shared/api/token-session', () => ({ tokenSessionEpoch: () => 5 }));
vi.mock('@/shared/api/signed-transfer', () => ({
  downloadSignedFile: vi.fn(),
  uploadSignedFile: vi.fn(),
}));
import { ApiError } from '@/shared/api/client';
import { eventFinanceRepository as repository } from './repository';

const ack = { resourceType: 'EXPENSE', resourceId: 701, resultVersion: 0, state: 'DRAFT' };
const input = {
  budgetItemId: 612,
  description: 'Mua hương hoa',
  payee: 'Cửa hàng hoa',
  method: 'CASH' as const,
  amount: 150000,
};
const expense = {
  id: 701,
  version: 2,
  planId: 501,
  ...input,
  state: 'APPROVED',
  returnedAmount: 0,
  createdById: 1,
  approvedById: 1,
  approvedAt: '2026-11-20T10:00:00.5',
  proofIds: [],
};
const page = (content: unknown[]) => ({
  content,
  pageNumber: 0,
  pageSize: 20,
  totalElements: content.length,
  totalPages: 1,
  last: true,
});
const totals = { spent: 0, returned: 0, expenseReserved: 150000, available: 350000 };
const report = {
  planId: 501,
  eventId: 88,
  bank: { ...totals, expenseReserved: 0, available: 0 },
  cash: totals,
  totalSpent: 0,
  totalReturned: 0,
  budgetItems: [
    {
      id: 612,
      plannedAmount: 250000,
      actualExpense: 0,
      reservedExpense: 150000,
      remainingBudget: 100000,
    },
  ],
};
const ticket = {
  proof: {
    id: 903,
    version: 0,
    planId: 501,
    purpose: 'EXPENSE_PAYMENT',
    cashContributionId: null,
    expenseId: 701,
    mime: 'image/png',
    sizeBytes: 12,
    state: 'PENDING',
    expiresAt: '2026-11-21T02:05:00Z',
  },
  upload: {
    url: 'http://127.0.0.1:19000/private/903?X-Amz-Signature=fixture',
    httpMethod: 'PUT',
    expiresAt: '2026-11-21T02:05:00Z',
    requiredHeaders: { 'content-type': 'image/png' },
  },
};
type Sent = { method?: string; body?: string; headers?: Record<string, string> };
const sent = (index: number) => {
  const [path, , options = {}] = apiDataRequest.mock.calls[index] as [string, unknown, Sent];
  return { path, ...options, key: options.headers?.['Idempotency-Key'] };
};
let event = 500;

beforeEach(() => {
  apiDataRequest.mockReset().mockResolvedValue(ack);
  event += 1;
});

describe('expense reads', () => {
  it('lists the expenses a page at a time and reads one of them', async () => {
    apiDataRequest.mockResolvedValueOnce(page([expense]));
    await repository.expenses(3, 88, 1);
    apiDataRequest.mockResolvedValueOnce(expense);
    await expect(repository.expense(3, 88, 701)).resolves.toMatchObject({ id: 701, version: 2 });
    expect(apiDataRequest.mock.calls.map((call) => call[0])).toEqual([
      '/clans/3/events/88/finance/expenses?page=1&size=20',
      '/clans/3/events/88/finance/expenses/701',
    ]);
  });
  it('refuses an answer about another expense or another event', async () => {
    apiDataRequest.mockResolvedValueOnce({ ...expense, id: 702 });
    await expect(repository.expense(3, 88, 701)).rejects.toThrow('Phản hồi không thuộc sự kiện');
    apiDataRequest.mockResolvedValueOnce({ ...report, eventId: 89 });
    await expect(repository.expenseReport(3, 88)).rejects.toThrow('Phản hồi không thuộc sự kiện');
  });
  it('reads the server spending totals of this event', async () => {
    apiDataRequest.mockResolvedValueOnce(report);
    await expect(repository.expenseReport(3, 88)).resolves.toMatchObject({
      cash: { expenseReserved: 150000, available: 350000 },
      budgetItems: [{ id: 612, remainingBudget: 100000 }],
    });
    expect(apiDataRequest.mock.calls[0]![0]).toBe('/clans/3/events/88/finance/report');
  });
});

describe('expense commands', () => {
  it('writes a draft with the plan version, and corrects one with its own version', async () => {
    await repository.createExpense(3, event, 4, input);
    await repository.updateExpense(3, event, 701, 1, input);
    expect([sent(0).path, sent(0).method, JSON.parse(sent(0).body!)]).toEqual([
      `/clans/3/events/${event}/finance/expenses`,
      'POST',
      { expectedVersion: 4, ...input },
    ]);
    expect([sent(1).path, sent(1).method, JSON.parse(sent(1).body!)]).toEqual([
      `/clans/3/events/${event}/finance/expenses/701`,
      'PUT',
      { expectedVersion: 1, ...input },
    ]);
    expect(sent(0).key).toMatch(/^[A-Za-z0-9._:-]{1,128}$/);
    expect(sent(1).key).not.toBe(sent(0).key);
  });
  it('sends each step with the expense version and only the fields it allows', async () => {
    for (const action of ['SUBMIT', 'APPROVE', 'REJECT', 'CANCEL'] as const)
      await repository.expenseAction(3, event, 701, 0, { action, reason: `Lý do ${action}` });
    await repository.expenseAction(3, event, 701, 2, {
      action: 'RECORD_PAYMENT',
      proofId: 903,
      reference: 'PC-20261120-001',
      occurredAt: '2026-11-20T11:00:00',
      reason: 'Đã thanh toán theo hóa đơn',
    });
    await repository.expenseAction(3, event, 701, 3, {
      action: 'RECORD_RETURN',
      proofId: 904,
      amount: 50000,
      reference: 'TH-20261120-001',
      occurredAt: '2026-11-20T12:00:00',
      reason: 'Nhận lại tiền hàng thừa',
    });
    expect(sent(0).path).toBe(`/clans/3/events/${event}/finance/expenses/701/actions`);
    expect(JSON.parse(sent(1).body!)).toEqual({
      expectedVersion: 0,
      action: 'APPROVE',
      reason: 'Lý do APPROVE',
    });
    expect(JSON.parse(sent(4).body!)).toEqual({
      expectedVersion: 2,
      action: 'RECORD_PAYMENT',
      reason: 'Đã thanh toán theo hóa đơn',
      proofId: 903,
      reference: 'PC-20261120-001',
      occurredAt: '2026-11-20T11:00:00',
    });
    expect(JSON.parse(sent(5).body!)).toEqual({
      expectedVersion: 3,
      action: 'RECORD_RETURN',
      reason: 'Nhận lại tiền hàng thừa',
      proofId: 904,
      amount: 50000,
      reference: 'TH-20261120-001',
      occurredAt: '2026-11-20T12:00:00',
    });
    expect(new Set([0, 1, 2, 3, 4, 5].map((index) => sent(index).key)).size).toBe(6);
  });
  it('resends a step with the same key and body after a lost answer, and a refused one with a new key', async () => {
    const body = { action: 'APPROVE' as const, reason: 'Duyệt chi theo dự toán' };
    apiDataRequest.mockRejectedValueOnce(new ApiError('offline', 0));
    await expect(repository.expenseAction(3, event, 701, 1, body)).rejects.toThrow();
    apiDataRequest.mockRejectedValueOnce(
      new ApiError('over', 409, 'EVENT_FINANCE_BUDGET_EXCEEDED'),
    );
    await expect(repository.expenseAction(3, event, 701, 1, body)).rejects.toMatchObject({
      status: 409,
    });
    await repository.expenseAction(3, event, 701, 1, body);
    expect(sent(1).key).toBe(sent(0).key);
    expect(sent(1).body).toBe(sent(0).body);
    expect(sent(2).key).not.toBe(sent(1).key);
  });
  it('reserves a proof for an expense by its id only, without an Idempotency-Key', async () => {
    apiDataRequest.mockResolvedValueOnce(ticket);
    const request = {
      expectedVersion: 2,
      purpose: 'EXPENSE_PAYMENT' as const,
      expenseId: 701,
      mime: 'image/png',
      sizeBytes: 12,
    };
    await repository.reserveProof(3, 88, request);
    expect([sent(0).path, JSON.parse(sent(0).body!), sent(0).key]).toEqual([
      '/clans/3/events/88/finance/proof-uploads',
      request,
      undefined,
    ]);
  });
  it('refuses a reserved proof bound to another expense, a receipt, or another purpose', async () => {
    const request = {
      expectedVersion: 2,
      purpose: 'EXPENSE_PAYMENT' as const,
      expenseId: 701,
      mime: 'image/png',
      sizeBytes: 12,
    };
    for (const proof of [
      { ...ticket.proof, expenseId: 702 },
      { ...ticket.proof, cashContributionId: 801 },
      { ...ticket.proof, purpose: 'EXPENSE_RETURN' },
    ]) {
      apiDataRequest.mockResolvedValueOnce({ ...ticket, proof });
      await expect(repository.reserveProof(3, 88, request)).rejects.toThrow('Phản hồi không thuộc');
    }
  });
});
