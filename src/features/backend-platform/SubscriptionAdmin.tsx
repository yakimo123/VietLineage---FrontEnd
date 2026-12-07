import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { ApiError } from '@/shared/api/client';
import { NativePager } from '@/features/backend-common';
import { PanelDialog } from '@/features/backend-workspace/PanelDialog';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { formatMoment } from '@/features/backend-subscription/model';
import {
  label as restorationLabel,
  modeLabels,
  quotaLabels,
  statusLabels as restorationStatusLabels,
} from '@/features/backend-restoration/model';
import {
  applicabilityLabels,
  changeReasonLabels,
  changeReasons,
  vnd,
  type AdminPlan,
  type EditablePlan,
  type ChangePreview,
  type ChangeReason,
  type PlanTerms,
  type PlatformSettings,
  type SettingsTerms,
} from './model';
import { planTermsProblem, platformRepository as repository } from './repository';
import {
  usePlanRevisions,
  usePlatformClanPlan,
  usePlatformCommand,
  usePlatformPlans,
  usePlatformRestorations,
  useRefreshPlatform,
  useSettingsRevisions,
} from './queries';
import { Table } from './ui';

const onOff = (value: boolean) => (value ? 'Bật' : 'Tắt');
const settingsLines: { key: keyof SettingsTerms; text: string; show: (v: never) => string }[] = [
  { key: 'freeMaxTrees', text: 'Gói miễn phí: số cây tối đa', show: (v: number) => `${v}` },
  { key: 'freeMaxMembers', text: 'Gói miễn phí: số hồ sơ tối đa', show: (v: number) => `${v}` },
  { key: 'newOrdersEnabled', text: 'Nhận đơn mua gói mới', show: onOff },
  { key: 'renewalsEnabled', text: 'Cho gia hạn cùng gói', show: onOff },
  {
    key: 'checkoutTtlMinutes',
    text: 'Thời hạn chờ thanh toán',
    show: (v: number) => `${v} phút`,
  },
  { key: 'retroRequestsEnabled', text: 'Nhận yêu cầu phục hồi ảnh AI', show: onOff },
] as never;
const planLines: { key: keyof PlanTerms; text: string; show: (v: never) => string }[] = [
  { key: 'name', text: 'Tên gói', show: (v: string) => v },
  { key: 'description', text: 'Mô tả', show: (v: string | null) => v || 'Không có' },
  { key: 'price', text: 'Giá', show: (v: number) => vnd(v) },
  { key: 'durationDays', text: 'Thời hạn', show: (v: number) => `${v} ngày` },
  { key: 'maxTrees', text: 'Số cây tối đa', show: (v: number) => `${v}` },
  { key: 'maxMembers', text: 'Số hồ sơ tối đa', show: (v: number) => `${v}` },
  { key: 'maxRetroRestorations', text: 'Lượt phục hồi ảnh', show: (v: number) => `${v}` },
  { key: 'saleEnabled', text: 'Bán gói', show: (v: boolean) => (v ? 'Đang bán' : 'Ngừng bán') },
] as never;

/** Old → new for every term that differs. */
function differences<T extends object>(
  lines: { key: keyof T; text: string; show: (v: never) => string }[],
  before: T,
  after: T,
) {
  return lines
    .filter(
      (line) =>
        JSON.stringify(before[line.key] ?? null) !== JSON.stringify(after[line.key] ?? null),
    )
    .map((line) => ({
      text: line.text,
      before: line.show(before[line.key] as never),
      after: line.show(after[line.key] as never),
    }));
}

/** Admin refusals worded for this screen (the shared wording speaks to buyers). */
function adminProblem(error: unknown, duplicateCode = false) {
  if (!(error instanceof ApiError)) return error;
  if (error.errorCode === 'SUBSCRIPTION_VERSION_CONFLICT')
    return new Error('Mục này vừa được người khác sửa. Hãy đóng hộp này và mở lại để xem bản mới.');
  if (error.errorCode === 'SUBSCRIPTION_ORDER_STATE_CONFLICT')
    return new Error(
      duplicateCode
        ? 'Mã gói này đã có. Hãy chọn mã khác.'
        : 'Thay đổi giảm hạn mức cần được xác nhận trước khi lưu.',
    );
  if (error.errorCode === 'SUBSCRIPTION_INVALID_REQUEST')
    return new Error('Thông tin chưa hợp lệ nên chưa được lưu. Hãy kiểm tra lại các ô đã nhập.');
  return error;
}

