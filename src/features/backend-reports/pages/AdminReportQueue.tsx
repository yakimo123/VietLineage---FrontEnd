import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { UseQueryResult } from '@tanstack/react-query';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  CheckCheck,
  Hourglass,
  LockKeyhole,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { Avatar, Badge, EmptyState, SavedMark } from '@/shared/ui';
import { formatServerDateTime } from '@/features/backend-clan/model';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { foldVietnamese } from '@/features/backend-members/MemberPicker';
import type { ReportDetail } from '../model';
import { useReportDetails, useReportQueue } from './queries';
import { useReportSubjects, type SubjectOf } from './report-subject';
import {
  availabilityNote,
  isOpen,
  outcomeTexts,
  reasonTexts,
  statusTexts,
  statusTones,
  targetTexts,
  type Availability,
  type ReportStatus,
  type ReportTarget,
} from './report-text';
import { ReviewDialog } from './ReportDialogs';
import '@/features/requests/requests.css';
import './api-requests.css';

type QueueRow = {
  id: number;
  version: number;
  status: ReportStatus;
  submittedAt: string;
  updatedAt: string;
  reviewAvailability: Availability;
  outcomeCode?: string | null;
  contentAvailable: boolean;
  target?: ReportTarget | null;
  reasonCode?: string | null;
};

const when = (value?: string | null) => formatServerDateTime(value, 'utc') ?? 'chưa rõ thời gian';

