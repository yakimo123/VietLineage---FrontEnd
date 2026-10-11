import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { apiRequest } from './client';
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
describe('shared API boundary', () => {
  it('rejects missing base URL and unsafe paths', async () => {
    vi.stubEnv('VITE_API_BASE_URL', '');
    await expect(apiRequest('/members', z.array(z.unknown()))).rejects.toThrow('Chưa cấu hình');
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.test');
    await expect(apiRequest('//evil.test', z.unknown())).rejects.toThrow('Đường dẫn API');
  });
  it('validates response shape and includes server cookie credentials', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.test');
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ id: 'an' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(apiRequest('/members/an', z.object({ id: z.string() }))).resolves.toEqual({
      id: 'an',
    });
    expect(fetchMock.mock.calls[0][1].credentials).toBe('include');
  });
  it('rejects invalid payload and maps authorization failures', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.test');
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('{}', { status: 200 }))
      .mockResolvedValueOnce(new Response('', { status: 403 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(apiRequest('/members/an', z.object({ id: z.string() }))).rejects.toThrow(
      'định dạng',
    );
    await expect(apiRequest('/members/an', z.unknown())).rejects.toThrow('chưa có quyền');
  });
});
