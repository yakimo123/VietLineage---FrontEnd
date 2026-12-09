import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/shared/api/client';
import { codeFrom, codeState, type AccessCode } from './model';

const { codes, revoke } = vi.hoisted(() => ({ codes: vi.fn(), revoke: vi.fn() }));
vi.mock('./repository', () => ({ backendWebsiteRepository: { codes, revokeCode: revoke } }));
const { codesEndedAt, rememberCodesEnded } = await import('./code-reset');
const { codesRefreshMs, sharingFromRefusal } = await import('./queries');
const { revokeCode } = await import('./revoke-code');

const CODE = 'Ab3_dE-fGh1JkLmNoPqRsTuVwXyZ0123456789abcd'.padEnd(43, 'x').slice(0, 43);
const code = (patch: Partial<AccessCode> = {}): AccessCode => ({
  id: 7,
  version: 0,
  trustedIssuance: true,
  isActive: true,
  maxUses: 20,
  usedCount: 3,
  issuedAt: '2026-10-23T03:00:00.000000Z',
  expiresAt: '2026-10-30T03:00:00.000000Z',
  ...patch,
});
const now = Date.parse('2026-10-23T05:00:00Z');

describe('guest access codes', () => {
  it('picks the code out of a pasted invitation', () => {
    expect(CODE).toHaveLength(43);
    expect(codeFrom(`  ${CODE} `)).toBe(CODE);
    expect(
      codeFrom(
        `Mời bạn xem trang dòng họ “Họ Lê”: https://vl.test/families/ho-le\nMã truy cập: ${CODE}\nMã dùng được 20 lần.`,
      ),
    ).toBe(CODE);
    // A one-line field drops the line breaks, so the code runs into the next word.
    expect(codeFrom(`Mã truy cập: ${CODE}Mã dùng được 20 lần.`)).toBe(CODE);
    expect(codeFrom(`mã truy cập:${CODE}`)).toBe(CODE);
    // Something that is not a code is left for the form to explain.
    expect(codeFrom(' abc ')).toBe('abc');
    expect(codeFrom(`${CODE}x`)).toBe(`${CODE}x`);
  });

  it('describes each code by what a guest can still do with it', () => {
    expect(codeState(code(), now)).toBe('active');
    expect(codeState(code({ isActive: false }), now)).toBe('revoked');
    expect(codeState(code({ expiresAt: '2026-10-23T04:59:59Z' }), now)).toBe('expired');
    expect(codeState(code({ usedCount: 20 }), now)).toBe('used');
    // Issued before the page was last taken down: the server no longer accepts it.
    expect(codeState(code(), now, '2026-10-23T03:00:00.000000Z')).toBe('ended');
    expect(codeState(code(), now, '2026-10-23T02:59:59Z')).toBe('active');
    expect(codeState(code({ isActive: false }), now, '2026-10-23T04:00:00Z')).toBe('revoked');
  });

  it('are read again every few seconds only while a guest can still use one', () => {
    expect(codesRefreshMs([code({ id: 8, isActive: false }), code()], null, now)).toBe(5_000);
    expect(
      codesRefreshMs([code({ isActive: false }), code({ id: 8, usedCount: 20 })], null, now),
    ).toBe(30_000);
    expect(codesRefreshMs([], null, now)).toBe(30_000);
    // Codes the server ended when the page was taken down cannot be used either.
    expect(codesRefreshMs([code()], '2026-10-23T03:00:00.000000Z', now)).toBe(30_000);
  });
});

/** The browser's own storage, as far as this helper uses it. */
function storage(blocked = false) {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => {
      if (blocked) throw new Error('blocked');
      return items.get(key) ?? null;
    },
    setItem: (key: string, value: string) => {
      if (blocked) throw new Error('blocked');
      items.set(key, value);
    },
  };
}

describe('whether sharing is switched on', () => {
  it('reads it from how the guest address refuses a visitor without a code', () => {
    const refusal = (status: number, errorCode?: string) =>
      new ApiError('refused', status, errorCode);
    expect(sharingFromRefusal(refusal(503, 'WEBSITE_SHARING_UNAVAILABLE'))).toBe(false);
    for (const status of [401, 403, 404, 429])
      expect(sharingFromRefusal(refusal(status))).toBe(true);
    // Offline, an outage or a server fault says nothing about sharing. The server always names
    // switched-off sharing; a 503 without that code is the server being down (round 7, P1-10).
    expect(() => sharingFromRefusal(refusal(0))).toThrow('refused');
    expect(() => sharingFromRefusal(refusal(503))).toThrow('refused');
    expect(() => sharingFromRefusal(refusal(503, 'SERVICE_UNAVAILABLE'))).toThrow('refused');
    expect(() => sharingFromRefusal(refusal(500, 'WEBSITE_INTERNAL_ERROR'))).toThrow('refused');
  });
});

