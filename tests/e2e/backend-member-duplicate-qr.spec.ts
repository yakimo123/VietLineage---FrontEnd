import { expect, test } from '@playwright/test';
import {
  answer,
  expectPlainWords,
  go,
  paged,
  recording,
  serve,
  signIn,
} from '../support/stitch-replay';

test.skip(process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true', 'API contract fixtures.');
test.use({ viewport: { width: 1280, height: 720 } });

test('new member shows a blood-relation warning when the selected spouse is also a parent', async ({
  page,
}) => {
  const rec = recording('owner');
  const traffic = await serve(page, rec);
  await signIn(page, rec);
  await go(page, '/members/new');
  const spouse = page.getByRole('combobox', { name: 'Vợ/chồng', exact: true });
  await spouse.fill('Lê Đình Hòa');
  await page.getByRole('option', { name: /Lê Đình Hòa/ }).click();
  const father = page.getByRole('combobox', { name: 'Cha', exact: true });
  await father.fill('Lê Đình Hòa');
  await page.getByRole('option', { name: /Lê Đình Hòa/ }).click();
  await expect(page.getByText('Hai người có quan hệ huyết thống trực hệ.')).toBeVisible();
  expect(traffic.writes).toEqual([]);
});

test('name warning is advisory and legacy QR shortcut opens sharing', async ({ page }) => {
  const rec = recording('owner');
  await serve(page, rec, {
    'GET /me/subscription-orders': answer(200, paged([])),
    'GET /family-trees/3/members/9/profile-share': answer(200, {
      version: null,
      active: false,
      fields: [],
      expiresAt: null,
      sharePath: null,
    }),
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
  const name = page.getByLabel('Họ và tên *', { exact: true });
  const before = (await name.boundingBox())!.y;
  await name.fill('Lê Đình Hòa');
  await expect(page.getByLabel('Cảnh báo trùng tên')).toBeVisible();
  // The warning opens under the name and gender: the field being typed in stays put.
  expect((await name.boundingBox())!.y).toBe(before);
  await expectPlainWords(page, 'member form look-alikes');
  await page.getByRole('button', { name: 'Vẫn thêm người mới' }).click();
  await expect(page.getByLabel('Cảnh báo trùng tên')).toHaveCount(0);
  await page.getByLabel('Họ và tên *', { exact: true }).fill('');
  await go(page, '/members/9?clanId=3&treeId=3&qr=1');
  const dialog = page.getByRole('dialog', { name: 'Chia sẻ · Lê Đình Hòa' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Tạo liên kết và QR' })).toBeVisible();
  await expect(dialog.getByLabel('Liên kết hồ sơ', { exact: true })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Đóng', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page).not.toHaveURL(/qr=1/);
});
