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

test('cookie HttpOnly giữ phiên qua F5 và bị xóa khi đăng xuất', async ({ page }) => {
  const claim = Buffer.from(JSON.stringify({ sub: String(previousUser.id) })).toString('base64url');
  const loginAccess = `e30.${claim}.login`;
  const renewedAccess = `e30.${claim}.renewed`;
  const refreshCookie = (value: string, age = 300) =>
    `vl_refresh_token=${value}; Path=/api/v1/auth; HttpOnly; SameSite=Lax; Max-Age=${age}`;
  let refreshCount = 0;
  await page.route('**/api/v1/auth/login', (route) =>
    route.fulfill({
      headers: { 'set-cookie': refreshCookie('login-cookie-fixture') },
      json: envelope({ ...tokenPair(previousUser), accessToken: loginAccess, user: previousUser }),
    }),
  );
  await page.route('**/api/v1/auth/refresh', async (route) => {
    refreshCount += 1;
    expect(route.request().postData()).toBeNull();
    expect(await route.request().headerValue('cookie')).toContain('login-cookie-fixture');
    await route.fulfill({
      headers: { 'set-cookie': refreshCookie('renewed-cookie-fixture') },
      json: envelope({ ...tokenPair(previousUser), accessToken: renewedAccess }),
    });
  });
  await page.route('**/api/v1/users/me', (route) => {
    expect(route.request().headers().authorization).toBe(`Bearer ${renewedAccess}`);
    return route.fulfill({ json: envelope(previousUser) });
  });
  await page.route('**/api/v1/clans?*', (route) =>
    route.fulfill({
      json: envelope({
        content: [],
        pageNumber: 0,
        pageSize: 100,
        totalElements: 0,
        totalPages: 0,
        last: true,
      }),
    }),
  );
  await page.route('**/api/v1/auth/logout', async (route) => {
    expect(route.request().postData()).toBeNull();
    expect(await route.request().headerValue('cookie')).toContain('renewed-cookie-fixture');
    await route.fulfill({
      headers: { 'set-cookie': refreshCookie('', 0) },
      json: { status: 200, message: 'Logged out' },
    });
  });
  await page.goto('/login');
  await page.getByLabel('Địa chỉ email', { exact: true }).fill(previousUser.email);
  await page.locator('#login-password').fill('OnlyTestPass123');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page.getByRole('group', { name: 'Tài khoản đang đăng nhập' })).toContainText(
    previousUser.fullName,
  );
  const cookie = (await page.context().cookies()).find((item) => item.name === 'vl_refresh_token');
  expect(cookie).toMatchObject({ httpOnly: true, path: '/api/v1/auth' });
  await page.reload();
  await expect(page.getByRole('group', { name: 'Tài khoản đang đăng nhập' })).toContainText(
    previousUser.fullName,
  );
  expect(refreshCount).toBe(1);
  const stored = await page.evaluate(() =>
    JSON.stringify([Object.values(localStorage), Object.values(sessionStorage)]),
  );
  for (const credential of [loginAccess, renewedAccess, tokenPair(previousUser).refreshToken])
    expect(stored).not.toContain(credential);
  await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
  await expect(page).toHaveURL('/');
  expect((await page.context().cookies()).some((item) => item.name === 'vl_refresh_token')).toBe(
    false,
  );
  await page.reload();
  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { name: 'Chào mừng trở về' })).toBeVisible();
  expect(refreshCount).toBe(1);
});

