import { expect, test } from '@playwright/test';
import { chooseMainClan, loginApi, stitchContracts, writesOf } from '../support/stitch-api-fixture';

test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'Isolated API-mode contract tests, not live backend ACL evidence.',
);

test('Stitch permissions assign current BE role IDs without promoting labels into ownership', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const state = await stitchContracts(page, true);
  await loginApi(page, '/administration/permissions');
  await chooseMainClan(page);
  await expect(
    page.getByRole('heading', { name: 'Thành viên & phân quyền', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tạo vai trò', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: /Nguyễn Minh Quân Đã liên kết/ }).click();
  await expect(
    page.getByRole('combobox', { name: 'Vai trò trong dòng họ', exact: true }),
  ).toHaveValue('12');
  await page
    .getByRole('combobox', { name: 'Vai trò trong dòng họ', exact: true })
    .selectOption('13');
  await page.getByRole('button', { name: 'Lưu quyền', exact: true }).click();
  await expect(page.getByRole('status')).toContainText(
    'Đã cập nhật quyền hệ thống cho Nguyễn Minh Quân',
  );
  await expect(
    page.getByRole('combobox', { name: 'Vai trò trong dòng họ', exact: true }),
  ).toHaveValue('13');
  expect(writesOf(state)).toEqual([
    { method: 'PUT', path: '/clans/1/members/99/role', query: '', body: { roleId: 13 } },
  ]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)).toBe(
    false,
  );
  await expect
    .poll(() =>
      page.locator('.administration-page').evaluate((node) => node.getBoundingClientRect().width),
    )
    .toBeGreaterThan(650);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await page.screenshot({
    path: testInfo.outputPath('desktop-stitch-role-contract.png'),
    fullPage: true,
  });
  expect(state.unknown).toEqual([]);
});

test('forged administrator login role cannot open protected forms when owner-only probe is denied', async ({
  page,
}) => {
  const state = await stitchContracts(page, false);
  await loginApi(page, '/administration/permissions');
  await chooseMainClan(page);
  await expect(
    page.getByRole('heading', { name: 'Khu vực dành cho quản trị viên dòng họ', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mời thành viên', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Lưu quyền', exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Quản trị dòng họ', exact: true })).toHaveCount(0);
  expect(state.requests.some((request) => request.path === '/clans/1/members')).toBe(true);
  expect(state.requests.some((request) => request.path === '/clans/1/roles')).toBe(false);
  expect(writesOf(state)).toEqual([]);
  expect(state.unknown).toEqual([]);
});

test('owner records a committee term at 1280×720', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const state = await stitchContracts(page, true);
  await loginApi(page, '/administration/permissions');
  await chooseMainClan(page);
  await expect(page.getByRole('columnheader', { name: 'Quyền tài khoản' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Chức vụ ban liên lạc' })).toHaveCount(0);
  await page.getByRole('tab', { name: 'Nhiệm kỳ & chức vụ', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Nhiệm kỳ & chức vụ' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mời thành viên' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Tạo nhiệm kỳ', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Tạo nhiệm kỳ', exact: true });
  await dialog.getByLabel('Tên nhiệm kỳ', { exact: true }).fill('Khóa I');
  await dialog.getByLabel('Ngày bắt đầu: ngày', { exact: true }).fill('01');
  await dialog.getByLabel('Ngày bắt đầu: tháng', { exact: true }).fill('01');
  await dialog.getByLabel('Ngày bắt đầu: năm', { exact: true }).fill('2026');
  await dialog.getByLabel('Ngày kết thúc: ngày', { exact: true }).fill('31');
  await dialog.getByLabel('Ngày kết thúc: tháng', { exact: true }).fill('12');
  await dialog.getByLabel('Ngày kết thúc: năm', { exact: true }).fill('2030');
  await dialog.getByRole('button', { name: 'Lưu nhiệm kỳ' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('Khóa I', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Bản nháp', { exact: true })).toBeVisible();
  expect(writesOf(state).some((call) => call.path === '/clans/1/committee-terms')).toBe(true);
  await page.getByRole('button', { name: 'Thêm người giữ chức', exact: true }).click();
  const appointment = page.getByRole('dialog', { name: 'Thêm người giữ chức', exact: true });
  await appointment
    .getByRole('combobox', { name: 'Hồ sơ gia phả của người giữ chức' })
    .fill('Quân');
  await appointment.getByRole('option', { name: /Nguyễn Minh Quân/ }).click();
  await appointment.getByLabel('Bắt đầu đảm nhiệm: ngày', { exact: true }).fill('01');
  await appointment.getByLabel('Bắt đầu đảm nhiệm: tháng', { exact: true }).fill('02');
  await appointment.getByLabel('Bắt đầu đảm nhiệm: năm', { exact: true }).fill('2026');
  await appointment.getByRole('button', { name: 'Lưu chức vụ', exact: true }).click();
  await expect(appointment).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: 'Đã ghi nhận chức vụ.' })).toBeVisible();
  await expect(
    page.locator('.api-term-box').getByText('Nguyễn Minh Quân', { exact: true }),
  ).toBeVisible();
  expect(
    writesOf(state).some((call) => call.path === '/clans/1/committee-terms/501/appointments'),
  ).toBe(true);
  await page.getByRole('button', { name: 'Bỏ khỏi nhiệm kỳ' }).click();
  const removing = page.getByRole('dialog', { name: 'Bỏ người khỏi nhiệm kỳ nháp?' });
  await expect(removing).toContainText('Hồ sơ gia phả và tài khoản');
  await removing.getByRole('button', { name: 'Bỏ khỏi nhiệm kỳ' }).click();
  await expect(page.getByText('Chưa ghi nhận chức vụ.')).toBeVisible();
  expect(
    writesOf(state).some(
      (call) =>
        call.method === 'DELETE' && call.path === '/clans/1/committee-terms/501/appointments/701',
    ),
  ).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)).toBe(
    false,
  );
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await page.screenshot({
    path: testInfo.outputPath('committee-term-1280x720.png'),
    fullPage: true,
  });
  expect(state.unknown).toEqual([]);
});

test('Stitch onboarding requires a valid explicit clan code and consent before POST', async ({
  page,
}) => {
  const state = await stitchContracts(page, true);
  await loginApi(page, '/join?tab=create');
  const dialog = page.getByRole('dialog', { name: 'Tạo dòng họ mới', exact: true });
  await dialog.getByLabel('Tên dòng họ', { exact: true }).fill('Dòng họ mới');
  const code = dialog.getByRole('textbox', { name: /^Mã dòng họ/ });
  await code.fill('');
  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: 'Tạo dòng họ', exact: true }).click();
  await expect(code).toHaveAttribute('aria-invalid', 'true');
  expect(writesOf(state)).toEqual([]);
  await code.fill('CLAN-NEW-21');
  await dialog.getByRole('button', { name: 'Tạo dòng họ', exact: true }).click();
  await expect(page).toHaveURL(/\/tree$/);
  await expect(
    page.getByRole('heading', { name: 'Lập cây gia phả đầu tiên', exact: true }),
  ).toBeVisible();
  expect(writesOf(state)).toEqual([
    {
      method: 'POST',
      path: '/clans',
      query: '',
      body: {
        name: 'Dòng họ mới',
        code: 'CLAN-NEW-21',
        description: '',
        avatarUrl: '',
        coverUrl: '',
      },
    },
  ]);
  expect(state.unknown).toEqual([]);
});
