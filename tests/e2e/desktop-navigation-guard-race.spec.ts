import { expect, test } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test.use({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
test('a second sidebar navigation supersedes a slow route after the user confirmed discarding the old draft', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'chromium', 'Desktop guard race');
  await signInAccount(page);
  await page.goto('/notifications');
  await page.getByRole('switch', { name: /Nhắc lịch sự kiện/ }).uncheck();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    /(?:\/assets\/PrivacyPage-[^/]+\.js|\/src\/features\/settings\/PrivacyPage\.tsx)(?:\?.*)?$/,
    async (route) => {
      await gate;
      await route.continue();
    },
  );
  try {
    await page.getByRole('link', { name: 'Quản lý quyền riêng tư', exact: true }).click();
    await page
      .getByRole('dialog', { name: 'Rời trang khi chưa lưu?' })
      .getByRole('button', { name: 'Bỏ thay đổi', exact: true })
      .click();
    await expect(page).toHaveURL(/\/settings\/privacy$/);
    await page.getByRole('link', { name: 'Thông báo', exact: true }).click();
    await expect(page).toHaveURL(/\/notifications$/);
    await expect(page.locator('.unsaved-changes-dialog')).not.toBeVisible();
  } finally {
    release();
  }
  await expect(page.getByRole('heading', { name: 'Cài đặt thông báo', exact: true })).toBeVisible();
  await expect(page.getByRole('switch', { name: /Nhắc lịch sự kiện/ })).toBeChecked();
});
