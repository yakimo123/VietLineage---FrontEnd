import { expect, test } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test.use({ viewport: { width: 1440, height: 1000 } });
test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'Desktop proposal source recovery');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signInAccount(page, 'member@example.test');
});

test('unreadable canonical proposal source is unknown rather than zero and recovers through retry', async ({
  page,
}) => {
  const key = 'vietlineage.demo.v1.member-state';
  await page.evaluate((storageKey) => localStorage.setItem(storageKey, '{broken'), key);
  await page.goto('/requests');
  await expect(page.locator('.requests-metrics strong')).toHaveText(['—', '—', '—']);
  await expect(
    page.getByText('Số liệu chưa đầy đủ, không được tính là 0', { exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Đề xuất chỉnh sửa', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Chưa tải được đề xuất', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(/Bản lưu dữ liệu thành viên không hợp lệ \(member-state\)/),
  ).toBeVisible();
  expect(await page.evaluate((storageKey) => localStorage.getItem(storageKey), key)).toBe(
    '{broken',
  );
  await expect(page.getByRole('button', { name: 'Gửi phản ánh', exact: true })).toBeDisabled();
  // Repair this test's fixture deliberately. The app must never silently replace corrupt data.
  await page.evaluate(
    (storageKey) =>
      localStorage.setItem(storageKey, JSON.stringify({ updates: [], proposals: [] })),
    key,
  );
  await page.getByRole('button', { name: 'Thử tải lại số liệu', exact: true }).click();
  await expect(page.locator('.requests-metrics strong')).toHaveText(['0', '0', '0']);
  await expect(page.getByRole('button', { name: 'Gửi phản ánh', exact: true })).toBeEnabled();
  await expect(
    page.getByRole('heading', { name: 'Bạn chưa gửi đề xuất chỉnh sửa', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('Số liệu chưa đầy đủ, không được tính là 0', { exact: true }),
  ).toHaveCount(0);
  expect(await page.evaluate((storageKey) => localStorage.getItem(storageKey), key)).toBe(
    '{"updates":[],"proposals":[]}',
  );
});

test('invalid legacy proposals do not become zero, while valid canonical state ignores obsolete corruption', async ({
  page,
}) => {
  const canonicalKey = 'vietlineage.demo.v1.member-state';
  const legacyKey = 'vietlineage.demo.v1.member-proposals';
  await page.evaluate(
    ({ canonical, legacy }) => {
      localStorage.removeItem(canonical);
      localStorage.setItem(legacy, 'null');
    },
    { canonical: canonicalKey, legacy: legacyKey },
  );
  await page.goto('/requests');
  await expect(page.locator('.requests-metrics strong')).toHaveText(['—', '—', '—']);
  await page.getByRole('button', { name: 'Đề xuất chỉnh sửa', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Chưa tải được đề xuất', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(/Bản lưu dữ liệu thành viên không hợp lệ \(member-proposals\)/),
  ).toBeVisible();
  expect(await page.evaluate((storageKey) => localStorage.getItem(storageKey), legacyKey)).toBe(
    'null',
  );
  expect(
    await page.evaluate((storageKey) => localStorage.getItem(storageKey), canonicalKey),
  ).toBeNull();
  await page.evaluate(
    (storageKey) =>
      localStorage.setItem(storageKey, JSON.stringify({ updates: [], proposals: [] })),
    canonicalKey,
  );
  await page.getByRole('button', { name: 'Thử tải lại số liệu', exact: true }).click();
  await expect(page.locator('.requests-metrics strong')).toHaveText(['0', '0', '0']);
  await expect(page.getByRole('button', { name: 'Gửi phản ánh', exact: true })).toBeEnabled();
  await expect(
    page.getByRole('heading', { name: 'Bạn chưa gửi đề xuất chỉnh sửa', exact: true }),
  ).toBeVisible();
  expect(await page.evaluate((storageKey) => localStorage.getItem(storageKey), legacyKey)).toBe(
    'null',
  );
});

test('an unavailable member picker explains the disabled report action and can recover independently', async ({
  page,
}) => {
  const key = 'vietlineage.demo.v1.members';
  await page.evaluate((storageKey) => localStorage.setItem(storageKey, '{broken'), key);
  await page.goto('/requests');
  await expect(page.locator('.requests-metrics strong')).toHaveText(['0', '0', '0']);
  await expect(
    page.getByText('Chưa tải được hồ sơ để gửi phản ánh', { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Gửi phản ánh', exact: true })).toBeDisabled();
  expect(await page.evaluate((storageKey) => localStorage.getItem(storageKey), key)).toBe(
    '{broken',
  );
  await page.evaluate((storageKey) => localStorage.removeItem(storageKey), key);
  await page.getByRole('button', { name: 'Thử tải lại hồ sơ', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Gửi phản ánh', exact: true })).toBeEnabled();
  await expect(page.getByText('Chưa tải được hồ sơ để gửi phản ánh', { exact: true })).toHaveCount(
    0,
  );
});
