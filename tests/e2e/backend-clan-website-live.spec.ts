import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
test.skip(
  process.env.PLAYWRIGHT_BACKEND_LIVE !== 'true',
  'Opt-in isolated loopback H2 backend only; creates fictional clan/account/website records.',
);
test.use({ trace: 'off', video: 'off', screenshot: 'off' });
test.setTimeout(180_000);
const api = 'http://127.0.0.1:18081/api/v1';
const password = 'NativeWebsiteTest2026!';
type Account = { accessToken: string; refreshToken: string; user: { id: number } };
type Clan = { id: number; name: string };
test.beforeAll(({ baseURL }) => {
  if (!['http://127.0.0.1:5210', 'http://127.0.0.1:5211'].includes(new URL(baseURL ?? '').origin))
    throw new Error('Only owned FE 5210/5211 + H2 18081 + SMTP sink 18082 may be used.');
});
async function endpoint<T>(
  request: APIRequestContext,
  path: string,
  method: 'GET' | 'POST',
  data?: unknown,
  token?: string,
  expected = 200,
): Promise<T> {
  const response = await request.fetch(`${api}${path}`, {
    method,
    data,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    maxRedirects: 0,
  });
  expect(response.status(), `${method} ${path} status only`).toBe(expected);
  return ((await response.json()) as { data: T }).data;
}
async function login(page: Page, email: string, pass: string) {
  await page.goto('/login');
  await page.getByLabel('Địa chỉ email', { exact: true }).fill(email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(pass);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/workspace/);
}
async function register(request: APIRequestContext, email: string) {
  await endpoint(
    request,
    '/auth/register',
    'POST',
    { email, password, fullName: 'Tài khoản website thử riêng' },
    undefined,
    201,
  );
  let otp = '';
  await expect
    .poll(
      async () => {
        const response = await request.get(
          `http://127.0.0.1:18082/otp?email=${encodeURIComponent(email)}`,
        );
        if (response.status() !== 200) return false;
        otp = ((await response.json()) as { otp?: string }).otp ?? '';
        return /^\d{6}$/.test(otp);
      },
      { timeout: 15_000 },
    )
    .toBe(true);
  await endpoint(request, '/auth/verify-email', 'POST', { email, otp });
}
async function signout(page: Page) {
  await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
  await expect(page).toHaveURL(/\/login/);
}

