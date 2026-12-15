import { useId, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ArrowLeft, Ban, CheckCircle2, RotateCcw } from 'lucide-react';
import { Badge } from '@/shared/ui';
import { ConfirmDialog } from '@/features/backend-workspace/ConfirmDialog';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { formatServerDateTime } from '@/features/backend-clan/model';
import { vietnamWallClock } from '@/features/backend-events/model';
import { moneyLabel } from '@/features/backend-donations/model';
import {
  checkRefundDraft,
  proofFileProblem,
  proofMimes,
  refundable,
  requiredLine,
  type Cash,
  type CashState,
  type Plan,
  type RefundDraft,
  type RefundInput,
  type RefundProblems,
} from './model';
import {
  cashStateLabels,
  duplicateReference,
  financeProblem,
  needsReload,
  type CashAction,
} from './finance-text';
import { readyProof, startProof, type ProofAttempt } from './cash-proof';
import { suggestFinanceReference } from './finance-reference';
import { eventFinanceRepository as repository } from './repository';
import { useCashReceipt, useReloadFinance } from './queries';
import { ProofFiles, sizeLabel } from './ProofFiles';
import { DateTimeField } from '@/features/backend-common/DateTimeField';
import { MoneyInput } from '@/shared/ui/MoneyInput';

type Step = 'CONFIRM' | 'REJECT' | 'REFUND';
const actionOf: Record<Step, CashAction> = {
  CONFIRM: 'cash-confirm',
  REJECT: 'cash-reject',
  REFUND: 'cash-refund',
};
export const cashTone: Record<CashState, 'green' | 'gold' | 'neutral'> = {
  PENDING: 'gold',
  CONFIRMED: 'green',
  REJECTED: 'neutral',
};
export const nameOf = (name?: string | null) => name?.trim() || 'Tài khoản chưa có tên';
const when = (value?: string | null) => formatServerDateTime(value, 'vietnam') ?? 'Chưa rõ';
export const oneLine = (value: string) => value.replace(/[\r\n\t]+/g, ' ');

/** Only the owner can confirm; the name is the account's when the receipt already names it. */
function confirmerOf(cash: Cash) {
  if (cash.confirmedById == null) return null;
  const known = [
    [cash.recordedById, cash.recordedByName],
    [cash.collectedById, cash.collectedByName],
    [cash.donorId, cash.donorName],
  ].find(([id, name]) => id === cash.confirmedById && name);
  return (known?.[1] as string | undefined) ?? 'Chủ dòng họ';
}

/**
 * One receipt: who gave the money, who took it in hand, who wrote it down, and its evidence.
 * The owner confirms it with a proof (only then it counts), rejects it with a reason, or records
 * cash handed back with a new proof. The donor reads the same page without the owner's tools.
 */
