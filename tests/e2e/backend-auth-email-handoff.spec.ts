import { expect, test, type Page } from '@playwright/test';

test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'Requires API-mode Vite; intercepted contracts are not evidence of live SMTP delivery.',
);

const email = 'duy-handoff@example.test';
const password = 'TestHandoff2026!';
const otp = '246810';
const pendingUser = {
  id: 79,
  email,
  fullName: 'Người thử bàn giao email',
  status: 'ACTIVE',
  emailVerified: false,
  phoneVerified: false,
};

async function fillRegistration(page: Page, address = '  Duy-Handoff@Example.test ') {
  await page.getByLabel('Họ và tên', { exact: true }).fill(pendingUser.fullName);
  await page.getByLabel('Địa chỉ email', { exact: true }).fill(address);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await page.getByLabel('Xác nhận mật khẩu', { exact: true }).fill(password);
  await page.locator('#register-terms').check();
}

async function mockRegistration(page: Page) {
  await page.route('**/api/v1/auth/register', (route) => {
    expect(route.request().postDataJSON()).toEqual({
      email,
      fullName: pendingUser.fullName,
      password,
    });
    return route.fulfill({ status: 201, json: { status: 201, data: pendingUser } });
  });
}

async function continueToVerification(page: Page, destination = '/tree') {
  await mockRegistration(page);
  await page.goto(`/register?returnTo=${encodeURIComponent(destination)}`);
  await fillRegistration(page);
  await page.getByRole('button', { name: 'Tạo tài khoản', exact: true }).click();
  await page.getByRole('link', { name: 'Tiếp tục xác minh email', exact: true }).click();
}

async function expectNoStoredCredentials(page: Page) {
  const browserState = await page.evaluate(() => ({
    stored: JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage } }),
    history: JSON.stringify(history.state),
  }));
  for (const forbidden of [password, otp, 'accessToken', 'refreshToken']) {
    expect(browserState.stored).not.toContain(forbidden);
    expect(browserState.history).not.toContain(forbidden);
    expect(page.url()).not.toContain(forbidden);
  }
  expect(browserState.stored).not.toContain(email);
  expect(page.url()).not.toContain(email);
}

