import { z } from 'zod';
import { pageSchema } from '@/features/backend-workspace/model';

/**
 * Thư viện di sản (BE `module/media`, 9faa078). The source is the contract where
 * `docs/frontend/14-media.md` disagrees: names, descriptions and captions are capped at 255
 * characters, and editing someone else's file is for the uploader, the clan owner or a clan
 * administrator only.
 */
export const mediaId = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const wallClock = z.string().max(64).nullish();

export const mediaTypes = ['IMAGE', 'VIDEO', 'AUDIO', 'DOCUMENT', 'OTHER'] as const;
export type MediaType = (typeof mediaTypes)[number];
/** A type the server adds later is shown as a plain file rather than breaking the page. */
const mediaType = z.enum(mediaTypes).catch('OTHER');

export const albumSchema = z.object({
  id: mediaId,
  clanId: mediaId,
  name: z.string(),
  description: z.string().nullish(),
  coverUrl: z.string().nullish(),
  coverViewUrl: z.string().nullish(),
  assetCount: z.number().int().nonnegative().catch(0),
  createdAt: wallClock,
  updatedAt: wallClock,
});
export type MediaAlbum = z.infer<typeof albumSchema>;

export const assetSchema = z.object({
  id: mediaId,
  albumId: mediaId.nullish(),
  albumName: z.string().nullish(),
  uploaderId: mediaId.nullish(),
  uploaderName: z.string().nullish(),
  fileUrl: z.string(),
  viewUrl: z.string().nullish(),
  thumbnailUrl: z.string().nullish(),
  mediaType,
  mimeType: z.string().nullish(),
  fileSize: z.number().nonnegative().nullish(),
  caption: z.string().nullish(),
  createdAt: wallClock,
  updatedAt: wallClock,
});
export type MediaAsset = z.infer<typeof assetSchema>;

export const albumDetailSchema = albumSchema.extend({ assets: pageSchema(assetSchema) });
export type MediaAlbumDetail = z.infer<typeof albumDetailSchema>;
export const albumPageSchema = pageSchema(albumSchema);
export const assetPageSchema = pageSchema(assetSchema);

export const ALBUM_NAME_MAX = 100;
export const TEXT_MAX = 255;

/** What the album form sends. The server replaces all three fields on every save. */
export const albumInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Nhập tên album.')
    .max(ALBUM_NAME_MAX, `Tên album tối đa ${ALBUM_NAME_MAX} ký tự.`),
  description: z
    .string()
    .trim()
    .max(TEXT_MAX, `Mô tả tối đa ${TEXT_MAX} ký tự.`)
    .nullable()
    .transform((value) => value || null),
  coverUrl: z.string().max(TEXT_MAX).nullable(),
});
export type AlbumInput = z.infer<typeof albumInputSchema>;

export const captionSchema = z.string().trim().max(TEXT_MAX, `Chú thích tối đa ${TEXT_MAX} ký tự.`);

export const mediaTypeLabels: Record<MediaType, string> = {
  IMAGE: 'Ảnh',
  VIDEO: 'Video',
  AUDIO: 'Âm thanh',
  DOCUMENT: 'Tài liệu',
  OTHER: 'Tệp khác',
};

/** Only plain web addresses are shown or opened; anything else stays a label. */
export function webAddress(value?: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.username || url.password)
      return null;
    return url.href;
  } catch {
    return null;
  }
}

/** The picture to draw for a file: its thumbnail, or the file itself when it is an image. */
export function previewAddress(asset: MediaAsset) {
  return (
    (asset.mediaType === 'IMAGE' ? webAddress(asset.viewUrl) : null) ??
    webAddress(asset.thumbnailUrl) ??
    (asset.mediaType === 'IMAGE' ? webAddress(asset.fileUrl) : null)
  );
}

/** "2026-10-29T08:15:00" → "29/10/2026", read as the server's wall clock (no time zone math). */
export function wallDate(value?: string | null) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? '');
  return match ? `${match[3]}/${match[2]}/${match[1]}` : '';
}

export function fileSizeText(bytes?: number | null) {
  if (!bytes || !Number.isFinite(bytes)) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}

/** The uploader may change or remove their own file; the clan owner may change any file. */
export function canChangeAsset(asset: MediaAsset, userId: string, owner: boolean) {
  return owner || (asset.uploaderId != null && String(asset.uploaderId) === userId);
}
