import { useId } from 'react';
import { ArrowRight, ChartColumn } from 'lucide-react';
import { Badge } from '@/shared/ui';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { formatServerDateTime } from '@/features/backend-clan/model';
import { moneyLabel } from '@/features/backend-donations/model';
import type { ServerEvent } from '@/features/backend-events/model';
import type { Plan, PlanState, Report, SourceTotals } from './model';
import { planStateLabels, workStateLabels } from './finance-text';
import { useEventPlan, useFinanceReport } from './queries';
import { budgetTone } from './budget-status';
import { BudgetCoverageBanner } from './BudgetCoverageBanner';
import { SettlementPanel, type FinanceTab } from './SettlementPanel';
import { FinanceBooks } from './FinanceBooks';
import './finance.css';

const stateTone: Record<PlanState, 'green' | 'neutral'> = {
  DRAFT: 'neutral',
  APPROVED: 'green',
  FUNDRAISING: 'green',
  CLOSED: 'neutral',
  SETTLED: 'green',
};

type Line = {
  label: string;
  of: (totals: SourceTotals) => number;
  /** Shown only when it holds money somewhere (refund holds and moves between campaigns). */
  optional?: boolean;
  strong?: boolean;
};
const lines: Line[] = [
  { label: 'Đã thu', of: (totals) => totals.received },
  { label: 'Đã hoàn lại người đóng góp', of: (totals) => totals.refunded },
  { label: 'Đã chi', of: (totals) => totals.spent },
  { label: 'Đã thu hồi từ khoản chi', of: (totals) => totals.returned },
  {
    label: 'Chuyển sang đợt quyên góp khác',
    of: (totals) => totals.allocationOut,
    optional: true,
  },
  { label: 'Nhận từ đợt quyên góp khác', of: (totals) => totals.allocationIn, optional: true },
  { label: 'Còn lại', of: (totals) => totals.balance, strong: true },
  { label: 'Đang giữ để hoàn tiền', of: (totals) => totals.refundReserved, optional: true },
  { label: 'Đang giữ cho khoản chi đã duyệt', of: (totals) => totals.expenseReserved },
  { label: 'Có thể chi', of: (totals) => totals.available, strong: true },
];

/**
 * “Báo cáo” of one event (BE 858aeb0, tài liệu 15 mục 8–9): the server's own figures, what came
 * in, what was spent and what is left, bank and cash apart, and the budget against spending.
 * Members read this summary only; the owner also closes collection, settles, and reads the books.
 */
