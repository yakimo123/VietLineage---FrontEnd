import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { loadEnv } from 'vite';

/**
 * Data comes from the VietLineage backend unless a mock build is asked for explicitly
 * (`--mode mock`, used only by the UI regression tests). There is no fallback between the two.
 *
 * Proxy target (server-side only, never bundled): the BE Docker stack on 18080 by default;
 * `--mode h2` targets the isolated H2 runtime of the live tests on 18081; `API_PROXY_TARGET`
 * in `.env.local` overrides both.
 */
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const dataMode = mode === 'mock' ? 'mock' : mode === 'test' ? null : 'api';
  const target =
    env.API_PROXY_TARGET || (mode === 'h2' ? 'http://127.0.0.1:18081' : 'http://127.0.0.1:18080');
  const proxyUrl = new URL(target);
  if (
    !['http:', 'https:'].includes(proxyUrl.protocol) ||
    proxyUrl.username ||
    proxyUrl.password ||
    proxyUrl.search ||
    proxyUrl.hash ||
    proxyUrl.pathname !== '/'
  )
    throw new Error('API_PROXY_TARGET must be an HTTP(S) origin without credentials/path.');
  // The local Docker stack signs file links for MinIO on localhost:19000 (BE local guide).
  // A deployment sets VITE_STORAGE_ALLOWED_ORIGINS to its own HTTPS storage origin instead.
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(proxyUrl.hostname);
  const storageOrigins =
    env.VITE_STORAGE_ALLOWED_ORIGINS ??
    (loopback ? 'http://localhost:19000,http://127.0.0.1:19000' : '');
  return {
    plugins: [react()],
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    test: { include: ['src/**/*.test.ts'], environment: 'node' },
    define:
      dataMode === 'api'
        ? {
            'import.meta.env.VITE_DATA_MODE': JSON.stringify('api'),
            'import.meta.env.VITE_API_BASE_URL': JSON.stringify(env.VITE_API_BASE_URL || '/api/v1'),
            'import.meta.env.VITE_STORAGE_ALLOWED_ORIGINS': JSON.stringify(storageOrigins),
          }
        : dataMode === 'mock'
          ? { 'import.meta.env.VITE_DATA_MODE': JSON.stringify('mock') }
          : undefined,
    // Browser -> Vite -> BE avoids credentialed cross-origin/preflight assumptions.
    server: { proxy: { '/api/v1': { target, changeOrigin: true } } },
    preview: { proxy: { '/api/v1': { target, changeOrigin: true } } },
  };
});
