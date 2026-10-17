import { expect, test, type Page } from '@playwright/test';

test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'Requires isolated Vite API mode with intercepted auth responses; mock mode is not evidence of BE integration.',
);

const previousUser = {
  id: 'api-previous',
  fullName: 'Phiên API trước',
  email: 'previous@example.test',
  role: 'member',
};
const newerUser = {
  id: 'api-newer',
  fullName: 'Phiên API mới',
  email: 'newer@example.test',
  role: 'member',
};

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
  await page.route('**/api/auth/me', (route) => route.fulfill({ json: previousUser }));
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
  await expect(page.getByTestId('session-identity')).toHaveText('api-previous');
}

for (const response of ['previous-user', 'unauthorized'] as const) {
  test(`refresh cũ ${response} không restore hoặc xóa phiên API mới hơn`, async ({ page }) => {
    await openProbe(page);
    const started = deferred();
    const completion = deferred();
    await page.route('**/api/auth/me', async (route) => {
      started.release();
      await completion.promise;
      if (response === 'previous-user') await route.fulfill({ json: previousUser });
      else await route.fulfill({ status: 401, json: { error: 'expired' } });
    });
    await page.getByRole('button', { name: 'Refresh session', exact: true }).click();
    await started.promise;
    await page.getByRole('button', { name: 'Start newer session', exact: true }).click();
    await expect(page.getByTestId('session-identity')).toHaveText('api-newer');
    const finished = page.waitForResponse('**/api/auth/me');
    completion.release();
    await finished;
    await settleUi(page);
    await expect(page.getByTestId('session-identity')).toHaveText('api-newer');
  });
}

test('logout API cũ không clear hoặc chuyển trang của phiên đăng nhập mới hơn', async ({
  page,
}) => {
  const started = deferred();
  const completion = deferred();
  await page.route('**/api/auth/logout', async (route) => {
    started.release();
    await completion.promise;
    await route.fulfill({ json: { accepted: true } });
  });
  await page.route('**/api/auth/login', (route) => route.fulfill({ json: newerUser }));
  await page.goto('/join');
  await expect(page.getByText('Phiên API trước', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
  await started.promise;
  await page.getByRole('link', { name: 'Điều khoản sử dụng', exact: true }).click();
  await page.getByRole('link', { name: 'Quay lại tạo tài khoản', exact: true }).click();
  await page.getByRole('link', { name: 'Đăng nhập', exact: true }).click();
  // Both auth screens have email/password controls. During a lazy route transition,
  // generic field locators can still target the departing registration form.
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'Chào mừng trở về', exact: true })).toBeVisible();
  await page.getByLabel('Địa chỉ email', { exact: true }).fill('newer@example.test');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('OnlyTestPass123');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page.getByText('Phiên API mới', { exact: true })).toBeVisible();
  const finished = page.waitForResponse('**/api/auth/logout');
  completion.release();
  await finished;
  await settleUi(page);
  await expect(page).toHaveURL(/\/join$/);
  await expect(page.getByText('Phiên API mới', { exact: true })).toBeVisible();
});
