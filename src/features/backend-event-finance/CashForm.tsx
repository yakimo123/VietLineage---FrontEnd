import { useId, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { WorkspaceProblem } from '@/features/backend-workspace/WorkspaceStates';
import { vietnamWallClock } from '@/features/backend-events/model';
import { cashDateWarning, checkCashDraft, type CashDraft, type CashInput } from './model';
import { financeProblem, needsReload } from './finance-text';
import { eventFinanceRepository as repository } from './repository';
import { useAssigneeOptions } from './queries';
import { DateTimeField } from '@/features/backend-common/DateTimeField';
import { MoneyInput } from '@/shared/ui/MoneyInput';
import { suggestFinanceReference } from './finance-reference';

const empty = (): CashDraft => {
  const receivedAt = vietnamWallClock(new Date()).slice(0, 16);
  return {
    donorId: null,
    collectedById: null,
    receiptNumber: suggestFinanceReference('PT', receivedAt),
    amount: '',
    receivedAt,
    note: '',
  };
};
const oneLine = (value: string) => value.replace(/[\r\n\t]+/g, ' ');

/**
 * A cash receipt the owner writes for money handed over in person. It waits for confirmation and
 * is not counted yet; the owner may write it for anyone in the clan, themselves included.
 */
export function CashForm({
  clanId,
  eventId,
  planVersion,
  approvedAt,
  reloading,
  reload,
  onClose,
  onSaved,
}: {
  clanId: number;
  eventId: number;
  /** The plan as last read; a receipt carries the plan's version. */
  planVersion: number;
  approvedAt?: string | null;
  reloading: boolean;
  reload: () => void;
  onClose: () => void;
  onSaved: (cashId: number, input: CashInput) => Promise<void>;
}) {
  const formId = useId();
  const [initial] = useState(empty);
  const [draft, setDraft] = useState(initial);
  const [tried, setTried] = useState(false);
  const [refusal, setRefusal] = useState<unknown>(null);
  const accounts = useAssigneeOptions(clanId);
  const options = accounts.data?.pages.flatMap((page) => page.content) ?? [];
  const now = vietnamWallClock(new Date());
  const checked = checkCashDraft(draft, now, approvedAt);
  const dateWarning = cashDateWarning(draft.receivedAt, approvedAt);
  const problems = tried && !checked.ok ? checked.problems : {};
  const save = useMutation({
    mutationFn: (input: CashInput) => repository.createCash(clanId, eventId, planVersion, input),
    // Pending until the new receipt has been read again, so nothing shows old data.
    onSuccess: async (result, input) => {
      guard.markClean();
      await onSaved(result.resourceId, input);
    },
    onError: (error) => {
      setRefusal(financeProblem(error, 'cash-create'));
      if (needsReload(error)) reload();
    },
  });
  const dirty =
    JSON.stringify({ ...draft, receivedAt: '' }) !== JSON.stringify({ ...initial, receivedAt: '' });
  const guard = useUnsavedChanges({
    dirty,
    pending: save.isPending,
    description: 'Phiếu thu chưa được ghi. Rời trang sẽ bỏ các thông tin đã nhập.',
  });
  const busy = save.isPending;
  const set = <K extends keyof CashDraft>(key: K, value: CashDraft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));
  const field = (key: keyof CashDraft) => ({
    id: `${formId}-${key}`,
    'aria-invalid': problems[key] ? true : undefined,
    'aria-describedby': problems[key] ? `${formId}-${key}-problem` : undefined,
  });
  const problem = (key: keyof CashDraft) =>
    problems[key] ? (
      <span id={`${formId}-${key}-problem`} className="field-error">
        {problems[key]}
      </span>
    ) : null;
  const account = (key: 'donorId' | 'collectedById', label: string) => (
    <label className="field" htmlFor={`${formId}-${key}`}>
      {label} *
      <select
        {...field(key)}
        className="select"
        value={draft[key] ?? ''}
        disabled={busy || accounts.isPending}
        onChange={(event) => set(key, event.target.value ? Number(event.target.value) : null)}
      >
        <option value="">{accounts.isPending ? 'Đang tải danh sách…' : 'Chọn tài khoản'}</option>
        {options.map((option) => (
          <option key={option.userId} value={option.userId}>
            {option.fullName}
          </option>
        ))}
      </select>
      {problem(key)}
    </label>
  );
  return (
    <section className="finance-cash-form" aria-labelledby={`${formId}-title`}>
      <h3 id={`${formId}-title`}>Ghi phiếu thu tiền mặt</h3>
      <p className="finance-plan-note">
        Ghi lại khoản tiền mặt thành viên nộp trực tiếp. Phiếu mới chờ xác nhận và chưa được cộng
        vào số đã thu; tài khoản của bạn được ghi là người ghi nhận.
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
        {account('donorId', 'Người đóng góp')}
        <small>
          Hiện chỉ ghi nhận được người đóng góp có tài khoản trong dòng họ. Không chọn người khác để
          ghi thay.
        </small>
        {account('collectedById', 'Người nhận tiền')}
        <p className="muted finance-cash-wide">
          Danh sách gồm tài khoản đang hoạt động trong dòng họ. Người nộp chưa có tài khoản hoặc chỉ
          có hồ sơ gia phả có thể nhờ người đại diện đã có tài khoản. Ghi tên người thực tế nộp tiền
          vào Ghi chú.
        </p>
        {accounts.isError && (
          <div className="finance-cash-wide">
            <WorkspaceProblem
              error={accounts.error}
              scope="danh sách thành viên dòng họ"
              compact
              retry={() => void accounts.refetch()}
            />
          </div>
        )}
        {accounts.isSuccess && !options.length && (
          <p className="finance-plan-note finance-cash-wide" role="status">
            Chưa có tài khoản nào trong dòng họ để chọn.
          </p>
        )}
        {accounts.hasNextPage && (
          <div className="finance-cash-wide">
            <button
              type="button"
              className="button button-secondary"
              disabled={busy || accounts.isFetchingNextPage}
              onClick={() => void accounts.fetchNextPage()}
            >
              {accounts.isFetchingNextPage ? 'Đang tải…' : 'Xem thêm người trong dòng họ'}
            </button>
          </div>
        )}
        <label className="field" htmlFor={`${formId}-receiptNumber`}>
          Số phiếu thu *
          <input
            {...field('receiptNumber')}
            className="input"
            maxLength={128}
            autoComplete="off"
            placeholder="Ví dụ: PT-20261125-001"
            value={draft.receiptNumber}
            disabled={busy}
            onChange={(event) => set('receiptNumber', oneLine(event.target.value))}
          />
          {problem('receiptNumber')}
        </label>
        <label className="field" htmlFor={`${formId}-amount`}>
          Số tiền (đồng) *
          <MoneyInput
            id={field('amount').id}
            label="Số tiền (đồng) *"
            invalid={Boolean(problems.amount)}
            error={problems.amount}
            errorId={`${formId}-amount-problem`}
            placeholder="Ví dụ: 500.000"
            value={draft.amount}
            disabled={busy}
            onChange={(value) => set('amount', value)}
          />
        </label>
        <div className="field">
          <DateTimeField
            label="Ngày giờ nhận tiền (giờ Việt Nam) *"
            id={field('receivedAt').id}
            invalid={Boolean(problems.receivedAt)}
            describedBy={field('receivedAt')['aria-describedby']}
            value={draft.receivedAt}
            disabled={busy}
            onChange={(value) => set('receivedAt', value)}
          />
          {problem('receivedAt')}
          {dateWarning && !dateWarning.tooEarly && (
            <small role="status">{dateWarning.message}</small>
          )}
        </div>
        <label className="field finance-cash-wide" htmlFor={`${formId}-note`}>
          Ghi chú *
          <textarea
            {...field('note')}
            className="textarea"
            rows={2}
            maxLength={2000}
            placeholder="Ví dụ: Anh Hải nộp trực tiếp cho người nhận tại nhà thờ họ."
            value={draft.note}
            disabled={busy}
            onKeyDown={(key) => {
              if (key.key === 'Enter') key.preventDefault();
            }}
            onChange={(event) => set('note', oneLine(event.target.value))}
          />
          {problem('note')}
        </label>
        {refusal ? (
          <div className="finance-cash-wide">
            <WorkspaceProblem error={refusal} scope="phiếu thu" compact />
          </div>
        ) : null}
        <div className="inline-actions finance-cash-wide">
          <button type="submit" className="button button-primary" disabled={busy || reloading}>
            {busy ? 'Đang ghi…' : 'Ghi phiếu thu'}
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
