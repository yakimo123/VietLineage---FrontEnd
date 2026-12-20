import { useState } from 'react';
import { ArrowRight, Plus, ReceiptText } from 'lucide-react';
import { Badge, SavedMark } from '@/shared/ui';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { moneyLabel } from '@/features/backend-donations/model';
import type { ServerEvent } from '@/features/backend-events/model';
import type { Expense, Plan, PlanState } from './model';
import { expenseStateLabels, payMethodLabels, planStateLabels, refusalTitle } from './finance-text';
import { useEventPlan, useExpenseReport, useExpenses, useReloadFinance } from './queries';
import { budgetTone } from './budget-status';
import { ExpenseForm } from './ExpenseForm';
import { ExpenseDetail, expenseTone, itemNameOf, shortOf } from './ExpenseDetail';
import { DayAndTime } from './CashTab';
import './finance.css';

/** Expenses are written once collection opens; a closed plan still takes them, a settled one keeps them. */
const spending: PlanState[] = ['FUNDRAISING', 'CLOSED', 'SETTLED'];

function sourceClass(available: number) {
  const tone = budgetTone(available);
  return `finance-expense-source${tone ? ` is-${tone}` : ''}`;
}

/**
 * “Khoản chi” of one event (BE 858aeb0, tài liệu 15 mục 6): the owner writes each expense
 * against a budget item, submits and approves it (the money is held), records the payment with
 * evidence (only then it is spent), sends it back, cancels it, or records money returned.
 * Members see approved and paid expenses only, without the owner's private details.
 */