export function ReportTab({
  clanId,
  event,
  isOwner,
  onOpenTab,
}: {
  clanId: number;
  event: ServerEvent;
  isOwner: boolean | undefined;
  onOpenTab: (tab: FinanceTab) => void;
}) {
  const owner = isOwner === true;
  const headingId = useId();
  const plan = useEventPlan(clanId, event.id, isOwner !== undefined);
  const current = plan.data;
  // A draft has nothing to count yet, and members cannot read it at all.
  const counted = !!current && current.state !== 'DRAFT';
  const report = useFinanceReport(clanId, event.id, counted);
  if (isOwner === undefined || plan.isPending)
    return <WorkspaceSkeleton rows={3} label="Đang tải báo cáo…" />;
  if (plan.isError)
    return (
      <WorkspaceProblem
        error={plan.error}
        scope="kế hoạch của sự kiện"
        retry={() => void plan.refetch()}
      />
    );
  if (!current || !counted)
    return <NoReport owner={owner} plan={current} onOpenPlan={() => onOpenTab('plan')} />;
  if (report.isPending) return <WorkspaceSkeleton rows={4} label="Đang tải báo cáo…" />;
  if (report.isError)
    return (
      <WorkspaceProblem
        error={report.error}
        scope="báo cáo thu chi"
        retry={() => void report.refetch()}
      />
    );
  const data = report.data;
  const held = data.bank.refundReserved + data.cash.refundReserved + expenseHeld(data);
  const settled = current.state === 'SETTLED';
  const countedAt = formatServerDateTime(data.reportedAt, 'vietnam');
  const leftTone = budgetTone(data.balance);
  return (
    <section
      className="card event-detail-section finance-plan finance-report"
      aria-labelledby={headingId}
    >
      <div className="finance-plan-head">
        <div className="finance-plan-title">
          <h2 id={headingId}>
            <ChartColumn size={23} aria-hidden="true" />
            Báo cáo thu chi
          </h2>
          <div className="finance-plan-badges">
            <Badge tone={stateTone[current.state]}>
              {event.status === 'CANCELLED' && current.state === 'FUNDRAISING'
                ? 'Sự kiện đã hủy'
                : planStateLabels[current.state]}
            </Badge>
            <Badge tone="neutral">Tiền mặt &amp; Chuyển khoản</Badge>
          </div>
        </div>
      </div>
      {current.approvedById != null && current.createdById === current.approvedById && (
        <p className="notice">Người lập dự toán cũng là người phê duyệt dự toán này.</p>
      )}
      <p className="finance-plan-purpose">
        Đã thu bao nhiêu, đã chi bao nhiêu và còn lại bao nhiêu cho “{data.eventName}”, theo các
        khoản đã xác nhận. Phiếu chờ xác nhận chưa được cộng; khoản chi đã duyệt chỉ giữ tiền, ghi
        nhận đã chi mới tính là đã chi.
      </p>
      <dl className="finance-facts finance-report-headline">
        <div>
          <dt>Đã thu</dt>
          <dd>
            {moneyLabel(data.totalReceived)}
            <small className="finance-expense-sub">
              Chuyển khoản {moneyLabel(data.bank.received)}
            </small>
            <small className="finance-expense-sub">Tiền mặt {moneyLabel(data.cash.received)}</small>
            {data.totalRefunded > 0 && (
              <small className="finance-expense-sub">
                đã hoàn lại người đóng góp {moneyLabel(data.totalRefunded)}
              </small>
            )}
          </dd>
        </div>
        <div>
          <dt>Đã chi</dt>
          <dd>
            {moneyLabel(data.totalSpent)}
            {data.totalReturned > 0 && (
              <small className="finance-expense-sub">
                đã thu hồi {moneyLabel(data.totalReturned)}
              </small>
            )}
          </dd>
        </div>
        <div className={leftTone ? `finance-fact-status is-${leftTone}` : undefined}>
          <dt>Còn lại</dt>
          <dd>
            {moneyLabel(data.balance)}
            {held > 0 && (
              <small className="finance-expense-sub">
                đang giữ {moneyLabel(held)}, có thể chi {moneyLabel(data.available)}
              </small>
            )}
          </dd>
        </div>
      </dl>
      <BudgetCoverageBanner report={data} />
      <p className="finance-plan-note">
        {settled
          ? `Số liệu đã chốt khi quyết toán${countedAt ? ` lúc ${countedAt}` : ''}.`
          : `Số liệu tính lúc ${countedAt ?? 'vừa xong'}.`}{' '}
        Đây là sổ ghi nhận thu chi của sự kiện, không phải số dư tài khoản ngân hàng.
      </p>
      <SourceTable data={data} />
      <BudgetTable data={data} />
      {owner ? (
        <>
          <SettlementPanel
            clanId={clanId}
            event={event}
            plan={current}
            report={data}
            onOpenTab={onOpenTab}
          />
          <FinanceBooks clanId={clanId} eventId={event.id} />
        </>
      ) : (
        <p className="finance-plan-note">
          Danh sách người đóng góp, sổ thu chi kèm minh chứng và lịch sử thao tác chỉ chủ dòng họ
          xem được.
        </p>
      )}
    </section>
  );
}

const expenseHeld = (data: Report) => data.bank.expenseReserved + data.cash.expenseReserved;

