import { expect, test } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test.use({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
test.skip(({ isMobile }) => isMobile, 'Desktop concurrent event form regression.');

test('stale event edits never drop invitations or another tab responses and preserve the draft', async ({
  page,
  context,
}) => {
  await signInAccount(page);
  await page.goto('/events/gio-to-2026/edit');
  const title = page.getByLabel('Tên sự kiện *', { exact: true });
  await title.fill('Tên sự kiện chưa lưu vẫn được giữ');
  const other = await context.newPage();
  await signInAccount(other);
  await other.goto('/events/gio-to-2026/participants');
  await other.getByLabel('Thành viên cần mời', { exact: true }).selectOption('minh');
  await other.getByRole('button', { name: 'Thêm người được mời', exact: true }).click();
  await other
    .getByRole('combobox', { name: 'Phản hồi của Nguyễn Đình Minh', exact: true })
    .selectOption('attending');
  await other.getByLabel('Người đi cùng Nguyễn Đình Minh', { exact: true }).fill('2');
  await other.getByRole('button', { name: 'Lưu danh sách', exact: true }).click();
  await expect(other.getByRole('status')).toHaveText('Đã lưu danh sách tham dự.');
  await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('đã thay đổi');
  await expect(page).toHaveURL(/\/events\/gio-to-2026\/edit$/);
  await expect(title).toHaveValue('Tên sự kiện chưa lưu vẫn được giữ');
  await expect(page.getByRole('button', { name: 'Lưu thay đổi', exact: true })).toBeEnabled();
  const saved = await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem('vietlineage.demo.v1.events.state') ?? '{}');
    return state.participants['gio-to-2026'];
  });
  expect(saved).toEqual([
    expect.objectContaining({ memberId: 'minh', response: 'attending', companions: 2 }),
  ]);
  await page.getByRole('link', { name: 'Hủy', exact: true }).click();
  const confirmation = page.getByRole('dialog', { name: 'Rời trang khi chưa lưu?', exact: true });
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole('button', { name: 'Tiếp tục chỉnh sửa', exact: true }).click();
  await expect(title).toHaveValue('Tên sự kiện chưa lưu vẫn được giữ');
});

test('stale event configuration edits do not replace a newer saved title', async ({
  page,
  context,
}) => {
  await signInAccount(page);
  await page.goto('/events/gio-to-2026/edit');
  const title = page.getByLabel('Tên sự kiện *', { exact: true });
  await title.fill('Bản nháp tại tab đầu tiên');
  const other = await context.newPage();
  await signInAccount(other);
  await other.goto('/events/gio-to-2026/edit');
  await other.getByLabel('Tên sự kiện *', { exact: true }).fill('Tên mới đã lưu tại tab thứ hai');
  await other.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
  await expect(other).toHaveURL(/\/events\/gio-to-2026$/);
  await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('đã thay đổi');
  await expect(title).toHaveValue('Bản nháp tại tab đầu tiên');
  expect(
    await page.evaluate(() => {
      const state = JSON.parse(localStorage.getItem('vietlineage.demo.v1.events.state') ?? '{}');
      return state.records.find((event: { id: string }) => event.id === 'gio-to-2026').title;
    }),
  ).toBe('Tên mới đã lưu tại tab thứ hai');
});

test('an event edit preserves newer RSVP responses without falsely rejecting an unchanged invitation set', async ({
  page,
  context,
}) => {
  await signInAccount(page);
  await page.goto('/events/gio-to-2026/participants');
  await page.getByLabel('Thành viên cần mời', { exact: true }).selectOption('minh');
  await page.getByRole('button', { name: 'Thêm người được mời', exact: true }).click();
  await page.getByRole('button', { name: 'Lưu danh sách', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Đã lưu danh sách tham dự.');
  await page.goto('/events/gio-to-2026/edit');
  await page.getByLabel('Tên sự kiện *', { exact: true }).fill('Tên mới giữ phản hồi mới nhất');
  const other = await context.newPage();
  await signInAccount(other);
  await other.goto('/events/gio-to-2026/participants');
  await other
    .getByRole('combobox', { name: 'Phản hồi của Nguyễn Đình Minh', exact: true })
    .selectOption('attending');
  await other.getByLabel('Người đi cùng Nguyễn Đình Minh', { exact: true }).fill('3');
  await other.getByRole('button', { name: 'Lưu danh sách', exact: true }).click();
  await expect(other.getByRole('status')).toHaveText('Đã lưu danh sách tham dự.');
  await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
  await expect(page).toHaveURL(/\/events\/gio-to-2026$/);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Tên mới giữ phản hồi mới nhất', exact: true }),
  ).toBeVisible();
  await expect(page.locator('.event-attendance-total')).toHaveText(
    '4 người đã xác nhận, gồm người đi cùng.',
  );
  expect(
    await page.evaluate(() => {
      const state = JSON.parse(localStorage.getItem('vietlineage.demo.v1.events.state') ?? '{}');
      return state.participants['gio-to-2026'];
    }),
  ).toEqual([expect.objectContaining({ memberId: 'minh', response: 'attending', companions: 3 })]);
});
