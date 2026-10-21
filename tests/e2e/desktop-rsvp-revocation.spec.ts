import { expect, test } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test.use({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
test.skip(({ isMobile }) => isMobile, 'Desktop RSVP access and schedule revocation regression.');
// The demo ceremony is dated 18/10/2026; pin "today" before it so RSVP starts open on any run day.
test.beforeEach(async ({ context }) => {
  await context.clock.setFixedTime(new Date('2026-10-12T09:00:00+07:00'));
});

test('a stale private-event tab cannot restore a revoked invitation by submitting RSVP', async ({
  page,
  context,
}) => {
  await signInAccount(page);
  await page.goto('/events/gio-to-2026/edit');
  await page
    .getByRole('combobox', { name: 'Ai có thể xem sự kiện này?', exact: true })
    .selectOption('private');
  await page.getByRole('checkbox', { name: /Nguyễn Đình Hùng/ }).check();
  await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
  await expect(page).toHaveURL(/\/events\/gio-to-2026$/);
  const member = await context.newPage();
  await signInAccount(member, 'member@example.test');
  await member.goto('/events/gio-to-2026');
  await expect(
    member.getByRole('button', { name: 'Lưu phản hồi tham dự', exact: true }),
  ).toBeEnabled();
  await page.goto('/events/gio-to-2026/edit');
  await page.getByRole('checkbox', { name: /Nguyễn Đình Hùng/ }).uncheck();
  await page.getByRole('checkbox', { name: /Nguyễn Đình Hà/ }).check();
  await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
  await expect(page).toHaveURL(/\/events\/gio-to-2026$/);
  await member.getByRole('button', { name: 'Lưu phản hồi tham dự', exact: true }).click();
  await expect(
    member.getByRole('heading', { name: 'Không tìm thấy sự kiện', exact: true }),
  ).toBeVisible();
  expect(
    await member.evaluate(() => {
      const state = JSON.parse(localStorage.getItem('vietlineage.demo.v1.events.state') ?? '{}');
      return state.participants['gio-to-2026'];
    }),
  ).toEqual([expect.objectContaining({ memberId: 'ha', response: 'pending', companions: 0 })]);
});

test('a stale event tab cannot save RSVP after an organizer changes the schedule to the past', async ({
  page,
  context,
}) => {
  await signInAccount(page);
  const member = await context.newPage();
  await signInAccount(member, 'member@example.test');
  await member.goto('/events/gio-to-2026');
  await expect(
    member.getByRole('button', { name: 'Lưu phản hồi tham dự', exact: true }),
  ).toBeEnabled();
  await page.goto('/events/gio-to-2026/edit');
  await page.getByLabel('Ngày bắt đầu *', { exact: true }).fill('2026-10-01');
  await page.getByLabel('Ngày kết thúc *', { exact: true }).fill('2026-10-01');
  await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
  await expect(page).toHaveURL(/\/events\/gio-to-2026$/);
  await member.getByRole('button', { name: 'Lưu phản hồi tham dự', exact: true }).click();
  await expect(member.locator('.event-feedback-error')).toContainText('đã đóng');
  await expect(member.locator('.event-feedback-success')).toHaveCount(0);
  await expect(
    member.getByRole('button', { name: 'Lưu phản hồi tham dự', exact: true }),
  ).toBeDisabled();
  expect(
    await member.evaluate(() => {
      const state = JSON.parse(localStorage.getItem('vietlineage.demo.v1.events.state') ?? '{}');
      return state.participants['gio-to-2026'];
    }),
  ).toEqual([]);
});
