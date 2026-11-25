import { beforeEach, describe, expect, it, vi } from 'vitest';
const tokenSessionEpoch = vi.hoisted(() => vi.fn(() => 5));
vi.mock('@/shared/api/token-session', () => ({ tokenSessionEpoch }));
import { ApiError } from '@/shared/api/client';
import { readyProof, startProof } from './cash-proof';
import type { Proof, ProofUpload } from './model';

const later = '2099-01-01T00:00:00Z';
const ticket = (id: number, expiresAt = later): ProofUpload => ({
  proof: {
    id,
    version: 0,
    planId: 501,
    purpose: 'CASH_RECEIPT',
    cashContributionId: 801,
    mime: 'image/png',
    sizeBytes: 4,
    state: 'PENDING',
    expiresAt,
  },
  upload: {
    url: `http://127.0.0.1:19000/private/${id}?X-Amz-Signature=fixture`,
    httpMethod: 'PUT',
    expiresAt,
    requiredHeaders: { 'content-type': 'image/png' },
  },
});
const ready = (id: number): Proof => ({ ...ticket(id).proof, state: 'READY' });
const file = new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' });
const attempt = () =>
  startProof({
    clanId: 3,
    eventId: 88,
    cashId: 801,
    cashVersion: 2,
    purpose: 'CASH_RECEIPT',
    file,
  });
let steps: {
  reserve: ReturnType<typeof vi.fn>;
  upload: ReturnType<typeof vi.fn>;
  finalize: ReturnType<typeof vi.fn>;
};
const using = () => steps as never;

beforeEach(() => {
  tokenSessionEpoch.mockReset().mockReturnValue(5);
  let next = 900;
  steps = {
    reserve: vi.fn(async () => ticket(++next)),
    upload: vi.fn(async () => undefined),
    finalize: vi.fn(async (_clan: number, _event: number, id: number) => ready(id)),
  };
});

