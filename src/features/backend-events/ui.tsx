import type { ReactNode } from 'react';
import { ApiError } from '@/shared/api/client';
import { eventProblem } from './model';

export function EventError({ error, retry }: { error: unknown; retry?: () => void }) {
  const code = error instanceof ApiError ? error.status : 0;
  return (
    <div className="bke-error" role="alert">
      <strong>
        {code === 403
          ? 'Máy chủ chưa cấp quyền cho thao tác này'
          : code === 409
            ? 'Dữ liệu hoặc trạng thái đã thay đổi'
            : code === 503
              ? 'Dịch vụ chưa sẵn sàng'
              : 'Chưa hoàn tất yêu cầu'}
      </strong>
      <p>{eventProblem(error)}</p>
      {code === 409 && (
        <p>
          Nội dung đang nhập được giữ lại. Tải lại dữ liệu, đối chiếu rồi gửi thao tác mới; không tự
          ghi đè.
        </p>
      )}
      {retry && (
        <button className="button button-secondary" type="button" onClick={retry}>
          Tải lại dữ liệu
        </button>
      )}
    </div>
  );
}
export function EventLoading({ label = 'Đang tải từ máy chủ…' }: { label?: string }) {
  return (
    <div className="bke-loading" role="status">
      <span aria-hidden="true" />
      {label}
    </div>
  );
}
export function Field({
  label,
  children,
  wide = false,
}: {
  label: string;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <label className={wide ? 'bke-field bke-wide' : 'bke-field'}>
      <span>{label}</span>
      {children}
    </label>
  );
}
export function EventPagination({
  page,
  last,
  pending,
  change,
}: {
  page: number;
  last: boolean;
  pending: boolean;
  change: (page: number) => void;
}) {
  return (
    <nav className="bke-pagination" aria-label="Phân trang">
      <button
        type="button"
        className="button button-secondary"
        disabled={page === 0 || pending}
        onClick={() => change(page - 1)}
      >
        Trang trước
      </button>
      <span>Trang {page + 1}</span>
      <button
        type="button"
        className="button button-secondary"
        disabled={last || pending}
        onClick={() => change(page + 1)}
      >
        Trang sau
      </button>
    </nav>
  );
}
export const ownerNote =
  'Quản lý bởi chủ sở hữu dòng họ được BE xác minh. Tên role không tự cấp quyền; máy chủ kiểm tra từng thao tác.';
