import { describe, expect, it } from 'vitest';
import { checkBudgetRevision, checkCollectionDeadline, rebaseBudgetRows } from './plan-adjustments';

const rows = [{ id: 7, quantity: '1', unitCost: '600000' }];
const plan = [{ id: 7, quantity: 1, unitCost: 600000 }];
describe('approved budget amendments', () => {
  it('requires a reason, the exact original item set and a positive bounded total', () => {
    expect(checkBudgetRevision(rows, plan, '', []).ok).toBe(false);
    expect(checkBudgetRevision([{ ...rows[0]!, id: 8 }], plan, 'Phát sinh', []).ok).toBe(false);
    expect(checkBudgetRevision([{ ...rows[0]!, quantity: '1.5' }], plan, 'Phát sinh', []).ok).toBe(
      false,
    );
    expect(checkBudgetRevision([{ ...rows[0]!, unitCost: '0' }], plan, 'Phát sinh', []).ok).toBe(
      false,
    );
    expect(
      checkBudgetRevision(
        [{ ...rows[0]!, quantity: '1000000', unitCost: '999999999999' }],
        plan,
        'Phát sinh',
        [],
      ).ok,
    ).toBe(false);
  });
  it('allows an increase then prevents reducing below paid and approved commitments', () => {
    const raised = checkBudgetRevision(
      [{ ...rows[0]!, unitCost: '700000' }],
      plan,
      'Giá lễ tăng',
      [],
    );
    expect(raised).toMatchObject({
      ok: true,
      input: { reason: 'Giá lễ tăng', items: [{ id: 7, quantity: 1, unitCost: 700000 }] },
    });
    const committed = [{ id: 7, actualExpense: 400000, reservedExpense: 100000 }];
    expect(
      checkBudgetRevision([{ ...rows[0]!, unitCost: '500000' }], plan, 'Tiết kiệm', committed).ok,
    ).toBe(true);
    expect(
      checkBudgetRevision([{ ...rows[0]!, unitCost: '499999' }], plan, 'Tiết kiệm', committed).ok,
    ).toBe(false);
  });
  it('keeps untouched remote changes and asks about overlapping edits', () => {
    expect(rebaseBudgetRows(rows, plan, [{ id: 7, quantity: 2, unitCost: 600000 }])).toMatchObject({
      rows: [{ id: 7, quantity: '2', unitCost: '600000' }],
      conflicts: [],
    });
    const changed = [{ ...rows[0]!, unitCost: '700000' }];
    expect(
      rebaseBudgetRows(changed, plan, [{ id: 7, quantity: 2, unitCost: 650000 }]),
    ).toMatchObject({ rows: [{ id: 7, quantity: '2', unitCost: '700000' }], conflicts: [7] });
  });
});
describe('collection cutoff input', () => {
  it('inherits the event end and accepts an earlier cutoff, including an immediate past cutoff', () => {
    expect(checkCollectionDeadline('', '2026-12-10T12:00:00', 'Theo sự kiện')).toMatchObject({
      ok: true,
      input: { closesAt: null },
    });
    expect(
      checkCollectionDeadline('2026-12-09T10:00', '2026-12-10T12:00:00', 'Đóng thu sớm'),
    ).toMatchObject({ ok: true, input: { closesAt: '2026-12-09T10:00:00' } });
  });
  it('rejects a malformed cutoff or a cutoff later than the event end', () => {
    expect(checkCollectionDeadline('oops', null, 'Lý do').ok).toBe(false);
    expect(checkCollectionDeadline('2026-12-11T12:00', '2026-12-10T12:00:00', 'Lý do').ok).toBe(
      false,
    );
    expect(checkCollectionDeadline('', null, '').ok).toBe(false);
  });
});
