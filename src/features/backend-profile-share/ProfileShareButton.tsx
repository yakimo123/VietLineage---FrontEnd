import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Share2 } from 'lucide-react';
import { PanelDialog } from '@/features/backend-workspace/PanelDialog';
import { useSession } from '@/features/auth/session';
import { tokenSessionEpoch } from '@/shared/api/token-session';
import { ApiError } from '@/shared/api/client';
import { copyPublicLink, useQrImage } from '@/features/public/QrImage';
import {
  fieldLabels,
  fieldNames,
  profileShareRepository,
  shareEndpoint,
  shareUrl,
  type PublicProfile,
  type ShareField,
  type ShareState,
  type ShareSubject,
} from './repository';
import { ProfileCard } from './ProfileCard';

type Props = {
  subject: ShareSubject;
  name: string;
  preview: PublicProfile['fields'];
  needsConsent?: boolean;
};
export function ProfileShareDialog({
  open,
  onClose,
  ...props
}: Props & { open: boolean; onClose: () => void }) {
  const { session } = useSession();
  const scope = `${session?.user.id}:${tokenSessionEpoch()}:${shareEndpoint(props.subject)}`;
  if (!open) return null;
  return <ShareDialog key={scope} {...props} onClose={onClose} />;
}

export function ProfileShareButton(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="button button-secondary" onClick={() => setOpen(true)}>
        <Share2 size={17} />
        Chia sẻ hồ sơ
      </button>
      <ProfileShareDialog {...props} open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function ShareDialog({
  subject,
  name,
  preview,
  needsConsent,
  onClose,
}: Props & { onClose: () => void }) {
  const [epoch] = useState(tokenSessionEpoch);
  const settings = useQuery({
    queryKey: ['profile-share-settings', epoch, shareEndpoint(subject)],
    queryFn: ({ signal }) => profileShareRepository.settings(subject, signal),
    retry: false,
    gcTime: 0,
    staleTime: 0,
  });
  if (settings.isPending || settings.isError)
    return (
      <PanelDialog title={`Chia sẻ · ${name}`} onClose={onClose}>
        {settings.isPending ? (
          <p role="status">Đang kiểm tra quyền chia sẻ…</p>
        ) : (
          <>
            <p role="alert">
              {settings.error instanceof ApiError && settings.error.status === 403
                ? 'Chỉ chủ dòng họ hoặc người đã liên kết xác nhận với hồ sơ này được chia sẻ.'
                : 'Chưa tải được thiết lập chia sẻ. Hãy thử lại.'}
            </p>
            <button className="button button-secondary" onClick={() => void settings.refetch()}>
              Thử lại
            </button>
          </>
        )}
      </PanelDialog>
    );
  return (
    <ShareForm
      subject={subject}
      name={name}
      preview={preview}
      needsConsent={needsConsent}
      initial={settings.data}
      epoch={epoch}
      onClose={onClose}
    />
  );
}

function ShareForm({
  subject,
  name,
  preview,
  needsConsent,
  initial,
  epoch,
  onClose,
}: Props & {
  initial: ShareState;
  epoch: number;
  onClose: () => void;
}) {
  const [state, setState] = useState(initial);
  const [fields, setFields] = useState<ShareField[]>(
    initial.fields.length ? initial.fields : ['fullName', 'avatarUrl'],
  );
  const [days, setDays] = useState('7');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [url, setUrl] = useState('');
  const { image, error: qrError } = useQrImage(url);
  const allowed = subject.kind === 'USER' ? fieldNames.slice(0, 2) : fieldNames;
  const perform = async (revoke: boolean) => {
    if (busy || epoch !== tokenSessionEpoch()) return;
    setBusy(true);
    setError('');
    setMessage('');
    setUrl('');
    try {
      const result = revoke
        ? await profileShareRepository.revoke(subject, state.version)
        : await profileShareRepository.create(subject, {
            fields,
            expiresAt:
              days === '0' ? null : new Date(Date.now() + Number(days) * 86_400_000).toISOString(),
            expectedVersion: state.version,
            consentConfirmed: consent,
          });
      if (epoch !== tokenSessionEpoch()) return;
      setState(result);
      if (result.sharePath) setUrl(shareUrl(result.sharePath));
      setMessage(
        revoke
          ? 'Đã thu hồi. Liên kết và mã QR cũ không còn mở được hồ sơ.'
          : 'Đã tạo liên kết chia sẻ. Liên kết cũ đã ngừng hoạt động.',
      );
    } catch (cause) {
      if (epoch !== tokenSessionEpoch()) return;
      setError(
        cause instanceof ApiError && cause.errorCode === 'PROFILE_NOT_SHAREABLE'
          ? 'Hồ sơ đang hạn chế, lưu trữ hoặc xử lý quyền riêng tư nên chưa thể chia sẻ.'
          : cause instanceof ApiError && cause.errorCode === 'PROFILE_SHARE_CONSENT_REQUIRED'
            ? 'Cần xác nhận sự đồng ý trước khi chia sẻ hồ sơ người còn sống.'
            : cause instanceof ApiError && cause.status === 409
              ? 'Hồ sơ hoặc thiết lập vừa thay đổi. Đóng hộp thoại, tải lại hồ sơ rồi thử lại.'
              : cause instanceof Error
                ? cause.message
                : 'Chưa lưu được chia sẻ. Hãy thử lại.',
      );
    } finally {
      setBusy(false);
    }
  };
  const selectedPreview = Object.fromEntries(
    Object.entries(preview).filter(
      ([key, value]) => fields.includes(key as ShareField) && value != null,
    ),
  ) as PublicProfile['fields'];
  const local = url && ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname);
  return (
    <PanelDialog
      title={`Chia sẻ · ${name}`}
      subtitle="Người có liên kết xem được các mục đã chọn, không cần đăng nhập."
      busy={busy}
      onClose={onClose}
      wide
      className="profile-share-dialog"
    >
      <div className="profile-share-columns">
        <div>
          <p className="profile-share-status" role="status">
            {state.active
              ? `Đang chia sẻ${state.expiresAt ? ` đến ${new Date(state.expiresAt).toLocaleString('vi-VN')}` : ' không giới hạn thời gian'}.`
              : 'Chưa có liên kết đang hoạt động.'}
          </p>
          <fieldset disabled={busy}>
            <legend>Thông tin được chia sẻ</legend>
            <div className="profile-share-fields">
              {allowed.map((field) => (
                <label key={field}>
                  <input
                    type="checkbox"
                    checked={fields.includes(field)}
                    onChange={(event) => {
                      setUrl('');
                      setMessage('');
                      setFields(
                        event.target.checked
                          ? [...fields, field]
                          : fields.filter((key) => key !== field),
                      );
                    }}
                  />
                  {fieldLabels[field]}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="profile-share-expiry">
            Thời hạn liên kết mới
            <select
              className="input"
              value={days}
              disabled={busy}
              onChange={(event) => {
                setDays(event.target.value);
                setUrl('');
              }}
            >
              <option value="1">1 ngày</option>
              <option value="7">7 ngày</option>
              <option value="30">30 ngày</option>
              <option value="0">Đến khi thu hồi</option>
            </select>
          </label>
          {needsConsent && (
            <label className="profile-share-consent">
              <input
                type="checkbox"
                checked={consent}
                disabled={busy}
                onChange={(event) => setConsent(event.target.checked)}
              />
              Tôi đã được người này hoặc người đại diện phù hợp đồng ý chia sẻ những thông tin đã
              chọn.
            </label>
          )}
          <p className="muted">
            Ai nhận lại liên kết cũng xem được. Tạo liên kết mới sẽ thay thế mã cũ. Với hồ sơ gia
            phả, mã sẽ ngừng hoạt động nếu hồ sơ thay đổi (kể cả sửa nhỏ); khi đó cần tạo lại liên
            kết.
          </p>
          <div className="inline-actions dialog-actions">
            <button
              className="button button-primary"
              disabled={busy || !fields.length || (!!needsConsent && !consent)}
              onClick={() => void perform(false)}
            >
              {busy
                ? 'Đang lưu…'
                : state.version === null
                  ? 'Tạo liên kết và QR'
                  : 'Tạo liên kết mới'}
            </button>
            {state.version !== null && (
              <button
                className="button button-secondary"
                disabled={busy}
                onClick={() => void perform(true)}
              >
                Thu hồi liên kết
              </button>
            )}
          </div>
          {error && <p role="alert">{error}</p>}
          {message && <p role="status">{message}</p>}
        </div>
        <div className="profile-share-preview">
          <p className="eyebrow">XEM TRƯỚC CÁC MỤC ĐÃ CHỌN</p>
          <ProfileCard profile={{ kind: subject.kind, fields: selectedPreview }} />
          {url && (
            <section className="profile-share-result" aria-label="Liên kết và mã QR">
              <h3>Liên kết đã sẵn sàng</h3>
              <div className="profile-share-result-code">
                {image ? (
                  <img src={image} width={128} height={128} alt="Mã QR chia sẻ hồ sơ" />
                ) : (
                  <p role="status">{qrError || 'Đang tạo mã QR…'}</p>
                )}
              </div>
              <div className="profile-share-result-link">
                <input
                  className="input"
                  aria-label="Liên kết chia sẻ công khai"
                  value={url}
                  readOnly
                />
                <div className="inline-actions">
                  <button
                    className="button button-secondary"
                    onClick={() =>
                      void copyPublicLink(url)
                        .then(() => setMessage('Đã sao chép liên kết.'))
                        .catch(() => setError('Hãy chọn và sao chép liên kết trong ô phía trên.'))
                    }
                  >
                    Sao chép liên kết
                  </button>
                  {image && (
                    <a
                      className="button button-secondary"
                      href={image}
                      download="ho-so-chia-se-qr.png"
                    >
                      Tải QR PNG
                    </a>
                  )}
                </div>
              </div>
              {/* Round 7, P1-7: the server ties the code to this version of the profile. */}
              {subject.kind !== 'USER' && (
                <p>Mã sẽ ngừng hoạt động nếu hồ sơ thay đổi; khi đó cần tạo và in lại mã.</p>
              )}
              {local && (
                <p>
                  Địa chỉ này chỉ mở trên máy hiện tại. Cần dùng tên miền website khi gửi người
                  khác.
                </p>
              )}
            </section>
          )}
        </div>
      </div>
    </PanelDialog>
  );
}
