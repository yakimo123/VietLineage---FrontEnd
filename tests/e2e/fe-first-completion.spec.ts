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

test('clan website opens from its own menu and stays signed in after a reload', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await signInAccount(page);
  const menu = page.getByRole('navigation', { name: 'Điều hướng chính' });
  const familyGroup = menu.getByRole('button', { name: 'Gia phả', exact: true });
  await expect(familyGroup).toHaveAttribute('aria-expanded', 'true');
  await expect(menu.getByRole('button', { name: 'Hoạt động dòng họ', exact: true })).toBeVisible();
  await expect(menu.getByRole('button', { name: 'Hộp thư', exact: true })).toBeVisible();
  await expect(menu.getByRole('button', { name: 'Quản lý', exact: true })).toBeVisible();
  await familyGroup.click();
  await expect(menu.getByRole('link', { name: 'Cây gia phả', exact: true })).toHaveCount(0);
  await familyGroup.press('Enter');
  await expect(menu.getByRole('link', { name: 'Cây gia phả', exact: true })).toBeVisible();
  const website = page
    .getByRole('navigation', { name: 'Điều hướng chính' })
    .getByRole('link', { name: 'Website dòng họ', exact: true });
  await website.click();
  await expect(
    page.getByRole('heading', { name: 'Tùy chỉnh trang dòng họ công khai' }),
  ).toBeVisible();
  await expect(website).toHaveAttribute('aria-current', 'page');
  await expect(
    page.locator('aside.desktop-sidebar').getByRole('link', {
      name: 'Quản trị dòng họ',
      exact: true,
    }),
  ).not.toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('navigation', { name: 'Chức năng quản trị' })).toHaveCount(0);
  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'Tùy chỉnh trang dòng họ công khai' }),
  ).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('website-menu-1280x720.png') });
  await page.getByRole('link', { name: 'Quản trị dòng họ', exact: true }).click();
  await expect(
    page
      .getByRole('navigation', { name: 'Chức năng quản trị' })
      .getByRole('link', { name: /Trang công khai|Trang dòng họ|Website/ }),
  ).toHaveCount(0);
  await expect(website).toBeVisible();
  await expect(page.locator('.admin-stat-grid .admin-stat')).toHaveCount(4);
  await expect(page.locator('.admin-quick-grid > a, .admin-quick-grid > button')).toHaveCount(6);
  await page.screenshot({ path: test.info().outputPath('clan-administration-1280x720.png') });
});

test('platform administrator has a separate workspace and versioned local audit', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signInPlatform(page);
  await expect(page.getByRole('heading', { name: 'Quản trị nền tảng', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Cây gia phả', exact: true })).toHaveCount(0);
  const platformTabs = page.getByRole('tablist', { name: 'Khu vực quản trị nền tảng' });
  await expect(platformTabs.getByRole('tab')).toHaveCount(4);
  await expect(page.locator('.platform-metrics')).toBeVisible();
  await page.screenshot({
    path: test.info().outputPath('platform-tabs-1280x720.png'),
    animations: 'disabled',
  });
  const overviewTab = platformTabs.getByRole('tab', { name: 'Tổng quan', exact: true });
  await overviewTab.focus();
  await overviewTab.press('End');
  await expect(
    platformTabs.getByRole('tab', { name: 'Nhật ký nền tảng', exact: true }),
  ).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('link', { name: 'Nhật ký nền tảng', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await page.keyboard.press('Home');
  await expect(overviewTab).toHaveAttribute('aria-selected', 'true');
  await overviewTab.press('ArrowRight');
  const workspaceTab = platformTabs.getByRole('tab', { name: 'Không gian dòng họ', exact: true });
  await expect(workspaceTab).toBeFocused();
  await expect(workspaceTab).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('link', { name: 'Không gian dòng họ', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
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
  await expect(workspaceTab).toHaveAttribute('aria-selected', 'true');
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
      ['Quan hệ & tư liệu', '/family-records'],
      ['Yêu cầu & phản ánh', '/requests'],
    ]) {
      await page
        .getByRole('navigation', { name: 'Điều hướng chính' })
        .getByRole('link', { name: label, exact: true })
        .click();
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect(page.locator('main h1')).toBeVisible();
      if (path === '/subscription') {
        await expect(page.locator('main')).not.toContainText(/vnpay/i);
        await page.getByRole('button', { name: 'Chọn gói này', exact: true }).first().click();
        const checkout = page.getByRole('dialog', { name: 'Đăng ký gói dịch vụ', exact: true });
        await expect(checkout).toBeVisible();
        await expect(checkout).not.toContainText(/vnpay/i);
        await checkout.getByRole('button', { name: 'Đóng hộp thoại gói dịch vụ' }).click();
      }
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
