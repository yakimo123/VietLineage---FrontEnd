import { describe, expect, it } from 'vitest';
import {
  checkExpenseDraft,
  checkPaymentDraft,
  checkReturnDraft,
  expenseReportSchema,
  expenseSchema,
  proofSchema,
  returnable,
  type ExpenseDraft,
} from './model';

/** The expense answer of BE 858aeb0 (docs/frontend/15-event-finance-integration.md §6/§12). */
const paid = {
  id: 701,
  version: 3,
  planId: 501,
  budgetItemId: 612,
  description: 'Mua hương hoa cho lễ giỗ',
  payee: 'Cửa hàng hoa Bình Minh',
  method: 'CASH',
  source: 'OWNER_ATTESTED',
  state: 'PAID',
  amount: 150000,
  returnedAmount: 0,
  createdById: 1,
  approvedById: 1,
  paidById: 1,
  approvedAt: '2026-11-20T10:00:00.123456',
  paidAt: '2026-11-20T11:00:00',
  paymentReference: 'PC-20261120-001',
  decisionReason: 'Duyệt chi theo dự toán',
  proofIds: [903],
};
const now = '2026-11-25T10:30:15';
const amountProblem = 'Nhập số nguyên đồng, từ 1 đến 999.999.999.999.';
const draft = (patch: Partial<ExpenseDraft> = {}): ExpenseDraft => ({
  budgetItemId: 612,
  description: '  Mua hương hoa  ',
  payee: 'Cửa hàng hoa',
  method: 'CASH',
  amount: '150000',
  ...patch,
});

describe('expense answers', () => {
  it('reads a paid expense as the owner sees it', () => {
    expect(expenseSchema.parse(paid)).toMatchObject({ state: 'PAID', proofIds: [903] });
    expect(returnable(paid)).toBe(150000);
    expect(returnable({ amount: 150000, returnedAmount: 150000 })).toBe(0);
  });
  it('reads the member view, where the private details are left out', () => {
    const member = {
      ...paid,
      payee: null,
      paymentReference: null,
      decisionReason: null,
      proofIds: [],
    };
    expect(expenseSchema.parse(member)).toMatchObject({ payee: null, proofIds: [] });
    // The server may also leave the hidden fields out altogether.
    const bare: Record<string, unknown> = { ...member };
    for (const hidden of ['payee', 'paymentReference', 'decisionReason']) delete bare[hidden];
    expect(expenseSchema.safeParse(bare).success).toBe(true);
  });
  it('refuses states, sources and amounts the server never sends', () => {
    expect(expenseSchema.safeParse({ ...paid, state: 'SETTLED' }).success).toBe(false);
    expect(expenseSchema.safeParse({ ...paid, method: 'CARD' }).success).toBe(false);
    expect(expenseSchema.safeParse({ ...paid, amount: 0 }).success).toBe(false);
    expect(expenseSchema.safeParse({ ...paid, amount: '150000' }).success).toBe(false);
  });
  it('reads a proof bound to an expense', () => {
    const proof = {
      id: 903,
      version: 0,
      planId: 501,
      purpose: 'EXPENSE_PAYMENT',
      cashContributionId: null,
      expenseId: 701,
      mime: 'image/png',
      sizeBytes: 12,
      state: 'READY',
      expiresAt: '2026-11-21T02:05:00Z',
    };
    expect(proofSchema.parse(proof)).toMatchObject({ expenseId: 701, cashContributionId: null });
  });
  it('reads the spending side of the report: per source and per budget item', () => {
    const totals = {
      received: 500000,
      refunded: 0,
      refundReserved: 0,
      spent: 150000,
      returned: 50000,
      expenseReserved: 100000,
      allocationIn: 0,
      allocationOut: 0,
      balance: 400000,
      available: 300000,
    };
    const report = expenseReportSchema.parse({
      planId: 501,
      eventId: 88,
      eventName: 'Giỗ cụ',
      environment: 'LIVE',
      state: 'FUNDRAISING',
      budgetRevision: 1,
      budgetTotal: 1250000,
      bank: { ...totals, received: 0, spent: 0, returned: 0, expenseReserved: 0, available: -2 },
      cash: totals,
      totalReceived: 500000,
      totalRefunded: 0,
      totalSpent: 150000,
      totalReturned: 50000,
      balance: 400000,
      available: 299998,
      budgetItems: [
        {
          id: 612,
          name: 'Hương hoa',
          workState: 'TODO',
          plannedAmount: 250000,
          actualExpense: 100000,
          reservedExpense: 100000,
          remainingBudget: 50000,
        },
      ],
      reportedAt: '2026-11-25T10:00:00.5',
      basis: 'RECORDED_EVENT_FINANCE_NOT_BANK_BALANCE',
    });
    expect(report.cash).toEqual({
      spent: 150000,
      returned: 50000,
      expenseReserved: 100000,
      available: 300000,
    });
    expect(report.bank.available).toBe(-2);
    expect(report.budgetItems[0]).toMatchObject({ id: 612, remainingBudget: 50000 });
  });
});

