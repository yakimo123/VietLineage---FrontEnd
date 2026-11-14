import { expect, test } from '@playwright/test';
import { answer, go, paged, recording, serve, signIn } from '../support/stitch-replay';

test.skip(process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true', 'API contract fixtures.');
test.use({ viewport: { width: 1280, height: 720 } });

test('name warning is advisory and QR contains the scoped profile link', async ({ page }) => {
  const rec = recording('owner');
  await serve(page, rec, {
    'GET /me/subscription-orders': answer(200, paged([])),
    'POST /family-trees/3/members/duplicate-check': answer(200, {
      treeId: 3,
      total: 1,
      candidates: [
        {
          memberId: 9,
          fullName: 'Lê Đình Hòa',
          birthYear: 1960,
          parents: [],
          exactName: true,
          sharedParent: false,
          sameBirthYear: false,
        },
      ],
    }),
  });
  await signIn(page, rec);
  await go(page, '/members/new');
  await page.getByLabel('Họ và tên *', { exact: true }).fill('Lê Đình Hòa');
  await expect(page.getByLabel('Cảnh báo trùng tên')).toBeVisible();
  await page.getByRole('button', { name: 'Vẫn thêm người mới' }).click();
  await expect(page.getByLabel('Cảnh báo trùng tên')).toHaveCount(0);
  await page.getByLabel('Họ và tên *', { exact: true }).fill('');
  await go(page, '/members/9?clanId=3&treeId=3&qr=1');
  const dialog = page.getByRole('dialog', { name: 'Mã QR · Lê Đình Hòa' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('img')).toBeVisible();
  await expect(dialog.getByLabel('Liên kết hồ sơ')).toHaveValue(/\/members\/9\?clanId=3&treeId=3$/);
  await expect(dialog.getByRole('link', { name: 'Tải PNG' })).toHaveAttribute(
    'download',
    'thanh-vien-9-qr.png',
  );
});
