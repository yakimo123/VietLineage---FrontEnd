import { useId, useState } from 'react';
import { DateTimeField } from '@/features/backend-common/DateTimeField';
import { useMutation } from '@tanstack/react-query';
import { ApiError } from '@/shared/api/client';
import { MoneyInput } from '@/shared/ui/MoneyInput';
import { WorkspaceProblem } from '@/features/backend-workspace/WorkspaceStates';
import { formatServerDateTime } from '@/features/backend-clan/model';
import { moneyLabel } from '@/features/backend-donations/model';
import { vietnamWallClock, type ServerEvent } from '@/features/backend-events/model';
import { financeProblem, needsReload } from './finance-text';
import { MAX_ITEMS, newItem, type ItemDraft, type Plan, type Report } from './model';
import {
  budgetRows,
  checkBudgetRevision,
  checkCollectionDeadline,
  rebaseBudgetRows,
  type BudgetRevisionInput,
  type CollectionDeadlineInput,
} from './plan-adjustments';
import { eventFinanceRepository as repository } from './repository';

type SaveInput = { version: number } & (
  | { kind: 'budget'; input: BudgetRevisionInput }
  | { kind: 'deadline'; input: CollectionDeadlineInput }
);

export function PlanAdjustments({
  clanId,
  event,
  plan,
  report,
  editable,
  showBudget = true,
  reload,
  onSaved,
}: {
  clanId: number;
  event: ServerEvent;
  plan: Plan;
  report?: Report;
  editable: boolean;
  showBudget?: boolean;
  reload: () => Promise<void>;
  onSaved: (message: string) => void;
}) {
  const formId = useId();
  const [mode, setMode] = useState<'budget' | 'deadline' | null>(null);
  const [base, setBase] = useState(plan);
  const [rows, setRows] = useState(() => budgetRows(plan.items));
  const [additions, setAdditions] = useState<ItemDraft[]>([]);
  const [deadline, setDeadline] = useState('');
  const [deadlineIncomplete, setDeadlineIncomplete] = useState(false);
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState('');
  const effective = plan.effectiveCollectionClosesAt;
  const reached = Boolean(effective && effective.slice(0, 19) <= vietnamWallClock(new Date()));
  const canBudget =
    showBudget && editable && ['APPROVED', 'FUNDRAISING', 'CLOSED'].includes(plan.state);
  const canDeadline =
    editable &&
    ['DRAFT', 'APPROVED', 'FUNDRAISING'].includes(plan.state) &&
    !(plan.state === 'FUNDRAISING' && reached);
  const save = useMutation({
    mutationFn: (data: SaveInput) =>
      data.kind === 'budget'
        ? repository.reviseBudget(clanId, event.id, data.version, data.input)
        : repository.collectionDeadline(clanId, event.id, data.version, data.input),
    onSuccess: async (_, data) => {
      await reload();
      setMode(null);
      onSaved(data.kind === 'budget' ? 'Đã lưu phiên bản dự toán mới.' : 'Đã lưu hạn đóng thu.');
    },
    onError: async (error) => {
      if (needsReload(error)) await reload();
    },
  });
  const open = (kind: 'budget' | 'deadline') => {
    setDeadlineIncomplete(false);
    save.reset();
    setMode(kind);
    setBase(plan);
    setRows(budgetRows(plan.items));
    setAdditions([]);
    setDeadline(plan.collectionClosesAt?.slice(0, 19) ?? '');
    setReason('');
    setProblem('');
  };
  const stale = base.version !== plan.version;
  const allowed = mode === 'budget' ? canBudget : canDeadline;
  const error = save.error;
  let refusal = financeProblem(error, 'update');
  if (error instanceof ApiError && error.errorCode === 'EVENT_FINANCE_BUDGET_EXCEEDED') {
    refusal = new ApiError(
      'Dự toán mới thấp hơn mức đã chi và phần đã duyệt của một hạng mục.',
      error.status,
      error.errorCode,
    );
  }
  return (
    <div className="finance-cash-form finance-plan-adjustments">
      <p>
        <strong>Hạn đóng thu</strong>{' '}
        {plan.collectionClosedAt
          ? `${plan.collectionCloseMode === 'AUTO' ? 'Đã tự đóng' : 'Đã đóng'} lúc ${formatServerDateTime(plan.collectionClosedAt, 'vietnam')}`
          : ['CLOSED', 'SETTLED'].includes(plan.state)
            ? 'Đã đóng thu'
            : effective
              ? formatServerDateTime(effective, 'vietnam')
              : 'Chưa đặt, đóng thu thủ công'}
      </p>
      {plan.state === 'FUNDRAISING' && reached && (
        <p role="status">Đã đến hạn. Sự kiện ngừng nhận đóng góp mới.</p>
      )}
      {mode === null ? (
        <div className="inline-actions">
          {canBudget && (
            <button
              type="button"
              className="button button-secondary"
              onClick={() => open('budget')}
            >
              Điều chỉnh dự toán
            </button>
          )}
          {canDeadline && (
            <button
              type="button"
              className="button button-secondary"
              onClick={() => open('deadline')}
            >
              {showBudget ? 'Đặt hạn đóng thu' : 'Hẹn giờ đóng thu'}
            </button>
          )}
        </div>
      ) : (
        <form
          className="finance-cash-fields"
          onSubmit={(submit) => {
            submit.preventDefault();
            if (save.isPending || stale || !allowed) return;
            const data =
              mode === 'budget'
                ? checkBudgetRevision(
                    rows,
                    base.items,
                    reason,
                    report?.budgetItems ?? [],
                    additions,
                  )
                : checkCollectionDeadline(deadline, event.endTime, reason);
            if (mode === 'deadline' && deadlineIncomplete) {
              setProblem('Nhập đủ ngày giờ đóng thu hoặc xóa trắng để dùng giờ kết thúc sự kiện.');
              return;
            }
            if (!data.ok) {
              setProblem(data.problem);
              return;
            }
            setProblem('');
            if ('items' in data.input)
              save.mutate({ kind: 'budget', version: base.version, input: data.input });
            else save.mutate({ kind: 'deadline', version: base.version, input: data.input });
          }}
        >
          {mode === 'budget' ? (
            <>
              <p>
                Phiên bản {base.budgetRevision} · Tổng hiện tại {moneyLabel(base.budgetTotal)}. Đợt
                đóng góp đã mở giữ mục tiêu đã công bố.
              </p>
              <div className="table-wrap">
                <table className="data-table finance-table">
                  <caption className="sr-only">Điều chỉnh dự toán</caption>
                  <thead>
                    <tr>
                      <th>Hạng mục</th>
                      <th>Số lượng</th>
                      <th>Đơn giá</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => {
                      const name = base.items.find((item) => item.id === row.id)?.name ?? '';
                      const set = (field: 'quantity' | 'unitCost', value: string) =>
                        setRows((list) =>
                          list.map((item) =>
                            item.id === row.id ? { ...item, [field]: value } : item,
                          ),
                        );
                      return (
                        <tr key={row.id}>
                          <th scope="row">{name}</th>
                          <td>
                            <MoneyInput
                              value={row.quantity}
                              label={`Số lượng: ${name}`}
                              noun="Số lượng"
                              maxDigits={7}
                              suffix={null}
                              disabled={save.isPending}
                              onChange={(value) => set('quantity', value)}
                            />
                          </td>
                          <td>
                            <MoneyInput
                              value={row.unitCost}
                              label={`Đơn giá: ${name}`}
                              maxDigits={12}
                              allowZero
                              disabled={save.isPending}
                              onChange={(value) => set('unitCost', value)}
                            />
                          </td>
                        </tr>
                      );
                    })}
                    {additions.map((row, index) => {
                      const label = `hạng mục mới ${index + 1}`;
                      const set = (field: 'name' | 'quantity' | 'unitCost', value: string) =>
                        setAdditions((items) =>
                          items.map((item) =>
                            item.key === row.key ? { ...item, [field]: value } : item,
                          ),
                        );
                      return (
                        <tr key={row.key}>
                          <td>
                            <input
                              className="input"
                              aria-label={`Tên ${label}`}
                              placeholder="Tên hạng mục mới"
                              maxLength={255}
                              value={row.name}
                              disabled={save.isPending}
                              onChange={(event) => set('name', event.target.value)}
                            />
                            <button
                              type="button"
                              className="text-link"
                              aria-label={`Bỏ ${label}`}
                              disabled={save.isPending}
                              onClick={() =>
                                setAdditions((items) =>
                                  items.filter((item) => item.key !== row.key),
                                )
                              }
                            >
                              Bỏ dòng mới
                            </button>
                          </td>
                          <td>
                            <MoneyInput
                              value={row.quantity}
                              label={`Số lượng ${label}`}
                              noun="Số lượng"
                              maxDigits={7}
                              suffix={null}
                              disabled={save.isPending}
                              onChange={(value) => set('quantity', value)}
                            />
                          </td>
                          <td>
                            <MoneyInput
                              value={row.unitCost}
                              label={`Đơn giá ${label}`}
                              maxDigits={12}
                              allowZero
                              disabled={save.isPending}
                              onChange={(value) => set('unitCost', value)}
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="inline-actions">
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={save.isPending || rows.length + additions.length >= MAX_ITEMS}
                  onClick={() => {
                    const row = newItem();
                    setAdditions((items) => [...items, row]);
                  }}
                >
                  Thêm hạng mục
                </button>
              </div>
            </>
          ) : (
            <div className="field">
              <DateTimeField
                label="Ngày giờ đóng thu (giờ Việt Nam)"
                exactTime
                value={deadline}
                disabled={save.isPending}
                onChange={setDeadline}
                onIncomplete={setDeadlineIncomplete}
              />
              <small>
                Để trống để dùng giờ kết thúc sự kiện. Nếu hạn đã qua, hệ thống sẽ ngừng nhận đóng
                góp mới khi lưu.
              </small>
            </div>
          )}
          <label className="field" htmlFor={formId}>
            Lý do
            <input
              id={formId}
              className="input"
              maxLength={2000}
              value={reason}
              disabled={save.isPending}
              onChange={(change) => setReason(change.target.value)}
            />
          </label>
          {problem && (
            <p className="field-error" role="alert">
              {problem}
            </p>
          )}
          {error && <WorkspaceProblem error={refusal} scope="lưu kế hoạch" compact />}
          {stale && (
            <p role="status">
              Kế hoạch đã thay đổi. Đọc bản mới và kiểm tra lại nội dung trước khi lưu.
            </p>
          )}
          {!allowed && <p role="status">Trạng thái hiện tại không cho phép thao tác này.</p>}
          <div className="inline-actions">
            <button
              type="submit"
              className="button button-primary"
              disabled={save.isPending || stale || !allowed}
            >
              {mode === 'budget' ? 'Lưu phiên bản mới' : 'Lưu hạn đóng thu'}
            </button>
            {stale && allowed && (
              <button
                type="button"
                className="button button-secondary"
                disabled={save.isPending}
                onClick={() => {
                  save.reset();
                  const merged = rebaseBudgetRows(rows, base.items, plan.items);
                  setBase(plan);
                  setRows(merged.rows);
                  setProblem(
                    mode === 'budget' && merged.conflicts.length
                      ? 'Có hạng mục vừa được sửa ở nơi khác. Hãy kiểm tra số lượng và đơn giá bạn muốn giữ.'
                      : '',
                  );
                }}
              >
                Đọc phiên bản mới
              </button>
            )}
            <button
              type="button"
              className="button button-secondary"
              disabled={save.isPending}
              onClick={() => setMode(null)}
            >
              Hủy
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
