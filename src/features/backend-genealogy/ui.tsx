import type { ReactNode } from 'react';
import { ZodError } from 'zod';
import { ApiError } from '@/shared/api/client';
/** A ZodError's own message is a JSON dump; of its rules, only ours are written in Vietnamese. */
function reason(error: unknown) {
  if (error instanceof ZodError)
    return (
      error.issues.find((issue) => /[À-ỹ]/.test(issue.message))?.message ??
      'Hãy kiểm tra lại thông tin vừa nhập rồi thử lại.'
    );
  return error instanceof Error ? error.message : 'Vui lòng thử lại.';
}
export function ResultError({ error }: { error: unknown }) {
  if (!error) return null;
  const conflict = error instanceof ApiError && error.status === 409;
  const denied = error instanceof ApiError && [403, 404].includes(error.status);
  return (
    <div className="bg-error" role="alert">
      <strong>
        {conflict
          ? 'Chưa lưu — dữ liệu có xung đột'
          : denied
            ? 'Máy chủ chưa cho phép thao tác'
            : 'Chưa thực hiện được'}
      </strong>
      <p>{reason(error)}</p>
      {conflict && (
        <p>
          Bản nhập được giữ nguyên. Hủy chỉnh sửa và tải lại dữ liệu để đối chiếu; không tự ghi đè.
        </p>
      )}
      {error instanceof ApiError && error.errorCode && <small>Mã: {error.errorCode}</small>}
    </div>
  );
}
export function Loading() {
  return (
    <p className="bg-loading" role="status">
      Đang tải dữ liệu từ máy chủ…
    </p>
  );
}
export function Notice({ children }: { children: ReactNode }) {
  return <p className="bg-notice">{children}</p>;
}
export function Pagination({
  page,
  last,
  busy,
  onChange,
}: {
  page: number;
  last?: boolean | null;
  busy: boolean;
  onChange: (page: number) => void;
}) {
  return (
    <div className="bg-pagination">
      <button
        type="button"
        className="button button-secondary"
        disabled={page === 0 || busy}
        onClick={() => onChange(page - 1)}
      >
        Trang trước
      </button>
      <span>Trang {page + 1}</span>
      <button
        type="button"
        className="button button-secondary"
        disabled={last !== false || busy}
        onClick={() => onChange(page + 1)}
      >
        Trang sau
      </button>
    </div>
  );
}
export function Options({ values }: { values: Record<string, string> }) {
  return Object.entries(values).map(([value, text]) => (
    <option key={value} value={value}>
      {text}
    </option>
  ));
}
export function ReadableValue({ value }: { value: unknown }) {
  if (value == null) return <>—</>;
  if (typeof value !== 'object') return <>{String(value)}</>;
  return (
    <dl className="bg-readable">
      {Object.entries(value).map(([key, item]) => (
        <div key={key}>
          <dt>{key}</dt>
          <dd>
            <ReadableValue value={item} />
          </dd>
        </div>
      ))}
    </dl>
  );
}
export function SourceValue({ text }: { text: string | null | undefined }) {
  if (!text) return <>Không có bản dữ liệu</>;
  let value: unknown = text;
  try {
    value = JSON.parse(text);
  } catch {
    /* Some audit values are prose, not JSON. */
  }
  return <ReadableValue value={value} />;
}
