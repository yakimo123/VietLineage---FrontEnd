import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const backendMode = mode === 'backend';
  const target = env.API_PROXY_TARGET || 'http://127.0.0.1:18081';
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
  return {
    plugins: [react()],
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    test: { include: ['src/**/*.test.ts'], environment: 'node' },
    define: backendMode
      ? {
          'import.meta.env.VITE_DATA_MODE': JSON.stringify('api'),
          'import.meta.env.VITE_API_BASE_URL': JSON.stringify(env.VITE_API_BASE_URL || '/api/v1'),
        }
      : undefined,
    // Browser -> Vite -> BE avoids credentialed cross-origin/preflight assumptions.
    server: { proxy: { '/api/v1': { target, changeOrigin: true } } },
    preview: { proxy: { '/api/v1': { target, changeOrigin: true } } },
  };
});
