import { expect, test } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test.beforeEach(({ browserName }, testInfo) => {
  test.skip(browserName !== 'chromium' || testInfo.project.name !== 'chromium', 'Desktop audit');
});

test('privacy and notification screens share saved event/content choices without changing sharing scope', async ({
  page,
}) => {
  await signInAccount(page);
  await page.goto('/settings/privacy');
  await page.getByRole('radio', { name: /^Chia sẻ bằng mã truy cập/ }).check();
  await page.getByRole('checkbox', { name: /^Nhắc lịch sự kiện/ }).uncheck();
  await page.getByRole('checkbox', { name: /^Nội dung mới của dòng họ/ }).uncheck();
  await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
  await expect(
    page.getByText('Đã lưu tùy chọn riêng tư trên trình duyệt này.', { exact: true }),
  ).toBeVisible();
  await page
    .locator('.desktop-sidebar')
    .getByRole('link', { name: 'Thông báo', exact: true })
    .click();
  const eventSwitch = page.getByRole('switch', { name: /^Nhắc lịch sự kiện/ });
  await expect(eventSwitch).not.toBeChecked();
  await expect(page.getByRole('switch', { name: /^Cập nhật đóng góp/ })).not.toBeChecked();
  await page.getByRole('switch', { name: /^Thông báo qua email/ }).check();
  await eventSwitch.check();
  await page.getByRole('button', { name: 'Lưu cài đặt', exact: true }).click();
  await expect(page.getByText('Đã lưu lựa chọn trên trình duyệt.', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Quản lý quyền riêng tư', exact: true }).click();
  await expect(page.getByRole('checkbox', { name: /^Nhắc lịch sự kiện/ })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: /^Nội dung mới của dòng họ/ })).not.toBeChecked();
  await expect(page.getByRole('radio', { name: /^Chia sẻ bằng mã truy cập/ })).toBeChecked();
  await page.reload();
  await expect(page.getByRole('checkbox', { name: /^Nhắc lịch sự kiện/ })).toBeChecked();
  await page.goto('/notifications');
  await expect(page.getByRole('switch', { name: /^Thông báo qua email/ })).toBeChecked();
});

test('failed preference commit keeps both saved screens unchanged and exposes recovery', async ({
  page,
}) => {
  await signInAccount(page);
  await page.goto('/settings/privacy');
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (/^vietlineage\.demo\.v1\.account:.+:preferences$/.test(key))
        throw new DOMException('Quota exceeded', 'QuotaExceededError');
      return original.call(this, key, value);
    };
  });
  await page.getByRole('checkbox', { name: /^Nhắc lịch sự kiện/ }).uncheck();
  await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText(
    'Trình duyệt chưa lưu được tùy chọn. Vui lòng thử lại.',
  );
  await expect(page.getByRole('button', { name: 'Lưu thay đổi', exact: true })).toBeEnabled();
  await page.reload();
  await expect(page.getByRole('checkbox', { name: /^Nhắc lịch sự kiện/ })).toBeChecked();
  await page.goto('/notifications');
  await expect(page.getByRole('switch', { name: /^Nhắc lịch sự kiện/ })).toBeChecked();
});

test('notification preference reversal is clean and desktop full-page states fit at laptop and full HD widths', async ({
  page,
}) => {
  await signInAccount(page);
  await page.goto('/notifications');
  const save = page.getByRole('button', { name: 'Lưu cài đặt', exact: true });
  const events = page.getByRole('switch', { name: /^Nhắc lịch sự kiện/ });
  await expect(save).toBeDisabled();
  await events.uncheck();
  await expect(save).toBeEnabled();
  await events.check();
  await expect(save).toBeDisabled();
  for (const width of [1280, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ['/notifications', '/settings/privacy']) {
      await page.goto(path);
      await expect(page.locator('h1')).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
      await page.screenshot({
        path: test.info().outputPath(`${path.split('/').pop()}-full-${width}.png`),
        fullPage: true,
        animations: 'disabled',
      });
    }
  }
});

test('reduced motion avoids infinite loader rotation and support-dialog movement', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signInAccount(page);
  await page
    .locator('.desktop-sidebar')
    .getByRole('button', { name: 'Hỗ trợ', exact: true })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Hỗ trợ VietLineage', exact: true });
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate((element) => getComputedStyle(element).animationName)).toBe('none');
  const iteration = await page.evaluate(() => {
    const loader = document.createElement('span');
    loader.className = 'spin';
    document.body.append(loader);
    const value = getComputedStyle(loader).animationIterationCount;
    loader.remove();
    return value;
  });
  expect(iteration).toBe('1');
  await page.keyboard.press('Escape');
});
