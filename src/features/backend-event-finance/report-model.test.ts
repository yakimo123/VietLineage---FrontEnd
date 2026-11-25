import { describe, expect, it } from 'vitest';
import {
  auditSchema,
  contributionSchema,
  entrySchema,
  eventOver,
  reportSchema,
  settleFrom,
} from './model';

const totals = (overrides: Record<string, number> = {}) => ({
  received: 0,
  refunded: 0,
  refundReserved: 0,
  spent: 0,
  returned: 0,
  expenseReserved: 0,
  allocationIn: 0,
  allocationOut: 0,
  balance: 0,
  available: 0,
  ...overrides,
});
/** The report of BE 858aeb0 (docs/frontend/15-event-finance-integration.md §8/§12). */
const report = {
  planId: 501,
  eventId: 88,
  eventName: 'Giỗ cụ Lê Đình Thuận',
  environment: 'LIVE',
  state: 'CLOSED',
  budgetRevision: 2,
  budgetTotal: 1250000,
  bank: totals({ received: 700000, balance: 700000, available: 700000 }),
  cash: totals({
    received: 500000,
    refunded: 100000,
    spent: 150000,
    returned: 50000,
    balance: 300000,
    available: 300000,
  }),
  totalReceived: 1200000,
  totalRefunded: 100000,
  totalSpent: 150000,
  totalReturned: 50000,
  balance: 1000000,
  available: 1000000,
  budgetItems: [
    {
      id: 611,
      name: 'Mâm cỗ',
      workState: 'DONE',
      plannedAmount: 1000000,
      actualExpense: 100000,
      reservedExpense: 0,
      remainingBudget: 900000,
    },
  ],
  reportedAt: '2026-11-25T10:19:30.123456789',
  basis: 'RECORDED_EVENT_FINANCE_NOT_BANK_BALANCE',
};

describe('the whole report', () => {
  it('reads the server figures, bank and cash apart, with the budget per item', () => {
    const parsed = reportSchema.parse(report);
    expect(parsed.cash.refunded).toBe(100000);
    expect(parsed.budgetItems[0]).toMatchObject({ id: 611, remainingBudget: 900000 });
  });
  it('accepts the settled snapshot and a balance below zero, never a fraction of a đồng', () => {
    expect(reportSchema.parse({ ...report, state: 'SETTLED' }).state).toBe('SETTLED');
    expect(reportSchema.parse({ ...report, balance: -1, available: -1 }).balance).toBe(-1);
    expect(reportSchema.safeParse({ ...report, totalSpent: 150000.5 }).success).toBe(false);
    expect(reportSchema.safeParse({ ...report, totalReceived: -1 }).success).toBe(false);
    const partial: Record<string, unknown> = { ...report };
    delete partial.bank;
    expect(reportSchema.safeParse(partial).success).toBe(false);
  });
});

describe('the owner books', () => {
  it('reads a bank pledge a provider recorded, without a recorder', () => {
    const row = contributionSchema.parse({
      resourceType: 'BANK_DONATION',
      id: 41,
      campaignId: 9,
      donorId: 2,
      donorName: 'Lê Văn Bình',
      method: 'BANK_TRANSFER',
      source: 'SEPAY',
      state: 'SUCCESS',
      declaredAmount: 700000,
      confirmedAmount: 700000,
      refundedAmount: 0,
      recordedById: null,
      recordedByName: null,
      recordedAt: '2026-11-21T09:00:00.5',
    });
    expect(row.recordedByName).toBeNull();
    expect(contributionSchema.safeParse({ ...row, resourceType: 'DONATION' }).success).toBe(false);
  });
  it('reads a cash pledge without a campaign, and one money entry with its proof', () => {
    expect(
      contributionSchema.parse({
        resourceType: 'CASH_CONTRIBUTION',
        id: 41,
        donorId: 2,
        donorName: 'Lê Văn Bình',
        method: 'CASH',
        source: 'OWNER_ATTESTED',
        state: 'PENDING',
        declaredAmount: 300000,
        confirmedAmount: 0,
        refundedAmount: 0,
        recordedById: 1,
        recordedByName: 'Lê Đình An',
        recordedAt: '2026-11-21T09:00:00',
      }).campaignId,
    ).toBeUndefined();
    const entry = entrySchema.parse({
      id: 31,
      planId: 501,
      kind: 'EXPENSE_RETURN',
      method: 'CASH',
      source: 'OWNER_ATTESTED',
      amount: 50000,
      cashContributionId: null,
      expenseId: 701,
      proofId: 904,
      actorId: 1,
      actorName: 'Lê Đình An',
      reference: 'TH-20261120-001',
      reason: 'Nhận lại tiền hàng thừa',
      occurredAt: '2026-11-20T12:00:00',
      recordedAt: '2026-11-20T12:01:00.25',
    });
    expect(entry.proofId).toBe(904);
    expect(entrySchema.safeParse({ ...entry, amount: 0 }).success).toBe(false);
    expect(entrySchema.safeParse({ ...entry, kind: 'BANK_RECEIPT' }).success).toBe(false);
  });
  it('reads a command with its result, a progress update carrying no reason of the owner', () => {
    const audit = auditSchema.parse({
      id: 7,
      actorId: 1,
      actorName: 'Lê Đình An',
      operation: 'PLAN_SETTLE:501',
      reason: 'Quyết toán tài chính sự kiện',
      result: { resourceType: 'PLAN', resourceId: 501, resultVersion: 9, state: 'SETTLED' },
      recordedAt: '2026-11-25T10:00:00.5',
    });
    expect(audit.result.state).toBe('SETTLED');
    expect(auditSchema.parse({ ...audit, reason: null }).reason).toBeNull();
  });
});

describe('when an event may be settled', () => {
  it('counts from its end, or from its start when it has no end, in Vietnam time', () => {
    expect(settleFrom({ startTime: '2026-11-20T08:00', endTime: '2026-11-20T11:30' })).toBe(
      '2026-11-20T11:30:00',
    );
    expect(settleFrom({ startTime: '2026-11-20T08:00:00', endTime: null })).toBe(
      '2026-11-20T08:00:00',
    );
    expect(settleFrom({ startTime: null, endTime: null })).toBeNull();
  });
  it('is over from that very second, never before, and never without a time', () => {
    expect(eventOver('2026-11-20T11:30:00', '2026-11-20T11:30:00')).toBe(true);
    expect(eventOver('2026-11-20T11:30:00', '2026-11-20T11:29:59')).toBe(false);
    expect(eventOver('2026-11-20T11:30:00', '2026-11-21T00:00:00')).toBe(true);
    expect(eventOver(null, '2026-11-21T00:00:00')).toBe(false);
  });
});
