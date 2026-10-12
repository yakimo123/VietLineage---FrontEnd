import { expect, test } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test('content manager can manage events and website drafts without clan-admin genealogy powers', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await signInAccount(page, 'manager@example.test');

  const opener = page.getByRole('button', { name: 'Mở menu', exact: true });
  if (await opener.isVisible()) await opener.click();
  await expect(
    page.getByRole('link', { name: 'Tùy chỉnh trang dòng họ', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Quản trị dòng họ', exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Thêm thành viên', exact: true })).toHaveCount(0);
  if (await page.getByRole('dialog', { name: 'Điều hướng VietLineage' }).isVisible())
    await page.keyboard.press('Escape');

  // Exercise the allowed repository-backed action, not only an unguarded form heading.
  await page.goto('/events/new');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Tạo sự kiện', exact: true }),
  ).toBeVisible();
  await page
    .getByLabel('Tên sự kiện *', { exact: true })
    .fill('Buổi gặp mặt do quản lý nội dung tạo');
  await page.getByLabel('Tên địa điểm *', { exact: true }).fill('Nhà sinh hoạt gia đình mẫu');
  await page.getByRole('button', { name: 'Tạo sự kiện', exact: true }).click();
  await expect(page).toHaveURL(/\/events\/[^/]+$/);
  await page.reload();
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'Buổi gặp mặt do quản lý nội dung tạo',
      exact: true,
    }),
  ).toBeVisible();

  await page.goto('/administration/public-page');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Tùy chỉnh trang dòng họ công khai', exact: true }),
  ).toBeVisible();
  const draftDescription = 'Bản nháp trang dòng họ do quản lý nội dung chuẩn bị trên thiết bị này.';
  const publicDescription = page.getByRole('textbox', {
    name: 'Mô tả ngắn công khai',
    exact: true,
  });
  await publicDescription.fill(draftDescription);
  await page.getByRole('button', { name: 'Lưu bản nháp', exact: true }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Đã lưu bản nháp vào trình duyệt này.' }),
  ).toBeVisible();
  await page.reload();
  await expect(publicDescription).toHaveValue(draftDescription);

  for (const path of [
    '/administration',
    '/administration/approvals',
    '/administration/permissions',
    '/administration/activity',
  ]) {
    await page.goto(path);
    await expect(
      page.getByRole('heading', { name: 'Không có quyền quản trị dòng họ', exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: /Phê duyệt|Bổ sung nhân sự/ })).toHaveCount(0);
  }

  await page.goto('/members/new');
  await expect(
    page.getByRole('heading', { name: 'Không có quyền thêm thành viên', exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel('Họ và tên *', { exact: true })).toHaveCount(0);

  await page.goto('/members/an/edit');
  await expect(
    page.getByRole('heading', { name: 'Không có quyền chỉnh sửa hồ sơ', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Gửi đề xuất chỉnh sửa', exact: true }),
  ).toHaveCount(0);

  // A manager keeps their own linked profile rights, without editing other genealogy records.
  await page.goto('/members/linh/edit');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Cập nhật thành viên', exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel('Họ và tên *', { exact: true })).toHaveValue('Nguyễn Đình Linh');

  await page.goto('/members/an/qr');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Mã QR cá nhân', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tạo lại mã QR', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Vô hiệu hóa mã QR', exact: true })).toBeDisabled();
  await expect(
    page.getByRole('dialog', { name: /Vô hiệu hóa mã QR|Tạo lại mã QR/ }),
  ).not.toBeVisible();

  await page.goto('/members/linh/qr');
  await expect(
    page.getByRole('heading', { name: 'Hồ sơ này chưa có bản công khai', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tạo lại mã QR', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Vô hiệu hóa mã QR', exact: true })).toHaveCount(0);
});
