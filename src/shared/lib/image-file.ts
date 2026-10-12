export interface ImageFileReader {
  read: (file: File) => Promise<string>;
  decode: (source: string) => Promise<{ width: number; height: number }>;
}

const browserImageReader: ImageFileReader = {
  read: (file) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') resolve(reader.result);
        else reject(new Error('Không đọc được ảnh. Vui lòng chọn lại.'));
      };
      reader.onerror = () => reject(new Error('Không đọc được ảnh. Vui lòng chọn lại.'));
      reader.onabort = () => reject(new Error('Đã dừng đọc ảnh. Vui lòng chọn lại.'));
      reader.readAsDataURL(file);
    }),
  decode: (source) =>
    new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
      image.onerror = () => reject(new Error('Tệp không phải ảnh hợp lệ hoặc đã bị hỏng.'));
      image.src = source;
    }),
};

/** Feature callers apply their own MIME/size policy; accepted bytes must also decode. */
export async function readImageFile(file: File, reader: ImageFileReader = browserImageReader) {
  if (file.size === 0) throw new Error('Tệp ảnh rỗng. Vui lòng chọn ảnh khác.');
  const source = await reader.read(file);
  const { width, height } = await reader.decode(source);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0)
    throw new Error('Tệp không phải ảnh hợp lệ hoặc đã bị hỏng.');
  return source;
}
