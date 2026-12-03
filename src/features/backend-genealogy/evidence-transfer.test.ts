import { afterEach, describe, expect, it, vi } from 'vitest';
import { putEvidenceFile, validateEvidenceTicket } from './evidence-transfer';
const ticket = {
  url: 'https://storage.example.test/private?signature=fake',
  httpMethod: 'PUT' as const,
  expiresAt: '2099-01-01T00:00:00Z',
  requiredHeaders: { 'Content-Type': 'application/pdf' },
  evidenceVersion: 4,
};
describe('private evidence transfer boundary', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('uses only signed required headers, no app bearer/cookie, no redirect/referrer', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', fetch);
    const file = new File(['x'], 'source.pdf', { type: 'application/pdf' });
    await putEvidenceFile(ticket, file);
    expect(fetch).toHaveBeenCalledWith(
      ticket.url,
      expect.objectContaining({
        method: 'PUT',
        headers: { 'content-type': 'application/pdf' },
        body: file,
        credentials: 'omit',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
      }),
    );
  });
  it('collapses mixed-case signed headers and drops browser-managed length', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', fetch);
    await putEvidenceFile(
      {
        ...ticket,
        requiredHeaders: {
          'content-length': '37566',
          'content-type': 'application/pdf',
          'Content-Type': 'application/pdf',
        },
      },
      new File(['x'], 'source.pdf', { type: 'application/pdf' }),
    );
    expect((fetch.mock.calls[0][1] as RequestInit).headers).toEqual({
      'content-type': 'application/pdf',
    });
  });
  it('refuses conflicting duplicate storage headers', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    await expect(
      putEvidenceFile(
        {
          ...ticket,
          requiredHeaders: {
            'content-type': 'application/pdf',
            'Content-Type': 'text/html',
          },
        },
        new File(['x'], 'source.pdf', { type: 'application/pdf' }),
      ),
    ).rejects.toThrow('không nhất quán');
    expect(fetch).not.toHaveBeenCalled();
  });
  it.each([
    'http://storage.example.test/file',
    'javascript:alert(1)',
    'https://user:pass@storage.example.test/file',
    'https://storage.example.test/file#token',
  ])('rejects unsafe ticket URL %s', (url) =>
    expect(() => validateEvidenceTicket({ ...ticket, url }, 'PUT')).toThrow(),
  );
  it('allows controlled loopback storage without inventing a successful upload', async () => {
    expect(() =>
      validateEvidenceTicket({ ...ticket, url: 'http://127.0.0.1:19000/private' }, 'PUT'),
    ).not.toThrow();
    const fetch = vi.fn().mockResolvedValue({ ok: false });
    vi.stubGlobal('fetch', fetch);
    await expect(putEvidenceFile(ticket, new File(['x'], 'x'))).rejects.toThrow('Chưa tải tệp');
  });
  it('turns a dropped connection or a malformed address into plain words', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    const upload = putEvidenceFile(ticket, new File(['x'], 'x'));
    await expect(upload).rejects.toThrow('Chưa tải được tệp lên kho lưu trữ');
    await expect(upload).rejects.not.toThrow('Failed to fetch');
    expect(() => validateEvidenceTicket({ ...ticket, url: 'not a url' }, 'PUT')).toThrow(
      'Chưa nhận được đường dẫn lưu trữ hợp lệ',
    );
  });
  it('rejects expired or wrong-method tickets before fetch', () => {
    expect(() => validateEvidenceTicket({ ...ticket, expiresAt: '2020-01-01' }, 'PUT')).toThrow();
    expect(() => validateEvidenceTicket(ticket, 'GET')).toThrow();
  });
  it.each(['Authorization', 'Cookie', 'Proxy-Authorization'])(
    'never forwards storage ticket %s credentials',
    (header) => {
      expect(() =>
        validateEvidenceTicket({ ...ticket, requiredHeaders: { [header]: 'secret' } }, 'PUT'),
      ).toThrow('xác thực');
    },
  );
});
