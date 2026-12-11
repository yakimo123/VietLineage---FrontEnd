import { beforeEach, describe, expect, it, vi } from 'vitest';
const apiDataRequest = vi.hoisted(() => vi.fn());
const apiVoidRequest = vi.hoisted(() => vi.fn());
const uploadImage = vi.hoisted(() => vi.fn());
vi.mock('@/shared/api/client', () => ({ apiDataRequest, apiVoidRequest }));
vi.mock('@/shared/api/image-upload', async (original) => ({
  ...(await original<typeof import('@/shared/api/image-upload')>()),
  uploadImage,
}));
import { heritageRepository as repository } from './repository';
import {
  assetSchema,
  canChangeAsset,
  fileSizeText,
  previewAddress,
  wallDate,
  webAddress,
  type MediaAsset,
} from './model';

const album = { id: 7, clanId: 3, name: 'Giỗ tổ', assetCount: 2 };
const asset: MediaAsset = {
  id: 41,
  albumId: 7,
  uploaderId: 9,
  fileUrl: 'https://cdn.example.test/media/a.jpg',
  mediaType: 'IMAGE',
  mimeType: 'image/jpeg',
  fileSize: 2048,
};
const page = (content: unknown[]) => ({
  content,
  pageNumber: 0,
  pageSize: 12,
  totalElements: content.length,
  totalPages: 1,
  last: true,
});
const image = (type = 'image/jpeg', size = 1024) =>
  new File([new Uint8Array(size)], 'ảnh ông bà.jpg', { type });

