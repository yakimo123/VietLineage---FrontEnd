import { expect, test } from '@playwright/test';

test.skip(
  process.env.PLAYWRIGHT_SEPAY_SANDBOX !== 'true',
  'Requires the explicitly started local SePay Sandbox runner.',
);
test('the real Sandbox runtime renders bank linking and persists a campaign draft', async ({
  page,
  request,
  baseURL,
}, testInfo) => {
  expect(new URL(baseURL ?? '').origin).toBe('http://127.0.0.1:5176');
  const email = 'fe-sepay-sandbox@example.test';
  const password = 'TestVietLineage2026!';
  const login = await request.post('http://127.0.0.1:18081/api/v1/auth/login', {
    data: { email, password },
  });
  expect(login.ok()).toBe(true);
  const session = ((await login.json()) as { data: { accessToken: string; user: { id: number } } })
    .data;
  const headers = { Authorization: `Bearer ${session.accessToken}` };
  const catalogue = await request.get('http://127.0.0.1:18081/api/v1/clans?page=0&size=100', {
    headers,
  });
  const clan = (
    (await catalogue.json()) as { data: { content: { id: number; code: string }[] } }
  ).data.content.find((item) => item.code === 'SEPAYLOCAL');
  expect(clan).toBeTruthy();
  const api = `http://127.0.0.1:18081/api/v1/clans/${clan!.id}`;
  const status = await request.get(`${api}/bank-hub`, { headers });
  expect(((await status.json()) as { data: unknown }).data).toMatchObject({
    enabled: true,
    environment: 'SANDBOX',
  });
  // No interception: UI traffic reaches the separately owned H2 backend.
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.addInitScript(
    ({ userId, clanId }) => {
      if (location.origin === 'http://127.0.0.1:5176')
        localStorage.setItem(`vietlineage.api.clan.${userId}`, String(clanId));
    },
    { userId: session.user.id, clanId: clan!.id },
  );
  await page.goto('/login');
  await page.getByLabel('Địa chỉ email', { exact: true }).fill(email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.locator('.desktop-sidebar a[href="/donations"]').click();
  await page.getByRole('tab', { name: /Ngân hàng & Đối soát/ }).click();
  await expect(page.getByText('Cổng thanh toán SePay', { exact: true })).toBeVisible();
  await expect(page.locator('main')).not.toContainText('môi trường thử nghiệm');
  await expect(page.getByRole('button', { name: 'Liên kết ngân hàng', exact: true })).toBeEnabled();
  await page.getByRole('tab', { name: /Đợt đóng góp & Sổ ghi nhận/ }).click();
  await page.getByRole('button', { name: 'Tạo đợt đóng góp', exact: true }).first().click();
  const name = `Kiểm tra Sandbox ${Date.now()}`;
  await page.getByLabel('Tên đợt đóng góp', { exact: true }).fill(name);
  await page
    .getByLabel('Mục đích', { exact: true })
    .fill('Dữ liệu thử trên H2 riêng, chưa chuyển tiền.');
  await page.getByRole('button', { name: 'Tạo bản nháp', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
  const campaigns = await request.get(`${api}/donation-campaigns?page=0&size=20`, { headers });
  expect(((await campaigns.json()) as { data: { content: unknown[] } }).data.content).toEqual(
    expect.arrayContaining([expect.objectContaining({ name, status: 'DRAFT' })]),
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('real-sepay-sandbox-1280.png') });
});

test('a real SePay hosted link opens inside the frontend iframe', async ({
  page,
  request,
  baseURL,
}, testInfo) => {
  test.skip(
    process.env.PLAYWRIGHT_SEPAY_HOSTED_UI !== 'true',
    'Explicit opt-in: creates a disposable Sandbox clan and hosted link, accepts no bank terms.',
  );
  test.setTimeout(90_000);
  expect(new URL(baseURL ?? '').origin).toBe('http://127.0.0.1:5176');
  const email = 'fe-sepay-sandbox@example.test';
  const password = 'TestVietLineage2026!';
  const login = await request.post('http://127.0.0.1:18081/api/v1/auth/login', {
    data: { email, password },
  });
  expect(login.ok()).toBe(true);
  const session = ((await login.json()) as { data: { accessToken: string; user: { id: number } } })
    .data;
  const headers = { Authorization: `Bearer ${session.accessToken}` };
  const ready = await request.get('http://127.0.0.1:18081/api/v1/clans/1/bank-hub', { headers });
  expect(((await ready.json()) as { data: unknown }).data).toMatchObject({
    enabled: true,
    environment: 'SANDBOX',
  });
  const created = await request.post('http://127.0.0.1:18081/api/v1/clans', {
    headers,
    data: {
      code: `SPFRAME${Date.now().toString(36).toUpperCase()}`,
      name: 'Kiểm tra iframe SePay',
      description: 'Dữ liệu test hư cấu, không liên kết tài khoản hoặc chấp nhận điều khoản.',
    },
  });
  expect(created.ok()).toBe(true);
  const clan = ((await created.json()) as { data: { id: number } }).data;
  await page.addInitScript(
    ({ userId, clanId }) => {
      if (location.origin === 'http://127.0.0.1:5176')
        localStorage.setItem(`vietlineage.api.clan.${userId}`, String(clanId));
    },
    { userId: session.user.id, clanId: clan.id },
  );
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/login');
  await page.getByLabel('Địa chỉ email', { exact: true }).fill(email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.locator('.desktop-sidebar a[href="/donations"]').click();
  await page.getByRole('tab', { name: /Ngân hàng & Đối soát/ }).click();
  await page.getByRole('button', { name: 'Liên kết ngân hàng', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Liên kết ngân hàng qua SePay' });
  await expect(dialog).toBeVisible({ timeout: 20_000 });
  const iframe = dialog.locator('iframe[title="SePay Bank Hub"]');
  const src = await iframe.getAttribute('src');
  expect(new URL(src!).origin).toBe('https://bankhub-sandbox.sepay.vn');
  const body = page.frameLocator('iframe[title="SePay Bank Hub"]').locator('body');
  await expect(body).toContainText(/ngân hàng|SePay/i, { timeout: 20_000 });
  await expect(body.getByText(/Tôi đồng ý/i).first()).toBeVisible();
  await body.evaluate(async (element) => {
    await element.ownerDocument.fonts.ready;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath('real-sepay-hosted-iframe-1280.png'),
    animations: 'disabled',
  });
  // Do not accept provider terms or submit bank details on the user's behalf.
  await dialog.getByRole('button', { name: 'Đóng', exact: true }).click();
});
