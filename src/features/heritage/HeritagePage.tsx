import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDownAZ,
  Download,
  Eye,
  Folder,
  FolderPlus,
  Grid2X2,
  ImagePlus,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
  FileText,
  Pencil,
} from 'lucide-react';
import { EmptyState, PageHeading } from '@/shared/ui';
import { heritageItems } from './heritage-data';
import type { HeritageItem } from './heritage-data';
import { filterHeritage } from './heritage-utils';
import type { HeritageFilter } from './heritage-utils';
import { heritageRepository, heritageMetadataSchema } from './repository';
import type { HeritageMetadata } from './repository';
import { isMockMode } from '@/shared/config/env';
import { useSession } from '@/features/auth/session';
import { canManageContent } from '@/features/auth/access';
import { cycleDialogFocus } from '@/shared/lib/dialog-focus';
import { isDialogBackdropClick } from '@/shared/lib/dialog-backdrop';
import {
  loadUploadedHeritage,
  saveUploadedHeritage,
  removeUploadedHeritage,
} from './uploaded-files';

const MAX_PREVIEWS = 6;
const MAX_FILE_BYTES = 8 * 1024 * 1024;
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);

const categories: { value: HeritageFilter; label: string }[] = [
  { value: 'all', label: 'Tất cả' },
  { value: 'Nghi lễ', label: 'Nghi lễ' },
  { value: 'Không gian', label: 'Không gian' },
  { value: 'Trang phục', label: 'Trang phục' },
];

