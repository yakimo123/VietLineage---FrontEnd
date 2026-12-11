import { z } from 'zod';
import { apiDataRequest, apiVoidRequest } from '@/shared/api/client';
import { checkImage, uploadImage } from '@/shared/api/image-upload';
import {
  albumDetailSchema,
  albumInputSchema,
  albumPageSchema,
  albumSchema,
  assetPageSchema,
  assetSchema,
  captionSchema,
  mediaId,
  TEXT_MAX,
  type AlbumInput,
  type MediaAsset,
} from './model';

const id = (value: number) => String(mediaId.parse(value));
const pageIndex = (value: number) => String(z.number().int().min(0).max(10000).parse(value));
const albums = (clanId: number) => `/clans/${id(clanId)}/media-albums`;
const assets = (clanId: number) => `/clans/${id(clanId)}/media-assets`;
const json = (body: unknown, method = 'POST') => ({ method, body: JSON.stringify(body) });

function inClan<T extends { clanId: number }>(result: T, clanId: number) {
  if (result.clanId !== clanId) throw new Error('Phản hồi không thuộc dòng họ đang chọn.');
  return result;
}
function sameAsset(result: MediaAsset, assetId: number) {
  if (result.id !== assetId) throw new Error('Phản hồi không đúng tư liệu vừa chọn.');
  return result;
}

export const ALBUM_PAGE = 12;
export const ASSET_PAGE = 24;
export const MEMBER_MEDIA_PAGE = 12;

export const heritageRepository = {
  async albums(
    clanId: number,
    options: {
      page: number;
      keyword?: string;
      size?: number;
      branchId?: number;
      unassigned?: boolean;
    },
    signal?: AbortSignal,
  ) {
    const query = new URLSearchParams({
      page: pageIndex(options.page),
      size: String(
        z
          .number()
          .int()
          .min(1)
          .max(100)
          .parse(options.size ?? ALBUM_PAGE),
      ),
    });
    if (options.branchId != null && options.unassigned)
      throw new Error('Chọn chi hoặc album chưa phân chi.');
    if (options.branchId != null) query.set('branchId', id(options.branchId));
    if (options.unassigned) query.set('unassigned', 'true');
    const keyword = options.keyword?.trim();
    if (keyword) query.set('keyword', keyword.slice(0, 100));
    const result = await apiDataRequest(`${albums(clanId)}?${query}`, albumPageSchema, { signal });
    result.content.forEach((album) => inClan(album, clanId));
    return result;
  },
  async album(clanId: number, albumId: number, page: number, signal?: AbortSignal) {
    const result = await apiDataRequest(
      `${albums(clanId)}/${id(albumId)}?page=${pageIndex(page)}&size=${ASSET_PAGE}`,
      albumDetailSchema,
      { signal },
    );
    inClan(result, clanId);
    if (result.id !== albumId) throw new Error('Phản hồi không đúng album vừa mở.');
    if (result.assets.content.some((asset) => asset.albumId != null && asset.albumId !== albumId))
      throw new Error('Danh sách tư liệu không thuộc album vừa mở.');
    return result;
  },
  async createAlbum(clanId: number, input: AlbumInput & { branchId?: number | null }) {
    const body = {
      ...albumInputSchema.parse(input),
      ...(input.branchId == null ? {} : { branchId: mediaId.parse(input.branchId) }),
    };
    return inClan(await apiDataRequest(albums(clanId), albumSchema, json(body)), clanId);
  },
  /** PUT replaces name, description and cover together, so callers send the whole album. */
  async updateAlbum(clanId: number, albumId: number, input: AlbumInput) {
    const body = albumInputSchema.parse(input);
    const result = inClan(
      await apiDataRequest(`${albums(clanId)}/${id(albumId)}`, albumSchema, json(body, 'PUT')),
      clanId,
    );
    if (result.id !== albumId) throw new Error('Phản hồi không đúng album vừa sửa.');
    return result;
  },
  async assignBranch(clanId: number, albumId: number, branchId: number | null) {
    const result = inClan(
      await apiDataRequest(
        `${albums(clanId)}/${id(albumId)}/branch`,
        albumSchema,
        json({ branchId: branchId === null ? null : mediaId.parse(branchId) }, 'PUT'),
      ),
      clanId,
    );
    if (result.id !== albumId || (result.branchId ?? null) !== branchId)
      throw new Error('Phản hồi không đúng phân chi vừa chọn.');
    return result;
  },
  async asset(clanId: number, assetId: number, signal?: AbortSignal) {
    return sameAsset(
      await apiDataRequest(`${assets(clanId)}/${id(assetId)}`, assetSchema, { signal }),
      assetId,
    );
  },
  deleteAlbum(clanId: number, albumId: number, withFiles: boolean) {
    return apiVoidRequest(`${albums(clanId)}/${id(albumId)}?cascade=${withFiles}`, {
      method: 'DELETE',
    });
  },
  /**
   * Sends the picture straight to storage, then records it in the album. If recording fails the
   * stored picture is not listed anywhere; the person can simply try again.
   */
  async addImage(
    clanId: number,
    albumId: number,
    file: File,
    caption: string,
    signal?: AbortSignal,
  ) {
    const problem = checkImage(file, 'MEDIA_ASSET');
    if (problem) throw new Error(problem);
    const text = captionSchema.parse(caption);
    const fileUrl = await uploadImage(file, 'MEDIA_ASSET', signal);
    if (fileUrl.length > TEXT_MAX)
      throw new Error('Đường dẫn ảnh do kho lưu trữ trả về quá dài nên chưa thêm vào album.');
    const result = await apiDataRequest(
      assets(clanId),
      assetSchema,
      json({
        albumId: mediaId.parse(albumId),
        fileUrl,
        mediaType: 'IMAGE',
        mimeType: file.type,
        fileSize: file.size,
        caption: text || null,
      }),
    );
    if (result.albumId !== albumId) throw new Error('Ảnh vừa thêm không nằm trong album này.');
    return result;
  },
  async updateAsset(
    clanId: number,
    assetId: number,
    change: { caption?: string; albumId?: number },
  ) {
    const body: Record<string, unknown> = {};
    if (change.caption !== undefined) body.caption = captionSchema.parse(change.caption);
    if (change.albumId !== undefined) body.albumId = mediaId.parse(change.albumId);
    return sameAsset(
      await apiDataRequest(`${assets(clanId)}/${id(assetId)}`, assetSchema, json(body, 'PATCH')),
      assetId,
    );
  },
  deleteAsset(clanId: number, assetId: number) {
    return apiVoidRequest(`${assets(clanId)}/${id(assetId)}`, { method: 'DELETE' });
  },
  memberMedia(clanId: number, memberId: number, page: number, signal?: AbortSignal) {
    return apiDataRequest(
      `/clans/${id(clanId)}/members/${id(memberId)}/media?page=${pageIndex(page)}&size=${MEMBER_MEDIA_PAGE}`,
      assetPageSchema,
      { signal },
    );
  },
  attachToMember(clanId: number, assetId: number, memberId: number) {
    return apiVoidRequest(`${assets(clanId)}/${id(assetId)}/members/${id(memberId)}`, {
      method: 'POST',
    });
  },
  detachFromMember(clanId: number, assetId: number, memberId: number) {
    return apiVoidRequest(`${assets(clanId)}/${id(assetId)}/members/${id(memberId)}`, {
      method: 'DELETE',
    });
  },
};
