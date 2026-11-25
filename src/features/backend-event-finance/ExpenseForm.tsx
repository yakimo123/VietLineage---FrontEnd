import { useId, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { WorkspaceProblem } from '@/features/backend-workspace/WorkspaceStates';
import { moneyLabel } from '@/features/backend-donations/model';
import {
  checkExpenseDraft,
  MAX_MONEY,
  type Expense,
  type ExpenseDraft,
  type ExpenseInput,
  type ExpenseReport,
  type Plan,
} from './model';
import { financeProblem, needsReload, payMethodLabels } from './finance-text';
import { eventFinanceRepository as repository } from './repository';
import { oneLine } from './CashReceipt';

const draftOf = (expense: Expense | undefined, plan: Plan): ExpenseDraft =>
  expense
    ? {
        budgetItemId: expense.budgetItemId,
        description: expense.description,
        payee: expense.payee ?? '',
        method: expense.method,
        amount: String(expense.amount),
      }
    : {
        budgetItemId: plan.items.length === 1 ? plan.items[0]!.id : null,
        description: '',
        payee: '',
        method: null,
        amount: '',
      };

/**
 * An expense against one budget item: a new draft, or a draft or rejected one corrected. A draft
 * holds no money; the approval does. The server's totals (when read) only advise here: whether
 * the item or the chosen source can carry it is decided when the expense is approved.
 */
export function ExpenseForm({
  clanId,
  eventId,
  plan,
  expense,
  report,
  reloading,
  reload,
  onClose,
  onSaved,
}: {
  clanId: number;
  eventId: number;
  plan: Plan;
  /** The expense being corrected, as last read; none for a new one. */
  expense?: Expense;
  report?: ExpenseReport;
  reloading: boolean;
  reload: () => void;
  onClose: () => void;
  onSaved: (expenseId: number, input: ExpenseInput) => Promise<void>;
}) {
  const formId = useId();
  const [initial] = useState(() => draftOf(expense, plan));
  const [draft, setDraft] = useState(initial);
  const [tried, setTried] = useState(false);
  const [refusal, setRefusal] = useState<unknown>(null);
  const items = [...plan.items].sort((a, b) => a.position - b.position);
  const checked = checkExpenseDraft(
    draft,
    items.map((item) => item.id),
  );
  const problems = tried && !checked.ok ? checked.problems : {};
  const save = useMutation({
    // A new expense carries the plan's version; a correction carries the expense's own.
    mutationFn: (input: ExpenseInput) =>
      expense
        ? repository.updateExpense(clanId, eventId, expense.id, expense.version, input)
        : repository.createExpense(clanId, eventId, plan.version, input),
    // Pending until the expense has been read again, so nothing shows old data.
    onSuccess: async (result, input) => {
      guard.markClean();
      await onSaved(result.resourceId, input);
    },
    onError: (error) => {
      setRefusal(financeProblem(error, expense ? 'expense-update' : 'expense-create'));
      if (needsReload(error)) reload();
    },
  });
  const guard = useUnsavedChanges({
    dirty: JSON.stringify(draft) !== JSON.stringify(initial),
    pending: save.isPending,
    description: 'Khoản chi chưa được lưu. Rời trang sẽ bỏ các thông tin đã nhập.',
  });
  const busy = save.isPending;
  const set = <K extends keyof ExpenseDraft>(key: K, value: ExpenseDraft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));
  const field = (key: keyof ExpenseDraft) => ({
    id: `${formId}-${key}`,
    'aria-invalid': problems[key] ? true : undefined,
    'aria-describedby': problems[key] ? `${formId}-${key}-problem` : undefined,
  });
  const problem = (key: keyof ExpenseDraft) =>
    problems[key] ? (
      <span id={`${formId}-${key}-problem`} className="field-error">
        {problems[key]}
      </span>
    ) : null;
  const amount = /^\d{1,13}$/.test(draft.amount) ? Number(draft.amount) : null;
  const validAmount = amount !== null && amount >= 1 && amount <= MAX_MONEY ? amount : null;
  const budget = report?.budgetItems.find((row) => row.id === draft.budgetItemId);
  const source = draft.method ? report?.[draft.method === 'CASH' ? 'cash' : 'bank'] : undefined;
  const advice = [
    budget && validAmount !== null && validAmount > budget.remainingBudget
      ? `Số tiền vượt phần dự toán còn lại của hạng mục (${moneyLabel(Math.max(0, budget.remainingBudget))}): khoản chi sẽ không được duyệt nếu giữ nguyên.`
      : null,
    source && draft.method && validAmount !== null && validAmount > source.available
      ? `${payMethodLabels[draft.method]} của sự kiện hiện chỉ có thể chi ${moneyLabel(Math.max(0, source.available))}: cần thu thêm trước khi duyệt.`
      : null,
  ].filter(Boolean);
  return (
    <section className="finance-cash-form finance-expense-form" aria-labelledby={`${formId}-title`}>
      <h3 id={`${formId}-title`}>{expense ? 'Sửa khoản chi' : 'Ghi khoản chi'}</h3>
      <p className="finance-plan-note">
        {expense
          ? 'Lưu xong, khoản chi trở lại bản nháp; trình duyệt lại khi đã sửa. Bản nháp chưa giữ tiền.'
          : 'Ghi khoản cần chi theo một hạng mục dự toán. Khoản mới là bản nháp và chưa giữ tiền; tiền chỉ được giữ khi khoản chi được duyệt.'}
      </p>
      <form
        className="finance-cash-fields"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (busy || reloading) return;
          setTried(true);
          setRefusal(null);
          if (checked.ok) save.mutate(checked.input);
        }}
      >
        <label className="field" htmlFor={`${formId}-budgetItemId`}>
          Hạng mục dự toán *
          <select
            {...field('budgetItemId')}
            className="select"
            value={draft.budgetItemId ?? ''}
            disabled={busy}
            onChange={(event) =>
              set('budgetItemId', event.target.value ? Number(event.target.value) : null)
            }
          >
            <option value="">Chọn hạng mục</option>
            {items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} · dự toán {moneyLabel(item.plannedAmount)}
              </option>
            ))}
          </select>
          <small className="finance-cash-hint" aria-live="polite">
            {budget
              ? `Còn ${moneyLabel(budget.remainingBudget)} chưa dùng (đã chi ${moneyLabel(
                  budget.actualExpense,
                )}, đang giữ ${moneyLabel(budget.reservedExpense)}).`
              : ' '}
          </small>
          {problem('budgetItemId')}
        </label>
        <label className="field" htmlFor={`${formId}-amount`}>
          Số tiền (đồng) *
          <input
            {...field('amount')}
            className="input finance-number"
            inputMode="numeric"
            autoComplete="off"
            placeholder="Ví dụ: 150000"
            value={draft.amount}
            disabled={busy}
            onChange={(event) => set('amount', event.target.value.replace(/\D/g, '').slice(0, 13))}
          />
          <small className="finance-cash-hint" aria-live="polite">
            {validAmount !== null ? moneyLabel(validAmount) : ' '}
          </small>
          {problem('amount')}
        </label>
        <label className="field finance-cash-wide" htmlFor={`${formId}-description`}>
          Nội dung chi *
          <textarea
            {...field('description')}
            className="textarea"
            rows={2}
            maxLength={2000}
            placeholder="Ví dụ: Mua hương hoa và nến cho lễ giỗ."
            value={draft.description}
            disabled={busy}
            onKeyDown={(key) => {
              if (key.key === 'Enter') key.preventDefault();
            }}
            onChange={(event) => set('description', oneLine(event.target.value))}
          />
          {problem('description')}
        </label>
        <label className="field" htmlFor={`${formId}-payee`}>
          Người nhận tiền *
          <input
            {...field('payee')}
            className="input"
            maxLength={255}
            autoComplete="off"
            placeholder="Ví dụ: Cửa hàng hoa Bình Minh"
            value={draft.payee}
            disabled={busy}
            onChange={(event) => set('payee', oneLine(event.target.value))}
          />
          {problem('payee')}
        </label>
        <fieldset
          className="finance-environment"
          aria-describedby={
            problems.method
              ? `${formId}-method-hint ${formId}-method-problem`
              : `${formId}-method-hint`
          }
        >
          <legend>Hình thức chi *</legend>
          <div className="finance-environment-options">
            {(['CASH', 'BANK_TRANSFER'] as const).map((value) => (
              <label key={value}>
                <input
                  type="radio"
                  name={`${formId}-method`}
                  value={value}
                  checked={draft.method === value}
                  disabled={busy}
                  onChange={() => set('method', value)}
                />
                {payMethodLabels[value]}
              </label>
            ))}
          </div>
          <small id={`${formId}-method-hint`}>
            {source && draft.method
              ? `${payMethodLabels[draft.method]} có thể chi: ${moneyLabel(source.available)}.`
              : 'Tiền mặt và chuyển khoản được tính riêng: khoản chi tiền mặt chỉ dùng tiền mặt đã thu.'}
          </small>
          {problem('method')}
        </fieldset>
        {advice.length > 0 && (
          <div className="finance-cash-wide finance-expense-advice" role="status">
            {advice.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
        )}
        {refusal ? (
          <div className="finance-cash-wide">
            <WorkspaceProblem error={refusal} scope="khoản chi" compact />
          </div>
        ) : null}
        <div className="inline-actions finance-cash-wide">
          <button type="submit" className="button button-primary" disabled={busy || reloading}>
            {busy ? 'Đang lưu…' : expense ? 'Lưu thay đổi' : 'Lưu bản nháp'}
          </button>
          <button
            type="button"
            className="button button-secondary"
            disabled={busy}
            onClick={() => guard.confirmDiscard(onClose)}
          >
            Hủy
          </button>
        </div>
      </form>
    </section>
  );
}
