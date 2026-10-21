import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/shared/api/client';
import { endTokenSession } from '@/shared/api/token-session';
import { continueProofUpload, createProofAttempt } from './proof-upload';
const file = new Blob(['fake-test-bytes'], { type: 'image/png' });
const ticket = {
  ticketId: 8,
  url: 'https://storage.example.test/upload?signature=test-only',
  httpMethod: 'PUT' as const,
  expiresAt: '2099-01-01T00:00:00Z',
  requiredHeaders: { 'Content-Type': 'image/png' },
};
const proof = {
  id: 9,
  purpose: 'DONOR_RECEIPT',
  refundRequestId: null,
  mime: 'image/png',
  sizeBytes: file.size,
  recordedAt: '2026-10-20T09:30:00',
};
const attempt = () =>
  createProofAttempt({ donationId: 5, kind: 'receipt', expectedVersion: 3, file });
const dependencies = () => ({
  reserve: vi.fn(async () => ticket),
  upload: vi.fn(async () => {}),
  finalize: vi.fn(async () => proof),
});
afterEach(() => {
  endTokenSession();
});
describe('resumable private donation proof transfer', () => {
  it('reserves, PUTs, finalizes once and removes signed capability after success', async () => {
    const state = attempt(),
      deps = dependencies();
    await expect(
      continueProofUpload(state, new AbortController().signal, undefined, deps),
    ).resolves.toEqual(proof);
    expect(deps.reserve).toHaveBeenCalledWith(5, 'receipt', {
      expectedVersion: 3,
      mime: 'image/png',
      sizeBytes: file.size,
    });
    expect(deps.upload).toHaveBeenCalledWith(ticket, file, expect.any(AbortSignal));
    expect(deps.finalize).toHaveBeenCalledWith(5, 'receipt', 8, 3);
    expect(state.ticket).toBeUndefined();
    await continueProofUpload(state, new AbortController().signal, undefined, deps);
    expect(deps.finalize).toHaveBeenCalledTimes(1);
  });
  it('retries a failed PUT on the same ticket without reserving another', async () => {
    const state = attempt(),
      deps = dependencies();
    deps.upload.mockRejectedValueOnce(new Error('network'));
    await expect(
      continueProofUpload(state, new AbortController().signal, undefined, deps),
    ).rejects.toThrow('network');
    expect(state.stage).toBe('reserved');
    await continueProofUpload(state, new AbortController().signal, undefined, deps);
    expect(deps.reserve).toHaveBeenCalledTimes(1);
    expect(deps.upload).toHaveBeenCalledTimes(2);
    expect(deps.finalize).toHaveBeenCalledTimes(1);
  });
  it('retries finalize on its original ticket/version without re-uploading', async () => {
    const state = attempt(),
      deps = dependencies();
    deps.finalize.mockRejectedValueOnce(new ApiError('timeout', 0));
    await expect(
      continueProofUpload(state, new AbortController().signal, undefined, deps),
    ).rejects.toThrow('timeout');
    expect(state.stage).toBe('uploaded');
    await continueProofUpload(state, new AbortController().signal, undefined, deps);
    expect(deps.reserve).toHaveBeenCalledTimes(1);
    expect(deps.upload).toHaveBeenCalledTimes(1);
    expect(deps.finalize).toHaveBeenNthCalledWith(2, 5, 'receipt', 8, 3);
  });
  it('blocks automatic re-reserve after an unknown network result (BE does not deduplicate reserve)', async () => {
    const state = attempt(),
      deps = dependencies();
    deps.reserve.mockRejectedValueOnce(new ApiError('network', 0));
    await expect(
      continueProofUpload(state, new AbortController().signal, undefined, deps),
    ).rejects.toThrow();
    await expect(
      continueProofUpload(state, new AbortController().signal, undefined, deps),
    ).rejects.toThrow('Không tự xin thêm phiếu');
    expect(deps.reserve).toHaveBeenCalledTimes(1);
    expect(deps.upload).not.toHaveBeenCalled();
    expect(deps.finalize).not.toHaveBeenCalled();
  });
  it('shows unavailable proof store without pretending successful upload', async () => {
    const state = attempt(),
      deps = dependencies();
    deps.reserve.mockRejectedValueOnce(
      new ApiError('unavailable', 503, 'DONATION_PROOF_UNAVAILABLE'),
    );
    await expect(
      continueProofUpload(state, new AbortController().signal, undefined, deps),
    ).rejects.toMatchObject({ errorCode: 'DONATION_PROOF_UNAVAILABLE' });
    expect(state.stage).toBe('ready');
    expect(deps.upload).not.toHaveBeenCalled();
    expect(deps.finalize).not.toHaveBeenCalled();
  });
  it('never finalizes if account changes while signed PUT is completing', async () => {
    const state = attempt(),
      deps = dependencies();
    deps.upload.mockImplementationOnce(async () => {
      endTokenSession();
    });
    await expect(
      continueProofUpload(state, new AbortController().signal, undefined, deps),
    ).rejects.toThrow('Phiên tài khoản');
    expect(deps.finalize).not.toHaveBeenCalled();
  });
  it('never finalizes after navigation aborts upload', async () => {
    const state = attempt(),
      deps = dependencies(),
      controller = new AbortController();
    deps.upload.mockImplementationOnce(async () => {
      controller.abort();
    });
    await expect(continueProofUpload(state, controller.signal, undefined, deps)).rejects.toThrow(
      'thay đổi',
    );
    expect(deps.finalize).not.toHaveBeenCalled();
  });
  it('omits refundRequestId for review and includes it only for refund transfer', () => {
    expect(
      createProofAttempt({
        donationId: 5,
        kind: 'proof',
        expectedVersion: 0,
        file,
        purpose: 'REVIEW',
      }).body,
    ).toEqual({ expectedVersion: 0, mime: 'image/png', sizeBytes: file.size, purpose: 'REVIEW' });
    expect(
      createProofAttempt({
        donationId: 5,
        kind: 'proof',
        expectedVersion: 0,
        file,
        purpose: 'REFUND_TRANSFER',
        refundRequestId: 7,
      }).body.refundRequestId,
    ).toBe(7);
    expect(() =>
      createProofAttempt({
        donationId: 5,
        kind: 'proof',
        expectedVersion: 0,
        file,
        purpose: 'REFUND_TRANSFER',
      }),
    ).toThrow();
  });
  it.each([
    new Blob([], { type: 'image/png' }),
    new Blob(['a'], { type: 'application/pdf' }),
    new Blob([new Uint8Array(5242881)], { type: 'image/png' }),
  ])('rejects invalid file before requesting a ticket', (bad) => {
    expect(() =>
      createProofAttempt({ donationId: 5, kind: 'receipt', expectedVersion: 0, file: bad }),
    ).toThrow('5 MiB');
  });
});
