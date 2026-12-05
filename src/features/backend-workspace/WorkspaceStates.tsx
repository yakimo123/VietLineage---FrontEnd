import { Link } from 'react-router-dom';
import { ZodError } from 'zod';
import {
  Hammer,
  KeyRound,
  LockKeyhole,
  RefreshCw,
  SearchX,
  ServerOff,
  WifiOff,
} from 'lucide-react';
import { ApiError, isServiceOutage, isUnavailableFeature } from '@/shared/api/client';
import { useRevealSuccessor } from '@/shared/lib/motion';
import './api-shell.css';

/** Shape-matching placeholders; the shimmer stops under prefers-reduced-motion. */
export function WorkspaceSkeleton({
  rows = 3,
  label = 'Đang tải dữ liệu…',
  variant = 'rows',
}: {
  rows?: number;
  label?: string;
  variant?: 'rows' | 'cards';
}) {
  // The content that replaces the placeholder fades in.
  const ref = useRevealSuccessor<HTMLDivElement>();
  return (
    <div ref={ref} className={`workspace-skeleton workspace-skeleton--${variant}`} role="status">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, index) => (
        <span key={index} className="workspace-skeleton-block" aria-hidden="true">
          <i />
          <i />
        </span>
      ))}
    </div>
  );
}

type ProblemKind =
  'offline' | 'session' | 'denied' | 'missing' | 'developing' | 'outage' | 'conflict' | 'other';
export function problemKind(error: unknown): ProblemKind {
  if (!(error instanceof ApiError)) return 'other';
  if (isUnavailableFeature(error)) return 'developing';
  // A 503 is the server down for now, not a feature still being built (round 7, P1-10).
  if (isServiceOutage(error)) return 'outage';
  if (error.status === 0) return 'offline';
  if (error.status === 401) return 'session';
  if (error.status === 403) return 'denied';
  if (error.status === 404) return 'missing';
  if (error.status === 409) return 'conflict';
  return 'other';
}

/**
 * One consistent, honest error surface: denials and missing data are never shown as empty
 * lists, and unfinished server features are labelled as in development rather than failures.
 */
export function WorkspaceProblem({
  error,
  scope = 'nội dung này',
  retry,
  compact = false,
  title: customTitle,
  description: customDescription,
}: {
  error: unknown;
  scope?: string;
  retry?: () => void;
  compact?: boolean;
  /** Overrides for a denial or empty scope that a page can explain more precisely. */
  title?: string;
  description?: string;
}) {
  const kind = problemKind(error);
  // Input the app refused before sending: its message is the validator's JSON (round 7, P0-2).
  const refused = error instanceof ZodError;
  const Icon =
    kind === 'offline'
      ? WifiOff
      : kind === 'session'
        ? KeyRound
        : kind === 'denied'
          ? LockKeyhole
          : kind === 'developing'
            ? Hammer
            : kind === 'outage'
              ? ServerOff
              : SearchX;
  const title =
    customTitle ??
    (kind === 'offline'
      ? 'Chưa kết nối được'
      : kind === 'session'
        ? 'Phiên đăng nhập đã hết hạn'
        : kind === 'denied'
          ? `Bạn chưa có quyền xem ${scope}`
          : kind === 'missing'
            ? `Không tìm thấy ${scope}`
            : kind === 'developing'
              ? 'Tính năng đang được hoàn thiện'
              : kind === 'outage'
                ? 'Máy chủ đang tạm gián đoạn'
                : kind === 'conflict'
                  ? 'Dữ liệu vừa thay đổi'
                  : refused
                    ? 'Thông tin chưa hợp lệ'
                    : `Chưa tải được ${scope}`);
  const description =
    customDescription ??
    (kind === 'denied'
      ? 'Mỗi dòng họ tự quản lý quyền truy cập. Hãy nhờ quản trị viên dòng họ thêm bạn làm thành viên.'
      : kind === 'missing'
        ? 'Có thể dữ liệu đã bị xóa, hoặc bạn chưa là thành viên của dòng họ này.'
        : kind === 'outage'
          ? 'Chưa có dữ liệu nào được lưu. Vui lòng thử lại sau ít phút.'
          : refused
            ? 'Hãy kiểm tra lại thông tin vừa nhập rồi thử lại.'
            : error instanceof Error
              ? error.message
              : 'Hãy kiểm tra kết nối rồi thử lại.');
  return (
    <div
      className={`workspace-problem workspace-problem--${kind}${compact ? ' is-compact' : ''}`}
      role={kind === 'developing' ? 'status' : 'alert'}
    >
      <span className="workspace-problem-icon" aria-hidden="true">
        <Icon size={compact ? 18 : 22} />
      </span>
      <div>
        <strong>{title}</strong>
        <p>{description}</p>
        {kind === 'session' ? (
          <Link className="button button-secondary" to="/login?returnTo=%2Fdashboard">
            Đăng nhập lại
          </Link>
        ) : (
          retry &&
          kind !== 'developing' && (
            <button type="button" className="button button-secondary" onClick={retry}>
              <RefreshCw size={15} aria-hidden="true" />
              Thử lại
            </button>
          )
        )}
      </div>
    </div>
  );
}

/** Small inline “Đang hoàn thiện” marker for parts of a screen the server does not offer yet. */
export function DevelopingNote({ children }: { children: React.ReactNode }) {
  return (
    <p className="developing-note" role="note">
      <Hammer size={15} aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}
