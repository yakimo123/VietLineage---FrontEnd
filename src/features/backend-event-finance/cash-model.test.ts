import { describe, expect, it } from 'vitest';
import {
  MAX_PROOF_BYTES,
  cashSchema,
  checkCashDraft,
  checkRefundDraft,
  proofFileProblem,
  refundable,
  wallClockOf,
  type CashDraft,
} from './model';

/** The cash answer of BE 858aeb0 (docs/frontend/15-event-finance-integration.md §5/§12). */
const cash = {
  id: 801,
  version: 0,
  planId: 501,
  method: 'CASH',
  source: 'OWNER_ATTESTED',
  state: 'PENDING',
  donorId: 701,
  donorName: 'Lê Văn Đóng',
  collectedById: 702,
  collectedByName: 'Lê Thị Thu',
  recordedById: 1,
  recordedByName: 'Chủ họ',
  confirmedById: null,
  receiptNumber: 'PT-20261120-001',
  amount: 500000,
  refundedAmount: 0,
  receivedAt: '2026-11-20T09:00:00',
  confirmedAt: null,
  note: 'Nộp trực tiếp',
  decisionReason: null,
  proofIds: [],
};
const now = '2026-11-25T10:30:15';

it('blocks implausibly old new receipts while allowing earlier receipts in the same year', () => {
  const approved = '2026-11-20T08:00:00.123';
  expect(checkCashDraft(draft({ receivedAt: '1900-01-01T09:00' }), now, approved)).toMatchObject({
    ok: false,
    problems: { receivedAt: expect.stringContaining('Kiểm lại năm') },
  });
  expect(checkCashDraft(draft({ receivedAt: '2026-10-15T09:00' }), now, approved).ok).toBe(true);
});
const amountProblem = 'Nhập số nguyên đồng, từ 1 đến 999.999.999.999.';
const draft = (patch: Partial<CashDraft> = {}): CashDraft => ({
  donorId: 701,
  collectedById: 702,
  receiptNumber: '  PT-20261125-001 ',
  amount: '500000',
  receivedAt: '2026-11-25T10:30',
  note: 'Anh Đóng nộp trực tiếp',
  ...patch,
});

describe('cash receipt schema', () => {
  it('reads a receipt, names the server left out included', () => {
    const rest: Record<string, unknown> = { ...cash };
    delete rest.donorName;
    delete rest.confirmedById;
    const parsed = cashSchema.parse(rest);
    expect([parsed.donorName, parsed.state, parsed.amount]).toEqual([undefined, 'PENDING', 500000]);
  });
  it.each([
    ['an unknown state', { state: 'REFUNDED' }],
    ['an amount of zero', { amount: 0 }],
    ['an amount in text', { amount: '500000' }],
    ['a fractional id', { id: 1.5 }],
  ])('refuses %s', (_, patch) => {
    expect(cashSchema.safeParse({ ...cash, ...patch }).success).toBe(false);
  });
  it('keeps a fully refunded receipt confirmed, with nothing left to hand back', () => {
    expect(refundable({ amount: 500000, refundedAmount: 200000 })).toBe(300000);
    expect(refundable({ amount: 500000, refundedAmount: 500000 })).toBe(0);
  });
});

describe('server wall clock', () => {
  it('adds the seconds a datetime-local value leaves out, and keeps no zone', () => {
    expect(wallClockOf('2026-11-25T10:30')).toBe('2026-11-25T10:30:00');
    expect(wallClockOf('2026-11-25T10:30:15')).toBe('2026-11-25T10:30:15');
  });
  it.each(['', '2026-02-30T10:00', '2026-11-25T24:00', '2026-11-25T10:30Z', '25/11/2026 10:30'])(
    'refuses %j',
    (value) => {
      expect(wallClockOf(value)).toBeNull();
    },
  );
});

