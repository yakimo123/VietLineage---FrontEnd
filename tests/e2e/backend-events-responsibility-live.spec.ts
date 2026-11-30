import { expect, test } from '@playwright/test';
import {
  assertOwnedLoopback,
  call,
  fixtureEmail,
  register,
  suffixOf,
  uiLogin,
} from '../support/live-backend';
import { go } from '../support/stitch-replay';
import { fillDay } from '../support/date-time';

test.skip(
  process.env.PLAYWRIGHT_EVENT_RESPONSIBILITY_LIVE !== 'true',
  'Opt-in owned loopback H2 and fictional test-mailbox accounts only.',
);
test.use({ viewport: { width: 1280, height: 720 }, trace: 'off', video: 'off', screenshot: 'off' });
test.setTimeout(180_000);

test('real HTTP memorial assignment persists and the coordinator remains a read-only member', async ({
  page,
  browser,
  request,
  baseURL,
}, testInfo) => {
  assertOwnedLoopback(baseURL);
  const email = fixtureEmail(),
    memberEmail = fixtureEmail(),
    password = 'EventCoordinator2026!';
  const owner = await register(request, email, password, 'Owner kiểm thử phân công');
  const member = await register(request, memberEmail, password, 'Thành viên phụ trách giỗ');
  const clanName = `Dòng họ phân công ${suffixOf(email)}`;
  const clan = await call<{ id: number }>(
    request,
    '/clans',
    'POST',
    { name: clanName, code: `DUTY-${suffixOf(email)}` },
    owner.accessToken,
  );
  const invite = await call<{ inviteCode: string }>(
    request,
    '/invitations',
    'POST',
    {
      clanId: clan.id,
      inviterId: owner.user.id,
      inviteeEmail: memberEmail,
      inviteeId: member.user.id,
    },
    owner.accessToken,
  );
  await call(
    request,
    `/invitations/code/${invite.inviteCode}/accept`,
    'POST',
    undefined,
    member.accessToken,
    200,
  );
  await uiLogin(page, email, password, clanName);
  await go(page, '/events/new');
  await page.getByLabel('Tên sự kiện *', { exact: true }).fill('Giỗ kiểm thử người phụ trách');
  await fillDay(page, 'Ngày bắt đầu', '2027-01-20');
  await page.getByLabel('Giờ bắt đầu', { exact: true }).selectOption('08:00');
  await page
    .getByRole('combobox', { name: 'Người phụ trách tổ chức giỗ', exact: true })
    .selectOption(String(member.user.id));
  await page.getByRole('button', { name: 'Lưu nháp', exact: true }).click();
  await expect(page).toHaveURL(/\/events\/\d+\?saved=1$/);
  const eventId = Number(new URL(page.url()).pathname.split('/').at(-1));
  const stored = await call<{ organizerId: number; responsibleUserId: number; version: number }>(
    request,
    `/clans/${clan.id}/events/${eventId}`,
    'GET',
    undefined,
    owner.accessToken,
  );
  expect(stored.organizerId).toBe(owner.user.id);
  expect(stored.responsibleUserId).toBe(member.user.id);
  await page.getByRole('button', { name: 'Công bố sự kiện', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Công bố sự kiện?' })
    .getByRole('button', { name: 'Công bố', exact: true })
    .click();
  await expect(page.locator('.event-information-grid')).toContainText('Thành viên phụ trách giỗ');
  await page.screenshot({ path: testInfo.outputPath('live-owner-coordinator-1280.png') });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const memberPage = await context.newPage();
  try {
    await uiLogin(memberPage, memberEmail, password, clanName);
    await go(memberPage, `/events/${eventId}`);
    await expect(memberPage.locator('.event-information-grid')).toContainText(
      'Thành viên phụ trách giỗ',
    );
    await expect(memberPage.locator(`a[href="/events/${eventId}/edit"]`)).toHaveCount(0);
    await call(
      request,
      `/clans/${clan.id}/events/${eventId}`,
      'PATCH',
      { expectedVersion: 1, responsibleUserId: owner.user.id },
      member.accessToken,
      403,
    );
    await memberPage.screenshot({ path: testInfo.outputPath('live-member-coordinator-1280.png') });
  } finally {
    await context.close();
  }
  await go(page, `/events/${eventId}/edit`);
  await page
    .getByRole('combobox', { name: 'Người phụ trách tổ chức giỗ', exact: true })
    .selectOption(String(owner.user.id));
  await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/events/${eventId}\\?saved=1$`));
  const changed = await call<{ organizerId: number; responsibleUserId: number }>(
    request,
    `/clans/${clan.id}/events/${eventId}`,
    'GET',
    undefined,
    owner.accessToken,
  );
  expect(changed.responsibleUserId).toBe(owner.user.id);
  expect(changed.organizerId).toBe(owner.user.id);
});