describe('evidence for one receipt', () => {
  it('reserves for the receipt and its version, uploads, then finalizes with that version', async () => {
    const proof = await readyProof(attempt(), using());
    expect(steps.reserve).toHaveBeenCalledWith(3, 88, {
      expectedVersion: 2,
      purpose: 'CASH_RECEIPT',
      cashContributionId: 801,
      mime: 'image/png',
      sizeBytes: 4,
    });
    expect(steps.upload).toHaveBeenCalledWith(ticket(901).upload, file);
    expect(steps.finalize).toHaveBeenCalledWith(3, 88, 901, 2);
    expect(proof).toMatchObject({ id: 901, state: 'READY' });
  });
  it('names an expense by its own id and version, never a receipt', async () => {
    await readyProof(
      startProof({
        clanId: 3,
        eventId: 88,
        expenseId: 701,
        expenseVersion: 4,
        purpose: 'EXPENSE_RETURN',
        file,
      }),
      using(),
    );
    expect(steps.reserve).toHaveBeenCalledWith(3, 88, {
      expectedVersion: 4,
      purpose: 'EXPENSE_RETURN',
      expenseId: 701,
      mime: 'image/png',
      sizeBytes: 4,
    });
    expect(steps.finalize).toHaveBeenCalledWith(3, 88, 901, 4);
  });
  it('refuses a file the server would not keep, before anything is sent', () => {
    expect(() =>
      startProof({
        clanId: 3,
        eventId: 88,
        cashId: 801,
        cashVersion: 2,
        purpose: 'CASH_RECEIPT',
        file: new Blob(['x'], { type: 'text/html' }),
      }),
    ).toThrow('Chỉ nhận ảnh JPEG, PNG, WebP hoặc tệp PDF.');
  });
  it('reuses a ready proof for the next press, and drops the signed link', async () => {
    const one = attempt();
    await readyProof(one, using());
    await readyProof(one, using());
    expect(steps.reserve).toHaveBeenCalledTimes(1);
    expect(steps.finalize).toHaveBeenCalledTimes(1);
    expect(one.ticket).toBeUndefined();
  });
  it('uploads again to the same ticket after the storage failed, without a new reserve', async () => {
    const one = attempt();
    steps.upload.mockRejectedValueOnce(new Error('Chưa tải được tệp lên kho lưu trữ.'));
    await expect(readyProof(one, using())).rejects.toThrow('Chưa tải được tệp lên kho lưu trữ.');
    await readyProof(one, using());
    expect(steps.reserve).toHaveBeenCalledTimes(1);
    expect(steps.upload).toHaveBeenCalledTimes(2);
  });
  it('finalizes again after a lost answer, without uploading twice', async () => {
    const one = attempt();
    steps.finalize.mockRejectedValueOnce(new ApiError('offline', 0));
    await expect(readyProof(one, using())).rejects.toMatchObject({ status: 0 });
    await readyProof(one, using());
    expect(steps.reserve).toHaveBeenCalledTimes(1);
    expect(steps.upload).toHaveBeenCalledTimes(1);
    expect(steps.finalize).toHaveBeenCalledTimes(2);
  });
  it.each([
    ['the store is not ready', new ApiError('down', 503, 'EVENT_FINANCE_STORAGE_UNAVAILABLE')],
    ['the ticket failed', new ApiError('failed', 409, 'EVENT_FINANCE_STATE_CONFLICT')],
  ])('starts with a new ticket once finalize is refused because %s', async (_, refusal) => {
    const one = attempt();
    steps.finalize.mockRejectedValueOnce(refusal);
    await expect(readyProof(one, using())).rejects.toBe(refusal);
    expect(one.ticket).toBeUndefined();
    await readyProof(one, using());
    expect(steps.reserve).toHaveBeenCalledTimes(2);
    expect(steps.finalize).toHaveBeenLastCalledWith(3, 88, 902, 2);
  });
  it('never reserves on its own: a refused reserve leaves nothing to resume', async () => {
    const one = attempt();
    const refusal = new ApiError('down', 503, 'EVENT_FINANCE_STORAGE_UNAVAILABLE');
    steps.reserve.mockRejectedValueOnce(refusal);
    await expect(readyProof(one, using())).rejects.toBe(refusal);
    expect(steps.reserve).toHaveBeenCalledTimes(1);
    expect(steps.upload).not.toHaveBeenCalled();
    expect(one.ticket).toBeUndefined();
  });
  it('takes a new ticket when the reserved one has expired', async () => {
    const one = attempt();
    steps.reserve.mockResolvedValueOnce(ticket(950, '2020-01-01T00:00:00Z'));
    steps.upload.mockRejectedValueOnce(new Error('Đường dẫn tệp đã hết hạn.'));
    await expect(readyProof(one, using())).rejects.toThrow();
    await readyProof(one, using());
    expect(steps.reserve).toHaveBeenCalledTimes(2);
    expect(steps.upload).toHaveBeenLastCalledWith(ticket(901).upload, file);
  });
  it('joins a second press while the first is running', async () => {
    const one = attempt();
    let finish!: (value: Proof) => void;
    steps.finalize.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    const first = readyProof(one, using());
    const second = readyProof(one, using());
    await vi.waitFor(() => expect(steps.finalize).toHaveBeenCalled());
    finish(ready(901));
    await expect(Promise.all([first, second])).resolves.toEqual([ready(901), ready(901)]);
    expect(steps.reserve).toHaveBeenCalledTimes(1);
  });
  it('stops when the signed-in account changed', async () => {
    const one = attempt();
    tokenSessionEpoch.mockReturnValue(6);
    await expect(readyProof(one, using())).rejects.toMatchObject({ status: 401 });
    expect(steps.reserve).not.toHaveBeenCalled();
  });
  it('does not take a proof the store has not made ready', async () => {
    const one = attempt();
    steps.finalize.mockResolvedValueOnce({ ...ready(901), state: 'VERIFYING' });
    await expect(readyProof(one, using())).rejects.toThrow(/chưa xác nhận tệp minh chứng/);
    expect(one.proof).toBeUndefined();
  });
});