function SourceTable({ data }: { data: Report }) {
  const rows = lines.filter((line) => !line.optional || line.of(data.bank) + line.of(data.cash));
  const moved = [data.bank, data.cash].some((totals) => totals.allocationIn + totals.allocationOut);
  return (
    <div className="finance-report-part">
      <h3>Thu chi theo nguồn tiền</h3>
      <div className="table-wrap">
        <table className="data-table finance-table finance-report-table">
          <caption className="sr-only">Thu chi theo nguồn tiền</caption>
          <thead>
            <tr>
              <th scope="col">Khoản</th>
              <th scope="col" className="is-number">
                Chuyển khoản
              </th>
              <th scope="col" className="is-number">
                Tiền mặt
              </th>
              <th scope="col" className="is-number">
                Tổng
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((line) => {
              const bankValue = line.of(data.bank);
              const cashValue = line.of(data.cash);
              const totalValue = bankValue + cashValue;
              const toneClass = (value: number) => {
                const tone = line.strong ? budgetTone(value) : null;
                if (!tone) return '';
                return tone === 'shortfall' ? ' finance-report-over' : ' finance-report-ok';
              };
              return (
                <tr key={line.label} className={line.strong ? 'is-total' : undefined}>
                  <th scope="row">{line.label}</th>
                  <td className={`is-number${toneClass(bankValue)}`}>{moneyLabel(bankValue)}</td>
                  <td className={`is-number${toneClass(cashValue)}`}>{moneyLabel(cashValue)}</td>
                  <td className={`is-number${toneClass(totalValue)}`}>
                    {line.strong ? (
                      <strong>{moneyLabel(totalValue)}</strong>
                    ) : (
                      moneyLabel(totalValue)
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="finance-plan-note">
        Còn lại = đã thu − đã hoàn lại − đã chi + đã thu hồi
        {moved && ' ± tiền chuyển giữa các đợt quyên góp'}. Tiền mặt và chuyển khoản tính riêng:
        khoản chi bằng tiền mặt chỉ dùng tiền mặt.
      </p>
    </div>
  );
}

function BudgetTable({ data }: { data: Report }) {
  const sum = (pick: (row: Report['budgetItems'][number]) => number) =>
    data.budgetItems.reduce((total, row) => total + pick(row), 0);
  const totalRemaining = sum((row) => row.remainingBudget);
  return (
    <div className="finance-report-part">
      <h3>Dự toán và thực chi theo hạng mục</h3>
      <div className="table-wrap">
        <table className="data-table finance-table finance-report-table">
          <caption className="sr-only">Dự toán và thực chi theo hạng mục</caption>
          <thead>
            <tr>
              <th scope="col">Hạng mục</th>
              <th scope="col">Tiến độ</th>
              <th scope="col" className="is-number">
                Dự toán
              </th>
              <th scope="col" className="is-number">
                Đã chi
              </th>
              <th scope="col" className="is-number">
                Đang giữ
              </th>
              <th scope="col" className="is-number">
                Còn lại
              </th>
            </tr>
          </thead>
          <tbody>
            {data.budgetItems.map((row) => (
              <tr key={row.id}>
                <th scope="row">
                  <span className="finance-item-title">{row.name}</span>
                </th>
                <td>
                  <span className={`finance-work finance-work--${row.workState}`}>
                    {workStateLabels[row.workState]}
                  </span>
                </td>
                <td className="is-number">{moneyLabel(row.plannedAmount)}</td>
                <td className="is-number">{moneyLabel(row.actualExpense)}</td>
                <td className="is-number">{moneyLabel(row.reservedExpense)}</td>
                <td
                  className={`is-number ${row.remainingBudget < 0 ? 'finance-report-over' : 'finance-report-ok'}`}
                >
                  {row.remainingBudget < 0
                    ? `vượt ${moneyLabel(-row.remainingBudget)}`
                    : moneyLabel(row.remainingBudget)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" colSpan={2}>
                Tổng
              </th>
              <td className="is-number">{moneyLabel(data.budgetTotal)}</td>
              <td className="is-number">{moneyLabel(sum((row) => row.actualExpense))}</td>
              <td className="is-number">{moneyLabel(sum((row) => row.reservedExpense))}</td>
              <td
                className={`is-number ${totalRemaining < 0 ? 'finance-report-over' : 'finance-report-ok'}`}
              >
                {totalRemaining < 0
                  ? `vượt ${moneyLabel(-totalRemaining)}`
                  : moneyLabel(totalRemaining)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="finance-plan-note">
        Đã chi là số đã chi trừ phần thu hồi; đang giữ là khoản đã duyệt chưa chi; còn lại là phần
        dự toán chưa dùng (xanh là trong dự toán, đỏ là vượt dự toán).
      </p>
    </div>
  );
}

function NoReport({
  owner,
  plan,
  onOpenPlan,
}: {
  owner: boolean;
  plan: Plan | null | undefined;
  onOpenPlan: () => void;
}) {
  return (
    <section
      className="card event-detail-section finance-plan finance-report"
      aria-label="Báo cáo thu chi"
    >
      <h2>
        <ChartColumn size={23} aria-hidden="true" />
        Báo cáo thu chi
      </h2>
      <div className="finance-empty">
        <strong>{plan ? 'Chưa có số liệu' : 'Chưa có kế hoạch'}</strong>
        <p>
          {!owner
            ? 'Báo cáo thu chi của sự kiện sẽ hiện ở đây sau khi chủ dòng họ duyệt dự toán.'
            : plan
              ? 'Dự toán còn là bản nháp. Duyệt dự toán và mở thu ở tab “Kế hoạch & dự toán”; báo cáo thu chi có số liệu từ lúc đó.'
              : 'Sự kiện chưa có kế hoạch. Lập và duyệt dự toán ở tab “Kế hoạch & dự toán” trước; báo cáo thu chi có số liệu từ lúc đó.'}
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
