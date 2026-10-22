import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { downloadSignedFile, uploadSignedFile } from './signed-transfer';
const ticket = {
  url: 'https://storage.example.test/object?signature=test-only',
  httpMethod: 'PUT',
  expiresAt: '2099-01-01T00:00:00Z',
  requiredHeaders: { 'Content-Type': 'image/png' },
};
beforeEach(() => {
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.test/api/v1');
  vi.stubEnv('VITE_STORAGE_ALLOWED_ORIGINS', 'https://storage.example.test');
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
describe('signed storage transfer contract', () => {
  it('uses only storage ticket headers and never browser cookies/app authorization', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const blob = new Blob(['file'], { type: 'image/png' });
    await uploadSignedFile(ticket, blob);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(ticket.url);
    const headers = new Headers(init?.headers);
    expect(headers.get('Authorization')).toBeNull();
    expect(headers.get('Content-Type')).toBe('image/png');
    expect(init).toMatchObject({
      method: 'PUT',
      body: blob,
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
    });
  });
  it.each([
    'Authorization',
    'Cookie',
    'Host',
    'Origin',
    'Referer',
    'Proxy-Authorization',
    'Set-Cookie',
  ])('rejects credential/forbidden storage header %s before sending', async (name) => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(
      uploadSignedFile(
        { ...ticket, requiredHeaders: { [name]: 'secret-test-only' } },
        new Blob(['a']),
      ),
    ).rejects.toThrow('Chưa có tệp nào được gửi');
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it.each([
    'https://other.example.test/file',
    'http://storage.example.test/file',
    'https://user:pass@storage.example.test/file',
    'https://storage.example.test/file#fragment',
  ])('rejects unapproved or unsafe capability URL %s', async (url) => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(uploadSignedFile({ ...ticket, url }, new Blob(['a']))).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('rejects expired ticket or incorrect method before sending', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(
      uploadSignedFile({ ...ticket, expiresAt: '2001-01-01T00:00:00Z' }, new Blob(['a'])),
    ).rejects.toThrow('hết hạn');
    await expect(
      uploadSignedFile({ ...ticket, httpMethod: 'GET' }, new Blob(['a'])),
    ).rejects.toThrow('phương thức');
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('explains a blocked or dropped connection in plain words, never the raw browser error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockRejectedValue(new TypeError('Failed to fetch')),
    );
    const upload = uploadSignedFile(ticket, new Blob(['a'], { type: 'image/png' }));
    await expect(upload).rejects.toThrow('Chưa tải được tệp lên kho lưu trữ');
    await expect(upload).rejects.not.toThrow('Failed to fetch');
    await expect(downloadSignedFile({ ...ticket, httpMethod: 'GET' })).rejects.toThrow(
      'Chưa tải được tệp về',
    );
  });
  it('reports a storage refusal with its status code and no promise that the file was kept', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 403 })),
    );
    await expect(uploadSignedFile(ticket, new Blob(['a']))).rejects.toThrow(
      'Chưa xác nhận lưu tệp: kho lưu trữ chưa nhận (mã 403)',
    );
  });
  it('returns downloaded blob but rejects advertised oversized content', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('image'))
      .mockResolvedValueOnce(
        new Response('image', { headers: { 'Content-Length': String(50 * 1024 * 1024 + 1) } }),
      );
    vi.stubGlobal('fetch', fetchMock);
    expect(await (await downloadSignedFile({ ...ticket, httpMethod: 'GET' })).text()).toBe('image');
    await expect(downloadSignedFile({ ...ticket, httpMethod: 'GET' })).rejects.toThrow('50 MB');
  });
});
