import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  CheckCheck,
  CircleAlert,
  ClipboardList,
  Clock3,
  FilePenLine,
  Flag,
  History,
  Plus,
  Search,
  ShieldCheck,
  Undo2,
  X,
} from 'lucide-react';
import { useSession } from '@/features/auth/session';
import { useMemberProposals, useMembers } from '@/features/members/repository';
import { normalizeSearch } from '@/features/members/data';
import type { Member, MemberProposal } from '@/features/members/types';
import { toReviewProposal } from '@/features/administration/proposal-review';
import { Avatar, Badge, EmptyState, PageHeading, PageLoading, PageSkeleton } from '@/shared/ui';
import { cycleDialogFocus } from '@/shared/lib/dialog-focus';
import { isDialogBackdropClick } from '@/shared/lib/dialog-backdrop';
import { useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { useGlide } from '@/shared/lib/glide';
import { correctionInputSchema, correctionStatusLabels } from './model';
import type { CorrectionInput, CorrectionReport, CorrectionState } from './model';
import { useCorrectionAction, useCorrectionReports } from './repository';
import './requests.css';

function displayDate(value: string) {
  return new Date(value).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
}

function CreateReportDialog({
  members,
  initialMemberId,
  onClose,
}: {
  members: Member[];
  initialMemberId: string;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [values, setValues] = useState<CorrectionInput>({
    memberId: initialMemberId,
    reason: '',
    proposedText: '',
    evidenceReference: '',
  });
  const [error, setError] = useState('');
  const mutation = useCorrectionAction();
  const guard = useUnsavedChanges({
    dirty: Boolean(
      values.reason ||
      values.proposedText ||
      values.evidenceReference ||
      values.memberId !== initialMemberId,
    ),
    pending: mutation.isPending,
    description: 'Nội dung phản ánh chưa được gửi.',
  });
  function close() {
    if (!mutation.isPending) guard.confirmDiscard(onClose);
  }
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = ref.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
      opener?.focus();
    };
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mutation.isPending) return;
    const parsed = correctionInputSchema.safeParse(values);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Kiểm tra lại nội dung.');
      return;
    }
    setError('');
    try {
      await mutation.mutateAsync({ kind: 'create', input: parsed.data });
      guard.markClean();
      onClose();
    } catch {
      /* Preserve input for retry; no profile changes are made. */
    }
  }
  return (
    <dialog
      ref={ref}
      className="requests-dialog"
      aria-labelledby="request-create-title"
      onKeyDown={cycleDialogFocus}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        if (isDialogBackdropClick(event)) close();
      }}
    >
      <div className="requests-dialog-top">
        <span>
          <Flag size={24} aria-hidden="true" />
        </span>
        <button
          className="button button-ghost"
          type="button"
          aria-label="Đóng hộp thoại phản ánh"
          disabled={mutation.isPending}
          onClick={close}
        >
          <X size={21} />
        </button>
      </div>
      <p className="eyebrow">Cùng gìn giữ thông tin chính xác</p>
      <h2 id="request-create-title">Gửi phản ánh hồ sơ</h2>
      <p className="muted">
        Bạn có thể báo thông tin chưa đúng ở hồ sơ khác mà không cần quyền chỉnh sửa hồ sơ đó.
      </p>
      <form onSubmit={(event) => void submit(event)}>
        <fieldset disabled={mutation.isPending}>
          <label htmlFor="report-member">
            Hồ sơ cần đối chiếu <span>*</span>
          </label>
          <select
            className="select"
            id="report-member"
            value={values.memberId}
            onChange={(event) => setValues({ ...values, memberId: event.target.value })}
            required
          >
            <option value="">Chọn thành viên</option>
            {members.map((member) => (
              <option key={member.id} value={member.id}>
                {member.fullName} · Đời {member.generation}
              </option>
            ))}
          </select>
          <label htmlFor="report-reason">
            Thông tin cần kiểm tra <span>*</span>
          </label>
          <textarea
            className="input"
            id="report-reason"
            value={values.reason}
            minLength={10}
            maxLength={2000}
            rows={4}
            placeholder="Thông tin nào chưa chính xác? Bạn đã đối chiếu với nguồn nào?"
            onChange={(event) => setValues({ ...values, reason: event.target.value })}
            aria-describedby="report-reason-help"
            required
          />
          <small id="report-reason-help">Tối thiểu 10 ký tự · {values.reason.length}/2.000</small>
          <label htmlFor="report-proposed">
            Nội dung bạn đề nghị <small>(tùy chọn)</small>
          </label>
          <textarea
            className="input"
            id="report-proposed"
            rows={3}
            maxLength={2000}
            value={values.proposedText}
            placeholder="Ghi thông tin để quản trị viên đối chiếu, không tự cập nhật hồ sơ."
            onChange={(event) => setValues({ ...values, proposedText: event.target.value })}
          />
          <label htmlFor="report-evidence">
            Tham chiếu tư liệu <small>(tùy chọn)</small>
          </label>
          <input
            className="input"
            id="report-evidence"
            maxLength={500}
            value={values.evidenceReference}
            placeholder="Ví dụ: Phả ký gia đình, trang 12, bản lưu năm 2008"
            onChange={(event) => setValues({ ...values, evidenceReference: event.target.value })}
          />
          <small>Chỉ lưu mô tả tham chiếu; không tải tệp hoặc tự mở đường dẫn.</small>
        </fieldset>
        <div className="requests-dialog-note">
          <ShieldCheck size={18} aria-hidden="true" />
          <p>
            Phản ánh chỉ được lưu trên trình duyệt để chạy thử FE. Việc tiếp nhận không tự thay đổi
            dữ liệu gia phả; thay đổi cần đề xuất có cấu trúc được duyệt.
          </p>
        </div>
        {(error || mutation.isError) && (
          <p className="form-error" role="alert">
            {error || mutation.error?.message}
          </p>
        )}
        <div className="requests-dialog-actions">
          <button
            className="button button-secondary"
            type="button"
            onClick={close}
            disabled={mutation.isPending}
          >
            Để sau
          </button>
          <button className="button button-primary" type="submit" disabled={mutation.isPending}>
            {mutation.isPending ? 'Đang gửi…' : 'Gửi phản ánh'}
          </button>
        </div>
      </form>
    </dialog>
  );
}

