import { useEffect, useRef, useState } from 'react';
import { DonationDialog } from './DonationDialogs';
import { bankHubHostedOrigin, type BankHubEnvironment } from '../sepay-repository';

/** Same hosted iframe flow as SePay's demo. Messages only trigger a BE refresh. */
export function BankHostedDialog({
  url,
  expiresAt,
  environment,
  onClose,
  onSync,
}: {
  url: string;
  expiresAt: number;
  environment: BankHubEnvironment;
  onClose: () => void;
  onSync: () => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [now, setNow] = useState(() => Date.now());
  const [expiredByProvider, setExpiredByProvider] = useState(false);
  const [notice, setNotice] = useState('');
  const expectedOrigin = bankHubHostedOrigin(environment);
  const allowed = new URL(url).origin === expectedOrigin;
  useEffect(() => {
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, []);
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (
        event.origin !== expectedOrigin ||
        event.source !== frame.current?.contentWindow ||
        !event.data ||
        typeof event.data !== 'object' ||
        typeof event.data.event !== 'string'
      )
        return;
      if (
        [
          'FINISHED_BANK_ACCOUNT_LINK',
          'FINISHED_BANK_ACCOUNT_UNLINK',
          'FINISHED_BANK_ACCOUNT_REACTIVATE',
        ].includes(event.data.event)
      ) {
        setNotice('SePay đã hoàn tất thao tác. Đang chờ hệ thống xác minh kết quả từ ngân hàng…');
        onSync();
      } else if (['BANKHUB_SESSION_EXPIRED', 'BANKHUB_TOKEN_EXPIRED'].includes(event.data.event)) {
        setExpiredByProvider(true);
        onSync();
      } else if (event.data.event === 'BANKHUB_CLOSE_LINK') {
        onSync();
        onClose();
      }
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [expectedOrigin, onClose, onSync]);
  const expired = expiredByProvider || now >= expiresAt;
  return (
    <DonationDialog
      title="Liên kết ngân hàng qua SePay"
      className="sepay-hosted-dialog"
      onClose={onClose}
    >
      <p className="donation-dialog-intro">
        {environment === 'SANDBOX' ? 'Cổng SePay (môi trường thử nghiệm)' : 'Cổng SePay chính thức'}{' '}
        · Chọn ngân hàng, nhập thông tin và xác thực ngay trong cửa sổ này.
      </p>
      {!allowed ? (
        <p role="alert">Địa chỉ liên kết không đúng môi trường. Hãy đóng và kiểm tra kết nối.</p>
      ) : expired ? (
        <p role="status">
          Phiên liên kết đã hết hạn. Đóng cửa sổ, kiểm tra kết nối trước khi tạo yêu cầu mới.
        </p>
      ) : (
        <iframe
          ref={frame}
          className="sepay-hosted-frame"
          title="SePay Bank Hub"
          src={url}
          referrerPolicy="no-referrer"
        />
      )}
      {notice && <p role="status">{notice}</p>}
      <div className="sepay-hosted-footer">
        <button type="button" className="button button-secondary" onClick={onSync}>
          Kiểm tra kết quả
        </button>
        {allowed && !expired && (
          <a
            className="donation-text-button"
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            referrerPolicy="no-referrer"
          >
            Mở trang liên kết SePay
          </a>
        )}
      </div>
    </DonationDialog>
  );
}
