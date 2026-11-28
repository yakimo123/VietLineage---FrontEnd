import { expect, test } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test('desktop breadcrumbs and browser titles follow the actual screen and relationship mode', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Desktop-first navigation audit');
  await page.setViewportSize({ width: 1440, height: 960 });
  await signInAccount(page);
  await page.goto('/relationships');
  await page.getByRole('button', { name: 'Tra cứu Đời & Thế hệ', exact: true }).click();
  const breadcrumbs = page.getByRole('navigation', { name: 'Đường dẫn trang', exact: true });
  await expect(page).toHaveTitle('Tra cứu Đời & Thế hệ · VietLineage');
  await expect(breadcrumbs.locator('[aria-current="page"]')).toHaveText('Tra cứu Đời & Thế hệ');
  await breadcrumbs.getByRole('link', { name: 'Tìm kiếm quan hệ', exact: true }).click();
  await expect(page).toHaveURL(/\/relationships$/);
  await expect(page).toHaveTitle('Tìm kiếm quan hệ · VietLineage');
  for (const [path, title] of [
    ['/members/new', 'Thêm thành viên'],
    ['/members/an/edit', 'Cập nhật thành viên'],
    ['/events/gio-to-2026/edit', 'Chỉnh sửa sự kiện'],
    ['/settings/privacy', 'Cài đặt riêng tư'],
  ]) {
    await page.goto(path);
    await expect(breadcrumbs.locator('[aria-current="page"]')).toHaveText(title);
    await expect(page).toHaveTitle(`${title} · VietLineage`);
  }
});

test('desktop authentication switches and OAuth cancellation retain the intended destination', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Desktop-first authentication navigation audit');
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto('/events');
  const destination = '/events';
  const login = `/login?returnTo=${encodeURIComponent(destination)}`;
  const register = `/register?returnTo=${encodeURIComponent(destination)}`;
  await expect(page).toHaveURL(new RegExp('/login\\?returnTo='));
  await expect(page.getByRole('link', { name: 'Facebook', exact: true })).toHaveCount(0);
  {
    const provider = 'Google';
    await page.getByRole('link', { name: provider, exact: true }).click();
    await expect(page).toHaveURL((url) => url.searchParams.get('returnTo') === destination);
    await expect(page).toHaveTitle(`Đăng nhập bằng ${provider} · VietLineage`);
    await page.getByRole('link', { name: 'Hủy', exact: true }).click();
    await expect(page).toHaveURL(login);
    await page.getByRole('link', { name: 'Tạo tài khoản', exact: true }).click();
    await expect(page).toHaveURL(register);
    // The sign-in screen can stay on display while the sign-up screen loads: wait for its link.
    const signUp = page.getByRole('link', { name: provider, exact: true });
    await expect(signUp).toHaveAttribute(
      'href',
      new RegExp(`^/register/${provider.toLowerCase()}`),
    );
    await signUp.click();
    await expect(page).toHaveTitle(`Đăng ký bằng ${provider} · VietLineage`);
    await page.getByRole('link', { name: 'Quay lại đăng ký', exact: true }).click();
    await expect(page).toHaveURL(register);
    await page.getByRole('link', { name: 'Đăng nhập', exact: true }).click();
    await expect(page).toHaveURL(login);
  }
  await page.getByRole('link', { name: 'Quên mật khẩu?', exact: true }).click();
  await page.getByRole('link', { name: 'Quay lại đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(login);
  await page.goto(`/reset-password?returnTo=${encodeURIComponent(destination)}`);
  await page.getByRole('link', { name: 'Yêu cầu liên kết mới', exact: true }).click();
  await expect(page).toHaveURL(`/forgot-password?returnTo=${encodeURIComponent(destination)}`);
  await page.goto(`/verify-email?returnTo=${encodeURIComponent(destination)}`);
  await page.getByRole('link', { name: 'Quay lại đăng nhập', exact: true }).last().click();
  await expect(page).toHaveURL(login);
  await page.getByLabel('Địa chỉ email', { exact: true }).fill('member@example.test');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('VietLineage2026!');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL('/events');
  await expect(page.getByRole('heading', { name: 'Sự kiện dòng họ', exact: true })).toBeVisible();
});

test('desktop breadcrumbs align with centered page content at laptop and full-HD widths', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Desktop-first layout audit');
  await signInAccount(page);
  const home = page
    .getByRole('navigation', { name: 'Đường dẫn trang', exact: true })
    .getByRole('link', { name: 'Bảng điều khiển', exact: true });
  for (const [path, title] of [
    ['/members/new', 'Thêm thành viên'],
    ['/members/an/edit', 'Cập nhật thành viên'],
    ['/events', 'Sự kiện dòng họ'],
  ]) {
    await page.goto(path);
    const heading = page.getByRole('heading', { level: 1, name: title, exact: true });
    for (const width of [1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 1080 });
      const [homeBox, headingBox] = await Promise.all([home.boundingBox(), heading.boundingBox()]);
      expect(homeBox).not.toBeNull();
      expect(headingBox).not.toBeNull();
      expect(
        Math.abs(homeBox!.x - headingBox!.x),
        `${path} at ${width}px: breadcrumb and content left edges`,
      ).toBeLessThanOrEqual(1);
    }
  }
});

test('reading legal documents preserves registration fields and the intended clan', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Desktop-first registration navigation audit');
  const destination = '/families/nguyen-dinh/join';
  const register = `/register?returnTo=${encodeURIComponent(destination)}`;
  await page.goto(register);
  await page.getByLabel('Họ và tên', { exact: true }).fill('Duy Kiểm Thử');
  await page.getByLabel('Địa chỉ email', { exact: true }).fill('duy-legal@example.test');
  for (const title of ['Điều khoản sử dụng', 'Chính sách quyền riêng tư']) {
    const popupPromise = page.waitForEvent('popup');
    await page.getByRole('link', { name: `${title} (mở trong tab mới)`, exact: true }).click();
    const documentPage = await popupPromise;
    await expect(documentPage.getByRole('heading', { name: title, exact: true })).toBeVisible();
    await expect(documentPage).toHaveTitle(`${title} · VietLineage`);
    await documentPage.close();
    await expect(page).toHaveURL(register);
    await expect(page.getByLabel('Họ và tên', { exact: true })).toHaveValue('Duy Kiểm Thử');
    await expect(page.getByLabel('Địa chỉ email', { exact: true })).toHaveValue(
      'duy-legal@example.test',
    );
  }
});
