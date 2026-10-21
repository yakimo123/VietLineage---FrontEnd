import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

test.skip(
  process.env.PLAYWRIGHT_BACKEND_LIVE !== 'true',
  'Opt-in isolated loopback H2 only; creates unique fictional data.',
);
test.use({ trace: 'off', video: 'off', screenshot: 'off' });
test.setTimeout(120_000);
const api = 'http://127.0.0.1:18081/api/v1';
const password = 'NativeEventsTest2026!';
type Event = {
  id: number;
  name: string;
  description?: string;
  status: string;
  version: number;
  startTime: string;
  endTime?: string;
  timeZone: string;
};
async function endpoint<T>(
  request: APIRequestContext,
  path: string,
  method: 'GET' | 'POST' | 'PATCH' | 'PUT',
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
async function register(request: APIRequestContext, email: string) {
  await endpoint(
    request,
    '/auth/register',
    'POST',
    { email, password, fullName: 'Chủ sở hữu sự kiện thử riêng' },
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
  return endpoint<{ accessToken: string }>(request, '/auth/login', 'POST', { email, password });
}
async function login(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('Địa chỉ email', { exact: true }).fill(email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/workspace/);
}
test.beforeAll(({ baseURL }) => {
  if (!['http://127.0.0.1:5210', 'http://127.0.0.1:5211'].includes(new URL(baseURL ?? '').origin))
    throw new Error('Only controlled FE5210/5211 + H2 18081 + SMTP sink 18082 may be used.');
});

test('real owner event create, publish, reminder preference and stale edit preserve Vietnam time and draft', async ({
  page,
  request,
}) => {
  const suffix = randomUUID().replaceAll('-', '').slice(0, 12),
    email = `fe-events-${suffix}@example.test`;
  const account = await register(request, email);
  const clan = await endpoint<{ id: number; name: string }>(
    request,
    '/clans',
    'POST',
    {
      name: `Dòng họ sự kiện ${suffix}`,
      code: `EV-${suffix}`,
      description: 'Kiểm thử riêng FE–BE.',
    },
    account.accessToken,
    201,
  );
  await login(page, email);
  await page.getByRole('button', { name: clan.name, exact: false }).click();
  await page.getByRole('button', { name: 'Sự kiện & ngày giỗ', exact: true }).click();
  await page.getByRole('button', { name: 'Tạo sự kiện', exact: true }).click();
  await page.getByLabel('Tên sự kiện *', { exact: true }).fill('Sum họp gia đình kiểm thử');
  await page.getByLabel('Bắt đầu', { exact: true }).fill('2027-05-20T08:00');
  await page.getByLabel('Kết thúc', { exact: true }).fill('2027-05-20T11:00');
  await page.getByLabel('Mô tả', { exact: true }).fill('Nội dung lưu từ trình duyệt qua API thật.');
  await page.getByRole('button', { name: 'Lưu bản nháp', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Sum họp gia đình kiểm thử', exact: true }),
  ).toBeVisible();
  const created = await endpoint<{ content: Event[] }>(
    request,
    `/clans/${clan.id}/events?page=0&size=20`,
    'GET',
    undefined,
    account.accessToken,
  );
  expect(created.content).toHaveLength(1);
  const eventId = created.content[0]!.id;
  expect(created.content[0]!.startTime).toBe('2027-05-20T08:00:00');
  expect(created.content[0]!.timeZone).toBe('Asia/Ho_Chi_Minh');
  await page.getByRole('button', { name: 'Công bố', exact: true }).click();
  await page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
  await expect(page.locator('.bke-detail-title')).toContainText('Đã công bố');
  const published = await endpoint<Event>(
    request,
    `/clans/${clan.id}/events/${eventId}`,
    'GET',
    undefined,
    account.accessToken,
  );
  expect(published.status).toBe('PUBLISHED');
  expect(published.description).toBe('Nội dung lưu từ trình duyệt qua API thật.');
  expect(published.version).toBe(1);

  await page.getByRole('button', { name: 'Chỉnh sửa', exact: true }).click();
  await page.getByLabel('Tên sự kiện *', { exact: true }).fill('Nội dung người dùng chưa lưu');
  await endpoint(
    request,
    `/clans/${clan.id}/events/${eventId}`,
    'PATCH',
    { expectedVersion: published.version, description: 'Phiên bản khác cập nhật từ API kiểm thử.' },
    account.accessToken,
  );
  await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Dữ liệu hoặc trạng thái đã thay đổi');
  await expect(page.getByLabel('Tên sự kiện *', { exact: true })).toHaveValue(
    'Nội dung người dùng chưa lưu',
  );
  const latest = await endpoint<Event>(
    request,
    `/clans/${clan.id}/events/${eventId}`,
    'GET',
    undefined,
    account.accessToken,
  );
  expect(latest.name).toBe('Sum họp gia đình kiểm thử');
  expect(latest.version).toBe(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  // Preference is a separate account-wide server contract, not simulated SMS/email.
  const preferences = await endpoint<{ eventType: string; channel: string; enabled: boolean }[]>(
    request,
    '/notifications/preferences',
    'GET',
    undefined,
    account.accessToken,
  );
  expect(preferences).toHaveLength(4);
  const preference = await endpoint<{ enabled: boolean; channel: string }>(
    request,
    '/notifications/preferences/MEMORIAL',
    'PUT',
    { channel: 'IN_APP', enabled: false },
    account.accessToken,
  );
  expect(preference).toMatchObject({ channel: 'IN_APP', enabled: false });
});