export function ExpenseTab({
  clanId,
  event,
  isOwner,
  onOpenPlan,
}: {
  clanId: number;
  event: ServerEvent;
  isOwner: boolean | undefined;
  onOpenPlan: () => void;
}) {
  const owner = isOwner === true;
  const plan = useEventPlan(clanId, event.id, isOwner !== undefined);
  const open = plan.data ? spending.includes(plan.data.state) : false;
  const expenses = useExpenses(clanId, event.id, isOwner !== undefined && open);
  const report = useExpenseReport(clanId, event.id, owner && open);
  const reload = useReloadFinance(clanId, event.id);
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [saved, setSaved] = useState('');
  const [refusal, setRefusal] = useState<unknown>(null);
  if (isOwner === undefined || plan.isPending)
    return <WorkspaceSkeleton rows={3} label="Đang tải khoản chi…" />;
  if (plan.isError)
    return (
      <WorkspaceProblem
        error={plan.error}
        scope="kế hoạch của sự kiện"
        retry={() => void plan.refetch()}
      />
    );
  const current = plan.data;
  if (!current || !open)
    return <NotSpending owner={owner} plan={current} onOpenPlan={onOpenPlan} />;
  const canCreate = owner && (current.state === 'FUNDRAISING' || current.state === 'CLOSED');
  const byId = new Map<number, Expense>();
  for (const page of expenses.data?.pages ?? [])
    for (const expense of page.content) byId.set(expense.id, expense);
  const rows = [...byId.values()];
  const clear = () => {
    setSaved('');
    setRefusal(null);
  };
  const totals = report.data;
  return (
    <section
      className="card event-detail-section finance-plan finance-expense"
      aria-label="Khoản chi"
    >
      <div className="finance-plan-head">
        <div className="finance-plan-title">
          <h2>
            <ReceiptText size={23} aria-hidden="true" />
            Khoản chi
          </h2>
          <div className="finance-plan-badges">
            <Badge tone={current.state === 'FUNDRAISING' ? 'green' : 'neutral'}>
              {event.status === 'CANCELLED' && current.state === 'FUNDRAISING'
                ? 'Sự kiện đã hủy'
                : planStateLabels[current.state]}
            </Badge>
          </div>
        </div>
        {canCreate && !creating && selected === null && (
          <div className="inline-actions">
            <button
              type="button"
              className="button button-primary"
              onClick={() => {
                clear();
                setCreating(true);
              }}
            >
              <Plus size={16} aria-hidden="true" />
              Ghi khoản chi
            </button>
          </div>
        )}
      </div>
      <p className="finance-plan-purpose">
        {owner
          ? 'Ghi từng khoản chi theo hạng mục dự toán: bản nháp → chờ duyệt → đã duyệt (tiền được giữ lại) → đã chi (kèm minh chứng, lúc này mới tính là đã chi). Đây là sổ ghi nhận, không phải lệnh chuyển tiền.'
          : 'Các khoản chi chủ dòng họ đã duyệt hoặc đã chi cho sự kiện, theo từng hạng mục dự toán.'}
      </p>
      {owner && (
        <>
          <dl className="finance-facts">
            <div>
              <dt>Đã chi</dt>
              <dd>
                {totals ? moneyLabel(totals.totalSpent) : '—'}
                {totals && totals.totalReturned > 0 && (
                  <small className="finance-expense-sub">
                    đã thu hồi {moneyLabel(totals.totalReturned)}
                  </small>
                )}
              </dd>
            </div>
            <div>
              <dt>Đang giữ cho khoản đã duyệt</dt>
              <dd>
                {totals
                  ? moneyLabel(totals.cash.expenseReserved + totals.bank.expenseReserved)
                  : '—'}
              </dd>
            </div>
            <div>
              <dt>Có thể chi</dt>
              <dd>
                {totals ? (
                  <>
                    <span className={sourceClass(totals.cash.available)}>
                      Tiền mặt {moneyLabel(totals.cash.available)}
                    </span>
                    <span className={sourceClass(totals.bank.available)}>
                      Chuyển khoản {moneyLabel(totals.bank.available)}
                    </span>
                  </>
                ) : (
                  '—'
                )}
              </dd>
            </div>
          </dl>
          {report.isError && (
            <WorkspaceProblem
              error={report.error}
              scope="số liệu chi tiêu"
              compact
              retry={() => void report.refetch()}
            />
          )}
        </>
      )}
      {saved && (
        <p className="notice" role="status">
          <SavedMark size={18} /> {saved}
        </p>
      )}
      {refusal ? (
        <WorkspaceProblem error={refusal} scope="khoản chi" compact title={refusalTitle(refusal)} />
      ) : null}
      {creating ? (
        <ExpenseForm
          clanId={clanId}
          eventId={event.id}
          plan={current}
          report={totals}
          reloading={plan.isFetching}
          reload={() => void reload()}
          onClose={() => setCreating(false)}
          onSaved={async (expenseId, input) => {
            await reload();
            setCreating(false);
            setSelected(expenseId);
            setSaved(
              `Đã lưu bản nháp khoản chi “${shortOf(input.description)}”: chưa giữ tiền; trình duyệt khi đã sẵn sàng.`,
            );
          }}
        />
      ) : selected !== null ? (
        <ExpenseDetail
          clanId={clanId}
          eventId={event.id}
          plan={current}
          expenseId={selected}
          owner={owner}
          report={totals}
          onBack={() => {
            clear();
            setSelected(null);
            // Expenses may have been written elsewhere meanwhile: the list is read again.
            void expenses.refetch();
          }}
          onDone={(message) => {
            setRefusal(null);
            setSaved(message);
          }}
          onRefused={(problem) => {
            setSaved('');
            setRefusal(problem);
          }}
        />
      ) : (
        <ExpenseList
          owner={owner}
          plan={current}
          rows={rows}
          query={expenses}
          onOpen={(expenseId) => {
            clear();
            setSelected(expenseId);
          }}
        />
      )}
      {owner && current.state === 'CLOSED' && (
        <p className="finance-plan-note">
          Kế hoạch đã đóng thu: vẫn ghi, duyệt và ghi nhận khoản chi được cho đến khi quyết toán.
        </p>
      )}
      {current.state === 'SETTLED' && (
        <p className="finance-plan-note">
          Kế hoạch đã quyết toán; các khoản chi được giữ để tra cứu.
        </p>
      )}
    </section>
  );
}

