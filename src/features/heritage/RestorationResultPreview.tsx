import { useEffect, useId, useRef, useState } from 'react';
import {
  Check,
  CircleAlert,
  Download,
  Eye,
  Image,
  LockKeyhole,
  RotateCcw,
  Save,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useSession } from '@/features/auth/session';
import { isMockMode } from '@/shared/config/env';
import {
  initialRestorationPreview,
  RESTORATION_PREVIEW_FILENAME,
  RESTORATION_PREVIEW_IMAGE,
  restorationPreviewRepository,
  transitionRestorationPreview,
  type RestorationPreviewState,
} from './restoration-preview';
import './restoration-preview.css';

function PreviewDialog({ actorId, onClose }: { actorId: string; onClose: () => void }) {
  const [state, setState] = useState<RestorationPreviewState>({ ...initialRestorationPreview });
  const [split, setSplit] = useState(50);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [privateConsent, setPrivateConsent] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const mounted = useRef(true);
  const titleId = useId();
  const formId = useId();
  useEffect(() => {
    mounted.current = true;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const element = dialog.current;
    if (!element?.open) element?.showModal();
    return () => {
      mounted.current = false;
      element?.close();
      if (previous?.isConnected) previous.focus();
    };
  }, []);

  function accept() {
    setError('');
    setRejecting(false);
    setState((current) => transitionRestorationPreview(current, { type: 'accept' }));
  }
  function reject() {
    try {
      setState(transitionRestorationPreview(state, { type: 'reject', reason }));
      setRejecting(false);
      setError('');
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Kiểm tra lý do đánh giá.');
    }
  }
  async function save() {
    if (saving) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const result = await restorationPreviewRepository.save(actorId, {
        status: state.status,
        privateConsent,
      });
      if (!mounted.current) return;
      setState((current) => transitionRestorationPreview(current, { type: 'saved' }));
      setNotice(
        result.alreadySaved
          ? 'Mẫu giao diện đã có trong thư viện cá nhân. Không tạo bản sao.'
          : 'Đã lưu ảnh mẫu riêng tư trên thiết bị. Không có ảnh nào được xử lý bằng AI hoặc công khai.',
      );
    } catch (issue) {
      if (mounted.current)
        setError(issue instanceof Error ? issue.message : 'Không lưu được ảnh mẫu.');
    } finally {
      if (mounted.current) setSaving(false);
    }
  }

  return (
    <dialog
      className="restoration-preview-dialog"
      ref={dialog}
      aria-labelledby={titleId}
      aria-busy={saving}
      onCancel={(event) => {
        if (saving) event.preventDefault();
        else {
          event.preventDefault();
          onClose();
        }
      }}
    >
      <header className="restoration-preview-header">
        <div>
          <span className="eyebrow">MẪU GIAO DIỆN · KHÔNG PHẢI KẾT QUẢ AI</span>
          <h2 id={titleId}>Một ký ức, hai góc nhìn</h2>
          <p>Thử đối chiếu, đánh giá và lưu ảnh mẫu trước khi dịch vụ AI được kết nối.</p>
        </div>
        <button
          type="button"
          className="icon-button"
          disabled={saving}
          aria-label="Đóng mẫu giao diện kết quả"
          onClick={onClose}
        >
          <X size={21} aria-hidden="true" />
        </button>
      </header>
      <div className="restoration-preview-warning">
        <CircleAlert size={18} aria-hidden="true" />
        <p>
          Hai phía sử dụng <strong>cùng một ảnh gia đình đi kèm ứng dụng</strong>. Bên trái chỉ có
          hiệu ứng màu CSS. Đây không phải ảnh phục hồi và không liên quan đến ảnh bạn đã chọn hoặc
          tải lên.
        </p>
      </div>
      <div className="restoration-preview-progress" aria-label="Trạng thái đánh giá mẫu">
        <span className="active">1. Xem mẫu</span>
        <span className={state.status !== 'review' ? 'active' : ''}>2. Đánh giá</span>
        <span className={state.status === 'saved' ? 'active' : ''}>3. Lưu riêng tư</span>
      </div>
      <div className="restoration-preview-layout">
        <section className="restoration-preview-visual" aria-label="Đối chiếu hiệu ứng màu ảnh mẫu">
          <div className="restoration-preview-compare">
            <img
              src={RESTORATION_PREVIEW_IMAGE}
              alt="Ảnh gia đình mẫu của ứng dụng, chưa qua xử lý AI"
              onLoad={() => setImageLoaded(true)}
              onError={() => setImageFailed(true)}
            />
            <div
              className="restoration-preview-aged"
              style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}
              aria-hidden="true"
            >
              <img src={RESTORATION_PREVIEW_IMAGE} alt="" />
            </div>
            <span className="restoration-preview-image-label restoration-preview-original-label">
              Hiệu ứng màu cũ · CSS
            </span>
            <span className="restoration-preview-image-label restoration-preview-color-label">
              Ảnh mẫu gốc · Không AI
            </span>
            <span
              className="restoration-preview-divider"
              style={{ left: `${split}%` }}
              aria-hidden="true"
            >
              <span>↔</span>
            </span>
            {!imageLoaded && !imageFailed && (
              <div className="restoration-preview-image-status" role="status">
                Đang tải ảnh mẫu đi kèm ứng dụng…
              </div>
            )}
            {imageFailed && (
              <div className="restoration-preview-image-status" role="alert">
                <Image size={32} aria-hidden="true" />
                <p>Không tải được ảnh mẫu. Đóng và mở lại để thử.</p>
              </div>
            )}
          </div>
          <label className="restoration-preview-slider">
            Kéo để đối chiếu hiệu ứng màu
            <input
              type="range"
              min={0}
              max={100}
              value={split}
              onChange={(event) => setSplit(Number(event.target.value))}
              aria-valuetext={`${split}% hiển thị hiệu ứng cũ, ${100 - split}% ảnh mẫu gốc`}
            />
          </label>
          <p className="restoration-preview-visual-note">
            Dùng phím mũi tên khi chọn thanh trượt. Tải xuống hoặc lưu sẽ dùng ảnh mẫu gốc, không áp
            dụng hiệu ứng CSS.
          </p>
        </section>
        <aside className="restoration-preview-review">
          <span className={`restoration-preview-state restoration-preview-state-${state.status}`}>
            {state.status === 'review'
              ? 'Chờ bạn đánh giá · mẫu'
              : state.status === 'accepted'
                ? 'Bạn đã chấp nhận mẫu'
                : state.status === 'rejected'
                  ? 'Bạn đã từ chối mẫu'
                  : 'Đã lưu mẫu riêng tư'}
          </span>
          <h3>Kiểm tra trước khi lưu</h3>
          <ul>
            <li>Khuôn mặt và chi tiết có còn phù hợp?</li>
            <li>Trang phục, chữ viết cần được đối chiếu bản gốc.</li>
            <li>Không coi chi tiết AI suy đoán là dữ kiện lịch sử.</li>
          </ul>
          <p className="restoration-preview-review-note">
            Đánh giá ở đây chỉ thay đổi trạng thái giao diện mẫu; không gửi lệnh chạy lại hay tính
            phí AI.
          </p>
          {state.status === 'review' && !rejecting && (
            <div className="restoration-preview-decision-buttons">
              <button
                type="button"
                className="button button-primary"
                disabled={!imageLoaded || imageFailed}
                onClick={accept}
              >
                <Check size={17} aria-hidden="true" />
                Chấp nhận mẫu giao diện
              </button>
              <button
                type="button"
                className="button button-secondary"
                onClick={() => {
                  setRejecting(true);
                  setError('');
                }}
              >
                Không dùng mẫu này
              </button>
            </div>
          )}
          {state.status === 'review' && rejecting && (
            <div className="restoration-preview-rejection">
              <label htmlFor={formId}>
                Lý do đánh giá mẫu
                <textarea
                  id={formId}
                  className="input"
                  rows={3}
                  maxLength={500}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  placeholder="Ví dụ: Tôi muốn giữ màu ảnh gốc…"
                />
              </label>
              <div className="inline-actions">
                <button
                  className="button button-secondary"
                  type="button"
                  onClick={() => setRejecting(false)}
                >
                  Quay lại
                </button>
                <button className="button button-primary" type="button" onClick={reject}>
                  Ghi nhận từ chối mẫu
                </button>
              </div>
            </div>
          )}
          {state.status === 'rejected' && (
            <div className="restoration-preview-rejected-note">
              <strong>Lý do của bạn</strong>
              <p>{state.reason}</p>
              <small>Không tạo bản lưu. Bản gốc của bạn hoàn toàn không bị thay đổi.</small>
            </div>
          )}
          {state.status === 'accepted' && (
            <>
              <label className="restoration-preview-consent">
                <input
                  type="checkbox"
                  checked={privateConsent}
                  onChange={(event) => setPrivateConsent(event.target.checked)}
                />
                <span>
                  Tôi đồng ý lưu <strong>ảnh mẫu</strong> vào thư viện cá nhân trên thiết bị, chỉ
                  mình tôi xem; không công khai.
                </span>
              </label>
              <button
                className="button button-primary"
                disabled={saving || !isMockMode}
                type="button"
                onClick={() => void save()}
              >
                <Save size={17} aria-hidden="true" />
                {saving ? 'Đang lưu ảnh mẫu…' : 'Lưu ảnh mẫu riêng tư'}
              </button>
              {!isMockMode && (
                <p className="restoration-preview-review-note">
                  Chế độ API cần kết nối thư viện thật. Lưu mẫu trên thiết bị hiện đã tắt.
                </p>
              )}
            </>
          )}
          {state.status === 'saved' && (
            <Link className="button button-primary" to="/heritage" onClick={onClose}>
              Mở thư viện cá nhân
            </Link>
          )}
          {state.status !== 'review' && (
            <button
              className="button button-secondary"
              type="button"
              disabled={saving}
              onClick={() => {
                setState({ ...initialRestorationPreview });
                setRejecting(false);
                setPrivateConsent(false);
                setError('');
                setNotice('');
              }}
            >
              <RotateCcw size={16} aria-hidden="true" />
              Đánh giá lại mẫu
            </button>
          )}
          {error && (
            <p className="restoration-preview-error" role="alert">
              {error}
            </p>
          )}
          {notice && (
            <p className="restoration-preview-notice" role="status">
              {notice}
            </p>
          )}
          <div className="restoration-preview-private-note">
            <LockKeyhole size={16} aria-hidden="true" />
            <span>Không tải lên ảnh đã chọn. Không dùng token/credit. Không gọi dịch vụ AI.</span>
          </div>
        </aside>
      </div>
      <footer className="restoration-preview-footer">
        <span>Ảnh mẫu được ghi nhãn “[Mẫu giao diện]” khi lưu hoặc tải.</span>
        <a
          className={`button button-secondary${!imageLoaded || imageFailed ? ' restoration-preview-download-disabled' : ''}`}
          aria-disabled={!imageLoaded || imageFailed}
          tabIndex={!imageLoaded || imageFailed ? -1 : 0}
          href={RESTORATION_PREVIEW_IMAGE}
          download={RESTORATION_PREVIEW_FILENAME}
          onClick={(event) => {
            if (!imageLoaded || imageFailed) event.preventDefault();
          }}
        >
          <Download size={17} aria-hidden="true" />
          Tải ảnh mẫu gốc
        </a>
      </footer>
    </dialog>
  );
}

export function RestorationResultPreview() {
  const { session } = useSession();
  const [open, setOpen] = useState(false);
  const actorId = session?.user.id;
  return (
    <section className="restoration-preview-entry">
      <div>
        <span className="eyebrow">THỬ TRẢI NGHIỆM KẾT QUẢ</span>
        <h3>Xem trước giao diện, không cần gửi ảnh</h3>
        <p>
          Dùng ảnh gia đình mẫu của ứng dụng để thử thanh đối chiếu, đánh giá và lưu riêng tư. Không
          chạy AI, không xử lý ảnh bạn tải lên.
        </p>
      </div>
      <button
        type="button"
        className="button button-secondary"
        disabled={!actorId}
        onClick={() => setOpen(true)}
      >
        <Eye size={17} aria-hidden="true" />
        Xem mẫu giao diện kết quả
      </button>
      {open && actorId && (
        <PreviewDialog key={actorId} actorId={actorId} onClose={() => setOpen(false)} />
      )}
    </section>
  );
}