test('native owner clan/roles/invitation → invitee acceptance → website/post lifecycle and real private-reader, without provider bypass', async ({
  page,
  request,
}) => {
  const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
  const email = `fe-${suffix}@example.test`;
  const ownerEmail = `fe-owner-${suffix}@example.test`;
  const ownerPassword = password;
  await register(request, ownerEmail);
  await register(request, email);
  const owner = await endpoint<Account>(request, '/auth/login', 'POST', {
    email: ownerEmail,
    password: ownerPassword,
  });
  const clan = await endpoint<Clan>(
    request,
    '/clans',
    'POST',
    {
      name: `Dòng họ website ${suffix}`,
      code: `CW-${suffix}`,
      description: 'Bản thử riêng cho FE–BE, không thay dữ liệu preview gốc.',
    },
    owner.accessToken,
    201,
  );
  await login(page, ownerEmail, ownerPassword);
  await page.getByRole('button', { name: clan.name, exact: false }).click();
  await page.getByRole('button', { name: 'Dòng họ & thành viên', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Thành viên tài khoản & vai trò' })).toBeVisible();
  await page.getByText('Thiết lập vai trò nâng cao', { exact: true }).click();
  await page
    .getByRole('combobox', { name: 'Loại vai trò', exact: true })
    .selectOption('CLAN_MANAGER');
  await page.getByLabel('Tên hiển thị', { exact: true }).fill('Quản lý nội dung kiểm thử');
  await page.getByRole('button', { name: 'Tạo vai trò', exact: true }).click();
  await expect(
    page.getByText('Máy chủ đã ghi nhận thay đổi thành viên / vai trò.', { exact: true }),
  ).toBeVisible();
  await page.getByLabel('Email người được mời').fill(email);
  await page.getByRole('button', { name: 'Tạo lời mời', exact: true }).click();
  const invitation = page
    .locator('.bc-list article')
    .filter({ has: page.getByRole('heading', { name: email, exact: true }) });
  await expect(invitation).toBeVisible();
  const code = (await invitation.locator('code').innerText()).trim();
  expect(code.length).toBeGreaterThan(0);

  await page.getByRole('button', { name: 'Website dòng họ', exact: true }).click();
  await page.getByLabel('Đường dẫn website', { exact: true }).fill(`dong-ho-${suffix}`);
  await page.getByLabel('Tiêu đề website', { exact: true }).fill('Nơi lưu giữ ký ức gia đình');
  await page
    .getByLabel('Giới thiệu website', { exact: true })
    .fill('Nội dung website nội bộ lưu bởi BE thật.');
  await page.getByRole('button', { name: 'Tạo bản nháp website', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Thiết lập website', exact: true })).toBeVisible();
  const publishSite = page.getByRole('button', {
    name: 'Xuất bản website theo phạm vi đã chọn',
    exact: true,
  });
  await expect(publishSite).toBeDisabled();
  await page.getByRole('checkbox', { name: /Tôi đã rà soát nội dung/ }).check();
  await publishSite.click();
  await expect(
    page.getByRole('button', { name: 'Ngừng xuất bản website', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Bài viết', exact: true }).click();
  await page.getByRole('button', { name: 'Soạn bài viết', exact: true }).click();
  await page.getByLabel('Đường dẫn bài viết', { exact: true }).fill(`ky-uc-${suffix}`);
  await page.getByLabel('Tiêu đề bài viết', { exact: true }).fill('Ngày đoàn viên kiểm thử');
  await page
    .getByLabel('Nội dung bài viết', { exact: true })
    .fill('Bản ghi native, không chạy <script> hoặc HTML tùy ý.');
  await page.getByRole('button', { name: 'Lưu bản nháp bài viết', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Biên tập bài #/ })).toBeVisible();
  await page.getByRole('checkbox', { name: /Tôi đồng ý công bố bài đã lưu/ }).check();
  await page.getByRole('button', { name: 'Xuất bản bài viết', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Ẩn bài viết để chỉnh sửa', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Ẩn bài viết để chỉnh sửa', exact: true }).click();
  await page.getByLabel('Tiêu đề bài viết', { exact: true }).fill('Ngày đoàn viên đã chỉnh sửa');
  await page.getByRole('button', { name: 'Lưu bản nháp bài viết', exact: true }).click();
  await page.getByRole('checkbox', { name: /Tôi đồng ý công bố bài đã lưu/ }).check();
  await page.getByRole('button', { name: 'Xuất bản bài viết', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Ẩn bài viết để chỉnh sửa', exact: true }),
  ).toBeVisible();
  await signout(page);
  await login(page, email, password);
  await page.getByRole('button', { name: 'Tham gia / lời mời', exact: true }).click();
  await page.getByLabel('Mã lời mời từ BE', { exact: true }).fill(code);
  await page.getByRole('button', { name: 'Kiểm tra lời mời', exact: true }).click();
  await expect(
    page.getByText(`Trạng thái: PENDING · Dòng họ #${clan.id}`, { exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Xác nhận tham gia', exact: true }).click();
  await expect(
    page.getByText(`Trạng thái: ACCEPTED · Dòng họ #${clan.id}`, { exact: true }),
  ).toBeVisible();
  const changeClan = page.getByRole('button', { name: /Đổi dòng họ/ });
  if (await changeClan.isVisible()) await changeClan.click();
  await page.getByRole('button', { name: clan.name, exact: false }).click();
  await page.getByRole('button', { name: 'Website dòng họ', exact: true }).click();
  await page
    .getByRole('button', { name: 'Đọc website theo quyền thành viên', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Nơi lưu giữ ký ức gia đình', exact: true }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Đọc bài: Ngày đoàn viên đã chỉnh sửa', exact: true })
    .click();
  await expect(
    page.getByText('Bản ghi native, không chạy <script> hoặc HTML tùy ý.', { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Thiết lập website', exact: true })).toHaveCount(
    0,
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  // Confirm the server membership persisted; no FE role selector or database shortcut.
  const latestOwner = await endpoint<Account>(request, '/auth/login', 'POST', {
    email: ownerEmail,
    password: ownerPassword,
  });
  const memberships = await endpoint<{ content: { userId: number; status: string }[] }>(
    request,
    `/clans/${clan.id}/members?page=0&size=20`,
    'GET',
    undefined,
    latestOwner.accessToken,
  );
  expect(
    memberships.content.some(
      (membership) => membership.status === 'ACTIVE' && membership.userId !== owner.user.id,
    ),
  ).toBe(true);
});
