import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { ArrowRight, ClipboardList, Pencil, Plus, Send, ShieldCheck } from 'lucide-react';
import { Badge, SavedMark } from '@/shared/ui';
import { useSession } from '@/features/auth/session';
import { ConfirmDialog } from '@/features/backend-workspace/ConfirmDialog';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { formatServerDateTime } from '@/features/backend-clan/model';
import { moneyLabel } from '@/features/backend-donations/model';
import type { ServerEvent } from '@/features/backend-events/model';
import {
  hasControl,
  workState,
  type BudgetItem,
  type Plan,
  type PlanState,
  type WorkState,
} from './model';
import { financeProblem, needsReload, planStateLabels, workStateLabels } from './finance-text';
import { eventFinanceRepository as repository } from './repository';
import { useEventPlan, useFinanceReport, useReloadFinance } from './queries';
import { BudgetCoverageBanner } from './BudgetCoverageBanner';
import { PlanEditor } from './PlanEditor';
import { PlanAdjustments } from './PlanAdjustments';
import { EventTimeline } from './EventTimeline';
import './finance.css';

type Step = 'APPROVE' | 'OPEN';
type Asking = { action: Step; plan: Plan };
const rank: Record<PlanState, number> = {
  DRAFT: 0,
  APPROVED: 1,
  FUNDRAISING: 2,
  CLOSED: 3,
  SETTLED: 4,
};
const stateTone: Record<PlanState, 'green' | 'gold' | 'neutral'> = {
  DRAFT: 'neutral',
  APPROVED: 'green',
  FUNDRAISING: 'green',
  CLOSED: 'neutral',
  SETTLED: 'green',
};
const defaultReason: Record<Step, string> = {
  APPROVE: 'Thống nhất dự toán của sự kiện',
  OPEN: 'Mở thu đóng góp theo dự toán đã duyệt',
};
const actionOf = (step: Step) => (step === 'APPROVE' ? 'approve' : 'open');

/**
 * “Kế hoạch & dự toán” of one event. The owner drafts, approves and opens collection, and keeps
 * each item's progress; members read a plan once it is approved (the server hides drafts).
 */
