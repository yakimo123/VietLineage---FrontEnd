import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  ExternalLink,
  LockKeyhole,
  Printer,
  QrCode,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { Avatar, Badge, EmptyState, PageHeading, PageLoading } from '@/shared/ui';
import { useMembers } from './repository';
import {
  getQrState,
  publicProfileUrl,
  useManageQr,
  usePublicMember,
} from '@/features/public/public-repository';
import { copyPublicLink, useQrImage } from '@/features/public/QrImage';
import { useSession } from '@/features/auth/session';
import { canManageMemberQr } from './access';
import { isDialogBackdropClick } from '@/shared/lib/dialog-backdrop';
import { cycleDialogFocus } from '@/shared/lib/dialog-focus';
import { useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';

export function MemberQrPage() {
  const { session } = useSession();
  const { memberId = '' } = useParams();
  const { data: members = [], isPending, isError, refetch } = useMembers();
  const publicId = `vl-${memberId}`;
  const {
    data: profile,
    isPending: profilePending,
    isError: profileError,
    refetch: refetchProfile,
  } = usePublicMember(publicId);
  const manage = useManageQr();
  const [feedback, setFeedback] = useState('');
  const [confirm, setConfirm] = useState<'disable' | 'regenerate' | null>(null);
  const submittingRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const pending = submitting || manage.isPending;
  const { markClean } = useUnsavedChanges({
    dirty: false,
    pending,
    description: 'Thao tác mã QR đang chờ hoàn tất; không phải đã được hủy.',
  });
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (confirm) dialogRef.current?.showModal();
    else dialogRef.current?.close();
  }, [confirm]);
  const state = getQrState(publicId);
  const url = publicProfileUrl(publicId);
  const qr = useQrImage(url);
  const member = members.find((person) => person.id === memberId);
  const canManage = canManageMemberQr(session?.user, memberId);
  if (isPending || profilePending) return <PageLoading embedded />;
  if (isError || profileError)
    return (
      <EmptyState
        title="Chưa tải được hồ sơ"
        action={
          <button
            className="button button-secondary"
            onClick={() => {
              void refetch();
              void refetchProfile();
            }}
          >
            Thử lại
          </button>
        }
      />
    );
  if (!member)
    return (
      <EmptyState
        title="Không tìm thấy thành viên"
        action={
          <Link className="button button-primary" to="/members">
            Về danh sách
          </Link>
        }
      />
    );
  const copy = () => {
    void copyPublicLink(url)
      .then(() => setFeedback('Đã sao chép liên kết hồ sơ công khai.'))
      .catch((error: unknown) =>
        setFeedback(error instanceof Error ? error.message : 'Không sao chép được liên kết.'),
      );
  };
  const closeConfirmation = () => {
    if (submittingRef.current || pending) return;
    setConfirm(null);
    manage.reset();
  };
  const openConfirmation = (action: 'disable' | 'regenerate') => {
    if (submittingRef.current || pending || !canManage) return;
    manage.reset();
    setFeedback('');
    setConfirm(action);
  };
  const update = async (action: 'disable' | 'enable' | 'regenerate') => {
    if (!canManage || submittingRef.current || pending) return;
    submittingRef.current = true;
    setSubmitting(true);
    setFeedback('');
    try {
      await manage.mutateAsync({ publicId, action });
      setFeedback(
        action === 'disable'
          ? 'Đã vô hiệu hóa QR trong dữ liệu cục bộ của trình duyệt này.'
          : action === 'regenerate'
            ? 'Đã tạo phiên bản QR mới. Liên kết phiên bản cũ không mở được trên trình duyệt này.'
            : 'Đã bật lại QR cục bộ.',
      );
      markClean();
      setConfirm(null);
    } catch {
      // The error remains visible. Closing a failed attempt is safe; retry is explicit.
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };
  return (
    <div className="member-qr-page">
      <Link className="members-back-link" to={`/members/${member.id}`}>
        <ArrowLeft size={17} />
        Về hồ sơ thành viên
      </Link>
      <PageHeading
        title="Mã QR cá nhân"
        description="Chia sẻ bản hồ sơ phả hệ được chọn riêng cho người xem công khai."
        actions={
          <>
            <button
              className="button button-secondary"
              onClick={() => window.print()}
              disabled={!profile}
            >
              <Printer size={17} />
              In mã QR
            </button>
            {qr.image && profile && (
              <a
                className="button button-primary"
                href={qr.image}
                download={`VietLineage-${publicId}-QR.png`}
              >
                <Download size={17} />
                Tải mã QR
              </a>
            )}
          </>
        }
      />
      <div className="members-notice">
        <ShieldCheck size={20} />
        <p>
          QR là mã quét thật và chỉ chứa URL. Trạng thái chia sẻ hiện lưu trên trình duyệt; BE cần
          cung cấp URL công khai và kiểm tra quyền trước khi triển khai. Địa chỉ localhost không
          truy cập được từ điện thoại khác.
        </p>
      </div>
      {!profile && state.active ? (
        <EmptyState
          title="Hồ sơ này chưa có bản công khai"
          description="Hồ sơ mới hoặc chưa được chọn không tự động xuất hiện ngoài Internet. Mở hồ sơ Nguyễn Đình An hoặc Nguyễn Đình Minh để thử QR của gia đình mẫu."
          action={
            <Link className="button button-primary" to="/members/an/qr">
              QR hồ sơ mẫu
            </Link>
          }
        />
      ) : (
        <div className="member-qr-grid">
          <section className="card member-qr-card">
            <header>
              <div>
                <h2>
                  <QrCode size={21} />
                  Thẻ QR hồ sơ thành viên
                </h2>
                <p>
                  Mã công khai: {publicId.toUpperCase()} · Phiên bản {state.version}
                </p>
              </div>
              <Badge tone={state.active ? 'green' : 'neutral'}>
                {state.active ? 'Đang hoạt động cục bộ' : 'Đã vô hiệu hóa cục bộ'}
              </Badge>
            </header>
            <div
              className={state.active ? 'member-qr-print-area' : 'member-qr-print-area is-disabled'}
            >
              {state.active ? (
                qr.image ? (
                  <img
                    width="280"
                    height="280"
                    src={qr.image}
                    alt={`Mã QR dẫn tới hồ sơ công khai ${member.fullName}`}
                  />
                ) : (
                  <p role="status">{qr.error || 'Đang tạo mã QR…'}</p>
                )
              ) : (
                <div className="member-qr-disabled">
                  <LockKeyhole size={48} />
                  <strong>Mã QR đã vô hiệu hóa</strong>
                  <p>Bật lại để mở bản hồ sơ công khai mẫu.</p>
                </div>
              )}
              <h3>{member.fullName}</h3>
              <span>VietLineage · Gìn giữ cội nguồn</span>
            </div>
            <label className="field">
              Liên kết công khai
              <input
                className="input"
                readOnly
                value={url}
                aria-label="Liên kết hồ sơ công khai"
                onFocus={(event) => event.target.select()}
              />
            </label>
            <p className="muted">
              Quét bằng camera điện thoại để mở hồ sơ được phép hiển thị công khai.
            </p>
            <div className="member-qr-actions">
              <button className="button button-secondary" onClick={copy} disabled={!state.active}>
                <Copy size={16} />
                Sao chép liên kết
              </button>
              <Link
                className="button button-primary"
                to={`/public/members/${publicId}?v=${state.version}`}
              >
                <ExternalLink size={16} />
                Xem trước hồ sơ
              </Link>
            </div>
          </section>
          <aside className="member-qr-aside">
            <section className="card member-section">
              <h2>Chủ sở hữu hồ sơ</h2>
              <div className="member-qr-owner">
                <Avatar name={member.fullName} size="lg" />
                <div>
                  <h3>{member.fullName}</h3>
                  <code>VL-{member.id.toUpperCase()}</code>
                  <p>Đời thứ {member.generation}</p>
                </div>
              </div>
              <p className="muted">
                Mã QR không chứa bản hồ sơ riêng tư và không tự cấp quyền truy cập cây gia phả.
              </p>
            </section>
            <section className="card member-section">
              <h2>
                <ShieldCheck size={20} />
                Thông tin được hiển thị
              </h2>
              <ul className="member-qr-whitelist">
                {[
                  'Họ tên đã chọn công khai',
                  'Đời thứ trong dòng họ',
                  'Năm sinh – mất của người đã mất',
                  'Nội dung giới thiệu đã chọn',
                  'Quan hệ công khai được giới hạn',
                ].map((item) => (
                  <li key={item}>
                    <Check size={16} />
                    {item}
                  </li>
                ))}
              </ul>
              <p className="member-qr-privacy">
                <LockKeyhole size={18} />
                Không hiển thị ngày sinh chính xác, số điện thoại, email, địa chỉ hoặc giấy tờ cá
                nhân.
              </p>
            </section>
            <section className="card member-section">
              <h2>Quản lý mã QR</h2>
              <p className="muted">
                Cập nhật gần nhất: {new Date(state.updatedAt).toLocaleDateString('vi-VN')}
              </p>
              <p className="muted">
                Thao tác dưới đây chỉ tác động dữ liệu phát triển trong trình duyệt này, không phải
                cơ chế thu hồi truy cập trên máy chủ.
              </p>
              <div className="member-qr-management">
                <button
                  className="button button-secondary"
                  onClick={() => openConfirmation('regenerate')}
                  disabled={pending || !canManage}
                >
                  <RefreshCw size={16} />
                  Tạo lại mã QR
                </button>
                {state.active ? (
                  <button
                    className="button button-secondary"
                    onClick={() => openConfirmation('disable')}
                    disabled={pending || !canManage}
                  >
                    <LockKeyhole size={16} />
                    Vô hiệu hóa mã QR
                  </button>
                ) : (
                  <button
                    className="button button-primary"
                    onClick={() => void update('enable')}
                    disabled={pending || !canManage}
                  >
                    Bật lại mã QR
                  </button>
                )}
              </div>
            </section>
          </aside>
        </div>
      )}
      {feedback && (
        <p className="members-notice" role="status">
          {feedback}
        </p>
      )}
      {manage.isPaused && !confirm && (
        <p className="members-notice" role="status">
          Thao tác mã QR đang chờ kết nối. Giữ trang mở để hoàn tất; thay đổi chưa được lưu.
        </p>
      )}
      {manage.error && !confirm && (
        <p className="field-error" role="alert">
          {manage.error.message}
        </p>
      )}
      <dialog
        ref={dialogRef}
        aria-labelledby="qr-confirm-title"
        className="card member-confirm-dialog"
        aria-busy={pending}
        onKeyDown={cycleDialogFocus}
        onCancel={(event) => {
          event.preventDefault();
          closeConfirmation();
        }}
        onClick={(event) => {
          if (isDialogBackdropClick(event)) closeConfirmation();
        }}
      >
        <h2 id="qr-confirm-title">
          {confirm === 'disable' ? 'Vô hiệu hóa mã QR?' : 'Tạo lại mã QR?'}
        </h2>
        <p>
          {confirm === 'disable'
            ? 'Liên kết hiện tại sẽ hiển thị trạng thái không khả dụng trong trình duyệt này.'
            : 'Phiên bản QR tăng lên; bạn cần tải lại và chia sẻ mã mới.'}
        </p>
        {manage.isPaused && (
          <p className="members-notice" role="status">
            Thao tác đang chờ kết nối. Giữ hộp thoại mở để hoàn tất; thay đổi chưa được lưu và chưa
            được hủy.
          </p>
        )}
        {manage.error && (
          <p className="field-error" role="alert">
            {manage.error.message}
          </p>
        )}
        <div className="inline-actions">
          <button
            className="button button-secondary"
            onClick={closeConfirmation}
            disabled={pending}
            autoFocus
          >
            Hủy
          </button>
          <button
            className="button button-primary"
            onClick={() => {
              if (confirm) void update(confirm);
            }}
            disabled={pending}
          >
            {pending ? 'Đang cập nhật…' : 'Xác nhận'}
          </button>
        </div>
      </dialog>
    </div>
  );
}
