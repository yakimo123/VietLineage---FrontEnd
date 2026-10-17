import { expect, test, type Page } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test.skip(({ isMobile }) => isMobile, 'FE-first completion is verified on desktop first.');

async function signInPlatform(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Địa chỉ email', { exact: true }).fill('platform@example.test');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('VietLineage2026!');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/platform$/);
}

test('platform administrator has a separate workspace and versioned local audit', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signInPlatform(page);
  await expect(page.getByRole('heading', { name: 'Quản trị nền tảng', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Cây gia phả', exact: true })).toHaveCount(0);
  await page.getByRole('link', { name: 'Không gian dòng họ', exact: true }).click();
  const row = page.getByRole('row').filter({ hasText: 'Dòng họ Trần Phước' });
  await row.getByRole('button', { name: 'Đổi trạng thái', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Xác nhận thay đổi mô phỏng' });
  await dialog
    .getByLabel('Lý do thay đổi', { exact: true })
    .fill('Kiểm tra hoàn tất yêu cầu khởi tạo mô phỏng.');
  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: 'Lưu thay đổi mô phỏng' }).click();
  await expect(dialog).not.toBeVisible();
  await expect(row).toContainText('Đang hoạt động');
  await page.reload();
  await expect(page.getByRole('row').filter({ hasText: 'Dòng họ Trần Phước' })).toContainText(
    'Đang hoạt động',
  );
  await page.getByRole('link', { name: 'Nhật ký nền tảng', exact: true }).click();
  await expect(page.locator('.platform-history')).toContainText('Lê Minh Khôi');
  await expect(page.locator('.platform-history')).toContainText('Kiểm tra hoàn tất');
  await page.goto('/administration/approvals');
  await expect(page).toHaveURL(/\/platform$/);
  await page.screenshot({
    path: test.info().outputPath('platform-overview-1440.png'),
    fullPage: true,
    animations: 'disabled',
  });
});

test('clan administrators cannot open platform console, even by direct URL', async ({ page }) => {
  await signInAccount(page);
  await page.goto('/platform');
  await expect(
    page.getByRole('heading', { name: 'Không có quyền quản trị nền tảng' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Đổi trạng thái' })).toHaveCount(0);
});

for (const width of [1440, 1920]) {
  test(`new FE modules are reachable through navigation and contained at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1080 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await signInAccount(page);
    for (const [label, path] of [
      ['Gói dịch vụ', '/subscription'],
      ['Đóng góp dòng họ', '/donations'],
      ['Hồ sơ gia phả mở rộng', '/family-records'],
      ['Yêu cầu & phản ánh', '/requests'],
    ]) {
      await page
        .getByRole('navigation', { name: 'Điều hướng chính' })
        .getByRole('link', { name: label, exact: true })
        .click();
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect(page.locator('main h1')).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Chưa tìm thấy trang bạn cần' })).toHaveCount(
        0,
      );
      await page.evaluate(() => document.fonts.ready);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      ).toBe(true);
      await page.screenshot({
        path: test.info().outputPath(`${path.slice(1)}-${width}.png`),
        fullPage: true,
      });
    }
  });
}
