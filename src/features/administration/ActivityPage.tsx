import { useState } from 'react';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  History,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Avatar, Badge, EmptyState } from '@/shared/ui';
import { useMemberProposals } from '@/features/members/repository';
import {
  AdministrationFeedback,
  AdministrationHeader,
  AdminDialog,
  AdminLoading,
  BackToAdministration,
  csvValue,
  downloadAdministrationText,
  formatAdministrationDate,
  normalizeAdministrationSearch,
} from './components';
import { useAdministration } from './repository';
import { activityCategoryLabels } from './types';
import type { AdministrationActivity } from './types';
import { AdministrationDependency, AdministrationRefreshStatus } from './AdministrationDependency';
import './administration.css';

const resultLabels = { success: 'Thành công', pending: 'Đang chờ', rejected: 'Từ chối' } as const;
const importanceLabels = {
  normal: 'Thông thường',
  important: 'Quan trọng',
  security: 'Phân quyền',
} as const;
const pageSize = 10;

export function ActivityPage() {
  const query = useAdministration();
  const memberProposalsQuery = useMemberProposals();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [actor, setActor] = useState('all');
  const [result, setResult] = useState('all');
  const [importance, setImportance] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<AdministrationActivity | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportConfirmed, setExportConfirmed] = useState(false);
  const [feedback, setFeedback] = useState('');
  if (!query.data)
    return (
      <AdminLoading
        pending={query.isPending}
        message={query.error?.message}
        retry={() => void query.refetch()}
      />
    );
  const activity = query.data.activity;
  const usingCachedActivity = query.isError || query.fetchStatus !== 'idle';
  const filtered = activity.filter(
    (entry) =>
      (category === 'all' || entry.category === category) &&
      (actor === 'all' || entry.actor === actor) &&
      (result === 'all' || entry.result === result) &&
      (importance === 'all' || entry.importance === importance) &&
      (!from || Date.parse(entry.createdAt) >= new Date(`${from}T00:00:00`).getTime()) &&
      (!to || Date.parse(entry.createdAt) <= new Date(`${to}T23:59:59.999`).getTime()) &&
      normalizeAdministrationSearch(
        `${entry.title} ${entry.target} ${entry.id} ${entry.details}`,
      ).includes(normalizeAdministrationSearch(search)),
  );
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const shown = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const dateError = from && to && from > to;
  const activeFilters = [
    category !== 'all',
    actor !== 'all',
    result !== 'all',
    importance !== 'all',
    !!from,
    !!to,
    !!search,
  ].filter(Boolean).length;
  function reset() {
    setSearch('');
    setCategory('all');
    setActor('all');
    setResult('all');
    setImportance('all');
    setFrom('');
    setTo('');
    setPage(1);
  }
  function exportActivity() {
    if (!exportConfirmed || dateError) return;
    const rows = [
      [
        'Mã hoạt động',
        'Thời gian',
        'Người thực hiện',
        'Hoạt động',
        'Đối tượng',
        'Nhóm',
        'Kết quả',
        'Mức độ',
        'Chi tiết',
      ],
      ...filtered.map((entry) => [
        entry.id,
        formatAdministrationDate(entry.createdAt),
        entry.actor,
        entry.title,
        entry.target,
        activityCategoryLabels[entry.category],
        resultLabels[entry.result],
        importanceLabels[entry.importance],
        entry.details,
      ]),
    ];
    downloadAdministrationText(
      'VietLineage-nhat-ky-phat-trien.csv',
      `\uFEFF${rows.map((row) => row.map(csvValue).join(',')).join('\r\n')}`,
      'text/csv;charset=utf-8',
    );
    setExportOpen(false);
    setFeedback(
      `Đã xuất ${filtered.length} hoạt động phù hợp với bộ lọc ra CSV. Tệp chỉ chứa nhật ký cục bộ của trình duyệt này.${usingCachedActivity ? ' Đây là bản dữ liệu đã tải trước, chưa xác nhận được cập nhật mới nhất.' : ''}`,
    );
  }
  return (
    <div className="administration-page">
      <AdministrationHeader
        title="Lịch sử hoạt động"
        description="Theo dõi các thay đổi, quyết định phê duyệt và thao tác quan trọng trong dòng họ."
        actions={
          <>
            <BackToAdministration />
            <button
              className="button button-primary"
              onClick={() => {
                setExportOpen(true);
                setExportConfirmed(false);
              }}
            >
              <Download size={17} />
              Xuất nhật ký
            </button>
          </>
        }
      />
      <AdministrationRefreshStatus query={query} />
      {feedback && <AdministrationFeedback message={feedback} />}
      <section className="admin-stat-grid" aria-label="Thống kê hoạt động">
        <article className="card admin-stat">
          <span>
            Tổng hoạt động
            <History size={20} />
          </span>
          <strong>{activity.length}</strong>
          <small>Trong dữ liệu trên máy này</small>
        </article>
        <article className="card admin-stat">
          <span>
            Thay đổi đã duyệt
            <ShieldCheck size={20} />
          </span>
          <strong>
            {
              activity.filter(
                (entry) => entry.category === 'approval' && entry.result === 'success',
              ).length
            }
          </strong>
          <small>Quyết định cục bộ</small>
        </article>
        <article className="card admin-stat">
          <span>Yêu cầu đang chờ</span>
          <AdministrationDependency query={memberProposalsQuery} label="đề xuất hồ sơ">
            <strong>
              {query.data.proposals.filter((proposal) => proposal.status === 'pending').length +
                (memberProposalsQuery.data ?? []).filter(
                  (proposal) => proposal.status === 'pending',
                ).length}
            </strong>
            <small>Đề xuất và yêu cầu chưa xử lý</small>
          </AdministrationDependency>
        </article>
        <article className="card admin-stat">
          <span>Thao tác phân quyền</span>
          <strong>{activity.filter((entry) => entry.importance === 'security').length}</strong>
          <small>Cấu hình phát triển</small>
        </article>
      </section>
      <section className="card admin-activity-filters">
        <div className="admin-filter-bar">
          <label className="admin-search">
            <Search size={18} />
            <input
              className="input"
              aria-label="Tìm hoạt động"
              placeholder="Tìm nội dung, đối tượng hoặc mã…"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
            />
          </label>
          <select
            className="select"
            aria-label="Loại hoạt động"
            value={category}
            onChange={(event) => {
              setCategory(event.target.value);
              setPage(1);
            }}
          >
            <option value="all">Loại hoạt động: Tất cả</option>
            {Object.entries(activityCategoryLabels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
          <select
            className="select"
            aria-label="Người thực hiện"
            value={actor}
            onChange={(event) => {
              setActor(event.target.value);
              setPage(1);
            }}
          >
            <option value="all">Người thực hiện: Tất cả</option>
            {[...new Set(activity.map((entry) => entry.actor))].map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
          <select
            className="select"
            aria-label="Kết quả hoạt động"
            value={result}
            onChange={(event) => {
              setResult(event.target.value);
              setPage(1);
            }}
          >
            <option value="all">Kết quả: Tất cả</option>
            {Object.entries(resultLabels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
          <select
            className="select"
            aria-label="Mức độ hoạt động"
            value={importance}
            onChange={(event) => {
              setImportance(event.target.value);
              setPage(1);
            }}
          >
            <option value="all">Mức độ: Tất cả</option>
            {Object.entries(importanceLabels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="admin-date-filters">
          <label className="field">
            Từ ngày
            <input
              className="input"
              type="date"
              value={from}
              max={to || undefined}
              onChange={(event) => {
                setFrom(event.target.value);
                setPage(1);
              }}
            />
          </label>
          <label className="field">
            Đến ngày
            <input
              className="input"
              type="date"
              value={to}
              min={from || undefined}
              onChange={(event) => {
                setTo(event.target.value);
                setPage(1);
              }}
            />
          </label>
          <button className="button button-ghost" onClick={reset}>
            Đặt lại bộ lọc
          </button>
          {activeFilters > 0 && <Badge tone="neutral">{activeFilters} bộ lọc đang áp dụng</Badge>}
        </div>
        {dateError && (
          <AdministrationFeedback error message="Ngày bắt đầu không được sau ngày kết thúc." />
        )}
      </section>
      <section className="card admin-activity-table">
        <div
          className="table-wrap"
          role="region"
          aria-label="Bảng nhật ký hoạt động, cuộn ngang để xem đầy đủ"
          tabIndex={0}
        >
          <table className="data-table">
            <thead>
              <tr>
                <th>Thời gian</th>
                <th>Người thực hiện</th>
                <th>Hoạt động</th>
                <th>Đối tượng</th>
                <th>Kết quả & chi tiết</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((entry) => (
                <tr key={entry.id}>
                  <td>
                    <time dateTime={entry.createdAt}>
                      {formatAdministrationDate(entry.createdAt)}
                    </time>
                  </td>
                  <td>
                    <div className="admin-person">
                      <Avatar name={entry.actor} size="sm" />
                      <span>
                        <strong>{entry.actor}</strong>
                        <small>Phạm vi: Toàn dòng họ</small>
                      </span>
                    </div>
                  </td>
                  <td>
                    <strong>{entry.title}</strong>
                    <small>{activityCategoryLabels[entry.category]}</small>
                    <Badge tone={entry.importance === 'normal' ? 'neutral' : 'gold'}>
                      {importanceLabels[entry.importance]}
                    </Badge>
                  </td>
                  <td>{entry.target}</td>
                  <td>
                    <Badge
                      tone={
                        entry.result === 'success'
                          ? 'green'
                          : entry.result === 'pending'
                            ? 'gold'
                            : 'neutral'
                      }
                    >
                      {resultLabels[entry.result]}
                    </Badge>
                    <button className="admin-table-detail" onClick={() => setDetail(entry)}>
                      Xem chi tiết <ArrowRight size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!shown.length && (
          <EmptyState
            title="Không có hoạt động phù hợp"
            description="Thử bỏ bộ lọc thời gian hoặc người thực hiện."
            action={
              <button className="button button-secondary" onClick={reset}>
                Đặt lại bộ lọc
              </button>
            }
          />
        )}
        <footer className="admin-table-footer">
          <p role="status">
            {filtered.length
              ? `Hiển thị ${(currentPage - 1) * pageSize + 1}–${Math.min(currentPage * pageSize, filtered.length)} trong ${filtered.length} hoạt động`
              : '0 hoạt động'}
          </p>
          <div className="inline-actions">
            <button
              className="button button-secondary"
              aria-label="Trang hoạt động trước"
              disabled={currentPage <= 1}
              onClick={() => setPage(currentPage - 1)}
            >
              <ChevronLeft size={16} />
              Trước
            </button>
            <span>
              {currentPage} / {pageCount}
            </span>
            <button
              className="button button-secondary"
              aria-label="Trang hoạt động sau"
              disabled={currentPage >= pageCount}
              onClick={() => setPage(currentPage + 1)}
            >
              Tiếp
              <ChevronRight size={16} />
            </button>
          </div>
        </footer>
      </section>
      {detail && (
        <AdminDialog drawer title={detail.title} onClose={() => setDetail(null)}>
          <div className="admin-detail-meta">
            <code>{detail.id}</code>
            <span>{formatAdministrationDate(detail.createdAt)}</span>
            <Badge
              tone={
                detail.result === 'success'
                  ? 'green'
                  : detail.result === 'pending'
                    ? 'gold'
                    : 'neutral'
              }
            >
              {resultLabels[detail.result]}
            </Badge>
          </div>
          <section className="admin-detail-section">
            <h3>Người thực hiện</h3>
            <div className="admin-person">
              <Avatar name={detail.actor} />
              <span>
                <strong>{detail.actor}</strong>
                <small>Nhật ký phát triển trên trình duyệt hiện tại</small>
              </span>
            </div>
          </section>
          <section className="admin-detail-section">
            <h3>Chi tiết hoạt động</h3>
            <p>{detail.details}</p>
            <dl>
              <div>
                <dt>Đối tượng</dt>
                <dd>{detail.target}</dd>
              </div>
              <div>
                <dt>Loại hoạt động</dt>
                <dd>{activityCategoryLabels[detail.category]}</dd>
              </div>
            </dl>
          </section>
          {detail.fields && (
            <section className="admin-detail-section">
              <h3>So sánh dữ liệu thay đổi</h3>
              {detail.fields.map((field) => (
                <div className="admin-audit-field" key={field.label}>
                  <strong>{field.label}</strong>
                  <span>{field.before}</span>
                  <ArrowRight size={16} />
                  <span>{field.after}</span>
                </div>
              ))}
            </section>
          )}
          <div className="notice">
            <ShieldCheck size={18} />
            <p>
              Nhật ký này có thể bị thay đổi hoặc xóa trong trình duyệt. Chưa có IP, chữ ký số, định
              danh người duyệt hoặc tính bất biến do máy chủ xác thực.
            </p>
          </div>
          <div className="admin-footer-actions">
            {detail.proposalId && (
              <Link
                className="button button-secondary"
                to={`/administration/approvals?request=${detail.proposalId}`}
              >
                <Eye size={16} />
                Yêu cầu liên quan
              </Link>
            )}
            <button className="button button-primary" onClick={() => setDetail(null)}>
              Đóng
            </button>
          </div>
        </AdminDialog>
      )}
      {exportOpen && (
        <AdminDialog title="Xuất nhật ký hoạt động dòng họ" onClose={() => setExportOpen(false)}>
          <p className="muted">
            Tệp CSV chứa đúng {filtered.length} hoạt động đang phù hợp với bộ lọc.
          </p>
          {usingCachedActivity && (
            <p className="notice" role="status">
              Tệp xuất dùng dữ liệu đã tải trước. Chưa xác nhận được cập nhật mới nhất; thử tải lại
              trước khi xuất nếu cần bản mới.
            </p>
          )}
          <dl className="admin-export-summary">
            <div>
              <dt>Khoảng thời gian</dt>
              <dd>
                {from || 'Không giới hạn'} – {to || 'Không giới hạn'}
              </dd>
            </div>
            <div>
              <dt>Phạm vi</dt>
              <dd>Dòng họ Nguyễn Đình • Dữ liệu phát triển</dd>
            </div>
            <div>
              <dt>Định dạng</dt>
              <dd>CSV UTF-8, mở bằng Excel</dd>
            </div>
          </dl>
          <div className="notice">
            <ShieldCheck size={18} />
            <p>
              Nhật ký có thể chứa thông tin hồ sơ và nội dung quản trị. Chỉ chia sẻ đúng người có
              trách nhiệm.
            </p>
          </div>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={exportConfirmed}
              onChange={(event) => setExportConfirmed(event.target.checked)}
            />
            <span>Tôi hiểu phạm vi của dữ liệu cục bộ và sẽ bảo quản tệp xuất.</span>
          </label>
          <div className="admin-footer-actions">
            <button className="button button-secondary" onClick={() => setExportOpen(false)}>
              Hủy
            </button>
            <button
              className="button button-primary"
              disabled={!exportConfirmed || !!dateError}
              onClick={exportActivity}
            >
              <Download size={17} />
              Xác nhận xuất nhật ký
            </button>
          </div>
        </AdminDialog>
      )}
    </div>
  );
}