export function CashReceipt({
  clanId,
  eventId,
  plan,
  cashId,
  owner,
  onBack,
  onDone,
  onRefused,
}: {
  clanId: number;
  eventId: number;
  plan: Plan;
  cashId: number;
  owner: boolean;
  onBack: () => void;
  onDone: (message: string) => void;
  onRefused: (problem: unknown) => void;
}) {
  const receipt = useCashReceipt(clanId, eventId, cashId);
  const [asking, setAsking] = useState<{ step: Step; cash: Cash } | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const back = (
    <button type="button" className="button button-secondary finance-cash-back" onClick={onBack}>
      <ArrowLeft size={16} aria-hidden="true" />
      Danh sách phiếu
    </button>
  );
  if (receipt.isPending) return <WorkspaceSkeleton rows={3} label="Đang tải phiếu…" />;
  if (receipt.isError)
    return (
      <div className="finance-cash-detail">
        {back}
        <WorkspaceProblem
          error={receipt.error}
          scope="phiếu thu này"
          retry={() => void receipt.refetch()}
        />
      </div>
    );
  const cash = receipt.data;
  const settled = plan.state === 'SETTLED';
  const left = refundable(cash);
  const tools = owner && !settled;
  const confirmer = confirmerOf(cash);
  const ask = (step: Step) => {
    onRefused(null);
    setAsking({ step, cash });
    setDialogOpen(true);
  };
  return (
    <article className="finance-cash-detail" aria-labelledby={`cash-${cash.id}-title`}>
      {back}
      <div className="finance-plan-head">
        <div className="finance-plan-title">
          <h3 id={`cash-${cash.id}-title`}>Phiếu {cash.receiptNumber}</h3>
          <div className="finance-plan-badges">
            <Badge tone={cashTone[cash.state]}>{cashStateLabels[cash.state]}</Badge>
            {cash.refundedAmount > 0 && (
              <Badge tone="neutral">
                {left ? `Đã hoàn ${moneyLabel(cash.refundedAmount)}` : 'Đã hoàn hết'}
              </Badge>
            )}
          </div>
        </div>
        {tools && (
          <div className="inline-actions">
            {cash.state === 'PENDING' && (
              <>
                <button
                  type="button"
                  className="button button-primary"
                  disabled={plan.state !== 'FUNDRAISING' && plan.state !== 'CLOSED'}
                  onClick={() => ask('CONFIRM')}
                >
                  <CheckCircle2 size={16} aria-hidden="true" />
                  Xác nhận đã nhận tiền
                </button>
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => ask('REJECT')}
                >
                  <Ban size={16} aria-hidden="true" />
                  Từ chối phiếu
                </button>
              </>
            )}
            {cash.state === 'CONFIRMED' && left > 0 && (
              <button
                type="button"
                className="button button-secondary"
                onClick={() => ask('REFUND')}
              >
                <RotateCcw size={16} aria-hidden="true" />
                Ghi nhận hoàn tiền
              </button>
            )}
          </div>
        )}
      </div>
      {cash.state === 'PENDING' && (
        <p className="finance-plan-note">
          Phiếu đang chờ xác nhận nên chưa được cộng vào số đã thu của sự kiện.
          {owner && ' Xác nhận kèm ảnh hoặc tệp minh chứng thì số tiền mới được cộng.'}
        </p>
      )}
      <dl className="finance-cash-facts">
        <div>
          <dt>Số tiền</dt>
          <dd className="finance-number">{moneyLabel(cash.amount)}</dd>
        </div>
        <div>
          <dt>Người đóng góp</dt>
          <dd>{nameOf(cash.donorName)}</dd>
        </div>
        <div>
          <dt>Người nhận tiền</dt>
          <dd>{nameOf(cash.collectedByName)}</dd>
        </div>
        <div>
          <dt>Người ghi nhận</dt>
          <dd>{nameOf(cash.recordedByName)}</dd>
        </div>
        <div>
          <dt>Ngày giờ nhận tiền</dt>
          <dd>{when(cash.receivedAt)}</dd>
        </div>
        {cash.state === 'CONFIRMED' && (
          <div>
            <dt>Người xác nhận</dt>
            <dd>
              {confirmer} · {when(cash.confirmedAt)}
            </dd>
          </div>
        )}
        {cash.refundedAmount > 0 && (
          <div>
            <dt>Đã hoàn lại</dt>
            <dd className="finance-number">
              {moneyLabel(cash.refundedAmount)}
              {left > 0 && <small> · còn {moneyLabel(left)}</small>}
            </dd>
          </div>
        )}
        <div className="finance-cash-wide">
          <dt>Ghi chú</dt>
          <dd>{cash.note}</dd>
        </div>
        {cash.state === 'REJECTED' && (
          <div className="finance-cash-wide">
            <dt>Lý do từ chối</dt>
            <dd>{cash.decisionReason || 'Không ghi lý do'}</dd>
          </div>
        )}
      </dl>
      <ProofFiles
        clanId={clanId}
        eventId={eventId}
        proofIds={cash.proofIds}
        subject={`phiếu ${cash.receiptNumber}`}
        fileStem={cash.receiptNumber}
        headingId={`cash-${cash.id}-proofs`}
        empty={
          cash.state === 'PENDING'
            ? 'Chưa có minh chứng: tệp được tải lên khi chủ dòng họ xác nhận phiếu.'
            : 'Phiếu không có tệp minh chứng.'
        }
      />
      {asking && (
        <CashActionDialog
          key={`${asking.step}-${asking.cash.id}-${asking.cash.version}`}
          clanId={clanId}
          eventId={eventId}
          step={asking.step}
          cash={asking.cash}
          open={dialogOpen}
          onClose={() => setDialogOpen(false)}
          onDone={(message) => {
            setDialogOpen(false);
            onDone(message);
          }}
          onRefused={(problem) => {
            setDialogOpen(false);
            onRefused(problem);
          }}
        />
      )}
    </article>
  );
}

