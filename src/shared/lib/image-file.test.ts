import { describe, expect, it, vi } from 'vitest';
import { readImageFile } from './image-file';

const file = new File(['bytes'], 'photo.png', { type: 'image/png' });
function reader() {
  return {
    read: vi.fn(async () => 'data:image/png;base64,Ynl0ZXM='),
    decode: vi.fn(async () => ({ width: 100, height: 200 })),
  };
}

describe('shared image byte verification', () => {
  it('returns a preview only after reading and decoding succeed', async () => {
    const io = reader();
    await expect(readImageFile(file, io)).resolves.toBe('data:image/png;base64,Ynl0ZXM=');
    expect(io.read).toHaveBeenCalledWith(file);
    expect(io.decode).toHaveBeenCalledWith('data:image/png;base64,Ynl0ZXM=');
  });

  it('rejects empty files without allocating a reader', async () => {
    const io = reader();
    await expect(readImageFile(new File([], 'empty.png'), io)).rejects.toThrow('rỗng');
    expect(io.read).not.toHaveBeenCalled();
  });

  it.each([
    { width: 0, height: 100 },
    { width: 100, height: -1 },
    { width: Number.NaN, height: 100 },
    { width: 100, height: Number.POSITIVE_INFINITY },
  ])('rejects invalid decoded dimensions: %j', async (size) => {
    const io = reader();
    io.decode.mockResolvedValueOnce(size);
    await expect(readImageFile(file, io)).rejects.toThrow('bị hỏng');
  });

  it('propagates read and decode failures instead of accepting MIME metadata alone', async () => {
    const io = reader();
    io.read.mockRejectedValueOnce(new Error('Read failed'));
    await expect(readImageFile(file, io)).rejects.toThrow('Read failed');
    expect(io.decode).not.toHaveBeenCalled();
    io.decode.mockRejectedValueOnce(new Error('Decode failed'));
    await expect(readImageFile(file, io)).rejects.toThrow('Decode failed');
  });
});
