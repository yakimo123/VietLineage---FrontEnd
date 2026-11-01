import { expect, test } from '@playwright/test';
import {
  envelope,
  expectPlainWords,
  go,
  recording,
  serve,
  signIn,
  watchConsole,
} from '../support/stitch-replay';

test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'API-mode member deletion contracts with recorded reads; not live backend evidence.',
);
test.use({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });

test('a profile with family data is not deleted and the owner is pointed to archiving', async ({
  page,
}) => {
  const errors = watchConsole(page);
  const rec = recording('owner');
  const traffic = await serve(page, rec, {
    'DELETE /family-members/9': (route) =>
      route.fulfill({ status: 409, json: envelope(409, null, 'MEMBER_IN_USE') }),
  });
  await signIn(page, rec);
  await go(page, '/members/9');
  await page.getByRole('tab', { name: 'Hồ sơ', exact: true }).click();
  await page.getByRole('button', { name: 'Xóa hẳn hồ sơ' }).click();
  const confirm = page.getByRole('dialog', { name: 'Xóa hẳn hồ sơ này?' });
  await expect(confirm).toContainText('không khôi phục được');
  await confirm.getByRole('button', { name: 'Xóa hẳn' }).click();
  await expect(confirm).toContainText('không xóa hẳn được. Hãy dùng “Lưu trữ hồ sơ” để ẩn hồ sơ.');
  expect(traffic.writes.map((call) => `${call.method} ${call.path}`)).toEqual([
    'DELETE /family-members/9',
  ]);
  await expectPlainWords(page, 'member delete refused');
  expect(errors).toEqual([]);
});

test('a profile created by mistake is deleted, the list says so and the profile does not come back', async ({
  page,
}) => {
  const errors = watchConsole(page);
  const rec = recording('owner');
  const profile = rec.reads['/family-members/9']!;
  let deleted = false;
  const traffic = await serve(page, rec, {
    'DELETE /family-members/9': (route) => {
      deleted = true;
      return route.fulfill({ status: 204 });
    },
    'GET /family-members/9': (route) =>
      deleted
        ? route.fulfill({ status: 404, json: envelope(404, null, 'MEMBER_NOT_FOUND') })
        : route.fulfill({ status: profile.status, json: profile.body }),
  });
  await signIn(page, rec);
  await go(page, '/members/9');
  await page.getByRole('tab', { name: 'Hồ sơ', exact: true }).click();
  await page.getByRole('button', { name: 'Xóa hẳn hồ sơ' }).click();
  await page
    .getByRole('dialog', { name: 'Xóa hẳn hồ sơ này?' })
    .getByRole('button', { name: 'Xóa hẳn' })
    .click();
  await expect(page).toHaveURL(/\/members$/);
  await expect(
    page.getByRole('status').filter({ hasText: 'Đã xóa hẳn hồ sơ Lê Đình Hòa.' }),
  ).toBeVisible();
  const reads = traffic.calls.length;
  // An old link must ask again and say the profile is gone, not show the copy kept from before.
  await go(page, '/members/9');
  await expect(page.getByText('Hồ sơ có thể đã bị xóa')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Lê Đình Hòa' })).toHaveCount(0);
  expect(
    traffic.calls
      .slice(reads)
      .some((call) => call.method === 'GET' && call.path === '/family-members/9'),
  ).toBe(true);
  expect(errors).toEqual([]);
});

test('members do not see the delete action', async ({ page }) => {
  const rec = recording('member');
  await serve(page, rec);
  await signIn(page, rec);
  await go(page, '/members/9');
  await page.getByRole('tab', { name: 'Hồ sơ', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Thông tin gia phả' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Xóa hẳn hồ sơ' })).toHaveCount(0);
});
