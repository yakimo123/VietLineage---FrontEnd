import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AlertCircle, CheckCircle2, LoaderCircle, RefreshCw } from 'lucide-react';
import { ApiError } from '@/shared/api/client';
import './native.css';

export function nativeError(error: unknown): string {
  const messages: Record<string, string> = {
    DONATION_BANK_POLICY_UNAPPROVED:
      'Nguồn ngân hàng chưa được backend phê duyệt. Không có tài khoản nhận tiền được tạo hoặc xác minh.',
    DONATION_PROOF_UNAVAILABLE:
      'Kho chứng từ riêng tư chưa được cấu hình. Chưa có chứng từ nào được xác nhận.',
    WEBSITE_SHARING_UNAVAILABLE:
      'Chính sách chia sẻ website chưa được backend mở. Nội dung chưa được công bố công khai.',
    REPORT_INTAKE_UNAVAILABLE: 'Kênh tiếp nhận phản ánh chưa được backend mở. Chưa gửi thành công.',
    REPORT_POLICY_UNAVAILABLE:
      'Kênh tiếp nhận phản ánh đang được chuẩn bị. Máy chủ chưa tiếp nhận yêu cầu; nội dung đã nhập vẫn được giữ để thử lại.',
  };
  if (error instanceof ApiError && error.errorCode && messages[error.errorCode])
    return messages[error.errorCode];
  return error instanceof Error ? error.message : 'Yêu cầu chưa hoàn tất. Vui lòng thử lại.';
}
export function NativeError({ error, retry }: { error: unknown; retry?: () => void }) {
  return (
    <div className="native-alert native-alert-error" role="alert">
      <AlertCircle size={20} aria-hidden="true" />
      <div>
        <strong>Chưa thực hiện được yêu cầu</strong>
        <p>{nativeError(error)}</p>
        {retry && (
          <button type="button" className="button button-secondary" onClick={retry}>
            <RefreshCw size={15} />
            Thử lại
          </button>
        )}
      </div>
    </div>
  );
}
export function NativeLoading({
  children = 'Đang tải dữ liệu máy chủ…',
}: {
  children?: ReactNode;
}) {
  return (
    <div className="native-loading" role="status">
      <LoaderCircle size={19} aria-hidden="true" />
      <span>{children}</span>
    </div>
  );
}
export function NativeNotice({
  children,
  success = false,
}: {
  children: ReactNode;
  success?: boolean;
}) {
  return (
    <div className={`native-alert ${success ? 'native-alert-success' : ''}`} role="status">
      {success ? (
        <CheckCircle2 size={20} aria-hidden="true" />
      ) : (
        <AlertCircle size={20} aria-hidden="true" />
      )}
      <div>{children}</div>
    </div>
  );
}
export function NativeSection({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="native-section">
      <div className="native-section-heading">
        <div>
          <h3>{title}</h3>
          {description && <p>{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
export function NativePager({
  page,
  last,
  busy,
  onChange,
}: {
  page: number;
  last: boolean;
  busy?: boolean;
  onChange: (page: number) => void;
}) {
  return (
    <nav className="native-pager" aria-label="Phân trang dữ liệu máy chủ">
      <button
        className="button button-secondary"
        type="button"
        disabled={!page || busy}
        onClick={() => onChange(page - 1)}
      >
        Trước
      </button>
      <span>Trang {page + 1}</span>
      <button
        className="button button-secondary"
        type="button"
        disabled={last || busy}
        onClick={() => onChange(page + 1)}
      >
        Sau
      </button>
    </nav>
  );
}
export function NativeEmpty({
  children = 'Máy chủ chưa có dữ liệu ở trang này.',
}: {
  children?: ReactNode;
}) {
  return <div className="native-empty">{children}</div>;
}
/** Commands stay outside global mutation cache and cannot update unmounted/superseded scopes. */
export function useNativeCommand() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [success, setSuccess] = useState('');
  const alive = useRef(false);
  const inFlight = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  async function run<T>(operation: () => Promise<T>, completed?: (value: T) => void) {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError(null);
    setSuccess('');
    try {
      const result = await operation();
      if (alive.current) {
        completed?.(result);
        setSuccess('Máy chủ đã xác nhận thao tác.');
      }
    } catch (failure) {
      if (alive.current) setError(failure);
    } finally {
      inFlight.current = false;
      if (alive.current) setPending(false);
    }
  }
  return {
    pending,
    error,
    success,
    run,
    clear: () => {
      setError(null);
      setSuccess('');
    },
  };
}