describe('Thư viện di sản adapter', () => {
  beforeEach(() => {
    apiDataRequest.mockReset();
    apiVoidRequest.mockReset().mockResolvedValue(undefined);
    uploadImage.mockReset().mockResolvedValue('https://cdn.example.test/media/new.jpg');
  });

  it('lists the clan albums with a trimmed search word and refuses rows of another clan', async () => {
    apiDataRequest.mockResolvedValueOnce(page([album]));
    await repository.albums(3, { page: 1, keyword: '  giỗ tổ ' });
    expect(apiDataRequest.mock.calls[0]![0]).toBe(
      `/clans/3/media-albums?page=1&size=12&keyword=${encodeURIComponent('giỗ tổ').replace(/%20/g, '+')}`,
    );
    apiDataRequest.mockResolvedValueOnce(page([{ ...album, clanId: 4 }]));
    await expect(repository.albums(3, { page: 0 })).rejects.toThrow('không thuộc dòng họ');
  });

  it('opens one album and refuses an answer about another album or its files', async () => {
    apiDataRequest.mockResolvedValueOnce({ ...album, assets: page([asset]) });
    await repository.album(3, 7, 2);
    expect(apiDataRequest.mock.calls[0]![0]).toBe('/clans/3/media-albums/7?page=2&size=24');
    apiDataRequest.mockResolvedValueOnce({ ...album, id: 8, assets: page([]) });
    await expect(repository.album(3, 7, 0)).rejects.toThrow('không đúng album');
    apiDataRequest.mockResolvedValueOnce({ ...album, assets: page([{ ...asset, albumId: 8 }]) });
    await expect(repository.album(3, 7, 0)).rejects.toThrow('không thuộc album');
  });

  it('sends the whole album on create and edit: trimmed name, empty description as null', async () => {
    apiDataRequest.mockResolvedValue(album);
    await repository.createAlbum(3, { name: '  Giỗ tổ ', description: '  ', coverUrl: null });
    expect(apiDataRequest).toHaveBeenLastCalledWith('/clans/3/media-albums', expect.anything(), {
      method: 'POST',
      body: JSON.stringify({ name: 'Giỗ tổ', description: null, coverUrl: null }),
    });
    await repository.updateAlbum(3, 7, {
      name: 'Giỗ tổ',
      description: 'Rằm tháng Giêng',
      coverUrl: asset.fileUrl,
    });
    expect(apiDataRequest).toHaveBeenLastCalledWith('/clans/3/media-albums/7', expect.anything(), {
      method: 'PUT',
      body: JSON.stringify({
        name: 'Giỗ tổ',
        description: 'Rằm tháng Giêng',
        coverUrl: asset.fileUrl,
      }),
    });
    await expect(
      repository.createAlbum(3, { name: 'x'.repeat(101), description: null, coverUrl: null }),
    ).rejects.toThrow();
    expect(apiDataRequest).toHaveBeenCalledTimes(2);
  });

  it('sends branch classification only to create or the dedicated assignment endpoint', async () => {
    apiDataRequest.mockResolvedValue({ ...album, branchId: 14, treeId: 3 });
    const input = { name: 'Album', description: null, coverUrl: null, branchId: 14 };
    await repository.createAlbum(3, input);
    expect(JSON.parse(apiDataRequest.mock.lastCall![2].body).branchId).toBe(14);
    await repository.updateAlbum(3, 7, input);
    expect(JSON.parse(apiDataRequest.mock.lastCall![2].body)).not.toHaveProperty('branchId');
    await repository.assignBranch(3, 7, 14);
    expect(apiDataRequest.mock.lastCall![0]).toBe('/clans/3/media-albums/7/branch');
    apiDataRequest.mockResolvedValueOnce({ ...album, branchId: null });
    await repository.assignBranch(3, 7, null);
    expect(JSON.parse(apiDataRequest.mock.lastCall![2].body)).toEqual({ branchId: null });
    await expect(repository.assignBranch(3, 7, 0)).rejects.toThrow();
    await expect(repository.assignBranch(3, 7, 15)).rejects.toThrow('Phản hồi');
  });

  it('filters before paging and rejects conflicting filters or oversized page indices', async () => {
    apiDataRequest.mockResolvedValue(page([]));
    await repository.albums(3, { page: 2, branchId: 14 });
    expect(apiDataRequest.mock.lastCall![0]).toBe(
      '/clans/3/media-albums?page=2&size=12&branchId=14',
    );
    await repository.albums(3, { page: 0, unassigned: true });
    expect(apiDataRequest.mock.lastCall![0]).toContain('unassigned=true');
    await expect(
      repository.albums(3, { page: 0, branchId: 14, unassigned: true }),
    ).rejects.toThrow();
    await expect(repository.albums(3, { page: 10001 })).rejects.toThrow();
    expect(apiDataRequest).toHaveBeenCalledTimes(2);
  });

  it('rechecks selected media and propagates denied reads without falling back to cached URLs', async () => {
    apiDataRequest.mockResolvedValueOnce(asset);
    expect(await repository.asset(3, 41)).toEqual(asset);
    apiDataRequest.mockRejectedValueOnce(new Error('No access'));
    await expect(repository.asset(3, 41)).rejects.toThrow('No access');
    apiDataRequest.mockResolvedValueOnce({ ...asset, id: 99 });
    await expect(repository.asset(3, 41)).rejects.toThrow('Phản hồi');
  });

  it('deletes an album with its files only when asked', async () => {
    await repository.deleteAlbum(3, 7, false);
    await repository.deleteAlbum(3, 7, true);
    expect(apiVoidRequest.mock.calls.map((call) => call[0])).toEqual([
      '/clans/3/media-albums/7?cascade=false',
      '/clans/3/media-albums/7?cascade=true',
    ]);
  });

  it('checks a picture before any request, then stores it and records it in the album', async () => {
    await expect(repository.addImage(3, 7, image('application/pdf'), '')).rejects.toThrow(
      'JPG, PNG hoặc WebP',
    );
    await expect(
      repository.addImage(3, 7, image('image/png', 20 * 1024 * 1024 + 1), ''),
    ).rejects.toThrow('20 MB');
    expect(uploadImage).not.toHaveBeenCalled();
    expect(apiDataRequest).not.toHaveBeenCalled();
    apiDataRequest.mockResolvedValueOnce({ ...asset, id: 42 });
    const file = image();
    await repository.addImage(3, 7, file, '  Dâng hương  ');
    expect(uploadImage).toHaveBeenCalledWith(file, 'MEDIA_ASSET', undefined);
    expect(apiDataRequest).toHaveBeenLastCalledWith('/clans/3/media-assets', expect.anything(), {
      method: 'POST',
      body: JSON.stringify({
        albumId: 7,
        fileUrl: 'https://cdn.example.test/media/new.jpg',
        mediaType: 'IMAGE',
        mimeType: 'image/jpeg',
        fileSize: 1024,
        caption: 'Dâng hương',
      }),
    });
    apiDataRequest.mockResolvedValueOnce({ ...asset, albumId: 8 });
    await expect(repository.addImage(3, 7, image(), '')).rejects.toThrow('không nằm trong album');
  });

  it('changes only what was asked for a file, and links files to people by id', async () => {
    apiDataRequest.mockResolvedValue(asset);
    await repository.updateAsset(3, 41, { caption: ' Mới ' });
    expect(apiDataRequest).toHaveBeenLastCalledWith('/clans/3/media-assets/41', expect.anything(), {
      method: 'PATCH',
      body: JSON.stringify({ caption: 'Mới' }),
    });
    await repository.updateAsset(3, 41, { albumId: 9 });
    expect(apiDataRequest.mock.lastCall![2].body).toBe(JSON.stringify({ albumId: 9 }));
    await expect(repository.updateAsset(3, 41, { caption: 'x'.repeat(256) })).rejects.toThrow();
    apiDataRequest.mockResolvedValueOnce({ ...asset, id: 99 });
    await expect(repository.updateAsset(3, 41, { caption: '' })).rejects.toThrow('không đúng');
    await repository.attachToMember(3, 41, 901);
    await repository.detachFromMember(3, 41, 901);
    expect(apiVoidRequest.mock.calls).toEqual([
      ['/clans/3/media-assets/41/members/901', { method: 'POST' }],
      ['/clans/3/media-assets/41/members/901', { method: 'DELETE' }],
    ]);
  });
});

