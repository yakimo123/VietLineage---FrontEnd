import { expect, test } from '@playwright/test';
import { stitchScreens } from '../../src/app/routes/stitch-screens';
import { registerAccount, signInAccount } from './auth-helpers';

async function enterWorkspace(page: import('@playwright/test').Page) {
  await signInAccount(page);
}

test('36 thiết kế Stitch đều mở được, không vỡ ảnh hoặc tràn viewport', async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' && message.text().includes('VietLineage render error'))
      pageErrors.push(message.text());
  });
  await enterWorkspace(page);
  for (const screen of stitchScreens) {
    // Onboarding designs need an unlinked account, not the seed administrator's connected state.
    const onboardingScreen = screen.id === 28 || screen.id === 33;
    if (onboardingScreen) await registerAccount(page, `stitch-${screen.id}@example.test`);
    await page.goto(screen.path);
    await expect(page.locator('h1').first(), `Screen ${screen.id}: ${screen.path}`).toBeVisible();
    await expect(
      page.getByRole('heading', { name: /^(Không tìm thấy trang|Chưa tìm thấy trang bạn cần)$/ }),
    ).toHaveCount(0);
    await expect(page.getByText('Đã có lỗi xảy ra', { exact: true })).toHaveCount(0);
    await expect(
      page.getByRole('heading', { name: 'Không thể mở nội dung', exact: true }),
    ).toHaveCount(0);
    await page.evaluate(() => document.fonts.ready);
    const sizes = await page.evaluate(() => ({
      width: document.documentElement.clientWidth,
      content: document.documentElement.scrollWidth,
    }));
    expect
      .soft(sizes.content, `${screen.id} ${screen.title}: horizontal overflow`)
      .toBeLessThanOrEqual(sizes.width + 1);
    for (const image of await page.locator('img').all()) {
      if (await image.isVisible()) await image.scrollIntoViewIfNeeded({ timeout: 5_000 });
      await expect(image).toHaveJSProperty('complete', true);
      expect(
        await image.evaluate((element) => (element as HTMLImageElement).naturalWidth),
        `${screen.id}: missing image`,
      ).toBeGreaterThan(0);
    }
    if ([1, 3, 9, 13, 21, 22, 25, 29, 32, 33, 36].includes(screen.id))
      await page.screenshot({ path: test.info().outputPath(`screen-${screen.id}.png`) });
    if (onboardingScreen) await enterWorkspace(page);
  }
  expect(pageErrors).toEqual([]);
});

test('biểu mẫu đăng ký kiểm tra lỗi và không lưu mật khẩu', async ({ page }) => {
  await page.goto('/register');
  await page.getByRole('button', { name: 'Tạo tài khoản', exact: true }).click();
  await expect(page.getByText('Hãy nhập họ và tên.', { exact: true })).toBeVisible();
  await expect(page.getByText('Hãy nhập địa chỉ email.', { exact: true })).toBeVisible();
  await expect(page.getByText('Hãy nhập lại mật khẩu.', { exact: true })).toBeVisible();
  await page.getByLabel('Họ và tên', { exact: true }).fill('Người thử FE');
  await page.getByLabel('Địa chỉ email', { exact: true }).fill('frontend@example.test');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('OnlyTestPass123');
  await page.getByLabel('Xác nhận mật khẩu', { exact: true }).fill('OnlyTestPass123');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Tạo tài khoản', exact: true }).click();
  await expect(page).toHaveURL(/\/join$/);
  await expect(page.getByRole('heading', { name: 'Tham gia dòng họ', exact: true })).toBeVisible();
  const storage = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
  expect(storage).not.toContain('OnlyTestPass123');
});

test('khôi phục chưa kết nối không giả gửi email hoặc đổi mật khẩu', async ({ page }) => {
  await page.goto('/forgot-password');
  await page.getByLabel('Địa chỉ email').fill('frontend@example.test');
  await page.getByRole('button', { name: 'Gửi liên kết khôi phục' }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'Khôi phục qua email chưa được kết nối.' }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Xem màn đặt lại mật khẩu mẫu' })).toHaveCount(0);
  await page.goto('/reset-password');
  await expect(page.getByRole('alert')).toContainText('Thiếu liên kết khôi phục.');
  await page.goto('/reset-password?token=invalid-recovery-token');
  await page.getByLabel('Mật khẩu mới', { exact: true }).fill('OnlyTestPass123');
  await page.getByLabel('Xác nhận mật khẩu mới', { exact: true }).fill('OnlyTestPass123');
  await page.getByRole('button', { name: 'Cập nhật mật khẩu' }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'Mật khẩu chưa được thay đổi.' }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Đã cập nhật mật khẩu' })).toHaveCount(0);
});

test('tạo sự kiện được lưu và mở lại trong danh sách', async ({ page }) => {
  await enterWorkspace(page);
  await page.goto('/events/new');
  await page.getByLabel('Tên sự kiện *', { exact: true }).fill('Ngày đoàn tụ thử nghiệm FE');
  await page.getByLabel('Tên địa điểm *', { exact: true }).fill('Nhà thờ họ mẫu');
  await page.getByRole('button', { name: 'Tạo sự kiện', exact: true }).click();
  await expect(page).toHaveURL(/\/events\/[^/]+$/);
  await expect(
    page.getByRole('heading', { name: 'Ngày đoàn tụ thử nghiệm FE', exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'Ngày đoàn tụ thử nghiệm FE', exact: true }),
  ).toBeVisible();
});

test('thông báo đọc hết được giữ lại sau tải lại', async ({ page }) => {
  await enterWorkspace(page);
  await page.goto('/notifications');
  const markAll = page.getByRole('button', { name: 'Đánh dấu tất cả đã đọc', exact: true });
  await markAll.click();
  await expect(page.getByRole('button', { name: 'Chưa đọc (0)', exact: true })).toBeVisible();
  await page.reload();
  await expect(markAll).toBeDisabled();
});

test('trích lục công khai không tiết lộ ngày sinh chính xác hoặc liên hệ', async ({ page }) => {
  await page.goto('/public/members/vl-an');
  await expect(page.getByRole('heading', { name: 'Nguyễn Đình An', exact: true })).toBeVisible();
  await expect(page.getByText('1992-05-16', { exact: true })).toHaveCount(0);
  await expect(page.getByText('16/05/1992', { exact: true })).toHaveCount(0);
  await expect(
    page.getByText('Ngày sinh và thông tin liên hệ không công khai.', { exact: true }),
  ).toBeVisible();
});
