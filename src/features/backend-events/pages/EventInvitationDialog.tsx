import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Check, Copy, Download, Share2 } from 'lucide-react';
import { PanelDialog } from '@/features/backend-workspace/PanelDialog';
import {
  drawInvitation,
  invitationPng,
  invitationText,
  loadInvitationArtwork,
  type InvitationContent,
  type InvitationTemplate,
} from './invitation-image';
import './event-invitation.css';

const templates: { value: InvitationTemplate; label: string }[] = [
  { value: 'traditional', label: 'Truyền thống Việt Nam' },
  { value: 'formal', label: 'Trang trọng' },
  { value: 'modern', label: 'Tối giản hiện đại' },
];

const fields: { key: keyof InvitationContent; label: string; limit: number }[] = [
  { key: 'clan', label: 'Tên dòng họ', limit: 120 },
  { key: 'recipient', label: 'Người được mời', limit: 120 },
  { key: 'event', label: 'Tên sự kiện', limit: 180 },
  { key: 'time', label: 'Thời gian', limit: 120 },
  { key: 'location', label: 'Địa điểm', limit: 240 },
  { key: 'message', label: 'Lời mời', limit: 500 },
  { key: 'organizer', label: 'Người phụ trách', limit: 120 },
];

function invitationFilename(event: string) {
  const slug = event
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replaceAll('đ', 'd')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60)
    .replace(/-$/, '');
  return `thu-moi-${slug || 'su-kien'}.png`;
}

