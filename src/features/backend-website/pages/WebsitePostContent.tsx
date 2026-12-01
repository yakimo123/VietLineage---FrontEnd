import { useEffect, useState } from 'react';
import { Download, ExternalLink, FileText, Film, Image as ImageIcon } from 'lucide-react';
import { downloadSignedFile, signedDownloadUrl } from '@/shared/api/signed-transfer';
import type { PostBlock } from '../model';
import { paragraphs } from './website-text';

export type SignedDownloadTicket = {
  url: string;
  httpMethod: string;
  expiresAt: string;
  requiredHeaders?: Record<string, string> | null;
};

export type PostMediaDownloadResolver = (
  assetId: number,
  disposition: 'inline' | 'attachment',
  signal?: AbortSignal,
) => Promise<SignedDownloadTicket>;

export function formatMediaBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, '')} MB`;
}

function useSignedMediaUrl(
  assetId: number | null | undefined,
  mode: 'blob' | 'video',
  fileSize: number | null | undefined,
  resolveDownload: PostMediaDownloadResolver,
) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!assetId) {
      setUrl(null);
      setError(null);
      return;
    }
    const controller = new AbortController();
    let objectUrl: string | null = null;
    setUrl(null);
    setError(null);

    void (async () => {
      try {
        const ticket = await resolveDownload(assetId, 'inline', controller.signal);
        if (controller.signal.aborted) return;
        const customHeaders = Object.keys(ticket.requiredHeaders ?? {}).length > 0;
        if (mode === 'video' && (!customHeaders || (fileSize ?? 0) > 50 * 1024 * 1024)) {
          setUrl(signedDownloadUrl(ticket));
          return;
        }
        const blob = await downloadSignedFile(ticket, controller.signal);
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Chưa tải được nội dung media.');
      }
    })();

    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [assetId, mode, fileSize, resolveDownload]);

  return { url, error };
}

export function SignedPostImage({
  assetId,
  alt,
  className,
  resolveDownload,
}: {
  assetId: number;
  alt: string;
  className?: string;
  resolveDownload: PostMediaDownloadResolver;
}) {
  const { url, error } = useSignedMediaUrl(assetId, 'blob', null, resolveDownload);
  if (error) {
    return (
      <div className="api-post-media-fallback" role="note">
        <ImageIcon size={18} aria-hidden="true" />
        <span>Chưa tải được ảnh này.</span>
      </div>
    );
  }
  if (!url) {
    return (
      <div className="api-post-media-loading" aria-busy="true">
        Đang tải ảnh…
      </div>
    );
  }
  return <img src={url} alt={alt} className={className} />;
}

export function SignedPostVideo({
  assetId,
  fileSize,
  caption,
  resolveDownload,
}: {
  assetId: number;
  fileSize?: number | null;
  caption?: string | null;
  resolveDownload: PostMediaDownloadResolver;
}) {
  const { url, error } = useSignedMediaUrl(assetId, 'video', fileSize, resolveDownload);
  if (error) {
    return (
      <div className="api-post-media-fallback" role="note">
        <Film size={18} aria-hidden="true" />
        <span>Chưa tải được video này.</span>
      </div>
    );
  }
  if (!url) {
    return (
      <div className="api-post-media-loading" aria-busy="true">
        Đang tải video…
      </div>
    );
  }
  return <video controls preload="metadata" src={url} aria-label={caption || 'Video đính kèm'} />;
}

function PdfBlockCard({
  block,
  resolveDownload,
}: {
  block: PostBlock;
  resolveDownload: PostMediaDownloadResolver;
}) {
  const [busyAction, setBusyAction] = useState<'inline' | 'attachment' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const assetId = block.assetId;
  const label = block.fileName?.trim() || 'Tài liệu PDF';
  const sizeLabel = formatMediaBytes(block.fileSize);

  async function openOrDownload(disposition: 'inline' | 'attachment') {
    if (!assetId || busyAction) return;
    setBusyAction(disposition);
    setError(null);
    try {
      const ticket = await resolveDownload(assetId, disposition);
      const blob = await downloadSignedFile(ticket);
      const objectUrl = URL.createObjectURL(blob);
      if (disposition === 'inline') {
        const opened = window.open(objectUrl, '_blank', 'noopener,noreferrer');
        if (!opened) {
          const anchor = document.createElement('a');
          anchor.href = objectUrl;
          anchor.download = label;
          anchor.click();
        }
      } else {
        const anchor = document.createElement('a');
        anchor.href = objectUrl;
        anchor.download = label;
        anchor.click();
      }
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa mở được tệp PDF.');
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <figure className="api-post-file-card">
      <div className="api-post-file-meta">
        <span className="api-post-file-icon" aria-hidden="true">
          <FileText size={20} />
        </span>
        <div>
          <strong>{label}</strong>
          <small>Tệp PDF{sizeLabel ? ` · ${sizeLabel}` : ''}</small>
        </div>
      </div>
      <div className="inline-actions">
        <button
          type="button"
          className="button button-secondary button-small"
          disabled={busyAction !== null}
          onClick={() => void openOrDownload('inline')}
        >
          <ExternalLink size={14} aria-hidden="true" />
          {busyAction === 'inline' ? 'Đang mở…' : 'Xem PDF'}
        </button>
        <button
          type="button"
          className="button button-primary button-small"
          disabled={busyAction !== null}
          onClick={() => void openOrDownload('attachment')}
        >
          <Download size={14} aria-hidden="true" />
          {busyAction === 'attachment' ? 'Đang tải…' : 'Tải xuống'}
        </button>
      </div>
      {block.caption?.trim() && <figcaption>{block.caption.trim()}</figcaption>}
      {error && (
        <span className="field-error" role="alert">
          {error}
        </span>
      )}
    </figure>
  );
}

export function WebsitePostContent({
  title,
  content,
  coverAssetId,
  blocks,
  resolveDownload,
}: {
  title: string;
  content: string;
  coverAssetId?: number | null;
  blocks?: PostBlock[] | null;
  resolveDownload: PostMediaDownloadResolver;
}) {
  const hasBlocks = Boolean(blocks && blocks.length > 0);
  return (
    <>
      {coverAssetId != null && (
        <figure className="api-post-cover">
          <SignedPostImage
            assetId={coverAssetId}
            alt={`Ảnh bìa bài viết ${title}`}
            resolveDownload={resolveDownload}
          />
        </figure>
      )}
      <div className="api-site-article-body">
        {hasBlocks
          ? blocks!.map((block, index) => {
              if (block.type === 'TEXT') {
                return paragraphs(block.text ?? '').map((text, paragraphIndex) => (
                  <p key={`${index}-${paragraphIndex}`}>{text}</p>
                ));
              }
              if (block.type === 'IMAGE' && block.assetId != null) {
                return (
                  <figure key={index} className="api-post-media-figure">
                    <SignedPostImage
                      assetId={block.assetId}
                      alt={block.caption?.trim() || `${title} — ảnh ${index + 1}`}
                      resolveDownload={resolveDownload}
                    />
                    {block.caption?.trim() && <figcaption>{block.caption.trim()}</figcaption>}
                  </figure>
                );
              }
              if (block.type === 'VIDEO' && block.assetId != null) {
                return (
                  <figure key={index} className="api-post-media-figure">
                    <SignedPostVideo
                      assetId={block.assetId}
                      fileSize={block.fileSize}
                      caption={block.caption}
                      resolveDownload={resolveDownload}
                    />
                    {block.caption?.trim() && <figcaption>{block.caption.trim()}</figcaption>}
                  </figure>
                );
              }
              if (block.type === 'FILE' && block.assetId != null) {
                return <PdfBlockCard key={index} block={block} resolveDownload={resolveDownload} />;
              }
              return null;
            })
          : paragraphs(content).map((text, index) => <p key={index}>{text}</p>)}
      </div>
    </>
  );
}
