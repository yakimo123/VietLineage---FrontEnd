import { afterEach, describe, expect, it, vi } from 'vitest';
import { listLocalFiles, readLocalFile, saveLocalFile } from './file-store';

describe('bộ nhớ tệp trên thiết bị', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('từ chối tệp rỗng trước khi ghi', async () => {
    await expect(
      saveLocalFile('account-one', 'empty', new File([], 'empty.jpg'), {}),
    ).rejects.toThrow('không hợp lệ');
  });
  it('không báo lưu hoặc đọc thành công khi trình duyệt không có IndexedDB', async () => {
    vi.stubGlobal('indexedDB', undefined);
    await expect(listLocalFiles('account-one')).rejects.toThrow('không hỗ trợ lưu tệp');
    await expect(readLocalFile('account-one', 'photo')).rejects.toThrow('không hỗ trợ lưu tệp');
    await expect(
      saveLocalFile(
        'account-one',
        'photo',
        new File(['photo'], 'photo.jpg', { type: 'image/jpeg' }),
        {},
      ),
    ).rejects.toThrow('không hỗ trợ lưu tệp');
  });
});