export function EventInvitationDialog({
  initial,
  onClose,
}: {
  initial: InvitationContent;
  onClose: () => void;
}) {
  const id = useId();
  const [content, setContent] = useState<InvitationContent>(
    () =>
      Object.fromEntries(
        fields.map(({ key, limit }) => [key, initial[key].slice(0, limit)]),
      ) as InvitationContent,
  );
  const [template, setTemplate] = useState<InvitationTemplate>('traditional');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [copyFallback, setCopyFallback] = useState(false);
  const [busy, setBusy] = useState(false);
  const [assets, setAssets] = useState<
    | { status: 'loading' }
    | { status: 'failed'; message: string }
    | { status: 'ready'; artwork: Awaited<ReturnType<typeof loadInvitationArtwork>> }
  >({ status: 'loading' });
  const [previewFailed, setPreviewFailed] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const copyField = useRef<HTMLTextAreaElement>(null);
  const mounted = useRef(true);
  const preparePreview = useCallback(async () => {
    setAssets({ status: 'loading' });
    setPreviewFailed(false);
    const [fonts, artwork] = await Promise.allSettled([
      Promise.all(
        [400, 600, 700].map((weight) => document.fonts.load(`${weight} 48px "Be Vietnam Pro"`)),
      ),
      loadInvitationArtwork(),
    ]);
    if (!mounted.current) return;
    if (fonts.status === 'rejected' || fonts.value.some((weight) => weight.length === 0)) {
      setAssets({ status: 'failed', message: 'Chưa tải được phông chữ của thư mời.' });
    } else if (artwork.status === 'rejected') {
      setAssets({ status: 'failed', message: 'Chưa tải được logo hoặc họa tiết thư mời.' });
    } else {
      setAssets({ status: 'ready', artwork: artwork.value });
    }
  }, []);
  useEffect(() => {
    mounted.current = true;
    void preparePreview();
    return () => {
      mounted.current = false;
    };
  }, [preparePreview]);
  useEffect(() => {
    if (assets.status !== 'ready' || !canvas.current) return;
    try {
      drawInvitation(canvas.current, content, template, assets.artwork);
      setPreviewFailed(false);
    } catch {
      setPreviewFailed(true);
    }
  }, [content, template, assets]);
  useEffect(() => {
    if (!copyFallback) return;
    copyField.current?.focus();
    copyField.current?.select();
  }, [copyFallback]);

  const valid = fields.every(({ key }) => content[key].trim().length > 0);
  const download = async () => {
    if (assets.status !== 'ready' || !canvas.current) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      drawInvitation(canvas.current, content, template, assets.artwork);
      const blob = await invitationPng(canvas.current);
      if (!mounted.current) return;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = invitationFilename(content.event);
      document.body.append(anchor);
      try {
        anchor.click();
      } finally {
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      setNotice('Đã tạo ảnh PNG.');
    } catch {
      if (mounted.current) setError('Không thể tải ảnh. Hãy thử lại hoặc sao chép lời mời.');
    } finally {
      if (mounted.current) setBusy(false);
    }
  };
  const copy = async () => {
    setError('');
    setNotice('');
    try {
      await navigator.clipboard.writeText(invitationText(content));
      if (mounted.current) {
        setCopyFallback(false);
        setNotice('Đã sao chép.');
      }
    } catch {
      if (!mounted.current) return;
      setCopyFallback(true);
      // The field is mounted on the first failure and may already exist on subsequent attempts.
      copyField.current?.focus();
      copyField.current?.select();
      setError('Trình duyệt không cho sao chép tự động. Hãy chọn nội dung và sao chép tay.');
    }
  };
  const share = async () => {
    setError('');
    setNotice('');
    try {
      await navigator.share({ title: content.event, text: invitationText(content) });
      if (mounted.current) setNotice('Đã mở thao tác chia sẻ trên thiết bị.');
    } catch (problem) {
      if (mounted.current && !(problem instanceof DOMException && problem.name === 'AbortError')) {
        setError('Không thể chia sẻ trực tiếp. Hãy tải ảnh hoặc sao chép lời mời.');
      }
    }
  };

  const previewError =
    assets.status === 'failed' ? assets.message : 'Không thể hiển thị bản xem trước.';

  return (
    <PanelDialog
      title="Tạo thư mời sự kiện"
      subtitle="Chọn mẫu và chỉnh nội dung trước khi gửi."
      className="event-invitation-dialog"
      wide
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <div className="event-invitation-feedback">
            {error && <p role="alert">{error}</p>}
            <p role="status">
              {error ? '' : notice || (!valid ? 'Điền đủ nội dung để xuất thư mời.' : '')}
            </p>
          </div>
          <div className="event-invitation-actions">
            <button
              type="button"
              className="button button-secondary"
              disabled={!valid || busy}
              onClick={() => void copy()}
            >
              <Copy size={16} aria-hidden="true" />
              Sao chép lời mời
            </button>
            {typeof navigator.share === 'function' && (
              <button
                type="button"
                className="button button-secondary"
                disabled={!valid || busy}
                onClick={() => void share()}
              >
                <Share2 size={16} aria-hidden="true" />
                Chia sẻ
              </button>
            )}
            <button
              type="button"
              className="button button-primary"
              disabled={!valid || busy || assets.status !== 'ready' || previewFailed}
              onClick={() => void download()}
            >
              <Download size={16} aria-hidden="true" />
              {busy ? 'Đang tạo ảnh…' : 'Tải ảnh PNG'}
            </button>
          </div>
        </>
      }
    >
      <div className="event-invitation-grid">
        <div className="event-invitation-fields">
          <fieldset className="event-invitation-picker" disabled={busy}>
            <legend>Mẫu thư mời</legend>
            <div className="event-invitation-templates">
              {templates.map(({ value, label }) => (
                <label key={value} className="event-invitation-template">
                  <input
                    type="radio"
                    name={`invitation-template-${id}`}
                    checked={template === value}
                    onChange={() => setTemplate(value)}
                  />
                  <span
                    data-template={value}
                    className="event-invitation-swatch"
                    aria-hidden="true"
                  >
                    <span />
                  </span>
                  <span>{label}</span>
                  {template === value && (
                    <Check className="event-invitation-selected" size={15} aria-hidden="true" />
                  )}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="event-invitation-inputs">
            {fields.map(({ key, label, limit }) => {
              const input = {
                id: `${id}-${key}`,
                className: 'input',
                value: content[key],
                maxLength: limit,
                disabled: busy,
                onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
                  const value = event.target.value;
                  setContent((previous) => ({ ...previous, [key]: value }));
                  setNotice('');
                },
              };
              return (
                <div className="event-invitation-field" key={key}>
                  <div className="event-invitation-label">
                    <label htmlFor={input.id}>{label}</label>
                    {content[key].length >= limit * 0.85 && (
                      <span aria-label={`${content[key].length} trên ${limit} ký tự`}>
                        {content[key].length}/{limit}
                      </span>
                    )}
                  </div>
                  {key === 'message' ? <textarea {...input} rows={3} /> : <input {...input} />}
                </div>
              );
            })}
            {copyFallback && (
              <div className="event-invitation-field">
                <label htmlFor={`${id}-copy`}>Nội dung để sao chép thủ công</label>
                <textarea
                  id={`${id}-copy`}
                  ref={copyField}
                  className="input"
                  rows={5}
                  readOnly
                  value={invitationText(content)}
                />
              </div>
            )}
          </div>
        </div>
        <div className="event-invitation-preview">
          <h3>Xem trước thư mời</h3>
          <div className="event-invitation-paper">
            <canvas
              ref={canvas}
              width={1080}
              height={1200}
              hidden={assets.status !== 'ready' || previewFailed}
              role="img"
              aria-label="Bản xem trước thư mời"
            />
            {assets.status === 'loading' && <p role="status">Đang tải bản xem trước…</p>}
            {(assets.status === 'failed' || previewFailed) && (
              <div className="event-invitation-preview-error">
                <p role="alert">{previewError}</p>
                <button
                  className="button button-secondary"
                  type="button"
                  onClick={() => void preparePreview()}
                >
                  Thử lại
                </button>
              </div>
            )}
          </div>
          <p>Thư mời không cấp quyền truy cập sự kiện và không tự gửi.</p>
        </div>
      </div>
    </PanelDialog>
  );
}
