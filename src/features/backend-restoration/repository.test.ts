import { beforeEach, describe, expect, it, vi } from 'vitest';
const apiDataRequest = vi.hoisted(() => vi.fn());
const uploadSignedFile = vi.hoisted(() => vi.fn());
const downloadSignedFile = vi.hoisted(() => vi.fn());
vi.mock('@/shared/api/client', async (original) => ({
  ...(await original<typeof import('@/shared/api/client')>()),
  apiDataRequest,
}));
vi.mock('@/shared/api/signed-transfer', () => ({ uploadSignedFile, downloadSignedFile }));
import { restorationRepository as repository } from './repository';
import {
  failureLabel,
  fileProblem,
  label,
  pixelProblem,
  statusLabels,
  statusNote,
  shouldPollRestoration,
  type RestorationRequest,
} from './model';

const put = {
  url: 'http://localhost:19000/vietlineage-evidence/restoration/pending/3/x',
  httpMethod: 'PUT',
  expiresAt: '2099-01-01T00:00:00Z',
  requiredHeaders: { 'content-type': 'image/png' },
};
const request: RestorationRequest = {
  requestId: 21,
  clanId: 3,
  periodId: 4,
  version: 0,
  status: 'PENDING',
  quotaState: 'RESERVED',
  mode: 'RESTORE',
  queuedAt: '2026-11-01T03:00:00Z',
  completedAt: null,
  errorCode: null,
  hasResult: false,
  aiAssisted: true,
};
const picture = (type = 'image/png', size = 2048) =>
  new File([new Uint8Array(size)], 'ảnh cụ.png', { type });
const init = (call: number) => apiDataRequest.mock.calls[call]![2] as RequestInit;

