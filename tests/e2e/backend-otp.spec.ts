import { expect, test, type Page } from '@playwright/test';

test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'Requires isolated API-mode Vite; intercepted contracts are not live SMTP/backend evidence.',
);

const email = 'recovery@example.test';
const otp = '246810';
const resetToken = 'temporary-reset-capability-test-only';

async function expectNoStoredCapability(page: Page) {
  const stored = await page.evaluate(() =>
    JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage } }),
  );
  expect(stored).not.toContain(resetToken);
  expect(stored).not.toContain(otp);
  expect(page.url()).not.toContain(resetToken);
  expect(page.url()).not.toContain(email);
}

test('email verification validates OTP, handles SMTP failure, then verifies against BE contract', async ({
  page,
}) => {
  let verificationCount = 0;
  let resendAvailable = false;
  await page.route('**/api/v1/auth/resend-verification-otp', (route) => {
    expect(route.request().postDataJSON()).toEqual({ email });
    return route.fulfill({
      status: resendAvailable ? 200 : 503,
      json: resendAvailable ? { status: 200 } : { errorCode: 'MAIL_UNAVAILABLE' },
    });
  });
  await page.route('**/api/v1/auth/verify-email', (route) => {
    verificationCount += 1;
    // V6-8: the server refuses a wrong, expired or used code with a plain 400.
    if (route.request().postDataJSON().otp === '000000')
      return route.fulfill({
        status: 400,
        json: { status: 400, message: 'Invalid verification code', errorCode: 'BAD_REQUEST' },
      });
    expect(route.request().postDataJSON()).toEqual({ email, otp });
    return route.fulfill({ json: { status: 200 } });
  });
  await page.goto('/verify-email?returnTo=%2Ftree');
  await page.getByLabel('Địa chỉ email đã đăng ký').fill(email);
  await page.getByLabel('Mã xác minh 6 chữ số').fill('123');
  await page.getByRole('button', { name: 'Xác minh email', exact: true }).click();
  await expect(page.getByText('Nhập đủ 6 chữ số trong email xác minh.')).toBeVisible();
  expect(verificationCount).toBe(0);
  await expect(page.getByLabel('Mã xác minh 6 chữ số')).toBeFocused();
  await page.getByRole('button', { name: 'Gửi lại mã xác minh', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText(
    'Chưa gửi lại được mã xác minh qua email. Vui lòng thử lại sau.',
  );
  await expect(page.getByText('Email đã được xác minh', { exact: true })).toHaveCount(0);
  resendAvailable = true;
  await page.getByRole('button', { name: 'Gửi lại mã xác minh', exact: true }).click();
  await expect(page.getByRole('button', { name: /Gửi lại sau \d+ giây/ })).toBeDisabled();
  await expect(page.getByRole('status')).toContainText('Nếu tài khoản cần xác minh');
  await page.getByLabel('Mã xác minh 6 chữ số').fill('000000');
  await page.getByRole('button', { name: 'Xác minh email', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Mã xác minh không đúng');
  await page.getByLabel('Mã xác minh 6 chữ số').fill(otp);
  await page.getByRole('button', { name: 'Xác minh email', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Email đã được xác minh' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Đăng nhập tài khoản' })).toHaveAttribute(
    'href',
    '/login?returnTo=%2Ftree',
  );
  expect(verificationCount).toBe(2);
  await expectNoStoredCapability(page);
});

test('recovery uses emailed OTP then an in-memory reset token, with honest failures and password limits', async ({
  page,
}) => {
  let otpAccepted = false;
  let resetCount = 0;
  await page.route('**/api/v1/auth/forgot-password', (route) => {
    expect(route.request().postDataJSON()).toEqual({ email });
    return route.fulfill({ json: { status: 200 } });
  });
  await page.route('**/api/v1/auth/verify-reset-otp', (route) => {
    expect(route.request().postDataJSON()).toEqual({ email, otp });
    return route.fulfill({
      status: otpAccepted ? 200 : 401,
      json: otpAccepted
        ? { status: 200, data: { resetToken, expiresIn: 300 } }
        : { errorCode: 'INVALID_OTP' },
    });
  });
  await page.route('**/api/v1/auth/reset-password', (route) => {
    resetCount += 1;
    expect(route.request().postDataJSON()).toEqual({
      resetToken,
      newPassword: 'NewTestPassword2026!',
    });
    return route.fulfill({ json: { status: 200 } });
  });
  await page.goto('/forgot-password?returnTo=%2Ftree');
  await page.getByLabel('Địa chỉ email đã đăng ký').fill(email);
  await page.getByRole('button', { name: 'Gửi mã khôi phục', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Xác minh mã khôi phục' })).toBeVisible();
  await expect(page.getByRole('status')).toContainText('Nếu email thuộc một tài khoản');
  await expect(page.getByRole('button', { name: /Gửi lại sau \d+ giây/ })).toBeDisabled();
  await page.getByLabel('Mã xác minh 6 chữ số').fill(otp);
  await page.getByRole('button', { name: 'Xác nhận mã khôi phục' }).click();
  await expect(page.getByRole('alert')).toContainText('Thông tin đăng nhập không hợp lệ');
  await expect(page.getByLabel('Mật khẩu mới', { exact: true })).toHaveCount(0);
  otpAccepted = true;
  await page.getByRole('button', { name: 'Xác nhận mã khôi phục' }).click();
  await expect(page.getByRole('heading', { name: 'Tạo mật khẩu mới' })).toBeVisible();
  await expectNoStoredCapability(page);
  await expect(page.locator('body')).not.toContainText(resetToken);
  const tooLongPassword = `Aa1${'b'.repeat(98)}`;
  await page.getByLabel('Mật khẩu mới', { exact: true }).fill(tooLongPassword);
  await page.getByLabel('Xác nhận mật khẩu mới', { exact: true }).fill(tooLongPassword);
  await page.getByRole('button', { name: 'Cập nhật mật khẩu' }).click();
  await expect(page.getByText('Mật khẩu không được quá 100 ký tự.').first()).toBeVisible();
  expect(resetCount).toBe(0);
  await page.getByLabel('Mật khẩu mới', { exact: true }).fill('NewTestPassword2026!');
  await page.getByLabel('Xác nhận mật khẩu mới', { exact: true }).fill('NewTestPassword2026!');
  await page.getByRole('button', { name: 'Cập nhật mật khẩu' }).click();
  await expect(page.getByRole('heading', { name: 'Đã cập nhật mật khẩu' })).toBeVisible();
  expect(resetCount).toBe(1);
  await expectNoStoredCapability(page);
});

test('direct reset ignores URL tokens and expires the server-issued in-memory capability', async ({
  page,
}) => {
  await page.clock.install();
  let resets = 0;
  await page.route('**/api/v1/auth/verify-reset-otp', (route) =>
    route.fulfill({ json: { status: 200, data: { resetToken, expiresIn: 2 } } }),
  );
  await page.route('**/api/v1/auth/reset-password', (route) => {
    resets += 1;
    return route.fulfill({ json: { status: 200 } });
  });
  await page.goto('/reset-password?token=untrusted-url-token');
  await expect(page.getByRole('heading', { name: 'Xác minh mã khôi phục' })).toBeVisible();
  await expect(page.getByLabel('Mật khẩu mới', { exact: true })).toHaveCount(0);
  await page.getByLabel('Địa chỉ email đã đăng ký').fill(email);
  await page.getByLabel('Mã xác minh 6 chữ số').fill(otp);
  await page.getByRole('button', { name: 'Xác nhận mã khôi phục' }).click();
  await expect(page.getByRole('heading', { name: 'Tạo mật khẩu mới' })).toBeVisible();
  await page.clock.fastForward(3_000);
  await expect(page.getByRole('alert')).toContainText('Phiên khôi phục đã hết hạn');
  await expect(page.getByRole('button', { name: 'Cập nhật mật khẩu' })).toBeDisabled();
  await expect(page.getByLabel('Mật khẩu mới', { exact: true })).toBeDisabled();
  expect(resets).toBe(0);
  await expectNoStoredCapability(page);
  await page.getByRole('button', { name: 'Yêu cầu mã khôi phục mới' }).click();
  await expect(page.getByRole('heading', { name: 'Quên mật khẩu?' })).toBeVisible();
});

test('SMTP-unavailable forgot-password never advances or claims a recovery email was sent', async ({
  page,
}) => {
  await page.route('**/api/v1/auth/forgot-password', (route) =>
    route.fulfill({ status: 503, json: { errorCode: 'MAIL_UNAVAILABLE' } }),
  );
  await page.goto('/forgot-password');
  await page.getByLabel('Địa chỉ email đã đăng ký').fill(email);
  await page.getByRole('button', { name: 'Gửi mã khôi phục', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText(
    'Chưa gửi được email đặt lại mật khẩu. Vui lòng thử lại sau.',
  );
  await expect(page.getByRole('heading', { name: 'Quên mật khẩu?' })).toBeVisible();
  await expect(page.getByLabel('Mã xác minh 6 chữ số')).toHaveCount(0);
  await expect(
    page.getByRole('status').filter({ hasText: 'Yêu cầu đã được tiếp nhận' }),
  ).toHaveCount(0);
});
