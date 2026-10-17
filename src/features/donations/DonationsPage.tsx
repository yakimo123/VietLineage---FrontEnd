import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import {
  BookOpen,
  CheckCheck,
  ChevronRight,
  CircleAlert,
  Clock3,
  HandHeart,
  HeartHandshake,
  History,
  Landmark,
  LockKeyhole,
  Search,
  ShieldCheck,
  Sprout,
  Users,
  X,
} from 'lucide-react';
import { useSession } from '@/features/auth/session';
import { Badge, EmptyState, PageHeading } from '@/shared/ui';
import { cycleDialogFocus } from '@/shared/lib/dialog-focus';
import { useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import {
  donationRepository,
  DONATIONS_CHANGED_EVENT,
  DONATIONS_STORAGE_PREFIX,
  type DonationSnapshot,
} from './repository';
import {
  DONATION_DEMO_POLICY,
  donationInputSchema,
  donationStatusLabels,
  donationStatuses,
  formatDonationAmount,
  type DonationInput,
  type DonationRecord,
  type DonationStatus,
} from './schema';
import './donations.css';

type Campaign = DonationSnapshot['campaigns'][number];
type DialogState =
  | { kind: 'create'; campaignId: string; actorId: string }
  | { kind: 'report'; record: DonationRecord; actorId: string }
  | { kind: 'details'; record: DonationRecord; actorId: string }
  | {
      kind: 'decision';
      record: DonationRecord;
      actorId: string;
      decision: 'confirm' | 'reject' | 'reopen' | 'cancel';
    };
type DataState = { data: DonationSnapshot | null; error: string };
const icons = { heritage: Landmark, education: BookOpen, gathering: Users };

function StatusBadge({ status }: { status: DonationStatus }) {
  return (
    <span className={`donation-status donation-status-${status}`}>
      <i aria-hidden="true" />
      {donationStatusLabels[status]}
    </span>
  );
}

function DonationDialog({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const element = dialog.current;
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!element?.open) element?.showModal();
    return () => {
      element?.close();
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      className="donation-dialog"
      aria-labelledby={titleId}
      onKeyDown={cycleDialogFocus}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="donation-dialog-heading">
        <div>
          <span className="eyebrow">ĐÓNG GÓP DÒNG HỌ</span>
          <h2 id={titleId}>{title}</h2>
        </div>
        <button
          type="button"
          className="button button-ghost donation-icon-button"
          aria-label="Đóng biểu mẫu"
          onClick={onClose}
        >
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      {children}
    </dialog>
  );
}

function DonationForm({
  state,
  campaigns,
  onSaved,
  onClose,
}: {
  state: Extract<DialogState, { kind: 'create' | 'report' }>;
  campaigns: Campaign[];
  onSaved: (message: string) => void;
  onClose: () => void;
}) {
  const record = state.kind === 'report' ? state.record : null;
  const [campaignId, setCampaignId] = useState(
    record?.campaignId ?? (state.kind === 'create' ? state.campaignId : ''),
  );
  const [amount, setAmount] = useState(record ? String(record.amount) : '500000');
  const [privacy, setPrivacy] = useState<DonationInput['privacy']>(record?.privacy ?? 'named');
  const [submission, setSubmission] = useState<DonationInput['submission']>(
    record ? 'report' : 'pledge',
  );
  const [note, setNote] = useState(record?.note ?? '');
  const [reference, setReference] = useState(record?.reference ?? '');
  const [acknowledged, setAcknowledged] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submissionId = useRef(crypto.randomUUID());
  const errorId = useId();
  const currentDraft = JSON.stringify({
    campaignId,
    amount,
    privacy,
    submission,
    note,
    reference,
    acknowledged,
  });
  const baseline = useRef(currentDraft);
  const guard = useUnsavedChanges({
    dirty: currentDraft !== baseline.current,
    pending: busy,
    description: record
      ? 'Thông tin đối chiếu đóng góp của bạn chưa được gửi.'
      : 'Đăng ký đóng góp của bạn chưa được lưu.',
  });

  function close() {
    if (!busy) guard.confirmDiscard(onClose);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const parsed = donationInputSchema.safeParse({
      campaignId,
      amount: amount.trim() ? Number(amount) : Number.NaN,
      privacy,
      note,
      reference,
      submission,
      acknowledged,
    });
    if (!parsed.success) {
      const issues: Record<string, string> = {};
      parsed.error.issues.forEach((issue) => {
        issues[String(issue.path[0])] ??= issue.message;
      });
      setErrors(issues);
      const name = String(parsed.error.issues[0]?.path[0]);
      event.currentTarget.querySelector<HTMLElement>(`[name="${name}"]`)?.focus();
      return;
    }
    setBusy(true);
    setErrors({});
    setError('');
    try {
      if (record) donationRepository.report(state.actorId, record.id, record.revision, parsed.data);
      else donationRepository.create(state.actorId, parsed.data, submissionId.current);
      guard.markClean();
      onSaved(
        submission === 'pledge'
          ? 'Đã lưu đăng ký minh họa. Khoản đăng ký chưa được cộng vào tổng đã xác nhận.'
          : 'Đã gửi thông tin đối chiếu minh họa. Đang chờ quản trị dòng họ kiểm tra.',
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Chưa thể lưu bản ghi.');
    } finally {
      setBusy(false);
    }
  }
  function fieldError(name: string) {
    return errors[name] ? (
      <span className="donation-field-error" id={`${errorId}-${name}`}>
        {errors[name]}
      </span>
    ) : null;
  }
  function fieldProps(name: string) {
    return {
      name,
      'aria-invalid': Boolean(errors[name]),
      'aria-describedby': errors[name] ? `${errorId}-${name}` : undefined,
    };
  }

  return (
    <DonationDialog
      title={record ? 'Bổ sung thông tin đối chiếu' : 'Gửi một lời chung tay'}
      onClose={close}
    >
      <p className="donation-dialog-intro">
        Đăng ký trước hoặc thử luồng đối chiếu. VietLineage không thực hiện chuyển tiền trong phiên
        bản FE này.
      </p>
      <form onSubmit={submit} noValidate className="donation-form">
        <label>
          Mục đích đóng góp
          <select
            className="select"
            {...fieldProps('campaignId')}
            value={campaignId}
            disabled={Boolean(record)}
            onChange={(event) => setCampaignId(event.target.value)}
          >
            {campaigns
              .filter(
                (campaign) => campaign.status === 'open' || campaign.id === record?.campaignId,
              )
              .map((campaign) => (
                <option key={campaign.id} value={campaign.id}>
                  {campaign.title}
                </option>
              ))}
          </select>
          {fieldError('campaignId')}
        </label>
        <label>
          <span id={`${errorId}-amount-label`}>Số tiền minh họa (VNĐ)</span>
          <div className="donation-amount-input">
            <input
              className="input"
              type="number"
              inputMode="numeric"
              min={DONATION_DEMO_POLICY.minimumAmount}
              max={DONATION_DEMO_POLICY.maximumAmount}
              step="1000"
              {...fieldProps('amount')}
              aria-labelledby={`${errorId}-amount-label`}
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
            <span aria-hidden="true">VNĐ</span>
          </div>
          {fieldError('amount')}
        </label>
        <div className="donation-quick-amounts" aria-label="Số tiền gợi ý minh họa">
          {[100_000, 500_000, 1_000_000].map((value) => (
            <button
              className="button button-secondary"
              type="button"
              aria-pressed={Number(amount) === value}
              key={value}
              onClick={() => setAmount(String(value))}
            >
              {formatDonationAmount(value)}
            </button>
          ))}
        </div>
        {!record && (
          <fieldset className="donation-choice">
            <legend>Cách ghi nhận</legend>
            <label>
              <input
                type="radio"
                name="submission"
                checked={submission === 'pledge'}
                onChange={() => setSubmission('pledge')}
              />
              <span>
                <strong>Đăng ký đóng góp</strong>
                <small>Chỉ ghi nhận mong muốn, chưa có xác nhận đã nhận tiền.</small>
              </span>
            </label>
            <label>
              <input
                type="radio"
                name="submission"
                checked={submission === 'report'}
                onChange={() => setSubmission('report')}
              />
              <span>
                <strong>Báo thông tin để đối chiếu · mô phỏng</strong>
                <small>Thử trạng thái chờ kiểm tra, không chứng minh có giao dịch thực.</small>
              </span>
            </label>
          </fieldset>
        )}
        {submission === 'report' && (
          <label>
            Mã tham chiếu minh họa
            <input
              className="input"
              {...fieldProps('reference')}
              maxLength={100}
              value={reference}
              placeholder="Ví dụ: MINHHOA-2026-001"
              onChange={(event) => setReference(event.target.value)}
            />
            {fieldError('reference')}
          </label>
        )}
        <label>
          Lời nhắn (tùy chọn)
          <textarea
            className="input"
            {...fieldProps('note')}
            rows={3}
            maxLength={500}
            value={note}
            placeholder="Một lời gửi đến dòng họ…"
            onChange={(event) => setNote(event.target.value)}
          />
          {fieldError('note')}
        </label>
        <fieldset className="donation-choice donation-privacy">
          <legend>Tên hiển thị khi công khai được triển khai</legend>
          <label>
            <input
              type="radio"
              name="privacy"
              checked={privacy === 'named'}
              onChange={() => setPrivacy('named')}
            />
            Hiển thị tên
          </label>
          <label>
            <input
              type="radio"
              name="privacy"
              checked={privacy === 'anonymous'}
              onChange={() => setPrivacy('anonymous')}
            />
            Ẩn tên khi công khai
          </label>
          <p>Hiện chưa công khai sổ cá nhân. Quản trị dòng họ vẫn thấy danh tính để đối chiếu.</p>
        </fieldset>
        <label className="donation-acknowledgement">
          <input
            type="checkbox"
            {...fieldProps('acknowledged')}
            checked={acknowledged}
            onChange={(event) => setAcknowledged(event.target.checked)}
          />
          <span>
            Tôi hiểu đây là dữ liệu minh họa, không chuyển tiền; xác nhận mô phỏng không phải biên
            nhận.
          </span>
        </label>
        {fieldError('acknowledged')}
        {error && (
          <p className="donation-form-error" role="alert">
            {error}
          </p>
        )}
        <div className="donation-dialog-actions">
          <button className="button button-secondary" type="button" onClick={close}>
            Để sau
          </button>
          <button className="button button-primary" disabled={busy} type="submit">
            <HandHeart size={17} aria-hidden="true" />
            {record
              ? 'Gửi đối chiếu lại'
              : submission === 'report'
                ? 'Gửi thông tin minh họa'
                : 'Lưu đăng ký minh họa'}
          </button>
        </div>
      </form>
    </DonationDialog>
  );
}

function DecisionDialog({
  state,
  onSaved,
  onClose,
}: {
  state: Extract<DialogState, { kind: 'decision' }>;
  onSaved: (message: string) => void;
  onClose: () => void;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const reasonId = useId();
  const guard = useUnsavedChanges({
    dirty: reason !== '',
    description: 'Ghi chú đối chiếu hoặc lý do xử lý đóng góp chưa được lưu.',
  });
  function close() {
    guard.confirmDiscard(onClose);
  }
  const labels = {
    confirm: 'Xác nhận đối chiếu · mô phỏng',
    reject: 'Yêu cầu bổ sung thông tin',
    reopen: 'Mở lại để đối chiếu',
    cancel: 'Hủy bản ghi chưa xác nhận',
  };
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      if (state.decision === 'cancel')
        donationRepository.cancel(state.actorId, state.record.id, state.record.revision, reason);
      else
        donationRepository.review(
          state.actorId,
          state.record.id,
          state.record.revision,
          state.decision,
          reason,
        );
      guard.markClean();
      onSaved(
        state.decision === 'confirm'
          ? 'Đã xác nhận mô phỏng. Không phát sinh chuyển tiền hoặc biên nhận.'
          : state.decision === 'reopen'
            ? 'Đã mở lại bản ghi. Số tiền được loại khỏi tổng đã xác nhận cho đến khi đối chiếu xong.'
            : state.decision === 'cancel'
              ? 'Đã hủy bản ghi minh họa, lịch sử vẫn được giữ.'
              : 'Đã đánh dấu cần bổ sung. Người tạo có thể chỉnh thông tin và gửi lại.',
      );
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Chưa thể cập nhật.');
    }
  }
  return (
    <DonationDialog title={labels[state.decision]} onClose={close}>
      <form className="donation-form" onSubmit={submit}>
        <div className="donation-decision-summary">
          <strong>{formatDonationAmount(state.record.amount)}</strong>
          <span>
            {state.record.donorName} · {state.record.reference || 'Chưa có mã tham chiếu'}
          </span>
        </div>
        <p className="donation-dialog-intro">
          {state.decision === 'confirm'
            ? 'Chỉ xác nhận sau khi đã kiểm tra thông tin. Thao tác này thử quy trình quản trị, không xác nhận một giao dịch tiền thật.'
            : state.decision === 'reopen'
              ? 'Bản ghi sẽ quay lại Chờ đối chiếu và tạm ngừng tính vào tổng. Giữ nguyên số tiền, người gửi và toàn bộ lịch sử; không xóa bản ghi đã xác nhận.'
              : state.decision === 'cancel'
                ? 'Hủy ghi nhận không phải hoàn tiền. Hệ thống này không nhận, giữ hoặc chuyển tiền.'
                : 'Ghi rõ điểm chưa khớp để người gửi hiểu và bổ sung. Không tự sửa số tiền hoặc danh tính của người gửi.'}
        </p>
        <label htmlFor={reasonId}>
          Ghi chú / lý do (bắt buộc)
          <textarea
            id={reasonId}
            className="input"
            rows={4}
            value={reason}
            minLength={5}
            maxLength={500}
            required
            onChange={(event) => setReason(event.target.value)}
            placeholder="Nhập ít nhất 5 ký tự, nêu rõ kết quả kiểm tra…"
          />
        </label>
        {error && (
          <p className="donation-form-error" role="alert">
            {error}
          </p>
        )}
        <div className="donation-dialog-actions">
          <button className="button button-secondary" type="button" onClick={close}>
            Quay lại
          </button>
          <button className="button button-primary" type="submit">
            {labels[state.decision]}
          </button>
        </div>
      </form>
    </DonationDialog>
  );
}

function RecordDetails({
  record,
  campaign,
  onClose,
}: {
  record: DonationRecord;
  campaign: Campaign | undefined;
  onClose: () => void;
}) {
  return (
    <DonationDialog title="Thông tin & lịch sử ghi nhận" onClose={onClose}>
      <div className="donation-decision-summary">
        <strong>{formatDonationAmount(record.amount)}</strong>
        <StatusBadge status={record.status} />
      </div>
      <dl className="donation-detail-grid">
        <div>
          <dt>Mục đích</dt>
          <dd>{campaign?.title ?? 'Đợt đóng góp không còn hiển thị'}</dd>
        </div>
        <div>
          <dt>Người tạo</dt>
          <dd>{record.donorName}</dd>
        </div>
        <div>
          <dt>Mã tham chiếu</dt>
          <dd>{record.reference || 'Chưa cung cấp'}</dd>
        </div>
        <div>
          <dt>Quyền riêng tư</dt>
          <dd>
            {record.privacy === 'anonymous' ? 'Ẩn tên khi công khai' : 'Hiển thị tên khi công khai'}
          </dd>
        </div>
      </dl>
      {record.note && <p className="donation-detail-note">{record.note}</p>}
      <h3 className="donation-history-title">
        <History size={18} aria-hidden="true" />
        Lịch sử thay đổi
      </h3>
      <ol className="donation-audit">
        {[...record.audit].reverse().map((entry) => (
          <li key={entry.id}>
            <span className="donation-audit-dot" aria-hidden="true" />
            <div>
              <strong>
                {entry.previousStatus ? `${donationStatusLabels[entry.previousStatus]} → ` : ''}
                {donationStatusLabels[entry.nextStatus]}
              </strong>
              <p>{entry.reason}</p>
              <small>
                {entry.actorName} · {new Date(entry.at).toLocaleString('vi-VN')}
              </small>
            </div>
          </li>
        ))}
      </ol>
      <p className="donation-detail-disclaimer">
        <LockKeyhole size={15} aria-hidden="true" />
        Lịch sử lưu trên thiết bị để thử giao diện, không phải chứng từ hay sổ kế toán chính thức.
      </p>
      <div className="donation-dialog-actions">
        <button className="button button-secondary" type="button" onClick={onClose}>
          Đóng chi tiết
        </button>
      </div>
    </DonationDialog>
  );
}

export function DonationsPage() {
  const { session } = useSession();
  const user = session?.user;
  const [state, setState] = useState<DataState>(() => {
    try {
      return { data: donationRepository.snapshot(user?.id), error: '' };
    } catch (error) {
      return {
        data: null,
        error: error instanceof Error ? error.message : 'Không tải được sổ đóng góp.',
      };
    }
  });
  const [campaignId, setCampaignId] = useState('heritage-2026');
  const [status, setStatus] = useState<DonationStatus | 'all'>('all');
  const [search, setSearch] = useState('');
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [notice, setNotice] = useState('');
  const refresh = useCallback(() => {
    try {
      setState({ data: donationRepository.snapshot(user?.id), error: '' });
    } catch (error) {
      setState({
        data: null,
        error: error instanceof Error ? error.message : 'Không tải được sổ đóng góp.',
      });
    }
  }, [user?.id, user?.clanId, user?.role]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key.startsWith(DONATIONS_STORAGE_PREFIX)) refresh();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener(DONATIONS_CHANGED_EVENT, refresh);
    window.addEventListener('focus', refresh);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(DONATIONS_CHANGED_EVENT, refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [refresh]);
  // Derive data for a new identity before rendering, never show the preceding account's ledger.
  const identityKey = `${user?.id ?? ''}:${user?.clanId ?? ''}:${user?.role ?? ''}`;
  const [previousIdentity, setPreviousIdentity] = useState(identityKey);
  if (previousIdentity !== identityKey) {
    setPreviousIdentity(identityKey);
    setDialog(null);
    setNotice('');
    try {
      setState({ data: donationRepository.snapshot(user?.id), error: '' });
    } catch (error) {
      setState({
        data: null,
        error: error instanceof Error ? error.message : 'Không tải được sổ đóng góp.',
      });
    }
  }

  const { data, error } = state;
  if (!data || !user)
    return (
      <div className="donations-page">
        <PageHeading
          eyebrow="CHUNG TAY GÌN GIỮ"
          title="Đóng góp dòng họ"
          description="Mỗi sự chung tay là một cách tiếp nối cội nguồn."
        />
        <div className="card">
          <EmptyState
            title="Chưa mở được sổ đóng góp"
            description={error || 'Đăng nhập bằng tài khoản thành viên đã tham gia dòng họ.'}
            action={
              <button className="button button-secondary" onClick={refresh}>
                Kiểm tra lại
              </button>
            }
          />
        </div>
      </div>
    );

  const selected =
    data.campaigns.find((campaign) => campaign.id === campaignId) ?? data.campaigns[0];
  const confirmedAmount = data.campaigns.reduce(
    (sum, campaign) => sum + campaign.confirmedAmount,
    0,
  );
  const myRecords = data.records.filter((record) => record.ownerId === user.id);
  const pending = data.records.filter((record) => record.status === 'reported');
  const query = search.trim().toLocaleLowerCase('vi-VN');
  const filtered = data.records.filter(
    (record) =>
      (status === 'all' || record.status === status) &&
      (!query ||
        `${record.donorName} ${record.reference} ${data.campaigns.find((campaign) => campaign.id === record.campaignId)?.title ?? ''}`
          .toLocaleLowerCase('vi-VN')
          .includes(query)),
  );
  const saved = (message: string) => {
    setDialog(null);
    setNotice(message);
    refresh();
  };
  const openDecision = (
    record: DonationRecord,
    decision: 'confirm' | 'reject' | 'reopen' | 'cancel',
  ) => {
    setNotice('');
    setDialog({ kind: 'decision', record, decision, actorId: user.id });
  };

  return (
    <div className="donations-page">
      <PageHeading
        eyebrow="CHUNG TAY GÌN GIỮ"
        title="Đóng góp dòng họ"
        description="Góp một tấm lòng, nối dài những giá trị chung của dòng họ."
        actions={
          selected && (
            <button
              className="button button-primary"
              onClick={() => {
                setNotice('');
                setDialog({ kind: 'create', campaignId: selected.id, actorId: user.id });
              }}
            >
              <HandHeart size={18} aria-hidden="true" />
              Đăng ký đóng góp
            </button>
          )
        }
      />
      <div className="donation-demo-banner">
        <CircleAlert size={20} aria-hidden="true" />
        <div>
          <strong>Không gian trải nghiệm FE · không chuyển tiền</strong>
          <p>
            Dữ liệu minh họa. Quản trị xác nhận mô phỏng không phải biên nhận. Chính sách và bên
            nhận tiền cần được nhóm chốt trước khi vận hành.
          </p>
        </div>
        <Badge tone="gold">Bản minh họa</Badge>
      </div>
      {notice && (
        <div className="donation-notice" role="status">
          <CheckCheck size={19} aria-hidden="true" />
          <p>{notice}</p>
          <button
            className="button button-ghost donation-icon-button"
            aria-label="Ẩn thông báo"
            onClick={() => setNotice('')}
          >
            <X size={18} />
          </button>
        </div>
      )}
      <section className="donation-metrics" aria-label="Tổng quan đóng góp minh họa">
        <article className="card">
          <span className="donation-metric-icon">
            <HeartHandshake size={21} aria-hidden="true" />
          </span>
          <span>Tổng đã xác nhận · minh họa</span>
          <strong>{formatDonationAmount(confirmedAmount)}</strong>
          <small>Toàn dòng họ · không gồm đăng ký/chờ đối chiếu</small>
        </article>
        <article className="card">
          <span className="donation-metric-icon donation-metric-gold">
            <Clock3 size={21} aria-hidden="true" />
          </span>
          <span>{data.canReview ? 'Cần đối chiếu' : 'Bản ghi của bạn cần đối chiếu'}</span>
          <strong>
            {pending.length}
            <small> bản ghi</small>
          </strong>
          <small>
            {data.canReview
              ? 'Quản trị dòng họ kiểm tra trước khi xác nhận'
              : 'Chỉ hiển thị bản ghi thuộc tài khoản của bạn'}
          </small>
        </article>
        <article className="card">
          <span className="donation-metric-icon">
            <Sprout size={21} aria-hidden="true" />
          </span>
          <span>Sự chung tay của bạn</span>
          <strong>
            {myRecords.filter((record) => record.status !== 'cancelled').length}
            <small> bản ghi</small>
          </strong>
          <small>
            {formatDonationAmount(
              myRecords
                .filter((record) => record.status === 'confirmed')
                .reduce((sum, record) => sum + record.amount, 0),
            )}{' '}
            đã xác nhận · minh họa
          </small>
        </article>
      </section>
      <div className="donation-content-layout">
        <div className="donation-primary-column">
          <section className="donation-campaign-section" aria-label="Các đợt đóng góp">
            <div className="donation-section-heading">
              <div>
                <span className="eyebrow">MỘT MỤC ĐÍCH CHUNG</span>
                <h2>Những điều cùng vun đắp</h2>
              </div>
              <span>{data.campaigns.length} đợt minh họa</span>
            </div>
            {data.campaigns.length ? (
              <div className="donation-campaigns">
                {data.campaigns.map((campaign) => {
                  const Icon = icons[campaign.category];
                  const progress = Math.min(
                    100,
                    Math.round((campaign.confirmedAmount / campaign.goal) * 100),
                  );
                  return (
                    <button
                      key={campaign.id}
                      type="button"
                      className={`donation-campaign card${selected?.id === campaign.id ? ' donation-campaign-selected' : ''}`}
                      onClick={() => setCampaignId(campaign.id)}
                      aria-pressed={selected?.id === campaign.id}
                    >
                      <span className={`donation-campaign-art donation-art-${campaign.category}`}>
                        <Icon size={34} strokeWidth={1.4} aria-hidden="true" />
                        <span>VIETLINEAGE</span>
                      </span>
                      <span className="donation-campaign-body">
                        <strong>{campaign.title}</strong>
                        <span>{campaign.description}</span>
                        <span
                          className="donation-progress"
                          aria-label={`${progress}% mục tiêu minh họa`}
                        >
                          <i style={{ width: `${progress}%` }} />
                        </span>
                        <span className="donation-campaign-amount">
                          <b>{formatDonationAmount(campaign.confirmedAmount)}</b>
                          <small>/ {formatDonationAmount(campaign.goal)}</small>
                        </span>
                        <span className="donation-campaign-meta">
                          <span>{campaign.confirmedCount} bản đã xác nhận</span>
                          <b>{progress}%</b>
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="card">
                <EmptyState
                  title="Chưa có đợt đóng góp"
                  description="Dòng họ này chưa có đợt vận động minh họa. Không dùng dữ liệu của dòng họ khác."
                />
              </div>
            )}
          </section>
          <section className="donation-ledger card" aria-labelledby="donation-ledger-title">
            <div className="donation-section-heading">
              <div>
                <h2 id="donation-ledger-title">
                  {data.canReview ? 'Sổ ghi nhận dòng họ' : 'Đóng góp của bạn'}
                </h2>
                <p>
                  {data.canReview
                    ? 'Đối chiếu rõ ràng, giữ nguyên dấu vết mọi thay đổi.'
                    : 'Theo dõi bản đăng ký và thông tin đối chiếu của chính bạn.'}
                </p>
              </div>
              <Badge tone="neutral">{data.records.length} bản ghi</Badge>
            </div>
            <div className="donation-ledger-toolbar">
              <label className="donation-search">
                <Search size={17} aria-hidden="true" />
                <input
                  className="input"
                  aria-label="Tìm bản ghi đóng góp"
                  placeholder="Tìm theo mục đích, mã tham chiếu…"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </label>
              <select
                className="select"
                aria-label="Lọc trạng thái đóng góp"
                value={status}
                onChange={(event) => setStatus(event.target.value as DonationStatus | 'all')}
              >
                <option value="all">Tất cả trạng thái</option>
                {donationStatuses.map((value) => (
                  <option value={value} key={value}>
                    {donationStatusLabels[value]}
                  </option>
                ))}
              </select>
            </div>
            {filtered.length ? (
              <div className="donation-table-scroll">
                <table className="donation-table">
                  <thead>
                    <tr>
                      <th>Người gửi / Mục đích</th>
                      <th>Số tiền minh họa</th>
                      <th>Trạng thái</th>
                      <th>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((record) => (
                      <tr key={record.id}>
                        <td>
                          <strong>
                            {record.donorName}
                            {record.ownerId === user.id && (
                              <span className="donation-you">Bạn</span>
                            )}
                          </strong>
                          <span>
                            {data.campaigns.find((campaign) => campaign.id === record.campaignId)
                              ?.title ?? 'Đợt đóng góp'}
                          </span>
                          <small>
                            {record.privacy === 'anonymous' ? 'Ẩn tên khi công khai · ' : ''}
                            {new Date(record.updatedAt).toLocaleDateString('vi-VN')}
                          </small>
                        </td>
                        <td>
                          <strong className="donation-table-money">
                            {formatDonationAmount(record.amount)}
                          </strong>
                          <small>{record.reference || 'Chưa có mã tham chiếu'}</small>
                        </td>
                        <td>
                          <StatusBadge status={record.status} />
                        </td>
                        <td>
                          <div className="donation-row-actions">
                            <button
                              type="button"
                              className="donation-text-button"
                              onClick={() =>
                                setDialog({ kind: 'details', record, actorId: user.id })
                              }
                            >
                              Chi tiết
                              <ChevronRight size={15} aria-hidden="true" />
                            </button>
                            {record.ownerId === user.id &&
                              ['pledged', 'rejected'].includes(record.status) && (
                                <button
                                  type="button"
                                  className="donation-text-button"
                                  onClick={() =>
                                    setDialog({ kind: 'report', record, actorId: user.id })
                                  }
                                >
                                  {record.status === 'rejected'
                                    ? 'Bổ sung & gửi lại'
                                    : 'Gửi đối chiếu'}
                                </button>
                              )}
                            {record.ownerId === user.id &&
                              ['pledged', 'reported', 'rejected'].includes(record.status) && (
                                <button
                                  type="button"
                                  className="donation-text-button donation-text-muted"
                                  onClick={() => openDecision(record, 'cancel')}
                                >
                                  Hủy đăng ký
                                </button>
                              )}
                            {data.canReview &&
                              record.ownerId !== user.id &&
                              record.status === 'reported' && (
                                <>
                                  <button
                                    type="button"
                                    className="donation-text-button"
                                    onClick={() => openDecision(record, 'confirm')}
                                  >
                                    Xác nhận mô phỏng
                                  </button>
                                  <button
                                    type="button"
                                    className="donation-text-button donation-text-gold"
                                    onClick={() => openDecision(record, 'reject')}
                                  >
                                    Yêu cầu bổ sung
                                  </button>
                                </>
                              )}
                            {data.canReview &&
                              record.ownerId !== user.id &&
                              record.status === 'confirmed' && (
                                <button
                                  type="button"
                                  className="donation-text-button donation-text-gold"
                                  onClick={() => openDecision(record, 'reopen')}
                                >
                                  Đối chiếu lại
                                </button>
                              )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState
                title="Chưa có bản ghi phù hợp"
                description="Thử đổi bộ lọc hoặc tạo đăng ký đóng góp minh họa đầu tiên."
                action={
                  (status !== 'all' || search) && (
                    <button
                      className="button button-secondary"
                      onClick={() => {
                        setStatus('all');
                        setSearch('');
                      }}
                    >
                      Xóa bộ lọc
                    </button>
                  )
                }
              />
            )}
            <p className="donation-ledger-footnote">
              <LockKeyhole size={14} aria-hidden="true" />
              {data.canReview
                ? 'Chỉ quản trị dòng họ được xem toàn bộ sổ. Không được tự duyệt bản ghi của mình.'
                : 'Các thành viên khác không được xem sổ cá nhân này. Quản trị dòng họ được đối chiếu trong phạm vi dòng họ.'}
            </p>
          </section>
        </div>
        <aside className="donation-sidebar">
          {selected && (
            <section className="donation-selected-panel card">
              <span className="donation-sidebar-icon">
                <HandHeart size={27} aria-hidden="true" />
              </span>
              <span className="eyebrow">ĐANG CÙNG CHUNG TAY</span>
              <h2>{selected.title}</h2>
              <p>{selected.description}</p>
              <dl>
                <div>
                  <dt>Mục tiêu minh họa</dt>
                  <dd>{formatDonationAmount(selected.goal)}</dd>
                </div>
                <div>
                  <dt>Đơn vị phụ trách minh họa</dt>
                  <dd>{DONATION_DEMO_POLICY.recipient}</dd>
                </div>
                <div>
                  <dt>Thời gian</dt>
                  <dd>{selected.endLabel}</dd>
                </div>
              </dl>
              <button
                className="button button-primary"
                onClick={() =>
                  setDialog({ kind: 'create', campaignId: selected.id, actorId: user.id })
                }
              >
                Chung tay với đợt này
                <ChevronRight size={17} aria-hidden="true" />
              </button>
            </section>
          )}
          <section className="donation-process card">
            <h3>
              <ShieldCheck size={20} aria-hidden="true" />
              Rõ từng bước ghi nhận
            </h3>
            <ol>
              <li>
                <span>1</span>
                <div>
                  <strong>Thành viên đăng ký</strong>
                  <p>Mong muốn đóng góp chưa được tính là tiền đã nhận.</p>
                </div>
              </li>
              <li>
                <span>2</span>
                <div>
                  <strong>Gửi thông tin đối chiếu</strong>
                  <p>Mã tham chiếu minh họa, không gửi chứng từ hay thông tin ngân hàng thật.</p>
                </div>
              </li>
              <li>
                <span>3</span>
                <div>
                  <strong>Quản trị dòng họ kiểm tra</strong>
                  <p>Xác nhận mô phỏng hoặc yêu cầu bổ sung, có ghi chú và lịch sử.</p>
                </div>
              </li>
            </ol>
          </section>
          <section className="donation-responsibility">
            <h3>Tiền đi đâu?</h3>
            <p>
              Phương án đang đề xuất: người đóng góp chuyển trực tiếp cho đơn vị của dòng họ.
              VietLineage chỉ ghi nhận và hỗ trợ đối chiếu, không giữ hay trung chuyển tiền.
            </p>
            <p>
              Phiên bản này chưa có người thụ hưởng chính thức, tài khoản ngân hàng, QR, thanh toán
              hoặc hoàn tiền. Không chuyển tiền theo các thông tin minh họa.
            </p>
            <small>
              Trách nhiệm đối soát, xử lý chuyển nhầm và quy tắc công khai cần được nhóm cùng bên
              nhận tiền chốt trước khi kết nối BE.
            </small>
          </section>
        </aside>
      </div>
      {dialog?.kind === 'create' || dialog?.kind === 'report' ? (
        <DonationForm
          state={dialog}
          campaigns={data.campaigns}
          onSaved={saved}
          onClose={() => setDialog(null)}
        />
      ) : dialog?.kind === 'decision' ? (
        <DecisionDialog state={dialog} onSaved={saved} onClose={() => setDialog(null)} />
      ) : dialog?.kind === 'details' ? (
        <RecordDetails
          record={dialog.record}
          campaign={data.campaigns.find((campaign) => campaign.id === dialog.record.campaignId)}
          onClose={() => setDialog(null)}
        />
      ) : null}
    </div>
  );
}
