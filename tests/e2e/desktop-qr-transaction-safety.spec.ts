import { expect, test } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test.use({ viewport: { width: 1440, height: 1000 } });
test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'Desktop QR transaction safety');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signInAccount(page);
  await page.goto('/members/an');
  await page.getByRole('link', { name: 'Mã QR', exact: true }).click();
  await expect(page).toHaveURL(/\/members\/an\/qr$/);
});

test('a paused QR change stays visible and blocks close, reload and navigation until it completes', async ({
  page,
  context,
}) => {
  await page.getByRole('button', { name: 'Vô hiệu hóa mã QR', exact: true }).click();
  const confirmation = page.getByRole('dialog', { name: 'Vô hiệu hóa mã QR?', exact: true });
  try {
    await context.setOffline(true);
    await page.waitForFunction(() => !navigator.onLine);
    await confirmation.getByRole('button', { name: 'Xác nhận', exact: true }).click();
    await expect(
      confirmation.getByRole('button', { name: 'Đang cập nhật…', exact: true }),
    ).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(confirmation).toBeVisible();
    await expect(confirmation.getByRole('button', { name: 'Hủy', exact: true })).toBeDisabled();
    await expect(confirmation).toContainText('chờ kết nối');
    expect(
      await page.evaluate(() =>
        window.dispatchEvent(new Event('beforeunload', { cancelable: true })),
      ),
    ).toBe(false);
    await page.evaluate(() => window.history.back());
    const pendingWarning = page.getByRole('dialog', { name: 'Đang lưu thay đổi' });
    await expect(pendingWarning).toBeVisible();
    await pendingWarning.getByRole('button', { name: 'Tiếp tục chỉnh sửa' }).click();
    await expect(page).toHaveURL(/\/members\/an\/qr$/);
  } finally {
    await context.setOffline(false);
  }
  await expect(confirmation).not.toBeVisible();
  await expect(page.locator('.member-qr-disabled')).toContainText('Mã QR đã vô hiệu hóa');
  expect(
    await page.evaluate(() =>
      window.dispatchEvent(new Event('beforeunload', { cancelable: true })),
    ),
  ).toBe(true);
});

test('same-task repeated QR confirmation creates only one new version', async ({
  page,
  context,
}) => {
  await page.getByRole('button', { name: 'Tạo lại mã QR', exact: true }).click();
  const confirmation = page.getByRole('dialog', { name: 'Tạo lại mã QR?', exact: true });
  try {
    await context.setOffline(true);
    await page.waitForFunction(() => !navigator.onLine);
    await confirmation
      .getByRole('button', { name: 'Xác nhận', exact: true })
      .evaluate((button: HTMLButtonElement) => {
        button.click();
        button.click();
        button.click();
      });
  } finally {
    await context.setOffline(false);
  }
  await expect(confirmation).not.toBeVisible();
  await expect(page.locator('.member-qr-card header')).toContainText('Phiên bản 2');
  const state = await page.evaluate(
    () => JSON.parse(localStorage.getItem('vietlineage.demo.v1.public-qr-state')!)['vl-an'],
  );
  expect(state).toMatchObject({ version: 2, active: true });
});

test('a failed QR write shows its error in the dialog and retries exactly once', async ({
  page,
}) => {
  await page.getByRole('button', { name: 'Tạo lại mã QR', exact: true }).click();
  const confirmation = page.getByRole('dialog', { name: 'Tạo lại mã QR?', exact: true });
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    (window as Window & { restoreQrStorage?: () => void }).restoreQrStorage = () => {
      Storage.prototype.setItem = original;
    };
    Storage.prototype.setItem = function (key, value) {
      if (key.endsWith('.public-qr-state'))
        throw new DOMException('Quota exceeded', 'QuotaExceededError');
      return original.call(this, key, value);
    };
  });
  await confirmation.getByRole('button', { name: 'Xác nhận', exact: true }).click();
  await expect(confirmation.getByRole('alert')).toContainText('Không lưu được trạng thái QR');
  await expect(confirmation.getByRole('button', { name: 'Xác nhận', exact: true })).toBeEnabled();
  await expect(page.locator('.member-qr-card header')).toContainText('Phiên bản 1');
  await page.evaluate(() =>
    (window as Window & { restoreQrStorage?: () => void }).restoreQrStorage?.(),
  );
  await confirmation.getByRole('button', { name: 'Xác nhận', exact: true }).click();
  await expect(confirmation).not.toBeVisible();
  await expect(page.locator('.member-qr-card header')).toContainText('Phiên bản 2');
});