function NotSpending({
  owner,
  plan,
  onOpenPlan,
}: {
  owner: boolean;
  plan: Plan | null;
  onOpenPlan: () => void;
}) {
  return (
    <section
      className="card event-detail-section finance-plan finance-expense"
      aria-label="Khoản chi"
    >
      <h2>
        <ReceiptText size={23} aria-hidden="true" />
        Khoản chi
      </h2>
      <div className="finance-empty">
        <strong>Chưa mở thu</strong>
        <p>
          {!owner
            ? 'Khi dòng họ mở thu cho sự kiện, các khoản chi đã duyệt và đã chi sẽ hiện ở đây.'
            : !plan
              ? 'Sự kiện chưa có kế hoạch. Lập và duyệt dự toán, rồi mở thu ở tab “Kế hoạch & dự toán”; sau đó ghi khoản chi theo từng hạng mục ở đây.'
              : plan.state === 'DRAFT'
                ? 'Dự toán còn là bản nháp. Duyệt dự toán và mở thu ở tab “Kế hoạch & dự toán” trước khi ghi khoản chi.'
                : 'Dự toán đã duyệt nhưng chưa mở thu. Mở thu ở tab “Kế hoạch & dự toán” (sự kiện cần được công bố) trước khi ghi khoản chi.'}
        </p>
        {owner && (
          <button type="button" className="button button-secondary" onClick={onOpenPlan}>
            Đến Kế hoạch &amp; dự toán
            <ArrowRight size={16} aria-hidden="true" />
          </button>
        )}
      </div>
    </section>
  );
}

function ExpenseList({
  owner,
  plan,
  rows,
  query,
  onOpen,
}: {
  owner: boolean;
  plan: Plan;
  rows: Expense[];
  query: ReturnType<typeof useExpenses>;
  onOpen: (expenseId: number) => void;
}) {
  if (query.isPending) return <WorkspaceSkeleton rows={3} label="Đang tải khoản chi…" />;
  if (query.isError)
    return (
      <WorkspaceProblem
        error={query.error}
        scope="danh sách khoản chi"
        retry={() => void query.refetch()}
      />
    );
  if (!rows.length)
    return (
      <div className="finance-empty">
        <strong>{owner ? 'Chưa có khoản chi nào' : 'Chưa có khoản chi nào được duyệt'}</strong>
        <p>
          {owner
            ? 'Ghi khoản chi theo từng hạng mục dự toán; mỗi khoản được duyệt rồi mới ghi nhận đã chi kèm minh chứng.'
            : 'Khi chủ dòng họ duyệt hoặc ghi nhận khoản chi, khoản chi sẽ hiện ở đây cùng số tiền và hạng mục.'}
        </p>
      </div>
    );
  return (
    <>
      <div className="table-wrap">
        <table className="data-table finance-table finance-cash-table finance-expense-table">
          <caption className="sr-only">Khoản chi của sự kiện</caption>
          <thead>
            <tr>
              <th scope="col">Khoản chi</th>
              {owner && <th scope="col">Người nhận tiền</th>}
              <th scope="col">Hình thức</th>
              <th scope="col">Ngày chi</th>
              <th scope="col" className="is-number">
                Số tiền
              </th>
              <th scope="col">Trạng thái</th>
              <th scope="col">
                <span className="sr-only">Chi tiết</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((expense) => (
              <tr key={expense.id}>
                <th scope="row">
                  <span className="finance-item-title">{expense.description}</span>
                  <small>{itemNameOf(plan, expense.budgetItemId)}</small>
                </th>
                {owner && <td className="finance-expense-payee">{expense.payee || '—'}</td>}
                <td className="finance-expense-method">{payMethodLabels[expense.method]}</td>
                <td className="finance-cash-date">
                  {expense.paidAt ? <DayAndTime value={expense.paidAt} /> : '—'}
                </td>
                <td className="is-number">
                  {moneyLabel(expense.amount)}
                  {expense.returnedAmount > 0 && (
                    <small className="finance-cash-refunded">
                      đã thu hồi {moneyLabel(expense.returnedAmount)}
                    </small>
                  )}
                </td>
                <td>
                  <Badge tone={expenseTone[expense.state]}>
                    {expenseStateLabels[expense.state]}
                  </Badge>
                </td>
                <td>
                  <button
                    type="button"
                    className="button button-secondary finance-cash-open"
                    aria-label={`Xem khoản chi ${shortOf(expense.description)}`}
                    onClick={() => onOpen(expense.id)}
                  >
                    Xem
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {query.hasNextPage && (
        <button
          type="button"
          className="button button-secondary finance-cash-more"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          {query.isFetchingNextPage ? 'Đang tải…' : 'Xem thêm khoản chi'}
        </button>
      )}
    </>
  );
}
