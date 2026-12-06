import {
  MAX_ITEMS,
  MAX_MONEY,
  MAX_QUANTITY,
  itemAmount,
  requiredLine,
  wallClockOf,
  type BudgetItem,
  type ItemDraft,
  type PlanInput,
} from './model';

export type BudgetRowDraft = { id: number; quantity: string; unitCost: string };
type OriginalRow = Pick<BudgetItem, 'id' | 'quantity' | 'unitCost'>;
type Commitment = { id: number; actualExpense: number; reservedExpense: number };
export type BudgetRevisionInput = {
  reason: string;
  items: OriginalRow[];
  newItems?: PlanInput['items'];
};
export type CollectionDeadlineInput = { reason: string; closesAt: string | null };
type Checked<T> = { ok: true; input: T } | { ok: false; problem: string };

export const budgetRows = (items: readonly OriginalRow[]): BudgetRowDraft[] =>
  items.map(({ id, quantity, unitCost }) => ({
    id,
    quantity: String(quantity),
    unitCost: String(unitCost),
  }));

export function checkBudgetRevision(
  rows: readonly BudgetRowDraft[],
  original: readonly OriginalRow[],
  reason: string,
  commitments: readonly Commitment[],
  additions: readonly ItemDraft[] = [],
): Checked<BudgetRevisionInput> {
  const note = requiredLine(reason, 2000, 'lý do');
  if (!note.value) return { ok: false, problem: note.problem ?? 'Ghi lý do điều chỉnh.' };
  const originalIds = new Set(original.map((item) => item.id));
  if (rows.length !== originalIds.size || new Set(rows.map((row) => row.id)).size !== rows.length) {
    return { ok: false, problem: 'Danh sách hạng mục đã thay đổi. Hãy tải lại dự toán.' };
  }
  if (rows.length + additions.length > MAX_ITEMS) {
    return { ok: false, problem: `Tối đa ${MAX_ITEMS} hạng mục.` };
  }
  const items: OriginalRow[] = [];
  let total = 0n;
  for (const row of rows) {
    const quantity = Number(row.quantity);
    const unitCost = Number(row.unitCost);
    if (
      !originalIds.has(row.id) ||
      !/^\d{1,7}$/.test(row.quantity) ||
      !/^\d{1,12}$/.test(row.unitCost) ||
      quantity < 1 ||
      quantity > MAX_QUANTITY
    ) {
      return {
        ok: false,
        problem: 'Nhập số lượng từ 1 đến 1.000.000 và đơn giá nguyên đồng cho từng hạng mục.',
      };
    }
    const amount = BigInt(quantity) * BigInt(unitCost);
    const committed = commitments.find((item) => item.id === row.id);
    if (committed && amount < BigInt(committed.actualExpense + committed.reservedExpense)) {
      return {
        ok: false,
        problem: 'Dự toán của hạng mục phải đủ cho số đã chi và khoản đã duyệt đang giữ tiền.',
      };
    }
    total += amount;
    items.push({ id: row.id, quantity, unitCost });
  }
  const newItems: PlanInput['items'] = [];
  for (const row of additions) {
    const name = requiredLine(row.name, 255, 'tên hạng mục mới');
    if (!name.value) return { ok: false, problem: name.problem ?? 'Nhập tên hạng mục mới.' };
    const amount = itemAmount(row);
    if (amount === null) {
      return { ok: false, problem: 'Nhập số lượng và đơn giá hợp lệ cho hạng mục mới.' };
    }
    total += amount;
    newItems.push({
      name: name.value,
      quantity: Number(row.quantity),
      unitCost: Number(row.unitCost),
    });
  }
  if (total <= 0n || total > BigInt(MAX_MONEY)) {
    return { ok: false, problem: 'Tổng dự toán phải từ 1 đến 999.999.999.999 đồng.' };
  }
  return {
    ok: true,
    input: { reason: note.value, items, ...(newItems.length ? { newItems } : {}) },
  };
}

export function rebaseBudgetRows(
  draft: readonly BudgetRowDraft[],
  original: readonly OriginalRow[],
  latest: readonly OriginalRow[],
) {
  const conflicts: number[] = [];
  const rows = budgetRows(latest).map((row) => {
    const base = original.find((item) => item.id === row.id);
    const local = draft.find((item) => item.id === row.id);
    if (!base || !local) return row;
    for (const field of ['quantity', 'unitCost'] as const) {
      const old = String(base[field]);
      if (local[field] === old) continue;
      if (row[field] !== old && row[field] !== local[field] && !conflicts.includes(row.id)) {
        conflicts.push(row.id);
      }
      row[field] = local[field];
    }
    return row;
  });
  return { rows, conflicts };
}

export function checkCollectionDeadline(
  value: string,
  eventEnd: string | null | undefined,
  reason: string,
): Checked<CollectionDeadlineInput> {
  const note = requiredLine(reason, 2000, 'lý do');
  if (!note.value) return { ok: false, problem: note.problem ?? 'Ghi lý do đổi hạn.' };
  const closesAt = value ? wallClockOf(value) : null;
  if (value && !closesAt) return { ok: false, problem: 'Chọn ngày giờ đóng thu hợp lệ.' };
  if (closesAt && eventEnd && closesAt > eventEnd.slice(0, 19)) {
    return { ok: false, problem: 'Hạn đóng thu phải bằng hoặc trước giờ kết thúc sự kiện.' };
  }
  return { ok: true, input: { reason: note.value, closesAt } };
}
