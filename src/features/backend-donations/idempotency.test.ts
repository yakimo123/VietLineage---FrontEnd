import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/shared/api/client';
import { beginTokenSession, endTokenSession } from '@/shared/api/token-session';
import { financialCommand, clearReconciledCommand } from './idempotency';
class MemoryStorage {
  data = new Map<string, string>();
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.data.set(key, value);
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
}
let storage: MemoryStorage;
beforeEach(() => {
  storage = new MemoryStorage();
  vi.stubGlobal('sessionStorage', storage);
});
afterEach(() => {
  endTokenSession();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe('financial idempotency safety', () => {
  it('stores only opaque key/hash and clears after confirmed success', async () => {
    const send = vi.fn<(key: string) => Promise<number>>(async () => {
      expect([...storage.data.values()].join('')).not.toContain('private-bank-reference');
      return 9;
    });
    expect(
      await financialCommand(
        'backend:42',
        '/donations/5/reviews',
        { bankReference: 'private-bank-reference', amount: 12345 },
        send,
      ),
    ).toBe(9);
    expect(send.mock.calls[0]![0]).toMatch(/^[a-f0-9-]{36}$/);
    expect(storage.data.size).toBe(0);
  });
  it.each([0, 409, 500, 503])('reuses same key after ambiguous status %i', async (status) => {
    const send = vi
      .fn<(_: string) => Promise<number>>()
      .mockRejectedValueOnce(new ApiError('uncertain', status))
      .mockResolvedValueOnce(8);
    await expect(
      financialCommand('42', 'review:5', { expectedVersion: 1 }, send),
    ).rejects.toThrow();
    await expect(financialCommand('42', 'review:5', { expectedVersion: 1 }, send)).resolves.toBe(8);
    expect(send.mock.calls[0]![0]).toBe(send.mock.calls[1]![0]);
  });
  it.each([400, 403, 404, 415, 422])(
    'does not reuse a rejected command after definitive status %i',
    async (status) => {
      const send = vi
        .fn<(_: string) => Promise<number>>()
        .mockRejectedValueOnce(new ApiError('rejected', status))
        .mockResolvedValueOnce(8);
      await expect(financialCommand('42', 'review:5', { amount: 5 }, send)).rejects.toThrow();
      await financialCommand('42', 'review:5', { amount: 6 }, send);
      expect(send.mock.calls[0]![0]).not.toBe(send.mock.calls[1]![0]);
    },
  );
  it('rejects changed body or URL child while a command is unresolved', async () => {
    const send = vi.fn().mockRejectedValue(new Error('network'));
    await expect(
      financialCommand('42', 'refund:5', { childId: 9, body: { amount: 3 } }, send),
    ).rejects.toThrow();
    await expect(
      financialCommand('42', 'refund:5', { childId: 10, body: { amount: 3 } }, send),
    ).rejects.toThrow('chưa có kết quả');
    expect(send).toHaveBeenCalledTimes(1);
  });
  it('fingerprints reordered JSON keys identically without changing the request', async () => {
    const send = vi
      .fn<(_: string) => Promise<number>>()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce(9);
    await expect(
      financialCommand('42', 'review:5', { b: 2, a: { d: 4, c: 3 } }, send),
    ).rejects.toThrow();
    await financialCommand('42', 'review:5', { a: { c: 3, d: 4 }, b: 2 }, send);
    expect(send.mock.calls[0]![0]).toBe(send.mock.calls[1]![0]);
  });
  it('shares one in-flight submission and blocks clearing or sending a changed body', async () => {
    const done = deferred<number>();
    const send = vi.fn(() => done.promise);
    const first = financialCommand('42', 'review:5', { amount: 3 }, send);
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    const second = financialCommand('42', 'review:5', { amount: 3 }, send);
    await expect(financialCommand('42', 'review:5', { amount: 4 }, send)).rejects.toThrow(
      'đang được xử lý',
    );
    expect(() => clearReconciledCommand('42', 'review:5')).toThrow('đang được xử lý');
    done.resolve(9);
    await expect(first).resolves.toBe(9);
    await expect(second).resolves.toBe(9);
    expect(send).toHaveBeenCalledTimes(1);
  });
  it('coalesces a duplicate even when its digest would finish after the first response', async () => {
    const response = deferred<number>();
    const delayedDigest = deferred<ArrayBuffer>();
    const fingerprint = new Uint8Array(32).buffer;
    const digest = vi
      .spyOn(crypto.subtle, 'digest')
      .mockResolvedValueOnce(fingerprint)
      .mockImplementationOnce(() => delayedDigest.promise);
    const send = vi.fn(() => response.promise);
    const first = financialCommand('42', 'review:5', { amount: 3 }, send);
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    const duplicate = financialCommand('42', 'review:5', { amount: 3 }, send);

    response.resolve(9);
    await expect(first).resolves.toBe(9);
    delayedDigest.resolve(fingerprint);
    await expect(duplicate).resolves.toBe(9);

    expect(send).toHaveBeenCalledTimes(1);
    expect(digest).toHaveBeenCalledTimes(1);
  });
  it('reserves the slot and blocks changed content or reconciliation while digesting', async () => {
    const fingerprint = deferred<ArrayBuffer>();
    const digest = vi.spyOn(crypto.subtle, 'digest').mockReturnValue(fingerprint.promise);
    const send = vi.fn<(_: string) => Promise<number>>().mockResolvedValue(9);
    const first = financialCommand('42', 'review:5', { amount: 3, version: 1 }, send);
    const duplicate = financialCommand('42', 'review:5', { version: 1, amount: 3 }, send);

    expect(() => clearReconciledCommand('42', 'review:5')).toThrow('đang được xử lý');
    await expect(
      financialCommand('42', 'review:5', { amount: 4, version: 1 }, send),
    ).rejects.toThrow('đang được xử lý');
    expect(send).not.toHaveBeenCalled();
    expect(storage.data.size).toBe(0);

    fingerprint.resolve(new Uint8Array(32).buffer);
    await expect(Promise.all([first, duplicate])).resolves.toEqual([9, 9]);
    expect(digest).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(1);
  });
  it('does not share a fingerprint-pending command across session epochs', async () => {
    const fingerprint = deferred<ArrayBuffer>();
    const digest = vi
      .spyOn(crypto.subtle, 'digest')
      .mockReturnValueOnce(fingerprint.promise)
      .mockResolvedValue(new Uint8Array(32).buffer);
    const send = vi.fn<(_: string) => Promise<number>>().mockResolvedValue(9);
    const oldCommand = financialCommand('42', 'review:5', { amount: 3 }, send);
    await vi.waitFor(() => expect(digest).toHaveBeenCalledTimes(1));
    beginTokenSession({
      accessToken: 'test-only',
      refreshToken: 'test-only-refresh',
      expiresIn: 60,
      tokenType: 'Bearer',
    });

    await expect(financialCommand('42', 'review:5', { amount: 3 }, send)).rejects.toThrow(
      'Phiên tài khoản',
    );
    await expect(financialCommand('43', 'review:5', { amount: 3 }, send)).resolves.toBe(9);
    fingerprint.resolve(new Uint8Array(32).buffer);
    await expect(oldCommand).rejects.toThrow('Phiên tài khoản');
    expect(send).toHaveBeenCalledTimes(1);
    expect(storage.data.size).toBe(0);
    expect(() => clearReconciledCommand('42', 'review:5')).not.toThrow();
  });
  it('releases a fingerprint-failed slot without sending or poisoning later commands', async () => {
    const digest = vi
      .spyOn(crypto.subtle, 'digest')
      .mockRejectedValueOnce(new Error('digest unavailable'))
      .mockResolvedValue(new Uint8Array(32).buffer);
    const send = vi.fn<(_: string) => Promise<number>>().mockResolvedValue(9);
    const first = financialCommand('42', 'review:5', { amount: 3 }, send);
    const duplicate = financialCommand('42', 'review:5', { amount: 3 }, send);
    const results = await Promise.allSettled([first, duplicate]);

    expect(results).toEqual([
      { status: 'rejected', reason: new Error('digest unavailable') },
      { status: 'rejected', reason: new Error('digest unavailable') },
    ]);
    expect(send).not.toHaveBeenCalled();
    expect(storage.data.size).toBe(0);
    expect(() => clearReconciledCommand('42', 'review:5')).not.toThrow();
    await expect(financialCommand('42', 'review:5', { amount: 4 }, send)).resolves.toBe(9);
    expect(send).toHaveBeenCalledTimes(1);
    expect(digest).toHaveBeenCalledTimes(2);
  });
  it('rechecks the session immediately before sending and retains its opaque key', async () => {
    vi.spyOn(storage, 'setItem').mockImplementationOnce((key, value) => {
      storage.data.set(key, value);
      endTokenSession();
    });
    const send = vi.fn();

    await expect(financialCommand('42', 'review:5', { amount: 3 }, send)).rejects.toThrow(
      'Phiên tài khoản',
    );
    expect(send).not.toHaveBeenCalled();
    expect(storage.data.size).toBe(1);
    expect([...storage.data.values()][0]).not.toContain('amount');
  });
  it('isolates account and resource keys', async () => {
    const send = vi.fn<(_: string) => Promise<number>>().mockRejectedValue(new Error('network'));
    for (const [identity, path] of [
      ['42', 'review:5'],
      ['43', 'review:5'],
      ['42', 'review:6'],
    ])
      await expect(financialCommand(identity!, path!, { amount: 3 }, send)).rejects.toThrow();
    expect(new Set(send.mock.calls.map(([key]) => key)).size).toBe(3);
  });
  it('refuses corrupt/unavailable session storage before a financial write', async () => {
    const send = vi.fn();
    storage.data.set('vietlineage:financial-pending:v1:42:review%3A5', '{bad-json');
    await expect(financialCommand('42', 'review:5', {}, send)).rejects.toThrow();
    expect(send).not.toHaveBeenCalled();
    storage.data.clear();
    vi.spyOn(storage, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    await expect(financialCommand('42', 'review:5', {}, send)).rejects.toThrow();
    expect(send).not.toHaveBeenCalled();
  });
  it('does not turn confirmed success into failure if storage removal fails', async () => {
    vi.spyOn(storage, 'removeItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    await expect(financialCommand('42', 'review:5', {}, async () => 9)).resolves.toBe(9);
    expect(storage.data.size).toBe(1);
  });
  it('rejects late result after session/account changes and keeps unresolved key', async () => {
    const done = deferred<number>();
    const send = vi.fn(() => done.promise);
    const pending = financialCommand('42', 'review:5', {}, send);
    await vi.waitFor(() => expect(send).toHaveBeenCalled());
    beginTokenSession({
      accessToken: 'test-only',
      refreshToken: 'test-only-refresh',
      expiresIn: 60,
      tokenType: 'Bearer',
    });
    done.resolve(8);
    await expect(pending).rejects.toThrow('Phiên tài khoản');
    expect(storage.data.size).toBe(1);
  });
  it('retains the opaque key when a previous session receives a late rejection', async () => {
    const response = deferred<number>();
    const send = vi.fn(() =>
      response.promise.then(() => {
        throw new ApiError('rejected', 403);
      }),
    );
    const pending = financialCommand('42', 'review:5', { amount: 3 }, send);
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    endTokenSession();
    response.resolve(0);

    await expect(pending).rejects.toThrow('rejected');
    expect(storage.data.size).toBe(1);
  });
  it('allows new command only after explicit reconciliation clears its opaque key', async () => {
    const send = vi
      .fn<(_: string) => Promise<number>>()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce(9);
    await expect(financialCommand('42', 'review:5', { amount: 1 }, send)).rejects.toThrow();
    clearReconciledCommand('42', 'review:5');
    await financialCommand('42', 'review:5', { amount: 2 }, send);
    expect(send.mock.calls[0]![0]).not.toBe(send.mock.calls[1]![0]);
  });
});