function ResolveReportDialog({
  report,
  action,
  onClose,
}: {
  report: CorrectionReport;
  action: 'accepted' | 'rejected' | 'cancelled';
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [note, setNote] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const mutation = useCorrectionAction();
  const guard = useUnsavedChanges({
    dirty: Boolean(note || confirmed),
    pending: mutation.isPending,
    description: 'Quyết định xử lý phản ánh chưa được lưu.',
  });
  function close() {
    if (!mutation.isPending) guard.confirmDiscard(onClose);
  }
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = ref.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
      opener?.focus();
    };
  }, []);
  const title =
    action === 'cancelled'
      ? 'Rút phản ánh'
      : action === 'accepted'
        ? 'Tiếp nhận xử lý phản ánh'
        : 'Không tiếp nhận phản ánh';
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!confirmed || mutation.isPending) return;
    try {
      await mutation.mutateAsync({
        kind: 'resolve',
        id: report.id,
        version: report.version,
        action,
        note,
      });
      guard.markClean();
      onClose();
    } catch {
      /* A failed decision preserves the review note and original state. */
    }
  }
  return (
    <dialog
      ref={ref}
      className="requests-dialog"
      aria-labelledby="request-resolve-title"
      onKeyDown={cycleDialogFocus}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        if (isDialogBackdropClick(event)) close();
      }}
    >
      <div className="requests-dialog-top">
        <span>
          <ShieldCheck size={24} aria-hidden="true" />
        </span>
        <button
          className="button button-ghost"
          type="button"
          aria-label="Đóng hộp thoại xử lý"
          onClick={close}
          disabled={mutation.isPending}
        >
          <X size={21} />
        </button>
      </div>
      <h2 id="request-resolve-title">{title}</h2>
      <p className="muted">
        Hồ sơ: <strong>{report.memberName}</strong>
      </p>
      <blockquote>{report.reason}</blockquote>
      <form onSubmit={(event) => void submit(event)}>
        <fieldset disabled={mutation.isPending}>
          {action !== 'cancelled' && (
            <>
              <label htmlFor="report-decision-note">
                Lý do / hướng xử lý <span>*</span>
              </label>
              <textarea
                className="input"
                id="report-decision-note"
                rows={4}
                minLength={10}
                maxLength={2000}
                required
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Nêu nguồn đối chiếu, kết quả kiểm tra hoặc bước cần bổ sung…"
              />
            </>
          )}
          <label className="requests-consent">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(event) => setConfirmed(event.target.checked)}
            />
            <span>
              {action === 'cancelled'
                ? 'Tôi muốn rút phản ánh đang chờ. Lịch sử gửi vẫn được giữ lại.'
                : 'Tôi đã kiểm tra nội dung. Quyết định này không tự sửa hồ sơ hoặc cây gia phả.'}
            </span>
          </label>
        </fieldset>
        {mutation.isError && (
          <p className="form-error" role="alert">
            {mutation.error.message}
          </p>
        )}
        <div className="requests-dialog-actions">
          <button
            className="button button-secondary"
            type="button"
            onClick={close}
            disabled={mutation.isPending}
          >
            Quay lại
          </button>
          <button
            className="button button-primary"
            type="submit"
            disabled={!confirmed || mutation.isPending}
          >
            {mutation.isPending
              ? 'Đang lưu…'
              : action === 'cancelled'
                ? 'Xác nhận rút phản ánh'
                : 'Lưu kết quả xử lý'}
          </button>
        </div>
      </form>
    </dialog>
  );
}

