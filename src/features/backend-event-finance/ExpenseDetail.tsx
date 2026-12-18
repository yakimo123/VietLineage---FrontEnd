import { useId, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import {
  ArrowLeft,
  Ban,
  CheckCircle2,
  Pencil,
  RotateCcw,
  Send,
  Wallet,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/shared/ui';
import { ConfirmDialog } from '@/features/backend-workspace/ConfirmDialog';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { formatServerDateTime } from '@/features/backend-clan/model';
import { vietnamWallClock } from '@/features/backend-events/model';
import { moneyLabel } from '@/features/backend-donations/model';
import {
  checkPaymentDraft,
  checkReturnDraft,
  proofFileProblem,
  proofMimes,
  requiredLine,
  returnable,
  type Expense,
  type ExpenseReport,
  type ExpenseState,
  type PaymentDraft,
  type PaymentInput,
  type Plan,
  type ReturnDraft,
  type ReturnInput,
} from './model';
import {
  duplicateReference,
  expenseStateLabels,
  financeProblem,
  needsReload,
  payMethodLabels,
  type ExpenseAction,
} from './finance-text';
import { readyProof, startProof, type ProofAttempt } from './cash-proof';
import { suggestFinanceReference } from './finance-reference';
import { eventFinanceRepository as repository } from './repository';
import { useExpense, useReloadFinance } from './queries';
import { ExpenseForm } from './ExpenseForm';
import { ProofFiles, sizeLabel } from './ProofFiles';
import { oneLine } from './CashReceipt';
import { DateTimeField } from '@/features/backend-common/DateTimeField';
import { MoneyInput } from '@/shared/ui/MoneyInput';

type Step = 'SUBMIT' | 'APPROVE' | 'REJECT' | 'CANCEL' | 'RECORD_PAYMENT' | 'RECORD_RETURN';
const actionOf: Record<Step, ExpenseAction> = {
  SUBMIT: 'expense-submit',
  APPROVE: 'expense-approve',
  REJECT: 'expense-reject',
  CANCEL: 'expense-cancel',
  RECORD_PAYMENT: 'expense-pay',
  RECORD_RETURN: 'expense-return',
};
export const expenseTone: Record<ExpenseState, 'green' | 'gold' | 'neutral'> = {
  DRAFT: 'neutral',
  SUBMITTED: 'gold',
  APPROVED: 'gold',
  REJECTED: 'neutral',
  CANCELLED: 'neutral',
  PAID: 'green',
};
export const itemNameOf = (plan: Plan, itemId: number) =>
  plan.items.find((item) => item.id === itemId)?.name ?? 'Hạng mục không còn trong dự toán';
/** A description fits a message or a file label without carrying all of its 2000 characters. */
export const shortOf = (text: string) => (text.length > 60 ? `${text.slice(0, 59)}…` : text);
const when = (value?: string | null) => formatServerDateTime(value, 'vietnam') ?? 'Chưa rõ';
const reasonLabelOf: Record<ExpenseState, string> = {
  DRAFT: 'Lý do bị từ chối lần trước',
  SUBMITTED: 'Lý do bị từ chối lần trước',
  APPROVED: 'Ghi chú khi duyệt',
  PAID: 'Ghi chú khi duyệt',
  REJECTED: 'Lý do từ chối',
  CANCELLED: 'Lý do hủy',
};

/**
 * One expense: what it pays for, against which budget item, by which source, and its evidence.
 * The owner moves it DRAFT → SUBMITTED → APPROVED (money held) → PAID with a proof (only then
 * spent), sends it back with REJECT, releases it with CANCEL, and records money returned with a
 * new proof. A member reads an approved or paid one without payee, voucher, reasons or files.
 */
export function ExpenseDetail({
  clanId,
  eventId,
  plan,
  expenseId,
  owner,
  report,
  onBack,
  onDone,
  onRefused,
}: {
  clanId: number;
  eventId: number;
  plan: Plan;
  expenseId: number;
  owner: boolean;
  report?: ExpenseReport;
  onBack: () => void;
  onDone: (message: string) => void;
  onRefused: (problem: unknown) => void;
}) {
  const query = useExpense(clanId, eventId, expenseId);
  const reload = useReloadFinance(clanId, eventId);
  const [asking, setAsking] = useState<{ step: Step; expense: Expense } | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const back = (
    <button type="button" className="button button-secondary finance-cash-back" onClick={onBack}>
      <ArrowLeft size={16} aria-hidden="true" />
      Danh sách khoản chi
    </button>
  );
  if (query.isPending) return <WorkspaceSkeleton rows={3} label="Đang tải khoản chi…" />;
  if (query.isError)
    return (
      <div className="finance-cash-detail">
        {back}
        <WorkspaceProblem
          error={query.error}
          scope="khoản chi này"
          retry={() => void query.refetch()}
        />
      </div>
    );
  const expense = query.data;
  const tools = owner && plan.state !== 'SETTLED';
  const left = returnable(expense);
  const item = itemNameOf(plan, expense.budgetItemId);
  if (editing)
    return (
      <ExpenseForm
        clanId={clanId}
        eventId={eventId}
        plan={plan}
        expense={expense}
        report={report}
        reloading={query.isFetching}
        reload={() => void reload()}
        onClose={() => setEditing(false)}
        onSaved={async (_, input) => {
          await reload();
          setEditing(false);
          onDone(
            `Đã lưu khoản chi “${shortOf(input.description)}”: đang là bản nháp, chưa giữ tiền; trình duyệt lại khi đã sẵn sàng.`,
          );
        }}
      />
    );
  const ask = (step: Step) => {
    onRefused(null);
    setAsking({ step, expense });
    setDialogOpen(true);
  };
  const edit = () => {
    onRefused(null);
    setEditing(true);
  };
  const cancel = (
    <button type="button" className="button button-secondary" onClick={() => ask('CANCEL')}>
      <Ban size={16} aria-hidden="true" />
      Hủy khoản chi
    </button>
  );
  const note: Record<ExpenseState, string> = {
    DRAFT: 'Bản nháp chưa giữ tiền. Trình duyệt khi đã sẵn sàng.',
    SUBMITTED: 'Đang chờ duyệt, chưa giữ tiền. Khi duyệt, số tiền được giữ lại cho khoản chi này.',
    APPROVED: `Đã duyệt: ${moneyLabel(expense.amount)} đang được giữ cho khoản chi này, chưa tính là đã chi.${
      owner ? ' Khi đã trả tiền, ghi nhận đã chi kèm ảnh hoặc tệp minh chứng.' : ''
    }`,
    REJECTED: 'Bị từ chối, không giữ tiền. Sửa lại rồi trình duyệt lại, hoặc hủy khoản chi.',
    CANCELLED: 'Đã hủy: không giữ tiền và không tính vào số đã chi.',
    PAID: 'Đã chi: số tiền được tính vào số đã chi của sự kiện.',
  };
  return (
    <article className="finance-cash-detail" aria-labelledby={`expense-${expense.id}-title`}>
      {back}
      <div className="finance-plan-head">
        <div className="finance-plan-title">
          <h3 id={`expense-${expense.id}-title`}>{expense.description}</h3>
          <div className="finance-plan-badges">
            <Badge tone={expenseTone[expense.state]}>{expenseStateLabels[expense.state]}</Badge>
            {expense.returnedAmount > 0 && (
              <Badge tone="neutral">
                {left ? `Đã thu hồi ${moneyLabel(expense.returnedAmount)}` : 'Đã thu hồi hết'}
              </Badge>
            )}
          </div>
        </div>
        {tools && expense.state !== 'CANCELLED' && (expense.state !== 'PAID' || left > 0) && (
          <div className="inline-actions">
            {expense.state === 'DRAFT' && (
              <>
                <button
                  type="button"
                  className="button button-primary"
                  onClick={() => ask('SUBMIT')}
                >
                  <Send size={16} aria-hidden="true" />
                  Trình duyệt
                </button>
                <button type="button" className="button button-secondary" onClick={edit}>
                  <Pencil size={16} aria-hidden="true" />
                  Sửa
                </button>
                {cancel}
              </>
            )}
            {expense.state === 'SUBMITTED' && (
              <>
                <button
                  type="button"
                  className="button button-primary"
                  onClick={() => ask('APPROVE')}
                >
                  <CheckCircle2 size={16} aria-hidden="true" />
                  Duyệt chi
                </button>
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => ask('REJECT')}
                >
                  <XCircle size={16} aria-hidden="true" />
                  Từ chối
                </button>
                {cancel}
              </>
            )}
            {expense.state === 'APPROVED' && (
              <>
                <button
                  type="button"
                  className="button button-primary"
                  onClick={() => ask('RECORD_PAYMENT')}
                >
                  <Wallet size={16} aria-hidden="true" />
                  Ghi nhận đã chi
                </button>
                {cancel}
              </>
            )}
            {expense.state === 'REJECTED' && (
              <>
                <button type="button" className="button button-primary" onClick={edit}>
                  <Pencil size={16} aria-hidden="true" />
                  Sửa lại
                </button>
                {cancel}
              </>
            )}
            {expense.state === 'PAID' && (
              <button
                type="button"
                className="button button-secondary"
                onClick={() => ask('RECORD_RETURN')}
              >
                <RotateCcw size={16} aria-hidden="true" />
                Ghi nhận thu hồi
              </button>
            )}
          </div>
        )}
      </div>
      <p className="finance-plan-note">{note[expense.state]}</p>
      <dl className="finance-cash-facts">
        <div>
          <dt>Số tiền</dt>
          <dd className="finance-number">{moneyLabel(expense.amount)}</dd>
        </div>
        <div>
          <dt>Hạng mục</dt>
          <dd>{item}</dd>
        </div>
        <div>
          <dt>Hình thức chi</dt>
          <dd>{payMethodLabels[expense.method]}</dd>
        </div>
        {owner && (
          <div>
            <dt>Người nhận tiền</dt>
            <dd>{expense.payee || 'Chưa ghi'}</dd>
          </div>
        )}
        {expense.approvedAt && (
          <div>
            <dt>Ngày duyệt</dt>
            <dd>{when(expense.approvedAt)}</dd>
          </div>
        )}
        {expense.paidAt && (
          <div>
            <dt>Ngày chi</dt>
            <dd>{when(expense.paidAt)}</dd>
          </div>
        )}
        {owner && expense.paymentReference && (
          <div>
            <dt>Số chứng từ chi</dt>
            <dd>{expense.paymentReference}</dd>
          </div>
        )}
        {expense.returnedAmount > 0 && (
          <div>
            <dt>Đã thu hồi</dt>
            <dd className="finance-number">
              {moneyLabel(expense.returnedAmount)}
              {left > 0 && <small> · còn {moneyLabel(left)}</small>}
            </dd>
          </div>
        )}
        {owner && expense.decisionReason && (
          <div className="finance-cash-wide">
            <dt>{reasonLabelOf[expense.state]}</dt>
            <dd>{expense.decisionReason}</dd>
          </div>
        )}
      </dl>
      {owner ? (
        <ProofFiles
          clanId={clanId}
          eventId={eventId}
          proofIds={expense.proofIds}
          subject={`khoản chi “${shortOf(expense.description)}”`}
          fileStem={`khoan-chi-${expense.id}`}
          headingId={`expense-${expense.id}-proofs`}
          empty={
            expense.state === 'DRAFT' ||
            expense.state === 'SUBMITTED' ||
            expense.state === 'APPROVED'
              ? 'Chưa có minh chứng: tệp được tải lên khi ghi nhận đã chi.'
              : 'Khoản chi không có tệp minh chứng.'
          }
        />
      ) : (
        <p className="finance-plan-note">
          Người nhận tiền, số chứng từ, lý do duyệt và minh chứng chỉ chủ dòng họ xem được.
        </p>
      )}
      {asking && (
        <ExpenseActionDialog
          key={`${asking.step}-${asking.expense.id}-${asking.expense.version}`}
          clanId={clanId}
          eventId={eventId}
          step={asking.step}
          expense={asking.expense}
          item={item}
          report={report}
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
  SUBMIT: 'Trình duyệt theo dự toán',
  APPROVE: 'Duyệt chi theo dự toán',
  REJECT: '',
  CANCEL: '',
  RECORD_PAYMENT: 'Đã thanh toán theo hóa đơn',
  RECORD_RETURN: 'Nhận lại tiền chi thừa',
};
const titles: Record<Step, string> = {
  SUBMIT: 'Trình duyệt khoản chi?',
  APPROVE: 'Duyệt khoản chi?',
  REJECT: 'Từ chối khoản chi?',
  CANCEL: 'Hủy khoản chi?',
  RECORD_PAYMENT: 'Ghi nhận đã chi?',
  RECORD_RETURN: 'Ghi nhận thu hồi tiền chi?',
};
const confirmLabels: Record<Step, string> = {
  SUBMIT: 'Trình duyệt',
  APPROVE: 'Duyệt chi',
  REJECT: 'Từ chối',
  CANCEL: 'Hủy khoản chi',
  RECORD_PAYMENT: 'Ghi nhận đã chi',
  RECORD_RETURN: 'Ghi nhận thu hồi',
};
const reasonLabels: Record<Step, string> = {
  SUBMIT: 'Ghi chú trình duyệt',
  APPROVE: 'Ghi chú duyệt',
  REJECT: 'Lý do từ chối',
  CANCEL: 'Lý do hủy',
  RECORD_PAYMENT: 'Ghi chú chi',
  RECORD_RETURN: 'Lý do thu hồi',
};
type Problems = Partial<Record<'amount' | 'reference' | 'occurredAt' | 'reason' | 'file', string>>;

function ExpenseActionDialog({
  clanId,
  eventId,
  step,
  expense,
  item,
  report,
  open,
  onClose,
  onDone,
  onRefused,
}: {
  clanId: number;
  eventId: number;
  step: Step;
  expense: Expense;
  item: string;
  report?: ExpenseReport;
  open: boolean;
  onClose: () => void;
  onDone: (message: string) => void;
  onRefused: (problem: unknown) => void;
}) {
  const formId = useId();
  const reload = useReloadFinance(clanId, eventId);
  const [reason, setReason] = useState(defaultReason[step]);
  const [file, setFile] = useState<File | null>(null);
  const [payment, setPayment] = useState<PaymentDraft>(() => {
    const occurredAt = vietnamWallClock(new Date()).slice(0, 16);
    return {
      reference:
        step === 'RECORD_PAYMENT' && expense.method === 'CASH'
          ? suggestFinanceReference('PC', occurredAt)
          : '',
      occurredAt,
      reason: defaultReason.RECORD_PAYMENT,
    };
  });
  const [back, setBack] = useState<ReturnDraft>(() => {
    const occurredAt = vietnamWallClock(new Date()).slice(0, 16);
    return {
      amount: String(returnable(expense)),
      reference:
        step === 'RECORD_RETURN' && expense.method === 'CASH'
          ? suggestFinanceReference('TH', occurredAt)
          : '',
      occurredAt,
      reason: defaultReason.RECORD_RETURN,
    };
  });
  const [problems, setProblems] = useState<Problems>({});
  // The evidence of this press and the next ones, until the file or the expense changes.
  const attempt = useRef<ProofAttempt | null>(null);
  const action = actionOf[step];
  const withProof = step === 'RECORD_PAYMENT' || step === 'RECORD_RETURN';
  const name = `“${shortOf(expense.description)}”`;
  const act = useMutation({
    mutationFn: async (input: {
      reason: string;
      payment?: PaymentInput;
      back?: ReturnInput;
      proof?: ProofAttempt;
    }) => {
      if (step === 'RECORD_PAYMENT' || step === 'RECORD_RETURN') {
        const proof = await readyProof(input.proof!);
        return step === 'RECORD_PAYMENT'
          ? repository.expenseAction(clanId, eventId, expense.id, expense.version, {
              action: 'RECORD_PAYMENT',
              proofId: proof.id,
              ...input.payment!,
            })
          : repository.expenseAction(clanId, eventId, expense.id, expense.version, {
              action: 'RECORD_RETURN',
              proofId: proof.id,
              ...input.back!,
            });
      }
      return repository.expenseAction(clanId, eventId, expense.id, expense.version, {
        action: step,
        reason: input.reason,
      });
    },
    // Pending until the expense and totals were read again, so the page never shows old data.
    onSuccess: async (_, input) => {
      attempt.current = null;
      await reload();
      onDone(
        step === 'SUBMIT'
          ? `Đã trình duyệt khoản chi ${name}. Khoản chi chờ duyệt, chưa giữ tiền.`
          : step === 'APPROVE'
            ? `Đã duyệt khoản chi ${name}: ${moneyLabel(expense.amount)} được giữ lại, chưa tính là đã chi.`
            : step === 'REJECT'
              ? `Đã từ chối khoản chi ${name}. Có thể sửa lại rồi trình duyệt lại.`
              : step === 'CANCEL'
                ? `Đã hủy khoản chi ${name}${
                    expense.state === 'APPROVED'
                      ? `; ${moneyLabel(expense.amount)} đang giữ đã được giải phóng`
                      : ''
                  }.`
                : step === 'RECORD_PAYMENT'
                  ? `Đã ghi nhận đã chi ${moneyLabel(expense.amount)} cho khoản chi ${name}.`
                  : `Đã ghi nhận thu hồi ${moneyLabel(input.back!.amount)} của khoản chi ${name}.`,
      );
    },
    onError: (error) => {
      // A voucher number the clan already used: the dialog, the file and its ready proof stay,
      // and only the number has to change.
      if (withProof && duplicateReference(error)) {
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
  const submit = () => {
    if (!open || pending) return;
    const found: Problems = {};
    const now = vietnamWallClock(new Date());
    let paymentInput: PaymentInput | undefined;
    let backInput: ReturnInput | undefined;
    let cleanReason = '';
    if (step === 'RECORD_PAYMENT') {
      const checked = checkPaymentDraft(payment, now);
      if (checked.ok) paymentInput = checked.input;
      else Object.assign(found, checked.problems);
    } else if (step === 'RECORD_RETURN') {
      const checked = checkReturnDraft(back, expense, now);
      if (checked.ok) backInput = checked.input;
      else Object.assign(found, checked.problems);
    } else {
      const line = requiredLine(reason, 2000, reasonLabels[step].toLowerCase());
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
        current && current.file === file && current.request.expectedVersion === expense.version
          ? current
          : startProof({
              clanId,
              eventId,
              expenseId: expense.id,
              expenseVersion: expense.version,
              purpose: step === 'RECORD_PAYMENT' ? 'EXPENSE_PAYMENT' : 'EXPENSE_RETURN',
              file: file!,
            });
      attempt.current = proof;
    }
    act.mutate({ reason: cleanReason, payment: paymentInput, back: backInput, proof });
  };
  const fieldProblem = (key: keyof Problems) =>
    problems[key] ? (
      <span id={`${formId}-${key}-problem`} className="field-error">
        {problems[key]}
      </span>
    ) : null;
  const described = (key: keyof Problems) => ({
    'aria-invalid': problems[key] ? true : undefined,
    'aria-describedby': problems[key] ? `${formId}-${key}-problem` : undefined,
  });
  const setPaymentField = (key: keyof PaymentDraft, value: string) =>
    setPayment((current) => ({ ...current, [key]: value }));
  const setBackField = (key: keyof ReturnDraft, value: string) =>
    setBack((current) => ({ ...current, [key]: value }));
  const method = payMethodLabels[expense.method].toLowerCase();
  const budget = report?.budgetItems.find((row) => row.id === expense.budgetItemId);
  const source = report?.[expense.method === 'CASH' ? 'cash' : 'bank'];
  const reasonValue =
    step === 'RECORD_PAYMENT' ? payment.reason : step === 'RECORD_RETURN' ? back.reason : reason;
  return (
    <ConfirmDialog
      open={open}
      title={titles[step]}
      confirmLabel={confirmLabels[step]}
      danger={step === 'REJECT' || step === 'CANCEL'}
      pending={pending}
      // A conflict is told where it belongs: a used voucher number beside its field, anything
      // else on the tab once the dialog has closed and the expense was read again.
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
        Khoản chi <strong>{expense.description}</strong>: {moneyLabel(expense.amount)}, {method},
        hạng mục {item}.
      </p>
      <p>
        {step === 'SUBMIT'
          ? 'Sau khi trình duyệt, khoản chi chờ duyệt và không sửa được nữa, trừ khi bị từ chối. Tiền chưa bị giữ.'
          : step === 'APPROVE'
            ? `Khi duyệt, ${moneyLabel(expense.amount)} được giữ lại từ ${method} của sự kiện, chưa tính là đã chi. Không duyệt được nếu vượt phần dự toán còn lại của hạng mục hoặc vượt số tiền có thể chi.`
            : step === 'REJECT'
              ? 'Khoản chi bị từ chối không giữ tiền; có thể sửa lại rồi trình duyệt lại.'
              : step === 'CANCEL'
                ? expense.state === 'APPROVED'
                  ? `Hủy sẽ giải phóng ${moneyLabel(expense.amount)} đang giữ cho khoản chi này. Khoản chi đã hủy không khôi phục được.`
                  : 'Khoản chi đã hủy không khôi phục được và không tính vào số đã chi.'
                : step === 'RECORD_PAYMENT'
                  ? `Đây là ghi nhận tiền đã trả cho người nhận ngoài hệ thống, không phải lệnh chuyển tiền. Sau khi ghi nhận, ${moneyLabel(expense.amount)} được tính là đã chi. Cần ảnh hoặc tệp PDF minh chứng, ví dụ hóa đơn hoặc biên nhận.`
                  : `Đây là ghi nhận tiền người nhận trả lại ngoài hệ thống, không phải lệnh chuyển tiền. Còn có thể thu hồi tối đa ${moneyLabel(returnable(expense))}.`}
      </p>
      {step === 'APPROVE' && budget && source && (
        <p className="finance-plan-note">
          Hạng mục “{item}” còn {moneyLabel(budget.remainingBudget)} chưa dùng; {method} có thể chi{' '}
          {moneyLabel(source.available)}.
        </p>
      )}
      {step === 'RECORD_PAYMENT' && (
        <div className="finance-cash-fields">
          <label className="field" htmlFor={`${formId}-reference`}>
            Số chứng từ chi *
            <input
              id={`${formId}-reference`}
              {...described('reference')}
              className="input"
              maxLength={128}
              autoComplete="off"
              placeholder="Ví dụ: PC-20261125-001"
              value={payment.reference}
              disabled={pending}
              onChange={(event) => setPaymentField('reference', oneLine(event.target.value))}
            />
            {fieldProblem('reference')}
          </label>
          <div className="field">
            <DateTimeField
              label="Ngày giờ chi (giờ Việt Nam) *"
              id={`${formId}-occurredAt`}
              invalid={Boolean(problems.occurredAt)}
              describedBy={described('occurredAt')['aria-describedby']}
              value={payment.occurredAt}
              disabled={pending}
              onChange={(value) => setPaymentField('occurredAt', value)}
            />
            {fieldProblem('occurredAt')}
          </div>
        </div>
      )}
      {step === 'RECORD_RETURN' && (
        <div className="finance-cash-fields">
          <label className="field" htmlFor={`${formId}-amount`}>
            Số tiền thu hồi (đồng) *
            <MoneyInput
              id={`${formId}-amount`}
              label="Số tiền thu hồi (đồng) *"
              invalid={Boolean(problems.amount)}
              error={problems.amount}
              errorId={`${formId}-amount-problem`}
              value={back.amount}
              disabled={pending}
              onChange={(value) => setBackField('amount', value)}
            />
          </label>
          <div className="field">
            <DateTimeField
              label="Ngày giờ nhận lại (giờ Việt Nam) *"
              id={`${formId}-occurredAt`}
              invalid={Boolean(problems.occurredAt)}
              describedBy={described('occurredAt')['aria-describedby']}
              value={back.occurredAt}
              disabled={pending}
              onChange={(value) => setBackField('occurredAt', value)}
            />
            {fieldProblem('occurredAt')}
          </div>
          <label className="field finance-cash-wide" htmlFor={`${formId}-reference`}>
            Số chứng từ thu hồi *
            <input
              id={`${formId}-reference`}
              {...described('reference')}
              className="input"
              maxLength={128}
              autoComplete="off"
              placeholder="Ví dụ: TH-20261125-001"
              value={back.reference}
              disabled={pending}
              onChange={(event) => setBackField('reference', oneLine(event.target.value))}
            />
            {fieldProblem('reference')}
          </label>
        </div>
      )}
      <label className="field" htmlFor={`${formId}-reason`}>
        {reasonLabels[step]} *
        <textarea
          id={`${formId}-reason`}
          {...described('reason')}
          className="textarea"
          rows={2}
          maxLength={2000}
          placeholder={
            step === 'REJECT'
              ? 'Ví dụ: Số tiền chưa khớp báo giá.'
              : step === 'CANCEL'
                ? 'Ví dụ: Không cần mua thêm hương hoa.'
                : undefined
          }
          value={reasonValue}
          disabled={pending}
          onKeyDown={(key) => {
            if (key.key === 'Enter') key.preventDefault();
          }}
          onChange={(event) => {
            const value = oneLine(event.target.value);
            if (step === 'RECORD_PAYMENT') setPaymentField('reason', value);
            else if (step === 'RECORD_RETURN') setBackField('reason', value);
            else setReason(value);
          }}
        />
        {fieldProblem('reason')}
      </label>
      {withProof && (
        <div className="field">
          <label htmlFor={`${formId}-file`}>
            {step === 'RECORD_PAYMENT' ? 'Minh chứng đã chi *' : 'Minh chứng đã nhận lại tiền *'}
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
              : 'Ảnh JPEG, PNG, WebP hoặc tệp PDF, tối đa 5 MB. Chỉ chủ dòng họ xem được tệp này.'}
          </small>
          {fieldProblem('file')}
        </div>
      )}
    </ConfirmDialog>
  );
}