describe('cash receipt draft check', () => {
  it('sends exactly the server fields, trimmed, in whole đồng and Vietnam time', () => {
    expect(checkCashDraft(draft(), now)).toEqual({
      ok: true,
      input: {
        donorId: 701,
        collectedById: 702,
        receiptNumber: 'PT-20261125-001',
        amount: 500000,
        receivedAt: '2026-11-25T10:30:00',
        note: 'Anh Đóng nộp trực tiếp',
      },
    });
  });
  it('lets the owner name themselves both as donor and as the one who took the money', () => {
    expect(checkCashDraft(draft({ donorId: 1, collectedById: 1 }), now).ok).toBe(true);
  });
  it.each([
    ['no donor', { donorId: null }, 'donorId', 'Chọn người đóng góp.'],
    ['no collector', { collectedById: null }, 'collectedById', 'Chọn người đã nhận tiền.'],
    ['no receipt number', { receiptNumber: '   ' }, 'receiptNumber', 'Nhập số phiếu thu.'],
    [
      'a long receipt number',
      { receiptNumber: 'A'.repeat(129) },
      'receiptNumber',
      'Tối đa 128 ký tự.',
    ],
    ['no amount', { amount: '' }, 'amount', amountProblem],
    ['zero', { amount: '0' }, 'amount', amountProblem],
    ['over the limit', { amount: '1000000000000' }, 'amount', amountProblem],
    ['a grouped amount', { amount: '500.000' }, 'amount', amountProblem],
    [
      'a future time',
      { receivedAt: '2026-11-25T10:31' },
      'receivedAt',
      'Ngày giờ nhận tiền không được ở tương lai.',
    ],
    ['no time', { receivedAt: '' }, 'receivedAt', 'Chọn ngày giờ nhận tiền.'],
    ['no note', { note: '' }, 'note', 'Nhập ghi chú.'],
    [
      'a note on two lines',
      { note: 'Dòng một\nDòng hai' },
      'note',
      'Viết liền một dòng, không dùng ký tự đặc biệt.',
    ],
  ] as const)('refuses %s', (_, patch, field, message) => {
    const result = checkCashDraft(draft(patch as Partial<CashDraft>), now);
    expect(!result.ok && result.problems[field]).toBe(message);
  });
  it('accepts the largest amount and the current minute', () => {
    const result = checkCashDraft(draft({ amount: '999999999999', receivedAt: now }), now);
    expect(result.ok && result.input.amount).toBe(999_999_999_999);
  });
});

describe('cash refund check', () => {
  const confirmed = { amount: 500000, refundedAmount: 200000, receivedAt: '2026-11-20T09:00:00' };
  const refund = (patch = {}) => ({
    amount: '300000',
    reference: ' PH-001 ',
    occurredAt: '2026-11-20T09:00',
    reason: 'Trả lại người đóng',
    ...patch,
  });
  it('allows up to what is left, from the moment the money came in', () => {
    expect(checkRefundDraft(refund(), confirmed, now)).toEqual({
      ok: true,
      input: {
        amount: 300000,
        reference: 'PH-001',
        occurredAt: '2026-11-20T09:00:00',
        reason: 'Trả lại người đóng',
      },
    });
  });
  it.each([
    [
      'more than is left',
      { amount: '300001' },
      'amount',
      'Tối đa 300.000 đ, phần chưa hoàn của phiếu.',
    ],
    ['zero', { amount: '0' }, 'amount', amountProblem],
    ['no reference', { reference: '' }, 'reference', 'Nhập số chứng từ hoàn tiền.'],
    [
      'before the money came in',
      { occurredAt: '2026-11-20T08:59' },
      'occurredAt',
      'Ngày giờ trả lại không được trước lúc nhận tiền.',
    ],
    [
      'a future time',
      { occurredAt: '2026-11-25T10:31' },
      'occurredAt',
      'Ngày giờ trả lại không được ở tương lai.',
    ],
    ['no reason', { reason: ' ' }, 'reason', 'Nhập lý do hoàn tiền.'],
  ] as const)('refuses %s', (_, patch, field, message) => {
    const result = checkRefundDraft(refund(patch), confirmed, now);
    expect(!result.ok && result.problems[field]).toBe(message);
  });
});

describe('evidence file', () => {
  it.each(['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])('accepts %s', (type) => {
    expect(proofFileProblem({ type, size: 1 })).toBeNull();
    expect(proofFileProblem({ type, size: MAX_PROOF_BYTES })).toBeNull();
  });
  it('refuses no file, other kinds, empty and oversized files', () => {
    expect(proofFileProblem(null)).toBe('Chọn ảnh hoặc tệp PDF làm minh chứng.');
    expect(proofFileProblem({ type: 'image/gif', size: 10 })).toBe(
      'Chỉ nhận ảnh JPEG, PNG, WebP hoặc tệp PDF.',
    );
    expect(proofFileProblem({ type: 'image/png', size: 0 })).toBe('Tệp minh chứng tối đa 5 MB.');
    expect(proofFileProblem({ type: 'image/png', size: MAX_PROOF_BYTES + 1 })).toBe(
      'Tệp minh chứng tối đa 5 MB.',
    );
  });
});
