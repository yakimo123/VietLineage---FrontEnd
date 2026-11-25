import { useEffect, useId, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { WorkspaceProblem } from '@/features/backend-workspace/WorkspaceStates';
import { moneyLabel } from '@/features/backend-donations/model';
import {
  checkPlanDraft,
  draftOf,
  draftTotal,
  itemAmount,
  MAX_ITEMS,
  MAX_MONEY,
  newItem,
  type DraftProblems,
  type Environment,
  type ItemDraft,
  type Plan,
  type PlanDraft,
  type PlanInput,
} from './model';
import { environmentLabels, financeProblem, needsReload, workStateLabels } from './finance-text';
import { eventFinanceRepository as repository } from './repository';
import { useAssigneeOptions, useBankMode } from './queries';

const limit = BigInt(MAX_MONEY);
const amountLabel = (value: bigint | null) =>
  value === null ? '—' : value > limit ? 'Vượt giới hạn' : moneyLabel(Number(value));
/** What the owner typed, without the row keys the screen adds. */
const typed = (draft: PlanDraft) =>
  JSON.stringify([
    draft.name,
    draft.purpose,
    draft.environment,
    draft.items.map((item) => [
      item.name,
      item.description,
      item.quantity,
      item.unitCost,
      item.assigneeId,
    ]),
  ]);

function bankHint(mode: { enabled: boolean; environment: Environment } | undefined) {
  if (!mode) return 'Chỉ chọn “Thử nghiệm” khi chạy thử; số liệu thử nghiệm không phải tiền thật.';
  if (!mode.enabled)
    return 'Dòng họ chưa bật SePay: khoản chuyển khoản tự khai được tính là tiền thật, nên chọn “Tiền thật” nếu sẽ kêu gọi đóng góp.';
  return mode.environment === 'SANDBOX'
    ? 'Kết nối SePay của dòng họ đang ở chế độ thử nghiệm: chọn “Thử nghiệm” để mở đợt đóng góp qua ngân hàng cho sự kiện này.'
    : 'Kết nối SePay của dòng họ nhận tiền thật: chọn “Tiền thật” để mở đợt đóng góp qua ngân hàng cho sự kiện này.';
}

/** Create a draft plan, or rewrite every item of one. Amounts are whole đồng; the server totals. */
export function PlanEditor({
  clanId,
  eventId,
  base,
  latest,
  onSaved,
  onClose,
  reload,
}: {
  clanId: number;
  eventId: number;
  /** The plan as it was when editing began; `null` to create one. */
  base: Plan | null;
  /** The plan as the server has it now, read again after a refusal. */
  latest: Plan | null | undefined;
  onSaved: (created: boolean) => Promise<void>;
  onClose: () => void;
  reload: () => void;
}) {
  const formId = useId();
  const [initial] = useState(() => draftOf(base));
  const [draft, setDraft] = useState(initial);
  /** The plan version this save applies to; `null` creates the plan. */
  const [target, setTarget] = useState<number | null>(base ? base.version : null);
  const [tried, setTried] = useState(false);
  const [refusal, setRefusal] = useState<unknown>(null);
  /** After a refusal, the version that was refused while the plan is read again. */
  const [stale, setStale] = useState<{ target: number | null } | null>(null);
  const [rebased, setRebased] = useState(false);
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const bank = useBankMode(clanId);
  const accounts = useAssigneeOptions(clanId);
  const suggested: Environment | null = bank.data
    ? bank.data.enabled
      ? bank.data.environment
      : 'LIVE'
    : null;
  const environment = draft.environment ?? suggested;
  const checked = checkPlanDraft({ ...draft, environment });
  const problems: DraftProblems = tried && !checked.ok ? checked.problems : { item: {} };
  const total = draftTotal(draft.items);
  // Approved elsewhere while this form was open: nothing here can be saved any more.
  const locked = latest != null && latest.state !== 'DRAFT';
  const save = useMutation({
    mutationFn: (input: PlanInput) =>
      target === null
        ? repository.createPlan(clanId, eventId, input)
        : repository.updatePlan(clanId, eventId, target, input),
    // Pending until the saved plan has been read again, so the form never closes onto old data.
    onSuccess: async () => {
      guard.markClean();
      await onSaved(target === null);
    },
    onError: (error) => {
      setRefusal(financeProblem(error, target === null ? 'create' : 'update'));
      if (needsReload(error)) {
        setStale({ target });
        reload();
      }
    },
  });
  const dirty = typed(draft) !== typed(initial);
  const guard = useUnsavedChanges({
    dirty,
    pending: save.isPending,
    description: 'Dự toán chưa được lưu. Rời trang sẽ bỏ các thông tin đã nhập.',
  });
  // Once the newer draft has arrived, the next save, if the owner chooses it, applies what they
  // typed to the plan as it is now. Nothing is sent without that second press.
  useEffect(() => {
    if (!stale || !latest || latest.state !== 'DRAFT' || latest.version === stale.target) return;
    setTarget(latest.version);
    setRebased(true);
    setStale(null);
  }, [stale, latest]);
  useEffect(() => {
    if (!focusKey) return;
    document.getElementById(`${formId}-${focusKey}-name`)?.focus();
    setFocusKey(null);
  }, [focusKey, formId]);
  const set = <K extends keyof PlanDraft>(key: K, value: PlanDraft[K]) =>
    setDraft((previous) => ({ ...previous, [key]: value }));
  const setItem = (key: string, patch: Partial<ItemDraft>) =>
    setDraft((previous) => ({
      ...previous,
      items: previous.items.map((item) => (item.key === key ? { ...item, ...patch } : item)),
    }));
  const options = accounts.data?.pages.flatMap((page) => page.content) ?? [];
  const resetsProgress = base?.items.some((item) => item.workState !== 'TODO') ?? false;
  const busy = save.isPending;
  return (
    <section
      className="card event-detail-section finance-plan finance-editor"
      aria-labelledby={`${formId}-title`}
    >
      <h2 id={`${formId}-title`}>{base ? 'Sửa dự toán nháp' : 'Lập kế hoạch & dự toán'}</h2>
      <p className="finance-editor-intro">
        Dự trù các hạng mục trước khi kêu gọi đóng góp. Tiền tính bằng đồng, số nguyên; tổng dự toán
        được tính lại khi lưu.
      </p>
      <form
        className="finance-editor-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          setTried(true);
          setRefusal(null);
          setStale(null);
          setRebased(false);
          if (!checked.ok || locked || busy) return;
          save.mutate(checked.input);
        }}
      >
        <fieldset className="finance-editor-fields" disabled={busy}>
          <label className="field" htmlFor={`${formId}-name`}>
            Tên kế hoạch *
            <input
              id={`${formId}-name`}
              className="input"
              value={draft.name}
              maxLength={255}
              autoComplete="off"
              aria-invalid={problems.name ? true : undefined}
              aria-describedby={problems.name ? `${formId}-name-error` : undefined}
              placeholder="Ví dụ: Kế hoạch giỗ cụ tổ năm 2027"
              onChange={(event) => set('name', event.target.value)}
            />
            {problems.name && (
              <span id={`${formId}-name-error`} className="field-error">
                {problems.name}
              </span>
            )}
          </label>
          <fieldset className="finance-environment" aria-describedby={`${formId}-environment-hint`}>
            <legend>Loại tiền *</legend>
            <div className="finance-environment-options">
              {(['LIVE', 'SANDBOX'] as const).map((value) => (
                <label key={value}>
                  <input
                    type="radio"
                    name={`${formId}-environment`}
                    value={value}
                    checked={environment === value}
                    onChange={() => set('environment', value)}
                  />
                  {environmentLabels[value]}
                </label>
              ))}
            </div>
            <small id={`${formId}-environment-hint`}>{bankHint(bank.data)}</small>
            {problems.environment && <span className="field-error">{problems.environment}</span>}
          </fieldset>
          <label className="field finance-editor-wide" htmlFor={`${formId}-purpose`}>
            Mục đích *
            <textarea
              id={`${formId}-purpose`}
              className="textarea"
              rows={2}
              value={draft.purpose}
              maxLength={2000}
              aria-invalid={problems.purpose ? true : undefined}
              aria-describedby={problems.purpose ? `${formId}-purpose-error` : undefined}
              placeholder="Ví dụ: Tổ chức giỗ, mời con cháu các chi về dâng hương."
              // One paragraph: the server keeps no line breaks.
              onKeyDown={(event) => {
                if (event.key === 'Enter') event.preventDefault();
              }}
              onChange={(event) => set('purpose', event.target.value.replace(/[\r\n\t]+/g, ' '))}
            />
            {problems.purpose && (
              <span id={`${formId}-purpose-error`} className="field-error">
                {problems.purpose}
              </span>
            )}
          </label>
        </fieldset>
        <h3 className="finance-editor-subtitle">Hạng mục dự toán</h3>
        <div className="finance-item-grid finance-item-head" aria-hidden="true">
          <span>Hạng mục</span>
          <span>Số lượng</span>
          <span>Đơn giá (đ)</span>
          <span>Người phụ trách</span>
          <span>Thành tiền</span>
          <span />
        </div>
        <ol className="finance-item-rows">
          {draft.items.map((item, index) => {
            const found = problems.item[item.key] ?? {};
            const number = index + 1;
            const listed = options.some((account) => account.userId === item.assigneeId);
            return (
              <li key={item.key} className="finance-item-grid finance-item-row">
                <div className="finance-item-name">
                  <input
                    id={`${formId}-${item.key}-name`}
                    className="input"
                    aria-label={`Tên hạng mục ${number}`}
                    value={item.name}
                    maxLength={255}
                    autoComplete="off"
                    disabled={busy}
                    aria-invalid={found.name ? true : undefined}
                    placeholder="Ví dụ: Mâm cỗ"
                    onChange={(event) => setItem(item.key, { name: event.target.value })}
                  />
                  {found.name && <span className="field-error">{found.name}</span>}
                  <input
                    className="input finance-item-description"
                    aria-label={`Mô tả hạng mục ${number}`}
                    value={item.description}
                    maxLength={2000}
                    autoComplete="off"
                    disabled={busy}
                    aria-invalid={found.description ? true : undefined}
                    placeholder="Mô tả (không bắt buộc)"
                    onChange={(event) => setItem(item.key, { description: event.target.value })}
                  />
                  {found.description && <span className="field-error">{found.description}</span>}
                </div>
                <div>
                  <input
                    className="input finance-number"
                    aria-label={`Số lượng hạng mục ${number}`}
                    inputMode="numeric"
                    autoComplete="off"
                    value={item.quantity}
                    disabled={busy}
                    aria-invalid={found.quantity ? true : undefined}
                    onChange={(event) =>
                      setItem(item.key, {
                        quantity: event.target.value.replace(/\D/g, '').slice(0, 7),
                      })
                    }
                  />
                  {found.quantity && <span className="field-error">{found.quantity}</span>}
                </div>
                <div>
                  <input
                    className="input finance-number"
                    aria-label={`Đơn giá hạng mục ${number}`}
                    inputMode="numeric"
                    autoComplete="off"
                    value={item.unitCost}
                    placeholder="0"
                    disabled={busy}
                    aria-invalid={found.unitCost ? true : undefined}
                    onChange={(event) =>
                      setItem(item.key, {
                        unitCost: event.target.value.replace(/\D/g, '').slice(0, 12),
                      })
                    }
                  />
                  {found.unitCost && <span className="field-error">{found.unitCost}</span>}
                </div>
                <select
                  className="select"
                  aria-label={`Người phụ trách hạng mục ${number}`}
                  value={item.assigneeId ?? ''}
                  disabled={busy}
                  onChange={(event) =>
                    setItem(item.key, {
                      assigneeId: event.target.value ? Number(event.target.value) : null,
                    })
                  }
                >
                  <option value="">Chưa giao</option>
                  {item.assigneeId != null && !listed && (
                    <option value={item.assigneeId}>
                      {item.assigneeName || 'Tài khoản đã được giao'}
                    </option>
                  )}
                  {options.map((account) => (
                    <option key={account.userId} value={account.userId}>
                      {account.fullName}
                    </option>
                  ))}
                </select>
                <output
                  className="finance-item-amount"
                  aria-label={`Thành tiền hạng mục ${number}`}
                >
                  {amountLabel(itemAmount(item))}
                </output>
                <button
                  type="button"
                  className="icon-button finance-item-remove"
                  aria-label={`Bỏ hạng mục ${number}`}
                  title="Bỏ hạng mục"
                  disabled={busy || draft.items.length === 1}
                  onClick={() =>
                    set(
                      'items',
                      draft.items.filter((row) => row.key !== item.key),
                    )
                  }
                >
                  <Trash2 size={17} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ol>
        {problems.items && <p className="field-error">{problems.items}</p>}
        {accounts.isError && (
          <WorkspaceProblem
            error={accounts.error}
            scope="danh sách người phụ trách"
            compact
            retry={() => void accounts.refetch()}
          />
        )}
        <div className="finance-editor-more">
          <button
            type="button"
            className="button button-secondary"
            disabled={busy || draft.items.length >= MAX_ITEMS}
            onClick={() => {
              const item = newItem();
              set('items', [...draft.items, item]);
              setFocusKey(item.key);
            }}
          >
            <Plus size={16} aria-hidden="true" />
            Thêm hạng mục
          </button>
          {accounts.hasNextPage && (
            <button
              type="button"
              className="button button-secondary"
              disabled={busy || accounts.isFetchingNextPage}
              onClick={() => void accounts.fetchNextPage()}
            >
              {accounts.isFetchingNextPage ? 'Đang tải…' : 'Xem thêm người phụ trách'}
            </button>
          )}
          <p className="finance-editor-total" aria-live="polite">
            Tổng dự toán <strong>{amountLabel(total)}</strong>
          </p>
        </div>
        {problems.total && <p className="field-error finance-total-error">{problems.total}</p>}
        <p className="finance-editor-note">
          Lưu xong vẫn là bản nháp: chỉ chủ dòng họ thấy cho tới khi duyệt. Dự toán đã duyệt sẽ được
          khóa, không sửa được nữa.
          {resetsProgress &&
            ` Lưu sẽ đặt lại tiến độ của mọi hạng mục về “${workStateLabels.TODO}”.`}
        </p>
        {locked && (
          <p className="notice api-notice-muted" role="status">
            Kế hoạch vừa được duyệt ở nơi khác nên không sửa được nữa. Hãy hủy để xem bản mới nhất.
          </p>
        )}
        {refusal ? <WorkspaceProblem error={refusal} scope="kế hoạch" compact /> : null}
        {rebased && latest?.state === 'DRAFT' && !save.isPending && (
          <p className="notice" role="status">
            Bấm “Lưu dự toán nháp” lần nữa để ghi nội dung bạn đang nhập lên bản mới nhất, hoặc
            “Hủy” để xem bản mới nhất.
          </p>
        )}
        <div className="inline-actions finance-editor-actions">
          <button type="submit" className="button button-primary" disabled={busy || locked}>
            {busy ? 'Đang lưu…' : 'Lưu dự toán nháp'}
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
