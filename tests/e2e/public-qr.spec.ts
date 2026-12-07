import { expect, test } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test('mã QR dùng URL công khai và quản lý trạng thái cục bộ', async ({ page }) => {
  await signInAccount(page);
  await page.goto('/members/an/qr');
  const image = page.getByRole('img', {
    name: 'Mã QR dẫn tới hồ sơ công khai Nguyễn Đình An',
    exact: true,
  });
  await expect(image).toBeVisible();
  await expect(image).toHaveAttribute('src', /^data:image\/png;base64,/);
  await expect(page.getByLabel('Liên kết hồ sơ công khai')).toHaveValue(
    /\/public\/members\/vl-an\?v=1$/,
  );
  await page.getByRole('link', { name: 'Xem trước hồ sơ', exact: true }).click();
  await expect(page).toHaveURL(/\/public\/members\/vl-an\?v=1$/);
  await expect(
    page.getByRole('heading', { name: 'Nguyễn Đình An', exact: true, level: 1 }),
  ).toBeVisible();
  await page.goto('/members/an/qr');
  await page.getByRole('button', { name: 'Vô hiệu hóa mã QR', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Xác nhận', exact: true }).click();
  await expect(page.getByText('Mã QR đã vô hiệu hóa', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Xem trước hồ sơ', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: /Hồ sơ chưa được công khai|không khả dụng/i }),
  ).toBeVisible();
  await page.goto('/members/an/qr');
  await page.getByRole('button', { name: 'Bật lại mã QR', exact: true }).click();
  await expect(image).toBeVisible();
});

test('OAuth đăng nhập trực tiếp trên màn login/register, không tạo màn chọn tài khoản giả', async ({
  page,
}) => {
  await page.goto('/login/google');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('button', { name: 'Google', exact: true })).toBeDisabled();
  await page.goto('/register/google');
  await expect(page).toHaveURL(/\/register$/);
  await expect(page.getByRole('button', { name: 'Google', exact: true })).toBeDisabled();
});
