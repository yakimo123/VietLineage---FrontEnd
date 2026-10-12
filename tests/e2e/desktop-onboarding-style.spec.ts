import { expect, test } from '@playwright/test';
import { registerAccount } from './auth-helpers';

test('desktop onboarding logout is a source-style text action, not a browser-default button', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await registerAccount(page, 'onboarding-style@example.test');
  const logout = page.getByRole('button', { name: 'Đăng xuất', exact: true });
  await expect(logout).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(logout).toHaveCSS('border-top-width', '0px');
  await expect(logout).toHaveCSS('color', 'rgb(138, 100, 27)');
  await logout.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/$/);
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/login\?returnTo=/);
});
