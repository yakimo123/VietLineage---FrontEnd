import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  apiDataRequest,
  apiRequest,
  apiVoidRequest,
  ApiError,
  isServiceOutage,
  isUnavailableFeature,
} from './client';
import {
  beginTokenSession,
  endTokenSession,
  readTokenSession,
  type TokenPair,
} from './token-session';

const base = 'https://api.example.test/api/v1';
const pair = (label: string): TokenPair => ({
  accessToken: `${label}-access`,
  refreshToken: `${label}-refresh`,
  tokenType: 'Bearer',
  expiresIn: 60,
});
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });
const wrapped = (data: unknown, status = 200) => json({ status, message: 'Success', data }, status);
const bearer = (init?: RequestInit) => new Headers(init?.headers).get('Authorization');
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
async function until(predicate: () => boolean) {
  for (let index = 0; index < 100 && !predicate(); index++) await Promise.resolve();
  expect(predicate()).toBe(true);
}
beforeEach(() => {
  endTokenSession();
  vi.stubEnv('VITE_API_BASE_URL', base);
});
afterEach(() => {
  endTokenSession();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('shared API transport and Spring response contract', () => {
  it('rejects missing base URL without fetching', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('VITE_API_BASE_URL', '');
    await expect(apiRequest('/members', z.unknown())).rejects.toThrow('Chưa cấu hình');
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it.each(['//other.test/path', 'https://other.test/path', '/a\\b', '/a#secret', '/a\r\nb'])(
    'rejects unsafe path %j before sending credentials',
    async (path) => {
      const fetchMock = vi.fn();
      vi.stubGlobal('fetch', fetchMock);
      beginTokenSession(pair('a'));
      await expect(apiRequest(path, z.unknown())).rejects.toThrow('Đường dẫn API');
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );
  it.each([
    'ftp://example.test',
    'https://user:pass@example.test',
    'https://example.test?token=secret',
    'https://example.test/#fragment',
  ])('rejects unsafe base %j', async (url) => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('VITE_API_BASE_URL', url);
    await expect(apiRequest('/members', z.unknown())).rejects.toThrow('Địa chỉ API');
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('retains anonymous raw-response compatibility and omits cookie credentials', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(json({ id: 'an' }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(apiRequest('/members/an', z.object({ id: z.string() }))).resolves.toEqual({
      id: 'an',
    });
    expect(fetchMock.mock.calls[0]![1]).toMatchObject({ credentials: 'omit', redirect: 'error' });
    expect(bearer(fetchMock.mock.calls[0]![1])).toBeNull();
  });
  it('requires a server session for data requests before invoking fetch', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(apiDataRequest('/users/me', z.unknown())).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('unwraps ApiResponse and overwrites injected Authorization with the current Bearer token', async () => {
    beginTokenSession(pair('a'));
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(wrapped({ id: 23 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(
      apiDataRequest('/users/me', z.object({ id: z.number() }), {
        headers: { Authorization: 'Bearer injected' },
      }),
    ).resolves.toEqual({ id: 23 });
    expect(fetchMock.mock.calls[0]![0]).toBe(`${base}/users/me`);
    expect(bearer(fetchMock.mock.calls[0]![1])).toBe('Bearer a-access');
    expect(fetchMock.mock.calls[0]![1]?.credentials).toBe('omit');
  });
  it('auth:none strips existing and caller-supplied credentials', async () => {
    beginTokenSession(pair('a'));
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(wrapped({ accepted: true }));
    vi.stubGlobal('fetch', fetchMock);
    await apiDataRequest('/auth/login', z.object({ accepted: z.boolean() }), {
      auth: 'none',
      method: 'POST',
      body: '{}',
      headers: { Authorization: 'Bearer injected' },
    });
    expect(bearer(fetchMock.mock.calls[0]![1])).toBeNull();
    expect(new Headers(fetchMock.mock.calls[0]![1]?.headers).get('Content-Type')).toBe(
      'application/json',
    );
  });
  it('rejects invalid envelopes and inner payloads instead of trusting HTTP200', async () => {
    beginTokenSession(pair('a'));
    vi.stubGlobal(
      'fetch',
      vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(json({ id: 23 }))
        .mockResolvedValueOnce(wrapped({ id: 'not-a-number' })),
    );
    const schema = z.object({ id: z.number() });
    await expect(apiDataRequest('/users/me', schema)).rejects.toThrow('chưa đầy đủ');
    await expect(apiDataRequest('/users/me', schema)).rejects.toThrow('chưa đầy đủ');
  });
  it('rejects an error status inside an HTTP200 envelope', async () => {
    beginTokenSession(pair('a'));
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue(json({ status: 503, data: {} })),
    );
    await expect(apiDataRequest('/service', z.object({}))).rejects.toMatchObject({ status: 503 });
  });
  it('rejects non-JSON success and maps non-JSON failure by HTTP status', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(new Response('<html>not API</html>', { status: 200 }))
        .mockResolvedValueOnce(new Response('<html>unavailable</html>', { status: 503 })),
    );
    await expect(apiRequest('/data', z.unknown())).rejects.toThrow('chưa nhận được dữ liệu');
    await expect(apiRequest('/data', z.unknown())).rejects.toMatchObject({ status: 503 });
  });
  it('preserves errorCode but does not echo arbitrary server PII messages', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn<typeof fetch>()
        .mockResolvedValue(
          json(
            { errorCode: 'WEBSITE_SHARING_UNAVAILABLE', message: 'private-email@example.test' },
            503,
          ),
        ),
    );
    const error = await apiRequest('/website', z.unknown()).catch((value: unknown) => value);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 503, errorCode: 'WEBSITE_SHARING_UNAVAILABLE' });
    expect((error as Error).message).not.toContain('private-email');
  });
  describe('a 503 is a server outage, not an unfinished feature (round 7, P1-10)', () => {
    const outage =
      'Máy chủ đang tạm gián đoạn nên chưa có dữ liệu nào được lưu. Vui lòng thử lại sau ít phút.';
    const failing = (response: Response) => {
      vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(response));
      return apiRequest('/clans/3/events/1/cash-receipts', z.unknown()).catch(
        (value: unknown) => value,
      );
    };
    it.each([
      ['the generic code', () => json({ errorCode: 'SERVICE_UNAVAILABLE', message: 'x' }, 503)],
      [
        'no code',
        () => json({ status: 503, message: 'Email service temporarily unavailable' }, 503),
      ],
      ['a page that is not JSON', () => new Response('<html>down</html>', { status: 503 })],
    ])('%s: nothing was saved, try again soon', async (_, response) => {
      const error = await failing(response());
      expect(isServiceOutage(error)).toBe(true);
      expect(isUnavailableFeature(error)).toBe(false);
      expect((error as Error).message).toBe(outage);
    });
    it('a feature the team keeps closed is still a closed feature, not an outage', async () => {
      const error = await failing(json({ errorCode: 'DONATION_PROOF_UNAVAILABLE' }, 503));
      expect(isUnavailableFeature(error)).toBe(true);
      expect(isServiceOutage(error)).toBe(false);
    });
    it('a 503 with its own code keeps its own wording', async () => {
      const error = await failing(json({ errorCode: 'EVENT_FINANCE_STORAGE_UNAVAILABLE' }, 503));
      expect(isServiceOutage(error)).toBe(false);
      expect(isUnavailableFeature(error)).toBe(false);
    });
  });

  it('explains why an archived member cannot be restored', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json({ errorCode: 'MEMBER_MERGED', message: 'private data' }, 409))
      .mockResolvedValueOnce(json({ errorCode: 'PRIVACY_REMOVAL_CANNOT_RESTORE' }, 409));
    vi.stubGlobal('fetch', fetchMock);
    await expect(apiRequest('/restore', z.unknown())).rejects.toThrow('hợp nhất');
    await expect(apiRequest('/restore', z.unknown())).rejects.toThrow('loại định danh');
  });
  it.each([
    () => new Response(null, { status: 204 }),
    () => json({ status: 200, message: 'Success' }),
    () => wrapped(null),
  ])('accepts real204 and omitted/null-data Spring void envelopes', async (response) => {
    beginTokenSession(pair('a'));
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(response()));
    await expect(
      apiVoidRequest('/notifications/23/read', { method: 'POST' }),
    ).resolves.toBeUndefined();
  });
  it('rejects nonempty payloads for a void operation', async () => {
    beginTokenSession(pair('a'));
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(wrapped({ ignored: true })));
    await expect(apiVoidRequest('/notifications/23/read')).rejects.toThrow('chưa đầy đủ');
  });
});

