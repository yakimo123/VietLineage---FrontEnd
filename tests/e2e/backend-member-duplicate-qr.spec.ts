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

test('name warning is advisory and QR opens the profile sharing controls', async ({ page }) => {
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
    'POST /family-trees/3/members/9/profile-share': answer(200, {
      version: 0,
      active: true,
      fields: ['fullName'],
      expiresAt: null,
      sharePath: '/shared/profiles/' + 'A'.repeat(43),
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
  const consent = dialog.getByRole('checkbox', { name: /Tôi đã được/ });
  if (await consent.count()) await consent.check();
  await dialog.getByRole('button', { name: 'Tạo liên kết và QR' }).click();
  await expect(dialog.getByRole('img', { name: 'Mã QR chia sẻ hồ sơ' })).toBeVisible();
  await expect(dialog.getByLabel('Liên kết chia sẻ công khai')).toHaveValue(
    /\/shared\/profiles\/[A-Za-z0-9_-]{43}$/,
  );
  await expect(dialog.getByRole('link', { name: 'Tải QR PNG' })).toHaveAttribute(
    'download',
    'ho-so-chia-se-qr.png',
  );
  await expectPlainWords(page, 'member QR');
});
