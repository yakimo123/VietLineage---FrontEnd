import { expect, type Page } from '@playwright/test';

/** Sign in through the product form; never inject or bypass a session. */
export async function signInAccount(page: Page, email = 'admin@example.test', remember = false) {
  await page.goto('/login');
  await submitLoginForm(page, email, remember);
  await expect(page).toHaveURL(/\/dashboard$/);
}

export async function submitLoginForm(page: Page, email: string, remember = false) {
  await page.getByLabel('Địa chỉ email', { exact: true }).fill(email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill('VietLineage2026!');
  if (remember) await page.getByRole('checkbox', { name: 'Ghi nhớ đăng nhập' }).check();
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
}

export async function registerAccount(page: Page, email = 'new-member@example.test') {
  await page.goto('/register');
  await page.getByLabel('Họ và tên', { exact: true }).fill('Thành viên mới');
  await page.getByLabel('Địa chỉ email', { exact: true }).fill(email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill('OnlyTestPass123');
  await page.getByLabel('Xác nhận mật khẩu', { exact: true }).fill('OnlyTestPass123');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Tạo tài khoản', exact: true }).click();
  await expect(page).toHaveURL(/\/join$/);
}
