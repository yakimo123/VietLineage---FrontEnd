import type { ReactNode } from 'react';

type DependencyQuery = {
  isPending: boolean;
  isError: boolean;
  isFetching: boolean;
  fetchStatus: 'idle' | 'fetching' | 'paused';
  refetch: () => unknown;
};

/** A cached primary response stays usable, with an explicit freshness warning. */
export function AdministrationRefreshStatus({ query }: { query: DependencyQuery }) {
  if (query.isError)
    return (
      <div className="notice admin-dependency-state admin-dependency-state--error" role="alert">
        <span>
          Chưa cập nhật được dữ liệu quản trị; đang hiển thị dữ liệu đã tải trước. Nội dung có thể
          chưa phản ánh thay đổi mới nhất.
        </span>
        <button
          className="button button-secondary"
          disabled={query.isFetching}
          onClick={() => void query.refetch()}
          aria-label="Thử tải lại dữ liệu quản trị"
        >
          {query.isFetching ? 'Đang thử lại…' : 'Thử tải lại'}
        </button>
      </div>
    );
  if (query.isFetching || query.fetchStatus === 'paused')
    return (
      <div className="notice admin-dependency-state" role="status">
        {query.fetchStatus === 'paused' ? 'Đang chờ kết nối' : 'Đang cập nhật'} dữ liệu quản trị —
        đang hiển thị dữ liệu đã tải trước.
      </div>
    );
  return null;
}

/** Partial data is usable, but a missing dependency must never masquerade as a zero total. */
export function AdministrationDependency({
  query,
  label,
  children,
}: {
  query: DependencyQuery;
  label: string;
  children?: ReactNode;
}) {
  if (query.isPending)
    return (
      <div className="admin-dependency-state" role="status">
        <span>
          {query.fetchStatus === 'paused'
            ? `Đang chờ kết nối để tải ${label}…`
            : `Đang tải ${label}…`}
        </span>
        <small>Chưa có số liệu đầy đủ.</small>
      </div>
    );
  if (query.isError)
    return (
      <div className="admin-dependency-state admin-dependency-state--error" role="alert">
        <span>Chưa tải được {label}.</span>
        <button
          className="button button-ghost"
          disabled={query.isFetching}
          onClick={() => void query.refetch()}
          aria-label={`Thử tải lại ${label}`}
        >
          {query.isFetching ? 'Đang thử lại…' : 'Thử tải lại'}
        </button>
      </div>
    );
  return (
    <>
      {children}
      {(query.isFetching || query.fetchStatus === 'paused') && (
        <small className="admin-dependency-refresh" role="status">
          {query.fetchStatus === 'paused' ? 'Đang chờ kết nối' : 'Đang cập nhật'} — đang hiển thị dữ
          liệu đã tải trước.
        </small>
      )}
    </>
  );
}
