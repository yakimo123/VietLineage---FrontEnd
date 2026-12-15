import { vietnamWallClock } from '@/features/backend-events/model';
import { useState } from 'react';
import { ArrowRight, Banknote, Plus } from 'lucide-react';
import { Badge, SavedMark } from '@/shared/ui';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { formatServerDateTime } from '@/features/backend-clan/model';
import { moneyLabel } from '@/features/backend-donations/model';
import type { ServerEvent } from '@/features/backend-events/model';
import type { Cash, Plan, PlanState } from './model';
import { cashStateLabels, planStateLabels } from './finance-text';
import { useCashReceipts, useCashReport, useEventPlan, useReloadFinance } from './queries';
import { CashForm } from './CashForm';
import { CashReceipt, cashTone, nameOf } from './CashReceipt';
import './finance.css';

/** Receipts exist from the moment collection opens; a closed or settled plan keeps them. */
const collecting: PlanState[] = ['FUNDRAISING', 'CLOSED', 'SETTLED'];

/**
 * “Thu tiền mặt” of one event (BE 858aeb0, tài liệu 15 mục 5): the owner writes a receipt for
 * cash handed over in person, then confirms it with evidence (only then it counts) or rejects
 * it, and records cash handed back. A member sees only the receipts written for them.
 */