test('registration retains normalized email through reload/back and verification carries only email to login', async ({
  page,
}) => {
  let logins = 0;
  await page.route('**/api/v1/auth/login', (route) => {
    logins += 1;
    return route.fulfill({ status: 401, json: { errorCode: 'INVALID_CREDENTIALS' } });
  });
  await page.route('**/api/v1/auth/verify-email', (route) => {
    expect(route.request().postDataJSON()).toEqual({ email, otp });
    return route.fulfill({ json: { status: 200 } });
  });

  await continueToVerification(page);
  await expect(page.getByLabel('Địa chỉ email đã đăng ký')).toHaveValue(email);
  await expect(page.getByLabel('Mã xác minh 6 chữ số')).toBeFocused();
  expect(await page.evaluate(() => history.state.usr)).toEqual({ flow: 'verify-email', email });
  await expectNoStoredCredentials(page);

  await page.reload();
  await expect(page.getByLabel('Địa chỉ email đã đăng ký')).toHaveValue(email);
  await expect(page.getByLabel('Mã xác minh 6 chữ số')).toBeFocused();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Tạo tài khoản', exact: true })).toBeVisible();
  await expect(page.getByLabel('Mật khẩu', { exact: true })).toHaveValue('');
  await page.goForward();
  await expect(page.getByLabel('Địa chỉ email đã đăng ký')).toHaveValue(email);
  await page.getByLabel('Mã xác minh 6 chữ số').fill(otp);
  await page.getByRole('button', { name: 'Xác minh email', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Email đã được xác minh' })).toBeVisible();
  expect(await page.evaluate(() => history.state.usr)).toBeNull();
  await page.getByRole('link', { name: 'Đăng nhập tài khoản', exact: true }).click();
  await expect(page).toHaveURL(/\/login\?returnTo=%2Ftree$/);
  await expect(page.getByLabel('Địa chỉ email', { exact: true })).toHaveValue(email);
  await expect(page.getByLabel('Mật khẩu', { exact: true })).toHaveValue('');
  expect(await page.evaluate(() => history.state.usr)).toEqual({ flow: 'login-email', email });
  expect(logins).toBe(0);
  await expectNoStoredCredentials(page);
});

test('changing the hinted email clears old OTP and errors without bypassing resend cooldown', async ({
  page,
}) => {
  let resends = 0;
  await page.route('**/api/v1/auth/verify-email', (route) =>
    route.fulfill({ status: 401, json: { errorCode: 'INVALID_OTP' } }),
  );
  await page.route('**/api/v1/auth/resend-verification-otp', (route) => {
    resends += 1;
    expect(route.request().postDataJSON()).toEqual({ email });
    return route.fulfill({ json: { status: 200 } });
  });
  await continueToVerification(page);
  await page.getByLabel('Mã xác minh 6 chữ số').fill(otp);
  await page.getByRole('button', { name: 'Xác minh email', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Email đã được xác minh' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Gửi lại mã xác minh', exact: true }).click();
  await expect(page.getByRole('button', { name: /Gửi lại sau \d+ giây/ })).toBeDisabled();
  await page.getByLabel('Mã xác minh 6 chữ số').fill(otp);
  await page.getByRole('button', { name: 'Đổi email', exact: true }).click();
  await expect(page.getByLabel('Địa chỉ email đã đăng ký')).toBeFocused();
  await expect(page.getByLabel('Mã xác minh 6 chữ số')).toHaveValue('');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(
    page.getByRole('status').filter({ hasText: 'Yêu cầu đã được tiếp nhận' }),
  ).toHaveCount(0);
  await page.getByLabel('Địa chỉ email đã đăng ký').fill('another@example.test');
  await expect(page.getByRole('button', { name: /Gửi lại sau \d+ giây/ })).toBeDisabled();
  expect(resends).toBe(1);
  expect(await page.evaluate(() => history.state.usr)).toBeNull();
  await page.reload();
  await expect(page.getByLabel('Địa chỉ email đã đăng ký')).toHaveValue('');
  await expect(page.getByLabel('Mã xác minh 6 chữ số')).toHaveValue('');
});

test('manual edits also remove the old registration hint and old verification feedback', async ({
  page,
}) => {
  await page.route('**/api/v1/auth/verify-email', (route) =>
    route.fulfill({ status: 401, json: { errorCode: 'INVALID_OTP' } }),
  );
  await continueToVerification(page);
  await page.getByLabel('Mã xác minh 6 chữ số').fill(otp);
  await page.getByRole('button', { name: 'Xác minh email', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByLabel('Địa chỉ email đã đăng ký').fill('another@example.test');
  await expect(page.getByLabel('Mã xác minh 6 chữ số')).toHaveValue('');
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(await page.evaluate(() => history.state.usr)).toBeNull();
});

test('SMTP failure stays on registration with editable email and no verification handoff', async ({
  page,
}) => {
  await page.route('**/api/v1/auth/register', (route) =>
    route.fulfill({ status: 503, json: { errorCode: 'MAIL_UNAVAILABLE' } }),
  );
  await page.goto('/register');
  await fillRegistration(page, email);
  await page.getByRole('button', { name: 'Tạo tài khoản', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('tài khoản chưa được tạo');
  await expect(page.getByRole('heading', { name: 'Tạo tài khoản', exact: true })).toBeVisible();
  await expect(page.getByLabel('Địa chỉ email', { exact: true })).toHaveValue(email);
  await expect(page.getByRole('link', { name: 'Tiếp tục xác minh email' })).toHaveCount(0);
  await expectNoStoredCredentials(page);
});

test('direct and unrelated history-state verification visits keep manual entry and ignore URL email', async ({
  page,
}) => {
  await page.goto('/verify-email?email=ignored%40example.test');
  await expect(page.getByLabel('Địa chỉ email đã đăng ký')).toHaveValue('');
  await page.evaluate(() =>
    history.replaceState(
      { ...history.state, usr: { flow: 'login-email', email: 'wrong-flow@example.test' } },
      '',
    ),
  );
  await page.reload();
  await expect(page.getByLabel('Địa chỉ email đã đăng ký')).toHaveValue('');
  await expect(page.getByRole('button', { name: 'Đổi email' })).toHaveCount(0);
  await page.getByLabel('Địa chỉ email đã đăng ký').fill(email);
  await expect(page.getByLabel('Địa chỉ email đã đăng ký')).toHaveValue(email);
});

test('registration handoff retains only a safe return destination', async ({ page }) => {
  await mockRegistration(page);
  await page.goto('/register?returnTo=https%3A%2F%2Fevil.example');
  await fillRegistration(page);
  await page.getByRole('button', { name: 'Tạo tài khoản', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Tiếp tục xác minh email' })).toHaveAttribute(
    'href',
    '/verify-email',
  );
  await page.getByRole('link', { name: 'Tiếp tục xác minh email' }).click();
  await expect(page.getByLabel('Địa chỉ email đã đăng ký')).toHaveValue(email);
  expect(await page.evaluate(() => history.state.usr)).toEqual({ flow: 'verify-email', email });
});

test('a late registration response cannot redirect or replace a newer auth page', async ({
  page,
}) => {
  let complete!: () => void;
  const held = new Promise<void>((resolve) => {
    complete = resolve;
  });
  await page.route('**/api/v1/auth/register', async (route) => {
    await held;
    await route.fulfill({ status: 201, json: { status: 201, data: pendingUser } });
  });
  await page.goto('/register');
  await fillRegistration(page);
  const started = page.waitForRequest('**/api/v1/auth/register');
  await page.getByRole('button', { name: 'Tạo tài khoản', exact: true }).click();
  await started;
  await page.getByRole('link', { name: 'Quay lại đăng nhập', exact: true }).click();
  complete();
  await expect(page.getByRole('heading', { name: 'Chào mừng trở về' })).toBeVisible();
  await expect(page.getByLabel('Địa chỉ email', { exact: true })).toHaveValue('');
  await expect(page.getByRole('link', { name: 'Tiếp tục xác minh email' })).toHaveCount(0);
  await expectNoStoredCredentials(page);
});