describe('Phục hồi ảnh AI adapter', () => {
  beforeEach(() => {
    apiDataRequest.mockReset();
    uploadSignedFile.mockReset().mockResolvedValue(undefined);
    downloadSignedFile.mockReset();
  });

  it('saves only a result reference and album ID, without downloading or reuploading the image', async () => {
    const saved = { ...request, status: 'DONE', savedAlbumId: 8, savedMediaAssetId: 90 };
    apiDataRequest.mockResolvedValue(saved);
    await expect(repository.saveToAlbum(3, 21, 8)).resolves.toEqual(saved);
    expect(apiDataRequest.mock.calls[0]![0]).toBe('/clans/3/restoration-requests/21/album');
    expect(init(0).method).toBe('POST');
    expect(JSON.parse(String(init(0).body))).toEqual({ albumId: 8 });
    expect(downloadSignedFile).not.toHaveBeenCalled();
    expect(uploadSignedFile).not.toHaveBeenCalled();
  });

  it('does not report success for a different request, clan or unconfirmed album', async () => {
    for (const response of [
      { ...request, clanId: 4, savedAlbumId: 8, savedMediaAssetId: 90 },
      { ...request, requestId: 22, savedAlbumId: 8, savedMediaAssetId: 90 },
      { ...request, savedAlbumId: 9, savedMediaAssetId: 90 },
      { ...request, savedAlbumId: 8, savedMediaAssetId: null },
    ]) {
      apiDataRequest.mockResolvedValueOnce(response);
      await expect(repository.saveToAlbum(3, 21, 8)).rejects.toThrow();
    }
    apiDataRequest.mockClear();
    await expect(repository.saveToAlbum(3, 21, -1)).rejects.toThrow();
    expect(apiDataRequest).not.toHaveBeenCalled();
  });

  it('uploads through a ticket, the signed store and the server check, in that order', async () => {
    apiDataRequest
      .mockResolvedValueOnce({ uploadId: 5, version: 0, status: 'PENDING', file: put })
      .mockResolvedValueOnce({ uploadId: 5, version: 2, status: 'VERIFIED', file: null });
    const file = picture();
    await expect(repository.prepare(3, file)).resolves.toMatchObject({ version: 2 });
    expect(apiDataRequest.mock.calls[0]![0]).toBe('/clans/3/restoration-uploads');
    expect(JSON.parse(String(init(0).body))).toEqual({ contentType: 'image/png', fileSize: 2048 });
    expect(uploadSignedFile).toHaveBeenCalledWith(put, file, undefined);
    expect(apiDataRequest.mock.calls[1]![0]).toBe('/clans/3/restoration-uploads/5/finalize');
    expect(JSON.parse(String(init(1).body))).toEqual({ expectedVersion: 0 });
  });

  it('sends nothing for a file the server would refuse and stops when the check is not confirmed', async () => {
    await expect(repository.prepare(3, picture('image/webp'))).rejects.toThrow('JPG hoặc PNG');
    await expect(repository.prepare(3, picture('image/jpeg', 11 * 1024 * 1024))).rejects.toThrow(
      '10 MB',
    );
    expect(apiDataRequest).not.toHaveBeenCalled();
    apiDataRequest
      .mockResolvedValueOnce({ uploadId: 5, version: 0, status: 'PENDING', file: put })
      .mockResolvedValueOnce({ uploadId: 6, version: 2, status: 'VERIFIED' });
    await expect(repository.prepare(3, picture())).rejects.toThrow('chưa xác nhận');
    apiDataRequest.mockResolvedValueOnce({ uploadId: 5, version: 0, status: 'PENDING' });
    await expect(repository.prepare(3, picture())).rejects.toThrow('Chưa có ảnh nào được gửi');
    expect(uploadSignedFile).toHaveBeenCalledTimes(1);
  });

  it('asks for one restoration with its key, the checked upload and the chosen mode only', async () => {
    apiDataRequest.mockResolvedValueOnce(request);
    const key = 'b1c4b6a8-6c2f-4f0e-9a7d-0d5b2d3c4e5f';
    await repository.create(3, { uploadId: 5, version: 2 }, 'RESTORE_AND_COLORIZE', key);
    expect(apiDataRequest.mock.calls[0]![0]).toBe('/clans/3/restoration-requests');
    expect(init(0).method).toBe('POST');
    expect(init(0).headers).toEqual({ 'Idempotency-Key': key });
    expect(JSON.parse(String(init(0).body))).toEqual({
      uploadId: 5,
      uploadVersion: 2,
      mode: 'RESTORE_AND_COLORIZE',
    });
    await expect(
      repository.create(3, { uploadId: 5, version: 2 }, 'RESTORE', 'short'),
    ).rejects.toThrow('chống gửi trùng');
    apiDataRequest.mockResolvedValueOnce({ ...request, clanId: 4 });
    await expect(repository.create(3, { uploadId: 5, version: 2 }, 'RESTORE', key)).rejects.toThrow(
      'không thuộc dòng họ',
    );
    expect(apiDataRequest).toHaveBeenCalledTimes(2);
  });

  it('cancels the version on screen and refuses an answer about another request', async () => {
    apiDataRequest.mockResolvedValueOnce({ ...request, status: 'CANCELLED', version: 1 });
    await repository.cancel(3, request);
    expect(apiDataRequest.mock.calls[0]![0]).toBe('/clans/3/restoration-requests/21/cancel');
    expect(JSON.parse(String(init(0).body))).toEqual({ expectedVersion: 0 });
    apiDataRequest.mockResolvedValueOnce({ ...request, requestId: 22 });
    await expect(repository.cancel(3, request)).rejects.toThrow('không đúng yêu cầu');
  });

  it('lists ten requests a page of this clan and keeps pictures as local files', async () => {
    const page = {
      content: [request],
      pageNumber: 1,
      pageSize: 10,
      totalElements: 11,
      totalPages: 2,
      last: true,
    };
    apiDataRequest.mockResolvedValueOnce(page);
    await repository.requests(3, 1);
    expect(apiDataRequest.mock.calls[0]![0]).toBe('/clans/3/restoration-requests?page=1&size=10');
    apiDataRequest.mockResolvedValueOnce({ ...page, content: [{ ...request, clanId: 9 }] });
    await expect(repository.requests(3, 0)).rejects.toThrow('không thuộc dòng họ');

    const get = { ...put, httpMethod: 'GET', requiredHeaders: {} };
    apiDataRequest.mockResolvedValue(get);
    downloadSignedFile.mockResolvedValueOnce(new Blob(['x'], { type: 'image/png' }));
    await expect(repository.image(3, 21, 'result')).resolves.toBeInstanceOf(Blob);
    expect(apiDataRequest.mock.calls.at(-1)![0]).toBe('/clans/3/restoration-requests/21/result');
    expect(downloadSignedFile).toHaveBeenCalledWith(get, undefined);
    downloadSignedFile.mockResolvedValueOnce(new Blob(['<html>'], { type: 'text/html' }));
    await expect(repository.image(3, 21, 'original')).rejects.toThrow('không phải ảnh');
  });

  it('words each state and the local checks plainly', () => {
    expect(label(statusLabels, 'UNKNOWN')).toBe('Chưa rõ kết quả');
    expect(label(statusLabels, 'SOMETHING_NEW')).toBe('Khác');
    expect(statusNote(request)).toContain('hủy');
    expect(statusNote({ ...request, status: 'FAILED' })).toContain('hoàn');
    expect(statusNote({ ...request, status: 'UNKNOWN' })).toContain('vẫn giữ lượt');
    expect(statusNote({ ...request, status: 'DONE' })).toContain('AI');
    expect(fileProblem(picture())).toBeNull();
    expect(fileProblem(picture('image/png', 0))).toContain('rỗng');
    expect(pixelProblem(5000, 4000)).toBeNull();
    expect(pixelProblem(5000, 4001)).toContain('20 megapixel');
    expect(failureLabel('PROVIDER_OUTCOME_UNKNOWN')).toContain('chưa rõ');
    expect(failureLabel('PROVIDER_HTTP_502')).toContain('502');
  });

  it('explains the reserved slot during a 503 retry and the refund after exhaustion', () => {
    expect(statusNote({ ...request, errorCode: 'PROVIDER_HTTP_503' })).toContain('tự thử lại');
    expect(statusNote({ ...request, errorCode: 'PROVIDER_HTTP_503' })).toContain('1 lượt');
    expect(failureLabel('PROVIDER_503_RETRIES_EXHAUSTED')).toContain('3 lần');
    expect(shouldPollRestoration({ status: 'UNKNOWN', errorCode: 'PROVIDER_HTTP_503' })).toBe(true);
    expect(shouldPollRestoration({ status: 'PENDING', errorCode: 'PROVIDER_HTTP_503' })).toBe(true);
    expect(
      shouldPollRestoration({ status: 'UNKNOWN', errorCode: 'PROVIDER_OUTCOME_UNKNOWN' }),
    ).toBe(false);
    expect(
      shouldPollRestoration({ status: 'FAILED', errorCode: 'PROVIDER_503_RETRIES_EXHAUSTED' }),
    ).toBe(false);
  });

  it('reads single request detail, upload status, status filter and period usage', async () => {
    apiDataRequest.mockResolvedValueOnce(request);
    await expect(repository.requestDetail(3, 21)).resolves.toMatchObject({ requestId: 21 });
    expect(apiDataRequest.mock.calls[0]![0]).toBe('/clans/3/restoration-requests/21');
    apiDataRequest.mockResolvedValueOnce({ ...request, requestId: 99 });
    await expect(repository.requestDetail(3, 21)).rejects.toThrow('không đúng yêu cầu');

    apiDataRequest.mockResolvedValueOnce({
      uploadId: 5,
      version: 2,
      status: 'VERIFIED',
      expiresAt: '2099-01-01T00:00:00Z',
      file: null,
    });
    await expect(repository.uploadStatus(3, 5)).resolves.toMatchObject({ status: 'VERIFIED' });
    expect(apiDataRequest.mock.calls[2]![0]).toBe('/clans/3/restoration-uploads/5');

    apiDataRequest.mockResolvedValueOnce({
      content: [request],
      pageNumber: 0,
      pageSize: 10,
      totalElements: 1,
      totalPages: 1,
      last: true,
    });
    await repository.requests(3, 0, undefined, 'DONE');
    expect(apiDataRequest.mock.calls[3]![0]).toBe(
      '/clans/3/restoration-requests?page=0&size=10&status=DONE',
    );

    apiDataRequest.mockResolvedValueOnce({
      periodId: 4,
      limit: 3,
      consumed: 1,
      reserved: 0,
      remaining: 2,
      startsAt: '2026-10-01T00:00:00Z',
      endsAt: '2026-10-31T00:00:00Z',
    });
    await repository.usage(3, undefined, 4);
    expect(apiDataRequest.mock.calls[4]![0]).toBe('/clans/3/restoration-usage?periodId=4');
  });
});