export function HeritagePage() {
  const { session } = useSession();
  const accountId = session?.user.id;
  const canEditShared =
    canManageContent(session?.user) ||
    Boolean(session?.user.clanId && session.user.role === 'contributor');
  const [loadingFiles, setLoadingFiles] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [category, setCategory] = useState<HeritageFilter>('all');
  const [search, setSearch] = useState('');
  const [previewItems, setPreviewItems] = useState<HeritageItem[]>([]);
  const [selected, setSelected] = useState<HeritageItem | null>(null);
  const [uploadError, setUploadError] = useState('');
  const [sort, setSort] = useState('newest');
  const [albumDialogOpen, setAlbumDialogOpen] = useState(false);
  const [albumName, setAlbumName] = useState('');
  const [customAlbums, setCustomAlbums] = useState<string[]>(() => heritageRepository.readAlbums());
  const [metadata, setMetadata] = useState(() => heritageRepository.readMetadata());
  const [kind, setKind] = useState('all');
  const [editing, setEditing] = useState<HeritageItem | null>(null);
  const [metadataValues, setMetadataValues] = useState<HeritageMetadata>({
    title: '',
    description: '',
    historicalDate: '',
    visibility: 'private',
    album: '',
  });
  const [metadataError, setMetadataError] = useState('');
  const [albumError, setAlbumError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<HeritageItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [activeAlbum, setActiveAlbum] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const albumDialogRef = useRef<HTMLDialogElement>(null);
  const metadataDialogRef = useRef<HTMLDialogElement>(null);
  const deleteDialogRef = useRef<HTMLDialogElement>(null);
  const previewUrls = useRef<string[]>([]);
  const active = useRef(true);
  const metadataTitleInvalid = Boolean(metadataError) && metadataValues.title.trim().length < 2;

  useEffect(() => {
    if (!accountId || !isMockMode) return;
    let cancelled = false;
    void loadUploadedHeritage(accountId)
      .then((files) => {
        if (cancelled) {
          files.forEach((file) => URL.revokeObjectURL(file.image));
          return;
        }
        previewUrls.current.push(...files.map((file) => file.image));
        setPreviewItems(files);
        setLoadingFiles(false);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setLoadingFiles(false);
          setUploadError(
            error instanceof Error ? error.message : 'Không đọc được tư liệu trên thiết bị.',
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [accountId]);

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      previewUrls.current.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (selected && !dialog.open) dialog.showModal();
    if (!selected && dialog.open) dialog.close();
  }, [selected]);

  useEffect(() => {
    const dialog = albumDialogRef.current;
    if (!dialog) return;
    if (albumDialogOpen && !dialog.open) dialog.showModal();
    if (!albumDialogOpen && dialog.open) dialog.close();
  }, [albumDialogOpen]);
  useEffect(() => {
    if (editing && !metadataDialogRef.current?.open) metadataDialogRef.current?.showModal();
    if (!editing && metadataDialogRef.current?.open) metadataDialogRef.current.close();
  }, [editing]);
  useEffect(() => {
    if (deleteTarget && !deleteDialogRef.current?.open) deleteDialogRef.current?.showModal();
    if (!deleteTarget && deleteDialogRef.current?.open) deleteDialogRef.current.close();
  }, [deleteTarget]);

  const items = [...previewItems, ...heritageItems].map((item) =>
    metadata[item.id] ? { ...item, ...metadata[item.id] } : item,
  );
  const visibleItems = filterHeritage(
    items.filter(
      (item) =>
        (!activeAlbum || item.album === activeAlbum) &&
        (kind === 'all' || (item.kind ?? 'image') === kind),
    ),
    activeAlbum ? 'all' : category,
    search,
  ).sort((a, b) => {
    if (sort === 'name-asc') return a.title.localeCompare(b.title, 'vi');
    if (sort === 'name-desc') return b.title.localeCompare(a.title, 'vi');
    return 0;
  });
  const activeCategories = previewItems.length
    ? [...categories, { value: 'Ảnh xem thử' as const, label: 'Tư liệu của tôi' }]
    : categories;

  async function handlePreviewChange(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = '';
    if (!files.length || !accountId || uploading || loadingFiles) return;
    setUploading(true);

    const available = Math.max(0, MAX_PREVIEWS - previewItems.length);
    const accepted: HeritageItem[] = [];
    let skipped = 0;

    for (const file of files) {
      if (!active.current) return;
      if (
        !IMAGE_TYPES.has(file.type) ||
        file.size === 0 ||
        file.size > MAX_FILE_BYTES ||
        accepted.length >= available
      ) {
        skipped += 1;
        continue;
      }
      const url = URL.createObjectURL(file);
      previewUrls.current.push(url);
      const title =
        file.name
          .replace(/\.[^.]+$/, '')
          .trim()
          .slice(0, 120) || 'Tư liệu mới';
      const item: HeritageItem = {
        id: `preview-${crypto.randomUUID()}`,
        title,
        description: 'Tư liệu được lưu trong thư viện cá nhân của bạn trên thiết bị này.',
        image: url,
        alt: title,
        category: 'Ảnh xem thử',
        preview: true,
        kind: file.type === 'application/pdf' ? 'document' : 'image',
        mimeType: file.type,
        fileName: file.name,
        visibility: 'private',
        album: activeAlbum ?? undefined,
      };
      try {
        await saveUploadedHeritage(accountId, item, file);
        if (!active.current) {
          URL.revokeObjectURL(url);
          return;
        }
        accepted.push(item);
      } catch (error) {
        URL.revokeObjectURL(url);
        if (!active.current) return;
        setUploadError(error instanceof Error ? error.message : 'Không lưu được tư liệu.');
        setPreviewItems((current) => [...accepted, ...current]);
        if (accepted.length) {
          setCategory('all');
          setKind('all');
          setSearch('');
        }
        setUploading(false);
        return;
      }
    }

    if (accepted.length) {
      setPreviewItems((current) => [...accepted, ...current]);
      setCategory('all');
      setKind('all');
      setSearch('');
    }
    setUploadError(
      skipped
        ? `Đã bỏ qua ${skipped} tệp. Chọn tối đa ${MAX_PREVIEWS} tệp JPG, PNG, WebP hoặc PDF, mỗi tệp không quá 8 MB.`
        : '',
    );
    setUploading(false);
  }

  async function removePreview(item: HeritageItem) {
    if (!item.preview || !accountId) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await removeUploadedHeritage(accountId, item.id);
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : 'Không xóa được tư liệu. Thử lại.');
      setDeleting(false);
      return;
    }
    if (selected?.id === item.id) setSelected(null);
    setPreviewItems((current) => current.filter((entry) => entry.id !== item.id));
    previewUrls.current = previewUrls.current.filter((url) => url !== item.image);
    URL.revokeObjectURL(item.image);
    if (previewItems.length === 1 && category === 'Ảnh xem thử') setCategory('all');
    setUploadError('');
    setDeleting(false);
    setDeleteTarget(null);
  }

  function clearFilters() {
    setSearch('');
    setCategory('all');
    setActiveAlbum(null);
    setKind('all');
  }

  function createAlbum() {
    const name = albumName.trim();
    try {
      setCustomAlbums(heritageRepository.createAlbum(name));
      setActiveAlbum(name);
      setAlbumName('');
      setAlbumError('');
      setAlbumDialogOpen(false);
    } catch (failure) {
      setAlbumError(failure instanceof Error ? failure.message : 'Không tạo được album.');
      window.requestAnimationFrame(() => document.getElementById('heritage-album-name')?.focus());
    }
  }
  function editMetadata(item: HeritageItem) {
    if (!item.preview && !canEditShared) return;
    setEditing(item);
    setMetadataError('');
    setMetadataValues({
      title: item.title,
      description: item.description,
      historicalDate: item.historicalDate ?? '',
      visibility: item.visibility ?? 'family',
      album: item.preview ? (item.album ?? '') : '',
    });
  }
  function saveMetadata() {
    if (!editing) return;
    const parsed = heritageMetadataSchema.safeParse(metadataValues);
    if (!parsed.success) {
      setMetadataError(parsed.error.issues[0].message);
      if (parsed.error.issues[0].path[0] === 'title')
        window.requestAnimationFrame(() =>
          document.getElementById('heritage-metadata-name')?.focus(),
        );
      return;
    }
    try {
      heritageRepository.saveMetadata(editing.id, parsed.data);
      setMetadata(heritageRepository.readMetadata());
      if (selected?.id === editing.id) setSelected({ ...selected, ...parsed.data });
      setEditing(null);
    } catch (failure) {
      setMetadataError(failure instanceof Error ? failure.message : 'Không lưu được tư liệu.');
    }
  }

  if (!isMockMode)
    return (
      <EmptyState
        title="API thư viện chưa được kết nối"
        description="Nhóm BE cần cung cấp hợp đồng album, tài sản và quyền truy cập trước khi mở dữ liệu thật."
        action={
          <Link className="button button-secondary" to="/heritage/restore">
            Mở công cụ phục hồi ảnh
          </Link>
        }
      />
    );

  return (
    <div className="heritage-page">
      <PageHeading
        eyebrow="KHO TƯ LIỆU GIA TỘC"
        title="Tất cả tư liệu"
        description="Lưu giữ hình ảnh, gia phả và những tư liệu quý của dòng họ."
        actions={
          <>
            <Link className="button button-secondary" to="/heritage/restore">
              Phục hồi ảnh AI
            </Link>
            <input
              ref={fileInputRef}
              className="heritage-file-input"
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              multiple
              tabIndex={-1}
              onChange={(event) => void handlePreviewChange(event)}
              aria-label="Chọn ảnh hoặc tài liệu từ thiết bị"
            />
            <button
              className="button button-secondary"
              type="button"
              onClick={() => setAlbumDialogOpen(true)}
            >
              <FolderPlus size={18} aria-hidden="true" />
              Tạo album
            </button>
            <button
              className="button button-primary"
              type="button"
              disabled={uploading || loadingFiles}
              onClick={() => fileInputRef.current?.click()}
            >
              <ImagePlus size={18} aria-hidden="true" />
              {uploading ? 'Đang lưu tư liệu…' : 'Tải tư liệu lên'}
            </button>
          </>
        }
      />

      <div className="heritage-toolbar">
        <label className="heritage-search">
          <Search size={19} aria-hidden="true" />
          <input
            className="input"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Tìm theo tên hoặc mô tả tư liệu..."
            aria-label="Tìm tư liệu hình ảnh"
          />
        </label>
        <label className="heritage-select">
          <SlidersHorizontal size={18} aria-hidden="true" />
          <select
            value={kind}
            aria-label="Lọc loại tư liệu"
            onChange={(event) => setKind(event.target.value)}
          >
            <option value="all">Loại tư liệu: Tất cả</option>
            <option value="image">Hình ảnh</option>
            <option value="document">Tài liệu PDF</option>
          </select>
        </label>
        <label className="heritage-select">
          <ArrowDownAZ size={18} aria-hidden="true" />
          <select
            value={sort}
            aria-label="Sắp xếp tư liệu"
            onChange={(event) => setSort(event.target.value)}
          >
            <option value="newest">Sắp xếp: Mặc định</option>
            <option value="name-asc">Tên: A – Z</option>
            <option value="name-desc">Tên: Z – A</option>
          </select>
        </label>
      </div>
      {uploadError && (
        <p className="heritage-upload-error" role="alert">
          {uploadError}
        </p>
      )}
      {loadingFiles && (
        <p className="muted small" role="status">
          Đang đọc tư liệu cá nhân trên thiết bị…
        </p>
      )}

      <div className="heritage-workspace">
        <aside className="heritage-folders card" aria-label="Album và thư mục">
          <h2>Album và thư mục</h2>
          <div className="heritage-category-list" role="group" aria-label="Chọn album">
            {activeCategories.map((option) => (
              <button
                key={option.value}
                type="button"
                className={`heritage-category ${!activeAlbum && category === option.value ? 'heritage-category-active' : ''}`}
                aria-pressed={!activeAlbum && category === option.value}
                onClick={() => {
                  setCategory(option.value);
                  setActiveAlbum(null);
                }}
              >
                {option.value === 'all' ? (
                  <Grid2X2 size={19} aria-hidden="true" />
                ) : (
                  <Folder size={19} aria-hidden="true" />
                )}
                <span className="heritage-folder-name">
                  {option.value === 'all' ? 'Tất cả' : option.label}
                </span>
                <span className="heritage-folder-count">
                  {option.value === 'all'
                    ? items.length
                    : items.filter((item) => item.category === option.value).length}
                </span>
              </button>
            ))}
            {customAlbums.map((album) => (
              <button
                key={album}
                type="button"
                className={`heritage-category ${activeAlbum === album ? 'heritage-category-active' : ''}`}
                aria-pressed={activeAlbum === album}
                onClick={() => setActiveAlbum(album)}
              >
                <Folder size={19} aria-hidden="true" />
                <span className="heritage-folder-name">{album}</span>
                <span className="heritage-folder-count">
                  {items.filter((item) => item.album === album).length}
                </span>
              </button>
            ))}
          </div>
          <button
            className="heritage-new-album"
            type="button"
            onClick={() => setAlbumDialogOpen(true)}
          >
            <FolderPlus size={17} aria-hidden="true" />
            Tạo album mới
          </button>
        </aside>
        <section className="heritage-library" aria-labelledby="heritage-library-title">
          <div className="heritage-section-heading">
            <h2 id="heritage-library-title">
              {activeAlbum ?? (category === 'all' ? 'Tất cả tư liệu' : category)}
            </h2>
            <span className="heritage-total" aria-live="polite">
              {visibleItems.length} mục
            </span>
          </div>
          {(category !== 'all' || kind !== 'all' || search || activeAlbum) && (
            <div className="heritage-results-heading">
              <p>{search ? `Kết quả cho “${search}”` : 'Đang xem bộ lọc đã chọn'}</p>
              <button className="button button-ghost" type="button" onClick={clearFilters}>
                Xóa bộ lọc
              </button>
            </div>
          )}

          {visibleItems.length ? (
            <div className="heritage-grid">
              {visibleItems.map((item) => (
                <article className="heritage-card card" key={item.id}>
                  <button
                    className="heritage-card-image"
                    type="button"
                    onClick={() => setSelected(item)}
                    aria-label={`Xem ${item.kind === 'document' ? 'tài liệu' : 'ảnh'} ${item.title}`}
                  >
                    {item.kind === 'document' ? (
                      <span className="heritage-document-preview">
                        <FileText size={58} />
                        <strong>PDF</strong>
                      </span>
                    ) : (
                      <img src={item.image} alt={item.alt} loading="lazy" />
                    )}
                    <span className="heritage-image-tag">
                      {item.preview ? 'Tư liệu của tôi' : 'Ảnh minh họa'}
                    </span>
                  </button>
                  <div className="heritage-card-content">
                    <h3>{item.title}</h3>
                    <p className="heritage-card-meta">
                      {item.kind === 'document' ? 'Tài liệu PDF' : item.category} <span>•</span>{' '}
                      {item.visibility === 'private'
                        ? 'Chỉ mình tôi'
                        : item.visibility === 'public'
                          ? 'Công khai (cấu hình)'
                          : 'Thành viên dòng họ'}
                    </p>
                    <div className="heritage-card-actions">
                      <button
                        className="button button-primary"
                        type="button"
                        onClick={() => setSelected(item)}
                      >
                        <Eye size={17} aria-hidden="true" />
                        Xem chi tiết
                      </button>
                      {(item.preview || canEditShared) && (
                        <button
                          className="heritage-remove-button"
                          type="button"
                          onClick={() => editMetadata(item)}
                          aria-label={`Sửa thông tin ${item.title}`}
                          title="Sửa thông tin"
                        >
                          <Pencil size={17} />
                        </button>
                      )}
                      {item.preview && (
                        <button
                          className="heritage-remove-button heritage-delete-button"
                          type="button"
                          onClick={() => {
                            setDeleteError('');
                            setDeleteTarget(item);
                          }}
                          aria-label={`Xóa tư liệu ${item.title}`}
                          title="Xóa tư liệu"
                        >
                          <Trash2 size={18} aria-hidden="true" />
                        </button>
                      )}
                      <a
                        className="heritage-download-button"
                        href={item.image}
                        download={item.fileName ?? `${item.id}.jpg`}
                        aria-label={`Tải ${item.kind === 'document' ? 'tài liệu' : 'ảnh'} ${item.title}`}
                        title="Tải tư liệu"
                      >
                        <Download size={18} aria-hidden="true" />
                      </a>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="card">
              <EmptyState
                title={activeAlbum ? 'Album chưa có tư liệu' : 'Không tìm thấy tư liệu'}
                description={
                  activeAlbum
                    ? 'Tải ảnh hoặc tài liệu từ thiết bị vào album này.'
                    : 'Thử từ khóa khác hoặc chọn một chủ đề khác để xem ảnh trong thư viện.'
                }
                action={
                  <button
                    className="button button-secondary"
                    type="button"
                    disabled={Boolean(activeAlbum) && (uploading || loadingFiles)}
                    onClick={activeAlbum ? () => fileInputRef.current?.click() : clearFilters}
                  >
                    {activeAlbum ? 'Chọn ảnh từ thiết bị' : 'Xem tất cả tư liệu'}
                  </button>
                }
              />
            </div>
          )}
        </section>
      </div>

      <dialog
        className="heritage-dialog"
        onKeyDown={cycleDialogFocus}
        ref={dialogRef}
        aria-label={
          selected
            ? `Xem ${selected.kind === 'document' ? 'tài liệu' : 'ảnh'} ${selected.title}`
            : 'Xem tư liệu'
        }
        onClose={() => setSelected(null)}
        onClick={(event) => {
          if (isDialogBackdropClick(event)) dialogRef.current?.close();
        }}
      >
        {selected && (
          <div className="heritage-dialog-body">
            <button
              className="heritage-dialog-close"
              type="button"
              onClick={() => dialogRef.current?.close()}
              aria-label="Đóng ảnh"
            >
              <X size={20} aria-hidden="true" />
            </button>
            <div className="heritage-dialog-image">
              {selected.kind === 'document' ? (
                <div className="heritage-document-preview">
                  <FileText size={90} />
                  <strong>{selected.fileName ?? selected.title}</strong>
                  <a
                    className="button button-secondary"
                    href={selected.image}
                    download={selected.fileName ?? 'tai-lieu.pdf'}
                  >
                    <Download size={17} />
                    Tải tài liệu để xem
                  </a>
                </div>
              ) : (
                <img src={selected.image} alt={selected.alt} />
              )}
            </div>
            <div className="heritage-dialog-caption">
              <span>{selected.preview ? 'Thư viện cá nhân' : 'Ảnh minh họa văn hóa dòng họ'}</span>
              <h2>{selected.title}</h2>
              <p>{selected.description}</p>
              <p>Niên đại: {selected.historicalDate || 'Chưa có thông tin'}</p>
              {(selected.preview || canEditShared) && (
                <button
                  className="button button-secondary"
                  type="button"
                  onClick={() => {
                    dialogRef.current?.close();
                    editMetadata(selected);
                  }}
                >
                  <Pencil size={16} />
                  Sửa thông tin tư liệu
                </button>
              )}
            </div>
          </div>
        )}
      </dialog>
      <dialog
        className="heritage-album-dialog"
        onKeyDown={cycleDialogFocus}
        ref={albumDialogRef}
        aria-labelledby="heritage-album-title"
        onClose={() => setAlbumDialogOpen(false)}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            createAlbum();
          }}
        >
          <div className="heritage-album-heading">
            <h2 id="heritage-album-title">Tạo album mới</h2>
            <button
              className="heritage-album-close"
              type="button"
              aria-label="Đóng tạo album"
              onClick={() => setAlbumDialogOpen(false)}
            >
              <X size={20} />
            </button>
          </div>
          <p>
            Gom những kỷ niệm cùng chủ đề vào một album. Tên album được lưu trên trình duyệt này.
          </p>
          <label htmlFor="heritage-album-name">Tên album</label>
          <input
            className="input"
            id="heritage-album-name"
            aria-invalid={Boolean(albumError)}
            aria-describedby={albumError ? 'heritage-album-error' : undefined}
            value={albumName}
            onChange={(event) => {
              setAlbumName(event.target.value);
              setAlbumError('');
            }}
            placeholder="Ví dụ: Lễ giỗ Tổ năm 2026"
            maxLength={80}
            required
          />
          {albumError && (
            <p className="field-error" role="alert" id="heritage-album-error">
              {albumError}
            </p>
          )}
          <div className="heritage-album-actions">
            <button
              className="button button-secondary"
              type="button"
              onClick={() => setAlbumDialogOpen(false)}
            >
              Hủy
            </button>
            <button className="button button-primary" type="submit">
              Tạo album
            </button>
          </div>
        </form>
      </dialog>
      <dialog
        className="heritage-album-dialog"
        onKeyDown={cycleDialogFocus}
        ref={metadataDialogRef}
        aria-labelledby="heritage-metadata-title"
        onClose={() => setEditing(null)}
      >
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            saveMetadata();
          }}
        >
          <div className="heritage-album-heading">
            <h2 id="heritage-metadata-title">Thông tin tư liệu</h2>
            <button
              className="heritage-album-close"
              type="button"
              aria-label="Đóng sửa tư liệu"
              onClick={() => setEditing(null)}
            >
              <X size={20} />
            </button>
          </div>
          <label className="field">
            Tiêu đề *
            <input
              className="input"
              id="heritage-metadata-name"
              value={metadataValues.title}
              maxLength={120}
              aria-invalid={metadataTitleInvalid}
              aria-describedby={metadataTitleInvalid ? 'heritage-metadata-error' : undefined}
              onChange={(event) => {
                setMetadataValues((current) => ({ ...current, title: event.target.value }));
                setMetadataError('');
              }}
              required
            />
          </label>
          <label className="field">
            Mô tả
            <textarea
              className="textarea"
              value={metadataValues.description}
              maxLength={1500}
              onChange={(event) =>
                setMetadataValues((current) => ({ ...current, description: event.target.value }))
              }
            />
          </label>
          <label className="field">
            Niên đại lịch sử
            <input
              className="input"
              value={metadataValues.historicalDate}
              maxLength={100}
              placeholder="Ví dụ: Khoảng năm 1972; không rõ niên đại…"
              onChange={(event) =>
                setMetadataValues((current) => ({ ...current, historicalDate: event.target.value }))
              }
            />
          </label>
          <label className="field">
            Album
            <select
              className="select"
              value={metadataValues.album}
              disabled={!editing?.preview}
              onChange={(event) =>
                setMetadataValues((current) => ({ ...current, album: event.target.value }))
              }
            >
              <option value="">Chưa xếp album</option>
              {customAlbums.map((album) => (
                <option key={album}>{album}</option>
              ))}
            </select>
          </label>
          {!editing?.preview && (
            <p className="muted small">Album cá nhân chỉ áp dụng cho tư liệu do bạn tải lên.</p>
          )}
          <label className="field">
            Phạm vi xem
            <select
              className="select"
              value={metadataValues.visibility}
              onChange={(event) =>
                setMetadataValues((current) => ({
                  ...current,
                  visibility: event.target.value as HeritageMetadata['visibility'],
                }))
              }
            >
              <option value="private">Chỉ mình tôi</option>
              <option value="family">Thành viên dòng họ</option>
              <option value="public">Công khai trên trang dòng họ</option>
            </select>
          </label>
          <p className="muted small">
            Chỉ lưu cấu hình trên thiết bị. Không công bố ảnh hoặc thay đổi quyền truy cập thực tế.
          </p>
          {metadataError && (
            <p className="field-error" role="alert" id="heritage-metadata-error">
              {metadataError}
            </p>
          )}
          <div className="heritage-album-actions">
            <button
              className="button button-secondary"
              type="button"
              onClick={() => setEditing(null)}
            >
              Hủy
            </button>
            <button className="button button-primary" type="submit">
              Lưu thông tin
            </button>
          </div>
        </form>
      </dialog>
      <dialog
        className="heritage-album-dialog"
        onKeyDown={cycleDialogFocus}
        ref={deleteDialogRef}
        aria-labelledby="heritage-delete-title"
        aria-describedby="heritage-delete-description"
        aria-busy={deleting}
        onCancel={(event) => {
          if (deleting) event.preventDefault();
        }}
        onClose={() => setDeleteTarget(null)}
      >
        <div className="heritage-album-heading">
          <h2 id="heritage-delete-title">Xóa tư liệu cá nhân?</h2>
        </div>
        <p id="heritage-delete-description">
          “{deleteTarget?.title}” sẽ bị xóa khỏi thư viện trên thiết bị này. Tệp gốc trên máy tính
          không bị xóa. Thao tác này không thể hoàn tác.
        </p>
        {deleteError && (
          <p className="field-error" role="alert">
            {deleteError}
          </p>
        )}
        <div className="heritage-album-actions">
          <button
            className="button button-secondary"
            type="button"
            disabled={deleting}
            onClick={() => setDeleteTarget(null)}
          >
            Giữ lại
          </button>
          <button
            className="button button-danger"
            type="button"
            disabled={deleting}
            onClick={() => {
              if (deleteTarget) void removePreview(deleteTarget);
            }}
          >
            {deleting ? 'Đang xóa…' : 'Xóa khỏi thư viện'}
          </button>
        </div>
      </dialog>
    </div>
  );
}
