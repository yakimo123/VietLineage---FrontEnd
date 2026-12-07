import { expect, test, type Page } from '@playwright/test';

// Run against API mode with a fixture Client ID. Both the GIS browser callback and API are intercepted.
test.skip(process.env.PLAYWRIGHT_GOOGLE_LINK_AUDIT !== 'true', 'Google link fixture is opt-in.');

async function installGoogleFixture(page: Page) {
  await page.route('https://accounts.google.com/gsi/client', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `
        let callback, selection = 0;
        window.google = { accounts: { id: {
          initialize: (options) => { callback = options.callback; },
          renderButton: (target, options) => {
            const button = document.createElement('button');
            button.textContent = 'Chọn Google thử nghiệm';
            button.onclick = () => {
              options.click_listener();
              callback({ credential: 'fictional-google-token-' + ++selection });
            };
            target.append(button);
          },
        } } };
      `,
    }),
  );
}

const existingAccount = {
  id: 23,
  email: 'existing@example.test',
  fullName: 'Thành viên thử nghiệm',
  status: 'ACTIVE',
  emailVerified: true,
  phoneVerified: false,
};
const existingPassword = 'FixturePassword2026!';
const conflict = { status: 409, errorCode: 'GOOGLE_ACCOUNT_LINK_REQUIRED' };

test('asks for explicit confirmation and signs into the existing VietLineage account', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await installGoogleFixture(page);
  const linkRequests: unknown[] = [];
  await page.route('**/api/v1/**', (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === '/api/v1/auth/google') {
      expect(request.postDataJSON()).toEqual({ idToken: 'fictional-google-token-1' });
      return route.fulfill({ status: 409, json: conflict });
    }
    if (path === '/api/v1/auth/google/link') {
      const body = request.postDataJSON();
      linkRequests.push(body);
      if (body.currentPassword !== existingPassword)
        return route.fulfill({
          status: 401,
          json: { status: 401, errorCode: 'GOOGLE_LINK_INVALID_PASSWORD' },
        });
      return route.fulfill({
        status: 200,
        json: {
          status: 200,
          data: {
            accessToken: 'fixture-app-access',
            refreshToken: 'fixture-app-refresh',
            expiresIn: 60,
            tokenType: 'Bearer',
            user: existingAccount,
          },
        },
      });
    }
    return route.fulfill({ status: 401, json: { status: 401 } });
  });

  // Legacy /login/google redirects straight to /login so Google Sign-In happens in one step.
  await page.goto('/login/google?returnTo=%2Flegal%2Fprivacy');
  await expect(page).toHaveURL(/\/login\?returnTo=%2Flegal%2Fprivacy$/);
  await page.getByRole('button', { name: 'Chọn Google thử nghiệm' }).click();
  await expect(page.getByText(/Email này đã có tài khoản VietLineage/)).toBeVisible();
  expect(linkRequests).toHaveLength(0);
  const password = page.getByLabel('Mật khẩu VietLineage');
  const confirm = page.getByRole('button', { name: 'Liên kết Google và đăng nhập' });
  await password.fill('WrongFixturePassword2026!');
  await confirm.click();
  await expect(page.getByRole('alert')).toContainText('Mật khẩu VietLineage chưa đúng');
  await expect(password).toHaveValue('');
  await password.fill(existingPassword);
  await confirm.click();
  await expect(page).toHaveURL(/\/legal\/privacy$/);
  expect(linkRequests).toEqual([
    { idToken: 'fictional-google-token-1', currentPassword: 'WrongFixturePassword2026!' },
    { idToken: 'fictional-google-token-1', currentPassword: existingPassword },
  ]);
  const storage = await page.evaluate(() => [
    JSON.stringify(localStorage),
    JSON.stringify(sessionStorage),
  ]);
  expect(storage.join()).not.toContain('fictional-google-token');
  expect(storage.join()).not.toContain(existingPassword);
});

test('clears an expired credential and waits for another Google selection', async ({ page }) => {
  await installGoogleFixture(page);
  const lookups: unknown[] = [];
  await page.route('**/api/v1/**', (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === '/api/v1/auth/google') {
      lookups.push(request.postDataJSON());
      return route.fulfill({ status: 409, json: conflict });
    }
    return route.fulfill({ status: 401, json: { status: 401, errorCode: 'UNAUTHORIZED' } });
  });

  await page.goto('/register/google');
  await expect(page).toHaveURL(/\/register$/);
  const google = page.getByRole('button', { name: 'Chọn Google thử nghiệm' });
  const password = page.getByLabel('Mật khẩu VietLineage');
  await google.click();
  await expect(
    page.getByRole('link', { name: 'Đăng nhập bằng email và mật khẩu' }),
  ).toHaveAttribute('href', '/login');
  await page.getByRole('button', { name: 'Chọn tài khoản Google khác' }).click();
  await expect(password).toHaveCount(0);
  await google.click();
  await password.fill(existingPassword);
  await page.getByRole('button', { name: 'Liên kết Google và đăng nhập' }).click();
  await expect(page.getByRole('alert')).toContainText('Phiên xác thực Google đã hết hạn');
  await expect(password).toHaveCount(0);
  await google.click();
  await expect(password).toBeVisible();
  expect(lookups).toEqual([
    { idToken: 'fictional-google-token-1' },
    { idToken: 'fictional-google-token-2' },
    { idToken: 'fictional-google-token-3' },
  ]);
});