function AdminQueueCard({
  item,
  detail,
  subjectOf,
  userId,
  canReview,
  onReview,
}: {
  item: QueueRow;
  detail: UseQueryResult<ReportDetail> | undefined;
  subjectOf: SubjectOf;
  userId: string;
  canReview: boolean;
  onReview: (report: ReportDetail, mode: 'start' | 'conclude') => void;
}) {
  const note = availabilityNote(item.reviewAvailability);
  const content = detail?.data?.submittedContent;
  const reviewer = detail?.data?.review?.reviewerId;
  const subject = item.contentAvailable
    ? subjectOf(item.target)
    : { title: 'Nội dung được giữ kín', icon: LockKeyhole, href: undefined, person: undefined };
  const Icon = subject.icon;
  return (
    <article className="card requests-report" data-list-key={`report:${item.id}`}>
      <div className="requests-card-top">
        <span className="requests-category">
          <ShieldCheck size={14} aria-hidden="true" />
          Phản ánh về dòng họ{item.target ? ` · ${targetTexts[item.target.type]}` : ''}
        </span>
        <Badge tone={statusTones[item.status]}>{statusTexts[item.status]}</Badge>
      </div>
      <div className="requests-subject">
        {subject.person ? (
          <Avatar name={subject.person} />
        ) : (
          <span className="api-request-icon" aria-hidden="true">
            <Icon size={19} />
          </span>
        )}
        <div>
          <h3>{subject.href ? <Link to={subject.href}>{subject.title}</Link> : subject.title}</h3>
          <p>Nhận lúc {when(item.submittedAt)}</p>
        </div>
      </div>
      {item.contentAvailable && (
        <p className="requests-report-reason">
          <b>{reasonTexts[item.reasonCode ?? ''] ?? 'Phản ánh'}.</b>{' '}
          {content?.description ?? (detail?.isPending ? 'Đang tải nội dung…' : '')}
        </p>
      )}
      {item.outcomeCode && (
        <div className="requests-outcome">
          <CheckCheck size={18} aria-hidden="true" />
          <div>
            <strong>Kết luận</strong>
            <p>{outcomeTexts[item.outcomeCode] ?? 'Đã có kết luận.'}</p>
            {detail?.data?.review?.note && <small>{detail.data.review.note}</small>}
          </div>
        </div>
      )}
      {note && isOpen(item.status) && (
        <p className="api-request-waiting">
          <Hourglass size={15} aria-hidden="true" />
          <span>{note}</span>
        </p>
      )}
      <div className="requests-card-footer">
        <span>Cập nhật {when(item.updatedAt)}</span>
        {canReview && item.reviewAvailability === 'AVAILABLE' && detail?.data && (
          <div className="inline-actions">
            {item.status === 'PENDING' && (
              <button
                type="button"
                className="button button-primary"
                onClick={() => onReview(detail.data!, 'start')}
              >
                Nhận xem xét
              </button>
            )}
            {item.status === 'REVIEWING' && String(reviewer) === userId && (
              <button
                type="button"
                className="button button-primary"
                onClick={() => onReview(detail.data!, 'conclude')}
              >
                Kết luận
              </button>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

/** Owner moderation queue for clan reports inside the Processing Center. */
export function AdminReportQueue() {
  const { clanId, userId } = useActiveClan();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [notice, setNotice] = useState('');
  const [review, setReview] = useState<{ report: ReportDetail; mode: 'start' | 'conclude' } | null>(
    null,
  );
  const queue = useReportQueue(clanId, true);
  const items = useMemo(
    () => queue.data?.pages.flatMap((page) => page.content) ?? [],
    [queue.data],
  );
  const details = useReportDetails(
    items.filter((item) => item.contentAvailable),
    clanId,
  );
  const subjectOf = useReportSubjects(
    items.map((item) => item.target),
    'Nội dung phản ánh',
  );
  const words = foldVietnamese(search);
  const shown = items.filter((item) => {
    if (status !== 'all' && item.status !== status) return false;
    if (!words) return true;
    const title = subjectOf(item.target).title;
    const description = details.get(item.id)?.data?.submittedContent?.description ?? '';
    return foldVietnamese(`${title} ${description}`).includes(words);
  });
  const refreshReports = () =>
    void queryClient.invalidateQueries({
      predicate: (query) =>
        query.queryKey[0] === 'api' &&
        query.queryKey[1] === userId &&
        (query.queryKey[2] === 'reports' || query.queryKey[2] === 'report'),
    });
  const hasFilters = Boolean(search || status !== 'all');

  return (
    <div className="api-admin-reports requests-page api-requests-page">
      {notice && (
        <div key={notice} className="api-request-notice" role="status">
          <SavedMark size={20} />
          <p>{notice}</p>
          <button
            type="button"
            className="button button-ghost"
            aria-label="Ẩn thông báo"
            onClick={() => setNotice('')}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      )}
      <div className="api-admin-reports-note">
        <p>
          Quản trị viên đối chiếu nội dung và ghi nhận kết luận tại đây; phản ánh không tự sửa dữ
          liệu gia phả.
        </p>
        <Link className="text-link" to="/requests">
          Phản ánh cá nhân của bạn <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </div>
      <section className="card admin-filter-bar">
        <label className="admin-search">
          <Search size={18} aria-hidden="true" />
          <input
            className="input"
            aria-label="Tìm phản ánh"
            placeholder="Tìm theo tên hồ sơ hoặc nội dung…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <select
          className="select"
          aria-label="Lọc trạng thái phản ánh"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
        >
          <option value="all">Trạng thái: Tất cả</option>
          {Object.entries(statusTexts).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        {hasFilters && (
          <button
            className="button button-ghost"
            type="button"
            onClick={() => {
              setSearch('');
              setStatus('all');
            }}
          >
            Đặt lại
          </button>
        )}
      </section>
      {queue.isPending ? (
        <WorkspaceSkeleton rows={2} variant="cards" label="Đang tải phản ánh về dòng họ…" />
      ) : queue.isError ? (
        <WorkspaceProblem
          error={queue.error}
          scope="phản ánh về dòng họ"
          retry={() => void queue.refetch()}
        />
      ) : shown.length ? (
        <div className="requests-results" data-request-results aria-busy={queue.isFetching}>
          {shown.map((item) => (
            <AdminQueueCard
              key={item.id}
              item={item}
              detail={details.get(item.id)}
              subjectOf={subjectOf}
              userId={userId}
              canReview={queue.isSuccess}
              onReview={(report, mode) => setReview({ report, mode })}
            />
          ))}
          {queue.hasNextPage && (
            <button
              type="button"
              className="button button-secondary api-request-more"
              disabled={queue.isFetchingNextPage}
              onClick={() => void queue.fetchNextPage()}
            >
              {queue.isFetchingNextPage ? 'Đang tải…' : 'Xem thêm'}
            </button>
          )}
        </div>
      ) : (
        <section className="card">
          <EmptyState
            title={hasFilters ? 'Không có phản ánh phù hợp' : 'Chưa có phản ánh trong trang này.'}
            description={
              hasFilters
                ? 'Thử từ khóa khác hoặc đặt lại bộ lọc trạng thái.'
                : 'Khi thành viên gửi phản ánh về hồ sơ, quan hệ hoặc bài viết, phản ánh sẽ hiện ở đây.'
            }
            action={
              hasFilters ? (
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => {
                    setSearch('');
                    setStatus('all');
                  }}
                >
                  Đặt lại bộ lọc
                </button>
              ) : undefined
            }
          />
        </section>
      )}
      {review && (
        <ReviewDialog
          report={review.report}
          mode={review.mode}
          onChanged={refreshReports}
          onClose={() => setReview(null)}
          onDone={(text) => {
            setReview(null);
            setNotice(text);
            refreshReports();
          }}
        />
      )}
    </div>
  );
}
