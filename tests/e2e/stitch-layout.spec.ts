import { expect, test } from '@playwright/test';
import { registerAccount, signInAccount } from './auth-helpers';

test('các trang Stitch không tràn ngang và tải đủ ảnh', async ({ page }) => {
  test.setTimeout(60_000);
  await signInAccount(page);
  for (const route of [
    '/',
    '/login',
    '/join',
    '/dashboard',
    '/members',
    '/members/an',
    '/members/new',
    '/tree',
    '/relationships',
    '/relationships?view=generations',
    '/events',
    '/events/gio-to-2026',
    '/heritage',
    '/settings/privacy',
  ]) {
    await page.goto(route);
    await expect(page.locator('h1').first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const sizes = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      document: document.documentElement.scrollWidth,
    }));
    expect(sizes.document, `${route}: document wider than viewport`).toBeLessThanOrEqual(
      sizes.viewport + 1,
    );
    const images = page.locator('img');
    for (const image of await images.all()) {
      // Native lazy images are intentionally not requested until they approach the viewport.
      if (await image.isVisible()) await image.scrollIntoViewIfNeeded();
      await expect(image).toHaveJSProperty('complete', true);
      expect(
        await image.evaluate((element) => (element as HTMLImageElement).naturalWidth),
        `${route}: broken image`,
      ).toBeGreaterThan(0);
    }
    if (['/', '/dashboard', '/events', '/heritage'].includes(route)) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({
        path: test.info().outputPath(`${route === '/' ? 'home' : route.slice(1)}.png`),
        fullPage: false,
      });
    }
  }
});

test('tài khoản mới dùng mã mời để tham gia với quyền thành viên', async ({ page }) => {
  await registerAccount(page);
  await page.getByLabel('Mã mời tham gia').fill('NGUYENDINH-2026');
  await page.getByRole('button', { name: 'Kiểm tra mã mời' }).click();
  await page.getByRole('button', { name: 'Tham gia dòng họ', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Xác nhận tham gia dòng họ' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: 'Xác nhận tham gia', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('heading', { name: 'Chào bạn, Thành viên mới' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Thêm thành viên', exact: true })).toHaveCount(0);
  await expect(page.getByText('Chưa có hồ sơ gia phả liên kết với tài khoản này.')).toBeVisible();
});

test('đổi qua lại tra cứu đời và quan hệ, lưu tùy chọn cục bộ', async ({ page }) => {
  await signInAccount(page);
  await page.goto('/relationships');
  await page.getByRole('button', { name: 'Tra cứu Đời & Thế hệ', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Tra cứu Đời & Thế hệ', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Quan hệ giữa hai người' }).click();
  await expect(page.getByRole('heading', { name: 'Tìm kiếm quan hệ', exact: true })).toBeVisible();
  await page.goto('/settings/privacy');
  await page.getByRole('radio', { name: /^Chia sẻ bằng mã truy cập/ }).check();
  await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Đã lưu tùy chọn riêng tư' }),
  ).toBeVisible();
  await page.reload();
  await expect(page.getByRole('radio', { name: /^Chia sẻ bằng mã truy cập/ })).toBeChecked();
});

test('menu mobile điều hướng được và đóng sau khi chuyển trang', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Menu drawer chỉ hiển thị ở mobile');
  await signInAccount(page);
  await page.getByRole('button', { name: 'Mở menu', exact: true }).click();
  await page
    .getByRole('navigation', { name: 'Điều hướng chính' })
    .getByRole('link', { name: 'Thư viện di sản' })
    .click();
  await expect(page).toHaveURL(/\/heritage$/);
  await expect(page.getByRole('dialog', { name: 'Điều hướng VietLineage' })).not.toBeVisible();
});