export function CashTab({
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
  const open = plan.data ? collecting.includes(plan.data.state) : false;
  const receipts = useCashReceipts(
    clanId,
    event.id,
    owner ? 'all' : 'mine',
    isOwner !== undefined && open,
  );
  const report = useCashReport(clanId, event.id, owner && open);
  const reload = useReloadFinance(clanId, event.id);
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [saved, setSaved] = useState('');
  const [refusal, setRefusal] = useState<unknown>(null);
  if (isOwner === undefined || plan.isPending)
    return <WorkspaceSkeleton rows={3} label="Đang tải thu tiền mặt…" />;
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
    return <NotCollecting owner={owner} plan={current} onOpenPlan={onOpenPlan} />;
  const cutoff = current.effectiveCollectionClosesAt;
  const intakeEnded = Boolean(cutoff && cutoff.slice(0, 19) <= vietnamWallClock(new Date()));
  const canCreate =
    owner && current.state === 'FUNDRAISING' && event.status === 'PUBLISHED' && !intakeEnded;
  const byId = new Map<number, Cash>();
  for (const page of receipts.data?.pages ?? [])
    for (const cash of page.content) byId.set(cash.id, cash);
  const rows = [...byId.values()];
  const waiting = rows.filter((cash) => cash.state === 'PENDING');
  const clear = () => {
    setSaved('');
    setRefusal(null);
  };
  return (
    <section
      className="card event-detail-section finance-plan finance-cash"
      aria-label="Thu tiền mặt"
    >
      <div className="finance-plan-head">
        <div className="finance-plan-title">
          <h2>
            <Banknote size={23} aria-hidden="true" />
            {owner ? 'Thu tiền mặt' : 'Phiếu tiền mặt của tôi'}
          </h2>
          <div className="finance-plan-badges">
            <Badge tone={current.state === 'FUNDRAISING' ? 'green' : 'neutral'}>
              {planStateLabels[current.state]}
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
              Ghi phiếu thu
            </button>
          </div>
        )}
      </div>
      <p className="finance-plan-purpose">
        {owner
          ? 'Ghi nhận tiền mặt thành viên nộp trực tiếp, tách riêng với chuyển khoản. Phiếu mới chờ xác nhận và chưa được cộng vào số đã thu; chỉ khi xác nhận kèm ảnh hoặc tệp minh chứng, số tiền mới được cộng.'
          : 'Các khoản tiền mặt bạn nộp trực tiếp, do chủ dòng họ ghi nhận. Phiếu chờ xác nhận chưa được cộng vào số đã thu của sự kiện.'}
      </p>
      {owner && (
        <>
          <dl className="finance-facts">
            <div>
              <dt>Đã thu tiền mặt</dt>
              <dd>{report.data ? moneyLabel(report.data.cash.received) : '—'}</dd>
            </div>
            <div>
              <dt>Đã hoàn lại</dt>
              <dd>{report.data ? moneyLabel(report.data.cash.refunded) : '—'}</dd>
            </div>
            <div>
              <dt>Chờ xác nhận (chưa cộng)</dt>
              <dd>
                {receipts.isSuccess
                  ? `${waiting.length}${receipts.hasNextPage ? '+' : ''} phiếu · ${moneyLabel(
                      waiting.reduce((sum, cash) => sum + cash.amount, 0),
                    )}`
                  : '—'}
              </dd>
            </div>
          </dl>
          {report.isError && (
            <WorkspaceProblem
              error={report.error}
              scope="số liệu tiền mặt"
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
      {refusal ? <WorkspaceProblem error={refusal} scope="phiếu thu" compact /> : null}
      {creating ? (
        <CashForm
          clanId={clanId}
          eventId={event.id}
          planVersion={current.version}
          approvedAt={current.approvedAt}
          reloading={plan.isFetching}
          reload={() => void reload()}
          onClose={() => setCreating(false)}
          onSaved={async (cashId, input) => {
            await reload();
            setCreating(false);
            setSelected(cashId);
            setSaved(
              `Đã ghi phiếu ${input.receiptNumber}: đang chờ xác nhận, chưa cộng vào số đã thu.`,
            );
          }}
        />
      ) : selected !== null ? (
        <CashReceipt
          clanId={clanId}
          eventId={event.id}
          plan={current}
          cashId={selected}
          owner={owner}
          onBack={() => {
            clear();
            setSelected(null);
            // Receipts may have been written elsewhere meanwhile: the list is read again.
            void receipts.refetch();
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
        <CashList
          owner={owner}
          rows={rows}
          query={receipts}
          onOpen={(cashId) => {
            clear();
            setSelected(cashId);
          }}
        />
      )}
      {owner && current.state === 'FUNDRAISING' && event.status !== 'PUBLISHED' && (
        <p className="finance-plan-note">
          {event.status === 'CANCELLED'
            ? 'Sự kiện đã hủy nên không ghi phiếu thu mới; phiếu đang chờ vẫn được xác nhận hoặc từ chối.'
            : 'Công bố sự kiện trước khi ghi phiếu thu mới.'}
        </p>
      )}
      {current.state === 'CLOSED' && (
        <p className="finance-plan-note">
          Kế hoạch đã đóng thu: không ghi phiếu mới
          {owner ? '; phiếu đang chờ vẫn được xác nhận hoặc từ chối.' : '.'}
        </p>
      )}
      {current.state === 'SETTLED' && (
        <p className="finance-plan-note">Kế hoạch đã quyết toán; các phiếu được giữ để tra cứu.</p>
      )}
    </section>
  );
}

function NotCollecting({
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
      className="card event-detail-section finance-plan finance-cash"
      aria-label="Thu tiền mặt"
    >
      <h2>
        <Banknote size={23} aria-hidden="true" />
        Thu tiền mặt
      </h2>
      <div className="finance-empty">
        <strong>Chưa mở thu</strong>
        <p>
          {!owner
            ? 'Khi dòng họ mở thu cho sự kiện, các phiếu tiền mặt chủ dòng họ ghi cho bạn sẽ hiện ở đây.'
            : !plan
              ? 'Sự kiện chưa có kế hoạch. Lập và duyệt dự toán, rồi mở thu ở tab “Kế hoạch & dự toán”; sau đó ghi nhận tiền mặt ở đây.'
              : plan.state === 'DRAFT'
                ? 'Dự toán còn là bản nháp. Duyệt dự toán và mở thu ở tab “Kế hoạch & dự toán” trước khi ghi nhận tiền mặt.'
                : 'Dự toán đã duyệt nhưng chưa mở thu. Mở thu ở tab “Kế hoạch & dự toán” (sự kiện cần được công bố) trước khi ghi nhận tiền mặt.'}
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

/** The day on one line and the time under it, so the names keep the room. */
export function DayAndTime({
  value,
  source = 'vietnam',
}: {
  value: string;
  source?: 'utc' | 'vietnam';
}) {
  const [day, time] = (formatServerDateTime(value, source) ?? 'Chưa rõ').split(' · ');
  return (
    <>
      {day}
      {time && <small>{time}</small>}
    </>
  );
}

function CashList({
  owner,
  rows,
  query,
  onOpen,
}: {
  owner: boolean;
  rows: Cash[];
  query: ReturnType<typeof useCashReceipts>;
  onOpen: (cashId: number) => void;
}) {
  if (query.isPending) return <WorkspaceSkeleton rows={3} label="Đang tải phiếu thu…" />;
  if (query.isError)
    return (
      <WorkspaceProblem
        error={query.error}
        scope={owner ? 'danh sách phiếu thu' : 'phiếu tiền mặt của bạn'}
        retry={() => void query.refetch()}
      />
    );
  if (!rows.length)
    return (
      <div className="finance-empty">
        <strong>Chưa có phiếu tiền mặt nào</strong>
        <p>
          {owner
            ? 'Khi thành viên nộp tiền mặt trực tiếp, hãy ghi phiếu thu để có người ghi nhận và minh chứng.'
            : 'Chưa có phiếu tiền mặt nào ghi cho bạn trong sự kiện này.'}
        </p>
      </div>
    );
  return (
    <>
      <div className="table-wrap">
        <table className="data-table finance-table finance-cash-table">
          <caption className="sr-only">
            {owner ? 'Phiếu thu tiền mặt của sự kiện' : 'Phiếu tiền mặt của bạn'}
          </caption>
          <thead>
            <tr>
              <th scope="col">Số phiếu</th>
              {owner && <th scope="col">Người đóng góp</th>}
              <th scope="col">Người nhận tiền</th>
              <th scope="col">Ngày nhận</th>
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
            {rows.map((cash) => (
              <tr key={cash.id}>
                <th scope="row">
                  <span className="finance-item-title">{cash.receiptNumber}</span>
                </th>
                {owner && <td>{nameOf(cash.donorName)}</td>}
                <td>{nameOf(cash.collectedByName)}</td>
                <td className="finance-cash-date">
                  <DayAndTime value={cash.receivedAt} />
                </td>
                <td className="is-number">
                  {moneyLabel(cash.amount)}
                  {cash.refundedAmount > 0 && (
                    <small className="finance-cash-refunded">
                      đã hoàn {moneyLabel(cash.refundedAmount)}
                    </small>
                  )}
                </td>
                <td>
                  <Badge tone={cashTone[cash.state]}>{cashStateLabels[cash.state]}</Badge>
                </td>
                <td>
                  <button
                    type="button"
                    className="button button-secondary finance-cash-open"
                    aria-label={`Xem phiếu ${cash.receiptNumber}`}
                    onClick={() => onOpen(cash.id)}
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
          {query.isFetchingNextPage ? 'Đang tải…' : 'Xem thêm phiếu'}
        </button>
      )}
    </>
  );
}
