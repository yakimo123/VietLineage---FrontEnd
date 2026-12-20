import { expect, test, type Page } from '@playwright/test';
import {
  apiLogin,
  assertOwnedLoopback,
  call,
  fixtureEmail,
  register,
  suffixOf,
  uiLogin,
  uiLogout,
} from '../support/live-backend';
import { expectNoSideScroll, go } from '../support/stitch-replay';

test.skip(
  process.env.PLAYWRIGHT_BACKEND_LIVE !== 'true',
  'Opt-in isolated loopback H2 backend only; creates fictional clan/account/website records.',
);
test.use({
  trace: 'off',
  video: 'off',
  screenshot: 'off',
  viewport: { width: 1440, height: 1000 },
});
test.setTimeout(240_000);
const password = 'NativeWebsiteTest2026!';
test.beforeAll(({ baseURL }) => assertOwnedLoopback(baseURL));

/** One row of the post list in the clan page editor. */
const postRow = (page: Page, title: string) =>
  page.locator('.api-post-list > li').filter({ has: page.getByRole('heading', { name: title }) });

async function publishPost(page: Page, title: string, again = false) {
  await postRow(page, title)
    .getByRole('button', { name: again ? 'Đăng lại' : 'Đăng bài' })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Đăng bài cho thành viên' });
  const confirm = dialog.getByRole('button', { name: 'Đăng bài' });
  await expect(confirm).toBeDisabled();
  await dialog.getByRole('checkbox', { name: /Tôi đã đọc lại bài/ }).check();
  await confirm.click();
  await expect(dialog).toHaveCount(0);
  await expect(postRow(page, title).getByRole('button', { name: 'Ẩn bài' })).toBeVisible();
}