describe('refresh rotation, epoch isolation and cancellation', () => {
  it('single-flights concurrent401 refreshes and retries with rotated credentials', async () => {
    beginTokenSession(pair('a'));
    const response = deferred<Response>();
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (url, init) => {
      if (String(url).endsWith('/auth/refresh')) return response.promise;
      return bearer(init) === 'Bearer a-access' ? json({}, 401) : wrapped({ id: 23 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const first = apiDataRequest('/first', z.object({ id: z.number() }));
    const second = apiDataRequest('/second', z.object({ id: z.number() }));
    await until(() => fetchMock.mock.calls.some(([url]) => String(url).endsWith('/auth/refresh')));
    response.resolve(wrapped(pair('a-rotated')));
    await expect(Promise.all([first, second])).resolves.toEqual([{ id: 23 }, { id: 23 }]);
    const refreshCalls = fetchMock.mock.calls.filter(([url]) =>
      String(url).endsWith('/auth/refresh'),
    );
    expect(refreshCalls).toHaveLength(1);
    expect(JSON.parse(String(refreshCalls[0]![1]?.body))).toEqual({ refreshToken: 'a-refresh' });
    expect(bearer(refreshCalls[0]![1])).toBeNull();
    expect(readTokenSession()?.refreshToken).toBe('a-rotated-refresh');
    expect(
      fetchMock.mock.calls.filter(([, init]) => bearer(init) === 'Bearer a-rotated-access'),
    ).toHaveLength(2);
  });
  it('never retries an old mutation using another account after refresh completes', async () => {
    beginTokenSession(pair('a'));
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementation(async (url) =>
        String(url).endsWith('/auth/refresh') ? wrapped(pair('a-rotated')) : json({}, 401),
      );
    vi.stubGlobal('fetch', fetchMock);
    const result = apiDataRequest('/sensitive-mutation', z.unknown(), {
      method: 'POST',
      body: '{}',
    }).catch((error: unknown) => error);
    await until(() => readTokenSession()?.accessToken === 'a-rotated-access');
    beginTokenSession(pair('b'));
    expect(await result).toMatchObject({ status: 401 });
    expect(
      fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/sensitive-mutation')),
    ).toHaveLength(1);
    expect(fetchMock.mock.calls.some(([, init]) => bearer(init) === 'Bearer b-access')).toBe(false);
    expect(readTokenSession()?.accessToken).toBe('b-access');
  });
  it('late401 cannot refresh or clear a newer account', async () => {
    beginTokenSession(pair('a'));
    const response = deferred<Response>();
    const fetchMock = vi.fn<typeof fetch>().mockReturnValue(response.promise);
    vi.stubGlobal('fetch', fetchMock);
    const result = apiDataRequest('/old', z.unknown()).catch((error: unknown) => error);
    beginTokenSession(pair('b'));
    response.resolve(json({}, 401));
    expect(await result).toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(readTokenSession()?.accessToken).toBe('b-access');
  });
  it.each([200, 401])(
    'late refresh HTTP%s cannot rotate or clear a newer account',
    async (status) => {
      beginTokenSession(pair('a'));
      const response = deferred<Response>();
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockImplementation(async (url) =>
          String(url).endsWith('/auth/refresh') ? response.promise : json({}, 401),
        );
      vi.stubGlobal('fetch', fetchMock);
      const result = apiDataRequest('/old', z.unknown()).catch((error: unknown) => error);
      await until(() => fetchMock.mock.calls.length === 2);
      beginTokenSession(pair('b'));
      response.resolve(status === 200 ? wrapped(pair('a-rotated')) : json({}, status));
      expect(await result).toMatchObject({ status: 401 });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(readTokenSession()?.accessToken).toBe('b-access');
    },
  );
  it('ends the old session after a second401 instead of refreshing indefinitely', async () => {
    beginTokenSession(pair('a'));
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementation(async (url) =>
        String(url).endsWith('/auth/refresh') ? wrapped(pair('a-rotated')) : json({}, 401),
      );
    vi.stubGlobal('fetch', fetchMock);
    await expect(apiDataRequest('/users/me', z.unknown())).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(readTokenSession()).toBeNull();
  });
  it('does not return successful private data after logout', async () => {
    beginTokenSession(pair('a'));
    const response = deferred<Response>();
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockReturnValue(response.promise));
    const result = apiDataRequest('/users/me', z.object({ email: z.string() })).catch(
      (error: unknown) => error,
    );
    endTokenSession();
    response.resolve(wrapped({ email: 'account-a@example.test' }));
    expect(await result).toMatchObject({ status: 401 });
    expect(readTokenSession()).toBeNull();
  });
  it('preserves explicit aborts while composing the caller signal and deadline', async () => {
    const external = new AbortController(),
      timeout = new AbortController();
    const deadline = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(timeout.signal);
    let signal: AbortSignal | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockImplementation(
        (_url, init) =>
          new Promise((_resolve, reject) => {
            signal = init?.signal ?? undefined;
            signal?.addEventListener('abort', () => reject(signal?.reason), { once: true });
          }),
      ),
    );
    const result = apiRequest('/slow', z.unknown(), {
      signal: external.signal,
      auth: 'none',
    }).catch((error: unknown) => error);
    const abort = new DOMException('cancelled by caller', 'AbortError');
    external.abort(abort);
    expect(await result).toBe(abort);
    expect(signal).not.toBe(external.signal);
    expect(signal?.aborted).toBe(true);
    expect(deadline).toHaveBeenCalledWith(15_000);
  });
  it('times out even when a query passes its own non-aborted signal', async () => {
    const external = new AbortController(),
      timeout = new AbortController();
    vi.spyOn(AbortSignal, 'timeout').mockReturnValue(timeout.signal);
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockImplementation(
        (_url, init) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), {
              once: true,
            });
          }),
      ),
    );
    const result = apiRequest('/slow', z.unknown(), {
      signal: external.signal,
      auth: 'none',
    }).catch((error: unknown) => error);
    timeout.abort(new DOMException('fixture deadline', 'TimeoutError'));
    expect(await result).toMatchObject({ status: 0 });
    expect(external.signal.aborted).toBe(false);
  });
});
