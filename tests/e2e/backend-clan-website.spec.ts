import { expect, test, type Page, type Route } from '@playwright/test';
test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'Intercepted contract tests require API mode; not live BE evidence.',
);
const user = {
  id: 42,
  email: 'clan-contract@example.test',
  fullName: 'Chủ sở hữu thử hợp đồng',
  status: 'ACTIVE',
  emailVerified: true,
  phoneVerified: false,
};
const clan = { id: 8, name: 'Dòng họ hợp đồng website', description: 'Tư liệu kiểm thử' };
const site = {
  id: 70,
  clanId: 8,
  slug: 'dong-ho-hop-dong',
  title: 'Website nội bộ máy chủ',
  description: 'Ký ức gia đình từ hợp đồng API',
  theme: 'DEFAULT',
  visibility: 'PRIVATE',
  isPublished: false,
  version: 7,
};
const pageData = (content: unknown[], size = 20) => ({
  content,
  pageNumber: 0,
  pageSize: size,
  totalElements: content.length,
  totalPages: 1,
  last: true,
});
function reply(route: Route, data: unknown, status = 200) {
  return route.fulfill({ status, json: { status, data } });
}
async function contracts(
  page: Page,
  state: { update?: unknown; profile?: unknown; publish?: unknown; published?: boolean },
) {
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url()),
      path = url.pathname.replace('/api/v1', ''),
      method = route.request().method();
    if (path === '/auth/login')
      return reply(route, {
        accessToken: 'clan-contract-access',
        refreshToken: 'clan-contract-refresh',
        tokenType: 'Bearer',
        expiresIn: 3600,
        user,
      });
    if (path === '/users/me' && method === 'GET') return reply(route, user);
    if (path === '/users/me' && method === 'PATCH') {
      state.profile = route.request().postDataJSON();
      return reply(route, { ...user, ...(state.profile as object) });
    }
    if (path === '/users/me/phone/otp')
      return route.fulfill({
        status: 503,
        json: { status: 503, errorCode: 'SMS_PROVIDER_UNAVAILABLE' },
      });
    if (path === '/clans') return reply(route, pageData([clan], 12));
    if (path === '/clans/8') return reply(route, clan);
    if (path === '/family-trees') return reply(route, pageData([]));
    if (path === '/clans/8/members')
      return reply(
        route,
        pageData([
          {
            id: 100,
            userId: 42,
            clanId: 8,
            roleId: 3,
            roleName: 'Clan Administrator',
            status: 'ACTIVE',
          },
        ]),
      );
    if (path === '/clans/8/roles')
      return reply(route, [
        { id: 3, clanId: 8, code: 'CLAN_ADMINISTRATOR', name: 'Clan Administrator' },
      ]);
    if (path === '/invitations') return reply(route, pageData([]));
    if (path === '/clans/8/website' && method === 'GET')
      return reply(route, state.published ? { ...site, isPublished: true, version: 8 } : site);
    if (path === '/clans/8/website' && method === 'PATCH') {
      state.update = route.request().postDataJSON();
      return route.fulfill({
        status: 409,
        json: { status: 409, errorCode: 'WEBSITE_VERSION_CONFLICT' },
      });
    }
    if (path === '/clans/8/website/publish') {
      state.published = true;
      state.publish = route.request().postDataJSON();
      return reply(route, { ...site, isPublished: true, version: 8 });
    }
    if (path === '/clans/8/website/posts' || path === '/clans/8/website/access-codes')
      return reply(route, pageData([], 10));
    if (path.startsWith('/public/clan-websites/'))
      return route.fulfill({
        status: 503,
        json: { status: 503, errorCode: 'WEBSITE_SHARING_UNAVAILABLE' },
      });
    return route.fulfill({ status: 404, json: { status: 404 } });
  });
}
async function login(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Địa chỉ email', { exact: true }).fill(user.email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill('FictionalPass2026!');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/workspace/);
}
async function website(page: Page) {
  await page.getByRole('button', { name: clan.name, exact: false }).click();
  await page.getByRole('button', { name: 'Website dòng họ', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Thiết lập website', exact: true })).toBeVisible();
}

test('website stale-version response preserves draft and does not publish silently', async ({
  page,
}) => {
  const state: { update?: unknown; publish?: unknown } = {};
  await contracts(page, state);
  await login(page);
  await website(page);
  await page.getByLabel('Tiêu đề website', { exact: true }).fill('Bản mới chưa lưu vì xung đột');
  await page.getByRole('button', { name: 'Lưu bản nháp website', exact: true }).click();
  await expect(
    page.getByText('Mã máy chủ: WEBSITE_VERSION_CONFLICT', { exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel('Tiêu đề website', { exact: true })).toHaveValue(
    'Bản mới chưa lưu vì xung đột',
  );
  expect(state.update).toEqual({
    version: 7,
    title: 'Bản mới chưa lưu vì xung đột',
    description: site.description,
    visibility: 'PRIVATE',
  });
  expect(state.publish).toBeUndefined();
  await expect(
    page.getByRole('button', { name: 'Xuất bản website theo phạm vi đã chọn', exact: true }),
  ).toBeDisabled();
  await page.getByRole('button', { name: 'Dòng họ & thành viên', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
test('website publication requires explicit audience acknowledgement and preserves PRIVATE', async ({
  page,
}) => {
  const state: { publish?: unknown } = {};
  await contracts(page, state);
  await login(page);
  await website(page);
  const publish = page.getByRole('button', {
    name: 'Xuất bản website theo phạm vi đã chọn',
    exact: true,
  });
  await expect(publish).toBeDisabled();
  await page.getByRole('checkbox', { name: /Tôi đã rà soát nội dung/ }).check();
  await publish.click();
  await expect(
    page.getByRole('button', { name: 'Ngừng xuất bản website', exact: true }),
  ).toBeVisible();
  expect(state.publish).toEqual({ version: 7, acknowledgeAudienceDisclosure: true });
  await expect(page.getByLabel('Tiêu đề website', { exact: true })).toBeDisabled();
  await expect(page.locator('.bc-meta').filter({ hasText: 'Nội bộ dòng họ' })).toBeVisible();
});
test('account PATCH stays on allowlist; unavailable SMS never becomes sent success', async ({
  page,
}) => {
  const state: { profile?: unknown } = {};
  await contracts(page, state);
  await login(page);
  await page.getByRole('button', { name: 'Tài khoản', exact: true }).click();
  await page.getByLabel('Họ tên', { exact: true }).fill('Tên tài khoản đã cập nhật');
  await page.getByRole('button', { name: 'Lưu hồ sơ tài khoản', exact: true }).click();
  await expect(
    page.getByText('Hồ sơ tài khoản đã được máy chủ lưu.', { exact: true }),
  ).toBeVisible();
  expect(state.profile).toEqual({ fullName: 'Tên tài khoản đã cập nhật', avatarUrl: null });
  await page.getByLabel('Số điện thoại', { exact: true }).fill('0912345678');
  await page.getByRole('button', { name: 'Yêu cầu mã SMS', exact: true }).click();
  await expect(
    page.getByText('Mã máy chủ: SMS_PROVIDER_UNAVAILABLE', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('Máy chủ đã chấp nhận yêu cầu SMS; kiểm tra điện thoại của bạn.', {
      exact: true,
    }),
  ).toHaveCount(0);
});
test('guest site policy denial is explicit and has no nested Brand link or fictional content', async ({
  page,
}) => {
  await contracts(page, {});
  await page.goto('/families/dong-ho-hop-dong');
  await expect(
    page.getByText('Mã máy chủ: WEBSITE_SHARING_UNAVAILABLE', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText(site.title, { exact: true })).toHaveCount(0);
  await expect(page.locator('a a')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
