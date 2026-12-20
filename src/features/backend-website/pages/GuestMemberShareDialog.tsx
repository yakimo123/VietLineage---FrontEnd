import { useState } from 'react';
import { PanelDialog } from '@/features/backend-workspace/PanelDialog';
import { copyPublicLink, useQrImage } from '@/features/public/QrImage';

export function GuestMemberShareDialog({
  name,
  url,
  onClose,
}: {
  name: string;
  url: string;
  onClose: () => void;
}) {
  const { image, error: qrError } = useQrImage(url);
  const [message, setMessage] = useState('');
  return (
    <PanelDialog title={`Chia sẻ hồ sơ · ${name}`} onClose={onClose}>
      <div className="api-guest-member-share">
        <p>Quét mã để mở đúng hồ sơ của {name} trên trang dòng họ công khai.</p>
        {image ? (
          <img src={image} width={240} height={240} alt={`Mã QR mở hồ sơ ${name}`} />
        ) : (
          <p role={qrError ? 'alert' : 'status'}>{qrError || 'Đang tạo mã QR…'}</p>
        )}
        <label className="field">
          Liên kết hồ sơ
          <input
            className="input"
            readOnly
            value={url}
            onFocus={(event) => event.target.select()}
          />
        </label>
        <div className="inline-actions">
          <button
            type="button"
            className="button button-secondary"
            onClick={() =>
              void copyPublicLink(url)
                .then(() => setMessage('Đã sao chép liên kết.'))
                .catch(() => setMessage('Hãy chọn và sao chép liên kết trong ô trên.'))
            }
          >
            Sao chép liên kết
          </button>
          {image && (
            <a
              className="button button-secondary"
              href={image}
              download={`ho-so-${name
                .normalize('NFD')
                .replace(/[\u0300-\u036f]/g, '')
                .replace(/[^a-zA-Z0-9]+/g, '-')
                .toLowerCase()}-qr.png`}
            >
              Tải QR PNG
            </a>
          )}
          {typeof navigator.share === 'function' && (
            <button
              type="button"
              className="button button-secondary"
              onClick={() =>
                void navigator.share({ title: `Hồ sơ ${name}`, url }).catch(() => undefined)
              }
            >
              Chia sẻ qua ứng dụng
            </button>
          )}
        </div>
        {message && <p role="status">{message}</p>}
        <p>
          Liên kết sẽ ngừng mở hồ sơ nếu dòng họ thu hồi quyền chia sẻ người này hoặc đóng trang
          công khai.
        </p>
      </div>
    </PanelDialog>
  );
}
