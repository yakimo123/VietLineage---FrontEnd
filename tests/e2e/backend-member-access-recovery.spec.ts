import { expect, test, type Page } from '@playwright/test';
import {
  answer,
  envelope,
  go,
  paged,
  recording,
  serve,
  signIn,
  watchConsole,
} from '../support/stitch-replay';

/** Fictional intercepted reads; reconnect exercises normal query revalidation, never cache hooks. */
test.skip(process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true', 'Requires API-mode contracts.');
test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });

const rec = recording('owner');

async function openEdit(page: Page) {
  const errors = watchConsole(page);
  const state = { profileStatus: 200, ownerStatus: 200, profileReads: 0, ownerReads: 0 };
  const traffic = await serve(page, rec, {
    'GET /me/subscription-orders': answer(200, paged([])),
    'GET /family-members/9': async (route) => {
      state.profileReads += 1;
      await route.fulfill({
        status: state.profileStatus,
        json:
          state.profileStatus === 200
            ? rec.reads['/family-members/9']!.body
            : envelope(
                state.profileStatus,
                null,
                state.profileStatus === 500 ? 'INTERNAL_ERROR' : 'RESOURCE_NOT_FOUND',
              ),
      });
    },
    'GET /clans/3/members?page=0&size=1': async (route) => {
      state.ownerReads += 1;
      await route.fulfill({
        status: state.ownerStatus,
        json:
          state.ownerStatus === 200
            ? rec.reads['/clans/3/members?page=0&size=1']!.body
            : envelope(state.ownerStatus, null, 'ACCESS_DENIED'),
      });
    },
  });
  await page.addInitScript((id: number) => {
    localStorage.setItem(`vietlineage.api.clan.${id}`, '3');
  }, rec.meta.user.id);
  await signIn(page, rec);
  await go(page, '/members/9/edit');
  const name = page.getByLabel('Họ và tên *', { exact: true });
  await expect(name).toHaveValue('Lê Đình Hòa');
  return { errors, state, traffic, name };
}

async function reconnect(page: Page, milliseconds = 61_000) {
  await page.clock.setFixedTime(new Date(Date.parse(rec.meta.recordedAt) + milliseconds));
  await page.context().setOffline(true);
  await page.context().setOffline(false);
}

for (const status of [403, 404]) {
  test(`a cached edit form and its draft disappear when the profile read is refused with ${status}`, async ({
    page,
  }) => {
    const { errors, state, traffic, name } = await openEdit(page);
    await name.fill('Bản nháp riêng tư chưa lưu');
    const before = state.profileReads;
    state.profileStatus = status;
    await reconnect(page);
    await expect.poll(() => state.profileReads).toBeGreaterThan(before);
    await expect(page.getByRole('alert')).toContainText(
      status === 403 ? 'chưa có quyền' : 'Không tìm thấy',
    );
    await expect(name).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Lưu thay đổi', exact: true })).toHaveCount(0);
    await expect(page.locator('main')).not.toContainText('Bản nháp riêng tư chưa lưu');
    await expect(page.locator('main')).not.toContainText('Lê Đình Hòa');
    if (status === 403)
      await page.screenshot({ path: test.info().outputPath('profile-denied.png'), fullPage: true });

    state.profileStatus = 200;
    await page.getByRole('button', { name: 'Thử lại', exact: true }).click();
    await expect(name).toHaveValue('Lê Đình Hòa');
    await expect(page.getByRole('button', { name: 'Lưu thay đổi', exact: true })).toBeEnabled();
    expect(traffic.writes).toEqual([]);
    expect(traffic.misses).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test('a temporary profile re-read failure preserves the typed draft and never saves it automatically', async ({
  page,
}) => {
  const { errors, state, traffic, name } = await openEdit(page);
  await name.fill('Bản nháp cần giữ khi mạng lỗi');
  state.profileStatus = 500;
  const before = state.profileReads;
  await reconnect(page);
  await expect.poll(() => state.profileReads).toBeGreaterThan(before);
  await expect(name).toHaveValue('Bản nháp cần giữ khi mạng lỗi');

  state.profileStatus = 200;
  const failedReads = state.profileReads;
  await reconnect(page, 122_000);
  await expect.poll(() => state.profileReads).toBeGreaterThan(failedReads);
  await expect(name).toHaveValue('Bản nháp cần giữ khi mạng lỗi');
  expect(traffic.writes).toEqual([]);
  expect(traffic.misses).toEqual([]);
  expect(errors).toEqual([]);
});

test('losing ownership alone switches to a proposal while an authorized profile remains readable', async ({
  page,
}) => {
  const { errors, state, traffic, name } = await openEdit(page);
  await name.fill('Thay đổi cần quản trị viên xét duyệt');
  state.ownerStatus = 403;
  const before = state.ownerReads;
  await reconnect(page);
  await expect.poll(() => state.ownerReads).toBeGreaterThan(before);
  await expect(
    page.getByRole('heading', { name: 'Đề xuất cập nhật hồ sơ', exact: true }),
  ).toBeVisible();
  await expect(name).toHaveValue('Thay đổi cần quản trị viên xét duyệt');
  await expect(page.getByRole('button', { name: 'Lưu thay đổi', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Gửi đề xuất', exact: true })).toBeVisible();
  expect(traffic.writes).toEqual([]);
  expect(traffic.misses).toEqual([]);
  expect(errors).toEqual([]);
});
