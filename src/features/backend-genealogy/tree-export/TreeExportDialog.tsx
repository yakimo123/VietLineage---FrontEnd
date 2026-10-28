import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Download, FileImage, FileText, LoaderCircle, X } from 'lucide-react';
import { cycleDialogFocus, useLockedDialogFocus } from '@/shared/lib/dialog-focus';
import { useDialogExit } from '@/shared/lib/dialog-exit';
import { isDialogBackdropClick } from '@/shared/lib/dialog-backdrop';
import type { FamilyLayout } from '../family-layout';
import type { TreeAppearance } from '../tree-editor/tree-appearance';
import {
  buildTreeScene,
  pngDimensions,
  posterPages,
  type ExportBounds,
  type TreeSceneInput,
} from './scene';
import {
  createTreeExport,
  prepareTreeScene,
  saveTreeBlob,
  type TreeExportOptions,
} from './download';
import './tree-export.css';

export type TreeExportDialogProps = {
  layout: FamilyLayout;
  appearance: TreeAppearance;
  title: string;
  scopeLabel: string;
  partial: boolean;
  scopeKey: string;
  generations?: ReadonlyMap<number, number> | null;
  viewport?: ExportBounds;
  onClose: () => void;
  validateAccess: () => Promise<boolean>;
};
export function TreeExportDialog(props: TreeExportDialogProps) {
  const [format, setFormat] = useState<'png' | 'pdf'>('png');
  const [pngScale, setPngScale] = useState<1 | 2>(1);
  const [paper, setPaper] = useState<'a4' | 'a3'>('a3');
  const [pagination, setPagination] = useState<'fit' | 'poster'>('poster');
  const [area, setArea] = useState<'loaded' | 'viewport'>('loaded');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<{ key: string; url: string } | null>(null);
  const [previewError, setPreviewError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const active = useRef<AbortController | null>(null);
  useLockedDialogFocus(dialog, busy);
  const latestScope = useRef(props.scopeKey);
  latestScope.current = props.scopeKey;
  // Equivalent refetch results must not cancel the download just because object identities differ.
  // Actual content changes, including privacy-filtered graph changes without a version bump, do.
  const contentSignature = useMemo(
    () =>
      JSON.stringify([
        props.scopeKey,
        props.layout,
        props.appearance,
        props.title,
        props.scopeLabel,
        props.partial,
        props.generations ? [...props.generations] : null,
        props.viewport,
      ]),
    [
      props.scopeKey,
      props.layout,
      props.appearance,
      props.title,
      props.scopeLabel,
      props.partial,
      props.generations,
      props.viewport,
    ],
  );
  const [initialSignature] = useState(contentSignature);
  const latestContent = useRef(contentSignature);
  latestContent.current = contentSignature;
  const titleId = useId();
  const exit = useDialogExit(props.onClose);
  const close = () => {
    active.current?.abort();
    exit.requestClose();
  };
  const bounds = area === 'viewport' ? props.viewport : undefined;
  const input: TreeSceneInput = {
    layout: props.layout,
    appearance: props.appearance,
    title: props.title,
    scopeLabel: area === 'viewport' ? 'Khung nhìn hiện tại' : props.scopeLabel,
    partial: props.partial,
    generations: props.generations,
    bounds,
  };
  const scene = buildTreeScene(input);
  const previewKey = `${contentSignature}:${area}`;
  let sizeNotice = '',
    problem = '';
  try {
    if (format === 'png') {
      const size = pngDimensions(scene.width, scene.height, pngScale);
      sizeNotice = `${size.width.toLocaleString('vi-VN')} × ${size.height.toLocaleString('vi-VN')} px`;
    } else {
      const pages =
        pagination === 'poster'
          ? posterPages(scene.bounds, paper, props.layout.cardWidth, props.layout.cardHeight).length
          : 1;
      sizeNotice = `${pages} trang ${paper.toUpperCase()} ngang${pagination === 'fit' ? ' · thu vừa một trang' : ''}`;
    }
  } catch (error) {
    problem = error instanceof Error ? error.message : 'Phạm vi xuất quá lớn.';
  }
  useEffect(() => {
    const element = dialog.current;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!element?.open) element?.showModal();
    return () => {
      active.current?.abort();
      element?.close();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    if (contentSignature !== initialSignature) {
      active.current?.abort();
      props.onClose();
    }
  }, [contentSignature, initialSignature, props.onClose]);
  useEffect(() => {
    const controller = new AbortController();
    let url: string | undefined;
    const data: TreeSceneInput = {
      layout: props.layout,
      appearance: props.appearance,
      title: props.title,
      scopeLabel: area === 'viewport' ? 'Khung nhìn hiện tại' : props.scopeLabel,
      partial: props.partial,
      generations: props.generations,
      bounds: area === 'viewport' ? props.viewport : undefined,
    };
    void prepareTreeScene(data, controller.signal)
      .then((prepared) => {
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(
          new Blob([buildTreeScene(prepared).svg], { type: 'image/svg+xml;charset=utf-8' }),
        );
        setPreview({ key: previewKey, url });
        setPreviewError('');
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setPreviewError(error instanceof Error ? error.message : 'Không tải được bản xem trước.');
      });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [contentSignature, area, previewKey]);
  const perform = async () => {
    if (busy || problem) return;
    const controller = new AbortController();
    active.current = controller;
    const scope = props.scopeKey;
    const signature = contentSignature;
    const current = () =>
      !controller.signal.aborted &&
      latestScope.current === scope &&
      latestContent.current === signature;
    setBusy(true);
    setError('');
    setNotice('Đang kiểm tra quyền xem…');
    try {
      if (!(await props.validateAccess()))
        throw new Error(
          'Quyền xem hoặc dữ liệu đã thay đổi. Đóng cửa sổ và tải lại cây trước khi xuất.',
        );
      if (!current()) return;
      const options: TreeExportOptions = { format, pngScale, paper, pagination };
      const blob = await createTreeExport(input, options, controller.signal, (text) => {
        if (current()) setNotice(text);
      });
      if (!current()) return;
      setNotice('Đang xác nhận lại quyền xem…');
      if (!(await props.validateAccess()))
        throw new Error('Quyền xem hoặc dữ liệu đã thay đổi. Bản xuất đã được hủy.');
      if (!current()) return;
      saveTreeBlob(blob, format);
      setNotice('Đã chuẩn bị tệp tải xuống. Bạn có thể mở tệp để xem hoặc in.');
    } catch (error) {
      if (current()) {
        setError(error instanceof Error ? error.message : 'Không xuất được sơ đồ. Hãy thử lại.');
        setNotice('');
      }
    } finally {
      if (current()) setBusy(false);
      if (active.current === controller) active.current = null;
    }
  };
  if (contentSignature !== initialSignature) return null;
  return (
    <dialog
      ref={dialog}
      className="tree-export-dialog"
      tabIndex={-1}
      aria-labelledby={titleId}
      aria-busy={busy}
      onKeyDown={cycleDialogFocus}
      {...exit.exitProps}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (isDialogBackdropClick(e)) close();
      }}
    >
      <header>
        <div>
          <p className="eyebrow">Lưu giữ để sẻ chia</p>
          <h2 id={titleId}>Xuất sơ đồ gia phả</h2>
        </div>
        <button className="icon-button" aria-label="Đóng xuất sơ đồ" onClick={close}>
          <X size={20} />
        </button>
      </header>
      <div className="tree-export-body">
        <div className="tree-export-controls">
          <fieldset disabled={busy}>
            <legend>Định dạng</legend>
            <div className="tree-export-formats">
              <label>
                <input
                  type="radio"
                  name="tree-export-format"
                  disabled={busy}
                  checked={format === 'png'}
                  onChange={() => setFormat('png')}
                />
                <FileImage size={18} />
                Ảnh PNG
              </label>
              <label>
                <input
                  type="radio"
                  name="tree-export-format"
                  disabled={busy}
                  checked={format === 'pdf'}
                  onChange={() => setFormat('pdf')}
                />
                <FileText size={18} />
                Tài liệu PDF
              </label>
            </div>
          </fieldset>
          <label>
            Phạm vi
            <select
              className="select"
              disabled={busy}
              value={area}
              aria-label="Phạm vi"
              onChange={(e) => setArea(e.target.value as typeof area)}
            >
              <option value="loaded">{props.scopeLabel}</option>
              {props.viewport && <option value="viewport">Khung nhìn hiện tại</option>}
            </select>
          </label>
          {format === 'png' ? (
            <label>
              Độ phân giải
              <select
                className="select"
                disabled={busy}
                value={pngScale}
                aria-label="Độ phân giải"
                onChange={(e) => setPngScale(Number(e.target.value) as 1 | 2)}
              >
                <option value={1}>Tiêu chuẩn · 1×</option>
                <option value={2}>Sắc nét · 2×</option>
              </select>
            </label>
          ) : (
            <>
              <label>
                Khổ giấy
                <select
                  className="select"
                  disabled={busy}
                  value={paper}
                  aria-label="Khổ giấy"
                  onChange={(e) => setPaper(e.target.value as typeof paper)}
                >
                  <option value="a3">A3 ngang</option>
                  <option value="a4">A4 ngang</option>
                </select>
              </label>
              <label>
                Cách chia trang
                <select
                  className="select"
                  disabled={busy}
                  value={pagination}
                  aria-label="Cách chia trang"
                  onChange={(e) => setPagination(e.target.value as typeof pagination)}
                >
                  <option value="poster">Nhiều trang · chữ dễ đọc</option>
                  <option value="fit">Thu vừa một trang</option>
                </select>
              </label>
              {pagination === 'fit' && scene.width > 1800 && (
                <p className="muted">
                  Cây rộng sẽ có chữ nhỏ khi thu vừa một trang. Chọn nhiều trang để dễ đọc hơn.
                </p>
              )}
            </>
          )}
          <p className="tree-export-size">
            {sizeNotice} · {scene.peopleCount} hồ sơ trong phạm vi
          </p>
          <p className="muted">
            Bản xuất dùng nền và chữ đang chọn; giữ các liên kết, năm sinh/mất và chú giải. Không
            kèm nút hoặc menu thao tác.
          </p>
          {props.partial && (
            <p className="tree-export-warning" role="status">
              Cây chưa tải đủ dữ liệu. Tệp chỉ chứa phần đang được phép xem và ghi rõ giới hạn này.
            </p>
          )}
          {problem && (
            <p className="field-error" role="alert">
              {problem}
            </p>
          )}
        </div>
        <div className="tree-export-preview" aria-label="Xem trước sơ đồ xuất">
          {preview?.key === previewKey ? (
            <img src={preview.url} alt="Bản xem trước sơ đồ gia phả sẽ xuất" />
          ) : previewError ? (
            <p className="field-error">{previewError}</p>
          ) : (
            <p>
              <LoaderCircle className="spin" size={20} />
              Đang chuẩn bị bản xem trước…
            </p>
          )}
        </div>
      </div>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="tree-export-progress" role="status">
          {busy && <LoaderCircle className="spin" size={16} />} {notice}
        </p>
      )}
      <footer>
        <button className="button button-secondary" onClick={close}>
          {busy ? 'Hủy xuất' : 'Đóng'}
        </button>
        <button
          className="button button-primary"
          disabled={busy || !!problem || !!previewError}
          onClick={() => void perform()}
        >
          <Download size={17} />
          {busy ? 'Đang xuất…' : format === 'png' ? 'Tải ảnh PNG' : 'Tải PDF'}
        </button>
      </footer>
    </dialog>
  );
}
