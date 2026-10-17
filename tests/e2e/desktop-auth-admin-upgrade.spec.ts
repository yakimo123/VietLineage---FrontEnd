import { expect, test } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(({ browserName }, testInfo) => {
  test.skip(browserName !== 'chromium' || testInfo.project.name !== 'chromium', 'Desktop audit');
});

test('auth validation focuses the first invalid field and exposes terms and recovery descriptions', async ({
  page,
}, testInfo) => {
  for (const scenario of [
    { path: '/login', submit: 'Đăng nhập', field: '#login-identifier' },
    { path: '/register', submit: 'Tạo tài khoản', field: '#register-full-name' },
    { path: '/forgot-password', submit: 'Gửi liên kết khôi phục', field: '#recovery-email' },
    {
      path: '/reset-password?token=unverified-test-token',
      submit: 'Cập nhật mật khẩu',
      field: '#new-password',
    },
  ]) {
    await page.goto(scenario.path);
    await page.getByRole('button', { name: scenario.submit, exact: true }).click();
    const control = page.locator(scenario.field);
    await expect(control).toBeFocused();
    await expect(control).toHaveAttribute('aria-invalid', 'true');
    const description = await control.getAttribute('aria-describedby');
    expect(description).toBeTruthy();
    await expect(page.locator(`[id="${description}"]`)).toBeVisible();
    if (scenario.path === '/login')
      await page.screenshot({ path: testInfo.outputPath('login-validation-1440.png') });
  }
  await page.goto('/register');
  await page.getByLabel('Họ và tên', { exact: true }).fill('Thành viên kiểm thử');
  await page.getByLabel('Địa chỉ email', { exact: true }).fill('validation@example.test');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('OnlyTestPass123');
  await page.getByLabel('Xác nhận mật khẩu', { exact: true }).fill('OnlyTestPass123');
  await page.getByRole('button', { name: 'Tạo tài khoản', exact: true }).click();
  await expect(page.locator('#register-terms')).toBeFocused();
  await expect(page.locator('#register-terms')).toHaveAttribute(
    'aria-describedby',
    'register-terms-error',
  );
  await expect(page.locator('#register-terms-error')).toBeVisible();
  const reveal = page.getByRole('button', { name: 'Hiện mật khẩu', exact: true });
  await expect(reveal).toHaveAttribute('aria-pressed', 'false');
  await reveal.click();
  await expect(page.getByRole('button', { name: 'Ẩn mật khẩu', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('pending authentication freezes the submitted identity and remember choice', async ({
  page,
}) => {
  await page.goto('/login');
  await page.evaluate(() => {
    const original = crypto.subtle.deriveBits.bind(crypto.subtle);
    crypto.subtle.deriveBits = (algorithm, baseKey, length) =>
      new Promise((resolve, reject) => {
        document.addEventListener(
          'auth-test-release',
          () => {
            original(algorithm, baseKey, length).then(resolve, reject);
          },
          { once: true },
        );
      });
  });
  const identifier = page.getByLabel('Địa chỉ email', { exact: true });
  const password = page.getByLabel('Mật khẩu', { exact: true });
  const remember = page.getByRole('checkbox', { name: 'Ghi nhớ đăng nhập' });
  await identifier.fill('admin@example.test');
  await password.fill('VietLineage2026!');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page.locator('form')).toHaveAttribute('aria-busy', 'true');
  await expect(identifier).toBeDisabled();
  await expect(password).toBeDisabled();
  await expect(remember).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Hiện mật khẩu', exact: true })).toBeDisabled();
  await page.evaluate(() => document.dispatchEvent(new Event('auth-test-release')));
  await expect(page).toHaveURL(/\/dashboard$/);
});

test('email recovery failure remains actionable and never claims delivery in local mode', async ({
  page,
}) => {
  await page.goto('/forgot-password');
  await page.getByLabel('Địa chỉ email', { exact: true }).fill('member@example.test');
  await page.getByRole('button', { name: 'Gửi liên kết khôi phục', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Khôi phục qua email chưa được kết nối');
  await expect(
    page.getByRole('button', { name: 'Gửi liên kết khôi phục', exact: true }),
  ).toBeEnabled();
  await expect(page.getByRole('heading', { name: 'Yêu cầu đã được tiếp nhận' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Quay lại đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test('approval tabs support arrow Home End navigation and filtered empty state recovery', async ({
  page,
}) => {
  await signInAccount(page);
  await page.goto('/administration/approvals');
  const tabs = page.getByRole('tab');
  await tabs.nth(0).focus();
  await page.keyboard.press('ArrowRight');
  await expect(tabs.nth(1)).toBeFocused();
  await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('End');
  await expect(tabs.nth(2)).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(tabs.nth(0)).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(tabs.nth(2)).toBeFocused();
  await page.keyboard.press('Home');
  await expect(tabs.nth(0)).toBeFocused();
  await expect(page.getByRole('tabpanel')).toHaveAttribute(
    'aria-labelledby',
    'approval-tab-pending',
  );
  await page.getByRole('textbox', { name: 'Tìm yêu cầu phê duyệt' }).fill('không-có-yêu-cầu-này');
  await expect(page.getByRole('heading', { name: 'Không có yêu cầu phù hợp' })).toBeVisible();
  await page.getByRole('button', { name: 'Xóa bộ lọc', exact: true }).click();
  await expect(page.getByRole('article').first()).toBeVisible();
});

test('restoring a direct permission produces a clean form and a failed write preserves the editor', async ({
  page,
}) => {
  await signInAccount(page);
  await page.goto('/administration/permissions');
  const editor = page.locator('.admin-permission-editor');
  const save = editor.getByRole('button', { name: 'Lưu thay đổi', exact: true });
  const permission = editor.getByRole('checkbox', {
    name: 'Cập nhật thông tin cơ bản',
    exact: true,
  });
  await expect(save).toBeDisabled();
  await expect(permission).toBeChecked();
  await permission.uncheck();
  await expect(save).toBeEnabled();
  await permission.check();
  await expect(save).toBeDisabled();
  await permission.uncheck();
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.endsWith('.administration'))
        throw new DOMException('Quota exceeded', 'QuotaExceededError');
      return original.call(this, key, value);
    };
  });
  await save.click();
  await expect(editor.getByRole('alert')).toContainText('Không lưu được vào trình duyệt');
  await expect(save).toBeEnabled();
  await expect(permission).not.toBeChecked();
  await editor.getByRole('button', { name: 'Hủy thay đổi', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Bỏ thay đổi chưa lưu?' })
    .getByRole('button', { name: 'Bỏ thay đổi', exact: true })
    .click();
  await expect(permission).toBeChecked();
  await expect(save).toBeDisabled();
});

test('review write failure preserves the decision for retry and Escape restores the opener', async ({
  page,
}, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signInAccount(page);
  await page.goto('/administration/approvals');
  const proposal = page.locator('#proposal-YC-2026-003');
  const opener = proposal.getByRole('button', { name: 'Từ chối', exact: true });
  await opener.click();
  const dialog = page.getByRole('dialog', { name: 'Từ chối yêu cầu', exact: true });
  await expect(dialog).toHaveCSS('transform', 'none');
  await expect(dialog).toHaveCSS('animation-name', 'none');
  await dialog.getByRole('textbox').fill('Cần bổ sung nguồn phả ký rõ ràng hơn.');
  await dialog.getByRole('checkbox').check();
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.endsWith('.administration'))
        throw new DOMException('Quota exceeded', 'QuotaExceededError');
      return original.call(this, key, value);
    };
  });
  await dialog.getByRole('button', { name: 'Xác nhận từ chối', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('Không lưu được vào trình duyệt');
  await expect(dialog.getByRole('textbox')).toHaveValue('Cần bổ sung nguồn phả ký rõ ràng hơn.');
  await expect(dialog.getByRole('button', { name: 'Xác nhận từ chối', exact: true })).toBeEnabled();
  await page.screenshot({ path: testInfo.outputPath('review-write-error-1440.png') });
  await page.keyboard.press('Escape');
  const discardReview = page.getByRole('dialog', { name: 'Bỏ thay đổi chưa lưu?' });
  await expect(discardReview).toBeVisible();
  await discardReview.getByRole('button', { name: 'Bỏ thay đổi', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
  await expect(proposal.getByRole('button', { name: 'Phê duyệt', exact: true })).toBeEnabled();
});

test('privacy controls have concise names and stable focus at both desktop widths', async ({
  page,
}, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signInAccount(page);
  for (const width of [1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto('/settings/privacy');
    const events = page.getByRole('checkbox', { name: 'Nhắc lịch sự kiện', exact: true });
    await events.focus();
    await expect(events).toBeFocused();
    const row = events.locator('xpath=ancestor::label');
    await expect(row).toHaveCSS('outline-style', 'solid');
    await expect(row).toHaveCSS('outline-width', '3px');
    await page.keyboard.press('Space');
    await expect(page.getByRole('button', { name: 'Lưu thay đổi', exact: true })).toBeEnabled();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await page.screenshot({
      path: testInfo.outputPath(`privacy-controls-${width}.png`),
    });
    await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
    await expect(page.locator('.privacy-feedback')).toHaveCSS('animation-name', 'none');
    await expect(page.getByRole('button', { name: 'Lưu thay đổi', exact: true })).toBeDisabled();
  }
});
