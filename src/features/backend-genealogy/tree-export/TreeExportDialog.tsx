import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Download, FileImage, FileText, LoaderCircle, X } from 'lucide-react';
import { cycleDialogFocus, useLockedDialogFocus } from '@/shared/lib/dialog-focus';
import { useDialogExit } from '@/shared/lib/dialog-exit';
import { isDialogBackdropClick } from '@/shared/lib/dialog-backdrop';
import type { FamilyLayout, SiblingOrder } from '../family-layout';
import { backgroundImageUrl, type TreeAppearance } from '../tree-editor/tree-appearance';
import { layoutForPrint, type PrintSource } from './print-layout';
import {
  buildTreeScene,
  pngDimensions,
  posterPages,
  type ExportBounds,
  type PrintDecoration,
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
  printSource?: PrintSource;
  siblingOrders?: readonly SiblingOrder[];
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
  const [style, setStyle] = useState<'diagram' | 'framed'>('diagram');
  const [rowLimit, setRowLimit] = useState(0);
  const [hideSpouses, setHideSpouses] = useState(false);
  const [paperColor, setPaperColor] = useState('#faf0d8');
  const [printImage, setPrintImage] = useState<string>();
  const [decoration, setDecoration] = useState<PrintDecoration>({
    leftVerse: 'Tổ tiên gây dựng cơ đồ',
    rightVerse: 'Con cháu gìn giữ nếp nhà',
    hideDates: false,
    hidePortraits: false,
  });
  const [exportedAt] = useState(() => new Date());
  const [format, setFormat] = useState<'png' | 'pdf'>('png');
  const [pngScale, setPngScale] = useState<1 | 2>(1);
  const [paper, setPaper] = useState<'a4' | 'a3'>('a3');
  const [pagination, setPagination] = useState<'fit' | 'poster'>('poster');
  const [area, setArea] = useState<'loaded' | 'viewport'>('loaded');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<{ key: string; url: string } | null>(null);
  const [previewError, setPreviewError] = useState<{ key: string; message: string } | null>(null);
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
        props.printSource,
        props.siblingOrders,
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
      props.printSource,
      props.siblingOrders,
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
  const framed = style === 'framed';
  const outputFormat = framed ? 'png' : format;
  const cropped = !framed && area === 'viewport';
  const rowCount = framed
    ? Math.max(
        0,
        ...[...props.layout.people, ...props.layout.references].map(
          ({ depth }) => (depth ?? 0) + 1,
        ),
      )
    : 0;
  const printLayout = useMemo(
    () =>
      framed && props.printSource
        ? layoutForPrint(
            props.layout,
            props.printSource,
            props.siblingOrders ?? [],
            rowLimit,
            hideSpouses,
          )
        : props.layout,
    [framed, props.layout, props.printSource, props.siblingOrders, rowLimit, hideSpouses],
  );
  const input: TreeSceneInput = {
    layout: printLayout,
    appearance: framed
      ? {
          ...props.appearance,
          font: 'noto-serif',
          pattern: 'plain',
          backgroundColor: paperColor,
          imageUrl: printImage,
          imageOpacity: 0.15,
        }
      : props.appearance,
    title: props.title,
    scopeLabel: cropped
      ? 'Khung nhìn hiện tại'
      : framed && rowLimit
        ? `${rowLimit} đời đầu · ${props.scopeLabel}`
        : props.scopeLabel,
    partial: props.partial,
    generations: props.generations,
    bounds: cropped ? props.viewport : undefined,
    exportedAt,
    print: framed ? decoration : undefined,
  };
  const scene = buildTreeScene(input);
  const previewKey = JSON.stringify([
    contentSignature,
    cropped,
    style,
    rowLimit,
    hideSpouses,
    paperColor,
    printImage,
    decoration,
  ]);
  let sizeNotice = '',
    problem = '';
  try {
    if (outputFormat === 'png') {
      const size = pngDimensions(scene.width, scene.height, pngScale);
      sizeNotice = `${size.width.toLocaleString('vi-VN')} × ${size.height.toLocaleString('vi-VN')} px`;
    } else {
      const pages =
        pagination === 'poster'
          ? posterPages(scene.bounds, paper, input.layout.cardWidth, input.layout.cardHeight).length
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
  useEffect(
    () => () => {
      if (printImage?.startsWith('blob:')) URL.revokeObjectURL(printImage);
    },
    [printImage],
  );
  useEffect(() => {
    if (contentSignature !== initialSignature) {
      active.current?.abort();
      props.onClose();
    }
  }, [contentSignature, initialSignature, props.onClose]);
  useEffect(() => {
    const controller = new AbortController();
    let url: string | undefined;
    void prepareTreeScene(input, controller.signal)
      .then((prepared) => {
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(
          new Blob([buildTreeScene(prepared).svg], { type: 'image/svg+xml;charset=utf-8' }),
        );
        setPreview({ key: previewKey, url });
        setPreviewError(null);
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setPreviewError({
            key: previewKey,
            message: error instanceof Error ? error.message : 'Không tải được bản xem trước.',
          });
      });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [previewKey]);
  const currentPreviewError =
    previewError && previewError.key === previewKey ? previewError.message : '';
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
      const options: TreeExportOptions = { format: outputFormat, pngScale, paper, pagination };
      const blob = await createTreeExport(input, options, controller.signal, (text) => {
        if (current()) setNotice(text);
      });
      if (!current()) return;
      setNotice('Đang xác nhận lại quyền xem…');
      if (!(await props.validateAccess()))
        throw new Error('Quyền xem hoặc dữ liệu đã thay đổi. Bản xuất đã được hủy.');
      if (!current()) return;
      saveTreeBlob(blob, outputFormat);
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
          <label className="tree-export-style">
            Kiểu bản xuất
            <select
              className="select"
              value={style}
              disabled={busy}
              onChange={(event) => setStyle(event.target.value === 'framed' ? 'framed' : 'diagram')}
            >
              <option value="diagram">Sơ đồ gia phả</option>
              <option value="framed">Phả đồ tranh treo</option>
            </select>
          </label>
          {!framed && (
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
          )}
          {!framed && (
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
          )}
          {framed && (
            <fieldset className="tree-print-options" disabled={busy}>
              <legend>Trang trí phả đồ</legend>
              <label className="tree-print-short">
                Màu nền
                <select
                  className="select"
                  value={paperColor}
                  onChange={(event) =>
                    setPaperColor(event.target.value === '#f8f3e5' ? '#f8f3e5' : '#faf0d8')
                  }
                >
                  <option value="#faf0d8">Giấy dó vàng</option>
                  <option value="#f8f3e5">Giấy ngà</option>
                </select>
              </label>
              <label className="tree-print-short">
                Họa tiết có sẵn
                <select
                  className="select"
                  disabled={busy}
                  value={printImage?.startsWith('blob:') ? '' : (printImage ?? '')}
                  aria-label="Chọn ảnh trang trí phả đồ có sẵn"
                  onChange={(event) => setPrintImage(event.target.value || undefined)}
                >
                  <option value="">Không dùng ảnh trang trí</option>
                  <option value="/assets/website-themes/rong-phuong/rong.webp">Rồng phượng</option>
                  <option value="/assets/website-themes/rong-may/rong-xanh.webp">Rồng xanh</option>
                  <option value="/assets/website-themes/rong-may/rong-do.webp">Rồng mây</option>
                  <option value="/assets/website-themes/rong-may/rong-tron.webp">
                    Huy hiệu rồng
                  </option>
                </select>
              </label>{' '}
              <label className="tree-print-short">
                Ảnh trang trí (ví dụ rồng)
                <input
                  className="input"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={busy}
                  aria-label="Chọn ảnh trang trí phả đồ"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (!file) return;
                    void backgroundImageUrl(file)
                      .then(setPrintImage)
                      .catch((reason) =>
                        setError(reason instanceof Error ? reason.message : 'Ảnh không hợp lệ.'),
                      );
                  }}
                />
              </label>
              {printImage && (
                <button
                  className="button button-ghost"
                  type="button"
                  onClick={() => setPrintImage(undefined)}
                >
                  Bỏ ảnh trang trí
                </button>
              )}
              {props.printSource && (
                <label className="tree-print-short">
                  Số đời trong phạm vi
                  <select
                    className="select"
                    value={rowLimit}
                    onChange={(event) => setRowLimit(Number(event.target.value))}
                  >
                    <option value={0}>Tất cả đã tải</option>
                    {Array.from({ length: rowCount - 1 }, (_, index) => (
                      <option key={index + 1} value={index + 1}>
                        {index + 1} đời đầu
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                Câu đối trái
                <input
                  className="input"
                  value={decoration.leftVerse}
                  maxLength={56}
                  onChange={(event) =>
                    setDecoration({ ...decoration, leftVerse: event.target.value })
                  }
                />
              </label>
              <label>
                Câu đối phải
                <input
                  className="input"
                  value={decoration.rightVerse}
                  maxLength={56}
                  onChange={(event) =>
                    setDecoration({ ...decoration, rightVerse: event.target.value })
                  }
                />
              </label>
              <div className="tree-print-toggles">
                <label>
                  <input
                    type="checkbox"
                    checked={decoration.hideDates}
                    onChange={(event) =>
                      setDecoration({ ...decoration, hideDates: event.target.checked })
                    }
                  />{' '}
                  Ẩn năm sinh/mất
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={decoration.hidePortraits}
                    onChange={(event) =>
                      setDecoration({ ...decoration, hidePortraits: event.target.checked })
                    }
                  />{' '}
                  Ẩn hình đại diện
                </label>
                {props.printSource && (
                  <label>
                    <input
                      type="checkbox"
                      checked={hideSpouses}
                      onChange={(event) => setHideSpouses(event.target.checked)}
                    />{' '}
                    Ẩn vợ/chồng ngoài nhánh
                  </label>
                )}
              </div>
              {hideSpouses && (
                <small>Giữ người có nhánh riêng và cha/mẹ cần thiết để nối con.</small>
              )}
            </fieldset>
          )}
          {outputFormat === 'png' ? (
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
            {framed
              ? 'Ảnh PNG dùng cùng bố cục và tùy chọn như bản xem trước.'
              : 'Bản xuất dùng nền và chữ đang chọn, giữ các liên kết, năm sinh/mất và chú giải.'}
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
          ) : currentPreviewError ? (
            <p className="field-error">{currentPreviewError}</p>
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
          disabled={
            busy || !!problem || !!currentPreviewError || (framed && preview?.key !== previewKey)
          }
          onClick={() => void perform()}
        >
          <Download size={17} />
          {busy ? 'Đang xuất…' : outputFormat === 'png' ? 'Tải ảnh PNG' : 'Tải PDF'}
        </button>
      </footer>
    </dialog>
  );
}