const defaultReason: Record<Step, string> = {
  CONFIRM: 'Đã đối chiếu phiếu thu và minh chứng',
  REJECT: '',
  REFUND: 'Ghi nhận tiền đã trả lại người đóng góp',
};

function CashActionDialog({
  clanId,
  eventId,
  step,
  cash,
  open,
  onClose,
  onDone,
  onRefused,
}: {
  clanId: number;
  eventId: number;
  step: Step;
  cash: Cash;
  open: boolean;
  onClose: () => void;
  onDone: (message: string) => void;
  onRefused: (problem: unknown) => void;
}) {
  const formId = useId();
  const reload = useReloadFinance(clanId, eventId);
  const [reason, setReason] = useState(defaultReason[step]);
  const [file, setFile] = useState<File | null>(null);
  const [refund, setRefund] = useState<RefundDraft>(() => {
    const occurredAt = vietnamWallClock(new Date()).slice(0, 16);
    return {
      amount: String(refundable(cash)),
      reference: step === 'REFUND' ? suggestFinanceReference('PH', occurredAt) : '',
      occurredAt,
      reason: defaultReason.REFUND,
    };
  });
  const [problems, setProblems] = useState<RefundProblems & { file?: string; reason?: string }>({});
  // The evidence of this press and the next ones, until the file or the receipt changes.
  const attempt = useRef<ProofAttempt | null>(null);
  const action = actionOf[step];
  const act = useMutation({
    mutationFn: async (input: { reason: string; refund?: RefundInput; proof?: ProofAttempt }) => {
      if (step === 'REJECT')
        return repository.cashAction(clanId, eventId, cash.id, cash.version, {
          action: 'REJECT',
          reason: input.reason,
        });
      const proof = await readyProof(input.proof!);
      if (step === 'CONFIRM')
        return repository.cashAction(clanId, eventId, cash.id, cash.version, {
          action: 'CONFIRM',
          reason: input.reason,
          proofId: proof.id,
        });
      return repository.cashAction(clanId, eventId, cash.id, cash.version, {
        action: 'REFUND',
        proofId: proof.id,
        ...input.refund!,
      });
    },
    // Pending until the receipt and totals were read again, so the page never shows old data.
    onSuccess: async (_, input) => {
      attempt.current = null;
      await reload();
      onDone(
        step === 'CONFIRM'
          ? `Đã xác nhận phiếu ${cash.receiptNumber}: ${moneyLabel(cash.amount)} được cộng vào số đã thu.`
          : step === 'REJECT'
            ? `Đã từ chối phiếu ${cash.receiptNumber}. Phiếu không được cộng vào số đã thu.`
            : `Đã ghi nhận hoàn ${moneyLabel(input.refund!.amount)} cho phiếu ${cash.receiptNumber}.`,
      );
    },
    onError: (error) => {
      // A voucher number the clan already used: the dialog, the file and its ready proof stay,
      // and only the number has to change.
      if (step === 'REFUND' && duplicateReference(error)) {
        const problem = financeProblem(error, action);
        setProblems((current) => ({
          ...current,
          reference: problem instanceof Error ? problem.message : undefined,
        }));
        return;
      }
      // Anything else that is not a 409 stays here: pressing again resumes the same proof and
      // the same command.
      if (!needsReload(error)) return;
      attempt.current = null;
      onRefused(financeProblem(error, action));
      void reload();
    },
  });
  const pending = act.isPending;
  const withProof = step !== 'REJECT';
  const submit = () => {
    if (!open || pending) return;
    const found: typeof problems = {};
    let refundInput: RefundInput | undefined;
    let cleanReason = '';
    if (step === 'REFUND') {
      const checked = checkRefundDraft(refund, cash, vietnamWallClock(new Date()));
      if (checked.ok) refundInput = checked.input;
      else Object.assign(found, checked.problems);
    } else {
      const line = requiredLine(
        reason,
        2000,
        step === 'REJECT' ? 'lý do từ chối' : 'ghi chú xác nhận',
      );
      if (line.problem) found.reason = line.problem;
      else cleanReason = line.value!;
    }
    if (withProof) {
      const problem = proofFileProblem(file);
      if (problem) found.file = problem;
    }
    setProblems(found);
    if (Object.keys(found).length) return;
    let proof: ProofAttempt | undefined;
    if (withProof) {
      const current = attempt.current;
      proof =
        current && current.file === file && current.request.expectedVersion === cash.version
          ? current
          : startProof({
              clanId,
              eventId,
              cashId: cash.id,
              cashVersion: cash.version,
              purpose: step === 'CONFIRM' ? 'CASH_RECEIPT' : 'CASH_REFUND',
              file: file!,
            });
      attempt.current = proof;
    }
    act.mutate({ reason: refundInput?.reason ?? cleanReason, refund: refundInput, proof });
  };
  const fieldProblem = (key: keyof typeof problems) =>
    problems[key] ? (
      <span id={`${formId}-${key}-problem`} className="field-error">
        {problems[key]}
      </span>
    ) : null;
  const described = (key: keyof typeof problems) => ({
    'aria-invalid': problems[key] ? true : undefined,
    'aria-describedby': problems[key] ? `${formId}-${key}-problem` : undefined,
  });
  const setRefundField = (key: keyof RefundDraft, value: string) =>
    setRefund((current) => ({ ...current, [key]: value }));
  return (
    <ConfirmDialog
      open={open}
      title={
        step === 'CONFIRM'
          ? 'Xác nhận đã nhận tiền?'
          : step === 'REJECT'
            ? 'Từ chối phiếu thu?'
            : 'Ghi nhận hoàn tiền mặt?'
      }
      confirmLabel={
        step === 'CONFIRM' ? 'Xác nhận' : step === 'REJECT' ? 'Từ chối phiếu' : 'Ghi nhận hoàn tiền'
      }
      danger={step === 'REJECT'}
      pending={pending}
      // A conflict is told where it belongs: a used voucher number beside its field, anything
      // else on the tab once the dialog has closed and the receipt was read again.
      error={act.isError && !needsReload(act.error) ? financeProblem(act.error, action) : undefined}
      onClose={() => {
        // After an unclear failure the server may have acted: show what it holds now.
        if (act.isError) void reload();
        act.reset();
        onClose();
      }}
      onConfirm={submit}
    >
      <p>
        Phiếu <strong>{cash.receiptNumber}</strong>: {moneyLabel(cash.amount)} của{' '}
        {nameOf(cash.donorName)}, người nhận tiền {nameOf(cash.collectedByName)}.
      </p>
      <p>
        {step === 'CONFIRM'
          ? 'Sau khi xác nhận, số tiền được cộng vào số đã thu của sự kiện. Cần ảnh hoặc tệp PDF minh chứng, ví dụ ảnh phiếu thu có chữ ký.'
          : step === 'REJECT'
            ? 'Phiếu bị từ chối không được cộng vào số đã thu và không sửa được nữa. Nếu ghi nhầm, hãy từ chối rồi ghi phiếu mới với số phiếu khác.'
            : `Đây là ghi nhận tiền đã trả lại người đóng góp ngoài hệ thống, không phải lệnh chuyển tiền. Còn có thể hoàn tối đa ${moneyLabel(refundable(cash))}.`}
      </p>
      {step === 'REFUND' && (
        <div className="finance-cash-fields">
          <label className="field" htmlFor={`${formId}-amount`}>
            Số tiền hoàn (đồng) *
            <MoneyInput
              id={`${formId}-amount`}
              label="Số tiền hoàn (đồng) *"
              invalid={Boolean(problems.amount)}
              error={problems.amount}
              errorId={`${formId}-amount-problem`}
              value={refund.amount}
              disabled={pending}
              onChange={(value) => setRefundField('amount', value)}
            />
          </label>
          <div className="field">
            <DateTimeField
              label="Ngày giờ trả lại (giờ Việt Nam) *"
              id={`${formId}-occurredAt`}
              invalid={Boolean(problems.occurredAt)}
              describedBy={described('occurredAt')['aria-describedby']}
              value={refund.occurredAt}
              disabled={pending}
              onChange={(value) => setRefundField('occurredAt', value)}
            />
            {fieldProblem('occurredAt')}
          </div>
          <label className="field finance-cash-wide" htmlFor={`${formId}-reference`}>
            Số chứng từ hoàn tiền *
            <input
              id={`${formId}-reference`}
              {...described('reference')}
              className="input"
              maxLength={128}
              autoComplete="off"
              placeholder="Ví dụ: PH-20261125-001"
              value={refund.reference}
              disabled={pending}
              onChange={(event) => setRefundField('reference', oneLine(event.target.value))}
            />
            {fieldProblem('reference')}
          </label>
        </div>
      )}
      <label className="field" htmlFor={`${formId}-reason`}>
        {step === 'CONFIRM'
          ? 'Ghi chú xác nhận *'
          : step === 'REJECT'
            ? 'Lý do từ chối *'
            : 'Lý do hoàn tiền *'}
        <textarea
          id={`${formId}-reason`}
          {...described('reason')}
          className="textarea"
          rows={2}
          maxLength={2000}
          placeholder={step === 'REJECT' ? 'Ví dụ: Phiếu ghi nhầm số tiền.' : undefined}
          value={step === 'REFUND' ? refund.reason : reason}
          disabled={pending}
          onKeyDown={(key) => {
            if (key.key === 'Enter') key.preventDefault();
          }}
          onChange={(event) =>
            step === 'REFUND'
              ? setRefundField('reason', oneLine(event.target.value))
              : setReason(oneLine(event.target.value))
          }
        />
        {fieldProblem('reason')}
      </label>
      {withProof && (
        <div className="field">
          <label htmlFor={`${formId}-file`}>
            {step === 'CONFIRM' ? 'Minh chứng đã nhận tiền *' : 'Minh chứng đã trả lại tiền *'}
          </label>
          <input
            id={`${formId}-file`}
            {...described('file')}
            className="finance-cash-file"
            type="file"
            accept={proofMimes.join(',')}
            disabled={pending}
            onChange={(event) => {
              const chosen = event.target.files?.[0] ?? null;
              attempt.current = null;
              setFile(chosen);
              setProblems((current) => ({
                ...current,
                file: chosen ? (proofFileProblem(chosen) ?? undefined) : undefined,
              }));
            }}
          />
          <small className="finance-cash-hint">
            {file
              ? `${file.name} · ${sizeLabel(file.size)}`
              : 'Ảnh JPEG, PNG, WebP hoặc tệp PDF, tối đa 5 MB. Tệp chỉ chủ dòng họ và người đóng góp xem được.'}
          </small>
          {fieldProblem('file')}
        </div>
      )}
    </ConfirmDialog>
  );
}
