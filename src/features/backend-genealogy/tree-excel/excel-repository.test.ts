import { beforeEach, describe, expect, it, vi } from 'vitest';
const apiDataRequest = vi.hoisted(() => vi.fn());
vi.mock('@/shared/api/client', () => ({ apiDataRequest }));
vi.mock('@/shared/api/token-session', () => ({ tokenSessionEpoch: () => 1 }));
import { excelRepository as repository, type ExcelPreview } from './excel-repository';

const preview: ExcelPreview = {
  treeId: 8,
  treeVersion: 2,
  previewHash: 'a'.repeat(64),
  members: 1,
  relationships: 0,
  warnings: [],
};
const file = () => new File(['test'], 'data.xlsx');

describe('Excel API boundaries', () => {
  beforeEach(() => apiDataRequest.mockReset());
  it('uses multipart without a fake JSON upload', async () => {
    apiDataRequest.mockResolvedValueOnce(preview);
    await repository.preview(8, file());
    expect(apiDataRequest.mock.calls[0][0]).toBe('/family-trees/8/excel/preview');
    const body = apiDataRequest.mock.calls[0][2].body as FormData;
    expect((body.get('file') as File).name).toBe('data.xlsx');
  });
  it('binds confirmation to preview version, hash, key and same file', async () => {
    apiDataRequest.mockResolvedValueOnce({
      importId: 1,
      treeId: 8,
      treeVersion: 3,
      members: 1,
      relationships: 0,
    });
    await repository.confirm(8, file(), preview, 'synthetic-key-1234');
    const body = apiDataRequest.mock.calls[0][2].body as FormData;
    expect(body.get('expectedTreeVersion')).toBe('2');
    expect(body.get('previewHash')).toBe(preview.previewHash);
    expect(body.get('idempotencyKey')).toBe('synthetic-key-1234');
  });
  it('rejects files or previews for the wrong scope', async () => {
    await expect(repository.preview(8, new File(['x'], 'data.xls'))).rejects.toThrow();
    await expect(repository.confirm(9, file(), preview, 'synthetic-key-1234')).rejects.toThrow();
    expect(apiDataRequest).not.toHaveBeenCalled();
  });
});