function ReportCard({
  report,
  history,
  canReview,
  accountId,
  onResolve,
}: {
  report: CorrectionReport;
  history: CorrectionState['history'];
  canReview: boolean;
  accountId: string;
  onResolve: (report: CorrectionReport, action: 'accepted' | 'rejected' | 'cancelled') => void;
}) {
  const own = report.submittedBy.id === accountId;
  return (
    <article className="card requests-report">
      <div className="requests-card-top">
        <span className="requests-category">
          <Flag size={14} aria-hidden="true" />
          Phản ánh thông tin
        </span>
        <Badge
          tone={
            report.status === 'pending'
              ? 'gold'
              : report.status === 'accepted'
                ? 'green'
                : 'neutral'
          }
        >
          {correctionStatusLabels[report.status]}
        </Badge>
      </div>
      <div className="requests-subject">
        <Avatar name={report.memberName} />
        <div>
          <h3>
            <Link to={`/members/${encodeURIComponent(report.memberId)}`}>{report.memberName}</Link>
          </h3>
          <p>
            Gửi bởi {own ? 'bạn' : report.submittedBy.fullName} · {displayDate(report.submittedAt)}
          </p>
        </div>
      </div>
      <p className="requests-report-reason">{report.reason}</p>
      {(report.proposedText || report.evidenceReference) && (
        <dl className="requests-evidence">
          {report.proposedText && (
            <div>
              <dt>Nội dung đề nghị</dt>
              <dd>{report.proposedText}</dd>
            </div>
          )}
          {report.evidenceReference && (
            <div>
              <dt>Tham chiếu tư liệu</dt>
              <dd>{report.evidenceReference}</dd>
            </div>
          )}
        </dl>
      )}
      {report.reviewNote && (
        <div className="requests-outcome">
          <CheckCheck size={18} aria-hidden="true" />
          <div>
            <strong>
              {report.status === 'cancelled' ? 'Phản ánh đã được rút' : 'Kết quả từ quản trị viên'}
            </strong>
            <p>{report.reviewNote}</p>
            {report.reviewedBy && (
              <small>
                {report.reviewedBy.fullName} · {displayDate(report.resolvedAt!)}
              </small>
            )}
            {report.status === 'accepted' && (
              <small>Tiếp nhận phản ánh không đồng nghĩa hồ sơ gia phả đã được sửa.</small>
            )}
          </div>
        </div>
      )}
      <details className="requests-history">
        <summary>
          <History size={15} aria-hidden="true" />
          Lịch sử xử lý ({history.length})
        </summary>
        <ol>
          {history.map((event) => (
            <li key={event.id}>
              <span>
                {displayDate(event.at)} · {event.actor.fullName}
              </span>
              <p>{event.note}</p>
            </li>
          ))}
        </ol>
      </details>
      <div className="requests-card-footer">
        <code>{report.id}</code>
        <div className="inline-actions">
          {report.status === 'pending' && own && (
            <button
              className="button button-ghost"
              type="button"
              onClick={() => onResolve(report, 'cancelled')}
            >
              <Undo2 size={16} aria-hidden="true" />
              Rút phản ánh
            </button>
          )}
          {report.status === 'pending' && canReview && !own && (
            <>
              <button
                className="button button-secondary"
                type="button"
                onClick={() => onResolve(report, 'rejected')}
              >
                Không tiếp nhận
              </button>
              <button
                className="button button-primary"
                type="button"
                onClick={() => onResolve(report, 'accepted')}
              >
                <Check size={16} aria-hidden="true" />
                Tiếp nhận xử lý
              </button>
            </>
          )}
        </div>
      </div>
    </article>
  );
}

