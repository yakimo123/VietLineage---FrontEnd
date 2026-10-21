import { useMutation } from '@tanstack/react-query';
import { useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { AlertCircle, LoaderCircle } from 'lucide-react';
import { ApiError } from '@/shared/api/client';
import { ZodError } from 'zod';
import './clan.css';
export function BackendError({ error }: { error: unknown }) {
  return (
    <div className="bc-error" role="alert">
      <AlertCircle size={18} aria-hidden="true" />
      <div>
        <strong>Thao tác chưa hoàn tất</strong>
        <p>
          {error instanceof ZodError
            ? 'Thông tin chưa hợp lệ. Kiểm tra lại độ dài, mã và các trường bắt buộc.'
            : error instanceof ApiError && error.status === 403
              ? 'Tài khoản của bạn chưa có quyền thực hiện thao tác này. Hãy liên hệ quản trị viên dòng họ nếu cần.'
              : error instanceof Error
                ? error.message
                : 'Không thể thực hiện. Vui lòng thử lại.'}
        </p>
        {error instanceof ApiError && error.status === 409 && (
          <p>
            Nội dung bạn đang nhập được giữ nguyên. Hãy tải lại để xem thông tin mới nhất trước khi
            gửi lại.
          </p>
        )}
      </div>
    </div>
  );
}
export function BackendPending({ label = 'Đang tải dữ liệu…' }: { label?: string }) {
  return (
    <p className="bc-pending" role="status">
      <LoaderCircle size={17} aria-hidden="true" />
      {label}
    </p>
  );
}
export function useBackendAction() {
  const mutation = useMutation({
    mutationFn: (operation: () => Promise<unknown>) => operation(),
    retry: false,
  });
  useUnsavedChanges({ dirty: false, pending: mutation.isPending });
  return mutation;
}
export function ActionFeedback({
  action,
  success,
}: {
  action: ReturnType<typeof useBackendAction>;
  success?: string;
}) {
  return (
    <>
      {action.isPending && <BackendPending label="Đang gửi tới máy chủ…" />}
      {action.isError && <BackendError error={action.error} />}
      {action.isSuccess && success && (
        <p className="bc-success" role="status">
          {success}
        </p>
      )}
    </>
  );
}
export function useUnsavedDraft(dirty: boolean) {
  return useUnsavedChanges({ dirty, description: 'Biểu mẫu máy chủ đang có nội dung chưa lưu.' });
}
export function BackendPagination({
  page,
  last,
  busy,
  onPage,
}: {
  page: number;
  last: boolean;
  busy: boolean;
  onPage: (page: number) => void;
}) {
  return (
    <nav className="bc-pagination" aria-label="Phân trang dữ liệu">
      <button
        className="button button-secondary"
        type="button"
        disabled={page === 0 || busy}
        onClick={() => onPage(page - 1)}
      >
        Trước
      </button>
      <span>Trang {page + 1}</span>
      <button
        className="button button-secondary"
        type="button"
        disabled={last || busy}
        onClick={() => onPage(page + 1)}
      >
        Sau
      </button>
    </nav>
  );
}