export function PlanTab({
  clanId,
  event,
  isOwner,
}: {
  clanId: number;
  event: ServerEvent;
  isOwner: boolean | undefined;
}) {
  const owner = isOwner === true;
  const { session } = useSession();
  const me = session ? Number(session.user.id) : null;
  const plan = useEventPlan(clanId, event.id, isOwner !== undefined);
  const showCoverage = Boolean(
    plan.data &&
    (plan.data.state === 'FUNDRAISING' ||
      plan.data.state === 'CLOSED' ||
      plan.data.state === 'SETTLED'),
  );
  const report = useFinanceReport(
    clanId,
    event.id,
    Boolean(plan.data && plan.data.state !== 'DRAFT'),
  );
  const reload = useReloadFinance(clanId, event.id);
  const reasonId = useId();
  const [editing, setEditing] = useState<{ base: Plan | null } | null>(null);
  const [saved, setSaved] = useState('');
  const [refusal, setRefusal] = useState<unknown>(null);
  // The last action asked about stays as the dialog content while the dialog closes.
  const [asking, setAsking] = useState<Asking | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [reasonProblem, setReasonProblem] = useState('');
  const act = useMutation({
    mutationFn: (input: Asking & { reason: string }) =>
      repository.planAction(clanId, event.id, input.plan.version, input.action, input.reason),
    onSuccess: async (_, input) => {
      await reload();
      setDialogOpen(false);
      setSaved(
        input.action === 'APPROVE'
          ? 'Đã duyệt dự toán. Thành viên dòng họ xem được kế hoạch.'
          : 'Đã mở thu đóng góp theo dự toán đã duyệt.',
      );
    },
    onError: (error, input) => {
      // Other refusals stay in the dialog, where pressing again resends the same request.
      if (!needsReload(error)) return;
      setDialogOpen(false);
      setRefusal(financeProblem(error, actionOf(input.action)));
      void reload();
    },
  });
  const progress = useMutation({
    mutationFn: (input: { item: BudgetItem; state: WorkState }) =>
      repository.progress(clanId, event.id, input.item.id, input.item.version, input.state),
    onSuccess: async (_, input) => {
      await reload();
      setSaved(`Đã lưu tiến độ “${input.item.name}”: ${workStateLabels[input.state]}.`);
    },
    onError: (error) => {
      setRefusal(financeProblem(error, 'progress'));
      if (needsReload(error)) void reload();
    },
  });
  const cancelled = event.status === 'CANCELLED';
  const ask = (action: Step, current: Plan) => {
    act.reset();
    setSaved('');
    setRefusal(null);
    setReason(defaultReason[action]);
    setReasonProblem('');
    setAsking({ action, plan: current });
    setDialogOpen(true);
  };
  if (isOwner === undefined || plan.isPending)
    return <WorkspaceSkeleton rows={3} label="Đang tải kế hoạch…" />;
  if (owner && editing)
    return (
      <PlanEditor
        clanId={clanId}
        eventId={event.id}
        base={editing.base}
        latest={plan.data}
        reload={() => void reload()}
        onClose={() => setEditing(null)}
        onSaved={async (created) => {
          await reload();
          setEditing(null);
          setRefusal(null);
          setSaved(
            created
              ? 'Đã lập kế hoạch nháp. Kiểm tra lại rồi duyệt dự toán khi đã thống nhất.'
              : 'Đã lưu dự toán nháp.',
          );
        }}
      />
    );
  if (plan.isError)
    return (
      <WorkspaceProblem
        error={plan.error}
        scope="kế hoạch của sự kiện"
        retry={() => void plan.refetch()}
      />
    );
  const current = plan.data;
  const messages = (
    <>
      {saved && (
        <p className="notice" role="status">
          <SavedMark size={18} /> {saved}
        </p>
      )}
      {refusal ? <WorkspaceProblem error={refusal} scope="kế hoạch" compact /> : null}
    </>
  );
  if (!current)
    return (
      <section className="card event-detail-section finance-plan">
        <h2>
          <ClipboardList size={23} aria-hidden="true" />
          Kế hoạch &amp; dự toán
        </h2>
        {messages}
        <div className="finance-empty">
          <strong>Chưa có kế hoạch</strong>
          <p>
            {cancelled
              ? 'Sự kiện đã hủy nên không lập kế hoạch mới.'
              : owner
                ? 'Lập kế hoạch và dự trù chi phí trước khi kêu gọi đóng góp: liệt kê hạng mục, số lượng, đơn giá và người phụ trách, rồi duyệt dự toán.'
                : 'Kế hoạch và dự toán của sự kiện sẽ hiện ở đây sau khi chủ dòng họ duyệt.'}
          </p>
          {owner && !cancelled && (
            <button
              type="button"
              className="button button-primary"
              onClick={() => {
                setSaved('');
                setRefusal(null);
                setEditing({ base: null });
              }}
            >
              <Plus size={16} aria-hidden="true" />
              Lập kế hoạch
            </button>
          )}
        </div>
      </section>
    );
  const level = rank[current.state];
  const editable = owner && !cancelled;
  const tracks = editable && current.state !== 'SETTLED';
  const approvedAt = formatServerDateTime(current.approvedAt, 'vietnam');
  return (
    <section className="card event-detail-section finance-plan" aria-label="Kế hoạch & dự toán">
      <div className="finance-plan-head">
        <div className="finance-plan-title">
          <h2>
            <ClipboardList size={23} aria-hidden="true" />
            {current.name}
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
        {editable && current.state === 'DRAFT' && (
          <div className="inline-actions">
            <button
              type="button"
              className="button button-secondary"
              onClick={() => {
                setSaved('');
                setRefusal(null);
                setEditing({ base: current });
              }}
            >
              <Pencil size={16} aria-hidden="true" />
              Sửa dự toán
            </button>
            <button
              type="button"
              className="button button-primary"
              onClick={() => ask('APPROVE', current)}
            >
              <ShieldCheck size={16} aria-hidden="true" />
              Duyệt dự toán
            </button>
          </div>
        )}
        {editable && current.state === 'APPROVED' && (
          <div className="inline-actions">
            <button
              type="button"
              className="button button-primary"
              disabled={event.status !== 'PUBLISHED'}
              aria-describedby={event.status !== 'PUBLISHED' ? `${reasonId}-publish` : undefined}
              onClick={() => ask('OPEN', current)}
            >
              <Send size={16} aria-hidden="true" />
              Mở thu đóng góp
            </button>
          </div>
        )}
      </div>
      <p className="finance-plan-purpose">{current.purpose}</p>
      <PlanAdjustments
        clanId={clanId}
        event={event}
        plan={current}
        report={report.data}
        editable={editable}
        reload={reload}
        onSaved={(message) => {
          setRefusal(null);
          setSaved(message);
        }}
      />
      <EventTimeline event={event} plan={current} compact />
      <dl className="finance-facts">
        <div>
          <dt>Tổng dự toán</dt>
          <dd>{moneyLabel(current.budgetTotal)}</dd>
        </div>
        <div>
          <dt>Số hạng mục</dt>
          <dd>{current.items.length}</dd>
        </div>
        <div>
          <dt>Ngày duyệt</dt>
          <dd>{approvedAt ?? 'Chưa duyệt'}</dd>
        </div>
        {current.approvedById != null && current.approvedById === current.createdById && (
          <div>
            <dt>Người duyệt</dt>
            <dd>Chính người lập dự toán</dd>
          </div>
        )}
      </dl>
      {showCoverage && report.data && <BudgetCoverageBanner report={report.data} />}
      {messages}
      <div className="table-wrap">
        <table className="data-table finance-table">
          <caption className="sr-only">Các hạng mục dự toán</caption>
          <thead>
            <tr>
              <th scope="col">Hạng mục</th>
              <th scope="col">Người phụ trách</th>
              <th scope="col" className="is-number">
                Số lượng
              </th>
              <th scope="col" className="is-number">
                Đơn giá
              </th>
              <th scope="col" className="is-number">
                Thành tiền
              </th>
              <th scope="col">Tiến độ</th>
            </tr>
          </thead>
          <tbody>
            {current.items.map((item) => {
              const choosing =
                progress.isPending && progress.variables?.item.id === item.id
                  ? progress.variables.state
                  : item.workState;
              return (
                <tr key={item.id}>
                  <th scope="row">
                    <span className="finance-item-title">{item.name}</span>
                    {item.description && <small>{item.description}</small>}
                  </th>
                  <td>
                    {item.assigneeName || (item.assigneeId ? 'Tài khoản được giao' : 'Chưa giao')}
                  </td>
                  <td className="is-number">{item.quantity.toLocaleString('vi-VN')}</td>
                  <td className="is-number">{moneyLabel(item.unitCost)}</td>
                  <td className="is-number">{moneyLabel(item.plannedAmount)}</td>
                  <td>
                    {tracks ? (
                      <select
                        className="select finance-progress"
                        aria-label={`Tiến độ: ${item.name}`}
                        value={choosing}
                        disabled={progress.isPending}
                        onChange={(change) => {
                          setSaved('');
                          setRefusal(null);
                          progress.mutate({
                            item,
                            state: workState.parse(change.target.value),
                          });
                        }}
                      >
                        {workState.options.map((value) => (
                          <option key={value} value={value}>
                            {workStateLabels[value]}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className={`finance-work finance-work--${item.workState}`}>
                        {workStateLabels[item.workState]}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" colSpan={4}>
                Tổng dự toán
              </th>
              <td className="is-number">
                <strong>{moneyLabel(current.budgetTotal)}</strong>
              </td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
      {owner && current.state === 'DRAFT' && (
        <p className="finance-plan-note">
          Bản nháp chỉ chủ dòng họ thấy. Duyệt dự toán trước khi mở thu và kêu gọi đóng góp; sau khi
          duyệt, mọi lần điều chỉnh số lượng và đơn giá đều lưu thành phiên bản mới.
        </p>
      )}
      {owner && current.state === 'APPROVED' && event.status !== 'PUBLISHED' && !cancelled && (
        <p id={`${reasonId}-publish`} className="finance-plan-note">
          Công bố sự kiện trước khi mở thu đóng góp.
        </p>
      )}
      {owner && (current.state === 'APPROVED' || current.state === 'FUNDRAISING') && !cancelled && (
        <p className="finance-plan-note">
          Để nhận chuyển khoản, tạo đợt đóng góp gắn với sự kiện này ở mục Đóng góp; mục tiêu của
          đợt không vượt tổng dự toán.{' '}
          {current.state === 'APPROVED' && 'Mở đợt đóng góp đó cũng tự mở thu cho kế hoạch. '}
          <Link className="text-link" to="/donations">
            Đến mục Đóng góp
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </p>
      )}
      {cancelled && (
        <p className="finance-plan-note">Sự kiện đã hủy; kế hoạch được giữ lại để tra cứu.</p>
      )}
      {level >= rank.APPROVED && (
        <p className="finance-plan-note">
          {owner && (current.state === 'FUNDRAISING' || current.state === 'CLOSED')
            ? 'Đóng thu và quyết toán ở tab “Báo cáo”, cùng số đã thu, đã chi và còn lại. '
            : 'Số đã thu, đã chi và còn lại của sự kiện ở tab “Báo cáo”. '}
          <Link className="text-link" to={{ search: '?tab=report' }} replace preventScrollReset>
            Xem báo cáo
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </p>
      )}
      <ConfirmDialog
        open={dialogOpen}
        title={asking?.action === 'OPEN' ? 'Mở thu đóng góp?' : 'Duyệt dự toán?'}
        confirmLabel={asking?.action === 'OPEN' ? 'Mở thu' : 'Duyệt dự toán'}
        pending={act.isPending}
        error={
          act.isError && asking ? financeProblem(act.error, actionOf(asking.action)) : undefined
        }
        onClose={() => {
          setDialogOpen(false);
          act.reset();
        }}
        onConfirm={() => {
          if (!asking || !dialogOpen || act.isPending) return;
          const clean = reason.trim();
          if (!clean || clean.length > 2000 || hasControl(clean)) {
            setReasonProblem('Ghi lý do ngắn gọn trên một dòng, tối đa 2.000 ký tự.');
            return;
          }
          setReasonProblem('');
          act.mutate({ ...asking, reason: clean });
        }}
      >
        {asking && (
          <>
            <p>
              Tổng dự toán <strong>{moneyLabel(asking.plan.budgetTotal)}</strong> cho{' '}
              {asking.plan.items.length} hạng mục.
            </p>
            <p>
              {asking.action === 'APPROVE'
                ? 'Sau khi duyệt, thành viên xem được kế hoạch. Khi chi phí thay đổi, chủ dòng họ có thể điều chỉnh số lượng và đơn giá bằng một phiên bản mới.'
                : 'Kế hoạch chuyển sang đang mở thu: dòng họ bắt đầu nhận đóng góp cho sự kiện theo dự toán đã duyệt.'}
            </p>
            {asking.action === 'APPROVE' && me !== null && asking.plan.createdById === me && (
              <p className="finance-self-approval" role="note">
                Bạn đang tự duyệt dự toán do chính bạn lập. Kế hoạch sẽ ghi “Người duyệt: chính
                người lập dự toán” để cả dòng họ thấy; nếu được, hãy nhờ một người trong ban liên
                lạc xem lại trước khi duyệt.
              </p>
            )}
            <label className="field" htmlFor={reasonId}>
              Lý do (ghi vào lịch sử kế hoạch)
              <textarea
                id={reasonId}
                className="textarea"
                rows={2}
                maxLength={2000}
                value={reason}
                disabled={act.isPending}
                aria-invalid={reasonProblem ? true : undefined}
                onKeyDown={(key) => {
                  if (key.key === 'Enter') key.preventDefault();
                }}
                onChange={(change) => setReason(change.target.value.replace(/[\r\n\t]+/g, ' '))}
              />
            </label>
            {reasonProblem && <span className="field-error">{reasonProblem}</span>}
          </>
        )}
      </ConfirmDialog>
    </section>
  );
}
