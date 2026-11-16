import { expect, test, type APIRequestContext } from '@playwright/test';

test.skip(
  process.env.PLAYWRIGHT_SEPAY_LIVE !== 'true',
  'Explicit opt-in: isolated H2 18081, loopback test mailbox 18082 and API FE 5176 only.',
);
test.setTimeout(60_000);
const api = 'http://127.0.0.1:18081/api/v1';
const password = 'TestVietLineage2026!';
async function account(request: APIRequestContext, email: string) {
  const registration = await request.post(`${api}/auth/register`, {
    data: { email, password, fullName: 'Kiểm thử đóng góp SePay' },
  });
  expect(registration.status()).toBe(201);
  let otp = '';
  await expect
    .poll(async () => {
      const response = await request.get(
        `http://127.0.0.1:18082/otp?email=${encodeURIComponent(email)}`,
      );
      if (response.ok()) otp = ((await response.json()) as { otp: string }).otp;
      return otp;
    })
    .toMatch(/^\d{6}$/);
  expect((await request.post(`${api}/auth/verify-email`, { data: { email, otp } })).ok()).toBe(
    true,
  );
  const login = await request.post(`${api}/auth/login`, { data: { email, password } });
  expect(login.ok()).toBe(true);
  return ((await login.json()) as { data: { accessToken: string; user: { id: number } } }).data;
}
test('real H2 owner status and campaign draft persist through the FE; outsider is denied', async ({
  page,
  request,
  baseURL,
}, testInfo) => {
  expect(new URL(baseURL ?? '').origin).toBe('http://127.0.0.1:5176');
  expect((await request.get('http://127.0.0.1:18081/actuator/health')).status()).toBe(200);
  const suffix = Date.now().toString(36);
  const email = `fe-sepay-${suffix}@example.test`;
  const owner = await account(request, email);
  const headers = { Authorization: `Bearer ${owner.accessToken}` };
  const clanResponse = await request.post(`${api}/clans`, {
    headers,
    data: {
      code: `SP${suffix}`.toUpperCase(),
      name: 'Dòng họ kiểm thử SePay',
      description: 'Dữ liệu hư cấu trên H2 riêng',
    },
  });
  expect(clanResponse.ok()).toBe(true);
  const clan = ((await clanResponse.json()) as { data: { id: number } }).data;
  const status = await request.get(`${api}/clans/${clan.id}/bank-hub`, { headers });
  expect(status.status()).toBe(200);
  expect(((await status.json()) as { data: unknown }).data).toMatchObject({
    enabled: false,
    state: 'DISCONNECTED',
    authorizationRequired: true,
  });
  const outsider = await account(request, `fe-outside-${suffix}@example.test`);
  expect(
    (
      await request.get(`${api}/clans/${clan.id}/bank-hub`, {
        headers: { Authorization: `Bearer ${outsider.accessToken}` },
      })
    ).status(),
  ).toBe(403);
  // No browser interception: every UI read/write below reaches the actual isolated backend.
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/login');
  await page.getByLabel('Địa chỉ email', { exact: true }).fill(email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(
    page.getByRole('button', { name: /Dòng họ đang xem Dòng họ kiểm thử SePay/ }),
  ).toBeVisible();
  await page.locator('.desktop-sidebar a[href="/donations"]').click();
  await expect(page.getByText(/Kết nối SePay chưa được bật/)).toBeVisible();
  await page.getByRole('button', { name: 'Tạo đợt đóng góp', exact: true }).first().click();
  const name = `Quỹ thử ${suffix}`;
  await page.getByLabel('Tên đợt đóng góp', { exact: true }).fill(name);
  await page
    .getByLabel('Mục đích', { exact: true })
    .fill('Kiểm tra lưu bản nháp qua API thật trên H2 riêng');
  await page.getByRole('button', { name: 'Tạo bản nháp', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
  const saved = await request.get(`${api}/clans/${clan.id}/donation-campaigns?page=0&size=20`, {
    headers,
  });
  expect(saved.status()).toBe(200);
  expect(((await saved.json()) as { data: { content: unknown[] } }).data.content).toEqual(
    expect.arrayContaining([expect.objectContaining({ name, status: 'DRAFT' })]),
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('sepay-real-h2-1280.png') });
});