test('the owner invites, publishes the clan page and a post; the invitee joins, reads them and gets a title', async ({
  page,
  request,
}) => {
  const ownerEmail = fixtureEmail();
  const memberEmail = fixtureEmail();
  const suffix = suffixOf(ownerEmail);
  const owner = await register(request, ownerEmail, password, 'Chủ trang dòng họ thử riêng');
  const invitee = await register(request, memberEmail, password, 'Thành viên được mời thử riêng');
  const clan = await call<{ id: number; name: string }>(
    request,
    '/clans',
    'POST',
    {
      name: `Dòng họ website ${suffix}`,
      code: `CW-${suffix}`,
      description: 'Bản thử riêng cho FE–BE, không thay dữ liệu trình diễn.',
    },
    owner.accessToken,
  );

  // Owner: invitation code from the permissions screen.
  await uiLogin(page, ownerEmail, password, clan.name);
  await go(page, '/administration/permissions');
  await page
    .getByRole('button', { name: /Mời thành viên|Mời thêm/ })
    .first()
    .click();
  const invite = page.getByRole('dialog', { name: 'Mời thành viên tham gia' });
  await invite.getByLabel('Email người được mời').fill(memberEmail);
  await invite.getByRole('button', { name: 'Tạo lời mời' }).click();
  const code = (await invite.locator('.api-invite-code code').innerText()).trim();
  expect(code).toMatch(/^[A-Z0-9-]{6,}$/);
  await invite.getByRole('button', { name: 'Xong' }).click();

  // Owner: create and publish the clan page, then one post through its whole life.
  await go(page, '/administration/public-page');
  await page.getByLabel(/^Tên trang/).fill('Nơi lưu giữ ký ức gia đình');
  await page.getByLabel(/^Lời giới thiệu/).fill('Nội dung trang nội bộ lưu bởi máy BE thật.');
  await page.getByLabel('Địa chỉ trang').fill(`dong-ho-${suffix}`);
  // The server checks the address once typing pauses.
  await expect(page.locator('.api-slug-status')).toHaveText('Đường dẫn còn trống.');
  await page.getByRole('button', { name: 'Tạo trang dòng họ' }).click();
  await expect(page.getByText('Chưa xuất bản', { exact: true })).toBeVisible();
  // Now the address is taken: free ones are offered, never the taken one, and only the owner
  // may ask (the invitee is not even a member yet).
  const checkPath = `/clans/${clan.id}/website/suggest-slug?desiredSlug=dong-ho-${suffix}`;
  const check = await call<{ baseSlug: string; available: boolean; suggestions: string[] }>(
    request,
    checkPath,
    'GET',
    undefined,
    owner.accessToken,
  );
  expect(check.baseSlug).toBe(`dong-ho-${suffix}`);
  expect(check.available).toBe(false);
  expect(check.suggestions.length).toBeGreaterThan(0);
  expect(check.suggestions).not.toContain(`dong-ho-${suffix}`);
  await call(request, checkPath, 'GET', undefined, invitee.accessToken, 403);
  await page.getByRole('button', { name: 'Xuất bản cho thành viên' }).click();
  const publishSite = page.getByRole('dialog', { name: 'Xuất bản trang dòng họ?', exact: true });
  await expect(publishSite.getByRole('button', { name: 'Xuất bản', exact: true })).toBeDisabled();
  await publishSite.getByRole('checkbox').check();
  await publishSite.getByRole('button', { name: 'Xuất bản', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Gỡ xuất bản' })).toBeVisible();

  await page.getByRole('button', { name: 'Viết bài mới' }).click();
  const composer = page.getByRole('dialog', { name: 'Viết bài mới' });
  await composer.getByLabel(/^Tiêu đề/).fill('Ngày đoàn viên kiểm thử');
  await composer
    .getByRole('textbox', { name: /^Nội dung/ })
    .fill('Bản ghi gốc, không chạy <script> hoặc HTML tùy ý.');
  await composer.getByRole('button', { name: 'Lưu bản nháp' }).click();
  await expect(composer).toHaveCount(0);
  await publishPost(page, 'Ngày đoàn viên kiểm thử');
  // A published post is hidden first, edited, then published again.
  await postRow(page, 'Ngày đoàn viên kiểm thử').getByRole('button', { name: 'Sửa' }).click();
  await page
    .getByRole('dialog', { name: 'Sửa bài đang hiển thị?' })
    .getByRole('button', { name: 'Ẩn bài và sửa' })
    .click();
  const editor = page.getByRole('dialog', { name: 'Sửa bài viết' });
  await editor.getByLabel(/^Tiêu đề/).fill('Ngày đoàn viên đã chỉnh sửa');
  await editor.getByRole('button', { name: 'Lưu bản nháp' }).click();
  await expect(editor).toHaveCount(0);
  // Saving an edit turns the post back into a draft on the server.
  await publishPost(page, 'Ngày đoàn viên đã chỉnh sửa');
  // Hidden without editing, it comes back with "Đăng lại".
  await postRow(page, 'Ngày đoàn viên đã chỉnh sửa')
    .getByRole('button', { name: 'Ẩn bài' })
    .click();
  const hide = page.getByRole('dialog').filter({ hasText: 'Ẩn bài viết khỏi trang dòng họ?' });
  await hide.getByRole('button', { name: 'Ẩn bài', exact: true }).click();
  await expect(hide).toHaveCount(0);
  await publishPost(page, 'Ngày đoàn viên đã chỉnh sửa', true);
  await uiLogout(page);

  // Invitee: join with the code, then read the page and the post as a member.
  await uiLogin(page, memberEmail, password);
  await go(page, `/join?code=${encodeURIComponent(code)}`);
  const found = page.getByRole('region', { name: 'Lời mời tìm thấy' });
  // The BE gives a non-member no clan name: the invitation carries only `clanId` and
  // GET /clans/{id} is 404 until they join (BE b6df026), so the card keeps its generic title.
  await expect(
    found.getByRole('heading', { name: 'Dòng họ trên VietLineage', exact: true }),
  ).toBeVisible();
  await expect(found.getByText(`Mời ${memberEmail} tham gia`)).toBeVisible();
  await found.getByRole('button', { name: 'Tham gia dòng họ' }).click();
  const accept = page.getByRole('dialog', { name: 'Xác nhận tham gia dòng họ' });
  await accept.getByRole('checkbox').check();
  await accept.getByRole('button', { name: 'Xác nhận tham gia' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(
    page.locator('aside.desktop-sidebar').getByRole('button', { name: new RegExp(clan.name) }),
  ).toBeVisible();
  await go(page, '/website');
  await expect(
    page.getByRole('heading', { name: 'Nơi lưu giữ ký ức gia đình', level: 1 }),
  ).toBeVisible();
  await page.getByRole('link', { name: /Ngày đoàn viên đã chỉnh sửa.*Đọc bài/ }).click();
  await expect(
    page.getByRole('heading', { name: 'Ngày đoàn viên đã chỉnh sửa', level: 1 }),
  ).toBeVisible();
  await expect(page.getByText('Bản ghi gốc, không chạy <script> hoặc HTML tùy ý.')).toBeVisible();
  await expect(
    page.locator('aside.desktop-sidebar').getByRole('link', { name: 'Quản trị dòng họ' }),
  ).toHaveCount(0);
  await expectNoSideScroll(page);
  await uiLogout(page);

  // Owner: give the new member the "Quản lý dòng họ" title (the clan does not have it yet).
  const memberAccount = await apiLogin(request, memberEmail, password);
  await uiLogin(page, ownerEmail, password, clan.name);
  await go(page, '/administration/permissions');
  // Other accounts are shown by the e-mail they were invited with.
  await page
    .getByRole('row')
    .filter({ hasText: memberEmail })
    .getByRole('button', { name: /^Mở thông tin / })
    .click();
  const role = page.getByRole('combobox', { name: 'Vai trò trong dòng họ', exact: true });
  await role.selectOption({ label: 'Quản lý dòng họ' });
  await page.getByRole('button', { name: 'Lưu quyền', exact: true }).click();
  await expect(page.getByText(/Đã cập nhật quyền hệ thống/)).toBeVisible();
  const memberships = await call<{
    content: { userId: number; status: string; roleId: number }[];
  }>(request, `/clans/${clan.id}/members?page=0&size=20`, 'GET', undefined, owner.accessToken);
  const joined = memberships.content.find((row) => row.userId === memberAccount.user.id);
  expect(joined?.status).toBe('ACTIVE');
  const roles = await call<{ id: number; code: string }[]>(
    request,
    `/clans/${clan.id}/roles`,
    'GET',
    undefined,
    owner.accessToken,
  );
  expect(roles.find((role) => role.id === joined?.roleId)?.code).toBe('CLAN_MANAGER');
});
