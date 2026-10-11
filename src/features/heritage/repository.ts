import { z } from 'zod';
import { isMockMode } from '@/shared/config/env';
import { readDemo, writeDemo } from '@/shared/lib/demo-storage';
import { getActiveLocalUser } from '@/features/auth/api/offline-accounts';

export const heritageMetadataSchema = z.object({
  title: z.string().trim().min(2, 'Tiêu đề cần ít nhất 2 ký tự.').max(120),
  description: z.string().trim().max(1500),
  historicalDate: z.string().trim().max(100),
  visibility: z.enum(['private', 'family', 'public']),
  album: z.string().max(80),
});
export type HeritageMetadata = z.infer<typeof heritageMetadataSchema>;
export interface HeritageRepository {
  readAlbums(): string[];
  createAlbum(name: string): string[];
  readMetadata(): Record<string, HeritageMetadata>;
  saveMetadata(id: string, value: HeritageMetadata): void;
}
const albumsSchema = z.array(z.string().trim().min(1).max(80)).max(50);
function personalKey(kind: 'albums' | 'metadata') {
  const user = getActiveLocalUser();
  if (!user) throw new Error('Đăng nhập để lưu thư viện cá nhân.');
  return `heritage.${kind}:${user.id}`;
}
function metadataKey(id: string) {
  return id.startsWith('preview-') ? personalKey('metadata') : 'heritage.metadata';
}
function readMetadataAt(key: string) {
  return readDemo<Record<string, HeritageMetadata>>(
    key,
    {},
    (value): value is Record<string, HeritageMetadata> =>
      z.record(z.string(), heritageMetadataSchema).safeParse(value).success,
  );
}
/** Metadata is local; uploaded binaries are persisted separately in account-scoped IndexedDB. */
export const heritageRepository: HeritageRepository = {
  readAlbums() {
    return isMockMode
      ? readDemo(
          personalKey('albums'),
          [],
          (value): value is string[] => albumsSchema.safeParse(value).success,
        )
      : [];
  },
  createAlbum(name) {
    if (!isMockMode) throw new Error('API album chưa được cấu hình.');
    const normalized = name.trim();
    const existing = this.readAlbums();
    if (!normalized) throw new Error('Nhập tên album.');
    if (
      existing.some((album) => album.toLocaleLowerCase('vi') === normalized.toLocaleLowerCase('vi'))
    )
      throw new Error('Tên album đã tồn tại.');
    const result = albumsSchema.parse([...existing, normalized]);
    if (!writeDemo(personalKey('albums'), result))
      throw new Error('Không lưu được album trên trình duyệt.');
    return result;
  },
  readMetadata() {
    return isMockMode
      ? { ...readMetadataAt('heritage.metadata'), ...readMetadataAt(personalKey('metadata')) }
      : {};
  },
  saveMetadata(id, value) {
    if (!isMockMode) throw new Error('API tư liệu chưa được cấu hình.');
    if (!id.startsWith('preview-') && value.album)
      throw new Error('Album cá nhân chỉ áp dụng cho tư liệu do bạn tải lên.');
    if (
      !writeDemo(metadataKey(id), {
        ...readMetadataAt(metadataKey(id)),
        [id]: heritageMetadataSchema.parse(value),
      })
    )
      throw new Error('Không lưu được thông tin tư liệu.');
  },
};