describe('Thư viện di sản display rules', () => {
  it('reads an unknown file kind as a plain file instead of failing the page', () => {
    expect(assetSchema.parse({ ...asset, mediaType: 'HOLOGRAM' }).mediaType).toBe('OTHER');
  });

  it('shows or opens only plain web addresses', () => {
    expect(webAddress('https://cdn.example.test/a.jpg')).toBe('https://cdn.example.test/a.jpg');
    expect(webAddress('http://localhost:19000/media/a.jpg')).toBe(
      'http://localhost:19000/media/a.jpg',
    );
    for (const unsafe of [
      'javascript:alert(1)',
      'data:image/png;base64,AAAA',
      'https://user:pass@cdn.example.test/a.jpg',
      'không phải địa chỉ',
      null,
    ])
      expect(webAddress(unsafe)).toBeNull();
    expect(previewAddress(asset)).toBe(asset.fileUrl);
    expect(previewAddress({ ...asset, viewUrl: 'https://storage.example.test/signed?x=1' })).toBe(
      'https://storage.example.test/signed?x=1',
    );
    expect(previewAddress({ ...asset, mediaType: 'VIDEO' })).toBeNull();
    expect(
      previewAddress({
        ...asset,
        mediaType: 'VIDEO',
        thumbnailUrl: 'https://cdn.example.test/t.jpg',
      }),
    ).toBe('https://cdn.example.test/t.jpg');
  });

  it('formats server dates and sizes without time zone math', () => {
    expect(wallDate('2026-10-29T23:59:59')).toBe('29/10/2026');
    expect(wallDate(null)).toBe('');
    expect(fileSizeText(2048)).toBe('2 KB');
    expect(fileSizeText(1536 * 1024)).toBe('1,5 MB');
    expect(fileSizeText(0)).toBe('');
  });

  it('lets the uploader or the clan owner change a file, nobody else', () => {
    expect(canChangeAsset(asset, '9', false)).toBe(true);
    expect(canChangeAsset(asset, '10', false)).toBe(false);
    expect(canChangeAsset(asset, '10', true)).toBe(true);
    expect(canChangeAsset({ ...asset, uploaderId: null }, '9', false)).toBe(false);
  });
});
