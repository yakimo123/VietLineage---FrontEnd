import { useRef, useState } from 'react';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import {
  ArrowDown,
  ArrowUp,
  FileText,
  Film,
  Image as ImageIcon,
  ImagePlus,
  Plus,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import { uploadSignedFile } from '@/shared/api/signed-transfer';
import { ApiError } from '@/shared/api/client';
import {
  MAX_BLOCK_CAPTION_LENGTH,
  MAX_BLOCK_TEXT_LENGTH,
  MAX_POST_BLOCKS,
  MAX_POST_MEDIA_BLOCKS,
  WEBSITE_MEDIA_RULES,
  type PostBlock,
  type PostBlockInput,
  type WebsiteMediaAsset,
} from '../model';
import { backendWebsiteRepository as repository } from '../repository';
import {
  SignedPostImage,
  SignedPostVideo,
  formatMediaBytes,
  type PostMediaDownloadResolver,
} from './WebsitePostContent';

export type DraftBlock =
  | { localId: string; type: 'TEXT'; text: string }
  | {
      localId: string;
      type: 'IMAGE' | 'VIDEO' | 'FILE';
      assetId: number;
      caption: string;
      fileName?: string | null;
      mimeType?: string | null;
      fileSize?: number | null;
    };

type UploadKind = 'IMAGE' | 'VIDEO' | 'FILE';

const BLOCK_LABELS: Record<DraftBlock['type'], string> = {
  TEXT: 'Đoạn văn',
  IMAGE: 'Ảnh',
  VIDEO: 'Video',
  FILE: 'Tài liệu PDF',
};

const EXT_FALLBACK_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.pdf': 'application/pdf',
};