function ProposalCard({ proposal }: { proposal: MemberProposal }) {
  const detail = toReviewProposal(proposal);
  return (
    <article className="card requests-report">
      <div className="requests-card-top">
        <span className="requests-category">
          <FilePenLine size={14} aria-hidden="true" />
          Đề xuất chỉnh sửa có cấu trúc
        </span>
        <Badge
          tone={
            proposal.status === 'pending'
              ? 'gold'
              : proposal.status === 'approved'
                ? 'green'
                : 'neutral'
          }
        >
          {
            { pending: 'Chờ phê duyệt', approved: 'Đã phê duyệt', rejected: 'Đã từ chối' }[
              proposal.status
            ]
          }
        </Badge>
      </div>
      <h3>{proposal.memberName}</h3>
      <p className="requests-proposal-date">Bạn đã gửi · {displayDate(proposal.submittedAt)}</p>
      <p className="requests-report-reason">{proposal.reason}</p>
      <details className="requests-proposal-diff">
        <summary>Đối chiếu trước và sau ({detail.fields.length} mục)</summary>
        {detail.fields.length ? (
          <div className="requests-table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Thông tin</th>
                  <th scope="col">Trước</th>
                  <th scope="col">Đề xuất</th>
                </tr>
              </thead>
              <tbody>
                {detail.fields.map((field) => (
                  <tr key={field.label}>
                    <th scope="row">{field.label}</th>
                    <td>{field.before}</td>
                    <td>{field.after}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted">Không có trường thay đổi để hiển thị.</p>
        )}
      </details>
      {proposal.reviewedAt && (
        <div className="requests-outcome">
          <ShieldCheck size={18} aria-hidden="true" />
          <div>
            <strong>
              {proposal.reviewedBy?.fullName ?? 'Quản trị viên'} ·{' '}
              {displayDate(proposal.reviewedAt)}
            </strong>
            <p>{proposal.reviewNote || 'Không ghi thêm ghi chú xét duyệt.'}</p>
          </div>
        </div>
      )}
      <div className="requests-card-footer">
        <span>Chỉ hiển thị đề xuất do tài khoản của bạn gửi.</span>
        <Link
          className="button button-secondary"
          to={`/members/${encodeURIComponent(proposal.memberId)}`}
        >
          Xem hồ sơ
          <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}

export function RequestsPage() {
  const { session } = useSession();
  const user = session?.user;
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState<'mine' | 'proposals' | 'queue'>('mine');
  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [formOwner, setFormOwner] = useState<string | null>(null);
  const [decision, setDecision] = useState<{
    report: CorrectionReport;
    action: 'accepted' | 'rejected' | 'cancelled';
    owner: string;
  } | null>(null);
  const mine = useCorrectionReports('mine');
  const queue = useCorrectionReports('queue');
  const proposals = useMemberProposals();
  const members = useMembers();
  const admin = user?.role === 'clan-admin';
  const ownProposals = (proposals.data ?? []).filter(
    (proposal) => proposal.submittedBy?.id === user?.id,
  );
  const activeTab = tab === 'queue' && !admin ? 'mine' : tab;
  const tabGlide = useGlide<HTMLDivElement>(activeTab);
  const reportsQuery = activeTab === 'queue' ? queue : mine;
  const reports = reportsQuery.data?.reports ?? [];
  const filteredReports = reports.filter(
    (report) =>
      (status === 'all' || status === report.status) &&
      normalizeSearch(`${report.memberName} ${report.reason} ${report.id}`).includes(
        normalizeSearch(search),
      ),
  );
  const filteredProposals = ownProposals.filter(
    (proposal) =>
      (status === 'all' || status === proposal.status) &&
      normalizeSearch(`${proposal.memberName} ${proposal.reason}`).includes(
        normalizeSearch(search),
      ),
  );
  const owner = user ? `${user.id}:${user.clanId}` : '';
  const initialMemberId = (members.data ?? []).some(
    (member) => member.id === searchParams.get('memberId'),
  )
    ? searchParams.get('memberId')!
    : '';
  const ownMetricsReady = mine.isSuccess && proposals.isSuccess;
  const ownMetricsPending = mine.isPending || proposals.isPending;
  const extraMetricReady = admin ? queue.isSuccess : proposals.isSuccess;
  const extraMetricPending = admin ? queue.isPending : proposals.isPending;
  const metricsFailed = mine.isError || proposals.isError || (admin && queue.isError);
  const incompleteMetricText = ownMetricsPending ? 'Đang tổng hợp dữ liệu…' : 'Chưa tải đủ dữ liệu';
  if (!user?.clanId || user.role === 'platform-admin')
    return (
      <EmptyState
        title="Yêu cầu dành cho thành viên dòng họ"
        description="Đăng nhập tài khoản thành viên của dòng họ để gửi và theo dõi phản ánh."
      />
    );
  if (mine.isPending)
    return <PageSkeleton variant="dashboard" label="Đang tải yêu cầu và phản ánh" />;
  function changeTab(value: 'mine' | 'proposals' | 'queue') {
    setTab(value);
    setStatus('all');
  }
  return (
    <div className="requests-page">
      <PageHeading
        eyebrow="Cùng đối chiếu · Cùng gìn giữ"
        title="Yêu cầu & phản ánh"
        description="Theo dõi những đóng góp của bạn và kết quả xử lý, rõ người gửi và rõ người duyệt."
        actions={
          <button
            className="button button-primary"
            type="button"
            disabled={members.isPending || members.isError || user.clanId !== 'nguyen-dinh'}
            onClick={() => setFormOwner(owner)}
          >
            <Plus size={18} aria-hidden="true" />
            Gửi phản ánh
          </button>
        }
      />
      <div className="requests-intro">
        <ShieldCheck size={23} aria-hidden="true" />
        <div>
          <strong>Hai cách đóng góp, hai luồng xử lý rõ ràng</strong>
          <p>
            <b>Phản ánh:</b> báo thông tin cần kiểm tra, không tự sửa hồ sơ.{' '}
            <b>Đề xuất chỉnh sửa:</b> có dữ liệu trước/sau, chỉ cập nhật sau khi được duyệt. Tất cả
            đang chạy trên dữ liệu cục bộ để hoàn thiện FE.
          </p>
        </div>
      </div>
      <div className="requests-metrics">
        <div className="card" aria-busy={ownMetricsPending}>
          <span>
            <Clock3 size={19} aria-hidden="true" />
            Đóng góp đang chờ
          </span>
          <strong>
            {ownMetricsReady
              ? mine.data.reports.filter((report) => report.status === 'pending').length +
                ownProposals.filter((proposal) => proposal.status === 'pending').length
              : '—'}
          </strong>
          <small>{ownMetricsReady ? 'Phản ánh và đề xuất của bạn' : incompleteMetricText}</small>
        </div>
        <div className="card" aria-busy={ownMetricsPending}>
          <span>
            <CheckCheck size={19} aria-hidden="true" />
            Đã có kết quả
          </span>
          <strong>
            {ownMetricsReady
              ? mine.data.reports.filter((report) => report.status !== 'pending').length +
                ownProposals.filter((proposal) => proposal.status !== 'pending').length
              : '—'}
          </strong>
          <small>{ownMetricsReady ? 'Có thể xem lý do và lịch sử' : incompleteMetricText}</small>
        </div>
        <div className="card requests-metric-gold" aria-busy={extraMetricPending}>
          <span>
            <ClipboardList size={19} aria-hidden="true" />
            {admin ? 'Phản ánh cần xem xét' : 'Đề xuất của bạn'}
          </span>
          <strong>
            {extraMetricReady
              ? admin
                ? queue.data!.reports.filter(
                    (report) => report.status === 'pending' && report.submittedBy.id !== user.id,
                  ).length
                : ownProposals.length
              : '—'}
          </strong>
          <small>
            {extraMetricReady
              ? admin
                ? 'Không bao gồm phản ánh do bạn gửi'
                : 'Không hiển thị đề xuất của người khác'
              : extraMetricPending
                ? 'Đang tổng hợp dữ liệu…'
                : 'Chưa tải đủ dữ liệu'}
          </small>
        </div>
      </div>
      {(metricsFailed || members.isError) && (
        <div className="requests-intro" role="status">
          <CircleAlert size={22} aria-hidden="true" />
          <div>
            <strong>
              {metricsFailed
                ? 'Số liệu chưa đầy đủ, không được tính là 0'
                : 'Chưa tải được hồ sơ để gửi phản ánh'}
            </strong>
            <p>
              {metricsFailed
                ? 'Tải lại nguồn dữ liệu bị lỗi trước khi đối chiếu tổng số đóng góp.'
                : 'Danh sách hồ sơ chưa đọc được. Các số liệu đã tải thành công vẫn được giữ; nút gửi phản ánh chỉ mở lại khi hồ sơ sẵn sàng.'}
            </p>
            <button
              className="button button-secondary"
              type="button"
              onClick={() => {
                if (mine.isError) void mine.refetch();
                if (proposals.isError) void proposals.refetch();
                if (admin && queue.isError) void queue.refetch();
                if (members.isError) void members.refetch();
              }}
            >
              {metricsFailed ? 'Thử tải lại số liệu' : 'Thử tải lại hồ sơ'}
            </button>
          </div>
        </div>
      )}
      <section className="card requests-workspace">
        <div ref={tabGlide.ref} className="requests-tabs" role="group" aria-label="Loại đóng góp">
          <button
            type="button"
            aria-pressed={activeTab === 'mine'}
            onClick={() => changeTab('mine')}
          >
            <Flag size={17} aria-hidden="true" />
            Phản ánh của tôi
          </button>
          <button
            type="button"
            aria-pressed={activeTab === 'proposals'}
            onClick={() => changeTab('proposals')}
          >
            <FilePenLine size={17} aria-hidden="true" />
            Đề xuất chỉnh sửa
          </button>
          {admin && (
            <button
              type="button"
              aria-pressed={activeTab === 'queue'}
              onClick={() => changeTab('queue')}
            >
              <ShieldCheck size={17} aria-hidden="true" />
              Hàng đợi quản trị
            </button>
          )}
          {tabGlide.pill}
        </div>
        <div className="requests-toolbar">
          <label className="requests-search">
            <Search size={17} aria-hidden="true" />
            <input
              className="input"
              aria-label="Tìm đóng góp"
              value={search}
              placeholder="Tìm theo hồ sơ hoặc nội dung…"
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <select
            className="select"
            aria-label="Lọc trạng thái đóng góp"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            <option value="all">Tất cả trạng thái</option>
            {activeTab === 'proposals' ? (
              <>
                <option value="pending">Chờ phê duyệt</option>
                <option value="approved">Đã phê duyệt</option>
                <option value="rejected">Đã từ chối</option>
              </>
            ) : (
              Object.entries(correctionStatusLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))
            )}
          </select>
        </div>
      </section>
      {activeTab === 'proposals' ? (
        proposals.isPending ? (
          <PageLoading />
        ) : proposals.isError ? (
          <EmptyState
            title="Chưa tải được đề xuất"
            description={proposals.error.message}
            action={
              <button className="button button-secondary" onClick={() => void proposals.refetch()}>
                Thử lại
              </button>
            }
          />
        ) : filteredProposals.length ? (
          <div className="requests-results">
            {filteredProposals.map((proposal) => (
              <ProposalCard key={proposal.id} proposal={proposal} />
            ))}
          </div>
        ) : (
          <div className="card">
            <EmptyState
              title={
                search || status !== 'all'
                  ? 'Không có đề xuất phù hợp'
                  : 'Bạn chưa gửi đề xuất chỉnh sửa'
              }
              description="Mở hồ sơ cá nhân, chọn đề xuất cập nhật để soạn nội dung có đối chiếu trước và sau."
              action={
                user.memberId ? (
                  <Link
                    className="button button-secondary"
                    to={`/members/${encodeURIComponent(user.memberId)}/edit`}
                  >
                    Đề xuất cập nhật hồ sơ của tôi
                    <ArrowRight size={16} aria-hidden="true" />
                  </Link>
                ) : undefined
              }
            />
          </div>
        )
      ) : reportsQuery.isError ? (
        <EmptyState
          title="Chưa tải được phản ánh"
          description={reportsQuery.error.message}
          action={
            <button className="button button-secondary" onClick={() => void reportsQuery.refetch()}>
              Thử lại
            </button>
          }
        />
      ) : reportsQuery.isPending ? (
        <PageLoading />
      ) : filteredReports.length ? (
        <div className="requests-results">
          {filteredReports.map((report) => (
            <ReportCard
              key={report.id}
              report={report}
              history={(reportsQuery.data?.history ?? []).filter(
                (event) => event.reportId === report.id,
              )}
              canReview={activeTab === 'queue' && admin}
              accountId={user.id}
              onResolve={(record, action) => setDecision({ report: record, action, owner })}
            />
          ))}
        </div>
      ) : (
        <div className="card">
          <EmptyState
            title={
              search || status !== 'all'
                ? 'Không có phản ánh phù hợp'
                : activeTab === 'queue'
                  ? 'Chưa có phản ánh trong dòng họ'
                  : 'Bạn chưa gửi phản ánh'
            }
            description={
              activeTab === 'queue'
                ? 'Phản ánh mới của thành viên sẽ xuất hiện tại đây để quản trị viên đối chiếu.'
                : 'Nếu phát hiện thông tin chưa chính xác, bạn có thể gửi phản ánh và theo dõi kết quả tại đây.'
            }
          />
        </div>
      )}
      <p className="requests-footnote">
        <CircleAlert size={16} aria-hidden="true" />
        Các phản ánh cũ không xác định người gửi sẽ không tự gán cho tài khoản của bạn. Lịch sử trên
        thiết bị không thay thế nhật ký máy chủ.
      </p>
      {formOwner === owner && (
        <CreateReportDialog
          members={members.data ?? []}
          initialMemberId={initialMemberId}
          onClose={() => setFormOwner(null)}
        />
      )}
      {decision?.owner === owner && (
        <ResolveReportDialog
          report={decision.report}
          action={decision.action}
          onClose={() => setDecision(null)}
        />
      )}
    </div>
  );
}
