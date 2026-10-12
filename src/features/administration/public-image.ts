import { readImageFile, type ImageFileReader } from '@/shared/lib/image-file';

/** A file extension or MIME label alone does not guarantee a renderable image. */
export async function readPublicImage(file: File, reader?: ImageFileReader) {
  if (
    !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) ||
    file.size === 0 ||
    file.size > 2 * 1024 * 1024
  ) {
    throw new Error(
      'Chọn ảnh PNG, JPG hoặc WebP không rỗng, không quá 2 MB. SVG không được nhận để tránh nội dung nhúng không an toàn.',
    );
  }
  return readImageFile(file, reader);
}
