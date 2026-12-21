import { useEffect, useId, useRef, useState } from 'react';
import { ImagePlus, RotateCcw, X } from 'lucide-react';
import { cycleDialogFocus } from '@/shared/lib/dialog-focus';
import { isDialogBackdropClick } from '@/shared/lib/dialog-backdrop';
import { useDialogExit } from '@/shared/lib/dialog-exit';
import {
  backgroundImageUrl,
  DEFAULT_TREE_APPEARANCE,
  TREE_FONTS,
  treeAppearanceStyle,
  treeBackgroundInk,
  type TreeAppearance,
} from './tree-appearance';
import './tree-appearance.css';
import { TreeArtEditor } from './TreeArtEditor';

const COLOR_PRESETS = [
  { hex: '#f5f0e6', label: 'Kem cổ điển' },
  { hex: '#faf6ec', label: 'Giấy dó sáng' },
  { hex: '#ffffff', label: 'Trắng tinh' },
  { hex: '#eef4ef', label: 'Xanh ngọc nhạt' },
  { hex: '#ede4d3', label: 'Trầm ấm' },
  { hex: '#1f2a24', label: 'Rêu tối' },
] as const;

export function TreeAppearancePanel({
  value,
  version,
  onApply,
  onClose,
}: {
  value: TreeAppearance;
  version: number;
  onApply: (appearance: TreeAppearance, expectedVersion: number) => void | Promise<void>;
  onClose: () => void;
}) {
  const [expectedVersion] = useState(version);
  const [draft, setDraft] = useState<TreeAppearance>(() => ({ ...value }));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  const localImage = useRef<string | null>(null);
  const alive = useRef(true);
  const titleId = useId();
  const exit = useDialogExit(onClose);
  useEffect(() => {
    alive.current = true;
    const dialog = ref.current;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!dialog?.open) dialog?.showModal();
    return () => {
      alive.current = false;
      dialog?.close();
      if (localImage.current) URL.revokeObjectURL(localImage.current);
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  const update = <K extends keyof TreeAppearance>(key: K, next: TreeAppearance[K]) =>
    setDraft((old) => ({ ...old, [key]: next }));
  return (
    <dialog
      ref={ref}
      className="tree-appearance-dialog"
      aria-busy={busy}
      inert={busy}
      aria-labelledby={titleId}
      onKeyDown={cycleDialogFocus}
      {...exit.exitProps}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) exit.requestClose();
      }}
      onClick={(event) => {
        if (!busy && isDialogBackdropClick(event)) exit.requestClose();
      }}
    >
      <header>
        <div>
          <p className="eyebrow">Dành cho mọi người xem cây</p>
          <h2 id={titleId}>Giao diện cây</h2>
        </div>
        <button
          className="icon-button"
          aria-label="Đóng giao diện cây"
          disabled={busy}
          onClick={exit.requestClose}
        >
          <X size={20} />
        </button>
      </header>
      <p className="muted">
        Khi bạn lưu, mọi người có quyền xem cây này sẽ thấy giao diện, họa tiết và ảnh nền đã chọn.
      </p>
      <div
        className="tree-appearance-preview"
        style={treeAppearanceStyle(draft)}
        aria-label="Xem trước giao diện cây"
      >
        <div>
          <strong>Nguyễn Văn An</strong>
          <span>1940 – 2020</span>
          <small>Đời thứ 2</small>
        </div>
        <p
          style={{
            color: treeBackgroundInk(draft.backgroundColor).muted,
            backgroundColor: draft.backgroundColor,
            padding: '4px 8px',
            borderRadius: 6,
          }}
        >
          Mẫu chữ và nền · không phải dữ liệu gia phả
        </p>
      </div>
      <div className="tree-appearance-fields">
        <div className="tree-appearance-color-field">
          <span>Màu nền</span>
          <div className="tree-color-swatches" role="group" aria-label="Màu nền gợi ý">
            {COLOR_PRESETS.map((preset) => {
              const active = draft.backgroundColor.toLowerCase() === preset.hex;
              return (
                <button
                  key={preset.hex}
                  type="button"
                  className={`tree-color-swatch${active ? ' is-active' : ''}`}
                  style={{ backgroundColor: preset.hex }}
                  title={preset.label}
                  aria-label={`Chọn màu nền ${preset.label}`}
                  aria-pressed={active}
                  onClick={() => update('backgroundColor', preset.hex)}
                />
              );
            })}
            <label className="tree-color-custom" title="Chọn màu tùy chỉnh">
              <input
                aria-label="Màu nền cây"
                type="color"
                value={draft.backgroundColor}
                onChange={(e) => update('backgroundColor', e.target.value)}
              />
              <span>{draft.backgroundColor.toUpperCase()}</span>
            </label>
          </div>
        </div>
        <label>
          Họa tiết
          <select
            aria-label="Họa tiết"
            className="select"
            value={draft.pattern}
            onChange={(e) => update('pattern', e.target.value as TreeAppearance['pattern'])}
          >
            <option value="dots">Chấm nhẹ</option>
            <option value="plain">Nền trơn</option>
          </select>
        </label>
        <label>
          Phông chữ
          <select
            aria-label="Phông chữ"
            className="select"
            value={draft.font}
            onChange={(e) => update('font', e.target.value as TreeAppearance['font'])}
          >
            {Object.entries(TREE_FONTS).map(([key, font]) => (
              <option key={key} value={key}>
                {font.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Cỡ chữ
          <select
            aria-label="Cỡ chữ"
            className="select"
            value={draft.fontSize}
            onChange={(e) =>
              update('fontSize', Number(e.target.value) as TreeAppearance['fontSize'])
            }
          >
            <option value={14}>Vừa · 14</option>
            <option value={16}>Lớn · 16</option>
            <option value={18}>Rất lớn · 18</option>
          </select>
        </label>
      </div>
      <TreeArtEditor value={draft} onChange={(items) => update('decorations', items)} />
      <label className="tree-background-upload">
        <ImagePlus size={18} />
        <span>{busy ? 'Đang đọc ảnh…' : 'Chọn ảnh nền từ máy'}</span>
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          disabled={busy}
          aria-label="Ảnh nền cây"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            setBusy(true);
            setError('');
            try {
              const url = await backgroundImageUrl(file);
              if (!alive.current) {
                URL.revokeObjectURL(url);
                return;
              }
              if (localImage.current) URL.revokeObjectURL(localImage.current);
              localImage.current = url;
              update('imageUrl', url);
            } catch (error) {
              if (alive.current)
                setError(error instanceof Error ? error.message : 'Không đọc được ảnh.');
            } finally {
              if (alive.current) setBusy(false);
            }
          }}
        />
      </label>
      <small className="muted">
        PNG/JPEG/WebP, tối đa 8 MB. Ảnh sẽ được tải lên máy chủ khi bạn lưu giao diện.
      </small>
      {draft.imageUrl && (
        <div className="tree-background-options">
          <label>
            Độ rõ ảnh nền <output>{Math.round(draft.imageOpacity * 100)}%</output>
            <input
              type="range"
              min="5"
              max="50"
              step="5"
              value={draft.imageOpacity * 100}
              onChange={(e) => update('imageOpacity', Number(e.target.value) / 100)}
            />
          </label>
          <button className="button button-ghost" onClick={() => update('imageUrl', undefined)}>
            Bỏ ảnh nền
          </button>
        </div>
      )}
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <footer>
        <button
          disabled={busy}
          className="button button-ghost"
          onClick={() => setDraft({ ...DEFAULT_TREE_APPEARANCE })}
        >
          <RotateCcw size={16} />
          Khôi phục mặc định
        </button>
        <div>
          <button className="button button-secondary" disabled={busy} onClick={exit.requestClose}>
            Hủy
          </button>
          <button
            className="button button-primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError('');
              try {
                await onApply(draft, expectedVersion);
                if (localImage.current) URL.revokeObjectURL(localImage.current);
                localImage.current = null;
                exit.requestClose();
              } catch (error) {
                if (alive.current)
                  setError(
                    error instanceof Error
                      ? error.message
                      : 'Chưa lưu được giao diện. Hãy thử lại.',
                  );
              } finally {
                if (alive.current) setBusy(false);
              }
            }}
          >
            {busy ? 'Đang lưu…' : 'Lưu giao diện'}
          </button>
        </div>
      </footer>
    </dialog>
  );
}
