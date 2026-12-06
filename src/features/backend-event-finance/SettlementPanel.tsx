import { useId, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { ArrowRight, CircleCheck, CircleDashed, Lock, Stamp } from 'lucide-react';
import { SavedMark } from '@/shared/ui';
import { ConfirmDialog } from '@/features/backend-workspace/ConfirmDialog';
import { WorkspaceProblem } from '@/features/backend-workspace/WorkspaceStates';
import { formatServerDateTime } from '@/features/backend-clan/model';
import { moneyLabel, type Campaign } from '@/features/backend-donations/model';
import { donationApi } from '@/features/backend-donations/repository';
import { vietnamWallClock, type ServerEvent } from '@/features/backend-events/model';
import { eventOver, requiredLine, settleFrom, type Plan, type Report } from './model';
import { campaignCloseProblem, financeProblem, needsReload, refusalTitle } from './finance-text';
import { eventFinanceRepository as repository } from './repository';
import { useReloadCampaigns, useReloadFinance, useSettlementChecks } from './queries';
import { oneLine } from './CashReceipt';
import { EventTimeline } from './EventTimeline';
import { PlanAdjustments } from './PlanAdjustments';

export type FinanceTab = 'plan' | 'cash' | 'expenses';
type Step = 'CLOSE' | 'SETTLE';
type Asking = { action: Step; plan: Plan };
const defaultReason: Record<Step, string> = {
  CLOSE: 'Kết thúc nhận đóng góp cho sự kiện',
  SETTLE: 'Quyết toán tài chính sự kiện',
};
const actionOf = (step: Step) => (step === 'CLOSE' ? 'close' : 'settle');

/**
 * Đóng thu và quyết toán (tài liệu 15 mục 9), in the order the server allows: close the event's
 * bank campaigns, close collection, finish what is still open, then settle. Each button turns
 * on only when its conditions are met here, and says what is missing otherwise; the server
 * checks again. Settling closes the books; it does not move the money that is left anywhere.
 */
export function SettlementPanel({
  clanId,
  event,
  plan,
  report,
  onOpenTab,
}: {
  clanId: number;
  event: ServerEvent;
  plan: Plan;
  report: Report;
  onOpenTab: (tab: FinanceTab) => void;
}) {
  const headingId = useId();
  const reasonId = useId();
  const closeHintId = useId();
  const settleHintId = useId();
  const active = plan.state === 'FUNDRAISING' || plan.state === 'CLOSED';
  const { campaigns, work } = useSettlementChecks(clanId, event.id, plan.state);
  const reload = useReloadFinance(clanId, event.id);
  const reloadCampaigns = useReloadCampaigns(clanId);
  const [saved, setSaved] = useState('');
  const [refusal, setRefusal] = useState<unknown>(null);
  // The last action or campaign asked about stays as the dialog content while it closes.
  const [asking, setAsking] = useState<Asking | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [reasonProblem, setReasonProblem] = useState('');
  const [closing, setClosing] = useState<Campaign | null>(null);
  const [closingOpen, setClosingOpen] = useState(false);
  // Closing a campaign carries no replay key: a second press before the page has re-rendered
  // must not send it again, so the guard is set at once rather than on the next render.
  const closingNow = useRef(false);
  const act = useMutation({
    mutationFn: (input: Asking & { reason: string }) =>
      repository.planAction(clanId, event.id, input.plan.version, input.action, input.reason),
    // Pending until the plan and the report were read again, so nothing old is shown.
    onSuccess: async (_, input) => {
      await reload();
      setDialogOpen(false);
      setSaved(
        input.action === 'CLOSE'
          ? 'Đã đóng thu. Sự kiện không nhận thêm đóng góp hay phiếu tiền mặt mới; xử lý nốt các khoản còn dở rồi quyết toán.'
          : 'Đã quyết toán tài chính sự kiện. Báo cáo đã được chốt; không ghi thêm hay sửa thu chi được nữa.',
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
  const close = useMutation({
    mutationFn: (campaign: Campaign) =>
      donationApi.campaignCommand(clanId, campaign.id, 'close', campaign.version),
    onSuccess: async (_, campaign) => {
      await Promise.all([reload(), reloadCampaigns()]);
      setClosingOpen(false);
      setSaved(
        `Đã đóng đợt quyên góp “${campaign.name ?? 'của sự kiện'}”: đợt ngừng nhận đóng góp mới, các khoản đã ghi nhận vẫn được giữ.`,
      );
    },
    onError: (error) => {
      if (!needsReload(error)) return;
      setClosingOpen(false);
      setRefusal(campaignCloseProblem(error));
      void reload();
      void reloadCampaigns();
    },
  });
  const clear = () => {
    setSaved('');
    setRefusal(null);
  };
  const messages = (
    <>
      {saved && (
        <p className="notice" role="status">
          <SavedMark size={18} /> {saved}
        </p>
      )}
      {refusal ? (
        <WorkspaceProblem
          error={refusal}
          scope="quyết toán"
          compact
          title={refusalTitle(refusal)}
        />
      ) : null}
    </>
  );
  if (plan.state === 'SETTLED') {
    const at = formatServerDateTime(plan.settledAt);
    return (
      <section className="finance-settle is-settled" aria-labelledby={headingId}>
        <h3 id={headingId}>
          <Lock size={19} aria-hidden="true" />
          Đã quyết toán
        </h3>
        <EventTimeline event={event} plan={plan} compact />
        {messages}
        <p>
          Tài chính sự kiện đã được quyết toán{at ? ` lúc ${at}` : ''}. Số liệu báo cáo đã chốt:
          không ghi thêm, sửa hay hoàn tác thu chi của sự kiện nữa.
        </p>
        <p>
          Số còn lại {moneyLabel(report.balance)} không bắt buộc bằng 0 và được giữ lại trong sổ sự
          kiện; dòng họ tự thống nhất cách dùng số tiền này.
        </p>
      </section>
    );
  }
  if (!active)
    return (
      <section className="finance-settle" aria-labelledby={headingId}>
        <h3 id={headingId}>
          <Stamp size={19} aria-hidden="true" />
          Đóng thu và quyết toán
        </h3>
        <p className="finance-plan-note">
          Kế hoạch chưa mở thu. Đóng thu và quyết toán làm được sau khi mở thu ở tab “Kế hoạch &amp;
          dự toán”.
        </p>
      </section>
    );

  const open = campaigns.data?.campaigns ?? [];
  const found = work.data;
  const from = settleFrom(event);
  const over = eventOver(from, vietnamWallClock(new Date()));
  const endLabel = from ? formatServerDateTime(from) : null;
  const refundHeld = report.bank.refundReserved + report.cash.refundReserved;
  const collecting = plan.state === 'FUNDRAISING';
  const missing: string[] = [];
  if (open.length) missing.push(`đóng ${open.length} đợt quyên góp đang mở`);
  if (collecting) missing.push('đóng thu');
  if (!over)
    missing.push(
      endLabel ? `chờ sự kiện kết thúc (${endLabel})` : 'cần bổ sung ngày và giờ kết thúc sự kiện',
    );
  if (found?.pendingCash) missing.push(`xác nhận hoặc từ chối ${found.pendingCash} phiếu tiền mặt`);
  if (found?.openExpenses) missing.push(`ghi nhận đã chi hoặc hủy ${found.openExpenses} khoản chi`);
  if (found?.pendingBank) missing.push(`đối soát ${found.pendingBank} đóng góp chuyển khoản`);
  if (refundHeld > 0) missing.push(`xử lý xong ${moneyLabel(refundHeld)} đang giữ để hoàn tiền`);
  const checking = campaigns.isPending || work.isPending;
  const unchecked = campaigns.isError || work.isError;
  const canClose = collecting && campaigns.isSuccess && open.length === 0;
  const canSettle = plan.state === 'CLOSED' && !checking && !unchecked && missing.length === 0;
  const ask = (action: Step) => {
    act.reset();
    clear();
    setReason(defaultReason[action]);
    setReasonProblem('');
    setAsking({ action, plan });
    setDialogOpen(true);
  };
  return (
    <section className="finance-settle" aria-labelledby={headingId}>
      <h3 id={headingId}>
        <Stamp size={19} aria-hidden="true" />
        Đóng thu và quyết toán
      </h3>
      <EventTimeline event={event} plan={plan} campaigns={open} compact />
      <p className="finance-plan-note">
        Bạn có thể hẹn giờ đóng thu hoặc đóng các đợt quyên góp chuyển khoản rồi đóng thu ngay. Sau
        khi xử lý các khoản còn dở, bạn xác nhận quyết toán để chốt sổ.
      </p>
      {messages}
      <ol className="finance-settle-steps">
        <li>
          <h4>1. Đóng các đợt quyên góp chuyển khoản</h4>
          {campaigns.isPending ? (
            <p className="finance-plan-note">Đang kiểm tra các đợt quyên góp của sự kiện…</p>
          ) : campaigns.isError ? (
            <WorkspaceProblem
              error={campaigns.error}
              scope="các đợt quyên góp của sự kiện"
              compact
              retry={() => void campaigns.refetch()}
            />
          ) : open.length ? (
            <ul className="finance-settle-campaigns">
              {open.map((campaign) => (
                <li key={campaign.id}>
                  <CircleDashed size={16} aria-hidden="true" />
                  <span>Đợt “{campaign.name ?? 'của sự kiện'}” đang nhận đóng góp.</span>
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={() => {
                      close.reset();
                      clear();
                      setClosing(campaign);
                      setClosingOpen(true);
                    }}
                  >
                    Đóng đợt
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <ul className="finance-checks">
              <Check ok>Không còn đợt quyên góp nào của sự kiện đang mở.</Check>
            </ul>
          )}
        </li>
        <li>
          <h4>2. Đóng thu</h4>
          {collecting ? (
            <>
              <p className="finance-plan-note">
                Sau khi đóng thu, sự kiện không nhận thêm đóng góp hay phiếu tiền mặt mới. Phiếu
                đang chờ, khoản chi, hoàn tiền và thu hồi vẫn xử lý được cho đến khi quyết toán.
              </p>
              <PlanAdjustments
                clanId={clanId}
                event={event}
                plan={plan}
                editable
                showBudget={false}
                reload={reload}
                onSaved={(message) => {
                  setRefusal(null);
                  setSaved(message);
                }}
              />
              <div className="inline-actions">
                <button
                  type="button"
                  className="button button-primary"
                  disabled={!canClose}
                  aria-describedby={!canClose ? closeHintId : undefined}
                  onClick={() => ask('CLOSE')}
                >
                  Đóng thu
                </button>
              </div>
              {!canClose && (
                <p id={closeHintId} className="finance-settle-missing">
                  {campaigns.isSuccess
                    ? `Còn thiếu: đóng ${open.length} đợt quyên góp đang mở ở bước 1.`
                    : campaigns.isError
                      ? 'Chưa kiểm tra được các đợt quyên góp của sự kiện; hãy thử lại ở bước 1.'
                      : 'Đang kiểm tra các đợt quyên góp; đóng thu được khi không còn đợt nào đang mở.'}
                </p>
              )}
            </>
          ) : (
            <ul className="finance-checks">
              <Check ok>
                {plan.collectionCloseMode === 'AUTO'
                  ? 'Đã tự đóng thu khi đến hạn.'
                  : 'Đã đóng thu.'}
                {plan.collectionClosedAt
                  ? ` Lúc ${formatServerDateTime(plan.collectionClosedAt)}.`
                  : ''}
              </Check>
            </ul>
          )}
        </li>
        <li>
          <h4>3. Xử lý các khoản còn dở</h4>
          <ul className="finance-checks">
            <Check ok={over}>
              {over
                ? `Sự kiện đã kết thúc${endLabel ? ` (${endLabel})` : ''}.`
                : endLabel
                  ? `Sự kiện kết thúc lúc ${endLabel}; quyết toán được từ lúc đó.`
                  : 'Cần bổ sung ngày và giờ kết thúc trong Chỉnh sửa sự kiện để quyết toán.'}
            </Check>
            {work.isPending ? (
              <li className="finance-plan-note">Đang kiểm tra các phiếu và khoản chi…</li>
            ) : work.isError ? (
              <li>
                <WorkspaceProblem
                  error={work.error}
                  scope="các khoản còn dở"
                  compact
                  retry={() => void work.refetch()}
                />
              </li>
            ) : (
              <>
                <Check
                  ok={!work.data.pendingCash}
                  action={
                    <button type="button" className="text-link" onClick={() => onOpenTab('cash')}>
                      Đến Thu tiền mặt
                      <ArrowRight size={15} aria-hidden="true" />
                    </button>
                  }
                >
                  {work.data.pendingCash
                    ? `Còn ${work.data.pendingCash} phiếu tiền mặt chờ xác nhận hoặc từ chối.`
                    : 'Không còn phiếu tiền mặt chờ xác nhận.'}
                </Check>
                <Check
                  ok={!work.data.openExpenses}
                  action={
                    <button
                      type="button"
                      className="text-link"
                      onClick={() => onOpenTab('expenses')}
                    >
                      Đến Khoản chi
                      <ArrowRight size={15} aria-hidden="true" />
                    </button>
                  }
                >
                  {work.data.openExpenses
                    ? `Còn ${work.data.openExpenses} khoản chi chưa xong (bản nháp, chờ duyệt hoặc đã duyệt chờ chi): ghi nhận đã chi hoặc hủy.`
                    : 'Không còn khoản chi chưa xong.'}
                </Check>
                <Check ok={!work.data.pendingBank} action={<DonationsLink />}>
                  {work.data.pendingBank
                    ? `Còn ${work.data.pendingBank} đóng góp chuyển khoản chờ đối soát.`
                    : 'Không còn đóng góp chuyển khoản chờ đối soát.'}
                </Check>
              </>
            )}
            <Check ok={refundHeld === 0} action={<DonationsLink />}>
              {refundHeld
                ? `Còn ${moneyLabel(refundHeld)} chuyển khoản đang giữ để hoàn cho người đóng góp.`
                : 'Không còn tiền đang giữ để hoàn cho người đóng góp.'}
            </Check>
          </ul>
          <p className="finance-plan-note">
            Yêu cầu hoàn tiền chuyển khoản còn đang xử lý cũng phải xong trước khi quyết toán; xem ở
            mục Đóng góp.
            {found &&
              !found.complete &&
              ' Danh sách quá dài nên chưa đếm hết ở đây; hệ thống sẽ kiểm lại khi quyết toán.'}
          </p>
        </li>
        <li>
          <h4>4. Quyết toán</h4>
          <p className="finance-plan-note">
            Quyết toán chốt sổ của sự kiện: báo cáo giữ đúng số lúc chốt, không ghi thêm hay sửa thu
            chi nữa. Số còn lại không bắt buộc bằng 0 và được giữ lại trong sổ sự kiện.
          </p>
          <div className="inline-actions">
            <button
              type="button"
              className="button button-primary"
              disabled={!canSettle}
              aria-describedby={!canSettle ? settleHintId : undefined}
              onClick={() => ask('SETTLE')}
            >
              <Lock size={16} aria-hidden="true" />
              Quyết toán
            </button>
          </div>
          {!canSettle && (
            <p id={settleHintId} className="finance-settle-missing">
              {checking
                ? 'Đang kiểm tra điều kiện quyết toán…'
                : unchecked
                  ? 'Chưa kiểm tra được điều kiện quyết toán; hãy thử tải lại ở các bước trên.'
                  : `Còn thiếu: ${missing.join('; ')}.`}
            </p>
          )}
        </li>
      </ol>
      <ConfirmDialog
        open={dialogOpen}
        title={asking?.action === 'SETTLE' ? 'Quyết toán tài chính sự kiện?' : 'Đóng thu?'}
        confirmLabel={asking?.action === 'SETTLE' ? 'Quyết toán' : 'Đóng thu'}
        pending={act.isPending}
        error={
          act.isError && asking && !needsReload(act.error)
            ? financeProblem(act.error, actionOf(asking.action))
            : undefined
        }
        onClose={() => {
          // After an unclear failure the server may have acted: show what it holds now.
          if (act.isError) void reload();
          setDialogOpen(false);
          act.reset();
        }}
        onConfirm={() => {
          if (!asking || !dialogOpen || act.isPending) return;
          const line = requiredLine(reason, 2000, 'lý do');
          if (line.problem) {
            setReasonProblem(line.problem);
            return;
          }
          setReasonProblem('');
          act.mutate({ ...asking, reason: line.value! });
        }}
      >
        {asking && (
          <>
            <p>
              Đã thu <strong>{moneyLabel(report.totalReceived)}</strong>, đã chi{' '}
              <strong>{moneyLabel(report.totalSpent)}</strong>, còn lại{' '}
              <strong>{moneyLabel(report.balance)}</strong>.
            </p>
            <p>
              {asking.action === 'CLOSE'
                ? 'Sau khi đóng thu, sự kiện không nhận thêm đóng góp hay phiếu tiền mặt mới. Phiếu đang chờ, khoản chi, hoàn tiền và thu hồi vẫn xử lý được cho đến khi quyết toán.'
                : 'Sau khi quyết toán, số liệu được chốt: không ghi thêm, sửa hay hoàn tác thu chi của sự kiện nữa. Số tiền còn lại được giữ lại trong sổ sự kiện; dòng họ tự thống nhất cách dùng số tiền này.'}
            </p>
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
                onChange={(change) => setReason(oneLine(change.target.value))}
              />
            </label>
            {reasonProblem && <span className="field-error">{reasonProblem}</span>}
          </>
        )}
      </ConfirmDialog>
      <ConfirmDialog
        open={closingOpen}
        title="Đóng đợt quyên góp?"
        confirmLabel="Đóng đợt"
        pending={close.isPending}
        error={
          close.isError && !needsReload(close.error) ? campaignCloseProblem(close.error) : undefined
        }
        onClose={() => {
          if (close.isError) {
            void reload();
            void reloadCampaigns();
          }
          setClosingOpen(false);
          close.reset();
        }}
        onConfirm={() => {
          if (!closing || !closingOpen || closingNow.current) return;
          closingNow.current = true;
          close.mutate(closing, {
            onSettled: () => {
              closingNow.current = false;
            },
          });
        }}
      >
        {closing && (
          <>
            <p>
              Đợt <strong>“{closing.name ?? 'của sự kiện'}”</strong> sẽ ngừng nhận đóng góp mới. Các
              khoản đã ghi nhận vẫn được giữ và đối chiếu bình thường.
            </p>
            <p>Đợt đã đóng không mở lại được.</p>
          </>
        )}
      </ConfirmDialog>
    </section>
  );
}

function Check({ ok, children, action }: { ok: boolean; children: ReactNode; action?: ReactNode }) {
  return (
    <li className={ok ? 'is-done' : 'is-missing'}>
      {ok ? (
        <CircleCheck size={16} aria-hidden="true" />
      ) : (
        <CircleDashed size={16} aria-hidden="true" />
      )}
      <span>{children}</span>
      {!ok && action}
    </li>
  );
}

function DonationsLink() {
  return (
    <Link className="text-link" to="/donations">
      Đến mục Đóng góp
      <ArrowRight size={15} aria-hidden="true" />
    </Link>
  );
}