function ChangeFields({
  reason,
  note,
  onReason,
  onNote,
  disabled,
}: {
  reason: ChangeReason | '';
  note: string;
  onReason: (value: ChangeReason | '') => void;
  onNote: (value: string) => void;
  disabled: boolean;
}) {
  return (
    <div className="api-platform-form-grid">
      <label className="field">
        Lý do thay đổi
        <select
          className="select"
          value={reason}
          disabled={disabled}
          onChange={(event) => onReason(event.target.value as ChangeReason | '')}
        >
          <option value="">Chọn lý do</option>
          {changeReasons
            .filter((item) => item.code !== 'ROLLBACK')
            .map((item) => (
              <option key={item.code} value={item.code}>
                {item.label}
              </option>
            ))}
        </select>
      </label>
      <label className="field">
        Ghi chú (không bắt buộc)
        <input
          className="input"
          maxLength={500}
          value={note}
          disabled={disabled}
          onChange={(event) => onNote(event.target.value)}
        />
      </label>
    </div>
  );
}

function Review({
  changes,
  preview,
  children,
}: {
  changes: { text: string; before: string; after: string }[];
  preview?: ChangePreview | null;
  children?: ReactNode;
}) {
  return (
    <div className="api-platform-review">
      {changes.length ? (
        <>
          <h3>Sẽ thay đổi</h3>
          <ul>
            {changes.map((change) => (
              <li key={change.text}>
                <span>{change.text}</span>
                <strong>
                  {change.before} → {change.after}
                </strong>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="api-platform-note">Không có gì khác với bản đang dùng.</p>
      )}
      {preview?.applicability && (
        <p className="api-platform-note">
          {applicabilityLabels[preview.applicability] ?? 'Áp dụng cho các thao tác từ nay.'}
        </p>
      )}
      {children}
    </div>
  );
}

/** Lowering the free limits needs the administrator's explicit consent before saving. */
function ReductionConsent({
  preview,
  checked,
  disabled,
  onChange,
}: {
  preview: ChangePreview;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}) {
  if (!preview.acknowledgementRequired) return null;
  return (
    <>
      <p className="api-platform-warning-box" role="note">
        {preview.affectedClans > 0
          ? `Hạn mức gói miễn phí giảm. ${preview.affectedClans} dòng họ đang dùng gói miễn phí vượt hạn mức mới: dữ liệu cũ được giữ nhưng không thêm được cây hoặc hồ sơ mới cho tới khi giảm bớt hoặc mua gói.`
          : 'Hạn mức gói miễn phí giảm. Hiện chưa có dòng họ nào dùng gói miễn phí vượt hạn mức mới.'}
      </p>
      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
        />
        <span>Tôi hiểu và vẫn giảm hạn mức.</span>
      </label>
    </>
  );
}

const number = (text: string) => (/^\d{1,10}$/.test(text.trim()) ? Number(text.trim()) : NaN);

/** Sửa cấu hình gói: xem trước những gì đổi và số dòng họ bị ảnh hưởng, rồi mới lưu. */
export function SettingsEditor({
  settings: initialSettings,
  onClose,
  onSaved,
}: {
  settings: PlatformSettings;
  onClose: () => void;
  onSaved: (text: string) => void;
}) {
  // A reconnect may refresh the parent query; the draft keeps the version it was based on.
  const [settings] = useState(initialSettings);
  const command = usePlatformCommand();
  const refresh = useRefreshPlatform();
  const ids = { trees: useId(), members: useId(), ttl: useId() };
  const [trees, setTrees] = useState(String(settings.terms.freeMaxTrees));
  const [members, setMembers] = useState(String(settings.terms.freeMaxMembers));
  const [ttl, setTtl] = useState(settings.terms.checkoutTtlMinutes);
  const [orders, setOrders] = useState(settings.terms.newOrdersEnabled);
  const [renewals, setRenewals] = useState(settings.terms.renewalsEnabled);
  const [retro, setRetro] = useState(settings.terms.retroRequestsEnabled);
  const [reason, setReason] = useState<ChangeReason | ''>('');
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState('');
  const [preview, setPreview] = useState<ChangePreview | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const next: SettingsTerms = {
    freeMaxTrees: number(trees),
    freeMaxMembers: number(members),
    newOrdersEnabled: orders,
    renewalsEnabled: renewals,
    checkoutTtlMinutes: ttl,
    retroRequestsEnabled: retro,
  };
  const changes = differences(settingsLines, settings.terms, next);
  const busy = command.pending;
  const review = (event: FormEvent) => {
    event.preventDefault();
    setProblem('');
    if (
      ![next.freeMaxTrees, next.freeMaxMembers].every((v) => Number.isInteger(v) && v <= 1_000_000)
    )
      return setProblem('Hạn mức là số nguyên từ 0 đến 1 000 000.');
    if (!changes.length) return setProblem('Chưa có thay đổi nào.');
    if (!reason) return setProblem('Hãy chọn lý do thay đổi.');
    void command.run(
      () => repository.previewSettings(settings.version, next, { reasonCode: reason, note }),
      (result) => {
        setAcknowledged(false);
        setPreview(result);
      },
    );
  };
  const save = () =>
    preview &&
    reason &&
    command.run(
      () =>
        repository.updateSettings(
          preview.version,
          next,
          { reasonCode: reason, note },
          preview.acknowledgementRequired && acknowledged,
        ),
      () => {
        void refresh();
        onSaved('Đã lưu cấu hình gói dịch vụ.');
      },
    );
  return (
    <PanelDialog
      eyebrow="GÓI DỊCH VỤ"
      title="Sửa cấu hình gói dịch vụ"
      busy={busy}
      onClose={onClose}
      footer={
        preview ? (
          <>
            <button
              type="button"
              className="button button-secondary"
              disabled={busy}
              onClick={() => {
                command.clear();
                setPreview(null);
              }}
            >
              Quay lại sửa
            </button>
            <button
              type="button"
              className="button button-primary"
              disabled={busy || (preview.acknowledgementRequired && !acknowledged)}
              onClick={() => void save()}
            >
              {busy ? 'Đang lưu…' : 'Lưu cấu hình'}
            </button>
          </>
        ) : undefined
      }
    >
      {preview ? (
        <Review changes={changes} preview={preview}>
          <ReductionConsent
            preview={preview}
            checked={acknowledged}
            disabled={busy}
            onChange={setAcknowledged}
          />
          {command.error != null && (
            <WorkspaceProblem
              error={adminProblem(command.error)}
              compact
              title="Chưa lưu được cấu hình"
            />
          )}
        </Review>
      ) : (
        <form className="api-platform-form" noValidate onSubmit={review}>
          <fieldset className="api-platform-fieldset" disabled={busy}>
            <legend>Gói miễn phí</legend>
            <div className="api-platform-form-grid">
              <label className="field" htmlFor={ids.trees}>
                Số cây tối đa
                <input
                  id={ids.trees}
                  className="input"
                  inputMode="numeric"
                  value={trees}
                  onChange={(event) => setTrees(event.target.value)}
                />
              </label>
              <label className="field" htmlFor={ids.members}>
                Số hồ sơ tối đa
                <input
                  id={ids.members}
                  className="input"
                  inputMode="numeric"
                  value={members}
                  onChange={(event) => setMembers(event.target.value)}
                />
              </label>
            </div>
          </fieldset>
          <fieldset className="api-platform-fieldset" disabled={busy}>
            <legend>Bán gói và dịch vụ</legend>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={orders}
                onChange={(event) => setOrders(event.target.checked)}
              />
              <span>Nhận đơn mua gói mới</span>
            </label>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={renewals}
                onChange={(event) => setRenewals(event.target.checked)}
              />
              <span>Cho gia hạn cùng gói</span>
            </label>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={retro}
                onChange={(event) => setRetro(event.target.checked)}
              />
              <span>Nhận yêu cầu phục hồi ảnh AI</span>
            </label>
            <label className="field" htmlFor={ids.ttl}>
              Thời hạn chờ thanh toán
              <select
                id={ids.ttl}
                className="select"
                value={ttl}
                onChange={(event) => setTtl(Number(event.target.value))}
              >
                {Array.from({ length: 11 }, (_, index) => index + 5).map((minutes) => (
                  <option key={minutes} value={minutes}>
                    {minutes} phút
                  </option>
                ))}
              </select>
            </label>
          </fieldset>
          <ChangeFields
            reason={reason}
            note={note}
            onReason={setReason}
            onNote={setNote}
            disabled={busy}
          />
          {problem && (
            <p className="field-error" role="alert">
              {problem}
            </p>
          )}
          {command.error != null && (
            <WorkspaceProblem
              error={adminProblem(command.error)}
              compact
              title="Chưa xem trước được thay đổi"
            />
          )}
          <div className="inline-actions dialog-actions">
            <button type="button" className="button button-secondary" onClick={onClose}>
              Hủy
            </button>
            <button type="submit" className="button button-primary" disabled={busy}>
              {busy ? 'Đang kiểm tra…' : 'Xem trước thay đổi'}
            </button>
          </div>
        </form>
      )}
    </PanelDialog>
  );
}

type PlanDraft = {
  code: string;
  name: string;
  description: string;
  price: string;
  durationDays: string;
  maxTrees: string;
  maxMembers: string;
  maxRetroRestorations: string;
  saleEnabled: boolean;
};
const planDraft = (plan?: EditablePlan): PlanDraft => ({
  code: plan?.code ?? '',
  name: plan?.terms.name ?? '',
  description: plan?.terms.description ?? '',
  price: plan?.terms.price != null ? String(plan.terms.price) : '',
  durationDays: plan ? String(plan.terms.durationDays) : '30',
  maxTrees: plan ? String(plan.terms.maxTrees) : '',
  maxMembers: plan ? String(plan.terms.maxMembers) : '',
  maxRetroRestorations: plan ? String(plan.terms.maxRetroRestorations) : '0',
  saleEnabled: plan?.terms.saleEnabled ?? false,
});
const termsOf = (draft: PlanDraft): PlanTerms => ({
  name: draft.name.trim(),
  description: draft.description.trim() || null,
  price: number(draft.price),
  currency: 'VND',
  durationDays: number(draft.durationDays),
  maxTrees: number(draft.maxTrees),
  maxMembers: number(draft.maxMembers),
  maxRetroRestorations: number(draft.maxRetroRestorations),
  saleEnabled: draft.saleEnabled,
});

/** Tạo gói mới, hoặc sửa gói (xem trước rồi lưu); kỳ đã mua giữ nguyên quyền lợi. */
export function PlanEditor({
  plan: initialPlan,
  onClose,
  onSaved,
}: {
  plan?: EditablePlan;
  onClose: () => void;
  onSaved: (text: string) => void;
}) {
  const [plan] = useState(initialPlan);
  const command = usePlatformCommand();
  const refresh = useRefreshPlatform();
  const [draft, setDraft] = useState(() => planDraft(plan));
  const [aiPackage, setAiPackage] = useState(
    () =>
      Boolean(
        plan &&
          plan.terms.maxTrees === 0 &&
          plan.terms.maxMembers === 0 &&
          plan.terms.maxRetroRestorations > 0,
      ),
  );
  const toggleAiPackage = (checked: boolean) => {
    setAiPackage(checked);
    setProblem('');
    if (checked) {
      setDraft((old) => ({
        ...old,
        maxTrees: '0',
        maxMembers: '0',
        durationDays: old.durationDays && Number(old.durationDays) >= 1 ? old.durationDays : '30',
        maxRetroRestorations:
          old.maxRetroRestorations && Number(old.maxRetroRestorations) > 0
            ? old.maxRetroRestorations
            : '10',
      }));
    }
  };
  const [reason, setReason] = useState<ChangeReason | ''>('');
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState('');
  const [preview, setPreview] = useState<ChangePreview | null>(null);
  const set = <K extends keyof PlanDraft>(key: K, value: PlanDraft[K]) => {
    setProblem('');
    setDraft((old) => ({ ...old, [key]: value }));
  };
  const terms = termsOf(draft);
  const changes = plan ? differences(planLines, { ...plan.terms, currency: 'VND' }, terms) : [];
  const busy = command.pending;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setProblem('');
    if (!plan && !/^[A-Z][A-Z0-9_]{1,99}$/.test(draft.code.trim()))
      return setProblem(
        'Mã gói gồm chữ in hoa, số và dấu gạch dưới, bắt đầu bằng chữ (ví dụ GIA_DINH_NAM).',
      );
    if (!plan && draft.code.trim() === 'FREE') return setProblem('Mã FREE dành cho gói miễn phí.');
    const termsProblem = planTermsProblem(terms);
    if (termsProblem) return setProblem(termsProblem);
    if (plan && !changes.length) return setProblem('Chưa có thay đổi nào.');
    if (!reason) return setProblem('Hãy chọn lý do thay đổi.');
    if (!plan)
      return void command.run(
        () => repository.createPlan(draft.code, terms, { reasonCode: reason, note }),
        (created) => {
          void refresh();
          onSaved(`Đã tạo gói “${created.terms?.name ?? created.code}”.`);
        },
      );
    void command.run(
      () => repository.previewPlan(plan, terms, { reasonCode: reason, note }),
      setPreview,
    );
  };
  const save = () =>
    plan &&
    preview &&
    reason &&
    command.run(
      () =>
        repository.updatePlan({ ...plan, version: preview.version }, terms, {
          reasonCode: reason,
          note,
        }),
      (saved) => {
        void refresh();
        onSaved(`Đã lưu gói “${saved.terms?.name ?? saved.code}”.`);
      },
    );
  const field = (key: keyof PlanDraft, text: string, extra: Record<string, unknown> = {}) => (
    <label className="field">
      {text}
      <input
        className="input"
        value={draft[key] as string}
        onChange={(event) => set(key, event.target.value as never)}
        {...extra}
      />
    </label>
  );
  return (
    <PanelDialog
      eyebrow="GÓI DỊCH VỤ"
      title={plan ? `Sửa gói ${plan.terms.name}` : 'Tạo gói mới'}
      busy={busy}
      onClose={onClose}
      footer={
        preview ? (
          <>
            <button
              type="button"
              className="button button-secondary"
              disabled={busy}
              onClick={() => {
                command.clear();
                setPreview(null);
              }}
            >
              Quay lại sửa
            </button>
            <button
              type="button"
              className="button button-primary"
              disabled={busy}
              onClick={() => void save()}
            >
              {busy ? 'Đang lưu…' : 'Lưu gói'}
            </button>
          </>
        ) : undefined
      }
    >
      {preview ? (
        <Review changes={changes} preview={preview}>
          {command.error != null && (
            <WorkspaceProblem
              error={adminProblem(command.error)}
              compact
              title="Chưa lưu được gói"
            />
          )}
        </Review>
      ) : (
        <form className="api-platform-form" noValidate onSubmit={submit}>
          <fieldset className="api-platform-fieldset" disabled={busy}>
            <div className="api-platform-form-grid">
              {plan ? (
                <p className="api-platform-note">Mã gói {plan.code} không đổi được.</p>
              ) : (
                field('code', 'Mã gói', {
                  placeholder: 'GIA_DINH_NAM',
                  maxLength: 100,
                  autoCapitalize: 'characters',
                })
              )}
              {field('name', 'Tên gói', { maxLength: 255 })}
            </div>
            <label className="field">
              Mô tả (không bắt buộc)
              <textarea
                className="textarea"
                rows={2}
                maxLength={4000}
                value={draft.description}
                onChange={(event) => set('description', event.target.value)}
              />
            </label>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={aiPackage}
                onChange={(event) => toggleAiPackage(event.target.checked)}
              />
              <span>
                Đây là gói mua thêm lượt phục hồi ảnh AI (chỉ cộng lượt, không giới hạn cây/hồ sơ)
              </span>
            </label>
            <div className="api-platform-form-grid">
              {field('price', 'Giá (đồng)', { inputMode: 'numeric' })}
              {!aiPackage && field('durationDays', 'Thời hạn (ngày)', { inputMode: 'numeric' })}
              {!aiPackage && field('maxTrees', 'Số cây tối đa', { inputMode: 'numeric' })}
              {!aiPackage && field('maxMembers', 'Số hồ sơ tối đa', { inputMode: 'numeric' })}
              {field('maxRetroRestorations', 'Lượt phục hồi ảnh AI', { inputMode: 'numeric' })}
            </div>
            {aiPackage && (
              <p className="muted">
                Gói phục hồi ảnh AI tự đặt 0 cây · 0 hồ sơ; lượt được cộng vào kỳ gói hiện tại và
                hết hạn cùng kỳ đó.
              </p>
            )}
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={draft.saleEnabled}
                onChange={(event) => set('saleEnabled', event.target.checked)}
              />
              <span>Đang bán (người dùng thấy và mua được gói này)</span>
            </label>
          </fieldset>
          <ChangeFields
            reason={reason}
            note={note}
            onReason={setReason}
            onNote={setNote}
            disabled={busy}
          />
          {problem && (
            <p className="field-error" role="alert">
              {problem}
            </p>
          )}
          {command.error != null && (
            <WorkspaceProblem
              error={adminProblem(command.error, !plan)}
              compact
              title={plan ? 'Chưa xem trước được thay đổi' : 'Chưa tạo được gói'}
            />
          )}
          <div className="inline-actions dialog-actions">
            <button type="button" className="button button-secondary" onClick={onClose}>
              Hủy
            </button>
            <button type="submit" className="button button-primary" disabled={busy}>
              {busy ? 'Đang gửi…' : plan ? 'Xem trước thay đổi' : 'Tạo gói'}
            </button>
          </div>
        </form>
      )}
    </PanelDialog>
  );
}

/**
 * Lịch sử sửa cấu hình hoặc một gói, mỗi lần kèm lý do. Đưa một lần sửa cũ trở lại cũng đi qua
 * bước xem trước: thấy những gì sẽ đổi và xác nhận khi hạn mức miễn phí giảm.
 */
export function HistoryDialog({
  settings: initialSettings,
  plan: initialPlan,
  onClose,
  onRestored,
}: {
  settings?: PlatformSettings;
  plan?: AdminPlan;
  onClose: () => void;
  onRestored: (text: string) => void;
}) {
  const [settings] = useState(initialSettings);
  const [plan] = useState(initialPlan);
  const [page, setPage] = useState(0);
  const settingsRevisions = useSettingsRevisions(page, Boolean(settings));
  const planRevisions = usePlanRevisions(plan?.id ?? null, page);
  const list = settings ? settingsRevisions : planRevisions;
  const command = usePlatformCommand();
  const refresh = useRefreshPlatform();
  const [chosen, setChosen] = useState<{
    id: number;
    terms: unknown;
    preview: ChangePreview;
  } | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const canRestore = Boolean(settings || plan?.terms);
  const rollback = (revisionId: number) => ({
    reasonCode: 'ROLLBACK' as const,
    sourceRevisionId: revisionId,
  });
  const choose = (revision: { id: number; terms: unknown }) =>
    canRestore &&
    command.run(
      () =>
        settings
          ? repository.previewSettings(
              settings.version,
              revision.terms as SettingsTerms,
              rollback(revision.id),
            )
          : repository.previewPlan(plan!, revision.terms as PlanTerms, rollback(revision.id)),
      (preview) => {
        setAcknowledged(false);
        setChosen({ id: revision.id, terms: revision.terms, preview });
      },
    );
  const restore = () =>
    canRestore &&
    chosen &&
    command.run(
      (): Promise<unknown> =>
        settings
          ? repository.updateSettings(
              chosen.preview.version,
              chosen.terms as SettingsTerms,
              rollback(chosen.id),
              chosen.preview.acknowledgementRequired && acknowledged,
            )
          : repository.updatePlan(
              { ...plan!, version: chosen.preview.version },
              chosen.terms as PlanTerms,
              rollback(chosen.id),
            ),
      () => {
        void refresh();
        onRestored(
          settings ? 'Đã đưa cấu hình về lần sửa đã chọn.' : 'Đã đưa gói về lần sửa đã chọn.',
        );
      },
    );
  const changes = !chosen
    ? []
    : settings
      ? differences(settingsLines, settings.terms, chosen.terms as SettingsTerms)
      : plan?.terms
        ? differences(planLines, plan.terms, chosen.terms as PlanTerms)
        : [];
  const summary = (terms: unknown) =>
    (settings ? settingsLines : planLines)
      .map(
        (line) =>
          `${line.text}: ${line.show((terms as Record<string, never>)[line.key as string])}`,
      )
      .join(' · ');
  const content = list.data?.content ?? [];
  const busy = command.pending;
  return (
    <PanelDialog
      eyebrow="LỊCH SỬ THAY ĐỔI"
      title={settings ? 'Cấu hình gói dịch vụ' : `Gói ${plan?.terms?.name ?? plan?.code ?? ''}`}
      busy={busy}
      wide
      onClose={onClose}
      footer={
        chosen ? (
          <>
            <button
              type="button"
              className="button button-secondary"
              disabled={busy}
              onClick={() => {
                command.clear();
                setChosen(null);
              }}
            >
              Quay lại lịch sử
            </button>
            <button
              type="button"
              className="button button-primary"
              disabled={
                busy || !changes.length || (chosen.preview.acknowledgementRequired && !acknowledged)
              }
              onClick={() => void restore()}
            >
              {busy ? 'Đang lưu…' : 'Xác nhận đưa về'}
            </button>
          </>
        ) : undefined
      }
    >
      {!canRestore && (
        <p className="api-platform-warning-box" role="note">
          Điều khoản hiện tại của gói chưa hợp lệ. Bạn có thể xem lịch sử, nhưng cần kiểm tra lại
          cấu hình gói trước khi sửa hoặc đưa về lần trước.
        </p>
      )}
      {chosen ? (
        <Review changes={changes} preview={chosen.preview}>
          {settings && (
            <ReductionConsent
              preview={chosen.preview}
              checked={acknowledged}
              disabled={busy}
              onChange={setAcknowledged}
            />
          )}
          {command.error != null && (
            <WorkspaceProblem
              error={adminProblem(command.error)}
              compact
              title="Chưa đưa về được lần sửa này"
            />
          )}
        </Review>
      ) : list.isPending ? (
        <WorkspaceSkeleton rows={3} label="Đang tải lịch sử…" />
      ) : list.isError ? (
        <WorkspaceProblem
          error={list.error}
          scope="lịch sử thay đổi"
          compact
          retry={() => void list.refetch()}
        />
      ) : content.length === 0 ? (
        <p className="api-platform-note">Chưa có lần sửa nào được ghi lại.</p>
      ) : (
        <>
          <ol className="api-platform-history">
            {content.map((revision, index) => (
              <li key={revision.id}>
                <div>
                  <strong>
                    {formatMoment(revision.recordedAt) || 'Chưa rõ thời điểm'} ·{' '}
                    {revision.actorId ? `Tài khoản số ${revision.actorId}` : 'Hệ thống'}
                  </strong>
                  <small>
                    Lý do: {changeReasonLabels[revision.reasonCode ?? ''] ?? 'Khác'}
                    {revision.note ? ` · ${revision.note}` : ''}
                  </small>
                  <small>{summary(revision.terms)}</small>
                </div>
                {canRestore &&
                  (page === 0 && index === 0 ? (
                    <span className="api-platform-badge">Đang dùng</span>
                  ) : (
                    <button
                      type="button"
                      className="button button-secondary"
                      disabled={busy}
                      onClick={() => void choose(revision)}
                    >
                      Đưa về lần sửa này
                    </button>
                  ))}
              </li>
            ))}
          </ol>
          {(page > 0 || list.data?.last === false) && (
            <NativePager page={page} last={list.data?.last ?? true} onChange={setPage} />
          )}
          {command.error != null && (
            <WorkspaceProblem
              error={adminProblem(command.error)}
              compact
              title="Chưa xem trước được lần sửa này"
            />
          )}
        </>
      )}
    </PanelDialog>
  );
}

/** Gói, hạn mức và mức dùng của một dòng họ (chỉ số liệu, không mở dữ liệu gia phả). */
export function ClanPlanFacts({ clanId }: { clanId: number }) {
  const { plan, retro } = usePlatformClanPlan(clanId);
  const catalogue = usePlatformPlans(0);
  if (plan.isPending) return <WorkspaceSkeleton rows={2} label="Đang tải gói của dòng họ…" />;
  if (plan.isError)
    return (
      <WorkspaceProblem
        error={plan.error}
        scope="gói của dòng họ"
        compact
        retry={() => void plan.refetch()}
      />
    );
  const data = plan.data;
  const paid = data.planCode && data.planCode !== 'FREE';
  return (
    <>
      <h3>Gói dịch vụ</h3>
      <dl className="api-platform-facts">
        <div>
          <dt>Gói đang dùng</dt>
          <dd>
            {paid
              ? (catalogue.data?.content.find((item) => item.code === data.planCode)?.terms?.name ??
                'Gói trả phí')
              : 'Miễn phí'}
          </dd>
        </div>
        {paid && (
          <div>
            <dt>Thời hạn</dt>
            <dd>
              {formatMoment(data.startsAt) || 'Chưa rõ'} – {formatMoment(data.endsAt) || 'Chưa rõ'}
            </dd>
          </div>
        )}
        <div>
          <dt>Cây gia phả</dt>
          <dd>
            {data.usageTrees} / {data.maxTrees ?? 'Chưa rõ'}
          </dd>
        </div>
        <div>
          <dt>Hồ sơ thành viên</dt>
          <dd>
            {data.usageMembers} / {data.maxMembers ?? 'Chưa rõ'}
          </dd>
        </div>
        <div>
          <dt>Lượt phục hồi ảnh</dt>
          <dd>
            {retro.data
              ? `Còn ${retro.data.remaining} / ${retro.data.limit}`
              : retro.isError
                ? 'Chưa đọc được'
                : '…'}
          </dd>
        </div>
        {data.activeAndFuturePeriods.length > 1 && (
          <div>
            <dt>Kỳ đã mua sắp tới</dt>
            <dd>{data.activeAndFuturePeriods.length - 1}</dd>
          </div>
        )}
      </dl>
    </>
  );
}

/** Yêu cầu phục hồi ảnh của mọi dòng họ: trạng thái và lượt, không có ảnh. */
export function RestorationAdmin() {
  const [page, setPage] = useState(0);
  const [status, setStatus] = useState('');
  const requests = usePlatformRestorations(page, status);
  return (
    <section className="api-platform-block">
      <div className="api-platform-block-head">
        <h2>Yêu cầu phục hồi ảnh AI</h2>
        <label className="field">
          Trạng thái
          <select
            className="select"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(0);
            }}
          >
            <option value="">Tất cả</option>
            {Object.entries(restorationStatusLabels).map(([key, text]) => (
              <option key={key} value={key}>
                {text}
              </option>
            ))}
          </select>
        </label>
      </div>
      {requests.isPending ? (
        <WorkspaceSkeleton rows={2} label="Đang tải yêu cầu…" />
      ) : requests.isError ? (
        <WorkspaceProblem
          error={requests.error}
          scope="yêu cầu phục hồi ảnh"
          compact
          retry={() => void requests.refetch()}
        />
      ) : requests.data.content.length === 0 ? (
        <p className="api-platform-note">Chưa có yêu cầu nào.</p>
      ) : (
        <>
          <Table
            caption="Yêu cầu phục hồi ảnh"
            head={['Yêu cầu', 'Dòng họ', 'Cách', 'Trạng thái', 'Lượt', 'Thời điểm']}
          >
            {requests.data.content.map((request) => (
              <tr key={request.requestId}>
                <td>#{request.requestId}</td>
                <td>Dòng họ số {request.clanId}</td>
                <td>{restorationLabel(modeLabels, request.mode)}</td>
                <td>{restorationLabel(restorationStatusLabels, request.status)}</td>
                <td>{restorationLabel(quotaLabels, request.quotaState)}</td>
                <td>
                  {formatMoment(request.queuedAt) || 'Chưa rõ'}
                  {request.completedAt && <small>Xong {formatMoment(request.completedAt)}</small>}
                </td>
              </tr>
            ))}
          </Table>
          {(page > 0 || !requests.data.last) && (
            <NativePager
              page={page}
              last={requests.data.last}
              busy={requests.isPlaceholderData}
              onChange={setPage}
            />
          )}
        </>
      )}
      <p className="api-platform-note">
        Trang quản trị chỉ thấy trạng thái, không mở ảnh của dòng họ.
      </p>
    </section>
  );
}