export function createBlockId() {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `blk-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function initialDraftBlocks(post?: {
  content?: string | null;
  blocks?: PostBlock[] | null;
}): DraftBlock[] {
  if (post?.blocks && post.blocks.length > 0) {
    return post.blocks.map((block) =>
      block.type === 'TEXT'
        ? { localId: createBlockId(), type: 'TEXT', text: block.text ?? '' }
        : {
            localId: createBlockId(),
            type: block.type,
            assetId: block.assetId ?? 0,
            caption: block.caption ?? '',
            fileName: block.fileName,
            mimeType: block.mimeType,
            fileSize: block.fileSize,
          },
    );
  }
  return [{ localId: createBlockId(), type: 'TEXT', text: post?.content ?? '' }];
}

export function blocksEqualToInitial(
  blocks: DraftBlock[],
  initial?: { content?: string | null; blocks?: PostBlock[] | null },
) {
  if (!initial) return false;
  if (!initial.blocks || initial.blocks.length === 0) {
    return (
      blocks.length === 1 &&
      blocks[0].type === 'TEXT' &&
      blocks[0].text.trim() === (initial.content ?? '').trim()
    );
  }
  if (blocks.length !== initial.blocks.length) return false;
  return blocks.every((block, index) => {
    const prev = initial.blocks![index];
    if (!prev || block.type !== prev.type) return false;
    if (block.type === 'TEXT') {
      return block.text.trim() === (prev.text ?? '').trim();
    }
    return block.assetId === prev.assetId && block.caption.trim() === (prev.caption ?? '').trim();
  });
}

export function serializeBlocks(blocks: DraftBlock[]): PostBlockInput[] {
  return blocks.map((block) =>
    block.type === 'TEXT'
      ? { type: 'TEXT', text: block.text.trim() }
      : {
          type: block.type,
          assetId: block.assetId,
          ...(block.caption.trim() ? { caption: block.caption.trim() } : {}),
        },
  );
}

function resolveMime(file: File): string {
  const declared = file.type.trim().toLowerCase();
  if (declared) return declared === 'image/jpg' ? 'image/jpeg' : declared;
  const dot = file.name.lastIndexOf('.');
  if (dot < 0) return '';
  return EXT_FALLBACK_MIME[file.name.slice(dot).toLowerCase()] ?? '';
}

function validateFileForKind(kind: UploadKind, file: File): string {
  const rule = WEBSITE_MEDIA_RULES[kind];
  if (!file.name.trim() || file.name.trim().length > 255) {
    throw new Error('Tên tệp không hợp lệ hoặc vượt quá 255 ký tự.');
  }
  if (file.size <= 0) {
    throw new Error('Tệp đang rỗng, không thể tải lên.');
  }
  const mime = resolveMime(file);
  if (!rule.mimes.has(mime)) {
    if (kind === 'IMAGE') throw new Error('Chỉ hỗ trợ ảnh JPEG, PNG hoặc WebP.');
    if (kind === 'VIDEO') throw new Error('Chỉ hỗ trợ video MP4 hoặc WebM.');
    throw new Error('Chỉ hỗ trợ tệp tài liệu PDF.');
  }
  if (file.size > rule.maxBytes) {
    throw new Error(`Tệp vượt dung lượng cho phép (${rule.label}).`);
  }
  return mime;
}

function friendlyUploadError(err: unknown): string {
  if (err instanceof ApiError) {
    return err.message || 'Chưa tải được tệp lên hệ thống.';
  }
  return err instanceof Error ? err.message : 'Chưa tải được tệp lên hệ thống.';
}

async function uploadMediaAsset(
  clanId: number,
  kind: UploadKind,
  file: File,
): Promise<WebsiteMediaAsset> {
  const mime = validateFileForKind(kind, file);
  const ticket = await repository.createMediaUpload(clanId, {
    fileName: file.name.trim(),
    contentType: mime,
    fileSize: file.size,
  });
  await uploadSignedFile(ticket.upload, file);
  return repository.finalizeMediaUpload(clanId, ticket.uploadId);
}

export function CoverImageField({
  clanId,
  coverAssetId,
  onChange,
  resolveOwnerMedia,
  disabled,
}: {
  clanId: number;
  coverAssetId: number | null;
  onChange: (assetId: number | null) => void;
  resolveOwnerMedia: PostMediaDownloadResolver;
  disabled?: boolean;
}) {
  const { isOwner } = useActiveClan();
  disabled = disabled || isOwner !== true;
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFile(file: File | undefined) {
    if (!file || uploading) return;
    setUploading(true);
    setError(null);
    try {
      const asset = await uploadMediaAsset(clanId, 'IMAGE', file);
      onChange(asset.assetId);
    } catch (err) {
      setError(friendlyUploadError(err));
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="api-composer-cover">
      {!isOwner && <p className="muted">Chủ dòng họ quản lý ảnh và tệp đính kèm của bài viết.</p>}
      <div className="api-field-head">
        <span>Ảnh bìa bài viết (không bắt buộc)</span>
        <span className="api-char-count">JPEG, PNG, WebP · tối đa 10 MB</span>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        disabled={disabled || uploading}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          void handleFile(file);
        }}
      />
      {coverAssetId != null ? (
        <div className="api-composer-cover-card">
          <div className="api-composer-cover-thumb">
            <SignedPostImage
              assetId={coverAssetId}
              alt="Ảnh bìa bài viết"
              resolveDownload={resolveOwnerMedia}
            />
          </div>
          <div className="api-composer-cover-actions">
            <span className="api-composer-cover-badge">Đã chọn ảnh bìa</span>
            <div className="inline-actions">
              <button
                type="button"
                className="button button-secondary button-small"
                disabled={disabled || uploading}
                onClick={() => inputRef.current?.click()}
              >
                <ImagePlus size={14} aria-hidden="true" />
                {uploading ? 'Đang tải…' : 'Đổi ảnh bìa'}
              </button>
              <button
                type="button"
                className="button button-secondary button-small"
                disabled={disabled || uploading}
                onClick={() => {
                  setError(null);
                  onChange(null);
                }}
              >
                <X size={14} aria-hidden="true" />
                Gỡ ảnh bìa
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="api-composer-cover-empty">
          <button
            type="button"
            className="button button-secondary button-small"
            disabled={disabled || uploading}
            onClick={() => inputRef.current?.click()}
          >
            <ImagePlus size={15} aria-hidden="true" />
            {uploading ? 'Đang tải ảnh bìa…' : 'Chọn ảnh bìa'}
          </button>
        </div>
      )}
      {error && (
        <span className="field-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

export function ComposerBlocksEditor({
  clanId,
  blocks,
  coverAssetId,
  onChange,
  resolveOwnerMedia,
  disabled,
  tried,
  blockProblem,
}: {
  clanId: number;
  blocks: DraftBlock[];
  coverAssetId: number | null;
  onChange: (next: DraftBlock[]) => void;
  resolveOwnerMedia: PostMediaDownloadResolver;
  disabled?: boolean;
  tried: boolean;
  blockProblem?: string;
}) {
  const { isOwner } = useActiveClan();
  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadingKind, setUploadingKind] = useState<UploadKind | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const mediaCount = blocks.filter((block) => block.type !== 'TEXT').length;
  const singlePlainText = coverAssetId == null && blocks.length === 1 && blocks[0].type === 'TEXT';
  const maxTextChars = singlePlainText ? 50000 : MAX_BLOCK_TEXT_LENGTH;

  function addTextBlock() {
    if (blocks.length >= MAX_POST_BLOCKS) {
      setUploadError(`Mỗi bài viết tối đa ${MAX_POST_BLOCKS} khối nội dung.`);
      return;
    }
    setUploadError(null);
    onChange([...blocks, { localId: createBlockId(), type: 'TEXT', text: '' }]);
  }

  async function handleUpload(kind: UploadKind, file: File | undefined) {
    if (!file || uploadingKind) return;
    if (blocks.length >= MAX_POST_BLOCKS) {
      setUploadError(`Mỗi bài viết tối đa ${MAX_POST_BLOCKS} khối nội dung.`);
      return;
    }
    if (mediaCount >= MAX_POST_MEDIA_BLOCKS) {
      setUploadError(`Mỗi bài viết tối đa ${MAX_POST_MEDIA_BLOCKS} khối ảnh, video hoặc tệp.`);
      return;
    }
    setUploadingKind(kind);
    setUploadError(null);
    try {
      const asset = await uploadMediaAsset(clanId, kind, file);
      const nextBlock: DraftBlock = {
        localId: createBlockId(),
        type: kind,
        assetId: asset.assetId,
        caption: '',
        fileName: asset.fileName,
        mimeType: asset.mimeType,
        fileSize: asset.fileSize,
      };
      // Drop an empty placeholder text block when the user only wants media.
      const trimmed =
        blocks.length === 1 && blocks[0].type === 'TEXT' && !blocks[0].text.trim() ? [] : blocks;
      onChange([...trimmed, nextBlock]);
    } catch (err) {
      setUploadError(friendlyUploadError(err));
    } finally {
      setUploadingKind(null);
    }
  }

  function moveBlock(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= blocks.length) return;
    const next = [...blocks];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    onChange(next);
  }

  function removeBlock(index: number) {
    setUploadError(null);
    const next = blocks.filter((_, idx) => idx !== index);
    onChange(next);
  }

  return (
    <div className="api-composer-blocks-section">
      <div className="api-field-head">
        <span>
          Nội dung bài viết ({blocks.length}/{MAX_POST_BLOCKS} khối)
        </span>
        <span className="api-char-count">
          Media: {mediaCount}/{MAX_POST_MEDIA_BLOCKS}
        </span>
      </div>

      {blocks.length === 0 ? (
        <div className="api-composer-blocks-empty">
          Chưa có khối nội dung nào. Hãy thêm đoạn chữ hoặc chèn ảnh, video, tài liệu PDF bên dưới.
        </div>
      ) : (
        <div className="api-composer-block-list">
          {blocks.map((block, index) => (
            <div key={block.localId} className="api-composer-block">
              <div className="api-composer-block-head">
                <span className="api-composer-block-kind">
                  #{index + 1} · {BLOCK_LABELS[block.type]}
                </span>
                <div className="inline-actions">
                  <button
                    type="button"
                    className="button button-secondary button-small"
                    disabled={disabled || index === 0}
                    aria-label={`Chuyển khối ${index + 1} lên`}
                    onClick={() => moveBlock(index, -1)}
                  >
                    <ArrowUp size={13} aria-hidden="true" />
                    Lên
                  </button>
                  <button
                    type="button"
                    className="button button-secondary button-small"
                    disabled={disabled || index === blocks.length - 1}
                    aria-label={`Chuyển khối ${index + 1} xuống`}
                    onClick={() => moveBlock(index, 1)}
                  >
                    <ArrowDown size={13} aria-hidden="true" />
                    Xuống
                  </button>
                  <button
                    type="button"
                    className="button button-secondary button-small"
                    disabled={disabled}
                    aria-label={`Xóa khối ${index + 1}`}
                    onClick={() => removeBlock(index)}
                  >
                    <Trash2 size={13} aria-hidden="true" />
                    Xóa
                  </button>
                </div>
              </div>

              {block.type === 'TEXT' ? (
                <label className="field">
                  <span className="api-field-head">
                    <span>Nội dung đoạn</span>
                    <span
                      className={`api-char-count ${
                        block.text.trim().length > maxTextChars ? 'is-over' : ''
                      }`}
                    >
                      {block.text.trim().length.toLocaleString('vi-VN')}/
                      {maxTextChars.toLocaleString('vi-VN')}
                    </span>
                  </span>
                  <textarea
                    className={`textarea ${
                      singlePlainText ? 'api-composer-body' : 'api-composer-block-text'
                    }`}
                    value={block.text}
                    disabled={disabled}
                    placeholder="Viết đoạn nội dung tại đây…"
                    aria-invalid={
                      tried && (!block.text.trim() || block.text.trim().length > maxTextChars)
                    }
                    onChange={(event) => {
                      const next = [...blocks];
                      next[index] = { ...block, text: event.target.value };
                      onChange(next);
                    }}
                  />
                </label>
              ) : (
                <div className="api-composer-media-block">
                  {block.type === 'IMAGE' && (
                    <div className="api-composer-media-preview">
                      <SignedPostImage
                        assetId={block.assetId}
                        alt={block.caption || block.fileName || `Ảnh khối ${index + 1}`}
                        resolveDownload={resolveOwnerMedia}
                      />
                    </div>
                  )}
                  {block.type === 'VIDEO' && (
                    <div className="api-composer-media-preview">
                      <SignedPostVideo
                        assetId={block.assetId}
                        fileSize={block.fileSize}
                        caption={block.caption || block.fileName}
                        resolveDownload={resolveOwnerMedia}
                      />
                    </div>
                  )}
                  {block.type === 'FILE' && (
                    <div className="api-composer-file-chip">
                      <FileText size={18} aria-hidden="true" />
                      <div>
                        <strong>{block.fileName || 'Tài liệu PDF'}</strong>
                        <small>
                          PDF
                          {formatMediaBytes(block.fileSize)
                            ? ` · ${formatMediaBytes(block.fileSize)}`
                            : ''}
                        </small>
                      </div>
                    </div>
                  )}

                  <label className="field">
                    <span className="api-field-head">
                      <span>Chú thích (không bắt buộc)</span>
                      <span
                        className={`api-char-count ${
                          block.caption.trim().length > MAX_BLOCK_CAPTION_LENGTH ? 'is-over' : ''
                        }`}
                      >
                        {block.caption.trim().length}/{MAX_BLOCK_CAPTION_LENGTH}
                      </span>
                    </span>
                    <input
                      className="input"
                      value={block.caption}
                      maxLength={300}
                      disabled={disabled}
                      placeholder="Ví dụ: Lễ dâng hương ngày giỗ tổ"
                      onChange={(event) => {
                        const next = [...blocks];
                        next[index] = { ...block, caption: event.target.value };
                        onChange(next);
                      }}
                    />
                  </label>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="api-composer-toolbar" role="toolbar" aria-label="Chèn khối nội dung">
        <button
          type="button"
          className="button button-secondary button-small"
          disabled={disabled || uploadingKind !== null || blocks.length >= MAX_POST_BLOCKS}
          onClick={addTextBlock}
        >
          <Plus size={14} aria-hidden="true" />
          <Type size={14} aria-hidden="true" />
          Đoạn chữ
        </button>
        <button
          type="button"
          className="button button-secondary button-small"
          disabled={
            !isOwner ||
            disabled ||
            uploadingKind !== null ||
            blocks.length >= MAX_POST_BLOCKS ||
            mediaCount >= MAX_POST_MEDIA_BLOCKS
          }
          onClick={() => imageInputRef.current?.click()}
        >
          <ImageIcon size={14} aria-hidden="true" />
          {uploadingKind === 'IMAGE' ? 'Đang tải ảnh…' : 'Chèn ảnh'}
        </button>
        <button
          type="button"
          className="button button-secondary button-small"
          disabled={
            !isOwner ||
            disabled ||
            uploadingKind !== null ||
            blocks.length >= MAX_POST_BLOCKS ||
            mediaCount >= MAX_POST_MEDIA_BLOCKS
          }
          onClick={() => videoInputRef.current?.click()}
        >
          <Film size={14} aria-hidden="true" />
          {uploadingKind === 'VIDEO' ? 'Đang tải video…' : 'Chèn video'}
        </button>
        <button
          type="button"
          className="button button-secondary button-small"
          disabled={
            !isOwner ||
            disabled ||
            uploadingKind !== null ||
            blocks.length >= MAX_POST_BLOCKS ||
            mediaCount >= MAX_POST_MEDIA_BLOCKS
          }
          onClick={() => fileInputRef.current?.click()}
        >
          <FileText size={14} aria-hidden="true" />
          {uploadingKind === 'FILE' ? 'Đang tải PDF…' : 'Chèn file PDF'}
        </button>
      </div>

      <input
        ref={imageInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          void handleUpload('IMAGE', file);
        }}
      />
      <input
        ref={videoInputRef}
        type="file"
        accept="video/mp4,video/webm"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          void handleUpload('VIDEO', file);
        }}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          void handleUpload('FILE', file);
        }}
      />

      {uploadError && (
        <div className="api-composer-upload-error" role="alert">
          <span>{uploadError}</span>
          <button
            type="button"
            className="text-link"
            onClick={() => setUploadError(null)}
            aria-label="Đóng thông báo lỗi tải tệp"
          >
            Đóng
          </button>
        </div>
      )}
      {tried && blockProblem && <span className="field-error">{blockProblem}</span>}
    </div>
  );
}
