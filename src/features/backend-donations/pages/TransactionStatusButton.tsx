import { RefreshCw } from 'lucide-react';
import { formatVietnamDateTime } from '@/shared/lib/vietnam-time';
import './transaction-status.css';

export function TransactionStatusButton({
  busy,
  disabled = false,
  updatedAt,
  onCheck,
  label = 'Kiểm tra trạng thái',
}: {
  busy: boolean;
  disabled?: boolean;
  updatedAt?: number;
  onCheck: () => void;
  label?: string;
}) {
  const stamp = updatedAt ? formatVietnamDateTime(new Date(updatedAt).toISOString(), 'utc') : null;
  return (
    <button
      type="button"
      className="button button-secondary transaction-status-button"
      aria-label={label}
      aria-busy={busy}
      disabled={busy || disabled}
      onClick={onCheck}
      title={stamp ? `Dữ liệu kiểm tra lúc ${stamp} (giờ Việt Nam)` : undefined}
    >
      <RefreshCw size={16} aria-hidden="true" className={busy ? 'is-checking' : undefined} />
      <span>{busy ? 'Đang kiểm tra…' : label}</span>
    </button>
  );
}
