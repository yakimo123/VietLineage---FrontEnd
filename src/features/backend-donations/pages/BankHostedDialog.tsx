import { useEffect, useRef, useState } from 'react';
import { ExternalLink, Lock, RefreshCw, ShieldCheck } from 'lucide-react';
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
  const [loaded, setLoaded] = useState(false);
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
      eyebrow="KẾT NỐI NGÂN HÀNG · ĐÓNG GÓP DÒNG HỌ"
      className="sepay-hosted-dialog"
      onClose={onClose}
    >
      <div className="sepay-hosted-bridge">
        <span className="sepay-hosted-bridge-icon" aria-hidden="true">
          <ShieldCheck size={20} />
        </span>
        <div className="sepay-hosted-bridge-copy">
          <div className="sepay-hosted-bridge-title">
            <strong>Cổng thanh toán đối tác SePay</strong>
            <span className="sepay-hosted-badge">Bảo mật ngân hàng</span>
          </div>
          <p>
            Chọn ngân hàng, nhập thông tin và xác thực trực tiếp trong khung đối tác SePay bên dưới.
            VietLineage không thu thập mật khẩu ngân hàng của bạn.
          </p>
        </div>
      </div>
      {!allowed ? (
        <p className="sepay-hosted-alert is-danger" role="alert">
          Địa chỉ liên kết không đúng môi trường. Hãy đóng và kiểm tra kết nối.
        </p>
      ) : expired ? (
        <p className="sepay-hosted-alert is-warning" role="status">
          Phiên liên kết đã hết hạn. Đóng cửa sổ, kiểm tra kết nối trước khi tạo yêu cầu mới.
        </p>
      ) : (
        <div className="sepay-hosted-stage">
          <div className="sepay-hosted-stage-bar">
            <span className="sepay-hosted-stage-label">
              <Lock size={14} aria-hidden="true" />
              Cửa sổ xác thực SePay
            </span>
            <span className={`sepay-hosted-stage-state${loaded ? ' is-ready' : ''}`}>
              {loaded ? 'Sẵn sàng xác thực' : 'Đang tải cổng SePay…'}
            </span>
          </div>
          <div className="sepay-hosted-frame-mat">
            {!loaded && (
              <div className="sepay-hosted-loading" aria-hidden="true">
                <span>Đang mở cổng xác thực ngân hàng SePay…</span>
              </div>
            )}
            <iframe
              ref={frame}
              className={`sepay-hosted-frame${loaded ? ' is-loaded' : ''}`}
              title="SePay Bank Hub"
              src={url}
              referrerPolicy="no-referrer"
              onLoad={() => setLoaded(true)}
            />
          </div>
        </div>
      )}
      {notice && (
        <p className="sepay-hosted-notice" role="status">
          {notice}
        </p>
      )}
      <div className="sepay-hosted-footer">
        <button type="button" className="button button-secondary" onClick={onSync}>
          <RefreshCw size={15} aria-hidden="true" />
          Kiểm tra kết quả
        </button>
        {allowed && !expired && (
          <a
            className="sepay-hosted-external"
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            referrerPolicy="no-referrer"
          >
            Mở trang liên kết SePay
            <ExternalLink size={14} aria-hidden="true" />
          </a>
        )}
      </div>
    </DonationDialog>
  );
}
