import { defineConfig, devices } from '@playwright/test';

const authApiAudit = process.env.PLAYWRIGHT_AUTH_API_AUDIT === 'true';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 30_000,
  forbidOnly: !!process.env.CI,
  workers: process.env.CI ? 1 : undefined,
  globalTimeout: process.env.CI ? 20 * 60_000 : undefined,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI
    ? [
        ['github'],
        [
          'html',
          {
            open: 'never',
            outputFolder: authApiAudit
              ? 'playwright-report/api-session'
              : 'playwright-report/desktop',
          },
        ],
      ]
    : 'list',
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:5173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    channel: 'chrome',
  },
  // CI owns its server; local tests continue using the developer's server. The UI regression
  // suite runs on the mock build (`npm run build:mock`); API audits intercept every request.
  webServer: process.env.CI
    ? {
        command: authApiAudit
          ? 'npm run dev -- --port 5173 --strictPort'
          : 'npm run preview:mock -- --port 5173 --strictPort',
        // API regressions intercept every auth endpoint; they never require BE or credentials.
        env: authApiAudit ? { VITE_DATA_MODE: 'api', VITE_API_BASE_URL: '/api/v1' } : undefined,
        url: 'http://127.0.0.1:5173',
        reuseExistingServer: false,
        timeout: 30_000,
      }
    : undefined,
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile-chromium', use: { ...devices['Pixel 7'] } },
  ],
});