describe('an expense draft, as the server checks it', () => {
  it('sends the cleaned fields only', () => {
    expect(checkExpenseDraft(draft(), [611, 612])).toEqual({
      ok: true,
      input: {
        budgetItemId: 612,
        description: 'Mua hương hoa',
        payee: 'Cửa hàng hoa',
        method: 'CASH',
        amount: 150000,
      },
    });
  });
  it('names every missing field', () => {
    const result = checkExpenseDraft(
      draft({ budgetItemId: null, description: ' ', payee: '', method: null, amount: '' }),
      [611, 612],
    );
    expect(result).toEqual({
      ok: false,
      problems: {
        budgetItemId: 'Chọn hạng mục dự toán của khoản chi.',
        description: 'Nhập nội dung chi.',
        payee: 'Nhập người nhận tiền.',
        method: 'Chọn chi bằng tiền mặt hay chuyển khoản.',
        amount: amountProblem,
      },
    });
  });
  it('takes only an item of this plan', () => {
    const result = checkExpenseDraft(draft({ budgetItemId: 999 }), [611, 612]);
    expect(result.ok).toBe(false);
  });
  it.each([
    ['0', amountProblem],
    ['999999999999', null],
    ['1000000000000', amountProblem],
    ['15.000', amountProblem],
  ])('takes an amount of %s whole đồng within the server limit', (amount, problem) => {
    const result = checkExpenseDraft(draft({ amount }), [612]);
    expect(result.ok ? null : result.problems.amount).toBe(problem);
  });
  it('keeps text on one line and within the server lengths', () => {
    const long = checkExpenseDraft(draft({ payee: 'x'.repeat(256) }), [612]);
    expect(long.ok ? null : long.problems.payee).toBe('Tối đa 255 ký tự.');
    const broken = checkExpenseDraft(draft({ description: 'Mua hoa\u0007' }), [612]);
    expect(broken.ok ? null : broken.problems.description).toMatch(/một dòng/);
    const fits = checkExpenseDraft(draft({ description: 'x'.repeat(2000) }), [612]);
    expect(fits.ok).toBe(true);
  });
});

describe('recording a payment and a return', () => {
  it('records a payment with its voucher, at a time not in the future', () => {
    expect(
      checkPaymentDraft(
        { reference: ' PC-001 ', occurredAt: '2026-11-25T10:30', reason: 'Đã trả theo hóa đơn' },
        now,
      ),
    ).toEqual({
      ok: true,
      input: {
        reference: 'PC-001',
        occurredAt: '2026-11-25T10:30:00',
        reason: 'Đã trả theo hóa đơn',
      },
    });
    const later = checkPaymentDraft(
      { reference: 'PC-001', occurredAt: '2026-11-25T10:31', reason: 'x' },
      now,
    );
    expect(later.ok ? null : later.problems.occurredAt).toBe(
      'Ngày giờ chi không được ở tương lai.',
    );
    const empty = checkPaymentDraft({ reference: '', occurredAt: '', reason: '' }, now);
    expect(empty.ok ? null : empty.problems).toEqual({
      reference: 'Nhập số chứng từ chi.',
      occurredAt: 'Chọn ngày giờ chi tiền.',
      reason: 'Nhập ghi chú chi.',
    });
    const long = checkPaymentDraft(
      { reference: 'x'.repeat(129), occurredAt: '2026-11-25T10:00', reason: 'x' },
      now,
    );
    expect(long.ok ? null : long.problems.reference).toBe('Tối đa 128 ký tự.');
  });
  it('takes back no more than is still out', () => {
    const expense = { amount: 150000, returnedAmount: 100000, paidAt: '2026-11-20T11:00:00' };
    const draft = {
      amount: '60000',
      reference: 'TH-1',
      occurredAt: '2026-11-21T08:00',
      reason: 'x',
    };
    const over = checkReturnDraft(draft, expense, now);
    expect(over.ok ? null : over.problems.amount).toBe(
      'Tối đa 50.000 đ, phần chưa thu hồi của khoản chi.',
    );
    expect(checkReturnDraft({ ...draft, amount: '50000' }, expense, now)).toEqual({
      ok: true,
      input: { amount: 50000, reference: 'TH-1', occurredAt: '2026-11-21T08:00:00', reason: 'x' },
    });
  });
  it('takes back nothing before the money went out, or in the future', () => {
    const expense = { amount: 150000, returnedAmount: 0, paidAt: '2026-11-20T11:00:00' };
    const draft = {
      amount: '1000',
      reference: 'TH-1',
      occurredAt: '2026-11-20T10:59',
      reason: 'x',
    };
    const early = checkReturnDraft(draft, expense, now);
    expect(early.ok ? null : early.problems.occurredAt).toBe(
      'Ngày giờ nhận lại không được trước lúc chi.',
    );
    expect(checkReturnDraft({ ...draft, occurredAt: '2026-11-20T11:00' }, expense, now).ok).toBe(
      true,
    );
    const later = checkReturnDraft({ ...draft, occurredAt: '2026-11-25T10:31' }, expense, now);
    expect(later.ok ? null : later.problems.occurredAt).toBe(
      'Ngày giờ nhận lại không được ở tương lai.',
    );
  });
});
