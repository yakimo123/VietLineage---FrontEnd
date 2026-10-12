import { describe, expect, it, vi } from 'vitest';
import { readPublicImage } from './public-image';

function imageReader() {
  return {
    read: vi.fn(async () => 'data:image/png;base64,aW1hZ2U='),
    decode: vi.fn(async () => ({ width: 800, height: 800 })),
  };
}

describe('public page image selection', () => {
  it('checks both readable bytes and decoded image before accepting the new preview', async () => {
    const reader = imageReader();
    const file = new File(['image'], 'logo.png', { type: 'image/png' });
    await expect(readPublicImage(file, reader)).resolves.toBe('data:image/png;base64,aW1hZ2U=');
    expect(reader.read).toHaveBeenCalledWith(file);
    expect(reader.decode).toHaveBeenCalledWith('data:image/png;base64,aW1hZ2U=');
  });

  it.each([
    new File([], 'empty.png', { type: 'image/png' }),
    new File(['<svg />'], 'logo.svg', { type: 'image/svg+xml' }),
    new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'large.jpg', { type: 'image/jpeg' }),
  ])('does not read or decode rejected metadata: $name', async (file) => {
    const reader = imageReader();
    await expect(readPublicImage(file, reader)).rejects.toThrow('không rỗng');
    expect(reader.read).not.toHaveBeenCalled();
    expect(reader.decode).not.toHaveBeenCalled();
  });

  it('rejects corrupt or spoofed image contents even with an accepted MIME label', async () => {
    const reader = imageReader();
    reader.decode.mockRejectedValueOnce(new Error('Tệp không phải ảnh hợp lệ hoặc đã bị hỏng.'));
    await expect(
      readPublicImage(new File(['not a photo'], 'fake.png', { type: 'image/png' }), reader),
    ).rejects.toThrow('bị hỏng');
  });

  it('rejects a zero-dimension image and propagates read failures without decoding', async () => {
    const reader = imageReader();
    reader.decode.mockResolvedValueOnce({ width: 0, height: 0 });
    const file = new File(['image'], 'logo.webp', { type: 'image/webp' });
    await expect(readPublicImage(file, reader)).rejects.toThrow('bị hỏng');
    reader.decode.mockClear();
    reader.read.mockRejectedValueOnce(new Error('Không đọc được ảnh.'));
    await expect(readPublicImage(file, reader)).rejects.toThrow('Không đọc');
    expect(reader.decode).not.toHaveBeenCalled();
  });
});
