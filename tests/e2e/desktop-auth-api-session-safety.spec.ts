import { expect, test, type Page } from '@playwright/test';

test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'Requires isolated Vite API mode with intercepted auth responses; mock mode is not evidence of BE integration.',
);

const previousUser = {
  id: 11,
  fullName: 'Phiên API trước',
  email: 'previous@example.test',
  status: 'ACTIVE',
  emailVerified: true,
  phoneVerified: false,
};
const newerUser = {
  id: 12,
  fullName: 'Phiên API mới',
  email: 'newer@example.test',
  status: 'ACTIVE',
  emailVerified: true,
  phoneVerified: false,
};
const tokenPair = (user: typeof previousUser) => ({
  accessToken: `probe-${user.id}-access`,
  refreshToken: `probe-${user.id}-refresh`,
  tokenType: 'Bearer',
  expiresIn: 900,
});
const envelope = (data: unknown) => ({ status: 200, message: 'Success', data });

function deferred() {
  let release = () => {};
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

async function settleUi(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}

test.beforeEach(async ({ page }) => {
  // Block unhandled provider/backend traffic: this suite verifies FE contracts only.
  await page.route('**/api/v1/**', (route) => route.abort('blockedbyclient'));
  await page.route('**/api/v1/auth/login', async (route) => {
    expect(route.request().method()).toBe('POST');
    const input = route.request().postDataJSON();
    expect(input).toEqual({
      email: expect.stringMatching(/^(previous|newer)@example\.test$/),
      password: 'OnlyTestPass123',
    });
    expect(route.request().headers().authorization).toBeUndefined();
    const user = input.email === previousUser.email ? previousUser : newerUser;
    await route.fulfill({ json: envelope({ ...tokenPair(user), user }) });
  });
  await page.route('**/api/v1/users/me', async (route) => {
    expect(route.request().headers().authorization).toBe('Bearer probe-11-access');
    await route.fulfill({ json: envelope(previousUser) });
  });
  await page.route('**/__session-probe', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<html><body><div id="root"></div><script type="module">
        import RefreshRuntime from '/@react-refresh';
        RefreshRuntime.injectIntoGlobalHook(window);
        window.$RefreshReg$ = () => {};
        window.$RefreshSig$ = () => (type) => type;
        window.__vite_plugin_react_preamble_installed__ = true;
        await import('/tests/fixtures/auth-session-probe.tsx');
      </script></body></html>`,
    }),
  );
});

async function openProbe(page: Page) {
  await page.goto('/__session-probe');
  const mode = await page.evaluate(async () => {
    const modulePath = '/src/shared/config/env.ts';
    return (await import(modulePath)).appConfig.dataMode;
  });
  expect(mode).toBe('api');
  await expect(page.getByTestId('session-identity')).toHaveText('11');
  await expect(page.getByTestId('session-loading')).toHaveText('false');
}

async function expectNewerMemorySession(page: Page) {
  await expect(page.getByTestId('session-identity')).toHaveText('12');
  await expect(page.getByTestId('login-outcome')).toHaveText('fulfilled');
  const credentials = await page.evaluate(async () => {
    const modulePath = '/src/shared/api/token-session.ts';
    const tokens = await import(modulePath);
    return {
      hasNewerToken: tokens.readTokenSession()?.accessToken === 'probe-12-access',
      storedCredentials: [...Object.values(localStorage), ...Object.values(sessionStorage)].some(
        (value) => /probe-(?:11|12)-(?:access|refresh)/.test(value),
      ),
    };
  });
  expect(credentials).toEqual({ hasNewerToken: true, storedCredentials: false });
}

for (const response of ['previous-user', 'unauthorized'] as const) {
  test(`refresh cũ ${response} không restore hoặc xóa phiên API mới hơn`, async ({ page }) => {
    await openProbe(page);
    const started = deferred();
    const completion = deferred();
    const refreshRequests: string[] = [];
    page.on('request', (request) => {
      if (request.url().endsWith('/api/v1/auth/refresh')) refreshRequests.push(request.url());
    });
    await page.route('**/api/v1/users/me', async (route) => {
      expect(route.request().headers().authorization).toBe('Bearer probe-11-access');
      started.release();
      await completion.promise;
      if (response === 'previous-user') await route.fulfill({ json: envelope(previousUser) });
      else await route.fulfill({ status: 401, json: { status: 401, message: 'Unauthorized' } });
    });
    await page.getByRole('button', { name: 'Refresh session', exact: true }).click();
    await started.promise;
    await page.getByRole('button', { name: 'Start newer session', exact: true }).click();
    await expectNewerMemorySession(page);
    const finished = page.waitForResponse('**/api/v1/users/me');
    completion.release();
    await finished;
    await settleUi(page);
    await expect(page.getByTestId('refresh-outcome')).toHaveText('rejected');
    await expectNewerMemorySession(page);
    expect(refreshRequests).toHaveLength(0);
  });
}

test('logout API cũ không clear phiên JWT đăng nhập mới hơn khi revoke trả về muộn', async ({
  page,
}) => {
  await openProbe(page);
  const started = deferred();
  const completion = deferred();
  await page.route('**/api/v1/auth/logout', async (route) => {
    expect(route.request().postDataJSON()).toEqual({ refreshToken: 'probe-11-refresh' });
    expect(route.request().headers().authorization).toBeUndefined();
    started.release();
    await completion.promise;
    await route.fulfill({ json: { status: 200, message: 'Logged out' } });
  });
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await started.promise;
  await expect(page.getByTestId('session-identity')).toHaveText('guest');
  await expect(page.getByTestId('logout-outcome')).toHaveText('pending');
  await page.getByRole('button', { name: 'Start newer session', exact: true }).click();
  await expectNewerMemorySession(page);
  const finished = page.waitForResponse('**/api/v1/auth/logout');
  completion.release();
  await finished;
  await settleUi(page);
  await expect(page.getByTestId('logout-outcome')).toHaveText('rejected');
  await expect(page).toHaveURL(/\/__session-probe$/);
  await expectNewerMemorySession(page);
});
