import { useState } from 'react';
import { QrCode } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { PanelDialog } from '@/features/backend-workspace/PanelDialog';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { useQrImage, copyPublicLink } from '@/features/public/QrImage';

export function MemberQrButton({
  memberId,
  name,
  treeId,
}: {
  memberId: number;
  name: string;
  treeId: number;
}) {
  const [params, setParams] = useSearchParams();
  const [open, setOpen] = useState(params.get('qr') === '1');
  const close = () => {
    setOpen(false);
    if (params.has('qr')) {
      const next = new URLSearchParams(params);
      next.delete('qr');
      setParams(next, { replace: true });
    }
  };
  return (
    <>
      <button type="button" className="button button-secondary" onClick={() => setOpen(true)}>
        <QrCode size={17} /> Mã QR
      </button>
      {open && <MemberQrDialog memberId={memberId} name={name} treeId={treeId} onClose={close} />}
    </>
  );
}

export function MemberQrDialog({
  memberId,
  name,
  treeId,
  onClose,
}: {
  memberId: number;
  name: string;
  treeId: number;
  onClose: () => void;
}) {
  const { clanId, clan } = useActiveClan();
  const [message, setMessage] = useState('');
  let link = '';
  try {
    const base = new URL(import.meta.env.VITE_APP_PUBLIC_URL || window.location.origin);
    if (!['https:', 'http:'].includes(base.protocol) || base.username || base.password)
      throw new Error();
    link = new URL(`/members/${memberId}?clanId=${clanId}&treeId=${treeId}`, base.origin).href;
  } catch {
    /* Invalid deployment configuration is shown below. */
  }
  const { image, error } = useQrImage(link);
  const local = link && ['localhost', '127.0.0.1', '[::1]'].includes(new URL(link).hostname);
  return (
    <PanelDialog
      title={`Mã QR · ${name}`}
      subtitle={clan.name}
      className="api-member-qr-dialog"
      onClose={onClose}
    >
      {!link ? (
        <p role="alert">Địa chỉ trang chưa được cấu hình đúng.</p>
      ) : (
        <>
          {error ? (
            <p role="alert">{error}</p>
          ) : image ? (
            <img
              className="api-member-qr-image"
              width={240}
              height={240}
              src={image}
              alt={`Mã QR hồ sơ ${name}`}
            />
          ) : (
            <p role="status">Đang tạo mã QR…</p>
          )}
          <p>Quét mã để mở hồ sơ. Người xem cần đăng nhập và có quyền truy cập dòng họ.</p>
          {local && (
            <p role="status">
              Liên kết hiện chỉ dùng trên máy này. Cấu hình địa chỉ website trước khi in hoặc chia
              sẻ mã.
            </p>
          )}
          <input className="input" aria-label="Liên kết hồ sơ" value={link} readOnly />
          <div className="inline-actions">
            {image && (
              <a
                className="button button-secondary"
                href={image}
                download={`thanh-vien-${memberId}-qr.png`}
              >
                Tải PNG
              </a>
            )}
            <button
              type="button"
              className="button button-secondary"
              onClick={() => {
                void copyPublicLink(link)
                  .then(() => setMessage('Đã sao chép liên kết.'))
                  .catch(() => setMessage('Hãy chọn và sao chép liên kết trong ô phía trên.'));
              }}
            >
              Sao chép liên kết
            </button>
          </div>
          {message && <p role="status">{message}</p>}
        </>
      )}
    </PanelDialog>
  );
}