for (const failure of ['503', 'offline', 'timeout'] as const) {
  test(`khôi phục phiên tại đường dẫn hiện tại sau lỗi ${failure}`, async ({ page, context }) => {
    const destination = '/dashboard?source=session-test#resume';
    const claim = Buffer.from(JSON.stringify({ sub: String(previousUser.id) })).toString(
      'base64url',
    );
    const accessToken = `e30.${claim}.recovered`;
    let attempts = 0;
    await context.addInitScript((account) => {
      localStorage.setItem('vietlineage.api.session-account', account);
    }, String(previousUser.id));
    await page.route('**/api/v1/auth/refresh', async (route) => {
      attempts++;
      if (attempts === 1) {
        if (failure === '503') return route.fulfill({ status: 503 });
        return route.abort(failure === 'timeout' ? 'timedout' : 'internetdisconnected');
      }
      return route.fulfill({ json: envelope({ ...tokenPair(previousUser), accessToken }) });
    });
    await page.route('**/api/v1/users/me', (route) =>
      route.fulfill({ json: envelope(previousUser) }),
    );
    await page.route('**/api/v1/clans?*', (route) =>
      route.fulfill({
        json: envelope({
          content: [],
          pageNumber: 0,
          pageSize: 100,
          totalElements: 0,
          totalPages: 0,
          last: true,
        }),
      }),
    );

    await page.goto(destination);
    await expect(
      page.getByRole('heading', { name: 'Chưa thể khôi phục phiên đăng nhập' }),
    ).toBeVisible();
    await expect(page).toHaveURL(destination);
    await page.getByRole('button', { name: 'Thử lại', exact: true }).click();
    await expect(page.getByRole('group', { name: 'Tài khoản đang đăng nhập' })).toContainText(
      previousUser.fullName,
    );
    expect(attempts).toBe(2);
  });
}

test('đăng xuất ở một tab thì tab khác dùng chung phiên cookie cũng thoát', async ({ page }) => {
  const claim = Buffer.from(JSON.stringify({ sub: String(previousUser.id) })).toString('base64url');
  const access = `e30.${claim}.shared`;
  const refreshCookie = (value: string, age = 300) =>
    `vl_refresh_token=${value}; Path=/api/v1/auth; HttpOnly; SameSite=Lax; Max-Age=${age}`;
  const context = page.context();
  // Context-wide routes so the second tab gets the same intercepted backend.
  await context.route('**/api/v1/**', (route) => route.abort('blockedbyclient'));
  await context.route('**/api/v1/auth/login', (route) =>
    route.fulfill({
      headers: { 'set-cookie': refreshCookie('shared-cookie-fixture') },
      json: envelope({ ...tokenPair(previousUser), accessToken: access, user: previousUser }),
    }),
  );
  await context.route('**/api/v1/auth/refresh', (route) =>
    route.fulfill({
      headers: { 'set-cookie': refreshCookie('shared-cookie-fixture') },
      json: envelope({ ...tokenPair(previousUser), accessToken: access }),
    }),
  );
  await context.route('**/api/v1/users/me', (route) =>
    route.fulfill({ json: envelope(previousUser) }),
  );
  await context.route('**/api/v1/clans?*', (route) =>
    route.fulfill({
      json: envelope({
        content: [],
        pageNumber: 0,
        pageSize: 100,
        totalElements: 0,
        totalPages: 0,
        last: true,
      }),
    }),
  );
  await context.route('**/api/v1/auth/logout', (route) =>
    route.fulfill({
      headers: { 'set-cookie': refreshCookie('', 0) },
      json: { status: 200, message: 'Logged out' },
    }),
  );
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await page.goto('/login');
  await page.getByLabel('Địa chỉ email', { exact: true }).fill(previousUser.email);
  await page.locator('#login-password').fill('OnlyTestPass123');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  const account = (tab: Page) => tab.getByRole('group', { name: 'Tài khoản đang đăng nhập' });
  await expect(account(page)).toContainText(previousUser.fullName);
  const other = await context.newPage();
  await other.goto('/dashboard');
  await expect(account(other)).toContainText(previousUser.fullName);
  await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
  await expect(page).toHaveURL('/');
  // The other tab must drop its in-memory access token and leave the signed-in area by itself.
  await expect(account(other)).toHaveCount(0, { timeout: 5_000 });
  await expect(other).toHaveURL(/\/login/);
  expect(
    await other.evaluate(async () => {
      const modulePath = '/src/shared/api/token-session.ts';
      return (await import(modulePath)).readTokenSession();
    }),
  ).toBeNull();
  await other.close();
});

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