describe('codes ended by taking the page down', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', storage());
    codes.mockReset();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('remembers when the newest earlier code was issued, and never moves back', async () => {
    expect(codesEndedAt('42', 3)).toBeNull();
    codes.mockResolvedValueOnce({ content: [code({ issuedAt: '2026-10-23T04:00:00Z' })] });
    await rememberCodesEnded('42', 3);
    expect(codes).toHaveBeenCalledWith(3, 0);
    expect(codesEndedAt('42', 3)).toBe('2026-10-23T04:00:00Z');
    codes.mockResolvedValueOnce({ content: [code({ issuedAt: '2026-10-23T03:00:00Z' })] });
    await rememberCodesEnded('42', 3);
    expect(codesEndedAt('42', 3)).toBe('2026-10-23T04:00:00Z');
    // Another account or clan is not affected.
    expect(codesEndedAt('43', 3)).toBeNull();
    expect(codesEndedAt('42', 4)).toBeNull();
  });

  it('keeps nothing when there was no code, and never throws', async () => {
    // What this visit remembers stays per account and clan; another clan starts clean.
    codes.mockResolvedValueOnce({ content: [] });
    await rememberCodesEnded('42', 5);
    codes.mockRejectedValueOnce(new Error('offline'));
    await expect(rememberCodesEnded('42', 5)).resolves.toBeUndefined();
    expect(codesEndedAt('42', 5)).toBeNull();
  });

  it('still works for this visit when the browser keeps no storage', async () => {
    vi.stubGlobal('localStorage', storage(true));
    codes.mockResolvedValueOnce({ content: [code({ issuedAt: '2026-10-23T04:30:00Z' })] });
    await rememberCodesEnded('42', 9);
    expect(codesEndedAt('42', 9)).toBe('2026-10-23T04:30:00Z');
  });
});

describe('revoking a code the owner sees', () => {
  const page = (content: AccessCode[], last = true) => ({ content, last });
  beforeEach(() => {
    codes.mockReset();
    revoke.mockReset();
  });

  it('revokes at once when nothing changed', async () => {
    revoke.mockResolvedValueOnce(code({ isActive: false, version: 1 }));
    await expect(revokeCode(3, { id: 7, version: 0 })).resolves.toMatchObject({ isActive: false });
    expect(revoke).toHaveBeenCalledExactlyOnceWith(3, 7, 0);
    expect(codes).not.toHaveBeenCalled();
  });

  it('revokes the code as it now stands after a guest used it', async () => {
    revoke.mockRejectedValueOnce(new ApiError('changed', 409, 'WEBSITE_VERSION_CONFLICT'));
    codes
      .mockResolvedValueOnce(page([code({ id: 9 })], false))
      .mockResolvedValueOnce(page([code({ id: 7, version: 2, usedCount: 4 })]));
    revoke.mockResolvedValueOnce(code({ isActive: false, version: 3, usedCount: 4 }));
    await expect(revokeCode(3, { id: 7, version: 0 })).resolves.toMatchObject({ version: 3 });
    expect(codes.mock.calls).toEqual([
      [3, 0],
      [3, 1],
    ]);
    expect(revoke).toHaveBeenLastCalledWith(3, 7, 2);
  });

  it('leaves a code that is already revoked as it is', async () => {
    revoke.mockRejectedValueOnce(new ApiError('state', 409, 'WEBSITE_STATE_CONFLICT'));
    codes.mockResolvedValueOnce(page([code({ isActive: false, version: 1 })]));
    await expect(revokeCode(3, { id: 7, version: 0 })).resolves.toMatchObject({ isActive: false });
    expect(revoke).toHaveBeenCalledTimes(1);
  });

  it('reports other refusals, and a code that is no longer listed', async () => {
    const denied = new ApiError('denied', 403, 'ACCESS_DENIED');
    revoke.mockRejectedValueOnce(denied);
    await expect(revokeCode(3, { id: 7, version: 0 })).rejects.toBe(denied);
    const conflict = new ApiError('changed', 409, 'WEBSITE_VERSION_CONFLICT');
    revoke.mockRejectedValueOnce(conflict);
    codes.mockResolvedValueOnce(page([code({ id: 9 })]));
    await expect(revokeCode(3, { id: 7, version: 0 })).rejects.toBe(conflict);
  });
});
