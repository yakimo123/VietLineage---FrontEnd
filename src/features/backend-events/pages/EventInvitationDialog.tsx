import { useEffect, useRef, useState } from 'react';
import { PanelDialog } from '@/features/backend-workspace/PanelDialog';
import {
  drawInvitation,
  invitationPng,
  invitationText,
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
  { key: 'event', label: 'Tên sự kiện', limit: 180 },
  { key: 'recipient', label: 'Người được mời', limit: 120 },
  { key: 'time', label: 'Thời gian', limit: 120 },
  { key: 'location', label: 'Địa điểm', limit: 240 },
  { key: 'organizer', label: 'Người phụ trách', limit: 120 },
  { key: 'message', label: 'Lời mời', limit: 500 },
];

export function EventInvitationDialog({
  initial,
  onClose,
}: {
  initial: InvitationContent;
  onClose: () => void;
}) {
  const [content, setContent] = useState<InvitationContent>(
    () =>
      Object.fromEntries(
        fields.map(({ key, limit }) => [key, initial[key].slice(0, limit)]),
      ) as InvitationContent,
  );
  const [template, setTemplate] = useState<InvitationTemplate>('traditional');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const copyField = useRef<HTMLTextAreaElement>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    let active = true;
    const render = () => {
      if (active && canvas.current) drawInvitation(canvas.current, content, template);
    };
    try {
      render();
      void document.fonts.ready.then(() => {
        try {
          render();
        } catch {
          if (active) setError('Không thể hiển thị bản xem trước.');
        }
      });
    } catch {
      setError('Không thể hiển thị bản xem trước.');
    }
    return () => {
      active = false;
    };
  }, [content, template]);

  const valid = fields.every(({ key }) => content[key].trim().length > 0);
  const download = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await document.fonts.ready;
      if (!mounted.current || !canvas.current) return;
      drawInvitation(canvas.current, content, template);
      const blob = await invitationPng(canvas.current);
      if (!mounted.current) return;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'VietLineage-thu-moi.png';
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice('Đã tạo ảnh PNG. Bạn có thể gửi ảnh bằng ứng dụng khác.');
    } catch {
      if (mounted.current) setError('Không thể tải ảnh. Hãy thử lại hoặc sao chép nội dung.');
    } finally {
      if (mounted.current) setBusy(false);
    }
  };
  const copy = async () => {
    setError('');
    setNotice('');
    try {
      await navigator.clipboard.writeText(invitationText(content));
      if (mounted.current) setNotice('Đã sao chép nội dung thư mời.');
    } catch {
      copyField.current?.focus();
      copyField.current?.select();
      setNotice('Hãy sao chép thủ công nội dung đã chọn bên dưới.');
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
        setError('Không thể chia sẻ trực tiếp. Hãy tải ảnh hoặc sao chép nội dung.');
      }
    }
  };
  return (
    <PanelDialog
      title="Tạo thư mời sự kiện"
      subtitle="Chọn mẫu, chỉnh nội dung và chia sẻ thủ công."
      wide
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            className="button button-secondary"
            disabled={!valid || busy}
            onClick={() => void copy()}
          >
            Sao chép nội dung
          </button>
          {typeof navigator.share === 'function' && (
            <button
              type="button"
              className="button button-secondary"
              disabled={!valid || busy}
              onClick={() => void share()}
            >
              Chia sẻ
            </button>
          )}
          <button
            type="button"
            className="button button-primary"
            disabled={!valid || busy}
            onClick={() => void download()}
          >
            {busy ? 'Đang tạo ảnh…' : 'Tải PNG'}
          </button>
        </>
      }
    >
      <p className="notice">
        Kiểm tra quyền chia sẻ thông tin dòng họ trước khi gửi ra ngoài. Thư mời không cấp quyền
        truy cập sự kiện và không tự gửi email hay tin nhắn.
      </p>
      <div className="event-invitation-grid">
        <div className="event-invitation-fields">
          <label>
            Mẫu thư mời
            <select
              className="select"
              value={template}
              disabled={busy}
              onChange={(event) => {
                const next = templates.find((item) => item.value === event.target.value);
                if (next) setTemplate(next.value);
              }}
            >
              {templates.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          {fields.map(({ key, label, limit }) => (
            <label key={key}>
              {label}
              {key === 'message' ? (
                <textarea
                  className="input"
                  rows={4}
                  value={content[key]}
                  maxLength={limit}
                  disabled={busy}
                  onChange={(event) =>
                    setContent((previous) => ({ ...previous, [key]: event.target.value }))
                  }
                />
              ) : (
                <input
                  className="input"
                  value={content[key]}
                  maxLength={limit}
                  disabled={busy}
                  onChange={(event) =>
                    setContent((previous) => ({ ...previous, [key]: event.target.value }))
                  }
                />
              )}
            </label>
          ))}
        </div>
        <div className="event-invitation-preview">
          <h3>Xem trước thư mời</h3>
          <canvas ref={canvas} role="img" aria-label="Bản xem trước thư mời" />
          <label>
            Nội dung để sao chép thủ công
            <textarea
              ref={copyField}
              className="input"
              rows={4}
              readOnly
              value={invitationText(content)}
            />
          </label>
        </div>
      </div>
      {!valid && <p role="status">Vui lòng điền đầy đủ nội dung thư mời.</p>}
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
    </PanelDialog>
  );
}
