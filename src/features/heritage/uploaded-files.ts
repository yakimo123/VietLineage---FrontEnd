import { z } from 'zod';
import { listLocalFiles, saveLocalFile, removeLocalFile } from '@/shared/lib/file-store';
import { readImageFile } from '@/shared/lib/image-file';
import type { HeritageItem } from './heritage-data';

const uploadSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1).max(120),
  description: z.string().max(1500),
  alt: z.string(),
  category: z.literal('Ảnh xem thử'),
  preview: z.literal(true),
  kind: z.enum(['image', 'document']),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
  fileName: z.string(),
  visibility: z.literal('private'),
  album: z.string().optional(),
});
function scope(accountId: string) {
  return `heritage:${accountId}`;
}
export async function loadUploadedHeritage(accountId: string): Promise<HeritageItem[]> {
  const files = await listLocalFiles(scope(accountId));
  return files.flatMap((file) => {
    const metadata = uploadSchema.safeParse(file.metadata);
    return metadata.success ? [{ ...metadata.data, image: URL.createObjectURL(file.blob) }] : [];
  });
}
export async function saveUploadedHeritage(accountId: string, item: HeritageItem, file: File) {
  const metadata = uploadSchema.parse(item);
  if (metadata.kind === 'image') await readImageFile(file);
  await saveLocalFile(scope(accountId), item.id, file, metadata);
}
export async function removeUploadedHeritage(accountId: string, id: string) {
  await removeLocalFile(scope(accountId), id);
}
