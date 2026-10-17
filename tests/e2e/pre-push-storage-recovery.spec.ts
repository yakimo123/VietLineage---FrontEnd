import { expect, test } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test.use({ viewport: { width: 1440, height: 1000 } });
test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'Desktop-first persisted state recovery');
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('failed request sources show unknown metrics, preserve data and recover to genuine zero', async ({
  page,
}) => {
  await signInAccount(page, 'member@example.test');
  const key = 'vietlineage.demo.v1.corrections:clan:nguyen-dinh';
  await page.evaluate((storageKey) => localStorage.setItem(storageKey, '{broken'), key);
  await page.goto('/requests');
  await expect(page.getByRole('heading', { name: 'Chưa tải được phản ánh' })).toBeVisible();
  await expect(page.locator('.requests-metrics strong')).toHaveText(['—', '—', '0']);
  await expect(page.getByText('Số liệu chưa đầy đủ, không được tính là 0')).toBeVisible();
  expect(await page.evaluate((storageKey) => localStorage.getItem(storageKey), key)).toBe(
    '{broken',
  );
  await page.screenshot({
    path: test.info().outputPath('requests-unavailable-1440.png'),
    fullPage: true,
  });
  // Explicitly repair only this test's fixture; retry must not require a hard reload.
  await page.evaluate((storageKey) => localStorage.removeItem(storageKey), key);
  await page.getByRole('button', { name: 'Thử tải lại số liệu', exact: true }).click();
  await expect(page.locator('.requests-metrics strong')).toHaveText(['0', '0', '0']);
  await expect(page.getByRole('heading', { name: 'Bạn chưa gửi phản ánh' })).toBeVisible();
  await expect(page.getByText('Số liệu chưa đầy đủ, không được tính là 0')).toHaveCount(0);
});

test('platform does not silently replace malformed JSON with sample operational data', async ({
  page,
}) => {
  await page.goto('/login');
  await page.getByLabel('Địa chỉ email', { exact: true }).fill('platform@example.test');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('VietLineage2026!');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/platform$/);
  const key = 'vietlineage.demo.v1.platform.console';
  await page.evaluate((storageKey) => localStorage.setItem(storageKey, '{broken'), key);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Chưa tải được dữ liệu quản trị' })).toBeVisible();
  await expect(
    page.getByText('Bản lưu quản trị không hợp lệ. Dữ liệu chưa bị ghi đè.'),
  ).toBeVisible();
  await expect(page.locator('.platform-metrics')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Đổi trạng thái', exact: true })).toHaveCount(0);
  expect(await page.evaluate((storageKey) => localStorage.getItem(storageKey), key)).toBe(
    '{broken',
  );
  await page.evaluate((storageKey) => localStorage.removeItem(storageKey), key);
  await page.getByRole('button', { name: 'Thử lại', exact: true }).click();
  await expect(page.locator('.platform-metrics strong')).toHaveText(['1', '1', '1']);
  expect(await page.evaluate((storageKey) => localStorage.getItem(storageKey), key)).toBeNull();
});
